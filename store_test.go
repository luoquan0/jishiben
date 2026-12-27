package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestSync(t *testing.T) {
	dir := t.TempDir()
	server := handler(dir)
	token := strings.Repeat("ea", 32)
	payload := bytes.Repeat([]byte{9}, 48)
	request := func(method, auth, version string, body []byte, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, "/api/sync", bytes.NewReader(body))
		r.Header.Set("Content-Type", "application/octet-stream")
		if auth != "" {
			r.Header.Set("Authorization", "Bearer "+auth)
		}
		if version == "*" || method == http.MethodGet {
			r.Header.Set("If-None-Match", version)
		} else {
			r.Header.Set("If-Match", version)
		}
		w := httptest.NewRecorder()
		server.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("status %d, wanted %d", w.Code, want)
		}
		return w
	}
	request("GET", "", "", nil, 401)
	request("GET", token, "", nil, 404)
	request("PUT", token, "", payload, 412)
	first := request("PUT", token, "*", payload, 204).Header().Get("ETag")
	request("GET", strings.Repeat("eb", 32), "", nil, 404)
	request("GET", token, first, nil, 304)
	request("PUT", token, "*", payload, 412)
	request("PUT", token, first, make([]byte, maxSnapshot+1), 413)
	next := bytes.Repeat([]byte{8}, 80)
	request("PUT", token, first, next, 204)
	request("PUT", token, first, payload, 412)
	if !bytes.Equal(request("GET", token, "", nil, 200).Body.Bytes(), next) {
		t.Fatal("stale version overwrote newer snapshot")
	}
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 || strings.Contains(entries[0].Name(), token) {
		t.Fatal("unexpected on-disk layout")
	}
}

func TestResources(t *testing.T) {
	server := handler(t.TempDir())
	for _, name := range []string{"/", "/app.js", "/app.css", "/sw.js", "/lake.webp", "/app.webmanifest", "/healthz"} {
		w := httptest.NewRecorder()
		server.ServeHTTP(w, httptest.NewRequest("GET", name, nil))
		if w.Code != 200 || w.Body.Len() == 0 || w.Header().Get("Content-Security-Policy") == "" {
			t.Fatalf("could not load %s", name)
		}
	}
}
