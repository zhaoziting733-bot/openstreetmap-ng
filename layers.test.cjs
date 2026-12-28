const { test } = require("node:test");
const assert = require("node:assert/strict");
const { load, MapDouble } = require("./harness.cjs");

async function main() {
  const api = await load();
  const {
    style,
    store,
    overlayOpacityStorage,
    addMapLayerSources,
    addMapLayer: add,
    removeMapLayer: remove,
    hasMapLayer: has,
    addLayerEventHandler: onChange,
    getMapState,
    applyMapState,
    getMapLayersCode,
    encodeMapState,
    parseMapState,
  } = api;
  const opacity = overlayOpacityStorage("aerial");
  const camera = { lon: 15.25, lat: 52.125, zoom: 16 };
  const lid = (l) => "liberty:" + l.id;
  const all = style.layers.map(lid);
  const roads = style.layers
    .filter((l) => l.type === "line" && l["source-layer"] === "transportation")
    .map(lid);
  const labels = style.layers.filter((l) => l.type === "symbol").map(lid);
  const pois = style.layers
    .filter((l) => l.type === "symbol" && l["source-layer"] === "poi")
    .map(lid);
  const buildings = style.layers
    .filter((l) => l["source-layer"] === "building" && ["fill", "fill-extrusion"].includes(l.type))
    .map(lid);
  const land = style.layers
    .filter((l) => l["source-layer"] === "landuse" && l.type === "fill")
    .map(lid);
  const under = style.layers
    .filter((l) => ["background", "raster", "fill", "fill-extrusion"].includes(l.type))
    .map(lid);
  const overlayOrder = { L: "liberty", A: "aerial", G: "gps" };
  function fresh() {
    const map = new MapDouble();
    addMapLayerSources(map, "all");
    return map;
  }
  function state(map, layersCode) {
    applyMapState(map, { ...camera, layersCode });
    const expected = [...new Set(layersCode)].sort().join("");
    assert.equal(getMapLayersCode(map), expected);
    const snapshot = getMapState(map);
    assert.deepEqual(snapshot, { ...camera, layersCode: expected });
    assert.deepEqual(parseMapState(encodeMapState(snapshot)), snapshot);
    return map;
  }
  function plain(map, gps = false) {
    assert.deepEqual(
      map.getLayersOrder(),
      gps ? [...all, "gps"] : all,
      "Liberty order must match liberty.json exactly",
    );
    assert(!has(map, "aerial"));
    for (const layer of style.layers) {
      const live = map.getLayer(lid(layer));
      assert.deepEqual(live.paint, layer.paint, "restored paint for " + layer.id);
      assert.deepEqual(live.layout, layer.layout, "restored layout for " + layer.id);
    }
  }
  function stack(map, gps = false, alpha = 1) {
    const order = map.getLayersOrder();
    assert.deepEqual(
      order.filter((id) => id.startsWith("liberty:")).sort(),
      [...all].sort(),
      "all base layers exactly once",
    );
    assert.equal(order.length, all.length + 1 + Number(gps));
    const cut = order.indexOf("aerial");
    assert(cut >= 0 && map.getLayer("aerial").type === "raster", "missing imagery");
    assert.equal(map.getPaintProperty("aerial", "raster-opacity"), alpha);
    assert.equal(getMapLayersCode(map), gps ? "AGL" : "AL");
    if (gps) assert.equal(order.at(-1), "gps");
    for (const id of under) assert(order.indexOf(id) < cut, id + " belongs below the imagery");
    for (const group of [roads, labels, pois]) {
      const current = order.filter((id) => group.includes(id));
      assert.deepEqual(current, group, "preserve intra-group drawing order");
    }
    const visible = (group) =>
      group.filter(
        (id) => order.indexOf(id) > cut && map.getLayoutProperty(id, "visibility") !== "none",
      ).length;
    const counts = [roads, labels, pois].map((g) => visible(g) + "/" + g.length).join(", ");
    assert.ok(
      visible(roads) === roads.length && visible(labels) === labels.length,
      "above aerial (transportation lines, symbols, POIs) = " + counts,
    );
  }
  test("fixture uses the bundled Liberty style, including extruded buildings", () => {
    assert.deepEqual(
      [all.length, roads.length, labels.length, pois.length, land.length, buildings.length],
      [111, 58, 25, 4, 6, 2],
    );
    assert.equal(opacity.value, 0.55);
    plain(state(fresh(), "L"));
  });
  const combinations = ["LA", "AL", "LAG", "LGA", "ALG", "AGL", "GAL", "GLA"];
  for (const code of combinations) {
    const gps = code.includes("G");
    test("direct add " + code + " at full opacity and remove", () => {
      opacity.value = 1;
      const map = fresh();
      for (const c of code) add(map, overlayOrder[c]);
      stack(map, gps);
      remove(map, "aerial");
      plain(map, gps);
    });
    test("applyMapState " + code + " and restore in place", () => {
      opacity.value = 1;
      const map = state(fresh(), code);
      stack(map, gps);
      const previous = map.getLayersOrder();
      state(map, getMapLayersCode(map));
      assert.deepEqual(map.getLayersOrder(), previous);
      state(map, gps ? "GL" : "L");
      plain(map, gps);
    });
  }
  test("layer codes and hash round-trip across maps, even when drawing order differs", () => {
    opacity.value = 1;
    const map = state(fresh(), "LGAA");
    assert.equal(getMapLayersCode(map), "AGL");
    const hash = encodeMapState(getMapState(map));
    assert.equal(hash, "#map=16/52.1250/15.2500&layers=AGL");
    const other = fresh();
    applyMapState(other, parseMapState(hash));
    assert.deepEqual(other.getLayersOrder(), map.getLayersOrder());
    assert.equal(getMapLayersCode(other), "AGL");
    state(other, "");
    assert.deepEqual(other.getLayersOrder(), ["standard"]);
    assert(!encodeMapState(getMapState(other)).includes("layers="));
  });
  test("Liberty -> standard -> CyclOSM -> Liberty while aerial and GPS stay enabled", () => {
    opacity.value = 1;
    const map = state(fresh(), "LAG");
    state(map, "GA");
    assert.deepEqual(map.getLayersOrder(), ["standard", "aerial", "gps"]);
    state(map, "YAG");
    assert.deepEqual(map.getLayersOrder(), ["cyclosm", "aerial", "gps"]);
    state(map, "AGL");
    stack(map, true);
    plain(state(map, "L"));
  });
  test("raster-only path retains ordinary priority and the stored partial opacity", () => {
    opacity.value = 0.35;
    const map = state(fresh(), "GA");
    assert.deepEqual(map.getLayersOrder(), ["standard", "aerial", "gps"]);
    assert.equal(map.getPaintProperty("aerial", "raster-opacity"), 0.35);
    state(map, "G");
    state(map, "GA");
    assert.deepEqual(map.getLayersOrder(), ["standard", "aerial", "gps"]);
    assert.equal(map.getPaintProperty("aerial", "raster-opacity"), 0.35);
  });
  test("toggle repeatedly including opacity zero, restore storage and exact style", () => {
    const map = state(fresh(), "GL");
    for (const alpha of [0.55, 1, 0, 0.375, 1]) {
      opacity.value = alpha;
      assert.equal(Number(store.get("overlayOpacity-aerial")), alpha);
      add(map, "aerial");
      assert.equal(map.getPaintProperty("aerial", "raster-opacity"), alpha);
      remove(map, "aerial");
      assert.equal(opacity.value, alpha);
      plain(map, true);
    }
  });
  test("an independent map does not inherit hybrid styling or moves", () => {
    opacity.value = 1;
    const left = state(fresh(), "LAG");
    const right = state(fresh(), "L");
    const firstOrder = left.getLayersOrder();
    plain(right);
    state(right, "AL");
    assert.deepEqual(left.getLayersOrder(), firstOrder);
    state(left, "GL");
    plain(left, true);
    stack(right);
    state(right, "L");
    plain(right);
  });
  test("eventless preview map still draws the right stack", () => {
    opacity.value = 1;
    const map = fresh();
    const events = [];
    const off = onChange((added, id) => events.push([added, id]));
    try {
      add(map, "aerial", false);
      add(map, "liberty", false);
      stack(map);
      remove(map, "aerial", false);
      plain(map);
      assert.deepEqual(events, []);
    } finally {
      off();
    }
  });
  test("toggling imagery emits only its own add and remove events", () => {
    const map = state(fresh(), "GL");
    const events = [];
    const off = onChange((added, id) => events.push([added, id]));
    try {
      for (let i = 0; i < 3; i++) {
        add(map, "aerial");
        remove(map, "aerial");
        plain(map, true);
      }
      assert.deepEqual(
        events,
        Array.from({ length: 3 }, () => [
          [true, "aerial"],
          [false, "aerial"],
        ]).flat(),
      );
    } finally {
      off();
    }
  });
}
main().catch((error) => {
  console.error(
    "Harness initialization failed:",
    error.name,
    error.errors?.map((e) => e.text) || "check checkout and module paths",
  );
  process.exitCode = 1;
});
