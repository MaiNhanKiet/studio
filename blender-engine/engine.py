"""Private, synchronous Blender RPC. No application API, database or queue."""
import hashlib
import hmac
import json
import os
import shutil
import socket
import struct
import subprocess
import tempfile
import threading
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BLENDER = Path(os.getenv("BLENDER_EXE", "/opt/blender/blender"))
KEY = os.getenv("BLENDER_ENGINE_KEY", "")
if len(KEY) < 32:
    raise RuntimeError("BLENDER_ENGINE_KEY requires at least 32 characters")
PORT = int(os.getenv("BLENDER_ENGINE_PORT", "8100"))
BIND = os.getenv("BLENDER_ENGINE_BIND", "0.0.0.0")
THREADS = max(1, min(2, int(os.getenv("BLENDER_THREADS", "2"))))
TIMEOUT = max(30, min(600, int(os.getenv("BLENDER_JOB_TIMEOUT", "240"))))
MAX_BYTES = max(1, min(50, int(os.getenv("BLENDER_MAX_UPLOAD_MB", "30")))) * 1024 * 1024
MAX_OUTPUT = 80 * 1024 * 1024
OPS = {"demo", "inspect", "separate_loose", "separate_material", "delete_objects", "repair", "boolean_cut"}
BUSY = threading.Lock()

def validate_glb(path):
    with path.open("rb") as f:
        magic, version, total = struct.unpack("<4sII", f.read(12))
        n, tag = struct.unpack("<I4s", f.read(8))
        if magic != b"glTF" or version != 2 or total != path.stat().st_size or tag != b"JSON" or n > MAX_BYTES:
            raise ValueError("Invalid GLB header")
        doc = json.loads(f.read(n).decode("utf-8").rstrip("\0 "))
        if not isinstance(doc, dict):
            raise ValueError("Invalid GLB document")
        for item in doc.get("buffers", []) + doc.get("images", []):
            uri = item.get("uri")
            if uri and not uri.startswith("data:"):
                raise ValueError("External asset URIs are forbidden")

class EngineHandler(BaseHTTPRequestHandler):
    server_version = "MemoraBlenderEngine/1"
    sys_version = ""
    protocol_version = "HTTP/1.1"
    def setup(self):
        super().setup()
        self.connection.settimeout(25)
    def log_message(self, fmt, *args):
        print("engine:", fmt % args, flush=True)
    def reply(self, code, obj, extra=None):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)
        self.close_connection = True
    def do_GET(self):
        if self.path != "/health":
            return self.reply(404, {"error": "Not found"})
        self.reply(200 if BLENDER.is_file() else 503, {"status": "ok" if BLENDER.is_file() else "unavailable",
                   "engine": "blender", "protocol": "memora-engine-v1", "busy": BUSY.locked(),
                   "threads": THREADS, "max_upload_mb": MAX_BYTES // 1048576, "operations": sorted(OPS)})
    def do_POST(self):
        if self.path != "/process":
            return self.reply(404, {"error": "Not found"})
        supplied = self.headers.get("X-Blender-Engine-Key", "")
        if not hmac.compare_digest(supplied.encode(), KEY.encode()):
            return self.reply(401, {"error": "Invalid or missing engine key"})
        if not BLENDER.is_file():
            return self.reply(503, {"error": "Blender executable unavailable"})
        op = self.headers.get("X-Blender-Operation", "")
        if op not in OPS:
            return self.reply(400, {"error": "Invalid operation"})
        try:
            if self.headers.get("Transfer-Encoding"):
                raise ValueError("Chunked uploads not supported")
            length = int(self.headers.get("Content-Length", "-1"))
            if length < 0:
                raise ValueError("Content-Length required")
            if length > MAX_BYTES:
                return self.reply(413, {"error": "GLB exceeds upload limit"})
            if (op == "demo" and length != 0) or (op != "demo" and length < 20):
                raise ValueError("Demo accepts no body; other operations require a GLB body")
            raw = self.headers.get("X-Blender-Params", "{}")
            if len(raw) > 16000:
                raise ValueError("Params too long")
            params = json.loads(raw)
            if not isinstance(params, dict):
                raise ValueError("Params must be a JSON object")
        except (ValueError, TypeError) as exc:
            return self.reply(400, {"error": str(exc)})
        if not BUSY.acquire(blocking=False):
            return self.reply(429, {"error": "Engine busy; retry later"}, {"Retry-After": "5"})
        try:
            with tempfile.TemporaryDirectory(prefix="memora-blender-") as temp:
                path = Path(temp)
                if op != "demo":
                    with (path / "input.glb").open("wb") as out:
                        remaining = length
                        while remaining:
                            chunk = self.rfile.read(min(remaining, 1024 * 1024))
                            if not chunk:
                                raise ValueError("Incomplete GLB")
                            out.write(chunk)
                            remaining -= len(chunk)
                    validate_glb(path / "input.glb")
                (path / "job.json").write_text(json.dumps({"operation": op, "params": params}), encoding="utf-8")
                env = dict(os.environ)
                env.pop("BLENDER_ENGINE_KEY", None)
                env.update(OMP_NUM_THREADS=str(THREADS), OPENBLAS_NUM_THREADS=str(THREADS), MKL_NUM_THREADS=str(THREADS))
                cmd = [str(BLENDER), "--background", "--threads", str(THREADS), "--factory-startup",
                       "--disable-autoexec", "--python-exit-code", "1", "--python", str(ROOT / "worker.py"), "--", str(path)]
                with (path / "blender.log").open("wb") as log:
                    proc = subprocess.run(cmd, cwd=path, env=env, stdout=log, stderr=subprocess.STDOUT,
                                          timeout=TIMEOUT, check=False, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
                glb, report = path / "result.glb", path / "report.json"
                if proc.returncode or not glb.is_file() or not report.is_file():
                    with (path / "blender.log").open("rb") as log:
                        log.seek(max(0, (path / "blender.log").stat().st_size - 4000))
                        detail = log.read().decode("utf-8", "replace")
                    return self.reply(422, {"error": "Blender operation failed", "detail": detail})
                if glb.stat().st_size + report.stat().st_size > MAX_OUTPUT:
                    return self.reply(413, {"error": "Output exceeds 80 MiB"})
                result = path / "result.zip"
                with zipfile.ZipFile(result, "w", compression=zipfile.ZIP_STORED) as z:
                    z.write(glb, "result.glb")
                    z.write(report, "report.json")
                self.send_response(200)
                self.send_header("Content-Type", "application/zip")
                self.send_header("Content-Disposition", 'attachment; filename="result.zip"')
                self.send_header("Content-Length", str(result.stat().st_size))
                self.send_header("Cache-Control", "no-store")
                self.send_header("Connection", "close")
                self.end_headers()
                self.close_connection = True
                with result.open("rb") as f:
                    shutil.copyfileobj(f, self.wfile, 1024 * 1024)
        except subprocess.TimeoutExpired:
            self.reply(504, {"error": "Blender timed out"})
        except (ValueError, struct.error, TypeError, AttributeError, socket.timeout) as exc:
            self.reply(400, {"error": str(exc)})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as exc:
            self.reply(500, {"error": "Engine failure", "detail": str(exc)[:500]})
        finally:
            BUSY.release()

if __name__ == "__main__":
    server = ThreadingHTTPServer((BIND, PORT), EngineHandler)
    server.daemon_threads = True
    print(f"Blender Engine ready on {BIND}:{PORT}", flush=True)
    server.serve_forever()
