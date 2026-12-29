package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

type sharedHeader struct {
	ID   string `json:"id"`
	Salt string `json:"salt"`
	Data string `json:"data"`
}

func sharedMode(dir string) bool {
	for _, name := range []string{"shared.setup", "shared.json"} {
		if _, err := os.Stat(filepath.Join(dir, name)); !errors.Is(err, os.ErrNotExist) {
			return true
		}
	}
	return false
}

func (s *store) authorized(token []byte) bool {
	data, err := os.ReadFile(filepath.Join(s.dir, "shared.json"))
	var h sharedHeader
	return err == nil && json.Unmarshal(data, &h) == nil && h.ID == fmt.Sprintf("%x", sha256.Sum256(token))
}

// Only publish the password-wrapped sync code after the empty encrypted book is durable.
func (s *store) sharedBook(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != "GET" && r.Method != "POST" {
		http.Error(w, "method", 405)
		return
	}
	var initial []byte
	if r.Method == "POST" {
		hash, err := os.ReadFile(filepath.Join(s.dir, "shared.setup"))
		got := sha256.Sum256([]byte(r.Header.Get("X-Setup-Code")))
		if err != nil || len(r.Header.Get("X-Setup-Code")) < 12 || strings.TrimSpace(string(hash)) != hex.EncodeToString(got[:]) {
			http.Error(w, "invalid setup code", 403)
			return
		}
		initial, err = io.ReadAll(http.MaxBytesReader(w, r.Body, 16384))
		if err != nil || len(initial) < 32 {
			http.Error(w, "invalid snapshot", 400)
			return
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	path := filepath.Join(s.dir, "shared.json")
	data, err := os.ReadFile(path)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		http.Error(w, "read failed", 500)
		return
	}
	if r.Method == "GET" {
		if err != nil {
			w.WriteHeader(204)
			return
		}
		var h sharedHeader
		if json.Unmarshal(data, &h) != nil || h.ID == "" {
			http.Error(w, "invalid header", 500)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"salt": h.Salt, "data": h.Data})
		return
	}
	if err == nil {
		http.Error(w, "already configured", 409)
		return
	}
	token, err := hex.DecodeString(r.Header.Get("X-Book-Token"))
	h := sharedHeader{fmt.Sprintf("%x", sha256.Sum256(token)), r.Header.Get("X-Salt"), r.Header.Get("X-Wrapped")}
	if err != nil || len(token) != 32 || len(h.Salt) != 22 || len(h.Data) != 98 {
		http.Error(w, "invalid header", 400)
		return
	}
	file := filepath.Join(s.dir, h.ID+".bin")
	if _, err := os.Stat(file); !errors.Is(err, os.ErrNotExist) {
		http.Error(w, "snapshot exists", 409)
		return
	}
	meta, _ := json.Marshal(h)
	if replace(file, initial) != nil || replace(path, meta) != nil {
		http.Error(w, "write failed", 500)
		return
	}
	w.WriteHeader(204)
}
