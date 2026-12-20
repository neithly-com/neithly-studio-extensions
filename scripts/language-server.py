#!/usr/bin/env python3
"""The language server of an app-kind extension, as the tool starts it: the model is written as a
new application, built with its own `build` script, and the `languageServer.command` of its manifest
is run in its folder. The script says `initialize`, opens a file of the model with a mistake in it
and expects the server to say what is wrong, as the editor of the tool would show it.

Usage: scripts/language-server.py <extension folder>   (e.g. app-kinds/go)
Standard library only. An extension with no `languageServer` has nothing to check."""

import json
import os
import subprocess
import sys
import tempfile
import time

# A file of each language the extensions bring, with its mistake appended: the line is plain text
# in the language of the server, so it is told what it says in the language of the extension.
MISTAKES = {"go": ("main.go", '\nfunc broken() { var x int = "text"; _ = x }\n')}


def main(extension: str) -> int:
    manifest = json.load(open(f"{extension}/extension.json"))
    server = manifest["appKind"].get("languageServer")
    if server is None:
        print(f"{manifest['id']}: no language server")
        return 0
    if server["languageId"] not in MISTAKES:
        # Pyright is a Node program that a Python model needs uv to feed: not asked here yet.
        print(f"{manifest['id']}: skipped, no mistake known for {server['languageId']}")
        return 0
    name, mistake = MISTAKES[server["languageId"]]
    with tempfile.TemporaryDirectory() as target:
        subprocess.run(["scripts/instantiate.sh", extension, target], check=True)
        build = json.load(open(f"{target}/package.json"))["scripts"]["build"]
        subprocess.run(build, shell=True, cwd=target, check=True)
        process = subprocess.Popen(
            server["command"], cwd=target, stdin=subprocess.PIPE, stdout=subprocess.PIPE
        )

        def send(message: dict) -> None:
            body = json.dumps(message).encode()
            process.stdin.write(b"Content-Length: %d\r\n\r\n" % len(body) + body)
            process.stdin.flush()

        def read() -> dict:
            header = b""
            while not header.endswith(b"\r\n\r\n"):
                chunk = process.stdout.read(1)
                if not chunk:
                    raise SystemExit("the language server stopped")
                header += chunk
            size = next(
                int(line.split(b":")[1])
                for line in header.split(b"\r\n")
                if line.lower().startswith(b"content-length")
            )
            return json.loads(process.stdout.read(size))

        uri = "file://" + target
        send(
            {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "initialize",
                "params": {
                    "processId": None,
                    "rootUri": uri,
                    "capabilities": {},
                    "workspaceFolders": [{"uri": uri, "name": "app"}],
                },
            }
        )
        while read().get("id") != 1:
            pass
        send({"jsonrpc": "2.0", "method": "initialized", "params": {}})
        text = open(f"{target}/{name}").read() + mistake
        send(
            {
                "jsonrpc": "2.0",
                "method": "textDocument/didOpen",
                "params": {
                    "textDocument": {
                        "uri": f"{uri}/{name}",
                        "languageId": server["languageId"],
                        "version": 1,
                        "text": text,
                    }
                },
            }
        )
        deadline = time.time() + 120
        try:
            while time.time() < deadline:
                message = read()
                if message.get("method") == "textDocument/publishDiagnostics":
                    found = message["params"]["diagnostics"]
                    if found:
                        print(f"{manifest['id']}: {found[0]['message']}")
                        return 0
            print("FAIL the server said nothing of the mistake")
            return 1
        finally:
            process.kill()


if __name__ == "__main__":
    sys.exit(main(sys.argv[1].rstrip("/")))
