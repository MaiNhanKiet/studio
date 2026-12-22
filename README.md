# MEMORA 3D Design Lab
Standalone local test for Meshy API v2 and GLB viewing.
## Run on another machine
1. Install Node.js 20+ and Git, and sign in to Tailscale with an account that can reach the Blender server (`tailscale ping 100.78.222.34`).
2. `git clone https://github.com/MaiNhanKiet/studio.git`, then `cd studio` and `npm ci`.
3. Put the `.env.local` file you received privately in this folder. Never commit it.
4. `npm run dev`, then open http://localhost:3100.
Images, GLBs and designs are stored in each browser, so they do not move with the code.

## Run
1. npm install
2. Copy .env.example to .env.local and set MESHY_API_KEY, or enter the key in the UI (memory only).
3. npm run dev
4. Open http://127.0.0.1:3100
No credits are spent unless you explicitly create a task. Checking balance is free.
Generated models are downloaded through a local server route using the authenticated task ID. Export the original GLB before its signed URL expires.
Local preview changes are not production CAD and are not saved to the original GLB.

## Studio flow
1. Concept: optionally describe the shape in the AI chat first ("Mô tả hình dáng bằng AI", components/shape-chat.js). It calls LightRAG `POST /v1/ring-design/analyze` through /api/ring-design: Claude asks what is missing with suggested options, warns once when you mention size, material, stones or text, and when READY "Dùng mô tả này" puts the English shape description into "Tự mô tả". Needs LightRAG running (default http://127.0.0.1:8020, see .env.example). Then pick metal, finish, stones and sizes (components/ring-brief.js builds the prompt). Every attempt is saved in this browser (IndexedDB), with its request.
2. Views: create front/side/back views from one saved image. "Bỏ đá khỏi các góc" removes stones so the GLB is a bare blank.
3. GLB: built from 2-4 approved views; GLBs are saved in this browser too.
4. Editor: scale comes from the finger-hole diameter. Stones snap to balanced positions nearby. Click to add, drag to move.
"Lấp lõm" raises a closed recess on the inside of the band until it is flush with its rims (undo available; the edited GLB is saved separately). Stones can go on any surface: snapping only pulls within 0.8 mm, only overlapping stones are refused, and manufacturing concerns are stored as `warnings` in the JSON. "Gắn đôi hai bên" mirrors a stone to the other side (eyes, fins).
The design (stones, engravings, metal, size) is saved per GLB in this browser and restored after a reload.
Export gives a GLB in metres (RING_ROOT > RING_BODY, GEM_SLOT_nn > GEM_SETTING_nn + GEMSTONE_nn, ENGRAVING_*) and a JSON in mm (schema memora.ring.v2, origin = centre of the finger hole).
Setting rules in components/stone-catalog.js (edge clearance, seat depth, remaining wall) are trial values: confirm them with the CAD technician.

## Blender Engine (Tailscale)
Blender Lab (/blender) now uses the Blender Engine on the server through the route /api/blender/*.
1. This machine must be on the same tailnet (check with `tailscale status`).
2. In .env.local set BLENDER_ENGINE_URL=http://100.78.222.34:8100 and BLENDER_ENGINE_KEY=<the key configured in Arcane>.
3. Restart `npm run dev`. The key stays on the Next.js server and is never sent to the browser.
Results are cached in .blender-jobs/ (gitignored). Engine limits: 30 MB per GLB, one operation at a time, 240 s.

## Folders
- app/, components/: the web app.
- blender-engine/: source of the Blender Engine image running on the server. compose.yaml uses a locally built image, compose.dockerhub.yaml uses the image from Docker Hub.
- tests/: run from the project root while `npm run dev` is running, e.g. `node tests/ui-smoke.cjs`. tests/api-multiview-test.cjs and tests/ring-surface-test.mjs do not need the server. No test spends Meshy credits.
- _archive/: old local Blender server, older deploy variants and logs. Not used by the app; gitignored because it contains .env files with keys.
