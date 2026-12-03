"""Isolated browser-test server. Never uses the user's application database."""
import tempfile
from pathlib import Path
from threading import Event, Thread, Timer

from waitress import create_server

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
        stopped = Event()

        @app.post('/__test_stop')
        def stop_test_server():
            Timer(0.2, stopped.set).start()
            return {'stopping': True}

        server = create_server(app, host='127.0.0.1', port=5011)
        Thread(target=server.run, daemon=True).start()
        stopped.wait()
        server.close()
        server.task_dispatcher.shutdown()
        app.extensions['db_engine'].dispose()
