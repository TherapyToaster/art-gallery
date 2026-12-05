#!/bin/bash
# Full publish: replace the LIVE gallery (repo root) with the contents of preview/.
# Repo: TherapyToaster/art-gallery (Pages: main / root). Live = https://therapytoaster.github.io/art-gallery/
# Preview = https://therapytoaster.github.io/art-gallery/preview/   DO NOT RUN until Coty says go.
# gallery-data.json uses absolute jsdelivr pins for wall textures in BOTH preview and live, so no path rewrite is needed.
# Never print the remote URL (embedded credential).
set -euo pipefail
export GIT_TERMINAL_PROMPT=0
REPO=${ART_GALLERY_REPO:-/workspace/tt-live-split/repos/art-gallery}
cd "$REPO"
git pull -q --rebase 2>&1 | sed 's#https://[^ ]*#[remote]#g' || true
# root <- preview/ ; keep preview/, scripts/, README.md, .nojekyll, .git and the live embed-snippet.txt
find . -mindepth 1 -maxdepth 1 ! -name preview ! -name scripts ! -name .git ! -name .nojekyll ! -name README.md ! -name embed-snippet.txt -exec rm -rf {} +
tar -C preview --exclude='./embed-snippet.txt' -cf - . | tar -C . -xf -
git add -A .
if git diff --cached --quiet; then echo "nothing to publish" >&2; exit 0; fi
git -c user.name="TherapyToaster" -c user.email="tt-live@users.noreply.github.com" \
  commit -q -m "Publish: Art Gallery 3D preview -> live (full)"
git push origin HEAD:main 2>&1 | sed 's#https://[^ ]*#[remote]#g'
echo "pushed $(git log -1 --format=%h); live index sha1 $(sha1sum index.html | cut -c1-12)"
