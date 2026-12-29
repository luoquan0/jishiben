package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

const maxSnapshot = 4 << 20
const maxBooks = 48

// Each random bearer capability addresses one opaque, encrypted snapshot.
// Writes use compare-and-swap; a stale device cannot overwrite newer notes.
type store struct {
	shared bool
	dir    string
	slots  chan struct{}
	mu     sync.Mutex
}

func (s *store) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	header := r.Header.Get("Authorization")
	token, err := hex.DecodeString(strings.TrimPrefix(header, "Bearer "))
	if !strings.HasPrefix(header, "Bearer ") || err != nil || len(token) != 32 {
		http.Error(w, "unauthorized", 401)
		return
	}
	if r.Method != "GET" && r.Method != "PUT" {
		http.Error(w, "unsupported method", 405)
		return
	}
	select {
	case s.slots <- struct{}{}:
		defer func() { <-s.slots }()
	default:
		http.Error(w, "busy", 503)
		return
	}
	var payload []byte
	if r.Method == "PUT" {
		if r.Header.Get("Content-Type") != "application/octet-stream" {
			http.Error(w, "binary only", 415)
			return
		}
		payload, err = io.ReadAll(http.MaxBytesReader(w, r.Body, maxSnapshot))
		if err != nil {
			http.Error(w, "invalid or too large", 413)
			return
		}
		if len(payload) < 32 {
			http.Error(w, "incomplete", 400)
			return
		}
	}
	name := filepath.Join(s.dir, fmt.Sprintf("%x.bin", sha256.Sum256(token)))
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.shared && !s.authorized(token) {
		http.Error(w, "unauthorized", 401)
		return
	}
	current, err := os.ReadFile(name)
	missing := errors.Is(err, os.ErrNotExist)
	if err != nil && !missing {
		http.Error(w, "read failed", 500)
		return
	}
	etag := fmt.Sprintf(`"%x"`, sha256.Sum256(current))
	if r.Method == "GET" {
		if missing {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("ETag", etag)
		if r.Header.Get("If-None-Match") == etag {
			w.WriteHeader(304)
			return
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Write(current)
		return
	}
	if missing {
		if s.shared {
			http.Error(w, "shared snapshot missing", 409)
			return
		}
		if r.Header.Get("If-None-Match") != "*" {
			http.Error(w, "missing", 412)
			return
		}
		entries, err := os.ReadDir(s.dir)
		if err != nil || len(entries) >= maxBooks {
			http.Error(w, "storage full", 507)
			return
		}
	} else if r.Header.Get("If-Match") != etag {
		http.Error(w, "version conflict", 412)
		return
	}
	if err := replace(name, payload); err != nil {
		http.Error(w, "write failed", 500)
		return
	}
	w.Header().Set("ETag", fmt.Sprintf(`"%x"`, sha256.Sum256(payload)))
	w.WriteHeader(204)
}

func replace(name string, data []byte) error {
	f, err := os.CreateTemp(filepath.Dir(name), ".pending-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(data); err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	return os.Rename(f.Name(), name)
}
