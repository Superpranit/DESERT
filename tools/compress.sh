#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cli=./node_modules/.bin/gltf-transform
"$cli" weld "$1" "$work/a.glb"
"$cli" simplify "$work/a.glb" "$work/b.glb" --ratio 0.14
"$cli" resize "$work/b.glb" "$work/c.glb" --width 1024 --height 2048
"$cli" jpeg "$work/c.glb" "$work/d.glb" --quality 82
"$cli" meshopt "$work/d.glb" site/sandworm.glb
node -e "let fs=require('fs');fs.writeFileSync('site/sandworm.txt',fs.readFileSync('site/sandworm.glb').toString('base64'))"
