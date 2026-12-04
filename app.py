"""Vercel/WSGI entrypoint: exposes the top-level Flask instance `app`.

Serverless filesystems are read-only except /tmp, so the SQLite instance is
moved there unless IAM_INSTANCE_PATH or DATABASE_URL is provided. Data is then
ephemeral: use a hosted database via DATABASE_URL for anything beyond a demo.
Set DEMO_PASSWORD in the project settings so the demo accounts can be used.
"""
import os

if os.environ.get("VERCEL") and not os.environ.get("IAM_INSTANCE_PATH"):
    os.environ["IAM_INSTANCE_PATH"] = "/tmp/parcours-instance"

from backend.app import create_app  # noqa: E402

app = create_app()
