# Namma Space: Technical Abstract

**Techfest 2026-27, Round 1: 3D Reconstruction & Roaming**
**Team:** _<Zero0ne/ TM-6E564631EF6>_ · **Members:** _<Shaurya Pratap Singh, Manas Kumar, Yash Kumar, Mantavya Kaushik>_
**Repository:** https://github.com/grenzz/namma_space · **Live viewer:** _<[GitHub Pages URL](http://grenzz.github.io/namma_space/)>_

---

## 1. Summary

Namma Space turns a single smartphone video of an indoor space into a photorealistic, browser-based 3D walkthrough, with no manual 3D modelling and no install for the end user. It has three parts:

1. **A capture SOP** that a non-expert can follow with one phone.
2. **A reconstruction pipeline** that converts the video into a 3D Gaussian Splatting (3DGS) model, compressed for the web.
3. **A static web viewer** for first-person WASD and mouse-look roaming, with walls and furniture blocking movement.

We chose Gaussian Splatting over meshes or NeRFs because it gives photorealistic view synthesis, trains on a single GPU, and renders in real time in WebGL.

---

## 2. System Architecture

```
 ┌──────────────┐   ┌──────────────────────────────┐   ┌─────────────────────┐
 │  CAPTURE     │   │  RECONSTRUCTION              │   │  WEB VIEWER         │
 │  (phone)     │──▶│  COLMAP + Gaussian Splatting │──▶│  React + Three.js   │
 │  video only  │   │  + compressed PLY export     │   │  + Spark splats     │
 └──────────────┘   └──────────────────────────────┘   └─────────────────────┘
   SOP (Sec. 4)       pipeline (Sec. 3)                  walkthrough (Sec. 5)
```

The reconstruction runs offline on a GPU machine. Its output is a compressed model, committed to the repository and served as plain static files. **There is no backend**: the site is fully static, so it needs no server, database or API to run.

### 2.1 Technology stack

| Part | Tech | Purpose |
|---|---|---|
| Frontend framework | React 19 with Vite and TypeScript | Fast builds and clean structure |
| 3D engine | Three.js | Scene, camera, renderer and overlays |
| Splat rendering | Spark | Renders the Gaussian splat model in the browser |
| Movement and controls | PointerLockControls with custom WASD logic | First-person roaming with smooth acceleration and sprint |
| Collision | Custom walkable-area and obstacle collision code | Keeps the visitor inside the venue |
| Styling | Tailwind CSS v4 with the Geist font | Consistent modern look |
| UI components | shadcn/ui with Lucide icons | Buttons and panel controls |
| State management | Zustand | Small store for viewer overlay state |
| Model pipeline | COLMAP and OpenSplat (Gaussian Splatting) in Python | Reconstructs the 3D model from smartphone captures |
| Tooling | Bun (JavaScript runtime) | Package management and running builds |

### 2.2 Data flow

1. The venue is captured as one video (Section 4) and processed through the pipeline (Section 3).
2. The compressed splat is placed under `public/venues/<id>/` and committed, and the venue's `config.json` is then written by hand during venue authoring (Section 4.4). The pipeline itself outputs only the model.
3. A push to `main` triggers GitHub Actions, which builds the viewer and deploys it to GitHub Pages.
4. A visitor opens `/#/<venueId>`. The viewer fetches the config and model, streams the download with a progress bar, and starts the walkthrough.

A venue is pure data: the model URL, transform, start position, player radius, and the walkable area and obstacles. Adding a venue needs no code change.

---

## 3. Reconstruction Pipeline Design

The reconstruction works on still images, so the video is first converted to frames. The user only ever supplies a video.

**Stage 0: Video-to-frame extraction.** `frame.py` takes the video, an output folder and a target frame count. It splits the video into that many equal windows and keeps the sharpest frame in each (highest variance of the Laplacian). Each kept frame is downscaled to a maximum side of 1600 px and saved as a high-quality JPEG. The frame count stays fixed whatever the video length, motion-blurred frames are dropped automatically, and frames are spread evenly along the walking path. Our 121 s R&D capture gives 303 frames and our 10 min capture gives 1,881.

**Stage 1: Camera poses and sparse geometry (COLMAP).** COLMAP runs structure-from-motion on the frames: feature extraction, matching (a FAISS vocabulary-tree matcher for large frame sets) and incremental mapping. It outputs camera poses and a sparse point cloud, then the images are undistorted into the layout 3DGS expects. `timeline.py` reports how many frames registered and where gaps occur, which feeds the on-site quality check in Section 4.3.

**Stage 2: Gaussian Splatting training.** **OpenSplat** trains the scene with the standard 3D Gaussian Splatting photometric objective (L1 + SSIM) for 30,000 steps, turning the COLMAP output into a set of 3D Gaussians that reproduce each view. For very large scenes, `split_cells.py` partitions the scene into spatial cells on the floor plane, each cell trains independently, and `merge_cells.py` stitches them by keeping only the Gaussians nearest each cell's centroid.

**Stage 3: Compression.** The trained splat is exported as a compressed PLY using SuperSplat. On our test model this cut the file from about 280 MB to 45 MB, which is what makes in-browser streaming practical.

**Stage 4: Publish.** The compressed model is added to the repository as a venue (Section 2.2). The pipeline produces only the model. The venue's config is authored separately (Section 4.4).

**Why this design.**
- **Proven stack:** COLMAP and Gaussian Splatting are the most widely validated route from images to splats, with well-understood failure modes.
- **Scalability:** cell-based training bounds GPU memory per job, so larger floors need more cells, not more hardware.
- **Web-ready output:** compression turns a research-grade model into a file a normal laptop can download and render quickly.
- **Zero running cost:** the heavy work is done once offline, so serving a venue needs only static hosting.

---

## 4. Capture SOP (Standard Operating Procedure)

The capture is **one continuous video** and nothing else. The user does not take photos or pick frames, because frame selection is automatic (Stage 0). The SOP therefore focuses on making the video easy to turn into sharp, well-overlapping frames.

### 4.1 Before recording

1. Use one recent smartphone in video mode, kept in **one orientation throughout**. Lock exposure and focus if the camera allows. Wipe the lens and record at 1080p or higher, 30 fps. Do not use digital zoom.
2. Turn **all lights on** and open blinds for even light. Avoid glare and backlit windows.
3. Remove moving people and temporary clutter. People and mirrors cause ghosting in the model.
4. Open doors that should be walkable and close the rest.
5. Plan one continuous route that covers every area and ends where it started. Record it as **a single unbroken take**. If a venue is too large, record one video per zone and process each as its own scene.

### 4.2 While recording

1. **Walk slowly** (about 0.5 m/s), phone at chest height, steady grip. Slow walking guarantees each time window contains a sharp frame.
2. **Pan, don't spin.** Rotate gently, no faster than about 30° per second. Fast turns cause blur and break pose estimation.
3. **Follow a loop.** Sweep the perimeter, then cover the centre in a serpentine path, and return to the start so the reconstruction can close the loop.
4. **Overlap everything.** Keep at least 70% overlap between consecutive extracted frames, and look slightly left and right of the walking direction so each surface is seen from several angles.
5. **Corners, doorways and furniture.** Pause briefly at each corner and capture it from two positions. Walk through doorways forward, then turn and look back.
6. **Orbit key objects.** For each important object (a table, sofa, reception desk), imagine a centre point on it and walk a slow circle around that point, keeping the object in frame the whole way. This records every angle of the object. Repeat the orbit at two or three camera heights (for example knee, chest and head height, tilting the phone toward the object) so tops, sides and undersides are all seen. This is what makes the object reconstruct clearly instead of as a smear.
7. **Low-texture areas.** Keep some texture (a door, furniture, a poster) in frame near blank walls, glass or glossy floors, and avoid pointing straight at reflections.
8. In large open areas, add a second, lower pass to help the floor reconstruct cleanly.

### 4.3 Quality check before leaving the site

`timeline.py` shows how many extracted frames registered and where gaps are. Frames come out in video order, so a gap points straight to a stretch of the walk. Re-record that stretch before leaving. Our target is ≥85–90% of frames registered.

### 4.4 Venue authoring after reconstruction

1. **Orient the model** with the debug panel's live sliders (rotation, scale, height) and save the values to `config.json`, so the floor sits at `floorHeight` and walls are upright.
2. **Spawn point:** stand at the entrance in the viewer and press **P** to log the coordinates.
3. **Walkable area:** walk the floor boundary and press **C** at each corner (**X** undoes, **V** prints the polygon). Paste the polygon into `walkable`.
4. **Obstacles:** repeat the same corner-recording for each piece of furniture or hazard and paste each polygon into `obstacles`.
5. **Verify** with the debug overlays (grid, FPS, green walkable and red obstacle outlines) and confirm the player cannot pass through walls or furniture.

The same capture also supplies the data for Round 2 (POIs and pathfinding) with no new fieldwork.

---

## 5. Web Viewer & Walkthrough

**Rendering.** Three.js provides the scene and camera. Spark renders the Gaussian splats with GPU sorting in WebGL, so no mesh conversion is needed. A custom canvas point-cloud loading screen shows real download progress while the model streams. The pixel ratio is capped at 2 and antialiasing is off to keep frame rate steady on weaker laptops.

**Movement.** Click to capture the mouse (PointerLockControls), then **WASD** to move and **Shift** to sprint (2.5 and 5 m/s). Custom logic applies exponential velocity smoothing, so movement stays fluid and frame-rate independent, and the time step is clamped so a stalled tab cannot teleport the player. Eye height is locked above the configured floor.

**Collision.** Collision runs in 2D on the floor plane against the venue's polygons. The player is a circle of radius `playerRadius` (0.3 m) that must stay inside `walkable` and outside every `obstacles` polygon. A point-in-polygon test plus a closest-point-on-edge calculation pushes the player back out along the surface normal. Three relaxation passes handle corners, and if no valid position is found the player keeps the last valid one, so they can never end up inside a wall or furniture. Polygons are used because splats have no reliable surface to collide with.

**Delivery.** The viewer is a static single-page app on GitHub Pages with a hash router, so venue links can be shared or put in a QR code and refreshes never 404. GitHub Actions builds and deploys on every merge to `main`, and the viewer bundle is code-split so it loads only when a venue is opened.

---

## 6. Results: R&D @ IIITD Venue

Measured on two captures of the R&D building with the pipeline described above.

| Metric | R&D building, 121 s video | R&D building, 10 min video |
|---|---|---|
| Video length (= on-site capture time) | 121 s | 10 min |
| Frames extracted (1600 px) | 303 | 1,881 |
| Frames registered by COLMAP | 303 of 303 (100%), one model | 1,859 of 1,881 (98.8%), one model |
| Training | OpenSplat, 30,000 steps | OpenSplat, 30,000 steps |
| Training time (RTX 5050) | about 30 min | 4.5 hours |
| Model size (PLY → compressed) | n/a | 276 MB → 45 MB |


---

## 7. Limitations and Mitigations

- **Glass, mirrors and moving people** reconstruct poorly. The SOP tells the capturer to avoid or remove them.
- **GPU requirement:** training needs a CUDA-capable GPU, and processing is done offline by the team, not by end users.
- **Collision polygons are authored by hand** for now. Extracting the walkable area and obstacles automatically from the splat is a planned improvement.
- **Model size:** large venues produce large files. Compression and cell splitting keep downloads manageable.

---

## 8. Open-Source Credits

This work builds on open-source projects, used under their licences: **COLMAP**, **3D Gaussian Splatting** (Inria / GraphDeco), **OpenSplat**, **SuperSplat** (PlayCanvas), **Spark**, **Three.js**, **React**, **React Router**, **Vite**, **Tailwind CSS**, **shadcn/ui**, **Lucide**, **Geist**, **Zustand**, **Bun** and **Git LFS**.

**Reproduce:** from `Image_to_3D/`, run `python frame.py <video> ./frames 300`, then run COLMAP and OpenSplat training on the frames, as in the scene layout under `scene_rnd/`. Export a compressed PLY from SuperSplat, add it under `public/venues/<id>/`, write its `config.json` (Section 4.4), then run `bun install && bun run dev` for the viewer.
