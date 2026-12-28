# Liberty and aerial imagery regression tests

These offline checks bundle the checkout’s TypeScript functions in memory. The map double records MapLibre layer operations and implements ordered insertion, removal, movement, paint state, sprite lifecycle and camera state. It rejects missing layer anchors, duplicate IDs and unregistered sources. No map tiles are fetched.

## Run from any checkout

In the directory containing these scripts, set the checkout path and the directory with installed Node packages. A single checkout containing both the base revision and working-tree patch is sufficient.

```sh
export MAP_ROOT=/path/to/openstreetmap-ng
export MAP_NODE_MODULES="$MAP_ROOT/node_modules"
MAP_REV=918b3cc node --test --test-reporter=spec layers.test.cjs
MAP_REV=918b3cc node matrix.cjs
node --test --test-reporter=spec layers.test.cjs
node matrix.cjs
```

The first two commands read commit 918b3ccff8a20cba4bf68d96e00d1ffe0710dd93 with git show and should each exit 1. The final two commands read the working tree and should exit 0 with the fix. By default the current directory is the checkout.

Tested on Node 22.23.5 with esbuild 0.25.12, @preact/signals 2.8.2, preact 10.29.0, i18next 25.9.0 and maplibre-gl 5.21.0. No browser or TypeScript build step is needed.

## Coverage

- Real layer and state functions use the full 111-layer Liberty JSON, storage signals, coordinate parsing and query-string codecs. Local doubles supply narrow JSR utility functions, theme, browser storage and unused app services.
- The focused tests exercise direct and state-driven addition in both orders, all six permutations with GPS, exact style and ordering after removal, repeated toggles, opacity restoration, suppressed events, an independent second map, raster switching, and hash serialization.
- The matrix tests all 784 ordered transitions between the 28 combinations of seven base layers with aerial and GPS toggled independently. Every transition starts with a fresh map and restores both states through applyMapState.
- At full opacity, all 58 transportation lines and 25 symbol layers, including four POI layers, must be above the imagery. All 19 background, raster, fill and fill-extrusion layers, including land use and both building layers, must remain underneath. GPS stays on top. These checks measure style order and map calls. Browser rendering, label collisions, zoom-dependent visibility and live providers remain outside this fixture.

| Run | Focused checks | State transitions | Transport lines above imagery | Symbols above imagery | POIs within symbols |
| --- | --- | --- | --- | --- | --- |
| Base | 5/24 | 728/784 | 0/58 | 0/25 | 0/4 |
| Patched | 24/24 | 784/784 | 58/58 | 25/25 | 4/4 |

The baseline’s 56 failed transitions comprise every starting state ending in Liberty with imagery, with or without GPS. Logs contain layer counts and assertion results. They omit tile endpoints and source configuration.
