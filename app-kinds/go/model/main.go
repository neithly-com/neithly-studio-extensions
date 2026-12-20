// The app: its routes, its health, and the admin API the tool reads.
package main

import (
	"context"
	"crypto/rand"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

func newUUID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	b[6], b[8] = b[6]&0x0f|0x40, b[8]&0x3f|0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:])
}

// routes registers the routes of the app on the mux and remembers them: Go has no schema of its
// own, so /docs-json says the paths and their methods, where the tool reads the routes of every
// API. Describe their bodies with a library of your choice to say more.
type routes struct {
	mux     *http.ServeMux
	pattern []string
}

func (r *routes) handle(pattern string, handler http.HandlerFunc) {
	r.mux.HandleFunc(pattern, handler)
	r.pattern = append(r.pattern, pattern)
}

func (r *routes) document(w http.ResponseWriter, _ *http.Request) {
	paths := map[string]map[string]any{}
	for _, pattern := range r.pattern {
		method, path, _ := strings.Cut(pattern, " ")
		if paths[path] == nil {
			paths[path] = map[string]any{}
		}
		paths[path][strings.ToLower(method)] = map[string]any{"responses": map[string]any{"200": map[string]string{"description": "OK"}}}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"openapi": "3.0.0", "info": map[string]string{"title": appID, "version": "1"}, "paths": paths,
	})
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(status int) {
	w.status = status
	w.ResponseWriter.WriteHeader(status)
}

// App holds what its handlers share.
type App struct {
	settings *Settings
	log      *slog.Logger
	metrics  *Metrics
	kept     *Kept
}

func newApp(settings Settings, kept *Kept, log *slog.Logger) (*App, http.Handler) {
	started := time.Now()
	app := &App{settings: &settings, log: log, kept: kept, metrics: newMetrics(started, nil)}
	mux := http.NewServeMux()
	// Its routes: replace `hello` with your own. A route is declared with its method, which is how
	// the admin API counts it, and through `routes.handle`, which is how /docs-json lists it.
	routes := &routes{mux: mux}
	routes.handle("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	routes.handle("GET /hello", func(w http.ResponseWriter, _ *http.Request) {
		log.Info("hello")
		writeJSON(w, http.StatusOK, map[string]string{"message": "Hello from {{APP_NAME}}"})
	})
	mux.HandleFunc("GET /docs-json", routes.document)
	(&Admin{
		settings: &settings, metrics: app.metrics, kept: kept, instance: newUUID(), startedAt: started,
	}).Register(mux)
	return app, app.measure(app.localCors(mux))
}

// measure counts each request by its route as declared (`/orders/{id}`), once it is answered.
func (a *App) measure(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !measured(r.URL.Path) {
			next.ServeHTTP(w, r)
			return
		}
		started := time.Now()
		recorder := &statusWriter{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(recorder, r)
		// The mux says which pattern answered once it has served: none, for a path it does not have.
		method, route, _ := strings.Cut(r.Pattern, " ")
		if r.Pattern == "" {
			method, route = r.Method, ""
		}
		a.metrics.Record(method, route, recorder.status, float64(time.Since(started).Microseconds())/1000)
	})
}

// localCors: in development only, the console of the tool reads Local from the browser: the admin
// API answers a page of any site, as nothing answers without its key, sent as a header.
func (a *App) localCors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		reads := strings.HasPrefix(r.URL.Path, "/admin/v1") || r.URL.Path == "/docs-json"
		if !a.settings.Development() || !reads || r.Header.Get("Origin") == "" {
			next.ServeHTTP(w, r)
			return
		}
		header := w.Header()
		header.Set("Access-Control-Allow-Origin", "*")
		header.Set("Vary", "Origin")
		if r.Method == http.MethodOptions {
			header.Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE")
			header.Set("Access-Control-Allow-Headers", "authorization, content-type")
			header.Set("Access-Control-Max-Age", "600")
			if r.Header.Get("Access-Control-Request-Private-Network") == "true" {
				header.Set("Access-Control-Allow-Private-Network", "true")
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func main() {
	settings := readSettings()
	kept := &Kept{}
	log := newLogger(os.Stdout, kept, settings.LogLevel)
	app, handler := newApp(settings, kept, log)
	app.metrics.Start()
	defer app.metrics.Stop()

	server := &http.Server{Addr: ":" + settings.Port, Handler: handler, ReadHeaderTimeout: 10 * time.Second}
	stop, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	go func() {
		<-stop.Done()
		shutdown, done := context.WithTimeout(context.Background(), 10*time.Second)
		defer done()
		_ = server.Shutdown(shutdown)
	}()
	log.Info("listening", "port", settings.Port)
	if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Error("server stopped", "err", err.Error())
		os.Exit(1)
	}
}
