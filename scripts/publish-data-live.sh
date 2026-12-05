#!/bin/bash
# Data-only publish: copies gallery-data.json, sol-artists.json and any NEW hi/ w/ v/ assets
# from preview/ to the LIVE root of TherapyToaster/art-gallery. Leaves index.html untouched.
# DO NOT RUN until Coty says go. Never print the remote URL (embedded credential).
set -euo pipefail
export GIT_TERMINAL_PROMPT=0
REPO=${ART_GALLERY_REPO:-/workspace/tt-live-split/repos/art-gallery}
cd "$REPO"
git pull -q --rebase 2>&1 | sed 's#https://[^ ]*#[remote]#g' || true
SRC=preview
# no path rewrite: both gallery-data.json files use absolute jsdelivr pins
cp -a "$SRC/gallery-data.json" gallery-data.json
[ -f "$SRC/sol-artists.json" ] && cp -a "$SRC/sol-artists.json" sol-artists.json
copied=0
for sub in hi w v; do
  mkdir -p "$sub"
  [ -d "$SRC/$sub" ] || continue
  while IFS= read -r -d '' f; do
    b=$(basename "$f")
    if [ ! -f "$sub/$b" ]; then cp -a "$f" "$sub/$b"; copied=$((copied+1)); fi
  done < <(find "$SRC/$sub" -maxdepth 1 -type f -print0)
done
echo "copied $copied new asset files into {hi,w,v}" >&2
git add gallery-data.json sol-artists.json hi w v
git reset -q -- index.html || true
if git diff --cached --name-only | grep -qx 'index.html'; then echo "REFUSING: index.html staged" >&2; exit 1; fi
if git diff --cached --quiet; then echo "nothing to publish" >&2; exit 0; fi
git -c user.name="TherapyToaster" -c user.email="tt-live@users.noreply.github.com" \
  commit -q -m "Publish: Art Gallery 3D data only (gallery-data + new assets; index.html unchanged)"
git push origin HEAD:main 2>&1 | sed 's#https://[^ ]*#[remote]#g'
