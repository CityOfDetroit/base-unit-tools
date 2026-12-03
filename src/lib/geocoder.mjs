// Pure map-geocode result classification and approximate-area camera target helpers.
// Browser-free so all exact vs. street-centerline fallback rules run directly under node --test.

export const APPROXIMATE_AREA_ZOOM = 16;

// ArcGIS locator Addr_type values that represent interpolated street-centerline,
// intersection, or broad area matches rather than an exact base-unit address match.
export const APPROXIMATE_ADDR_TYPES = new Set([
  "StreetAddress",
  "StreetAddressExt",
  "StreetInt",
  "StreetName",
  "StreetMidBlock",
  "DistanceMarker",
  "Locality",
  "Postal",
  "PostalExt",
  "PostalLoc",
]);

export const hasValidBaseUnitId = (value) => {
  if (value === null || value === undefined) return false;
  const trimmed = String(value).trim();
  if (trimmed === "" || trimmed === "0") return false;
  return true;
};

const isValidCoordinatePair = (x, y) =>
  Number.isFinite(x) &&
  Number.isFinite(y) &&
  !(x === 0 && y === 0) &&
  x >= -180 &&
  x <= 180 &&
  y >= -90 &&
  y <= 90;

export const extractValidExtentBounds = (extent) => {
  if (!extent) return null;
  const { xmin, ymin, xmax, ymax } = extent;
  if (
    !Number.isFinite(xmin) ||
    !Number.isFinite(ymin) ||
    !Number.isFinite(xmax) ||
    !Number.isFinite(ymax)
  ) {
    return null;
  }
  if (xmax <= xmin || ymax <= ymin) return null;
  if (
    !isValidCoordinatePair(xmin, ymin) ||
    !isValidCoordinatePair(xmax, ymax)
  ) {
    return null;
  }
  return [
    [xmin, ymin],
    [xmax, ymax],
  ];
};

/**
 * Classifies an ArcGIS findAddressCandidates result for the Base Units Map:
 * - "exact": matched a specific base unit (parcel, address point, or building)
 * - "approximate": street centerline / intersection / street name fallback (zoom to area, no pin)
 * - "none": unusable candidate with neither base-unit IDs nor valid coordinates
 */
export const resolveMapGeocodeResult = (
  candidate,
  currentLayer = "parcel",
  layerConfig = {}
) => {
  if (!candidate) return { kind: "none" };

  const attrs = candidate.attributes || {};
  const addrType = typeof attrs.Addr_type === "string" ? attrs.Addr_type.trim() : "";

  const hasParcel = hasValidBaseUnitId(attrs.parcel_id);
  const hasAddress = hasValidBaseUnitId(attrs.address_id);
  const hasBuilding = hasValidBaseUnitId(attrs.building_id);
  const isApproximateType = APPROXIMATE_ADDR_TYPES.has(addrType);

  if (!isApproximateType && (hasParcel || hasAddress || hasBuilding)) {
    if (currentLayer === "parcel" && hasParcel) {
      return {
        kind: "exact",
        layer: "parcel",
        id: String(attrs.parcel_id).trim(),
      };
    }

    const activeLayerMeta = layerConfig?.[currentLayer];
    const activeLayerId = activeLayerMeta
      ? attrs[activeLayerMeta.id_column]
      : null;
    if (activeLayerMeta && hasValidBaseUnitId(activeLayerId)) {
      return {
        kind: "exact",
        layer: currentLayer,
        id:
          currentLayer === "parcel"
            ? String(activeLayerId).trim()
            : activeLayerId,
      };
    }

    if (hasParcel) {
      return {
        kind: "exact",
        layer: "parcel",
        id: String(attrs.parcel_id).trim(),
      };
    }
    if (hasAddress) {
      return {
        kind: "exact",
        layer: "address",
        id: attrs.address_id,
      };
    }
    return {
      kind: "exact",
      layer: "building",
      id: attrs.building_id,
    };
  }

  const x = Number(candidate.location?.x);
  const y = Number(candidate.location?.y);
  if (!isValidCoordinatePair(x, y)) {
    return { kind: "none" };
  }

  const bounds = extractValidExtentBounds(candidate.extent);
  const matchedAddress = (attrs.Match_addr || candidate.address || "").trim();

  return {
    kind: "approximate",
    location: [x, y],
    bounds,
    zoom: APPROXIMATE_AREA_ZOOM,
    matchedAddress,
    addrType,
  };
};
