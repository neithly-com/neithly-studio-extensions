# {{APP_NAME}}

An API in Python (Django) of {{PROJECT_TITLE}}, a guest of the no-code tool: the tool builds it,
runs it in Dev and watches it, and the visual editor stays for the apps in TypeScript.

- `pnpm dev` at the root starts it with the other apps, on `PORT` (`.env`). `uv sync` installs it.
- `src/app/views.py` and `src/app/urls.py`: its routes. The tool lists them from `/docs-json`, with the
  methods of each view: a class-based view's own, those of `require_http_methods` (`require_GET`…),
  else `get`. Django's own admin is not installed:
  `/admin/v1` is the admin API of the tool.
- `src/app/settings.py`: reads `.env`. `DATABASE_URL` is Postgres, the database of the project; its
  tables are those of `packages/db`, made by their migrations. `uv run python -m django inspectdb
  --settings=app.settings` writes their models; none of Django's migrations touch them.
- `src/app/admin.py`: the admin API the tool reads, behind `ADMIN_API_KEY`: its meta, its metrics
  (requests, latency, errors, memory) and its log. It serves no runs: the workflows stay in the
  APIs in TypeScript, which it calls over HTTP.
- `uv run pytest`, `uv run ruff check`.
