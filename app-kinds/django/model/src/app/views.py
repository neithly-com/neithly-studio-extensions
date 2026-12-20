"""The routes of the app: replace `hello` with your own."""

import logging
import re

from django.http import JsonResponse
from django.urls import get_resolver
from django.views.decorators.http import require_GET

APP_ID = "{{APP_NAME}}"
log = logging.getLogger(APP_ID)


@require_GET
def health(_request):
    return JsonResponse({"status": "ok"})


@require_GET
def hello(_request):
    """A route of the app."""
    log.info("hello")
    return JsonResponse({"message": "Hello from {{APP_NAME}}"})


def _routes(patterns, prefix=""):
    """Each route with the view that answers it, in the order Django tries them."""
    for pattern in patterns:
        route = prefix + str(pattern.pattern)
        if hasattr(pattern, "url_patterns"):
            yield from _routes(pattern.url_patterns, route)
        else:
            yield "/" + route, pattern.callback


def _path(route):
    """`items/<int:id>` is `/items/{id}` in OpenAPI; a regular expression loses its anchors."""
    return re.sub(r"<(?:[^>:]+:)?([^>]+)>", r"{\1}", route).replace("/^", "/").removesuffix("$")


def _methods(view):
    """The HTTP methods a view answers, as far as Django lets it be known: those a class-based view
    defines, those given to `require_http_methods` (and `require_GET`, `require_POST`), else `get`.
    A view that takes any method is listed as `get`: decorate it to say more."""
    view_class = getattr(view, "view_class", None)
    if view_class is not None:
        named = [m for m in view_class.http_method_names if m != "options" and hasattr(view_class, m)]
        return named or ["get"]
    code = getattr(view, "__code__", None)
    if code is not None and view.__closure__:
        free = dict(zip(code.co_freevars, (cell.cell_contents for cell in view.__closure__)))
        listed = free.get("request_method_list")
        if listed:
            return [method.lower() for method in listed]
    return ["get"]


def docs(_request):
    """What the tool reads of the routes of every API, as an OpenAPI document where Django has no
    schema of its own: each path with an empty operation per method, which is what the console
    lists. Use a library that describes your views (drf-spectacular, django-ninja) to say more."""
    paths = {}
    for route, view in _routes(get_resolver().url_patterns):
        if route.startswith("/admin/") or route == "/docs-json":
            continue
        paths.setdefault(_path(route), {}).update({method: {} for method in _methods(view)})
    return JsonResponse(
        {"openapi": "3.0.0", "info": {"title": APP_ID, "version": "1"}, "paths": paths}
    )
