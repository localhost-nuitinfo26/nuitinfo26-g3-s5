"""Isolated browser-test server. Never uses the user's application database."""
import tempfile
from pathlib import Path

from waitress import serve

from backend.app import create_app


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='parcours-ui-') as directory:
        app = create_app({
            'TESTING': True,
            'DEMO_MODE': True,
            'SEED_DEMO': True,
            'DEMO_PASSWORD': 'Browser-test-password-123!',
            'DATABASE_URL': 'sqlite:///' + (Path(directory) / 'test.db').as_posix(),
        })
        serve(app, host='127.0.0.1', port=5011)
