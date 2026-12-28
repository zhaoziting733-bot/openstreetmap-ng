const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const p = require("node:path");
const assert = require("node:assert/strict");
const root = p.resolve(process.env.MAP_ROOT || process.cwd());
const modules = p.resolve(process.env.MAP_NODE_MODULES || p.join(root, "node_modules"));
const dep = createRequire(p.join(modules, "_test.cjs"));
const { build } = dep("esbuild");
const { LngLat } = dep("maplibre-gl");
const revision = process.env.MAP_REV;
const source = (file) =>
  revision
    ? execFileSync("git", ["show", revision + ":app/views/" + file], {
        cwd: root,
        encoding: "utf8",
      })
    : readFileSync(p.join(root, "app/views", file), "utf8");

// App state, hash parsing, storage and layer configuration are compiled from the checkout.
// Substitute only out-of-scope UI dependencies and small unavailable JSR utilities.
const doubles = {
  "@runtime/theme":
    'import { signal } from "@preact/signals"; export const effectiveTheme = signal("light")',
  "@data/timezone-bbox": "export const timezoneBoundsMap = new Map()",
  "@utils/config": "export const config = {}",
  "@utils/format": 'export const getTimezoneName = () => ""',
  "@utils/shortlink":
    'export const shortLinkEncode = () => { throw Error("short link outside test scope") }',
  "@std/cache/memoize":
    "export const memoize = f => { const m = new Map(); return x => { if (!m.has(x)) m.set(x,f(x)); return m.get(x) } }",
  "@std/collections/filter-keys":
    "export const filterKeys = (o,f) => Object.fromEntries(Object.entries(o).filter(([k])=>f(k)))",
  "@std/math/modulo": "export const modulo = (v,n) => ((v%n)+n)%n",
  "@std/math/clamp": "export const clamp = (v,min,max) => Math.min(max,Math.max(min,v))",
  "@std/math/round-to":
    'export const roundTo = (x,n,o) => Math[o?.strategy || "round"](x*10**n)/10**n',
};

async function load() {
  const entry =
    'export * from "@map/layers/layers"; export * from "@map/state"; export {overlayOpacityStorage} from "@utils/local-storage"';
  const result = await build({
    stdin: { contents: entry, loader: "ts" },
    platform: "node",
    format: "cjs",
    bundle: true,
    write: false,
    logLevel: "silent",
    external: ["@preact/signals", "maplibre-gl", "i18next"],
    plugins: [
      {
        name: "checkout",
        setup(b) {
          b.onResolve({ filter: /^(@|\.)/ }, ({ path, importer }) => {
            if (doubles[path]) return { namespace: "double", path };
            if (path.startsWith("@map/") || path.startsWith("@utils/") || path.startsWith(".")) {
              const file = path.startsWith(".")
                ? p.posix.join(p.posix.dirname(importer), path)
                : path.slice(1);
              return { namespace: "checkout", path: p.extname(file) ? file : file + ".ts" };
            }
          });
          b.onLoad({ filter: /.*/, namespace: "double" }, ({ path }) => ({
            contents: doubles[path],
          }));
          b.onLoad({ filter: /.*/, namespace: "checkout" }, ({ path }) => ({
            contents: source(path),
            loader: path.endsWith(".json") ? "json" : "ts",
          }));
        },
      },
    ],
  });
  const store = new Map();
  const localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  // Never log bundle contents, tile URLs, API credentials or the full map style.
  const module = { exports: {} };
  const quiet = {
    debug() {},
    warn() {
      throw Error("unexpected layer warning");
    },
    error() {
      throw Error("unexpected layer error");
    },
  };
  new Function(
    "require",
    "module",
    "window",
    "localStorage",
    "console",
    result.outputFiles[0].text,
  )(dep, module, { devicePixelRatio: 1, addEventListener() {} }, localStorage, quiet);
  const style = JSON.parse(source("map/vector-styles/liberty.json"));
  return { ...module.exports, style, store };
}

class MapDouble {
  order = [];
  layers = new Map();
  sources = new Map();
  sprites = new Map();
  calls = [];
  center = new LngLat(0, 0);
  zoom = 0;
  getCenter() {
    return this.center;
  }
  getZoom() {
    return this.zoom;
  }
  panTo(pos, { zoom }) {
    this.center = new LngLat(...pos);
    this.zoom = zoom;
    return this;
  }
  getLayersOrder() {
    return [...this.order];
  }
  getLayer(id) {
    return this.layers.get(id);
  }
  getSource(id) {
    return this.sources.get(id);
  }
  addSource(id, spec) {
    assert(!this.sources.has(id), "duplicate source " + id);
    this.sources.set(id, structuredClone(spec));
    return this;
  }
  getStyle() {
    return { layers: this.order.map((id) => structuredClone(this.getLayer(id))) };
  }
  addLayer(spec, before) {
    assert(!this.layers.has(spec.id), "duplicate layer " + spec.id);
    if (spec.source) assert(this.sources.has(spec.source), "missing source for " + spec.id);
    this.layers.set(spec.id, structuredClone(spec));
    this.insert(spec.id, before);
    this.calls.push(["add", spec.id, before]);
    return this;
  }
  insert(id, before) {
    const index = before ? this.order.indexOf(before) : this.order.length;
    assert(index >= 0, "missing insertion anchor " + before);
    this.order.splice(index, 0, id);
  }
  moveLayer(id, before) {
    assert(this.layers.has(id), "unknown layer to move " + id);
    if (id === before) return this;
    this.order.splice(this.order.indexOf(id), 1);
    this.insert(id, before);
    this.calls.push(["move", id, before]);
    return this;
  }
  removeLayer(id) {
    assert(this.layers.delete(id), "unknown layer to remove " + id);
    this.order.splice(this.order.indexOf(id), 1);
    this.calls.push(["remove", id]);
    return this;
  }
  getPaintProperty(id, key) {
    return this.getLayer(id)?.paint?.[key];
  }
  setPaintProperty(id, key, value) {
    const layer = this.getLayer(id);
    assert(layer, "unknown paint target " + id);
    (layer.paint ??= {})[key] = value;
    return this;
  }
  getLayoutProperty(id, key) {
    return this.getLayer(id)?.layout?.[key];
  }
  setLayoutProperty(id, key, value) {
    const layer = this.getLayer(id);
    assert(layer, "unknown layout target " + id);
    (layer.layout ??= {})[key] = value;
    return this;
  }
  setGlyphs(x) {
    this.glyphs = x;
    return this;
  }
  setSprite(x) {
    this.sprite = x;
    return this;
  }
  getSprite() {
    return [...this.sprites].map(([id, url]) => ({ id, url }));
  }
  addSprite(id, url) {
    this.sprites.set(id, url);
    return this;
  }
  removeSprite(id) {
    this.sprites.delete(id);
    return this;
  }
}
module.exports = { load, MapDouble };
