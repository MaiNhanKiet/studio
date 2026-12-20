import io
import json
import os
import secrets
import subprocess
import time
import urllib.request
import urllib.error
import zipfile

key = secrets.token_hex(32)
name = "memora-engine-smoke-" + secrets.token_hex(4)
env = dict(os.environ, BLENDER_ENGINE_KEY=key)
def docker(*args):
    return subprocess.check_output(["docker", *args], env=env, text=True).strip()
def request(base, op, body=b"", params=None, auth=True):
    headers = {"Content-Type":"model/gltf-binary","X-Blender-Operation":op}
    if auth:
        headers["X-Blender-Engine-Key"] = key
    if params is not None:
        headers["X-Blender-Params"] = json.dumps(params)
    r = urllib.request.Request(base + "/process", data=body, headers=headers)
    with urllib.request.urlopen(r, timeout=270) as res:
        with zipfile.ZipFile(io.BytesIO(res.read())) as z:
            glb = z.read("result.glb")
            report = json.loads(z.read("report.json"))
    assert glb[:4] == b"glTF"
    return glb, report

try:
    docker("run","-d","--name",name,"--cpus","2","--memory","1536m","--pids-limit","256",
           "--init","--cap-drop","ALL","--security-opt","no-new-privileges:true",
           "-e","BLENDER_ENGINE_KEY","-e","BLENDER_THREADS=2","-e","BLENDER_JOB_TIMEOUT=240",
           "-p","127.0.0.1::8100","memora/blender-engine:5.2-r1")
    port = docker("port",name,"8100/tcp").splitlines()[0].rsplit(":",1)[1]
    base = "http://127.0.0.1:"+port
    for _ in range(40):
        try:
            with urllib.request.urlopen(base+"/health",timeout=2) as r:
                health = json.load(r)
            assert health["status"] == "ok"
            print("HEALTH PASS",health,flush=True)
            break
        except OSError:
            time.sleep(.5)
    else:
        raise RuntimeError("Health check did not succeed")
    try:
        request(base,"demo",auth=False)
    except urllib.error.HTTPError as e:
        assert e.code == 401
    else:
        raise AssertionError("Missing auth accepted")
    print("AUTH PASS",flush=True)
    glb, r = request(base,"demo")
    assert r["after"]["mesh_count"] == 1
    print("DEMO PASS",r["blender_version"],r["after"]["mesh_count"],flush=True)
    glb, r = request(base,"separate_loose",glb)
    assert r["after"]["mesh_count"] == 2
    print("SEPARATE PASS",r["after"]["mesh_count"],flush=True)
    stone = min(r["after"]["parts"],key=lambda x:x["vertices"])
    glb, r = request(base,"delete_objects",glb,{"objects":[stone["name"]]})
    assert r["after"]["mesh_count"] == 1
    print("DELETE PASS",r["after"]["mesh_count"],flush=True)
    print("CONTAINER STATS",docker("stats","--no-stream","--format","{{.CPUPerc}} {{.MemUsage}}",name),flush=True)
    print("RUNTIME SMOKE PASS",flush=True)
except Exception as e:
    print("FAIL",repr(e),flush=True)
    if isinstance(e,urllib.error.HTTPError):
        print(e.read().decode(errors="replace")[:3000],flush=True)
    try:
        print(docker("logs","--tail","30",name),flush=True)
    except Exception:
        pass
    raise
finally:
    subprocess.run(["docker","rm","-f",name],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
