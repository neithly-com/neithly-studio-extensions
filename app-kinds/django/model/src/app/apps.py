"""Sets the log up as Django starts, for the server and for the tests alike."""

from django.apps import AppConfig


class App(AppConfig):
    name = "app"

    def ready(self) -> None:
        from django.conf import settings

        from app.logs import setup

        setup(settings.LOG_LEVEL)
