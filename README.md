# Toaster Art Gallery 3D

Live: https://therapytoaster.github.io/art-gallery/  (iframe src for therapytoaster.com/art-gallery: `https://therapytoaster.github.io/art-gallery/index.html`)
Preview: https://therapytoaster.github.io/art-gallery/preview/

Moved out of `TherapyToaster/tt-live` (`museum3d/`, `preview/museum3d/`) on 2026-12-05 to keep tt-live under the 1 GB Pages limit.

- Root = live. `preview/` = work in progress, same shape.
- `hi/` close-ups, `w/` wall thumbs, `v/` animated loops, `models/`, `lib/` (three.js) live in this repo.
- Wall textures (`gallery-data.json`) load from tt-live `a/23/` through a jsdelivr commit pin (absolute URLs in both live and preview). Bump the pin if a new wall pack is published.
- `scripts/publish-live.sh` (full preview -> live) and `scripts/publish-data-live.sh` (data + new media only). Do not rewrite history of tt-live: the pins depend on it.
