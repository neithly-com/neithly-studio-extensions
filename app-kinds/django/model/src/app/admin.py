"""The admin API of the app, version 1, revision 20: what the tool reads of it. It lists the
features it serves (`explicit`), and serves no runs: the workflows stay in the APIs of the tool.
Django's own admin is not installed: this is `/admin/v1`."""

import hashlib
import hmac
import uuid
from datetime import UTC, datetime
from functools import wraps

from django.conf import settings
from django.http import Http404, JsonResponse
from django.urls import path

from app.logs import LEVELS, MAX_BYTES, MAX_LINE, MAX_LINES, kept
from app.metrics import WINDOWS, Metrics

REVISION = 20
FEATURES = ["meta", "meta.app", "meta.instance", "meta.commit", "metrics", "logs", "explicit"]
INSTANCE = str(uuid.uuid4())
STARTED = datetime.now(UTC)
STARTED_AT = STARTED.isoformat()
# What this process measures of itself, from its start (see app.metrics).
METRICS = Metrics(STARTED)
MAX_READ = 500
APP_ID = "{{APP_NAME}}"


def _digest(text: str) -> bytes:
    return hashlib.sha256(text.encode()).digest()


def keyed(view):
    """Whoever holds ADMIN_API_KEY, as `Authorization: Bearer <key>`; closed without it."""

    @wraps(view)
    def guarded(request, *args, **kwargs):
        key = settings.ADMIN_API_KEY
        if key is None:
            raise Http404
        header = request.headers.get("Authorization", "")
        given = header.removeprefix("Bearer ") if header.startswith("Bearer ") else ""
        if not hmac.compare_digest(_digest(given), _digest(key)):
            return JsonResponse({"detail": "Unauthorized"}, status=401)
        return view(request, *args, **kwargs)

    return guarded


def _invalid(message: str) -> JsonResponse:
    return JsonResponse({"detail": message}, status=422)


@keyed
def read_meta(_request):
    return JsonResponse(
        {
            "api": "admin",
            "version": 1,
            "revision": REVISION,
            "features": FEATURES,
            "limits": {"runs": 0, "steps": 0},
            "now": datetime.now(UTC).isoformat(),
            "app": {"id": APP_ID},
            "branch": None,
            "commit": settings.APP_COMMIT,
            "test": False,
            "startedAt": STARTED_AT,
            "instance": {"id": INSTANCE},
        }
    )


@keyed
def read_metrics(request):
    window = request.GET.get("window", "1h")
    if window not in WINDOWS:
        return _invalid("window: " + ", ".join(WINDOWS))
    return JsonResponse({"instance": {"id": INSTANCE}, **METRICS.read(window)})


@keyed
def read_logs(request):
    query = request.GET
    try:
        after = int(query["after"]) if "after" in query else None
        limit = int(query.get("limit", MAX_READ))
    except ValueError:
        return _invalid("after and limit are integers")
    level = query.get("level")
    text = query.get("q", "")
    if (after is not None and after < 0) or not 1 <= limit <= MAX_READ:
        return _invalid(f"after is 0 or more, limit from 1 to {MAX_READ}")
    if level is not None and level not in LEVELS:
        return _invalid("level: " + ", ".join(LEVELS))
    if len(text) > 200:
        return _invalid("q is at most 200 characters")
    with kept.guard:
        lines = list(kept.lines)
        last = kept.seq
    if after is not None:
        lines = [line for line in lines if line["seq"] > after]
    if level is not None:
        lines = [line for line in lines if LEVELS[line["level"]] >= LEVELS[level]]
    if text:
        words = text.lower().split()
        lines = [line for line in lines if all(w in line["text"].lower() for w in words)]
    return JsonResponse(
        {
            "instance": {"id": INSTANCE},
            "lines": lines[-limit:],
            "first": kept.lines[0]["seq"] if kept.lines else last + 1,
            "last": last,
            "limits": {"lines": MAX_LINES, "bytes": MAX_BYTES, "line": MAX_LINE},
        }
    )


urlpatterns = [
    path("meta", read_meta),
    path("metrics", read_metrics),
    path("logs", read_logs),
]
