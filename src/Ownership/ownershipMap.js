// MapLibre adapter for the Ownership explorer: mounts the org-only ownership vector tiles,
// manages hover cards & owner shading, reads Land Bank parcels from loaded tiles, and applies
// declarative selection/hover states computed by src/lib/ownership.mjs.

import maplibregl from "maplibre-gl";
import { applyBasemap, createBasemapStyle } from "../styles/mapstyle.js";
import {
  DETROIT_CENTER,
  DETROIT_DEFAULT_ZOOM,
  DETROIT_LNG_LAT_BOUNDS,
  DETROIT_MIN_ZOOM,
  STAFF_MAX_ZOOM,
  signNearmapRequest,
} from "../lib/nearmapPolicy.mjs";
import {
  FILL_OPACITY,
  HOVER_COLOR,
  IS_IDENTIFIED_EXPR,
  LAND_BANK,
  OWNER_COLOR,
  OWNERSHIP_CLASS_COLORS,
  OWNERSHIP_SOURCE_LAYER,
  OWNERSHIP_TILES_MAXZOOM,
  OWNERSHIP_TILES_MINZOOM,
  OWNERSHIP_TILES_URL,
  POSSIBLE_COLOR,
  SELECTED_COLOR,
  buildFilteredDotsGeoJSON,
  buildOwnershipClassColorExpression,
  classifyOwnership,
  computeMapSelectionState,
  isIdentifiedParcel,
  sortByAddress,
} from "../lib/ownership.mjs";

const NONE_FILTER = ["==", ["get", "parcel_id"], ""];
const CLASS_COLOR_EXPR = buildOwnershipClassColorExpression();
// White thin centerline on satellite so /map's default pink doesn't read as OWNER_COLOR
const OWNERSHIP_SAT_STREET_PAINT = { "line-color": "#ffffff", "line-opacity": 0.5 };
const HOVER_DELAY_MS = 120;

export const boundsOf = (geom) =>
  (geom.type === "Polygon" ? geom.coordinates.flat() : geom.coordinates.flat(2)).reduce(
    (b, c) => b.extend(c),
    new maplibregl.LngLatBounds()
  );

// The map hover card: address, owner, legend class. Built with textContent (owner names are data).
export const buildHoverCard = (address, p) => {
  const el = document.createElement("div");
  const line = (cls, text) => {
    const d = document.createElement("div");
    d.className = cls;
    d.textContent = text;
    return el.appendChild(d);
  };
  line("ot-address", address || p.parcel_id);
  line(
    isIdentifiedParcel(p) ? "ot-owner" : "ot-owner ot-muted",
    isIdentifiedParcel(p) ? p.entity_owner : "Owner not identified"
  );
  const cls = classifyOwnership(p);
  const swatch = document.createElement("span");
  swatch.className = "ot-swatch";
  swatch.style.background = OWNERSHIP_CLASS_COLORS[cls];
  line("ot-class", cls).prepend(swatch);
  return el;
};

// The Land Bank's parcels in view, read from the ownership tiles the map already has (no query).
// Addresses come from the base map's parcel tiles. Returns null below OWNERSHIP_TILES_MINZOOM.
export const readLandBankInView = (map) => {
  if (map.getZoom() < OWNERSHIP_TILES_MINZOOM) return null;
  const view = map.getBounds();
  const found = new Map();
  const isLandBank = ["==", ["get", "entity_owner"], LAND_BANK];
  for (const f of map.querySourceFeatures("ownership", {
    sourceLayer: OWNERSHIP_SOURCE_LAYER,
    filter: isLandBank,
  })) {
    const id = f.properties.parcel_id;
    if (found.has(id)) continue; // a parcel crossing tile edges comes back once per tile
    const c = boundsOf(f.geometry).getCenter();
    if (view.contains(c)) found.set(id, { ...f.properties, lng: c.lng, lat: c.lat });
  }
  if (found.size) {
    const byId = ["in", ["get", "parcel_id"], ["literal", [...found.keys()]]];
    for (const f of map.querySourceFeatures("bu_parcels", {
      sourceLayer: "parcels_(current)",
      filter: byId,
    })) {
      found.get(f.properties.parcel_id).address ??= f.properties.address;
    }
  }
  return sortByAddress([...found.values()]);
};

export const mountOwnershipMap = ({
  container,
  tokenRef,
  onLoad,
  onZoomedOutChange,
  onPickFeature,
}) => {
  const m = new maplibregl.Map({
    container,
    style: createBasemapStyle("streets", { maxzoom: STAFF_MAX_ZOOM }),
    center: DETROIT_CENTER,
    zoom: DETROIT_DEFAULT_ZOOM,
    minZoom: DETROIT_MIN_ZOOM,
    transformRequest: (url) =>
      url.startsWith(OWNERSHIP_TILES_URL)
        ? { url: `${url}?token=${tokenRef.current}` }
        : signNearmapRequest(url, tokenRef.current),
  });

  m.addControl(new maplibregl.NavigationControl(), "top-left");
  m.on("zoomend", () => onZoomedOutChange(m.getZoom() < OWNERSHIP_TILES_MINZOOM));

  m.on("load", () => {
    m.addSource("ownership", {
      type: "vector",
      tiles: [`${OWNERSHIP_TILES_URL}/tile/{z}/{y}/{x}.pbf`],
      minzoom: OWNERSHIP_TILES_MINZOOM,
      maxzoom: OWNERSHIP_TILES_MAXZOOM,
    });
    m.addLayer({
      id: "ownership-fill",
      type: "fill",
      source: "ownership",
      "source-layer": OWNERSHIP_SOURCE_LAYER,
      paint: {
        "fill-color": CLASS_COLOR_EXPR,
        "fill-opacity": FILL_OPACITY,
        "fill-outline-color": "rgba(153,153,153,0.25)",
      },
    });
    m.addLayer({
      id: "possible-fill",
      type: "fill",
      source: "ownership",
      "source-layer": OWNERSHIP_SOURCE_LAYER,
      filter: NONE_FILTER,
      paint: { "fill-color": POSSIBLE_COLOR, "fill-opacity": 0.25 },
    });
    m.addLayer({
      id: "possible-line",
      type: "line",
      source: "ownership",
      "source-layer": OWNERSHIP_SOURCE_LAYER,
      filter: NONE_FILTER,
      paint: { "line-color": POSSIBLE_COLOR, "line-width": 2, "line-dasharray": [2, 1] },
    });
    for (const [id, type, paint] of [
      ["ownership-selected-fill", "fill", { "fill-color": SELECTED_COLOR, "fill-opacity": 0.2 }],
      ["ownership-selected-casing", "line", { "line-color": "#fff", "line-width": 8 }],
      ["ownership-selected", "line", { "line-color": SELECTED_COLOR, "line-width": 4 }],
    ]) {
      m.addLayer({
        id,
        type,
        source: "ownership",
        "source-layer": OWNERSHIP_SOURCE_LAYER,
        filter: NONE_FILTER,
        paint,
      });
    }

    m.addSource("filtered-dots", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    m.addLayer({
      id: "filtered-dots",
      type: "circle",
      source: "filtered-dots",
      maxzoom: OWNERSHIP_TILES_MINZOOM,
      paint: {
        "circle-color": CLASS_COLOR_EXPR,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 1.5, 13, 3.5],
        "circle-stroke-color": ["case", IS_IDENTIFIED_EXPR, "#5c5c5c", POSSIBLE_COLOR],
        "circle-stroke-width": ["case", IS_IDENTIFIED_EXPR, 0.5, 1.5],
      },
    });

    m.addLayer(
      {
        id: "owner-hover",
        type: "fill",
        source: "ownership",
        "source-layer": OWNERSHIP_SOURCE_LAYER,
        filter: ["==", ["get", "entity_owner"], ""],
        paint: { "fill-color": "#000", "fill-opacity": 0.2 },
      },
      "possible-fill"
    );

    for (const [id, paint] of [
      ["list-hover-casing", { "line-color": "#fff", "line-width": 7 }],
      ["list-hover", { "line-color": HOVER_COLOR, "line-width": 3 }],
    ]) {
      m.addLayer({
        id,
        type: "line",
        source: "ownership",
        "source-layer": OWNERSHIP_SOURCE_LAYER,
        filter: NONE_FILTER,
        paint,
      });
    }
    m.addLayer({
      id: "list-hover-dot",
      type: "circle",
      source: "filtered-dots",
      maxzoom: OWNERSHIP_TILES_MINZOOM,
      filter: NONE_FILTER,
      paint: {
        "circle-color": "rgba(0,0,0,0)",
        "circle-radius": 9,
        "circle-stroke-color": HOVER_COLOR,
        "circle-stroke-width": 3,
      },
    });

    onLoad(m);
  });

  // Hover card + debounced owner shading (skips Land Bank so hovering it doesn't darken half the city)
  const tip = new maplibregl.Popup({
    closeButton: false,
    closeOnClick: false,
    anchor: "top-left",
    offset: [14, 14],
    maxWidth: "260px",
    className: "ownership-tip",
  });
  let hoveredOwner = null;
  let hoveredParcel = null;
  let showTimer = null;
  let clearTimer = null;

  const setHoveredOwner = (owner) => {
    if (owner === LAND_BANK) owner = null;
    if (owner === hoveredOwner) return;
    hoveredOwner = owner;
    if (m.getLayer("owner-hover")) {
      m.setFilter("owner-hover", ["==", ["get", "entity_owner"], owner ?? ""]);
    }
  };

  const hover = (e) => {
    const p = e.features?.[0]?.properties;
    if (!p) return;
    clearTimeout(clearTimer);
    m.getCanvas().style.cursor = "pointer";
    tip.setLngLat(e.lngLat);
    if (p.parcel_id === hoveredParcel) return;
    hoveredParcel = p.parcel_id;
    const address =
      p.address ??
      m.queryRenderedFeatures(e.point, { layers: ["parcel-fill"] })[0]?.properties?.address;
    clearTimeout(showTimer);
    showTimer = setTimeout(() => {
      tip.setDOMContent(buildHoverCard(address, p));
      setHoveredOwner(isIdentifiedParcel(p) ? p.entity_owner : null);
      if (!tip.isOpen()) tip.addTo(m);
    }, HOVER_DELAY_MS);
  };

  const leave = () => {
    m.getCanvas().style.cursor = "";
    clearTimeout(showTimer);
    if (!tip.isOpen()) hoveredParcel = null;
    clearTimeout(clearTimer);
    clearTimer = setTimeout(() => {
      hoveredParcel = null;
      tip.remove();
      setHoveredOwner(null);
    }, 150);
  };

  const pick = (e) => {
    const f = e.features?.[0];
    if (!f?.properties?.parcel_id) return;
    onPickFeature(f);
  };

  for (const layer of ["ownership-fill", "filtered-dots"]) {
    m.on("mousemove", layer, hover);
    m.on("mouseleave", layer, leave);
    m.on("click", layer, pick);
  }

  return {
    map: m,
    destroy: () => {
      clearTimeout(showTimer);
      clearTimeout(clearTimer);
      tip.remove();
      m.remove();
    },
  };
};

export const syncOwnershipBasemap = (map, satellite) => {
  applyBasemap(map, {
    basemap: satellite ? "satellite" : "streets",
    maxzoom: STAFF_MAX_ZOOM,
    satStreetLinePaint: OWNERSHIP_SAT_STREET_PAINT,
  });
};

export const syncOwnershipMapSelection = (map, state) => {
  const { match, shownOwner, selectedId, possibleIds } = computeMapSelectionState(state);

  map.setPaintProperty("ownership-fill", "fill-opacity", match ? ["case", match, 0.7, 0.1] : FILL_OPACITY);
  map.setPaintProperty(
    "ownership-fill",
    "fill-color",
    shownOwner ? ["case", ["==", ["get", "entity_owner"], shownOwner], OWNER_COLOR, CLASS_COLOR_EXPR] : CLASS_COLOR_EXPR
  );
  map.setPaintProperty(
    "filtered-dots",
    "circle-color",
    shownOwner ? ["case", IS_IDENTIFIED_EXPR, OWNER_COLOR, CLASS_COLOR_EXPR] : CLASS_COLOR_EXPR
  );

  const selFilter = ["==", ["get", "parcel_id"], selectedId];
  for (const id of ["ownership-selected-fill", "ownership-selected-casing", "ownership-selected"]) {
    map.setFilter(id, selFilter);
  }

  const possibleFilter = ["match", ["get", "parcel_id"], possibleIds.length ? possibleIds : [""], true, false];
  map.setFilter("possible-fill", possibleFilter);
  map.setFilter("possible-line", possibleFilter);
};

export const syncOwnershipMapHover = (map, hoverId) => {
  const f = ["==", ["get", "parcel_id"], hoverId ?? ""];
  for (const id of ["list-hover-casing", "list-hover", "list-hover-dot"]) {
    map.setFilter(id, f);
  }
};

export const setOwnershipDots = (map, parcels) => {
  map.getSource("filtered-dots")?.setData(buildFilteredDotsGeoJSON(parcels));
};

export const fitOwnershipParcels = (map, list, withLandBank) => {
  const b = list.reduce((acc, p) => acc.extend([p.lng, p.lat]), new maplibregl.LngLatBounds());
  if (withLandBank) b.extend(DETROIT_LNG_LAT_BOUNDS);
  if (b.isEmpty()) return;
  map.fitBounds(b, { padding: 60, maxZoom: 17 });
};
