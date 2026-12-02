import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SAT_STREET_LINE_ID,
  applyBasemapInPlace,
  buildBasemapStyle,
  watchNearmapCoverage,
} from "../src/lib/basemap.mjs";
import { DETROIT_AOI_BOUNDS } from "../src/lib/nearmapPolicy.mjs";

const makeFixtureStyle = () => ({
  version: 8,
  sources: {
    satellite: {
      type: "raster",
      tiles: ["https://example.test/nearmap/{z}/{x}/{y}"],
      maxzoom: 20,
      bounds: DETROIT_AOI_BOUNDS,
    },
    "linen-map": { type: "raster", tiles: ["https://example.test/linen/{z}/{x}/{y}"] },
    esri: { type: "vector", tiles: ["https://example.test/esri/{z}/{x}/{y}"] },
    baseunits: { type: "vector", tiles: ["https://example.test/bu/{z}/{x}/{y}"] },
    bu_parcels: { type: "vector", tiles: ["https://example.test/parcels/{z}/{x}/{y}"] },
    bu_features: { type: "vector", tiles: ["https://example.test/feat/{z}/{x}/{y}"] },
  },
  layers: [
    { id: "satellite", type: "raster", source: "satellite", layout: { visibility: "none" }, paint: {} },
    { id: "linen-map", type: "raster", source: "linen-map", layout: { visibility: "none" }, paint: {} },
    { id: "Landfill", type: "fill", source: "esri", layout: {}, paint: { "fill-color": "#eee" } },
    { id: "Road/Major", type: "line", source: "esri", layout: {}, paint: { "line-color": "#999" } },
    { id: "parcel-line", type: "line", source: "bu_parcels", layout: {}, paint: { "line-color": "#333", "line-opacity": 0.4 } },
    { id: "building-fill", type: "fill", source: "bu_features", layout: {}, paint: { "fill-color": "#222", "fill-opacity": 0.4 } },
    { id: "streets-line", type: "line", source: "baseunits", layout: {}, paint: { "line-opacity": 0.5 } },
    { id: "CityLabels", type: "symbol", source: "esri", layout: {}, paint: {} },
  ],
});

// Minimal MapLibre map double capturing in-place style mutations without mutating runtime overlays
const makeFakeMap = (initialStyle) => {
  let style = JSON.parse(JSON.stringify(initialStyle));
  const ops = [];
  const listeners = new Map();

  const findLayerIdx = (id) => style.layers.findIndex((l) => l.id === id);

  return {
    ops,
    getStyle: () => style,
    getLayer: (id) => style.layers.find((l) => l.id === id),
    getSource: (id) => style.sources[id],
    getCenter: () => ({ lng: -83.04581, lat: 42.33142 }),
    setLayoutProperty: (id, prop, val) => {
      ops.push(["layout", id, prop, val]);
      const l = style.layers.find((x) => x.id === id);
      l.layout = { ...l.layout, [prop]: val };
    },
    setPaintProperty: (id, prop, val) => {
      ops.push(["paint", id, prop, val]);
      const l = style.layers.find((x) => x.id === id);
      l.paint = { ...l.paint, [prop]: val };
    },
    addSource: (id, def) => {
      ops.push(["addSource", id, def.maxzoom, def.tiles]);
      style.sources[id] = JSON.parse(JSON.stringify(def));
    },
    removeSource: (id) => {
      ops.push(["removeSource", id]);
      delete style.sources[id];
    },
    addLayer: (def, beforeId) => {
      ops.push(["addLayer", def.id, beforeId]);
      const copy = JSON.parse(JSON.stringify(def));
      const idx = beforeId ? findLayerIdx(beforeId) : -1;
      if (idx === -1) style.layers.push(copy);
      else style.layers.splice(idx, 0, copy);
    },
    removeLayer: (id) => {
      ops.push(["removeLayer", id]);
      const idx = findLayerIdx(id);
      if (idx !== -1) style.layers.splice(idx, 1);
    },
    on: (ev, fn) => {
      const set = listeners.get(ev) || new Set();
      set.add(fn);
      listeners.set(ev, set);
    },
    off: (ev, fn) => {
      listeners.get(ev)?.delete(fn);
    },
    emit: (ev) => {
      for (const fn of listeners.get(ev) || []) fn();
    },
  };
};

describe("buildBasemapStyle", () => {
  it("builds satellite style cleanly in Node with explicit origin, maxzoom, until, and street line", () => {
    const base = makeFixtureStyle();
    const sat = buildBasemapStyle(base, {
      basemap: "satellite",
      maxzoom: 21,
      until: "2025-05-10",
      origin: "https://baseunits.detroitmi.gov",
    });

    assert.equal(sat.sources.satellite.maxzoom, 21);
    assert.deepEqual(sat.sources.satellite.tiles, [
      "https://baseunits.detroitmi.gov/nearmap/{z}/{x}/{y}?until=2025-05-10",
    ]);
    assert.equal(sat.layers.find((l) => l.id === "satellite").layout.visibility, "visible");
    assert.equal(sat.layers.find((l) => l.id === "linen-map").layout.visibility, "none");
    assert.equal(sat.layers.find((l) => l.id === "Landfill").layout.visibility, "none");
    assert.equal(sat.layers.find((l) => l.id === "Road/Major").layout.visibility, "none");
    // Buildings remain visible under satellite
    assert.notEqual(sat.layers.find((l) => l.id === "building-fill").layout.visibility, "none");
    // Thin centerline inserted right after streets-line
    const streetsIdx = sat.layers.findIndex((l) => l.id === "streets-line");
    assert.equal(sat.layers[streetsIdx + 1].id, SAT_STREET_LINE_ID);
    assert.equal(sat.layers[streetsIdx + 1].paint["line-color"], "#e879b9");
    // Original fixture untouched
    assert.equal(base.layers.find((l) => l.id === "satellite").layout.visibility, "none");
  });

  it("hides buildings under linen and hides all base-unit feature layers when showFeatures is false", () => {
    const base = makeFixtureStyle();
    const linen = buildBasemapStyle(base, { basemap: "linen", origin: "" });
    assert.equal(linen.layers.find((l) => l.id === "linen-map").layout.visibility, "visible");
    assert.equal(linen.layers.find((l) => l.id === "building-fill").layout.visibility, "none");

    const noneMode = buildBasemapStyle(base, {
      basemap: "satellite",
      showFeatures: false,
      origin: "",
    });
    assert.equal(noneMode.layers.find((l) => l.id === "parcel-line").layout.visibility, "none");
    assert.equal(noneMode.layers.find((l) => l.id === "building-fill").layout.visibility, "none");
    assert.equal(noneMode.layers.find((l) => l.id === "streets-line").layout.visibility, "none");
    assert.equal(noneMode.layers.find((l) => l.id === SAT_STREET_LINE_ID).layout.visibility, "none");
  });
});

describe("applyBasemapInPlace", () => {
  it("switches streets -> satellite -> streets in place without touching runtime overlays", () => {
    const base = makeFixtureStyle();
    const map = makeFakeMap(
      buildBasemapStyle(base, { basemap: "streets", maxzoom: 21, origin: "https://example.test" })
    );
    // Simulate a runtime overlay layer added by /ownership
    map.addLayer({
      id: "ownership-fill",
      type: "fill",
      source: "ownership",
      layout: { visibility: "visible" },
      paint: { "fill-opacity": 0.35 },
    });
    map.ops.length = 0;

    // Switch to satellite with custom white street line (same maxzoom -> no source rebuild!)
    applyBasemapInPlace(map, base, {
      basemap: "satellite",
      maxzoom: 21,
      origin: "https://example.test",
      satStreetLinePaint: { "line-color": "#ffffff", "line-opacity": 0.5 },
    });

    assert.equal(map.getLayer("satellite").layout.visibility, "visible");
    assert.equal(map.getLayer(SAT_STREET_LINE_ID).paint["line-color"], "#ffffff");
    assert.equal(map.getLayer("ownership-fill").paint["fill-opacity"], 0.35);
    assert.equal(map.ops.some(([op]) => op === "removeSource"), false);

    // Changing until date swaps ONLY the satellite raster source at the bottom of the stack
    map.ops.length = 0;
    applyBasemapInPlace(map, base, {
      basemap: "satellite",
      maxzoom: 21,
      until: "2024-08-01",
      origin: "https://example.test",
    });
    assert.equal(map.ops.some(([op, id]) => op === "addSource" && id === "satellite"), true);
    assert.equal(map.getStyle().layers[0].id, "satellite");
    assert.ok(map.getLayer("ownership-fill"));

    // Switch back to streets removes streets-sat-line and restores parcel-line paint
    applyBasemapInPlace(map, base, {
      basemap: "streets",
      maxzoom: 21,
      until: "2024-08-01",
      origin: "https://example.test",
    });
    assert.equal(map.getLayer("satellite").layout.visibility, "none");
    assert.equal(map.getLayer(SAT_STREET_LINE_ID), undefined);
    assert.equal(map.getLayer("parcel-line").paint["line-color"], "#333");
  });
});

describe("watchNearmapCoverage", () => {
  it("fetches rounded coordinates, aborts stale requests on moveend, and clears when disabled", async () => {
    const map = makeFakeMap(makeFixtureStyle());
    const urls = [];
    const signals = [];
    const results = [];

    const stop = watchNearmapCoverage(map, {
      enabled: true,
      onDates: (d) => results.push(d),
      fetchImpl: (url, { signal }) => {
        urls.push(url);
        signals.push(signal);
        return Promise.resolve(new Response(JSON.stringify(["2026-03-10"]), { status: 200 }));
      },
    });

    assert.equal(urls[0], "/nearmap/coverage?lon=-83.046&lat=42.331");
    assert.equal(signals[0].aborted, false);

    map.emit("moveend");
    assert.equal(signals[0].aborted, true);
    assert.equal(urls.length, 2);

    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(results.at(-1), ["2026-03-10"]);

    stop();
    assert.equal(signals[1].aborted, true);

    const cleared = [];
    watchNearmapCoverage(map, { enabled: false, onDates: (d) => cleared.push(d) });
    assert.deepEqual(cleared, [[]]);
  });
});
