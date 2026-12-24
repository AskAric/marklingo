#!/bin/sh
# Makes .cache/cmark.node: cmark-gfm, the parser of GitHub, for verify/cmark.ts. Does nothing if it is there.
# Needs git, cmake and a C compiler. Only the checks in verify/ use it. It is no part of the library.
set -eu
VERSION=0.29.0.gfm.14
COMMIT=7fe8904ee31fa24b772ae565c4908b1394850de6

cd "$(dirname "$0")/.."
source=.cache/cmark-gfm
out=.cache/cmark.node
[ -f "$out" ] && [ "$out" -nt verify/cmark.c ] && [ "$out" -nt verify/cmark.sh ] && exit 0

mkdir -p .cache
[ -d "$source" ] || git clone --quiet --depth 1 --branch "$VERSION" https://github.com/github/cmark-gfm.git "$source"
[ "$(git -C "$source" rev-parse HEAD)" = "$COMMIT" ] || { echo "$source is not cmark-gfm $VERSION" >&2; exit 1; }

cmake -S "$source" -B "$source/build" -DCMAKE_BUILD_TYPE=Release -DCMAKE_POSITION_INDEPENDENT_CODE=ON -DCMARK_TESTS=OFF -DCMARK_SHARED=OFF -DCMARK_STATIC=ON >/dev/null
cmake --build "$source/build" --parallel >/dev/null

headers=$(node -p 'require("node:path").resolve(process.execPath, "../../include/node")')
[ "$(uname)" = Darwin ] && link="-bundle -undefined dynamic_lookup" || link=-shared
# shellcheck disable=SC2086
cc -O2 -Wall -Wextra -Werror -fPIC $link -DCMARK_GFM_STATIC_DEFINE \
  -I"$headers" -I"$source/src" -I"$source/extensions" -I"$source/build/src" -I"$source/build/extensions" \
  verify/cmark.c "$source/build/extensions/libcmark-gfm-extensions.a" "$source/build/src/libcmark-gfm.a" -o "$out"
