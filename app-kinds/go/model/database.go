package main

import (
	"database/sql"
	"errors"
	"sync"

	// The driver of Postgres, for the database of the project.
	_ "github.com/jackc/pgx/v5/stdlib"
)

// The database of the project, through database/sql. Its tables are those of `packages/db`, made
// by their migrations: the app reads and writes them, it makes none. The pool opens on first use,
// so an app without DATABASE_URL still starts.
var (
	once sync.Once
	pool *sql.DB
	fail error
)

func database(settings Settings) (*sql.DB, error) {
	once.Do(func() {
		if settings.DatabaseURL == "" {
			fail = errors.New("DATABASE_URL is not set: the app has no database")
			return
		}
		pool, fail = sql.Open("pgx", settings.DatabaseURL)
	})
	return pool, fail
}
