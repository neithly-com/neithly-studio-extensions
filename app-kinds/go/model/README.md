# {{APP_NAME}}

An API in Go of {{PROJECT_TITLE}}, a guest of the no-code tool: the tool builds it, runs it in Dev
and watches it, and the visual editor stays for the apps in TypeScript.

- `pnpm dev` at the root starts it with the other apps, on `PORT` (`.env`, or the variables of the
  host). `pnpm build` runs `go build -o bin/app .`, which Dev starts.
- `main.go`: its routes, on the `net/http` mux of the standard library. A route is declared with its
  method (`GET /orders/{id}`): the admin API counts requests by that pattern.
- `database.go`: the database of the project, `DATABASE_URL`, opened on first use with
  `database/sql` and pgx. Its tables are those of `packages/db`, made by their migrations; none is
  made here.
- `admin.go`: the admin API the tool reads, behind `ADMIN_API_KEY`: its meta, its metrics
  (requests, latency, errors, memory) and its log. It serves no runs: the workflows stay in the
  APIs in TypeScript, which it calls over HTTP.
- `go test ./...`, `go vet ./...`.
- The editor of the tool completes and checks the Go code with `gopls`, a `tool` of `go.mod` that the
  tool starts with `go tool gopls`: leave that line in place.
