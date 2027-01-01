"""Run from the root with python3 -B -m unittest discover -s tests."""
import json
import http.client
from threading import Thread
from unittest import TestCase
from unittest.mock import patch, call, Mock
import serve

MODEL = "embeddinggemma"
SHOW = {"details":{"format":"gguf"}, "capabilities":["embedding"]}
VECTOR = {"embeddings":[[0.6, -0.8]],"model":MODEL + ":latest"}


class Server(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = serve.make_server(0, MODEL)
        cls.thread = Thread(target=cls.app.serve_forever, kwargs={"poll_interval": .02}, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.app.shutdown()
        cls.thread.join()
        cls.app.server_close()

    def request(self, route, payload=None, **extra):
        client = http.client.HTTPConnection(*self.app.server_address, timeout=2)
        headers = {"Origin": f"http://127.0.0.1:{self.app.server_port}", "Content-Type":"application/json"}
        headers.update(extra)
        try:
            client.request("GET" if payload is None else "POST", route,
                           payload if isinstance(payload, bytes) else json.dumps(payload).encode() if payload is not None else None,
                           headers)
            reply = client.getresponse()
            self.assertEqual(reply.getheader("Cache-Control"),"no-store")
            self.assertIsNone(reply.getheader("Access-Control-Allow-Origin"))
            body = reply.read()
            if "json" in reply.getheader("Content-Type"):
                body = json.loads(body)
            return reply.status, body
        finally:
            client.close()

    def test_explicit_opt_in(self):
        with patch.object(self.app, "model", None), patch("serve.ollama") as provider:
            self.assertFalse(self.request("/engine")[1]["enabled"])
            self.assertEqual(self.request("/embed", {"text":"nada"})[0],503)
            provider.assert_not_called()
        self.assertEqual(self.request("/engine")[1],{"enabled":True,"model":MODEL})
        self.assertEqual(self.app.server_address[0],"127.0.0.1")
        for value in ("qwen:cloud", "embedding-cloud", "vendor/remote", "http://example.org", "x:1:cloud", ".."):
            with self.assertRaises(ValueError):
                serve.make_server(0, value)

    def test_shell_assets_and_only_those(self):
        for path in ("/",*serve.ASSETS):
            self.assertEqual(self.request(path)[0],200)
        for path in ("/serve.py", "/SEMANTIC.md", "/../index.html", "/app.js?secret"):
            self.assertEqual(self.request(path)[0],404)
        self.assertEqual(self.request("/engine", Host="example.org")[0],403)

    def test_interop_and_vector(self):
        with patch("serve.ollama", side_effect=[SHOW,VECTOR]) as provider:
            self.assertEqual(self.request("/embed", {"text":"¿Dónde está el avión?"}),
                             (200, {"model":MODEL, "vector":[0.6,-0.8]}))
            self.assertEqual(provider.call_args_list,[
                call("/api/show",{"model":MODEL}),
                call("/api/embed",{"model":MODEL,"input":"¿Dónde está el avión?","truncate":False}),
            ])

    def test_other_sites_and_invalid_bodies_never_reach_ollama(self):
        with patch("serve.ollama") as provider:
            for headers in ({"Origin":"https://unrelated.invalid"},{"Origin":"null"},{"Origin":""},
                            {"Host":"localhost"},{"Sec-Fetch-Site":"cross-site"}):
                self.assertEqual(self.request("/embed",{"text":"viaje"},**headers)[0],403)
            self.assertEqual(self.request("/embed",{"text":"viaje"},**{"Content-Type":"text/plain"})[0],415)
            for value in (b"not-json", [], {}, {"text": " "}, {"text": "a"*8001}, {"text": True},
                          {"text":"hola", "model":"other"}, {"text":chr(0xd800)}):
                self.assertEqual(self.request("/embed",value)[0],400)
            self.assertEqual(self.request("/embed", b'a'*70000)[0],413)
            provider.assert_not_called()

    def test_remote_or_unknown_model_never_receives_text(self):
        for show in ({}, dict(SHOW,remote_host="remote"),dict(SHOW,remote_model=MODEL),
                     dict(SHOW,details={"format":"cloud"}),dict(SHOW,capabilities=["completion"])):
            with patch("serve.ollama",return_value=show) as provider:
                self.assertEqual(self.request("/embed", {"text":"mi secreto"})[0],503)
                provider.assert_called_once_with("/api/show",{"model":MODEL})

    def test_unavailable_or_bad_output_is_reported_without_echoing_input(self):
        for bad in (ConnectionError("mi secreto"), TimeoutError(), {}, dict(VECTOR,model="x"),
                    *[dict(VECTOR,embeddings=v) for v in ([], [[]], [[0]], [[1,True]], [[float('inf')]], [[1]*4097], [[1],[1]])]):
            with patch("serve.ollama",side_effect=[SHOW,bad]):
                status, content = self.request("/embed",{"text":"mi secreto"})
                self.assertEqual(status,503)
                self.assertNotIn("mi secreto",str(content))

    def test_direct_loopback_and_no_redirects(self):
        response = Mock(status=307)
        with patch("serve.http.client.HTTPConnection") as connector:
            client = connector.return_value
            client.getresponse.return_value=response
            with self.assertRaises(ValueError):
                serve.ollama("/api/show",{"model":MODEL})
            connector.assert_called_once_with("127.0.0.1",11434,timeout=8)
            client.request.assert_called_once()
            client.close.assert_called_once()
