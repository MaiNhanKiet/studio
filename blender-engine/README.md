# MEMORA Blender Engine — short Arcane deployment

This is the standalone Blender Engine image, not the later FastAPI business service. Uses BlenderKit 5.2, a Python venv, and the tested engine.py/worker.py.

## Build once on the VPS (no GHCR needed)
Transfer this folder to the VPS, for example /opt/memora/blender-engine. Run there:
    docker build -t memora/blender-engine:5.2-r1 .
Check:
    docker image inspect memora/blender-engine:5.2-r1
In Arcane create memora-blender-engine and paste compose.yaml. Add .env based on .env.example. Use an API key of at least 32 characters (openssl rand -hex 32). Deploy without forcing a pull of the local image. Do not use the old combined project on the same host port.

## Alternative GHCR
If placing this folder at the root of a repository, the included .github/workflows/build.yml can be run manually (Actions > Build Blender Engine > Run workflow). It pushes a versioned image. Set BLENDER_ENGINE_IMAGE to the actual published GHCR path and configure Arcane registry credentials if private. No image has been published by this preparation.

## Verify
GET http://100.78.222.34:8100/health
GET http://blender-engine:8100/health from memora-network.
POST /process with headers X-Blender-Engine-Key, X-Blender-Operation, optional X-Blender-Params (JSON).
Use empty body for demo, binary GLB for other operations. Returns ZIP (result.glb, report.json).
Use a trusted backend client only; the private RPC adapter does not implement user authorization or a queue.

## Future FastAPI environment
BLENDER_ENGINE_URL=http://blender-engine:8100
BLENDER_ENGINE_KEY=<same key>
Laptop: BLENDER_ENGINE_URL=http://100.78.222.34:8100

## Limits
2 CPU, 1536 MiB RAM, one concurrent operation, 240s timeout, 30 MiB upload. Temporary files only. Tailscale port only; do not expose via Cloudflare.
Base image contains desktop/VNC components, but entrypoint overrides them and only runs RPC.
Compose syntax can be checked with docker compose --env-file .env config --quiet.
Linux image has not been built/tested yet; local Docker daemon was previously unavailable.
