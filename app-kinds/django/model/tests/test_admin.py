import pytest
from django.test import Client, override_settings

KEY = "k" * 32
AUTH = {"HTTP_AUTHORIZATION": f"Bearer {KEY}"}


@pytest.fixture
def client():
    with override_settings(ADMIN_API_KEY=KEY):
        yield Client()


def test_health_answers(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_admin_api_is_closed_without_a_key_and_refuses_another():
    with override_settings(ADMIN_API_KEY=None):
        assert Client().get("/admin/v1/meta").status_code == 404
    with override_settings(ADMIN_API_KEY=KEY):
        assert Client().get("/admin/v1/meta", HTTP_AUTHORIZATION="Bearer no").status_code == 401
        assert Client().get("/admin/v1/meta").status_code == 401


def test_meta_lists_what_it_serves_and_names_the_app(client):
    meta = client.get("/admin/v1/meta", **AUTH).json()
    assert meta["revision"] == 20
    assert "explicit" in meta["features"] and "runs" not in meta["features"]
    assert meta["app"] == {"id": "{{APP_NAME}}"}


def test_logs_keeps_the_last_lines_and_reads_after_one(client):
    client.get("/hello")
    logs = client.get("/admin/v1/logs", **AUTH).json()
    assert any(line["message"] == "hello" for line in logs["lines"])
    after = client.get(f"/admin/v1/logs?after={logs['last']}", **AUTH).json()
    assert all(line["seq"] > logs["last"] for line in after["lines"])


def test_logs_refuses_what_it_cannot_read(client):
    assert client.get("/admin/v1/logs?level=loud", **AUTH).status_code == 422
    assert client.get("/admin/v1/logs?limit=0", **AUTH).status_code == 422
    assert client.get("/admin/v1/logs?after=x", **AUTH).status_code == 422


def test_documents_its_routes_where_the_tool_reads_them(client):
    document = client.get("/docs-json").json()
    assert "/hello" in document["paths"]
    assert not any(path.startswith("/admin/") for path in document["paths"])


def test_lists_each_route_with_its_methods_which_is_what_the_console_reads(client):
    paths = client.get("/docs-json").json()["paths"]
    assert paths["/hello"] == {"get": {}}
    assert paths["/health"] == {"get": {}}
    assert "/docs-json" not in paths


def test_knows_the_methods_of_a_view_and_the_parameters_of_a_route():
    from django.views import View
    from django.views.decorators.http import require_http_methods

    from app.views import _methods, _path

    class Orders(View):
        def get(self, request): ...

        def post(self, request): ...

    @require_http_methods(["POST", "PUT"])
    def write(request): ...

    def anything(request): ...

    assert _methods(Orders.as_view()) == ["get", "post"]
    assert _methods(write) == ["post", "put"]
    assert _methods(anything) == ["get"]
    assert _path("/items/<int:id>/lines/<slug>") == "/items/{id}/lines/{slug}"
    assert _path("/^legacy/$") == "/legacy/"


def test_answers_a_page_of_any_site_in_development_only(client):
    answer = client.get("/admin/v1/meta", HTTP_ORIGIN="http://localhost:5173", **AUTH)
    assert answer["Access-Control-Allow-Origin"] == "*"
    asked = client.options(
        "/admin/v1/meta", HTTP_ORIGIN="http://x", HTTP_ACCESS_CONTROL_REQUEST_PRIVATE_NETWORK="true"
    )
    assert asked.status_code == 204 and asked["Access-Control-Allow-Private-Network"] == "true"
    assert "Access-Control-Allow-Origin" not in client.get("/health")
