// Deep Base-Unit domain, formatting, sorting, direct-link extraction, and injectable ArcGIS client.
// Browser-free so every formatting, sorting, link, and query rule runs directly under node --test.

export const escapeSql = (value) => String(value).replace(/'/g, "''");

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

const joinParts = (parts) =>
  parts
    .filter((v) => v !== null && v !== undefined && String(v).trim() !== "")
    .map((v) => String(v).trim())
    .join(" ");

export const formatAddressLine = (props) =>
  joinParts([
    props?.street_number,
    props?.street_prefix,
    props?.street_name,
    props?.street_type,
    props?.unit_type,
    props?.unit_number,
  ]);

export const formatStreetName = (props) =>
  joinParts([props?.street_prefix, props?.street_name, props?.street_type]);

export const formatBaseUnitId = (layerKey, rawId) => {
  if (rawId === null || rawId === undefined || rawId === "") return "";
  return layerKey === "parcel" ? String(rawId) : `#${rawId}`;
};

export const formatBaseUnitTitle = (featureOrProps, layerKey) => {
  const props = featureOrProps?.properties ?? featureOrProps;
  if (!props) return null;

  if (layerKey === "parcel") {
    const addr = props.address?.trim();
    return addr || null;
  }
  if (layerKey === "address") {
    return formatAddressLine(props) || null;
  }
  if (layerKey === "street") {
    return formatStreetName(props) || null;
  }
  return null;
};

export const formatHoverSummary = (tileFeature, layerKey, layerMeta) => {
  const props = tileFeature?.properties || {};
  if (!layerMeta) return null;

  if (layerKey === "parcel") {
    const addr = props.address?.trim();
    const pid = props.parcel_id;
    return {
      layerLabel: layerMeta.label,
      color: layerMeta.color,
      primary: addr || pid || "",
      secondary: addr && pid ? String(pid) : "",
    };
  }
  if (layerKey === "building") {
    const bid = props.building_id ?? tileFeature?.id;
    return {
      layerLabel: layerMeta.label,
      color: layerMeta.color,
      primary: bid != null ? `#${bid}` : "Building",
      secondary: props.status || "",
    };
  }
  if (layerKey === "street") {
    const name = formatStreetName(props);
    const sid = props.street_id ?? tileFeature?.id;
    return {
      layerLabel: layerMeta.label,
      color: layerMeta.color,
      primary: name || (sid != null ? `#${sid}` : "Street"),
      secondary: name && sid != null ? `#${sid}` : "",
    };
  }
  if (layerKey === "address") {
    const addr = formatAddressLine(props);
    const aid = props.address_id ?? tileFeature?.id;
    return {
      layerLabel: layerMeta.label,
      color: layerMeta.color,
      primary: addr || (aid != null ? `#${aid}` : "Address"),
      secondary: addr && aid != null ? `#${aid}` : "",
    };
  }
  return null;
};

// Safe SQL predicate for querying a single base unit by ID
export const buildFeatureWhere = (layerKey, id, idColumn) => {
  if (layerKey === "parcel") {
    return `parcel_id = '${escapeSql(id)}'`;
  }
  const num = Number(id);
  if (Number.isFinite(num) && String(id).trim() !== "") {
    return `${idColumn} = ${num}`;
  }
  return `${idColumn} = '${escapeSql(id)}'`;
};

// Safe SQL predicate for querying records linked to a primary feature
export const buildLinkedWhere = (layerKey, feature, idColumn) => {
  const props = feature?.properties;
  if (!props) return null;
  if (layerKey === "parcel") {
    const pid = props.parcel_id;
    return pid !== null && pid !== undefined && pid !== ""
      ? `parcel_id = '${escapeSql(pid)}'`
      : null;
  }
  const val = props[idColumn];
  if (val === null || val === undefined || val === "") return null;
  return buildFeatureWhere(layerKey, val, idColumn);
};

// Deterministic linked-address order:
// street_name -> street_number (numeric) -> primary before subaddress -> unit_type -> unit_number
export const sortLinkedAddresses = (features) => {
  const isBlank = (v) => v === null || v === undefined || String(v).trim() === "";
  const parseNum = (v) => {
    if (isBlank(v)) return Number.POSITIVE_INFINITY;
    const n = Number(v);
    return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
  };

  return [...(features || [])].sort((a, b) => {
    const pa = a?.properties || {};
    const pb = b?.properties || {};

    const streetCmp = collator.compare(pa.street_name || "", pb.street_name || "");
    if (streetCmp !== 0) return streetCmp;

    const numCmp = parseNum(pa.street_number) - parseNum(pb.street_number);
    if (numCmp !== 0) return numCmp;

    const aHasSub = !isBlank(pa.unit_type) || !isBlank(pa.unit_number);
    const bHasSub = !isBlank(pb.unit_type) || !isBlank(pb.unit_number);
    if (aHasSub !== bHasSub) return aHasSub ? 1 : -1;

    const typeCmp = collator.compare(pa.unit_type || "", pb.unit_type || "");
    if (typeCmp !== 0) return typeCmp;

    return collator.compare(
      pa.unit_number != null ? String(pa.unit_number) : "",
      pb.unit_number != null ? String(pb.unit_number) : ""
    );
  });
};

// Direct foreign-key links carried on a feature (replaces AddressLinks & BuildingLinks logic)
export const extractDirectLinks = (feature, layerKey) => {
  const props = feature?.properties;
  if (!props) return [];

  const specs =
    layerKey === "address"
      ? [
          { targetLayer: "building", field: "building_id", label: "Linked to building:" },
          { targetLayer: "parcel", field: "parcel_id", label: "Linked to parcel:" },
          { targetLayer: "street", field: "street_id", label: "Linked to street:" },
        ]
      : layerKey === "building"
        ? [{ targetLayer: "parcel", field: "parcel_id", label: "Linked to parcel:" }]
        : [];

  return specs
    .filter(({ field }) => props[field] !== null && props[field] !== undefined && props[field] !== "")
    .map(({ targetLayer, field, label }) => {
      const id = props[field];
      return {
        targetLayer,
        id,
        displayId: formatBaseUnitId(targetLayer, id),
        label,
        url: `/map?id=${encodeURIComponent(id)}&layer=${targetLayer}`,
      };
    });
};

export const formatAddressesForCsv = (addresses) =>
  (addresses || []).map((address) => {
    const props = address?.properties || {};
    const coords = address?.geometry?.coordinates;
    return {
      address_id: props.address_id,
      street_number: props.street_number,
      street_prefix: props.street_prefix,
      street_name: props.street_name,
      street_type: props.street_type,
      unit_type: props.unit_type,
      unit_number: props.unit_number,
      city: props.city,
      state: props.state,
      zip: props.zip,
      lng: typeof coords?.[0] === "number" ? coords[0].toFixed(6) : "",
      lat: typeof coords?.[1] === "number" ? coords[1].toFixed(6) : "",
    };
  });

/**
 * Injectable ArcGIS client for primary base units and their linked addresses/buildings.
 */
export const createBaseUnitsClient = ({ queryFeaturesImpl, layerConfig }) => {
  const fetchPrimaryFeature = async (layerKey, id) => {
    if (id === null || id === undefined || id === "") return null;
    const lyr = layerConfig?.[layerKey];
    if (!lyr?.endpoint) {
      throw new Error(`Invalid layer specified: ${layerKey}`);
    }
    const response = await queryFeaturesImpl({
      url: lyr.endpoint,
      where: buildFeatureWhere(layerKey, id, lyr.id_column),
      outFields: "*",
      returnGeometry: true,
      f: "geojson",
    });
    return response.features?.[0] ?? null;
  };

  const fetchLinkedAddresses = async (layerKey, feature) => {
    if (!feature) return [];
    if (layerKey === "address") return [feature];
    const lyr = layerConfig?.[layerKey];
    const where = buildLinkedWhere(layerKey, feature, lyr?.id_column);
    if (!where || !layerConfig?.address?.endpoint) return [];
    const response = await queryFeaturesImpl({
      url: layerConfig.address.endpoint,
      where,
      outFields: "*",
      f: "geojson",
    });
    return sortLinkedAddresses(response.features || []);
  };

  const fetchLinkedBuildings = async (layerKey, feature) => {
    if (!feature || layerKey !== "parcel") return [];
    const where = buildLinkedWhere(layerKey, feature, layerConfig?.parcel?.id_column);
    if (!where || !layerConfig?.building?.endpoint) return [];
    const response = await queryFeaturesImpl({
      url: layerConfig.building.endpoint,
      where,
      outFields: "*",
      f: "geojson",
    });
    return response.features || [];
  };

  const fetchBaseUnitRecord = async (layerKey, id, { includeLinked = false } = {}) => {
    const feature = await fetchPrimaryFeature(layerKey, id);
    if (!feature || !includeLinked) {
      return {
        feature,
        linkedAddresses: feature && layerKey === "address" ? [feature] : [],
        linkedBuildings: [],
      };
    }
    const [linkedAddresses, linkedBuildings] = await Promise.all([
      fetchLinkedAddresses(layerKey, feature),
      fetchLinkedBuildings(layerKey, feature),
    ]);
    return { feature, linkedAddresses, linkedBuildings };
  };

  return {
    fetchPrimaryFeature,
    fetchLinkedAddresses,
    fetchLinkedBuildings,
    fetchBaseUnitRecord,
  };
};
