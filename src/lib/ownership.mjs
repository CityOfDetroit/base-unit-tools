// Deep Ownership domain & data module shared by /ownership and /map (Parcel.jsx).
// Pure taxonomy, cluster query planning, Land Bank rules, counts, ranking, and injectable
// ArcGIS query client — browser-free so all rules and paging run directly under node --test.

export const OWNERSHIP_TILES_URL =
  "https://vectortileservices2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/Verified_Parcel_Ownership_vector_tiles/VectorTileServer";
export const OWNERSHIP_SOURCE_LAYER = "Verified_Parcel_Ownership_polygons";
// AGO puts every parcel in every level: a z13 tile is 0.5-0.8MB, z12 2-3MB. Below z13 the
// shown cluster or owner is drawn as dots instead. z16+ tiles hold the same data as z15.
export const OWNERSHIP_TILES_MINZOOM = 13;
export const OWNERSHIP_TILES_MAXZOOM = 15;

export const OWNERSHIP_LAYER_URL =
  "https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/Verified_Parcel_Ownership/FeatureServer/0";
export const OWNERSHIP_ITEM_URL =
  "https://detroitmi.maps.arcgis.com/home/item.html?id=af308c7ec9964b2db47228727fc2cd3e#data";
export const OWNERS_CACHE_KEY = "ownership-owners";

// The Land Bank owns ~57k parcels: listing them all takes 6 large requests. Its identified parcels
// get only a count instead, and zooming to them fits the city, which they span.
export const LAND_BANK = "Detroit Land Bank Authority (DLBA)";

export const LIST_PAGE = 200;
export const FILL_OPACITY = 0.35;
export const HOVER_COLOR = "#111111";
export const SELECTED_COLOR = "#00b7ff";
export const POSSIBLE_COLOR = "#7c3aed";
export const OWNER_COLOR = "#e6007e";

export const escapeSql = (s) => String(s).replace(/'/g, "''");
export const LAND_BANK_WHERE = `entity_owner = '${escapeSql(LAND_BANK)}'`;

// Single source of truth for the 6 ownership classes (drives legend, JS hover card, and MapLibre paint)
export const OWNERSHIP_CLASSES = [
  { label: "Identified", color: "rgb(254, 183, 13)", kind: "default-identified" },
  { label: "Municipally Owned", color: "rgb(39, 153, 137)", ownerTypes: ["City of Detroit"] },
  { label: "Religious/Non-Profit", color: "rgb(29, 58, 107)", ownerTypes: ["Non-Profit", "Religious Institution"] },
  { label: "Educational", color: "rgb(0, 68, 69)", ownerTypes: ["Educational"] },
  { label: "Governmental Entity/Utility", color: "rgb(159, 213, 179)", ownerTypes: ["Government", "Utility"] },
  { label: "Not Identified", color: "rgb(242, 242, 242)", kind: "unidentified" },
];

export const OWNERSHIP_CLASS_LIST = OWNERSHIP_CLASSES.map((c) => [c.label, c.color]);
export const OWNERSHIP_CLASS_COLORS = Object.fromEntries(OWNERSHIP_CLASS_LIST);

export const IS_IDENTIFIED_EXPR = ["==", ["get", "is_verified"], 1]; // SmallInteger 0/1

export const isIdentifiedParcel = (p) => p?.is_verified === 1;

// Pure JS classifier (exact twin of buildOwnershipClassColorExpression)
export const classifyOwnership = (p) => {
  if (!isIdentifiedParcel(p)) return "Not Identified";
  const ownerType = p?.entity_owner_type || "";
  for (const cls of OWNERSHIP_CLASSES) {
    if (cls.ownerTypes?.includes(ownerType)) return cls.label;
  }
  return "Identified";
};

// MapLibre paint expression derived from OWNERSHIP_CLASSES so JS and GL never drift
export const buildOwnershipClassColorExpression = () => {
  const ownerTypeExpr = ["coalesce", ["get", "entity_owner_type"], ""];
  const expr = ["case", ["!", IS_IDENTIFIED_EXPR], OWNERSHIP_CLASS_COLORS["Not Identified"]];
  for (const cls of OWNERSHIP_CLASSES) {
    if (!cls.ownerTypes) continue;
    if (cls.ownerTypes.length === 1) {
      expr.push(["==", ownerTypeExpr, cls.ownerTypes[0]], cls.color);
    } else {
      expr.push(["in", ownerTypeExpr, ["literal", cls.ownerTypes]], cls.color);
    }
  }
  expr.push(OWNERSHIP_CLASS_COLORS["Identified"]);
  return expr;
};

export const sortByAddress = (list) =>
  [...list].sort((a, b) =>
    (a.address || "").localeCompare(b.address || "", undefined, { numeric: true })
  );

export const formatMailingAddress = (r) =>
  [
    r?.taxpayer_address,
    [r?.taxpayer_city, r?.taxpayer_state].filter(Boolean).join(", "),
    r?.taxpayer_zip_code,
  ]
    .filter(Boolean)
    .join(" ");

export const buildOwnerWhere = (ownerName) =>
  ownerName ? `entity_owner = '${escapeSql(ownerName)}'` : "";

/**
 * Plans ArcGIS WHERE clauses for either a searched owner or a clicked parcel's cluster.
 * Identified parcels split into two indexed queries rather than one OR scan (~0.15s vs ~5.5s on AGO).
 * The Land Bank (~57k parcels) is separated out for count-only handling.
 */
export const planOwnershipQueries = ({ ownerFilter = "", cluster = null, selectedOwner = null }) => {
  const ownerWhere = buildOwnerWhere(ownerFilter);
  const all = ownerWhere
    ? [ownerWhere]
    : cluster == null
      ? []
      : selectedOwner
        ? [
            `entity_owner = '${escapeSql(selectedOwner)}'`,
            `entity_cluster = ${cluster} AND is_verified = 0`,
          ]
        : [`entity_cluster = ${cluster}`];

  const wheres = all.filter((w) => w !== LAND_BANK_WHERE);
  return {
    all,
    wheres,
    hasLandBank: wheres.length < all.length,
    listKey: all.join("|"),
  };
};

export const mergeParcelLists = (lists) => {
  const flat = lists.flat();
  if (lists.length === 1) return sortByAddress(flat);
  return sortByAddress([...new Map(flat.map((p) => [p.parcel_id, p])).values()]);
};

export const mergeWithLandBankRows = (parcels, landBank, landBankRows) =>
  landBank && landBankRows?.length
    ? mergeParcelLists([parcels, landBankRows])
    : parcels;

export const filterParcelRows = (rows, query) => {
  const f = (query || "").trim().toUpperCase();
  if (!f) return rows;
  return rows.filter((p) => `${p.address || ""} ${p.parcel_id || ""}`.toUpperCase().includes(f));
};

export const filterOwnerSuggestions = (owners, query, limit = 20) => {
  const q = (query || "").trim().toUpperCase();
  if (!owners || q.length < 2) return [];
  return owners.filter((o) => o.entity_owner.toUpperCase().includes(q)).slice(0, limit);
};

export const computeOwnershipCounts = (parcels, landBank) => {
  const listedIdentified = parcels.filter(isIdentifiedParcel).length;
  const landBankCount = landBank?.count ?? 0;
  return {
    listedIdentified,
    identifiedCount: listedIdentified + landBankCount,
    possibleCount: parcels.length - listedIdentified,
    shownCount: parcels.length + landBankCount,
  };
};

// Identified owners appearing in an unidentified parcel's cluster, largest portfolio first
export const rankPotentialOwners = (parcels) => {
  const counts = new Map();
  for (const p of parcels) {
    if (isIdentifiedParcel(p) && p.entity_owner) {
      counts.set(p.entity_owner, (counts.get(p.entity_owner) || 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
};

export const buildFilteredDotsGeoJSON = (parcels) => ({
  type: "FeatureCollection",
  features: parcels.map((p) => ({
    type: "Feature",
    geometry: { type: "Point", coordinates: [p.lng, p.lat] },
    properties: {
      parcel_id: p.parcel_id,
      address: p.address,
      is_verified: p.is_verified,
      entity_owner: p.entity_owner,
      entity_owner_type: p.entity_owner_type,
    },
  })),
});

/**
 * Pure computation of the map highlight filters & paint expressions for the current selection.
 */
export const computeMapSelectionState = ({
  ownerFilter = "",
  selected = null,
  selectedOwner = null,
  parcels = [],
}) => {
  const owner = selectedOwner ?? (isIdentifiedParcel(selected) ? selected.entity_owner : null);
  const ids = parcels.length
    ? parcels.filter((p) => !owner || !isIdentifiedParcel(p)).map((p) => p.parcel_id)
    : [];
  const byId = ["match", ["get", "parcel_id"], ids.length ? ids : [selected?.parcel_id ?? ""], true, false];
  const match = ownerFilter
    ? ["==", ["get", "entity_owner"], ownerFilter]
    : !selected
      ? null
      : owner
        ? ["any", ["==", ["get", "entity_owner"], owner], byId]
        : byId;

  const shownOwner = ownerFilter || owner || null;
  const possibleIds =
    selected && !ownerFilter
      ? parcels.filter((p) => !isIdentifiedParcel(p)).map((p) => p.parcel_id)
      : [];

  return {
    match,
    shownOwner,
    selectedId: selected?.parcel_id ?? "",
    possibleIds,
  };
};

export const loadCachedOwners = (storage = typeof localStorage !== "undefined" ? localStorage : null) => {
  try {
    const raw = storage?.getItem(OWNERS_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

export const saveCachedOwners = (
  owners,
  storage = typeof localStorage !== "undefined" ? localStorage : null
) => {
  try {
    storage?.setItem(OWNERS_CACHE_KEY, JSON.stringify(owners));
  } catch {
    // ignore quota / privacy errors
  }
};

/**
 * Injectable ArcGIS data client for the Verified_Parcel_Ownership layer and PRE % lookups.
 * Pass `@esri/arcgis-rest-feature-service`'s `queryFeatures` in prod or a fake in tests.
 */
export const createOwnershipClient = ({
  queryFeaturesImpl,
  getToken,
  ownershipLayerUrl = OWNERSHIP_LAYER_URL,
  parcelLayerUrl = null,
}) => {
  const resolveToken = () => (typeof getToken === "function" ? getToken() : getToken);

  const queryOwnership = (params) =>
    queryFeaturesImpl({
      url: ownershipLayerUrl,
      authentication: resolveToken(),
      ...params,
    });

  // Single-parcel lookup shared by /ownership and /map (Parcel.jsx)
  const fetchParcelOwner = async (parcelId) => {
    if (!parcelId) return null;
    const r = await queryOwnership({
      where: `parcel_id = '${escapeSql(parcelId)}'`,
      outFields: "parcel_id,entity_cluster,entity_owner,entity_owner_type,is_verified",
      returnGeometry: false,
    });
    return r.features?.[0]?.attributes ?? null;
  };

  const fetchLandBankCount = async () => {
    const r = await queryOwnership({
      where: LAND_BANK_WHERE,
      returnCountOnly: true,
    });
    return r.count;
  };

  // Every parcel matching `where`, with a centroid (10k per page via maxRecordCountFactor: 5)
  const fetchParcelsByWhere = async (where) => {
    const out = [];
    for (let offset = 0; ; offset += 10000) {
      const r = await queryOwnership({
        where,
        outFields: "parcel_id,address,is_verified,entity_owner,entity_owner_type",
        returnGeometry: false,
        orderByFields: "ObjectId",
        resultOffset: offset,
        resultRecordCount: 10000,
        params: {
          returnCentroid: true,
          outSR: 4326,
          geometryPrecision: 5,
          maxRecordCountFactor: 5,
        },
      });
      for (const f of r.features || []) {
        if (f.centroid) {
          out.push({ ...f.attributes, lng: f.centroid.x, lat: f.centroid.y });
        }
      }
      if (!r.exceededTransferLimit) break;
    }
    return sortByAddress(out);
  };

  const fetchOwnershipParcels = async (wheres) => {
    if (!wheres.length) return [];
    const lists = await Promise.all(wheres.map(fetchParcelsByWhere));
    return mergeParcelLists(lists);
  };

  // Two 2000-row pages at a time: the identified owner directory fits in two pages today
  const fetchIdentifiedOwnersDirectory = async () => {
    const page = (offset) =>
      queryOwnership({
        where: "is_verified = 1",
        groupByFieldsForStatistics: "entity_owner",
        outStatistics: [
          {
            statisticType: "count",
            onStatisticField: "parcel_id",
            outStatisticFieldName: "n",
          },
        ],
        orderByFields: "entity_owner",
        resultOffset: offset,
        resultRecordCount: 2000,
      });

    const out = [];
    for (let offset = 0; ; offset += 4000) {
      const pages = await Promise.all([page(offset), page(offset + 2000)]);
      for (const r of pages) {
        out.push(...(r.features || []).map((f) => f.attributes));
      }
      if (!pages[1]?.exceededTransferLimit) break;
    }
    out.sort((a, b) => b.n - a.n);
    return out;
  };

  // POST 200-ID batches against the public parcel layer to fetch PRE %
  const fetchPrePercentages = async (parcelIds, batchSize = 200) => {
    if (!parcelIds.length || !parcelLayerUrl) return {};
    const batches = [];
    for (let i = 0; i < parcelIds.length; i += batchSize) {
      batches.push(parcelIds.slice(i, i + batchSize));
    }
    const results = await Promise.all(
      batches.map((ids) =>
        queryFeaturesImpl({
          url: parcelLayerUrl,
          where: `parcel_id IN (${ids.map((id) => `'${escapeSql(id)}'`).join(",")})`,
          outFields: "parcel_id,pct_pre_claimed",
          returnGeometry: false,
          httpMethod: "POST",
        })
      )
    );
    const found = Object.fromEntries(parcelIds.map((id) => [id, 0]));
    for (const r of results) {
      for (const f of r.features || []) {
        found[f.attributes.parcel_id] = f.attributes.pct_pre_claimed || 0;
      }
    }
    return found;
  };

  return {
    fetchParcelOwner,
    fetchLandBankCount,
    fetchParcelsByWhere,
    fetchOwnershipParcels,
    fetchIdentifiedOwnersDirectory,
    fetchPrePercentages,
  };
};
