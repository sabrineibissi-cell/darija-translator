"""Tests du client Python contre un faux serveur local qui imite l'API (aucun appel à Gemini)."""
import base64
import contextlib
import io
import json
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest import mock

import translate_client
from translate_client import TranslatorError, translate

VALID_CREDENTIALS = {("sabrine", "Translator#2026"), ("sabrine", "Pä55wörd")}


class FakeApi(BaseHTTPRequestHandler):
    received = []

    def log_message(self, *args):
        pass

    def _send(self, status, body, content_type="application/json;charset=UTF-8", headers=None):
        data = body.encode("utf-8") if isinstance(body, str) else body
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        raw = self.rfile.read(int(self.headers.get("Content-Length", 0))).decode("utf-8")
        FakeApi.received.append({"path": self.path, "auth": self.headers.get("Authorization"), "body": raw})
        if self.path != "/translator/api/translate":
            return self._send(404, json.dumps({"status": 404, "message": "HTTP 404 Not Found"}))

        header = self.headers.get("Authorization", "")
        authorized = False
        if header.lower().startswith("basic "):
            decoded = base64.b64decode(header[6:]).decode("utf-8")
            user, _, password = decoded.partition(":")
            authorized = (user, password) in VALID_CREDENTIALS
        if not authorized:
            return self._send(401, "<html>401 Unauthorized</html>", "text/html",
                              {"WWW-Authenticate": 'Basic realm="Darija Translator"'})

        payload = json.loads(raw)
        text = payload["text"]
        if "SLOW" in text:
            time.sleep(1.5)
        if "FAIL" in text:
            return self._send(502, json.dumps({"status": 502, "message": "Translation failed: Gemini API returned HTTP 429"}))
        if "HTMLERR" in text:
            return self._send(500, "<html>Internal error</html>", "text/html")
        if "BADJSON" in text:
            return self._send(200, "not json at all")
        source = payload.get("sourceLang")
        prefix = f"DARIJA({source})" if source else "DARIJA"
        return self._send(200, json.dumps({"original": text, "translation": f"{prefix}: {text}", "targetLang": "Darija"},
                                          ensure_ascii=False))


class TranslatorClientTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), FakeApi)
        cls.url = f"http://127.0.0.1:{cls.server.server_port}/translator/api"
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        FakeApi.received.clear()

    def call(self, text, source=None, password="Translator#2026", **kwargs):
        return translate(text, source, base_url=self.url, username="sabrine", password=password, **kwargs)

    def test_success(self):
        self.assertEqual(self.call("Hello world"), "DARIJA: Hello world")

    def test_base_url_with_trailing_slash(self):
        result = translate("Hi", base_url=self.url + "/", username="sabrine", password="Translator#2026")
        self.assertEqual(result, "DARIJA: Hi")

    def test_sends_source_language_and_null_when_absent(self):
        self.assertEqual(self.call("Bonjour", "French"), "DARIJA(French): Bonjour")
        self.assertEqual(json.loads(FakeApi.received[-1]["body"]), {"text": "Bonjour", "sourceLang": "French"})
        self.call("Bonjour")
        self.assertEqual(json.loads(FakeApi.received[-1]["body"])["sourceLang"], None)

    def test_arabic_and_accented_text_round_trip(self):
        text = "Où est la gare ? مرحبا"
        self.assertEqual(self.call(text), f"DARIJA: {text}")

    def test_basic_auth_header_is_utf8(self):
        self.assertEqual(self.call("Hello", password="Pä55wörd"), "DARIJA: Hello")
        expected = "Basic " + base64.b64encode("sabrine:Pä55wörd".encode("utf-8")).decode()
        self.assertEqual(FakeApi.received[-1]["auth"], expected)

    def test_wrong_password_raises_401(self):
        with self.assertRaises(TranslatorError) as ctx:
            self.call("Hello", password="faux")
        self.assertEqual(ctx.exception.status, 401)
        self.assertIn("Identifiants incorrects", str(ctx.exception))

    def test_llm_failure_shows_server_message(self):
        with self.assertRaises(TranslatorError) as ctx:
            self.call("FAIL please")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("Translation failed", str(ctx.exception))

    def test_html_error_page_gives_generic_message(self):
        with self.assertRaises(TranslatorError) as ctx:
            self.call("HTMLERR")
        self.assertEqual(ctx.exception.status, 500)
        self.assertIn("HTTP 500", str(ctx.exception))

    def test_invalid_success_body(self):
        with self.assertRaises(TranslatorError) as ctx:
            self.call("BADJSON")
        self.assertIn("inattendue", str(ctx.exception))

    def test_empty_text_is_rejected_without_request(self):
        for text in ("", "   ", None):
            with self.assertRaises(TranslatorError):
                self.call(text)
        self.assertEqual(FakeApi.received, [])

    def test_wrong_path_gives_server_message(self):
        with self.assertRaises(TranslatorError) as ctx:
            translate("Hello", base_url=self.url + "/oups", username="sabrine", password="Translator#2026")
        self.assertEqual(ctx.exception.status, 404)

    def test_server_unreachable(self):
        with self.assertRaises(TranslatorError) as ctx:
            translate("Hello", base_url="http://127.0.0.1:9/translator/api", username="a", password="b", timeout=3)
        self.assertIn("Impossible de joindre", str(ctx.exception))

    def test_timeout(self):
        with self.assertRaises(TranslatorError) as ctx:
            self.call("SLOW", timeout=0.3)
        self.assertIn("trop de temps", str(ctx.exception))

    # ---- ligne de commande ----

    def run_cli(self, argv, stdin=None):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            if stdin is not None:
                with mock.patch("sys.stdin", io.StringIO(stdin)):
                    code = translate_client.main(argv)
            else:
                code = translate_client.main(argv)
        return code, out.getvalue(), err.getvalue()

    def test_cli_success(self):
        code, out, _ = self.run_cli(["Hello", "--url", self.url, "-u", "sabrine", "-p", "Translator#2026", "-s", "English"])
        self.assertEqual((code, out.strip()), (0, "DARIJA(English): Hello"))

    def test_cli_reads_stdin(self):
        code, out, _ = self.run_cli(["-", "--url", self.url, "-u", "sabrine", "-p", "Translator#2026"], stdin="Bonjour")
        self.assertEqual((code, out.strip()), (0, "DARIJA: Bonjour"))

    def test_cli_error_exit_code(self):
        code, out, err = self.run_cli(["Hello", "--url", self.url, "-u", "sabrine", "-p", "faux"])
        self.assertEqual(code, 1)
        self.assertEqual(out, "")
        self.assertIn("Identifiants incorrects", err)


if __name__ == "__main__":
    unittest.main()
