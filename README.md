<div align="center">
  <h1>Namma Space</h1>
  <p><strong>Every space. A new way to explore.</strong></p>
  <p>Turn indoor spaces into photorealistic, browser-based 3D walkthroughs with Gaussian Splatting, free-roam controls, and point-of-interest navigation.</p>
  <p>
    <a href="https://grenzz.github.io/namma_space/">Live Demo</a>
    ·
    <a href="https://github.com/grenzz/namma_space">GitHub Repository</a>
  </p>
</div>

---

## Overview

**Namma Space** is a digital-twin exploration platform that transforms smartphone footage of an indoor environment into an interactive 3D space that can be explored directly in a web browser.

The project combines a 3D reconstruction workflow with a custom web viewer. A captured walkthrough video is processed into a **3D Gaussian Splatting (3DGS)** model. The model is then placed in the viewer alongside spatial metadata that defines walkable areas, obstacles, floor elevations, and points of interest (POIs).

Visitors can explore a venue in first person, move around its interior, search for places, and receive route guidance to selected destinations. The viewer is delivered as a static website: reconstruction is performed offline, while the finished model and venue data are served as static assets. **No application backend, database, or runtime API is required by the current implementation.**

## Live Project

The repository currently includes two venue configurations:

- **R&D @ IIITD** — an indoor space at IIIT Delhi.
- **Auditorium @ IITB** — an auditorium at IIT Bombay.

<p align="center">
  <img src="public/venues/rnd_iiitd/load.png" alt="R&D at IIIT Delhi venue preview" width="49%" />
  <img src="public/venues/auditorium/auditorium_iitb.png" alt="Auditorium at IIT Bombay venue preview" width="49%" />
</p>

Open the [live deployment](https://grenzz.github.io/namma_space/) and select a venue to enter its walkthrough.

## Features

### Interactive 3D exploration

- Browser-based rendering of Gaussian Splat models using **Spark** and **Three.js**.
- First-person navigation with mouse look and keyboard movement.
- Smooth acceleration and deceleration, with a sprint option.
- Camera height follows configured floor elevations, including ramps and stepped areas.
- Collision handling keeps the visitor within the authored walkable region and prevents movement through configured obstacles.
- Loading progress, graphics compatibility checks, and error states.

### Points of interest and navigation

- Configurable POIs with names, categories, tags, positions, and optional zones.
- Search across POI names, categories, and tags.
- Route planning over a grid derived from the walkable area and obstacles.
- A* pathfinding with diagonal movement, obstacle clearance, nearest-walkable-point handling, and line-of-sight path smoothing.
- On-screen route guidance, directional indicators, and arrival feedback.
- Interactive minimap showing the venue outline, visitor position, view direction, selected POI, and route.
- Shareable venue links that can open a selected POI and optionally start guidance.

### Venue authoring and development tools

- Venue-specific JSON configuration separates spatial metadata from the 3D model.
- Configurable model transform, starting position, camera orientation, and player radius.
- Walkable polygons, obstacle polygons, flat height zones, and ramp definitions.
- Development-only overlays for the navigation grid, walkable and obstacle boundaries, FPS, and venue debugging.

## System Architecture

Namma Space is organised into three main stages: **capture**, **3D reconstruction**, and **web-based exploration**.

```mermaid
flowchart LR
    A[Smartphone walkthrough video] --> B[Frame extraction]
    B --> C[COLMAP]
    C --> D[Camera poses and sparse reconstruction]
    D --> E[Nerfstudio Splatfacto / gsplat]
    E --> F[Gaussian Splat PLY export]
    F --> G[Web-ready model asset]
    G --> H[Static venue assets]
    I[Venue config JSON] --> H
    H --> J[React + TypeScript viewer]
    J --> K[Three.js scene + Spark renderer]
    J --> L[Movement, collision, POIs and routing]
```

### 1. Capture

A smartphone is used to record a continuous walkthrough of the indoor environment. The capture should provide consistent coverage, sharp frames, and sufficient visual overlap for camera-pose estimation.

The recommended capture procedure is described in the [Technical Abstract](Documents/Technical%20Abstract.md). In brief:

- Record at 1080p or higher, keeping the phone orientation consistent.
- Walk slowly and keep the camera steady.
- Cover the perimeter and interior of the space, maintaining visual overlap between views.
- Avoid fast pans, strong reflections, moving people, and temporary clutter where possible.
- Prefer a continuous loop that returns near the starting point.

### 2. Frame extraction

The reconstruction pipeline works with images rather than directly training from a video. The helper script `Image_to_3D/frame.py` divides a video into temporal windows and selects the sharpest frame in each window using the variance of the Laplacian. Frames are saved as JPEGs and resized, by default, so their longest side does not exceed 1600 pixels. The resulting frame count is approximate because it depends on the input video length and the size of each window.

```bash
python Image_to_3D/frame.py <input-video> <output-directory> <target-frame-count> [max-image-side]
```

Example:

```bash
python Image_to_3D/frame.py capture.mp4 Image_to_3D/data/scene1/images 300
```

The optional fourth argument changes the maximum image dimension. The default is `1600` pixels.

### 3. Camera pose estimation and reconstruction

**COLMAP** performs structure-from-motion (SfM) to estimate camera poses and reconstruct sparse scene geometry from the extracted frames. The checked-in Docker environment also includes COLMAP's dense multi-view stereo (MVS) tools; dense reconstruction is optional for the Splatfacto training workflow described below.

Additional helper scripts are available under `Image_to_3D/`:

| Script | Purpose |
|---|---|
| `frame.py` | Select sharp frames from a video. |
| `timeline.py` | Inspect image registration coverage and identify gaps in a reconstruction. |
| `read_write_model.py` | Read and write COLMAP model data. |
| `split_cells.py` | Partition a sparse scene into spatial cells for separate processing. |
| `merge_cells.py` | Combine the Gaussian PLY outputs from processed cells. |
| `scripts/` | Environment checks and reconstruction diagnostics. |

Cell splitting is provided as a helper for larger scenes where processing the full reconstruction as one job may be impractical. It is not an automatic stage in the frontend build.

### 4. Gaussian Splatting and model export

The checked-in reconstruction environment is configured for **Nerfstudio Splatfacto** with **gsplat**. Splatfacto trains a 3D Gaussian representation using the COLMAP reconstruction and images. The resulting Gaussian model is exported as a PLY file and prepared for delivery through the web viewer.

The repository contains a Docker environment with pinned versions for the reconstruction toolchain. The documented environment uses:

| Component | Configured version / setup |
|---|---|
| Base image | NVIDIA CUDA 12.8.1, Ubuntu 24.04 |
| COLMAP | 4.2.1, CUDA-enabled and headless |
| PyTorch | 2.7.0 |
| torchvision | 0.22.0 |
| Nerfstudio | 1.1.5 |
| gsplat | 1.4.0 |
| Default GPU architecture | `sm_120` (Blackwell / RTX 50 series) |

> **Pipeline note:** Some project documentation and credit notes also refer to OpenSplat. The Dockerfile and `Image_to_3D/README.md` currently define the reproducible container environment around Nerfstudio Splatfacto and gsplat. This README describes the checked-in environment rather than assuming that every existing model was trained with the same toolchain.

### 5. Static model delivery

The prepared PLY model is stored with the corresponding venue under `public/venues/<venue-id>/`. The venue's `config.json` references the model and defines how it should be positioned and explored.

Large model files are tracked with **Git LFS**. The repository's `.gitattributes` configures LFS for `*.ply`, `*.db`, and `*.bin` files. Make sure Git LFS is installed before cloning or pushing large model assets.

## Technology Stack

| Layer | Technology | Role in the project |
|---|---|---|
| Frontend framework | React 19, TypeScript, Vite | Application structure, typed UI, and development/build tooling. |
| Routing | React Router 7 | Hash-based navigation between the landing page, venue catalogue, and viewer. |
| 3D engine | Three.js | WebGL2 scene, camera, render loop, scene objects, and spatial overlays. |
| Gaussian Splat rendering | Spark | Loads and renders Gaussian Splat PLY models in the browser. |
| First-person controls | Three.js `PointerLockControls` and custom movement logic | Mouse look, WASD movement, sprinting, and smoothed motion. |
| Navigation | Custom grid-based A* implementation | Route calculation around configured walkable boundaries and obstacles. |
| State management | Zustand 5 | Viewer loading, UI overlays, POI selection, and navigation state. |
| Styling and animation | Tailwind CSS 4, Framer Motion, Lucide React, Geist | Layout, motion, icons, and typography. |
| Package and deployment tools | Bun, Oxlint, GitHub Actions, Git LFS, GitHub Pages | Dependency management, linting, large model assets, and static deployment. |

## Frontend and Viewer Architecture

The frontend is a React single-page application built with Vite and TypeScript. It uses hash-based routing and loads venue data and model assets from the static `public/` directory.

### Frontend structure

| Route | Page | Responsibility |
|---|---|---|
| `/#/` | Landing page | Project introduction and animated entry experience. |
| `/#/models` | Models page | Loads the venue catalogue and presents available spaces. |
| `/#/<venue-id>` | Viewer page | Loads a venue configuration and launches the interactive 3D walkthrough. |

The venue catalogue is read from `public/venues/index.json`. Selecting a venue loads `public/venues/<venue-id>/config.json`, which is validated and normalised before it is passed to the viewer.

### Viewer runtime

The viewer is implemented as a set of focused modules rather than a single scene component.

1. **Scene creation** — Three.js creates the WebGL2 renderer, scene, perspective camera, and render loop.
2. **Splat loading** — Spark's `SplatMesh` loads the PLY bytes and applies the transform defined by the venue configuration.
3. **Movement** — Three.js `PointerLockControls` provides mouse-look and camera movement. Custom movement logic handles WASD input, sprinting, velocity smoothing, and floor-height interpolation.
4. **Collision** — Walkable and obstacle polygons define where the player can move. Collision resolution checks the player's radius against those boundaries.
5. **Floor elevation** — Height zones define raised or lowered floor sections. A zone may have a constant height or a ramp between two points.
6. **Navigation** — A walkability grid is generated from the venue's spatial data. A* search computes a route to a selected POI, and line-of-sight checks simplify the resulting path.
7. **POI interaction** — POIs are rendered as an overlay and can be inspected, selected, searched, or opened through a shareable deep link.
8. **Guidance and minimap** — React interface components display route guidance, arrival feedback, search results, and a canvas-based minimap.

The Three.js scene and Spark renderer handle the 3D view, while React components handle the surrounding controls and interface. Zustand stores coordinate viewer UI, loading, POI selection, and navigation state.

### Main source directories

```text
src/
├── app/                  # Application shell and hash-based router
├── components/           # Shared UI components
├── features/
│   ├── venues/            # Venue types, config normalisation, and data hooks
│   └── viewer/
│       ├── components/    # Viewer UI: search, POI cards, minimap, hints, loader
│       ├── engine/        # Three.js scene, splat loading, movement, collision, routing
│       └── store/         # Zustand state stores
├── pages/                 # Landing, venue catalogue, and viewer pages
├── assets/                # Static frontend assets
└── lib/                    # Shared helpers, including asset URL resolution

public/
└── venues/
    ├── index.json         # Venue catalogue
    ├── rnd_iiitd/          # R&D @ IIITD model, preview assets, and configuration
    └── auditorium/         # Auditorium @ IITB model, preview assets, and configuration

Image_to_3D/                # Video processing and 3D reconstruction tools
Documents/                  # Technical abstract and open-source credits
sample_data/                # Example extracted frames
```

## Getting Started: Web Viewer

You can run the frontend locally without installing the 3D reconstruction environment. The repository's venue model files must be available locally for the corresponding walkthroughs to load.

### Requirements

- [Bun](https://bun.sh/) for dependency installation and project scripts.
- [Git LFS](https://git-lfs.com/) to retrieve the large Gaussian PLY assets.
- A modern browser with **WebGL 2** and hardware-accelerated graphics for the 3D viewer.

### 1. Clone the repository

```bash
git lfs install
git clone https://github.com/grenzz/namma_space.git
cd namma_space
```

If the repository has already been cloned without its LFS assets, retrieve them with:

```bash
git lfs pull
```

### 2. Install dependencies

```bash
bun install --frozen-lockfile
```

### 3. Start the development server

```bash
bun run dev
```

Open the local URL printed by Vite. The main routes are:

- `/#/` — landing page
- `/#/models` — venue catalogue
- `/#/rnd_iiitd` — R&D @ IIITD viewer
- `/#/auditorium` — Auditorium @ IITB viewer

### 4. Build and preview for production

```bash
bun run build
bun run preview
```

The production build is generated in `dist/`.

### Available scripts

| Command | Description |
|---|---|
| `bun run dev` | Start the Vite development server. |
| `bun run build` | Run the TypeScript project build and create the production bundle. |
| `bun run lint` | Run Oxlint. |
| `bun run preview` | Preview the production build locally. |

## Getting Started: 3D Reconstruction

The reconstruction environment is separate from the frontend. It uses Docker so that COLMAP, CUDA, PyTorch, Nerfstudio, and gsplat can run in a consistent environment.

### Requirements

- Docker Engine and Docker Compose.
- An NVIDIA GPU supported by the configured CUDA and PyTorch build.
- A compatible NVIDIA driver and NVIDIA Container Toolkit on the host.
- Sufficient disk space for the image build, source video, extracted frames, and training outputs.

The supplied Dockerfile is configured for **Blackwell (`sm_120`, RTX 50-series) GPUs** by default. Other GPU architectures require changing `CUDA_ARCHS` and `TORCH_ARCH_LIST` in `Image_to_3D/Dockerfile` before building. The environment README contains additional notes about adapting these values.

### 1. Build and start the environment

```bash
cd Image_to_3D
docker compose build
docker compose up -d
docker compose exec splat bash
```

The project directory is mounted at `/workspace` inside the container. Place the source video in `Image_to_3D/data/` before starting, or copy it into the mounted directory.

### 2. Extract frames

Run these commands inside the container:

```bash
S=/workspace/data/scene1
mkdir -p "$S/images"
python /workspace/frame.py /workspace/data/capture.mp4 "$S/images" 300
```

This selects approximately the target number of sharp frames from the video. Adjust the target count according to the length and visual coverage of the capture.

### 3. Run COLMAP

```bash
colmap feature_extractor \
  --database_path "$S/database.db" \
  --image_path "$S/images" \
  --ImageReader.single_camera 1 \
  --ImageReader.camera_model SIMPLE_RADIAL \
  --FeatureExtraction.use_gpu 1

colmap exhaustive_matcher \
  --database_path "$S/database.db" \
  --FeatureMatching.use_gpu 1

mkdir -p "$S/sparse"
colmap mapper \
  --database_path "$S/database.db" \
  --image_path "$S/images" \
  --output_path "$S/sparse"
```

Undistort the registered images and reconstruction for the training input:

```bash
colmap image_undistorter \
  --image_path "$S/images" \
  --input_path "$S/sparse/0" \
  --output_path "$S/undistorted" \
  --output_type COLMAP
```

For long walkthroughs, the reconstruction notes also describe `sequential_matcher` as an alternative to exhaustive matching. Dense MVS can be run when required, but it is not needed for the Splatfacto command below.

### 4. Train the Gaussian Splat

```bash
ns-train splatfacto \
  --data "$S/undistorted" \
  --output-dir "$S/outputs" \
  colmap \
  --colmap-path sparse \
  --images-path images
```

Nerfstudio writes the training run and its configuration under the output directory. Use the generated `config.yml` when exporting:

```bash
ns-export gaussian-splat \
  --load-config <path-to-config.yml> \
  --output-dir "$S/export"
```

Prepare the exported PLY for browser delivery, then place it in the appropriate `public/venues/<venue-id>/` directory. The exact export and compression workflow may depend on the model and the tools used for that reconstruction.

### 5. Stop the environment

```bash
docker compose down
```

The scene data remains in `Image_to_3D/data/` on the host because that directory is mounted into the container.

For additional pinned-version details, environment checks, GPU notes, and the complete reconstruction walkthrough, see [`Image_to_3D/README.md`](Image_to_3D/README.md).

## Adding a New Venue

The viewer is designed so that a new venue can be added primarily through static assets and JSON configuration, without changing the viewer's core code.

### 1. Create the venue directory

```text
public/venues/<venue-id>/
├── config.json
├── thumbnail.png
├── load.png
└── model.compressed.ply
```

The preview and loading images are optional from the data model's perspective, but are used by the venue catalogue and loading experience when supplied. The PLY filename can be changed as long as `modelUrl` points to it.

### 2. Add a venue configuration

Create `public/venues/<venue-id>/config.json`. The following is a compact example of the supported structure:

```json
{
  "id": "example_venue",
  "name": "Example Venue",
  "modelUrl": "/venues/example_venue/model.compressed.ply",
  "rotation": [0, 0, 0],
  "scale": 1,
  "position": [0, 0, 0],
  "floorHeight": 0,
  "startPosition": [0, 0, 0],
  "startYaw": 0,
  "startPitch": 0,
  "playerRadius": 0.3,
  "walkable": [
    [-5, -5],
    [5, -5],
    [5, 5],
    [-5, 5]
  ],
  "obstacles": [],
  "heightZones": [],
  "pois": [
    {
      "id": "main_entry",
      "name": "Main Entrance",
      "category": "entrance",
      "tags": ["entry", "door"],
      "position": [0, 4]
    }
  ]
}
```

Important coordinate conventions:

- `startPosition`, `rotation`, and `position` are three-dimensional `[x, y, z]` vectors.
- `walkable`, `obstacles`, POI `position`, POI `zone`, and height-zone `polygon` values use floor-plane `[x, z]` coordinates.
- `rotation` is specified in degrees.
- `startYaw` and `startPitch` are specified in degrees.
- `playerRadius` controls the clearance used by movement and navigation.
- A `heightZones` entry can provide a constant `height` or a `ramp` with `from`, `to`, `fromHeight`, and `toHeight` values.
- `metersPerUnit` is optional. Set it only after calibrating the model against a known real-world distance; it is used to display physical distances.

### 3. Register the venue

Add an entry to `public/venues/index.json`:

```json
{
  "id": "example_venue",
  "name": "Example Venue",
  "thumbnail": "/venues/example_venue/thumbnail.png",
  "loadingImage": "/venues/example_venue/load.png"
}
```

### 4. Author and validate spatial metadata

The model and its spatial metadata are authored separately. Use the viewer's development debug tools to align the model and verify the starting position, walkable outline, obstacles, and height zones. The development movement controls can also print the current start position and camera orientation to the browser console (`P`).

Check that:

- The starting position is on a walkable surface.
- Walkable and obstacle polygons follow the model's coordinate frame.
- Obstacle polygons accurately represent furniture, walls, and other blocked areas.
- POIs are placed on valid floor positions and have unique IDs.
- Routes reach the intended POIs without passing through obstacles.
- Floor height and ramp values match the visual model.

Once the configuration is ready, open `/#/<venue-id>` to test the venue.

## Controls

The viewer displays its control hints when the scene is open. The default desktop controls are:

| Input | Action |
|---|---|
| `W`, `A`, `S`, `D` | Move forward, left, backward, and right. |
| Mouse | Look around. |
| `Shift` | Sprint. |
| `E` | Inspect the place currently in view. |
| `F` or `/` | Open place search. |
| `G` | Start or stop guidance to the selected place. |
| `M` | Toggle the minimap. |
| `Esc` | Release the mouse cursor / pause movement. |

The search panel also supports `Ctrl+K` (or `Cmd+K`) to open search. In search results, `Enter` starts guidance and `Shift+Enter` jumps directly to the selected place.

## Deployment

The repository includes a GitHub Actions workflow at `.github/workflows/deploy.yml`.

On pushes to `main` (and on manual workflow dispatch), the workflow:

1. Checks out the repository with Git LFS enabled.
2. Installs Bun.
3. Installs dependencies from the lockfile.
4. Runs the production build.
5. Uploads `dist/` and deploys it to GitHub Pages.

To use this workflow in a GitHub repository, enable **GitHub Pages** with **GitHub Actions** as the build and deployment source. Ensure the repository's Actions permissions allow the workflow to publish Pages artifacts.

## Current Scope and Limitations

- Model reconstruction and training are offline processes; the browser only loads the prepared model.
- Walkable areas, obstacles, floor-height zones, and POIs are authored in venue JSON rather than automatically inferred from the Gaussian model.
- The viewer requires WebGL 2 and benefits from a hardware-accelerated browser/GPU. Software rendering is not suitable for a smooth walkthrough.
- Large PLY assets can increase initial download time, so model optimisation and Git LFS are important for practical deployment.
- The current repository implements the desktop browser walkthrough. A mobile AR navigation experience is not included in the current viewer implementation.

## Repository Documentation

- [`Documents/Technical Abstract.md`](Documents/Technical%20Abstract.md) — project motivation, system design, capture procedure, and technical overview.
- [`Documents/CREDITS.md`](Documents/CREDITS.md) — open-source projects, licences, and attribution.
- [`Image_to_3D/README.md`](Image_to_3D/README.md) — Docker environment and reconstruction workflow.
- [`sample_data/README.md`](sample_data/README.md) — example extracted frames and a quick frame-extraction check.

## Acknowledgements

Namma Space builds on open-source work from the computer vision, Gaussian Splatting, web graphics, and frontend communities. Please refer to [`Documents/CREDITS.md`](Documents/CREDITS.md) for the relevant projects and licence information.
