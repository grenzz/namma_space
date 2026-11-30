# syntax=docker/dockerfile:1
# Pinned, portable environment: ffmpeg + COLMAP (CUDA, SfM and MVS) + Nerfstudio (Splatfacto)
# Base: Ubuntu 24.04 with the CUDA 12.8 toolkit (12.8 is the minimum for Blackwell, RTX 50 series)
FROM nvidia/cuda:12.8.1-devel-ubuntu24.04

ARG DEBIAN_FRONTEND=noninteractive
# ---- pinned versions (change here, then rebuild) ----
ARG COLMAP_TAG=4.2.1
ARG TORCH_VERSION=2.7.0
ARG TORCHVISION_VERSION=0.22.0
ARG NERFSTUDIO_VERSION=1.1.5
ARG GSPLAT_TAG=v1.4.0
# ---- GPU architecture: Blackwell only (RTX 50 series, for example RTX 5050). ----
# For other GPUs, add their architectures here and rebuild, for example "86;89;120" and "8.6;8.9;12.0".
ARG CUDA_ARCHS="120"
ARG TORCH_ARCH_LIST="12.0"
ARG BUILD_JOBS=8
# ---- container user, matches your laptop user so files in ./data are not owned by root ----
ARG USER_UID=1000
ARG USER_GID=1000

ENV TZ=Etc/UTC \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    PYTHONUNBUFFERED=1 \
    CUDA_HOME=/usr/local/cuda \
    NVIDIA_VISIBLE_DEVICES=all \
    NVIDIA_DRIVER_CAPABILITIES=compute,utility

# ---------- apt setup: retries, optional mirror, cached downloads ----------
# Downloaded .deb files are kept in a BuildKit cache, so a failed or interrupted build does not start the download again.
ARG UBUNTU_MIRROR=
RUN rm -f /etc/apt/apt.conf.d/docker-clean \
 && echo 'Binary::apt::APT::Keep-Downloaded-Packages "true";' > /etc/apt/apt.conf.d/keep-cache \
 && printf 'Acquire::Retries "8";\nAcquire::http::Timeout "60";\nAcquire::https::Timeout "60";\n' > /etc/apt/apt.conf.d/80-retries \
 && if [ -n "${UBUNTU_MIRROR}" ]; then \
        sed -i "s|http://archive.ubuntu.com/ubuntu/\?|${UBUNTU_MIRROR%/}/|g; s|http://security.ubuntu.com/ubuntu/\?|${UBUNTU_MIRROR%/}/|g" \
            /etc/apt/sources.list.d/ubuntu.sources /etc/apt/sources.list 2>/dev/null || true; \
    fi

# ---------- system packages: tools, Python, ffmpeg ----------
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends --fix-missing \
        ca-certificates curl wget git nano less unzip htop \
        ffmpeg python3 python3-venv python3-dev python3-pip \
        libgl1 libglib2.0-0 libgomp1

# ---------- system packages: COLMAP build dependencies ----------
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends --fix-missing \
        cmake ninja-build build-essential pkg-config \
        libboost-program-options-dev libboost-graph-dev libboost-system-dev libboost-filesystem-dev \
        libeigen3-dev libopenimageio-dev openimageio-tools libmetis-dev libgoogle-glog-dev \
        libgtest-dev libgmock-dev libsqlite3-dev libglew-dev libcgal-dev libceres-dev \
        libsuitesparse-dev libcurl4-openssl-dev libssl-dev \
 && mkdir -p /usr/include/opencv4 \
 && apt-get install -y --no-install-recommends --fix-missing libopenblas-openmp-dev \
 && (update-alternatives --set libblas.so-x86_64-linux-gnu /usr/lib/x86_64-linux-gnu/openblas-openmp/libblas.so || true) \
 && (update-alternatives --set liblapack.so-x86_64-linux-gnu /usr/lib/x86_64-linux-gnu/openblas-openmp/liblapack.so || true) \
 && (update-alternatives --set libblas.so.3-x86_64-linux-gnu /usr/lib/x86_64-linux-gnu/openblas-openmp/libblas.so.3 || true) \
 && (update-alternatives --set liblapack.so.3-x86_64-linux-gnu /usr/lib/x86_64-linux-gnu/openblas-openmp/liblapack.so.3 || true)

# ---------- COLMAP (CUDA, headless, includes MVS: patch_match_stereo, stereo_fusion, meshers) ----------
RUN git clone --branch ${COLMAP_TAG} --depth 1 https://github.com/colmap/colmap.git /tmp/colmap \
 && cmake -S /tmp/colmap -B /tmp/colmap/build -GNinja \
        -DCMAKE_BUILD_TYPE=Release \
        -DCMAKE_INSTALL_PREFIX=/usr/local \
        -DCUDA_ENABLED=ON \
        -DCMAKE_CUDA_ARCHITECTURES="${CUDA_ARCHS}" \
        -DGUI_ENABLED=OFF \
        -DTESTS_ENABLED=OFF \
        -DONNX_ENABLED=OFF \
 && cmake --build /tmp/colmap/build --parallel ${BUILD_JOBS} \
 && cmake --install /tmp/colmap/build \
 && rm -rf /tmp/colmap \
 && ldconfig

# ---------- non root user ----------
RUN (userdel -r ubuntu 2>/dev/null || true) && (groupdel ubuntu 2>/dev/null || true) \
 && groupadd --gid ${USER_GID} dev \
 && useradd --create-home --uid ${USER_UID} --gid ${USER_GID} --shell /bin/bash dev \
 && mkdir -p /workspace /opt/venv /home/dev/.cache \
 && chown -R dev:dev /workspace /opt/venv /home/dev

USER dev
WORKDIR /workspace

# ---------- Python environment ----------
ENV VIRTUAL_ENV=/opt/venv \
    PATH=/opt/venv/bin:${PATH} \
    TORCH_CUDA_ARCH_LIST=${TORCH_ARCH_LIST}

RUN python3 -m venv /opt/venv \
 && pip install --no-cache-dir --upgrade pip setuptools wheel ninja

RUN pip install --no-cache-dir \
        torch==${TORCH_VERSION} torchvision==${TORCHVISION_VERSION} \
        --index-url https://download.pytorch.org/whl/cu128

RUN pip install --no-cache-dir opencv-python-headless nerfstudio==${NERFSTUDIO_VERSION}

# gsplat (Splatfacto backend) compiled here for the listed GPU architecture instead of JIT on first run
ARG GSPLAT_JOBS=2
RUN MAX_JOBS=${GSPLAT_JOBS} pip install --no-cache-dir --no-build-isolation --force-reinstall --no-deps \
        "git+https://github.com/nerfstudio-project/gsplat.git@${GSPLAT_TAG}"

CMD ["bash"]
