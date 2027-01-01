"""Loopback-only memory shell, with optional text embeddings from local Ollama."""
from __future__ import annotations

import argparse
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import math
from pathlib import Path
import re
import threading

HOST = "127.0.0.1"
ROOT = Path(__file__).resolve().parent / "public"
ASSETS = {
    "/index.html": "text/html",
    "/style.css": "text/css",
    "/bridge.js": "text/javascript",
    "/book.js": "text/javascript",
    "/app.js": "text/javascript",
    "/examples.js": "text/javascript",
    "/retrieve.js": "text/javascript",
    "/sw.js": "text/javascript",
}
MAX_BYTES = 64_000
MAX_RESULT = 2_000_000


def local_name(value: str) -> str:
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}(?::[a-zA-Z0-9._-]{1,60})?", value):
        raise ValueError("Nombre de modelo local no válido")
    if "cloud" in value.lower():
        raise ValueError("Solo se admiten modelos locales")
    return value


def ollama(path: str, data: dict) -> dict:
    # No environment proxies, redirects, DNS, authentication or URL supplied by the caller.
    conn = http.client.HTTPConnection(HOST, 11434, timeout=8)
    try:
        conn.request("POST", path, json.dumps(data).encode(), {"Content-Type": "application/json"})
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError("Modelo no disponible")
        raw = response.read(MAX_RESULT + 1)
        if len(raw) > MAX_RESULT:
            raise ValueError("Respuesta demasiado larga")
        answer = json.loads(raw)
        if not isinstance(answer, dict) or answer.get("error"):
            raise ValueError("Respuesta inválida")
        return answer
    finally:
        conn.close()


def embed(model: str, text: str) -> dict:
    local_name(model)
    # Verify the currently installed model before disclosing any user text.
    info = ollama("/api/show", {"model": model})
    details = info.get("details")
    if (
        info.get("remote_host") or info.get("remote_model")
        or not isinstance(details, dict) or details.get("format") != "gguf"
        or not isinstance(info.get("capabilities"), list)
        or "embedding" not in info["capabilities"]
    ):
        raise ValueError("Se necesita un modelo GGUF de embeddings instalado en el equipo")
    result = ollama("/api/embed", {"model": model, "input": text, "truncate": False})
    vectors = result.get("embeddings")
    if result.get("model") not in {model, model if ":" in model else model + ":latest"}:
        raise ValueError("El modelo ha cambiado")
    if not isinstance(vectors, list) or len(vectors) != 1:
        raise ValueError("Número de vectores inesperado")
    vector = vectors[0]
    if (
        not isinstance(vector, list) or not 1 <= len(vector) <= 4096
        or any(type(v) not in (int, float) or not math.isfinite(v) for v in vector)
        or not any(vector)
    ):
        raise ValueError("Vector inválido")
    return {"model": model, "vector": vector}


class MemoryHandler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        # Even rejected requests can contain personal data.
        pass

    def send(self, code, payload):
        data = json.dumps(payload, allow_nan=False).encode()
        self.reply(code, data, "application/json")

    def reply(self, code, body, mime):
        self.send_response(code)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; img-src 'self' data: blob:; media-src 'self' data: blob:; "
                         "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(body)

    def authorized(self, *, post=False):
        address = f"{HOST}:{self.server.server_port}"
        origins = self.headers.get_all("Origin", [])
        return (
            self.headers.get_all("Host") == [address]
            and self.headers.get("Sec-Fetch-Site") not in ("cross-site", "same-site")
            and (origins == ["http://" + address] or (not post and not origins))
        )

    def do_GET(self):
        if not self.authorized():
            return self.send(403, {"error": "Origen no permitido."})
        if self.path == "/engine":
            model = self.server.model
            return self.send(200, {"enabled": bool(model), "model": model})
        path = "/index.html" if self.path == "/" else self.path
        if path not in ASSETS:
            return self.send(404, {"error": "Recurso desconocido."})
        file = ROOT / path[1:]
        if not file.is_file() or file.is_symlink():
            return self.send(404, {"error": "Recurso no disponible."})
        self.reply(200, file.read_bytes(), ASSETS[path])

    def do_POST(self):
        if not self.authorized(post=True):
            return self.send(403, {"error": "Origen no permitido."})
        if self.path != "/embed":
            return self.send(404, {"error": "Recurso desconocido."})
        if self.server.model is None:
            return self.send(503, {"error": "Motor desactivado."})
        if self.headers.get_content_type() != "application/json":
            return self.send(415, {"error": "Se esperaba JSON."})
        length = self.headers.get("Content-Length", "")
        if ("Transfer-Encoding" in self.headers or len(self.headers.get_all("Content-Length", [])) != 1
                or not re.fullmatch(r"[0-9]{1,6}", length) or int(length) > MAX_BYTES):
            return self.send(413, {"error": "Tamaño no admitido."})
        try:
            self.connection.settimeout(10)
            value = json.loads(self.rfile.read(int(length)).decode("utf-8"))
            if not isinstance(value, dict) or set(value) != {"text"}:
                raise ValueError()
            text = value["text"]
            if not isinstance(text, str) or not 1 <= len(text) <= 8000 or not text.strip():
                raise ValueError()
            text.encode("utf-8")
        except (ValueError, RecursionError, OSError):
            return self.send(400, {"error": "Introduce un texto de hasta 8.000 caracteres."})
        if not self.server.slot.acquire(timeout=0.5):
            return self.send(429, {"error": "Motor ocupado."})
        try:
            result = embed(self.server.model, text)
        except (ValueError, TypeError, RecursionError, ArithmeticError, OSError, http.client.HTTPException):
            return self.send(503, {"error": "No se pudo usar el modelo local."})
        finally:
            self.server.slot.release()
        self.send(200, result)


def make_server(port=8765, model=None):
    if model is not None:
        local_name(model)
    app = ThreadingHTTPServer((HOST, port), MemoryHandler)
    app.model = model
    app.slot = threading.BoundedSemaphore(2)
    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Memoria local con búsqueda semántica opcional")
    parser.add_argument("--model", type=local_name, help="Nombre de un modelo GGUF local de Ollama")
    parser.add_argument("--port", type=int, default=8765)
    opts = parser.parse_args()
    with make_server(opts.port, opts.model) as server:
        print(f"Memoria local · http://{HOST}:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
