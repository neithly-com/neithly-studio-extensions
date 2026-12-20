"""The ASGI application of Django, which `python -m app` serves."""

from django.core.asgi import get_asgi_application

application = get_asgi_application()
