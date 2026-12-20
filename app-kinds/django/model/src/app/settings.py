"""The settings of Django, read from the environment as the other apps of the project: `.env` in
development, the variables of the host elsewhere. No session, no user, no Django admin: an API of
the project, which the tool watches through its own admin API (`/admin/v1`)."""

import os
from urllib.parse import unquote, urlparse

from dotenv import load_dotenv

load_dotenv()

PORT = int(os.environ.get("PORT", "{{APP_PORT}}"))
NODE_ENV = os.environ.get("NODE_ENV", "development")
LOG_LEVEL = os.environ.get("LOG_LEVEL", "info")
# The admin API answers whoever holds it; without it, it is closed and answers 404.
ADMIN_API_KEY = os.environ.get("ADMIN_API_KEY") or None
# The commit the app runs, set at deployment (by the tool for Dev).
APP_COMMIT = os.environ.get("APP_COMMIT") or None
DEVELOPMENT = NODE_ENV != "production"

DEBUG = DEVELOPMENT
# The tool and its proxy sit in front: the host is theirs to check.
ALLOWED_HOSTS = ["*"]
SECRET_KEY = os.environ.get("SECRET_KEY") or "insecure-development-key-" + "x" * 32
ROOT_URLCONF = "app.urls"
ASGI_APPLICATION = "app.asgi.application"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
USE_TZ = True
APPEND_SLASH = False

INSTALLED_APPS = ["django.contrib.contenttypes", "app"]
MIDDLEWARE = ["app.middleware.Measure", "app.middleware.LocalCors"]
LOGGING_CONFIG = None


def _database(url: str | None) -> dict:
    """`postgres://user:password@host:port/name`, as the other apps get it."""
    if url is None:
        return {"ENGINE": "django.db.backends.dummy"}
    parts = urlparse(url)
    return {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": parts.path.lstrip("/"),
        "USER": unquote(parts.username or ""),
        "PASSWORD": unquote(parts.password or ""),
        "HOST": parts.hostname or "",
        "PORT": parts.port or "",
        "CONN_MAX_AGE": 60,
    }


# The tables are those of `packages/db`, made by their migrations: `python -m django inspectdb`
# writes their models, and none of Django's own migrations touch them.
DATABASES = {"default": _database(os.environ.get("DATABASE_URL"))}
