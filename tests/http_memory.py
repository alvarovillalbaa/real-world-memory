"""Run original HTTP tests with an in-memory socket when loopback bind is unavailable."""
from io import BytesIO
from pathlib import Path
import http.client
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import serve
import test_semantic


class Wire:
    def __init__(self, server):
        self.server = server
        self.request = BytesIO()
        self.response = BytesIO()
        self.serving = False

    def sendall(self, data):
        (self.response if self.serving else self.request).write(data)

    def settimeout(self, _):
        pass

    def makefile(self, mode, *_):
        if mode == "rb":
            return self.request
        return self.response

    def close(self):
        pass


class Connection(http.client.HTTPConnection):
    def connect(self):
        self.sock = Wire(test_semantic.Server.app)

    def getresponse(self):
        wire = self.sock
        wire.request.seek(0)
        wire.serving = True
        serve.MemoryHandler(wire, ("127.0.0.1", 1), wire.server)
        wire.request = BytesIO(wire.response.getvalue())
        return super().getresponse()


def initialize(server, address, handler):
    server.server_address = address
    server.server_port = address[1]


if __name__ == '__main__':
    with (patch.object(serve.ThreadingHTTPServer, '__init__', initialize),
          patch.object(serve.ThreadingHTTPServer, 'serve_forever', lambda *_a, **_kw: None),
          patch.object(serve.ThreadingHTTPServer, 'shutdown', lambda *_: None),
          patch.object(serve.ThreadingHTTPServer, 'server_close', lambda *_: None),
          patch.object(http.client, 'HTTPConnection', Connection)):
        unittest.main(test_semantic)
