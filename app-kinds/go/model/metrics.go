package main

import (
	"math"
	"os"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

// What the app measures of itself, in memory, for the admin API (`metrics`): its process each
// minute, and its HTTP requests by route, as the APIs of the tool do. Nothing is kept past a
// restart; several instances each answer for themselves. Go has no event loop delay: that measure
// is left out, and the console shows what is there.

// durationBounds, in milliseconds, are those OpenTelemetry advises for
// `http.server.request.duration` (0.005 s to 10 s). A request counts in the first bucket it fits,
// or past the last one.
var durationBounds = []float64{5, 10, 25, 50, 75, 100, 250, 500, 750, 1000, 2500, 5000, 7500, 10_000}

const (
	minute = 60_000
	hour   = 3_600_000
	mb     = 1024 * 1024
)

type window struct {
	bucket string
	size   int64
	count  int
}

// windows of a read: the last hour by minute, the last 24 hours by hour.
var windows = map[string]window{"1h": {"1m", minute, 60}, "24h": {"1h", hour, 24}}

// measured says whether a path counts: not the health checks nor the admin API, called all the time.
func measured(path string) bool {
	return path != "/health" && !strings.HasPrefix(path, "/admin/")
}

type routeKey struct{ method, route string }

type routeCounts struct {
	requests, clientErrors, serverErrors int
	durations                            []int
}

type sample struct{ rss, cpu float64 }

type bucket struct {
	start     int64
	routes    map[routeKey]*routeCounts
	unmatched int
	samples   []sample
}

func newBucket(start int64) *bucket {
	return &bucket{start: start, routes: map[routeKey]*routeCounts{}}
}

// buckets of one size, the current one last, those older than `count` dropped.
type buckets struct {
	size  int64
	count int
	list  []*bucket
}

func (b *buckets) at(now int64) *bucket {
	start := now / b.size * b.size
	if len(b.list) == 0 || b.list[len(b.list)-1].start != start {
		b.list = append(b.list, newBucket(start))
		oldest := start - int64(b.count-1)*b.size
		kept := b.list[:0]
		for _, item := range b.list {
			if item.start >= oldest {
				kept = append(kept, item)
			}
		}
		b.list = kept
	}
	return b.list[len(b.list)-1]
}

// window gives the `count` buckets that end with the one of `now`, oldest first: empty where none.
func (b *buckets) window(now int64) []*bucket {
	current := now / b.size * b.size
	byStart := map[int64]*bucket{}
	for _, item := range b.list {
		byStart[item.start] = item
	}
	out := make([]*bucket, b.count)
	for index := range out {
		start := current - int64(b.count-1-index)*b.size
		if item, ok := byStart[start]; ok {
			out[index] = item
		} else {
			out[index] = newBucket(start)
		}
	}
	return out
}

// percentile of durations counted by bucket, interpolated in its bucket; past the last bound, the
// last bound. nil without a request.
func percentile(durations []int, p float64) *float64 {
	total := 0
	for _, count := range durations {
		total += count
	}
	if total == 0 {
		return nil
	}
	rank := p * float64(total)
	seen := 0
	last := durationBounds[len(durationBounds)-1]
	for index, count := range durations {
		if count > 0 && float64(seen+count) >= rank {
			if index >= len(durationBounds) {
				return &last
			}
			lower := 0.0
			if index > 0 {
				lower = durationBounds[index-1]
			}
			upper := durationBounds[index]
			value := math.Round((lower+(rank-float64(seen))/float64(count)*(upper-lower))*10) / 10
			return &value
		}
		seen += count
	}
	return &last
}

// rss is the memory the process holds now, in bytes: from /proc on Linux, else what Go has taken.
func rss() float64 {
	if data, err := os.ReadFile("/proc/self/statm"); err == nil {
		if fields := strings.Fields(string(data)); len(fields) > 1 {
			if pages, err := strconv.ParseInt(fields[1], 10, 64); err == nil {
				return float64(pages * int64(os.Getpagesize()))
			}
		}
	}
	var stats runtime.MemStats
	runtime.ReadMemStats(&stats)
	return float64(stats.Sys)
}

func cpuSeconds() float64 {
	var usage syscall.Rusage
	if syscall.Getrusage(syscall.RUSAGE_SELF, &usage) != nil {
		return 0
	}
	return float64(usage.Utime.Sec+usage.Stime.Sec) + float64(usage.Utime.Usec+usage.Stime.Usec)/1e6
}

func iso(milliseconds int64) string {
	return time.UnixMilli(milliseconds).UTC().Format("2006-01-02T15:04:05.000Z")
}

// Metrics is what the process measures of itself since it started.
type Metrics struct {
	startedAt time.Time
	clock     func() int64
	mu        sync.Mutex
	minutes   *buckets
	hours     *buckets
	cpu       float64
	cpuAt     time.Time
	stop      chan struct{}
}

func newMetrics(startedAt time.Time, clock func() int64) *Metrics {
	if clock == nil {
		clock = func() int64 { return time.Now().UnixMilli() }
	}
	return &Metrics{
		startedAt: startedAt,
		clock:     clock,
		minutes:   &buckets{size: minute, count: windows["1h"].count},
		hours:     &buckets{size: hour, count: windows["24h"].count},
		cpu:       cpuSeconds(),
		cpuAt:     time.Now(),
	}
}

// Start samples the process each minute, until Stop.
func (m *Metrics) Start() {
	m.stop = make(chan struct{})
	go func() {
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				m.Sample()
			case <-m.stop:
				return
			}
		}
	}()
}

func (m *Metrics) Stop() {
	if m.stop != nil {
		close(m.stop)
		m.stop = nil
	}
}

// Record counts a request by its route as declared; an empty route is one that matched none.
func (m *Metrics) Record(method, route string, status int, duration float64) {
	now := m.clock()
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, item := range []*bucket{m.minutes.at(now), m.hours.at(now)} {
		if route == "" {
			item.unmatched++
			continue
		}
		key := routeKey{method, route}
		counts := item.routes[key]
		if counts == nil {
			counts = &routeCounts{durations: make([]int, len(durationBounds)+1)}
			item.routes[key] = counts
		}
		counts.requests++
		if status >= 500 {
			counts.serverErrors++
		} else if status >= 400 {
			counts.clientErrors++
		}
		index := sort.SearchFloat64s(durationBounds, duration)
		counts.durations[index]++
	}
}

// measure reads what the process uses now, and its share of one core since the sample before.
func (m *Metrics) measure() sample {
	elapsed := time.Since(m.cpuAt).Seconds()
	used := cpuSeconds() - m.cpu
	share := 0.0
	if elapsed > 0 {
		share = used / elapsed
	}
	return sample{rss: rss(), cpu: share}
}

func (m *Metrics) Sample() {
	now := m.clock()
	m.mu.Lock()
	defer m.mu.Unlock()
	taken := m.measure()
	m.cpu = cpuSeconds()
	m.cpuAt = time.Now()
	m.minutes.at(now).samples = append(m.minutes.at(now).samples, taken)
	m.hours.at(now).samples = append(m.hours.at(now).samples, taken)
}

type routeRead struct {
	Method       string         `json:"method"`
	Route        string         `json:"route"`
	Requests     []int          `json:"requests"`
	ClientErrors []int          `json:"clientErrors"`
	ServerErrors []int          `json:"serverErrors"`
	P95          []*float64     `json:"p95"`
	Durations    map[string]any `json:"durations"`
}

func round(value float64, digits int) float64 {
	scale := math.Pow(10, float64(digits))
	return math.Round(value*scale) / scale
}

// Read gives a window of the measures, by bucket, oldest first, the current one last.
func (m *Metrics) Read(name string) map[string]any {
	now := m.clock()
	size := windows[name]
	m.mu.Lock()
	defer m.mu.Unlock()
	source := m.minutes
	if name == "24h" {
		source = m.hours
	}
	list := source.window(now)
	keys := map[routeKey]bool{}
	for _, item := range list {
		for key := range item.routes {
			keys[key] = true
		}
	}
	routes := []routeRead{}
	for key := range keys {
		read := routeRead{Method: key.method, Route: key.route}
		every := make([]int, len(durationBounds)+1)
		for _, item := range list {
			counts := item.routes[key]
			if counts == nil {
				read.Requests = append(read.Requests, 0)
				read.ClientErrors = append(read.ClientErrors, 0)
				read.ServerErrors = append(read.ServerErrors, 0)
				read.P95 = append(read.P95, nil)
				continue
			}
			read.Requests = append(read.Requests, counts.requests)
			read.ClientErrors = append(read.ClientErrors, counts.clientErrors)
			read.ServerErrors = append(read.ServerErrors, counts.serverErrors)
			read.P95 = append(read.P95, percentile(counts.durations, 0.95))
			for index, count := range counts.durations {
				every[index] += count
			}
		}
		read.Durations = map[string]any{
			"p50": percentile(every, 0.5), "p95": percentile(every, 0.95), "p99": percentile(every, 0.99),
		}
		routes = append(routes, read)
	}
	total := func(read routeRead) int {
		sum := 0
		for _, count := range read.Requests {
			sum += count
		}
		return sum
	}
	sort.Slice(routes, func(a, b int) bool {
		if total(routes[a]) != total(routes[b]) {
			return total(routes[a]) > total(routes[b])
		}
		return routes[a].Route < routes[b].Route
	})

	starts := make([]string, len(list))
	unmatched := make([]int, len(list))
	// An hour is its minutes: the mean of the processor, the highest of the memory.
	memory := make([]*float64, len(list))
	processor := make([]*float64, len(list))
	for index, item := range list {
		starts[index] = iso(item.start)
		unmatched[index] = item.unmatched
		if len(item.samples) == 0 {
			continue
		}
		highest, sum := 0.0, 0.0
		for _, taken := range item.samples {
			highest = math.Max(highest, taken.rss/mb)
			sum += taken.cpu
		}
		rssValue, cpuValue := round(highest, 3), round(sum/float64(len(item.samples)), 3)
		memory[index], processor[index] = &rssValue, &cpuValue
	}
	live := m.measure()
	started := m.startedAt.UnixMilli() / 1000 * 1000
	return map[string]any{
		"now":            iso(now),
		"startedAt":      iso(started),
		"window":         name,
		"bucket":         size.bucket,
		"buckets":        starts,
		"from":           iso(max(list[0].start, started)),
		"durationBounds": durationBounds,
		"process": map[string]any{
			"rss": memory, "cpu": processor,
			"current": map[string]any{"rss": round(live.rss/mb, 1), "cpu": round(live.cpu, 3)},
		},
		"routes":    routes,
		"unmatched": unmatched,
	}
}
