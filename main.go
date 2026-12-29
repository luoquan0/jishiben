package main

import (
	"compress/gzip"
	"crypto/tls"
	"embed"
	"flag"
	"fmt"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

//go:embed dist
var files embed.FS

func main() {
	base, err := os.UserConfigDir()
	if err != nil {
		base = "."
	}
	addr := flag.String("listen", "127.0.0.1:18632", "HTTP(S) listen address")
	data := flag.String("data", filepath.Join(base, "shiye", "sync"), "encrypted sync files")
	cert := flag.String("cert", "", "TLS certificate")
	key := flag.String("key", "", "TLS private key")
	open := flag.Bool("open", true, "open the default browser")
	remote := flag.String("url", "", "launch an existing HTTPS notebook instead of a local service")
	flag.Parse()
	if *remote != "" {
		u, err := url.Parse(*remote)
		if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil {
			log.Fatal("-url requires an https:// address")
		}
		openWindow(u.String())
		return
	}
	if (*cert == "") != (*key == "") {
		log.Fatal("supply both -cert and -key")
	}
	scheme := "http"
	if *cert != "" {
		scheme = "https"
	}
	host, _, err := net.SplitHostPort(*addr)
	if err != nil {
		log.Fatal(err)
	}
	if *cert == "" && !net.ParseIP(host).IsLoopback() && host != "localhost" {
		log.Fatal("non-loopback listeners require a TLS certificate and key")
	}
	if err := os.MkdirAll(*data, 0700); err != nil {
		log.Fatal(err)
	}
	server := &http.Server{
		Addr: *addr, Handler: handler(*data),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 20 * time.Second,
		WriteTimeout: 25 * time.Second, IdleTimeout: 45 * time.Second,
		MaxHeaderBytes: 16 << 10,
		TLSConfig:      &tls.Config{MinVersion: tls.VersionTLS12},
	}
	listener, err := net.Listen("tcp", *addr)
	if err != nil {
		// A second desktop launch should reopen our running app, never another service.
		if *open && net.ParseIP(host).IsLoopback() && *cert == "" && alreadyRunning(*addr) {
			openWindow("http://" + *addr)
			return
		}
		log.Fatal(err)
	}
	location := scheme + "://" + listener.Addr().String()
	fmt.Println("Shiye Notes:", location)
	if *open {
		go openWindow(location)
	}
	if *cert != "" {
		log.Fatal(server.ServeTLS(listener, *cert, *key))
	}
	log.Fatal(server.Serve(listener))
}

func alreadyRunning(addr string) bool {
	client := http.Client{Timeout: time.Second, CheckRedirect: func(*http.Request, []*http.Request) error {
		return http.ErrUseLastResponse
	}}
	resp, err := client.Get("http://" + addr + "/healthz")
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	return resp.Header.Get("X-Shiye") == "1"
}

func openWindow(location string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", location)
	case "darwin":
		cmd = exec.Command("open", location)
	default:
		cmd = exec.Command("xdg-open", location)
	}
	if err := cmd.Run(); err != nil {
		log.Println("Open manually:", location)
	}
}

func handler(dir string) http.Handler {
	mux := http.NewServeMux()
	snapshots := &store{dir: dir, slots: make(chan struct{}, 3)}
	snapshots.shared = sharedMode(dir)
	if snapshots.shared {
		mux.HandleFunc("GET /api/shared", snapshots.sharedBook)
		mux.HandleFunc("POST /api/shared", snapshots.sharedBook)
	}
	mux.Handle("GET /api/sync", snapshots)
	mux.Handle("PUT /api/sync", snapshots)
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Shiye", "1")
		io.WriteString(w, "ok\n")
	})
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		if snapshots.shared && (r.URL.Path == "/" || r.URL.Path == "/index.html") {
			html, err := files.ReadFile("dist/index.html")
			if err != nil {
				http.Error(w, "missing index", 500)
				return
			}
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			io.WriteString(w, strings.Replace(string(html), "<body>", "<body data-shared>", 1))
			return
		}
		static(w, r)
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Cache-Control", "no-cache")
		mux.ServeHTTP(w, r)
	})
}

func static(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimPrefix(r.URL.Path, "/")
	if name == "" {
		name = "index.html"
	}
	if strings.Contains(name, "/") || strings.HasSuffix(name, ".gz") {
		http.NotFound(w, r)
		return
	}
	ext := path.Ext(name)
	compressed := ext == ".js" || ext == ".css"
	if compressed {
		name += ".gz"
	}
	file, err := files.Open("dist/" + name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	contentType := map[string]string{".js": "text/javascript", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".webp": "image/webp"}[ext]
	if contentType == "" {
		contentType = mime.TypeByExtension(ext)
	}
	w.Header().Set("Content-Type", contentType)
	if compressed {
		w.Header().Set("Vary", "Accept-Encoding")
		if strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
			w.Header().Set("Content-Encoding", "gzip")
		} else {
			reader, err := gzip.NewReader(file)
			if err != nil {
				http.Error(w, "resource error", 500)
				return
			}
			defer reader.Close()
			io.Copy(w, reader)
			return
		}
	}
	io.Copy(w, file)
}
