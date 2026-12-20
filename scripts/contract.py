#!/usr/bin/env python3
"""The contract of the admin API (`/admin/v1`, revision 20) that every app-kind extension keeps,
whatever its language: the tool reads an app the same way. The extension is written as the tool
writes a new application, built with its own `build` script, started as its `run.start` says, and
read over HTTP, closed then open.

Usage: scripts/contract.py <extension folder>   (e.g. app-kinds/go)
Standard library only: the language of the extension is not this script's."""

import json
import os
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

KEY = "k" * 32
LEVELS = ["trace", "debug", "info", "warn", "error", "fatal"]
BOUNDS = [5, 10, 25, 50, 75, 100, 250, 500, 750, 1000, 2500, 5000, 7500, 10_000]
failures: list[str] = []


def check(condition: bool, what: str) -> None:
    if not condition:
        failures.append(what)
        print(f"  FAIL {what}")


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def call(port: int, path: str, key: str | None = None) -> tuple[int, object]:
    request = urllib.request.Request(f"http://127.0.0.1:{port}{path}")
    if key is not None:
        request.add_header("Authorization", f"Bearer {key}")
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        return error.code, None


class Server:
    """The app, started as the executor starts it: in its folder, on a PORT, built."""

    def __init__(self, folder: str, start: list[str], key: str | None):
        self.port = free_port()
        env = {**os.environ, "PORT": str(self.port), "NODE_ENV": "production", "LOG_LEVEL": "info"}
        env.pop("ADMIN_API_KEY", None)
        env.pop("DATABASE_URL", None)
        if key is not None:
            env["ADMIN_API_KEY"] = key
        self.process = subprocess.Popen(
            start, cwd=folder, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
            start_new_session=True,
        )

    def __enter__(self):
        for _ in range(100):
            if self.process.poll() is not None:
                raise SystemExit(f"the app stopped: {self.process.stderr.read().decode()[-2000:]}")
            try:
                if call(self.port, "/health")[0] == 200:
                    return self
            except OSError:
                time.sleep(0.2)
        raise SystemExit("the app did not answer /health in 20 s")

    def __exit__(self, *_):
        os.killpg(self.process.pid, signal.SIGTERM)
        self.process.wait(timeout=20)


def closed(port: int) -> None:
    print(" closed without ADMIN_API_KEY")
    for path in ("/admin/v1/meta", "/admin/v1/metrics", "/admin/v1/logs"):
        check(call(port, path)[0] == 404, f"{path} answers 404 without a key set")
        check(call(port, path, KEY)[0] == 404, f"{path} answers 404 whoever asks")


def opened(port: int) -> None:
    print(" open with ADMIN_API_KEY")
    for path in ("/admin/v1/meta", "/admin/v1/metrics", "/admin/v1/logs"):
        check(call(port, path)[0] == 401, f"{path} answers 401 without a key")
        check(call(port, path, "wrong")[0] == 401, f"{path} answers 401 to another key")

    status, meta = call(port, "/admin/v1/meta", KEY)
    check(status == 200 and isinstance(meta, dict), "meta answers 200")
    meta = meta or {}
    check(meta.get("api") == "admin" and meta.get("version") == 1, "meta names the admin API v1")
    check(meta.get("revision") == 20, "meta says revision 20")
    features = meta.get("features", [])
    check(features[-1:] == ["explicit"], "features end with explicit")
    check({"meta", "metrics", "logs"} <= set(features), "features list meta, metrics, logs")
    check(not {"runs", "workflows", "instances"} & set(features), "no runs, no workflows")
    check(meta.get("limits") == {"runs": 0, "steps": 0}, "limits of runs and steps are 0")
    check(bool(meta.get("app", {}).get("id")), "meta says the app")
    check(bool(meta.get("instance", {}).get("id")), "meta says the instance")
    check(meta.get("test") is False and meta.get("branch") is None, "no test mode, no branch")
    check(all(meta.get(name) for name in ("now", "startedAt")), "meta says now and startedAt")

    for path in ("/hello", "/hello", "/health", "/nowhere"):
        call(port, path)

    status, read = call(port, "/admin/v1/metrics", KEY)
    check(status == 200 and isinstance(read, dict), "metrics answers 200")
    read = read or {}
    check(read.get("window") == "1h" and read.get("bucket") == "1m", "metrics is the last hour by minute")
    count = len(read.get("buckets", []))
    check(count == 60, "an hour has 60 buckets")
    check(read.get("durationBounds") == BOUNDS, "durations are bounded as OpenTelemetry advises")
    check(read.get("instance", {}).get("id") == meta.get("instance", {}).get("id"),
          "metrics and meta name the same instance")
    routes = {(r["method"], r["route"]): r for r in read.get("routes", [])}
    hello = routes.get(("GET", "/hello"))
    check(hello is not None, "GET /hello is counted by its route as declared")
    if hello:
        check(sum(hello["requests"]) == 2, "its two requests are counted")
        for name in ("requests", "clientErrors", "serverErrors", "p95"):
            check(len(hello[name]) == count, f"{name} has one value per bucket")
        check(set(hello["durations"]) == {"p50", "p95", "p99"}, "durations say p50, p95, p99")
        check(hello["durations"]["p50"] is not None, "p50 is known once requests were made")
    check(not any(path.startswith(("/health", "/admin")) for _, path in routes),
          "health and the admin API are not counted")
    check(len(read.get("unmatched", [])) == count and sum(read.get("unmatched", [])) >= 1,
          "a path with no route is counted as unmatched")
    process = read.get("process", {})
    check({"rss", "cpu", "current"} <= set(process), "process says memory, processor and now")
    check(process.get("current", {}).get("rss", 0) > 0, "the memory now is known")

    day = call(port, "/admin/v1/metrics?window=24h", KEY)[1] or {}
    check(day.get("bucket") == "1h" and len(day.get("buckets", [])) == 24, "a day is 24 hours")
    check(call(port, "/admin/v1/metrics?window=1y", KEY)[0] == 422, "an unknown window is refused")

    status, logs = call(port, "/admin/v1/logs", KEY)
    check(status == 200 and isinstance(logs, dict), "logs answers 200")
    logs = logs or {}
    lines = logs.get("lines", [])
    check(any(line.get("message") == "hello" for line in lines), "the line of /hello is kept")
    for line in lines[:3]:
        check({"seq", "time", "level", "message", "text", "truncated"} <= set(line), "a line has its fields")
        check(line.get("level") in LEVELS, "a line has the level of pino by name")
        try:
            json.loads(line.get("text", ""))
            parsed = True
        except ValueError:
            parsed = False
        check(parsed, "a line is kept as the JSON line it wrote")
    seqs = [line["seq"] for line in lines]
    check(seqs == sorted(seqs) and len(set(seqs)) == len(seqs), "lines are numbered in order")
    check(logs.get("last", 0) >= max(seqs, default=0) and logs.get("first", 0) >= 1, "first and last")
    check(set(logs.get("limits", {})) == {"lines", "bytes", "line"}, "logs say their limits")
    after = call(port, f"/admin/v1/logs?after={logs.get('last', 0)}", KEY)[1] or {}
    check(all(line["seq"] > logs.get("last", 0) for line in after.get("lines", [])), "after reads the next lines")
    one = call(port, "/admin/v1/logs?limit=1", KEY)[1] or {}
    check(len(one.get("lines", [])) == 1, "limit cuts to the last lines")
    found = call(port, "/admin/v1/logs?q=HELLO", KEY)[1] or {}
    check(found.get("lines") and all("hello" in line["text"].lower() for line in found["lines"]),
          "q finds the words of a line, whatever their case")
    errors = call(port, "/admin/v1/logs?level=error", KEY)[1] or {}
    check(all(LEVELS.index(line["level"]) >= LEVELS.index("error") for line in errors.get("lines", [])),
          "level keeps that level and above")
    for bad in ("level=loud", "limit=0", "limit=501", "after=x", "after=-1"):
        check(call(port, f"/admin/v1/logs?{bad}", KEY)[0] == 422, f"logs refuses {bad}")

    status, document = call(port, "/docs-json")
    check(status == 200 and isinstance(document, dict), "/docs-json answers 200")
    paths = (document or {}).get("paths", {})
    check("/hello" in paths, "/docs-json lists the routes of the app")
    # The console reads a route from the method under its path: a path with none is no route.
    check("get" in {method.lower() for method in paths.get("/hello", {})},
          "/docs-json gives each route its HTTP method")
    check(not any(path.startswith("/admin/") for path in paths), "it leaves the admin API out")


def main() -> None:
    folder = sys.argv[1].rstrip("/")
    manifest = json.load(open(f"{folder}/extension.json"))
    run = manifest["appKind"]["run"]
    with tempfile.TemporaryDirectory() as parent:
        target = os.path.join(parent, "demo")
        subprocess.run([os.path.join(os.path.dirname(__file__), "instantiate.sh"), folder, target], check=True)
        build = json.load(open(f"{target}/package.json"))["scripts"]["build"]
        print(f"{manifest['id']}: {build}")
        subprocess.run(build, shell=True, cwd=target, check=True)
        check(os.path.exists(os.path.join(target, run["built"])), f"the build leaves {run['built']}")
        with Server(target, run["start"], None) as server:
            closed(server.port)
        with Server(target, run["start"], KEY) as server:
            opened(server.port)
    if failures:
        print(f"{manifest['id']}: {len(failures)} failure(s)")
        sys.exit(1)
    print(f"{manifest['id']}: the contract holds")


if __name__ == "__main__":
    main()
