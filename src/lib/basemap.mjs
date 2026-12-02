// Pure basemap style builders, in-place MapLibre basemap switching, and Nearmap coverage watcher.
// Kept browser-free at module load time so style transforms and diffs run directly under node --test.

import {
  PUBLIC_MAX_ZOOM,
  nearmapCoveragePath,
  nearmapTileTemplate,
} from "./nearmapPolicy.mjs";

export const FEATURE_SOURCES = [
  "baseunits",
  "bu_parcels",
  "bu_features",
  "address-clusters",
];

export const SAT_STREET_LINE_ID = "streets-sat-line";

const SAT_PAINT_OVERRIDES = {
  // keeps its full width as an invisible click target; streets-sat-line below draws it
  "streets-line": { "line-opacity": 0 },
  "streets-highlight": {
    "line-color": "#e879b9",
    "line-opacity": 0.9,
    "line-width": { stops: [[11, 2], [15, 4], [20, 20]] },
  },
  "streets-linked": {
    "line-color": "#e879b9",
    "line-opacity": 0.7,
    "line-width": { stops: [[11, 2], [15, 4], [20, 20]] },
  },
  "parcel-line": {
    "line-color": "#ffffff",
    "line-opacity": { stops: [[14, 0], [14.1, 0.35], [18, 0.5]] },
  },
  "parcel-highlight": { "line-color": "#b8f04a", "line-opacity": 1 },
  "building-fill": {
    "fill-color": "#ff6b6b",
    "fill-outline-color": "#ff6b6b",
    "fill-opacity": 0.15,
  },
  "building-highlight": { "line-color": "#ff5a5f", "line-opacity": 1 },
  "address-single": {
    "circle-color": "#5ab4ff",
    "circle-opacity": 0.95,
    "circle-stroke-color": "#ffffff",
    "circle-stroke-width": 1.5,
    "circle-stroke-opacity": 0.9,
  },
};

const DEFAULT_SAT_STREET_LINE_PAINT = {
  "line-color": "#e879b9",
  "line-opacity": 0.6,
  "line-width": { stops: [[11, 0.5], [15, 1], [20, 5]] },
};

export const getDefaultOrigin = () =>
  typeof window !== "undefined" && window.location?.origin
    ? window.location.origin
    : "";

const clone = (v) => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const makeSatStreetLineLayer = (paintOverride = null) => ({
  id: SAT_STREET_LINE_ID,
  type: "line",
  source: "baseunits",
  "source-layer": "streets",
  minzoom: 11,
  layout: { visibility: "visible" },
  paint: paintOverride
    ? { ...DEFAULT_SAT_STREET_LINE_PAINT, ...paintOverride }
    : { ...DEFAULT_SAT_STREET_LINE_PAINT },
});

const hideVectorBasemapUnderRaster = (layers, { keepBuildings }) => {
  layers.slice(0, 200).forEach((l) => {
    const isParcel = l.id.indexOf("parcel") !== -1;
    const isBuilding = l.id.indexOf("building") !== -1;
    if (l.type === "fill" && !isParcel && !(keepBuildings && isBuilding)) {
      l.layout = { ...l.layout, visibility: "none" };
    }
    if (l.type === "line" && l.id.indexOf("Road") === 0) {
      l.layout = { ...l.layout, visibility: "none" };
    }
  });
};

/**
 * Pure builder producing a complete MapLibre style object for streets, satellite, or linen.
 */
export const buildBasemapStyle = (
  sourceStyle,
  {
    basemap = "streets",
    maxzoom = PUBLIC_MAX_ZOOM,
    until = null,
    origin = getDefaultOrigin(),
    showFeatures = true,
    satStreetLinePaint = null,
  } = {}
) => {
  const next = clone(sourceStyle);

  if (next.sources?.satellite) {
    next.sources.satellite.maxzoom = maxzoom;
    next.sources.satellite.tiles = [nearmapTileTemplate(origin, until)];
  }

  const satLayer = next.layers.find((l) => l.id === "satellite");
  const linenLayer = next.layers.find((l) => l.id === "linen-map");

  if (basemap === "satellite") {
    if (satLayer) satLayer.layout = { ...satLayer.layout, visibility: "visible" };
    if (linenLayer) linenLayer.layout = { ...linenLayer.layout, visibility: "none" };
    hideVectorBasemapUnderRaster(next.layers, { keepBuildings: true });

    next.layers.forEach((l) => {
      if (SAT_PAINT_OVERRIDES[l.id]) {
        l.paint = { ...l.paint, ...SAT_PAINT_OVERRIDES[l.id] };
      }
    });

    const streetsIdx = next.layers.findIndex((l) => l.id === "streets-line");
    if (streetsIdx !== -1) {
      next.layers.splice(streetsIdx + 1, 0, makeSatStreetLineLayer(satStreetLinePaint));
    }
  } else if (basemap === "linen") {
    if (satLayer) satLayer.layout = { ...satLayer.layout, visibility: "none" };
    if (linenLayer) linenLayer.layout = { ...linenLayer.layout, visibility: "visible" };
    hideVectorBasemapUnderRaster(next.layers, { keepBuildings: false });
  } else {
    if (satLayer) satLayer.layout = { ...satLayer.layout, visibility: "none" };
    if (linenLayer) linenLayer.layout = { ...linenLayer.layout, visibility: "none" };
  }

  if (!showFeatures) {
    next.layers.forEach((l) => {
      if (FEATURE_SOURCES.includes(l.source)) {
        l.layout = { ...l.layout, visibility: "none" };
      }
    });
  }

  return next;
};

/**
 * Switch basemap, satellite capture date/maxzoom, and feature visibility in place on a live
 * MapLibre instance without calling map.setStyle() — preserving runtime overlays, filters,
 * GeoJSON sources, and Mapillary overlay styling.
 */
export const applyBasemapInPlace = (
  map,
  sourceStyle,
  {
    basemap = "streets",
    maxzoom = PUBLIC_MAX_ZOOM,
    until = null,
    origin = getDefaultOrigin(),
    showFeatures = true,
    satStreetLinePaint = null,
  } = {}
) => {
  if (!map || !map.getStyle()) return;

  const target = buildBasemapStyle(sourceStyle, {
    basemap,
    maxzoom,
    until,
    origin,
    showFeatures,
    satStreetLinePaint,
  });

  // 1. Update satellite raster source only if its tile template or maxzoom changed
  const currentStyle = map.getStyle();
  const curSatSrc = currentStyle?.sources?.satellite;
  const targetSatSrc = target.sources?.satellite;
  if (
    targetSatSrc &&
    curSatSrc &&
    (!same(curSatSrc.tiles, targetSatSrc.tiles) || curSatSrc.maxzoom !== targetSatSrc.maxzoom)
  ) {
    const targetSatLayer = target.layers.find((l) => l.id === "satellite");
    const firstNonSatId = currentStyle.layers.find((l) => l.id !== "satellite")?.id;
    if (map.getLayer("satellite")) {
      map.removeLayer("satellite");
    }
    if (map.getSource("satellite")) {
      map.removeSource("satellite");
    }
    map.addSource("satellite", targetSatSrc);
    if (targetSatLayer) {
      map.addLayer(targetSatLayer, firstNonSatId);
    }
  }

  // 2. Sync visibility and paint for every layer from sourceStyle that exists on the map
  const targetById = new Map(target.layers.map((l) => [l.id, l]));
  const currentById = new Map((map.getStyle()?.layers ?? []).map((l) => [l.id, l]));

  for (const baseLayer of sourceStyle.layers) {
    const id = baseLayer.id;
    const to = targetById.get(id);
    const cur = currentById.get(id);
    if (!to || !cur || !map.getLayer(id)) continue;

    const curVis = cur.layout?.visibility ?? "visible";
    const toVis = to.layout?.visibility ?? "visible";
    if (curVis !== toVis) {
      map.setLayoutProperty(id, "visibility", toVis);
    }

    const paintKeys = new Set([
      ...Object.keys(baseLayer.paint ?? {}),
      ...Object.keys(to.paint ?? {}),
      ...Object.keys(cur.paint ?? {}),
    ]);
    for (const k of paintKeys) {
      if (!same(cur.paint?.[k], to.paint?.[k])) {
        map.setPaintProperty(id, k, to.paint?.[k]);
      }
    }
  }

  // 3. Manage the satellite thin street centerline layer in place
  const wantSatStreetLine = basemap === "satellite" && showFeatures;
  const satStreetLayer = targetById.get(SAT_STREET_LINE_ID);
  if (wantSatStreetLine && satStreetLayer) {
    if (!map.getLayer(SAT_STREET_LINE_ID)) {
      const satIdx = target.layers.findIndex((l) => l.id === SAT_STREET_LINE_ID);
      const beforeId = target.layers[satIdx + 1]?.id;
      map.addLayer(satStreetLayer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
    } else {
      for (const [k, v] of Object.entries(satStreetLayer.paint ?? {})) {
        map.setPaintProperty(SAT_STREET_LINE_ID, k, v);
      }
      map.setLayoutProperty(SAT_STREET_LINE_ID, "visibility", "visible");
    }
  } else if (map.getLayer(SAT_STREET_LINE_ID)) {
    map.removeLayer(SAT_STREET_LINE_ID);
  }
};

/**
 * Watches map movement while satellite is active and fetches Nearmap capture dates
 * for the map center with automatic cancellation of stale requests.
 */
export const watchNearmapCoverage = (
  map,
  { enabled, onDates, fetchImpl = (...args) => fetch(...args) }
) => {
  if (!map || !enabled) {
    onDates([]);
    return () => {};
  }

  let controller;
  const update = () => {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    const { lng, lat } = map.getCenter();
    fetchImpl(nearmapCoveragePath(lng, lat), { signal })
      .then((r) => (r.ok ? r.json() : []))
      .then(onDates)
      .catch(() => !signal.aborted && onDates([]));
  };

  update();
  map.on("moveend", update);
  return () => {
    controller?.abort();
    map.off("moveend", update);
  };
};
