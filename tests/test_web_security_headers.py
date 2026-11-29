"""OpenAI-Codex: verify the policy on real Flask responses without opening sockets."""

from pathlib import Path
import unittest
from unittest.mock import patch

import _deps
import _path  # noqa: F401

web_app = _deps.require("web_app", "requirements-web.txt")


class WebSecurityHeaderTests(unittest.TestCase):
    def test_html_and_blocked_requests(self):
        client = web_app.app.test_client()
        frontend = Path(web_app.HERE) / "frontend"
        with patch.object(web_app, "FRONTEND_DIST", str(frontend)), client.get(
            "/"
        ) as page:
            self.assertEqual(page.status_code, 200)
            self.assertIn(b'<script src="/theme-init.js"></script>', page.data)
            self.assertTrue((frontend / "public" / "theme-init.js").is_file())
            policy = page.headers["Content-Security-Policy"]
            self.assertIn("script-src 'self';", policy)
            self.assertIn("frame-ancestors 'none'", policy)
            self.assertIn("connect-src 'self' https://api.github.com/", policy)
            self.assertEqual(page.headers["X-Frame-Options"], "DENY")
        with client.get("/", headers={"Host": "unexpected.invalid"}) as rejected:
            self.assertGreaterEqual(rejected.status_code, 400)
            self.assertEqual(rejected.headers["Content-Security-Policy"], policy)
            self.assertEqual(rejected.headers["X-Content-Type-Options"], "nosniff")

    def test_events_keep_their_stream_headers(self):
        with web_app.app.test_client().get("/events", buffered=False) as stream:
            self.assertEqual(stream.status_code, 200)
            self.assertEqual(stream.mimetype, "text/event-stream")
            self.assertEqual(stream.headers["Cache-Control"], "no-cache")
            self.assertEqual(next(iter(stream.response)), b": connected\n\n")
