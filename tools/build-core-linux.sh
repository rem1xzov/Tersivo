#!/usr/bin/env bash
# Build the pinned Apache-2.0 public SDK and Release WASM, never the private editor.
set -euo pipefail
cd "$(dirname "$0")/.."
git submodule update --init --depth 1 engine
cd engine
git submodule update --init --depth 1 tools/emsdk third_party/glm
pnpm install --frozen-lockfile --ignore-scripts --filter esengine
node build-tools/toolchain/setup-emsdk.js
# shellcheck disable=SC1091
source tools/emsdk/emsdk_env.sh
export EM_CONFIG="$PWD/tools/emsdk/.emscripten"
remap="-ffile-prefix-map=$PWD=."
emcmake cmake -S . -B build/wasm/public -G Ninja -DES_BUILD_WEB=ON -DES_ENABLE_SPINE=OFF -DES_BUILD_TESTS=OFF -DCMAKE_BUILD_TYPE=Release "-DCMAKE_C_FLAGS=$remap" "-DCMAKE_CXX_FLAGS=$remap"
cmake --build build/wasm/public --target esengine_sdk --parallel 2
cd sdk
node scripts/build-worker.mjs
pnpm exec rolldown -c
