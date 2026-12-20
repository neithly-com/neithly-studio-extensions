package main

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"sync"
	"time"
)

// The log of the app: one JSON line per event on the standard output, as OpenTelemetry and the
// other apps of the project write it, and the last lines kept in memory for the admin API.

// Levels are those of pino, which the tool reads: its numbers and its names.
var levelNumbers = map[string]int{"trace": 10, "debug": 20, "info": 30, "warn": 40, "error": 50, "fatal": 60}

const (
	maxLines = 2000
	maxBytes = 1_048_576
	maxLine  = 8192
)

func levelName(level slog.Level) string {
	switch {
	case level >= slog.LevelError+4:
		return "fatal"
	case level >= slog.LevelError:
		return "error"
	case level >= slog.LevelWarn:
		return "warn"
	case level >= slog.LevelInfo:
		return "info"
	default:
		return "debug"
	}
}

// LogLine is a kept line, numbered from 1.
type LogLine struct {
	Seq       int64   `json:"seq"`
	Time      string  `json:"time"`
	Level     string  `json:"level"`
	Message   string  `json:"message"`
	TraceID   *string `json:"traceId"`
	RunID     *string `json:"runId"`
	Text      string  `json:"text"`
	Truncated bool    `json:"truncated"`
}

// Kept is the last lines: 2,000 lines or 1 MB, whichever comes first.
type Kept struct {
	mu    sync.Mutex
	lines []LogLine
	seq   int64
	size  int
}

func (k *Kept) add(line LogLine) {
	k.mu.Lock()
	defer k.mu.Unlock()
	k.seq++
	line.Seq = k.seq
	k.lines = append(k.lines, line)
	k.size += len(line.Text)
	for len(k.lines) > maxLines || k.size > maxBytes {
		k.size -= len(k.lines[0].Text)
		k.lines = k.lines[1:]
	}
}

// Snapshot is a copy of the lines and the number of the last one.
func (k *Kept) Snapshot() ([]LogLine, int64) {
	k.mu.Lock()
	defer k.mu.Unlock()
	return append([]LogLine(nil), k.lines...), k.seq
}

type keptHandler struct {
	kept  *Kept
	out   io.Writer
	level slog.Level
	mu    *sync.Mutex
	attrs []slog.Attr
}

func (h keptHandler) Enabled(_ context.Context, level slog.Level) bool { return level >= h.level }

func (h keptHandler) Handle(_ context.Context, record slog.Record) error {
	name := levelName(record.Level)
	when := record.Time.UTC().Format(time.RFC3339Nano)
	line := map[string]any{"level": levelNumbers[name], "time": when, "msg": record.Message}
	for _, attr := range h.attrs {
		line[attr.Key] = attr.Value.Any()
	}
	record.Attrs(func(attr slog.Attr) bool {
		line[attr.Key] = attr.Value.Any()
		return true
	})
	encoded, err := json.Marshal(line)
	if err != nil {
		return err
	}
	text := string(encoded)
	truncated := len(text) > maxLine
	if truncated {
		text = text[:maxLine]
	}
	h.kept.add(LogLine{Time: when, Level: name, Message: record.Message, Text: text, Truncated: truncated})
	h.mu.Lock()
	defer h.mu.Unlock()
	_, err = h.out.Write(append(encoded, '\n'))
	return err
}

func (h keptHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	h.attrs = append(append([]slog.Attr(nil), h.attrs...), attrs...)
	return h
}

func (h keptHandler) WithGroup(string) slog.Handler { return h }

// newLogger writes to `out` and keeps the lines in `kept`, from the level given by name.
func newLogger(out io.Writer, kept *Kept, level string) *slog.Logger {
	threshold := slog.LevelInfo
	switch level {
	case "trace", "debug":
		threshold = slog.LevelDebug
	case "warn":
		threshold = slog.LevelWarn
	case "error":
		threshold = slog.LevelError
	case "fatal":
		threshold = slog.LevelError + 4
	}
	return slog.New(keptHandler{kept: kept, out: out, level: threshold, mu: &sync.Mutex{}})
}
