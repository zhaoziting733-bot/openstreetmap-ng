// Exercise every pair of base maps with both independent overlays.
// Each destination is evaluated after a transition from every source.
const assert = require("node:assert/strict");
const { load, MapDouble } = require("./harness.cjs");
async function run() {
  const api = await load();
  const bases = [...api.layersConfig].filter(([, c]) => c.isBaseLayer);
  const modes = bases.flatMap(([id, c]) =>
    ["", "A", "G", "AG"].map((overlays) => ({
      base: id,
      code: [...(c.layerCode + overlays)].sort().join(""),
      gps: overlays.includes("G"),
      aerial: overlays.includes("A"),
    })),
  );
  const style = api.style.layers;
  const names = style.map((l) => "liberty:" + l.id);
  const roads = style.filter((l) => l.type === "line" && l["source-layer"] === "transportation");
  const symbols = style.filter((l) => l.type === "symbol");
  const pois = symbols.filter((l) => l["source-layer"] === "poi");
  const under = style.filter((l) =>
    ["fill", "fill-extrusion", "background", "raster"].includes(l.type),
  );
  const camera = { lon: -73.75, lat: 42.5, zoom: 15 };
  api.overlayOpacityStorage("aerial").value = 1;
  function restore(m, code) {
    api.applyMapState(m, { ...camera, layersCode: code });
    const current = api.getMapState(m);
    assert.deepEqual(current, { ...camera, layersCode: code });
    assert.deepEqual(api.parseMapState(api.encodeMapState(current)), current);
  }
  const errors = new Map();
  let passed = 0;
  let profile;
  for (const start of modes)
    for (const end of modes) {
      try {
        const map = new MapDouble();
        api.addMapLayerSources(map, "all");
        restore(map, start.code);
        restore(map, end.code);
        const order = map.getLayersOrder();
        if (end.gps) assert.equal(order.at(-1), "gps");
        if (end.aerial) assert.equal(map.getPaintProperty("aerial", "raster-opacity"), 1);
        if (end.base !== "liberty") {
          assert.deepEqual(order, [
            end.base,
            ...(end.aerial ? ["aerial"] : []),
            ...(end.gps ? ["gps"] : []),
          ]);
        } else if (!end.aerial) {
          assert.deepEqual(order, [...names, ...(end.gps ? ["gps"] : [])]);
        } else {
          const idx = order.indexOf("aerial");
          const count = (layers, above) =>
            layers.filter((l) => {
              const i = order.indexOf("liberty:" + l.id);
              return i >= 0 && (above ? i > idx : i < idx);
            }).length;
          const counts = [
            count(under, false),
            count(roads, true),
            count(symbols, true),
            count(pois, true),
          ];
          profile = counts
            .map((n, i) => n + "/" + [under, roads, symbols, pois][i].length)
            .join(", ");
          assert.deepEqual(
            counts,
            [under.length, roads.length, symbols.length, pois.length],
            "imagery placement",
          );
        }
        passed++;
      } catch (e) {
        const msg =
          e.code === "ERR_ASSERTION"
            ? "assertion " +
              (e.message.startsWith("imagery placement") ? "imagery placement" : "state or order")
            : e.name;
        errors.set(msg, (errors.get(msg) || 0) + 1);
      }
    }
  console.log(
    bases.length + " base layers × 4 overlay configurations = " + modes.length + " states",
  );
  console.log(
    "Below imagery (background, raster and fills), above imagery (transportation lines, symbols, POIs): " +
      profile,
  );
  console.log("Transitions passed: " + passed + "/" + modes.length ** 2);
  for (const [reason, n] of errors) console.log(reason + ": " + n);
  if (errors.size || modes.length !== 28) process.exitCode = 1;
}
run().catch((e) => {
  console.error("Harness failure", e.name);
  process.exitCode = 1;
});
