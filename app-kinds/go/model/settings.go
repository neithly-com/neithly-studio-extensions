package main

import (
	"bufio"
	"os"
	"strings"
)

// Settings is what the app reads from its environment, as the other apps of the project: `.env` in
// development, the variables of the host elsewhere.
type Settings struct {
	Port     string
	NodeEnv  string
	LogLevel string
	// AdminAPIKey opens the admin API to whoever holds it; empty, it is closed and answers 404.
	AdminAPIKey string
	DatabaseURL string
	// AppCommit is the commit the app runs, set at deployment (by the tool for Dev).
	AppCommit string
}

func (s Settings) Development() bool { return s.NodeEnv != "production" }

// loadDotEnv sets the variables of a `.env` file that the host has not set.
func loadDotEnv(path string) {
	file, err := os.Open(path)
	if err != nil {
		return
	}
	defer file.Close()
	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		name, value, found := strings.Cut(line, "=")
		if line == "" || strings.HasPrefix(line, "#") || !found {
			continue
		}
		name = strings.TrimSpace(name)
		if _, set := os.LookupEnv(name); !set {
			os.Setenv(name, strings.Trim(strings.TrimSpace(value), `"'`))
		}
	}
}

func readSettings() Settings {
	loadDotEnv(".env")
	get := func(name, fallback string) string {
		if value := os.Getenv(name); value != "" {
			return value
		}
		return fallback
	}
	return Settings{
		Port:        get("PORT", "{{APP_PORT}}"),
		NodeEnv:     get("NODE_ENV", "development"),
		LogLevel:    get("LOG_LEVEL", "info"),
		AdminAPIKey: os.Getenv("ADMIN_API_KEY"),
		DatabaseURL: os.Getenv("DATABASE_URL"),
		AppCommit:   os.Getenv("APP_COMMIT"),
	}
}
