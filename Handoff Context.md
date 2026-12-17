# Namma Space: Handoff Context (paste this into a new chat)

Written 2026-12-16 from a long working session. Everything below was read from the files on disk. Items marked **UNVERIFIED** were not confirmed.

---

## 1. The project in one paragraph

Namma Space is a Techfest 2026-27 (IIT Bombay) competition entry: turn **one smartphone walkthrough video** of an indoor space into a photorealistic 3D Gaussian Splatting model, shown in a **static web viewer** where users walk in first person (WASD plus mouse), search and tag POIs, and get an obstacle-aware walking route. Team: **Zero0ne (Team ID TM-6E564631EF6)**. Members: Shaurya Pratap Singh, Manas Kumar, Yash Kumar, Mantavya Kaushik. Repo: https://github.com/grenzz/namma_space. Live viewer: http://grenzz.github.io/namma_space/

Competition rounds (from `Namma_Space.docx_2_compressed.pdf`): Round 1 (3D reconstruction and roaming, due 31 Oct 2026), Round 2 (POIs and navigation, due 30 Nov 2026, results 7 Dec), Round 3 (on-site capture at IIT Bombay, 16 to 17 Dec 2026). Round 3 asks for: capture SOP and field capture, reconstruction and visual quality, web viewer and UX, spatial search and path calculation, a 10 minute live pitch and 5 minute technical Q&A. AR navigation is a bonus.

## 2. Where things are on disk

| Path | What it is |
|---|---|
| `/home/manas/Desktop/Namma_Space/namma_space/` | The **current** repo, `main` at `44265b5` (merged PR #6 from `yash`, 2026-12-11). Viewer source is `src/`, venues are `public/venues/` |
| `.../namma_space/namma_space/` | An **older nested clone** (commit `aa04311`, Nov). It still holds the **old** `Image_to_3D/` with the previous pipeline. Untracked in the outer repo |
| `.../namma_space/Technical Abstract.md` and `.pdf` | The Round 1 technical abstract deliverable (4 pages), untracked. See section 7 |
| `.../namma_space/README.md` | The main README (OpenSplat pipeline, results, troubleshooting). Pasted in section 5 |
| `.../namma_space/Image_to_3D/` | The current reconstruction folder (see section 3) |

The Demo Video Script file I wrote earlier is in the user's **Trash** (`~/.local/share/Trash/files/Demo Video Script.md`), so the user deleted it. Do not assume it exists.

## 3. `Image_to_3D/` today (tracked on `main`)

Commit `1ab1e83` ("Round 2 implementation done!") **replaced** the old Image_to_3D contents. It now has only 9 files:

```
Image_to_3D/
  Dockerfile
  docker-compose.yml
  README.md              (titled "splat-env")
  scripts/
    check_env.sh   check_traj.py   coverage.py   diagnose.py
    extract_frames.py   summarize.py   weak_pairs.py
```

### 3.1 What this folder describes: "splat-env" (Docker)
A pinned Docker environment for: **video → frames (ffmpeg) → COLMAP (GPU, SfM and MVS) → Nerfstudio Splatfacto**. The laptop only provides GPU, CPU and files.

| Part | Version |
|---|---|
| Base image | `nvidia/cuda:12.8.1-devel-ubuntu24.04` (12.8 is the minimum for Blackwell / RTX 50) |
| COLMAP | 4.2.1, CUDA on, GUI off, ONNX off, includes MVS |
| PyTorch / torchvision | 2.7.0 / 0.22.0 (cu128) |
| Nerfstudio | 1.1.5 |
| gsplat | v1.4.0, compiled at build for sm 120 only (`CUDA_ARCHS="120"`) |
| Other | opencv-python-headless, ffmpeg, non-root user `dev` (UID/GID from `.env`) |

`docker-compose.yml`: service `splat` (image `splat-env:0.1`), GPU reservation, `shm_size 8gb`, mounts `.:/workspace` and a `torch-cache` volume, exposes port **7007** (Nerfstudio viewer). Build takes roughly 30 to 60 minutes and about 15 GB of disk. Referenced but **not in the repo**: `.env`, `.devcontainer/`, `data/`.

### 3.2 The workflow in that README (run inside the container, scene `S=/workspace/data/scene1`)
1. Frames: `ffmpeg -i video.mp4 -vf fps=2 -qmin 1 -q:v 1 $S/images/%05d.jpg`
2. COLMAP sparse: `feature_extractor` (GPU, single `SIMPLE_RADIAL` camera) → `exhaustive_matcher` (GPU; `sequential_matcher` for long videos) → `mapper` → `model_converter` to TXT
3. Undistort: `colmap image_undistorter ... --output_type COLMAP`
4. Optional dense MVS: `patch_match_stereo` (lower `max_image_size` if the 8 GB RTX 5050 runs out of memory) → `stereo_fusion`
5. Splats: `ns-train splatfacto --data $S/undistorted --output-dir $S/outputs colmap --colmap-path sparse --images-path images` (viewer on localhost:7007)
6. Export: `ns-export gaussian-splat --load-config <config.yml> --output-dir $S/export`

Notes there: run COLMAP manually because Nerfstudio 1.1.5 predates COLMAP 4.x option names; `tiny-cuda-nn` not installed (only `nerfacto` needs it); for a non-Blackwell GPU edit `CUDA_ARCHS` and `TORCH_ARCH_LIST` and rebuild.

### 3.3 The helper scripts (all read, none run)
- `extract_frames.py <video> <out> [--target 700] [--maxside 1600] [--score_side 1280]`: splits the video into `n // target` windows, keeps the **sharpest frame per window** (variance of the Laplacian on a 1280 px grayscale copy), resizes to max side 1600, saves `img_0000.jpg` ... at JPEG quality 95, and writes **`ingest.json`** (video, fps, window, per-frame source index, time, sharpness) one folder above `out`. This is the improved successor of the old `frame.py`.
- `summarize.py <run>`: reads `database.db` (keypoint stats) and runs `colmap model_analyzer` on every `sparse/<m>`; prints registered images, points, mean track length and reprojection error per model, and the total registered of total.
- `coverage.py <run> [model]`: uses `ingest.json` to list **which stretches of the video are missing** from the model (frame ranges and seconds) and plots registered/missing over time plus sharpness.
- `check_traj.py <run> [model]`: computes camera centres, finds **jumps** (step > 8x the median) with the inlier count of the consecutive pair, builds contact sheets (`jumps.jpg`, `far_strong.jpg`, `far_weak.jpg`) and a trajectory plot to catch drift or wrong loop closures.
- `diagnose.py <run>`: classifies consecutive frame pairs as zero / weak (1 to 29) / good (30+) inliers and prints medians of raw matches, source-frame gap, sharpness, keypoints. Explains why a video broke into pieces.
- `weak_pairs.py <database.db>`: lists consecutive pairs with fewer than 30 inliers.
- `check_env.sh`: sanity check for GPU, nvcc, ffmpeg, COLMAP-CUDA, a tiny gsplat rasterization, and `ns-train`.

## 4. IMPORTANT: two conflicting descriptions of the trainer

| Source | Trainer | Notes |
|---|---|---|
| `README.md` (repo root) and the Technical Abstract | **OpenSplat** (`-n 30000 --keep-crs`), COLMAP 3.12.6, Python 3.10, torch 2.11, CUDA 12.8, Ubuntu 26.04 | References `run_engine.sh`, `scripts/setup_env.sh`, `build_opensplat.sh`, `get_vocab_tree.sh`, `convert.py`, `timeline.py`, `frame.py`, `split_cells.py`, `merge_cells.py`, `test/`, `third_party/opensplat`, `environment/` |
| `Image_to_3D/README.md` (splat-env) | **Nerfstudio Splatfacto** (gsplat 1.4.0), COLMAP 4.2.1, Docker | Matches the files actually in `Image_to_3D/` |

**UNVERIFIED which one produced the final model.** None of the OpenSplat-side scripts listed in the root README exist in the tracked `Image_to_3D/` (they exist only partly in the old nested clone: `frame.py`, `timeline.py`, `split_cells.py`, `merge_cells.py`, `run_local.py`, `pipeline/opensplat/`, etc.). The team must decide which is the real pipeline and make the README, the Dockerfile, the repo contents and the Technical Abstract agree before judges read them. Round 3 documentation and Q&A depend on this.

## 5. The root README (OpenSplat pipeline), key facts

```
video ─ frame.py ─▶ sharp frames ─ COLMAP (GPU) ─▶ camera poses ─ convert.py ─▶ undistorted scene
      ─ OpenSplat (30 000 steps) ─▶ model.ply ─▶ compressed splat ─▶ web viewer
```
- Stage 0 `frame.py`: equal windows, sharpest frame each, max 1600 px.
- Stage 1 to 3 COLMAP: GPU SIFT, one shared `SIMPLE_RADIAL` camera; `exhaustive_matcher` up to **450 frames**, above that `sequential_matcher` with loop detection (overlap 20, faiss vocabulary tree, file `vocab_tree_faiss_flickr100K_words256K.bin`); `mapper`.
- Stage 4 `convert.py --skip_matching` (Inria gaussian-splatting script): undistorts, writes the layout OpenSplat reads. Never run it without `--skip_matching`.
- Stage 5 `timeline.py`: registration check, must be at least 85 percent.
- Stage 6 OpenSplat `-n 30000 --keep-crs` (keeps COLMAP's frame so POIs and paths line up). 30,000 steps is deliberate: OpenSplat starts at a quarter resolution and doubles it every 3,000 steps.
- About 2.5 frames per second of video worked well. NVIDIA GPU required.
- Tested on: Ubuntu 26.04, RTX 5050 Laptop 8 GB (driver 595.99.02), CUDA 12.8, Python 3.10.22, PyTorch 2.11.0+cu128, COLMAP 3.12.6 (CUDA), OpenCV 4.10, Ceres 2.2.0.
- Out-of-memory fix: `OPENSPLAT_ARGS="-d 2" ./run_engine.sh ...` halves training resolution. Several COLMAP model folders means the video broke up; only model 0 is used.
- Large scenes: `split_cells.py` splits on the floor plane, each cell trains separately, `merge_cells.py` keeps per Gaussian only the nearest cell's centroid.

### Measured results (from the README)
| Scene | Frames | Registered by COLMAP | Training |
|---|---|---|---|
| R&D building, 121 s video | 303 (1600 px) | 303 of 303, one model | OpenSplat 30,000 steps, about 30 min on RTX 5050 |
| R&D building, 10 min video | 1,881 (1600 px) | 1,859 of 1,881 (98.8 percent), one model | 30,000 steps, **4.5 hours** (the user told me this; assumed to belong to the 10 min capture), model **276 MB to 45 MB** compressed |

The committed model `public/venues/rnd_iiitd/model.compressed.ply` is a Git LFS pointer of about **30.8 MB**, which does not match 45 MB. **UNVERIFIED** which capture it came from.

## 6. The web viewer (everything already built)

Stack: React 19, Vite, TypeScript, React Router (hash router), Three.js, Spark (`@sparkjsdev/spark`) for splats, Zustand, Tailwind v4, shadcn/ui, Bun. **No backend**, fully static, deployed to GitHub Pages by GitHub Actions on every push to `main`; models in Git LFS.

- **Venue = data**: `public/venues/<id>/` holds `model.compressed.ply`, `config.json`, thumbnail, loading image. The config has model rotation, scale, position, floor height, start position and yaw/pitch/FOV, `playerRadius`, `walkable` polygon, `obstacles` polygons, `pois`, optional `metersPerUnit`. The pipeline outputs only the model; the config is **authored by hand**.
- **Roaming**: PointerLockControls with custom WASD, Shift to sprint (2.5 and 5 m/s), exponential smoothing, 2D polygon collision against `walkable` and `obstacles`.
- **Dev authoring keys**: `P` logs spawn, `C` adds a polygon corner, `X` undoes, `V` prints the polygon; debug panel with sliders and overlays.
- **POIs and search (Round 2)**: `Poi` has id, name, category, tags, floor position, optional zone polygon and pin height. DOM pins, hover/press `E` to inspect, `PoiCard`, ranked search (`search.ts`, `SearchPanel`), spatial index (nearest POIs, zones containing a point).
- **Navigation (Round 2)**: `navigation.ts` builds a grid from the walkable area, with obstacles and player radius blocked, runs **A\*** (8 neighbours, octile heuristic, binary heap, no corner cutting) and line-of-sight smoothing; `routeLayer.ts` draws chevron arrows, line, goal ring and beam; `GuideArrow`, `Minimap`, arrival pulse, reroute throttling, deep links.
- Also a landing page and models page, back button, error screen.

### Known gaps found in review (not yet fixed)
1. `rnd_iiitd/config.json` has 5 POIs; only "Reception @ RnD" looks real, 3 are "Sample Spot A/B/C" placeholders.
2. `metersPerUnit` is not set, so distances display as "units", not meters.
3. Pins render through walls (no depth); could reuse the nav grid's `visible()` for occlusion.
4. Arrival is detected by straight-line distance (0.8), so it can trigger through a wall.
5. No tests; no POI authoring key; search has no fuzzy matching; routes hug obstacles (no clearance cost).
6. No AR navigation.

## 7. Deliverables status

- **Technical Abstract** (`Technical Abstract.md` and `.pdf`, 4 pages, A4, built with a weasyprint venv that lived in the session scratchpad, which gets cleared): Round 1 content only. Describes video-only input, `frame.py`, COLMAP, **OpenSplat**, compressed PLY via SuperSplat, static site (no backend), capture SOP (slow walk, loop closure, orbit key objects at several heights), collision with polygons, results table (121 s and 10 min captures). It does **not** yet cover POIs, search or navigation (Section 7 of the old version listed them as planned, and that part was removed).
- Choices the user made: video only (no photos); no backend; no semantic masking, Grounding DINO or Gemini audit; no SuperSplat cleanup (only the compressed PLY export remains); tooling is Bun only; removed several stack rows (routing, venue setup tools, venue data, loading, performance, backend, hosting, LFS); no wall sliding.
- **Demo video script**: deleted by the user. A 2:45 version existed; it mentioned MASt3R, which is no longer used. The brief asks for 3 to 5 minutes.
- Removed from the repo by `1ab1e83`: the Node API, MongoDB, Twilio, FCM, MASt3R and Gemini code. Anything describing them is out of date.

## 8. Suggested next steps for the new chat
1. Decide and document **one** trainer (OpenSplat or Splatfacto) and make the README, Dockerfile, abstract and repo files match; push the missing OpenSplat scripts if that is the real pipeline.
2. Replace placeholder POIs with real ones and set `metersPerUnit`.
3. Fix pin occlusion and the arrival check; add a few `findRoute` tests.
4. Prepare Round 3 material: on-site capture SOP checklist, a 10 minute pitch, and Q&A notes on capture efficiency, processing turnaround, pathfinding accuracy and scalability (cell-based training).
5. If needed, update the Technical Abstract with the navigation and POI sections for any later submission.
