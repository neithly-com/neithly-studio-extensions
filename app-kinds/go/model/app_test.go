package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const key = "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk"

func serve(t *testing.T, adminKey string) http.Handler {
	t.Helper()
	kept := &Kept{}
	settings := Settings{NodeEnv: "development", AdminAPIKey: adminKey, LogLevel: "info"}
	_, handler := newApp(settings, kept, newLogger(io.Discard, kept, "info"))
	return handler
}

func get(handler http.Handler, path string, headers map[string]string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(http.MethodGet, path, nil)
	for name, value := range headers {
		request.Header.Set(name, value)
	}
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

func auth() map[string]string { return map[string]string{"Authorization": "Bearer " + key} }

func decode(t *testing.T, recorder *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var body map[string]any
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
		t.Fatalf("not JSON: %s", recorder.Body.String())
	}
	return body
}

func TestHealthAnswers(t *testing.T) {
	if body := decode(t, get(serve(t, key), "/health", nil)); body["status"] != "ok" {
		t.Fatalf("health: %v", body)
	}
}

func TestAdminAPIIsClosedWithoutAKeyAndRefusesAnother(t *testing.T) {
	if code := get(serve(t, ""), "/admin/v1/meta", nil).Code; code != 404 {
		t.Fatalf("closed: %d", code)
	}
	handler := serve(t, key)
	if code := get(handler, "/admin/v1/meta", map[string]string{"Authorization": "Bearer no"}).Code; code != 401 {
		t.Fatalf("wrong key: %d", code)
	}
	if code := get(handler, "/admin/v1/meta", nil).Code; code != 401 {
		t.Fatalf("no key: %d", code)
	}
}

func TestMetaListsWhatItServesAndNamesTheApp(t *testing.T) {
	meta := decode(t, get(serve(t, key), "/admin/v1/meta", auth()))
	if meta["revision"] != float64(20) || meta["app"].(map[string]any)["id"] != "{{APP_NAME}}" {
		t.Fatalf("meta: %v", meta)
	}
	features := meta["features"].([]any)
	for _, feature := range features {
		if feature == "runs" {
			t.Fatal("it serves no runs")
		}
	}
	if features[len(features)-1] != "explicit" {
		t.Fatalf("features: %v", features)
	}
}

func TestLogsKeepsTheLastLinesAndReadsAfterOne(t *testing.T) {
	handler := serve(t, key)
	get(handler, "/hello", nil)
	logs := decode(t, get(handler, "/admin/v1/logs", auth()))
	found := false
	for _, line := range logs["lines"].([]any) {
		found = found || line.(map[string]any)["message"] == "hello"
	}
	if !found {
		t.Fatalf("no hello line: %v", logs)
	}
	after := decode(t, get(handler, "/admin/v1/logs?after="+jsonNumber(logs["last"]), auth()))
	if len(after["lines"].([]any)) != 0 {
		t.Fatalf("lines after the last: %v", after["lines"])
	}
}

func jsonNumber(value any) string {
	encoded, _ := json.Marshal(value)
	return string(encoded)
}

func TestLogsRefusesWhatItCannotRead(t *testing.T) {
	handler := serve(t, key)
	for _, path := range []string{"?level=loud", "?limit=0", "?after=x"} {
		if code := get(handler, "/admin/v1/logs"+path, auth()).Code; code != 422 {
			t.Fatalf("%s: %d", path, code)
		}
	}
}

func TestDocumentsItsRoutesWhereTheToolReadsThem(t *testing.T) {
	paths := decode(t, get(serve(t, key), "/docs-json", nil))["paths"].(map[string]any)
	if _, ok := paths["/hello"].(map[string]any)["get"]; !ok {
		t.Fatalf("paths: %v", paths)
	}
	for path := range paths {
		if strings.HasPrefix(path, "/admin/") {
			t.Fatalf("the admin API is not listed: %s", path)
		}
	}
}

func TestAnswersAPageOfAnySiteInDevelopmentOnly(t *testing.T) {
	answer := get(serve(t, key), "/admin/v1/meta", map[string]string{"Origin": "http://localhost:5173", "Authorization": "Bearer " + key})
	if answer.Header().Get("Access-Control-Allow-Origin") != "*" {
		t.Fatal("no CORS header in development")
	}
	if get(serve(t, key), "/health", map[string]string{"Origin": "http://x"}).Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatal("CORS on a route that is not read by the console")
	}
	production := Settings{NodeEnv: "production", AdminAPIKey: key}
	kept := &Kept{}
	_, handler := newApp(production, kept, newLogger(io.Discard, kept, "info"))
	if get(handler, "/admin/v1/meta", map[string]string{"Origin": "http://x", "Authorization": "Bearer " + key}).Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatal("CORS in production")
	}
}

func TestServesItsMeasuresByRouteLeavingOutHealthAndAdmin(t *testing.T) {
	handler := serve(t, key)
	get(handler, "/hello", nil)
	get(handler, "/health", nil)
	get(handler, "/nowhere", nil)
	read := decode(t, get(handler, "/admin/v1/metrics", auth()))
	routes := map[string]bool{}
	for _, item := range read["routes"].([]any) {
		route := item.(map[string]any)
		routes[route["method"].(string)+" "+route["route"].(string)] = true
	}
	if !routes["GET /hello"] || routes["GET /health"] || len(routes) != 1 {
		t.Fatalf("routes: %v", routes)
	}
	total := 0.0
	for _, count := range read["unmatched"].([]any) {
		total += count.(float64)
	}
	if total < 1 || read["instance"].(map[string]any)["id"] == "" {
		t.Fatalf("unmatched %v: %v", total, read["instance"])
	}
	day := decode(t, get(handler, "/admin/v1/metrics?window=24h", auth()))
	if day["bucket"] != "1h" || len(day["buckets"].([]any)) != 24 {
		t.Fatalf("day: %v", day["bucket"])
	}
	if code := get(handler, "/admin/v1/metrics?window=1y", auth()).Code; code != 422 {
		t.Fatalf("window: %d", code)
	}
}

func TestCountsRequestsByRouteAndBucketWithTheirErrors(t *testing.T) {
	start := time.Date(2026, 11, 10, 12, 10, 0, 0, time.UTC)
	at := func(minutes float64) int64 { return start.UnixMilli() + int64(minutes*60_000) }
	now := at(5)
	metrics := newMetrics(start, func() int64 { return now })
	metrics.Record("GET", "/orders/{id}", 200, 12)
	metrics.Record("GET", "/orders/{id}", 404, 3)
	now = at(6)
	metrics.Record("GET", "/orders/{id}", 500, 90)
	metrics.Record("GET", "", 404, 1)

	read := metrics.Read("1h")
	routes := read["routes"].([]routeRead)
	if len(routes) != 1 {
		t.Fatalf("routes: %v", routes)
	}
	route := routes[0]
	last := func(values []int) []int { return values[len(values)-2:] }
	if got := last(route.Requests); got[0] != 2 || got[1] != 1 {
		t.Fatalf("requests: %v", got)
	}
	if got := last(route.ClientErrors); got[0] != 1 || got[1] != 0 {
		t.Fatalf("client errors: %v", got)
	}
	if got := last(route.ServerErrors); got[0] != 0 || got[1] != 1 {
		t.Fatalf("server errors: %v", got)
	}
	unmatched := read["unmatched"].([]int)
	if unmatched[len(unmatched)-1] != 1 || len(read["buckets"].([]string)) != 60 || read["bucket"] != "1m" {
		t.Fatalf("read: %v", read["bucket"])
	}
	// It started 6 minutes ago: the measures count from its start.
	if read["from"] != "2026-11-10T12:10:00.000Z" {
		t.Fatalf("from: %v", read["from"])
	}
}

func TestSamplesItsProcess(t *testing.T) {
	start := time.Date(2026, 11, 10, 12, 10, 0, 0, time.UTC)
	metrics := newMetrics(start, func() int64 { return start.UnixMilli() + 60_000 })
	metrics.Sample()
	process := metrics.Read("24h")["process"].(map[string]any)
	memory := process["rss"].([]*float64)
	if memory[len(memory)-1] == nil || *memory[len(memory)-1] <= 0 {
		t.Fatal("no memory sampled")
	}
	if len(process) != 3 {
		t.Fatalf("process: %v", process)
	}
}

func TestPercentilesAreInterpolatedInTheirBucket(t *testing.T) {
	durations := make([]int, len(durationBounds)+1)
	if percentile(durations, 0.5) != nil {
		t.Fatal("a percentile without a request")
	}
	durations[1] = 10 // between 5 and 10 ms
	if got := percentile(durations, 0.5); *got != 7.5 {
		t.Fatalf("p50: %v", *got)
	}
	durations[len(durations)-1] = 90 // past the last bound
	if got := percentile(durations, 0.99); *got != durationBounds[len(durationBounds)-1] {
		t.Fatalf("p99: %v", *got)
	}
}
