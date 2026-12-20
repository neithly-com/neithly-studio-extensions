"""What every request goes through: its measure for the admin API, and the browser access of the
console in development."""

import time

from django.http import HttpResponse

from app.admin import METRICS
from app.metrics import measured
from app.settings import DEVELOPMENT


class Measure:
    """Counts each request by its route as declared (`/orders/<int:id>`), once it is answered."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if not measured(request.path):
            return self.get_response(request)
        started = time.perf_counter()
        status = 500
        try:
            response = self.get_response(request)
            status = response.status_code
            return response
        finally:
            match = getattr(request, "resolver_match", None)
            route = "/" + match.route if match is not None and match.route else None
            METRICS.record(request.method, route, status, (time.perf_counter() - started) * 1000)


class LocalCors:
    """In development only, the console of the tool reads Local from the browser: the admin API
    answers a page of any site, as nothing answers without its key, sent as a header."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        reads = request.path.startswith("/admin/v1") or request.path == "/docs-json"
        if not DEVELOPMENT or not reads or "Origin" not in request.headers:
            return self.get_response(request)
        if request.method == "OPTIONS":
            response = HttpResponse(status=204)
            response["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE"
            response["Access-Control-Allow-Headers"] = "authorization, content-type"
            response["Access-Control-Max-Age"] = "600"
            if request.headers.get("Access-Control-Request-Private-Network") == "true":
                response["Access-Control-Allow-Private-Network"] = "true"
        else:
            response = self.get_response(request)
        response["Access-Control-Allow-Origin"] = "*"
        response["Vary"] = "Origin"
        return response
