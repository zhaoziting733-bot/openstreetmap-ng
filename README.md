# Map download regression fixture

For [OpenStreetMap-NG #36](https://github.com/openstreetmap-ng/openstreetmap-ng/issues/36). Runs the actual Share sidebar and map export pipeline against a synthetic canvas. This separate test branch keeps test-only dependencies out of the app.

## Reproduce

Use Node 22.23.5 and npm. In this directory, set CHECKOUT to the path of an OpenStreetMap-NG checkout. The application does not need a running backend or its own node_modules.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node build.mjs "$CHECKOUT"
node files.mjs
```

For a browser run, serve the generated folder with `python3 -m http.server 8774 --bind 127.0.0.1 --directory out` and open http://127.0.0.1:8774/. The page runs automatically. It intercepts the download link to inspect each Blob and its filename before discarding it.

On base 918b3ccff8a20cba4bf68d96e00d1ffe0710dd93 the test first fails on a JPEG named .png when the user switches formats during export. That revision also lacks PDF and SVG options. On e42163d83fbbe5700431bc1fad3a8df89011888f all checks passed. See [files.log](files.log) and [browser.log](browser.log).

## Coverage and limits

- The test mounts the Preact sidebar, submits five formats and changes the selector before each encode completes. It checks Blob types, suffixes and URL revocation.
- PDF.js reopens and renders each PDF at pixel ratios 1 and 2. Checks cover page dimensions, marker and crop pixels, selectable English credits, a non-Latin canvas fallback, and disabled credits. The Unicode test checks for drawn ink, not glyph shapes.
- SVG is parsed as XML and the embedded PNG is decoded and sampled. The browser test also reloads the entire SVG as an image and checks crop and marker pixels.
- The fixture supplies the canvas, a synthetic marker, bounds, projection and translation strings. It stubs unrelated services and sidebar controls. No map tiles, real WebGL context, external render service or filesystem downloads are needed for the browser run. Street labels remain pixels in both documents.

Additional [WebGL checks](webgl/README.md) cover actual MapLibre rendering with local GeoJSON.
