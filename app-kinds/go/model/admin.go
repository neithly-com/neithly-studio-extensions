package main

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// The admin API of the app, version 1, revision 20: what the tool reads of it. It lists the
// features it serves (`explicit`), and serves no runs: the workflows stay in the APIs of the tool.

const (
	adminRevision = 20
	maxRead       = 500
	// appID is its folder in apps/, which the tool knows it by.
	appID = "{{APP_NAME}}"
)

var adminFeatures = []string{"meta", "meta.app", "meta.instance", "meta.commit", "metrics", "logs", "explicit"}

// Admin serves `/admin/v1`.
type Admin struct {
	settings  *Settings
	metrics   *Metrics
	kept      *Kept
	instance  string
	startedAt time.Time
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func problem(w http.ResponseWriter, status int, detail string) {
	writeJSON(w, status, map[string]string{"detail": detail})
}

// keyed lets through whoever holds ADMIN_API_KEY, as `Authorization: Bearer <key>`; it is closed
// without one.
func (a *Admin) keyed(handler http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if a.settings.AdminAPIKey == "" {
			http.NotFound(w, r)
			return
		}
		given, _ := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !strings.HasPrefix(r.Header.Get("Authorization"), "Bearer ") {
			given = ""
		}
		// Hashed first, so that the comparison does not tell the length of the key.
		want, have := sha256.Sum256([]byte(a.settings.AdminAPIKey)), sha256.Sum256([]byte(given))
		if subtle.ConstantTimeCompare(want[:], have[:]) != 1 {
			problem(w, http.StatusUnauthorized, "Unauthorized")
			return
		}
		handler(w, r)
	}
}

// Register adds the routes of the admin API to a mux.
func (a *Admin) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /admin/v1/meta", a.keyed(a.meta))
	mux.HandleFunc("GET /admin/v1/metrics", a.keyed(a.readMetrics))
	mux.HandleFunc("GET /admin/v1/logs", a.keyed(a.readLogs))
}

func (a *Admin) meta(w http.ResponseWriter, _ *http.Request) {
	var commit any
	if a.settings.AppCommit != "" {
		commit = a.settings.AppCommit
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"api":       "admin",
		"version":   1,
		"revision":  adminRevision,
		"features":  adminFeatures,
		"limits":    map[string]int{"runs": 0, "steps": 0},
		"now":       time.Now().UTC().Format(time.RFC3339Nano),
		"app":       map[string]string{"id": appID},
		"branch":    nil,
		"commit":    commit,
		"test":      false,
		"startedAt": a.startedAt.UTC().Format(time.RFC3339Nano),
		"instance":  map[string]string{"id": a.instance},
	})
}

func (a *Admin) readMetrics(w http.ResponseWriter, r *http.Request) {
	name := r.URL.Query().Get("window")
	if name == "" {
		name = "1h"
	}
	if _, ok := windows[name]; !ok {
		problem(w, http.StatusUnprocessableEntity, "window: 1h, 24h")
		return
	}
	read := a.metrics.Read(name)
	read["instance"] = map[string]string{"id": a.instance}
	writeJSON(w, http.StatusOK, read)
}

func (a *Admin) readLogs(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	invalid := func(detail string) { problem(w, http.StatusUnprocessableEntity, detail) }
	after := int64(-1)
	if value := query.Get("after"); value != "" {
		parsed, err := strconv.ParseInt(value, 10, 64)
		if err != nil || parsed < 0 {
			invalid("after is an integer, 0 or more")
			return
		}
		after = parsed
	}
	limit := maxRead
	if value := query.Get("limit"); value != "" {
		parsed, err := strconv.Atoi(value)
		if err != nil || parsed < 1 || parsed > maxRead {
			invalid("limit is an integer from 1 to 500")
			return
		}
		limit = parsed
	}
	level := query.Get("level")
	if _, ok := levelNumbers[level]; level != "" && !ok {
		invalid("level: trace, debug, info, warn, error, fatal")
		return
	}
	text := query.Get("q")
	if len(text) > 200 {
		invalid("q is at most 200 characters")
		return
	}
	all, last := a.kept.Snapshot()
	words := strings.Fields(strings.ToLower(text))
	lines := []LogLine{}
	for _, line := range all {
		if after >= 0 && line.Seq <= after {
			continue
		}
		if level != "" && levelNumbers[line.Level] < levelNumbers[level] {
			continue
		}
		matches := true
		for _, word := range words {
			matches = matches && strings.Contains(strings.ToLower(line.Text), word)
		}
		if matches {
			lines = append(lines, line)
		}
	}
	if len(lines) > limit {
		lines = lines[len(lines)-limit:]
	}
	first := last + 1
	if len(all) > 0 {
		first = all[0].Seq
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"instance": map[string]string{"id": a.instance},
		"lines":    lines,
		"first":    first,
		"last":     last,
		"limits":   map[string]int{"lines": maxLines, "bytes": maxBytes, "line": maxLine},
	})
}
