#!/usr/bin/env bash
# Sanity check for the container. Run it after the first build: ./scripts/check_env.sh
set -u

echo "== GPU"
nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv,noheader || echo "FAIL: no GPU visible"

echo "== nvcc"
nvcc --version | tail -n 2

echo "== ffmpeg"
ffmpeg -version | head -n 1

echo "== COLMAP"
colmap -h | head -n 3
colmap -h | grep -q "CUDA" && echo "COLMAP reports CUDA" || echo "WARNING: COLMAP does not report CUDA"

echo "== PyTorch and gsplat"
python - <<'PY'
import torch
print("torch", torch.__version__, "cuda", torch.version.cuda)
print("cuda available:", torch.cuda.is_available())
if not torch.cuda.is_available():
    raise SystemExit("FAIL: PyTorch cannot see the GPU")
print("device:", torch.cuda.get_device_name(0), "capability", torch.cuda.get_device_capability(0))
print("compiled archs:", torch.cuda.get_arch_list())

import gsplat
from gsplat import rasterization
dev = "cuda"
n = 100
means = torch.randn(n, 3, device=dev)
quats = torch.nn.functional.normalize(torch.randn(n, 4, device=dev), dim=-1)
scales = torch.rand(n, 3, device=dev) * 0.1
opacities = torch.rand(n, device=dev)
colors = torch.rand(n, 3, device=dev)
viewmats = torch.eye(4, device=dev)[None]
viewmats[:, 2, 3] = 3.0
K = torch.tensor([[100.0, 0, 64], [0, 100.0, 64], [0, 0, 1]], device=dev)[None]
img, alpha, _ = rasterization(means, quats, scales, opacities, colors, viewmats, K, 128, 128)
torch.cuda.synchronize()
print("gsplat", gsplat.__version__, "rasterization OK", tuple(img.shape))
PY

echo "== Nerfstudio"
ns-train --help > /dev/null 2>&1 && echo "ns-train OK" || echo "FAIL: ns-train"
