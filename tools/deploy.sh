#!/usr/bin/env bash
# Only deploy the static files. A normal push preserves existing branch history.
set -euo pipefail
cd "$(dirname "$0")/.."
remote="${1:-$(git remote get-url origin)}"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git init -q -b gh-pages "$tmp"
git -C "$tmp" remote add origin "$remote"
if git -C "$tmp" ls-remote --exit-code --heads origin gh-pages > /dev/null; then
 git -C "$tmp" fetch --depth=1 origin gh-pages
 git -C "$tmp" reset --hard FETCH_HEAD
 git -C "$tmp" rm -rq --ignore-unmatch .
fi
cp -R site/. "$tmp"
touch "$tmp/.nojekyll"
git -C "$tmp" add -A
git -C "$tmp" commit -m 'Deploy Sand Leviathan'
git -C "$tmp" push origin HEAD:gh-pages
