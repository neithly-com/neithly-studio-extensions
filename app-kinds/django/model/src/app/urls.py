"""The routes of the app: its own, then the admin API the tool reads."""

from django.urls import include, path

from app import views

urlpatterns = [
    path("health", views.health),
    path("hello", views.hello),
    path("docs-json", views.docs),
    path("admin/v1/", include("app.admin")),
]
