from pathlib import Path
import io
import json
import os
import subprocess
import sys
import time
import urllib.request
import urllib.error
import zipfile

root = Path(__file__).resolve().parent
env = dict(os.environ)
env.update(dict(line.split("=", 1) for line in (root / ".env").read_text().splitlines() if line))
key = env["BLENDER_ENGINE_KEY"]
env.update(BLENDER_EXE=r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe", BLENDER_ENGINE_BIND="127.0.0.1", BLENDER_ENGINE_PORT="18101")
base = "http://127.0.0.1:18101"
def call(op, body=b"", authenticated=True):
    headers = {"X-Blender-Operation": op, "Content-Type": "model/gltf-binary"}
    if authenticated:
        headers["X-Blender-Engine-Key"] = key
    req = urllib.request.Request(base+"/process", data=body, headers=headers)
    with urllib.request.urlopen(req, timeout=260) as r:
        z = zipfile.ZipFile(io.BytesIO(r.read()))
        return z.read("result.glb"), json.loads(z.read("report.json"))
p = subprocess.Popen([sys.executable, str(root/"engine.py")], cwd=root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(40):
        if p.poll() is not None:
            raise RuntimeError("Engine exited")
        try:
            with urllib.request.urlopen(base+"/health", timeout=2) as r:
                assert json.load(r)["status"] == "ok"
            break
        except OSError:
            time.sleep(.25)
    else:
        raise RuntimeError("Engine not ready")
    print("HEALTH PASS", flush=True)
    try:
        call("demo", authenticated=False)
    except urllib.error.HTTPError as e:
        assert e.code == 401
    else:
        raise AssertionError("Unauthenticated request succeeded")
    print("AUTH PASS", flush=True)
    glb, report = call("demo")
    assert glb[:4] == b"glTF" and report["after"]["mesh_count"] == 1
    print("DEMO PASS", flush=True)
    glb, report = call("separate_loose", glb)
    assert glb[:4] == b"glTF" and report["after"]["mesh_count"] == 2
    print("SEPARATE PASS: 2 meshes", flush=True)
    print("ENGINE SMOKE PASS", flush=True)
finally:
    p.terminate()
    p.wait(timeout=10)
