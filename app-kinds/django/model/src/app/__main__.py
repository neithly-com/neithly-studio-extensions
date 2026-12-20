"""`python -m app`: serves the app on PORT, as the tool and the other apps expect."""

import argparse
import os

import uvicorn

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "app.settings")

from app.settings import PORT

parser = argparse.ArgumentParser()
parser.add_argument("--reload", action="store_true", help="Restart on each change: development")
args = parser.parse_args()

uvicorn.run(
    "app.asgi:application",
    host="0.0.0.0",
    port=PORT,
    reload=args.reload,
    log_config=None,
    proxy_headers=True,
)
