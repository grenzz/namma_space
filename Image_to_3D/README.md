# splat-env

Pinned environment for: video -> frames (ffmpeg) -> COLMAP (GPU, SfM and MVS) -> Nerfstudio Splatfacto.
Everything runs in Docker. Your laptop provides the GPU, the CPU and the files.

## Layout

```
Dockerfile              toolchain and pinned versions
docker-compose.yml      GPU access, mounts, viewer port
.env                    your UID and GID, build jobs
.devcontainer/          VS Code Dev Containers config
scripts/                your scripts (check_env.sh is included)
data/                   videos, frames, COLMAP output, splats (not in git)
```

This folder is mounted at `/workspace` inside the container, so `scripts/` and `data/` are the same files on both sides.

## Pinned versions

| Part | Version |
|---|---|
| Base image | nvidia/cuda 12.8.1 devel, Ubuntu 24.04 |
| COLMAP | 4.2.1, CUDA, headless (no GUI) |
| PyTorch | 2.7.0 and torchvision 0.22.0 (cu128) |
| Nerfstudio | 1.1.5 |
| gsplat | 1.4.0 (the version Nerfstudio pins), compiled at build |
| GPU architecture | sm 120 only (Blackwell, RTX 50 series). Other GPUs need a rebuild, see Notes |

Change a pin in the `ARG` lines at the top of the Dockerfile and rebuild.

## First time

1. Check your IDs and fix `.env` if they are not 1000:
   ```bash
   id -u && id -g
   ```
2. Build (long, roughly 30 to 60 minutes, needs internet and about 15 GB of disk):
   ```bash
   docker compose build
   ```
   If the build runs out of RAM, set `BUILD_JOBS=4` in `.env`.
3. Start and enter:
   ```bash
   docker compose up -d
   docker compose exec splat bash
   ```
4. Check everything:
   ```bash
   ./scripts/check_env.sh
   ```

## VS Code

Open this folder in VS Code, run **Dev Containers: Reopen in Container**. The terminal, Python interpreter (`/opt/venv`) and all tools then run inside the container. Edits are saved to your laptop folder.

## Workflow (inside the container)

Set a scene folder and put the video in `data/`:

```bash
S=/workspace/data/scene1
mkdir -p $S/images
```

**1. Frames**
```bash
ffmpeg -i /workspace/data/video.mp4 -vf fps=2 -qmin 1 -q:v 1 $S/images/%05d.jpg
```

**2. COLMAP sparse reconstruction (GPU)**
```bash
colmap feature_extractor --database_path $S/database.db --image_path $S/images \
  --ImageReader.single_camera 1 --ImageReader.camera_model SIMPLE_RADIAL \
  --FeatureExtraction.use_gpu 1
colmap exhaustive_matcher --database_path $S/database.db --FeatureMatching.use_gpu 1
mkdir -p $S/sparse
colmap mapper --database_path $S/database.db --image_path $S/images --output_path $S/sparse
colmap model_converter --input_path $S/sparse/0 --output_path $S/sparse/0 --output_type TXT
```
Use `colmap <command> -h` to see every option. `sequential_matcher` suits long videos. The registered frames are listed in `$S/sparse/0/images.txt`.

**3. Undistort (also the input for MVS)**
```bash
colmap image_undistorter --image_path $S/images --input_path $S/sparse/0 \
  --output_path $S/undistorted --output_type COLMAP
```

**4. Dense MVS (optional)**
```bash
colmap patch_match_stereo --workspace_path $S/undistorted --workspace_format COLMAP \
  --PatchMatchStereo.max_image_size 1600 --PatchMatchStereo.geom_consistency true
colmap stereo_fusion --workspace_path $S/undistorted --workspace_format COLMAP \
  --input_type geometric --output_path $S/undistorted/fused.ply
```
The RTX 5050 has 8 GB of VRAM. If `patch_match_stereo` runs out of memory, lower `max_image_size` (for example 1200 or 1000).

**5. Gaussian splatting**
```bash
ns-train splatfacto --data $S/undistorted --output-dir $S/outputs \
  colmap --colmap-path sparse --images-path images
```
Run `ns-train splatfacto colmap --help` to confirm the flag names for this Nerfstudio version. The viewer opens on http://localhost:7007 in your laptop browser.

**6. Export**
```bash
ns-export gaussian-splat --load-config <path to config.yml in $S/outputs> --output-dir $S/export
```

## Notes

- `ns-process-data` can also run COLMAP for you, but Nerfstudio 1.1.5 was written before COLMAP 4.x and may pass outdated option names. Running COLMAP yourself, as above, avoids that and gives you full control of the SfM and MVS parameters.
- `tiny-cuda-nn` is not installed. It is only needed for `nerfacto`, not for Splatfacto.
- COLMAP is built without its GUI because the container has no display. Use the viewer for splats and open `.ply` files on your laptop for the rest.
- Stop with `docker compose down`. Your files stay in `./data`. Rebuild after changing the Dockerfile with `docker compose build`.
- The image is built for Blackwell GPUs (RTX 50 series) only, to keep the build fast and light on memory. On a laptop with a different NVIDIA GPU, edit `CUDA_ARCHS` and `TORCH_ARCH_LIST` at the top of the Dockerfile (for example `"86;89;120"` and `"8.6;8.9;12.0"`) and run `docker compose build`. Only the driver and the NVIDIA Container Toolkit are needed on the host.
