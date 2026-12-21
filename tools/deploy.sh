#!/usr/bin/env bash
# Publish the website (the site/ folder) to GitHub Pages, on the gh-pages branch of this repo.
# Usage (repo root): bash tools/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
REMOTE=$(git remote get-url origin)
for f in index.html app.js desert.js target.jpg target.json targets.mind; do [ -e "site/$f" ] || { echo "missing site/$f"; exit 1; }; done
TMP=$(mktemp -d)
cp -R site/. "$TMP"/
touch "$TMP/.nojekyll"
cd "$TMP"
git init -q
git checkout -q -b gh-pages
git add -A
git -c user.name="${GIT_AUTHOR_NAME:-sand-leviathan}" -c user.email="${GIT_AUTHOR_EMAIL:-sand-leviathan@users.noreply.github.com}" commit -qm "Publish site $(date -u +%Y-%m-%dT%H:%MZ)"
git push -qf "$REMOTE" gh-pages
cd - >/dev/null; rm -rf "$TMP"
echo "Pushed to gh-pages. GitHub Pages updates in 1-2 minutes."
