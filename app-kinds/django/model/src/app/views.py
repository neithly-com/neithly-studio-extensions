"""The routes of the app: replace `hello` with your own."""

import logging

from django.http import JsonResponse
from django.urls import get_resolver

APP_ID = "{{APP_NAME}}"
log = logging.getLogger(APP_ID)


def health(_request):
    return JsonResponse({"status": "ok"})


def hello(_request):
    """A route of the app."""
    log.info("hello")
    return JsonResponse({"message": "Hello from {{APP_NAME}}"})


def _routes(patterns, prefix=""):
    for pattern in patterns:
        route = prefix + str(pattern.pattern)
        if hasattr(pattern, "url_patterns"):
            yield from _routes(pattern.url_patterns, route)
        else:
            yield "/" + route


def docs(_request):
    """What the tool reads of the routes of every API, as an OpenAPI document where Django has no
    schema of its own: the paths, without their operations. Use a library that describes your
    views (drf-spectacular, django-ninja) to say more."""
    paths = {
        route: {}
        for route in _routes(get_resolver().url_patterns)
        if not route.startswith("/admin/") and route != "/docs-json"
    }
    return JsonResponse(
        {"openapi": "3.0.0", "info": {"title": APP_ID, "version": "1"}, "paths": paths}
    )
