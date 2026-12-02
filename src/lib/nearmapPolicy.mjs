// Shared Detroit extent, org identity, and Nearmap licensing/auth policy.
// Imported by both the browser bundle (Vite) and netlify/functions/nearmap.mjs.

export const DETROIT_ORG_ID = "qvkbeam7Wirps6zC";
export const DETROIT_PORTAL_URL = "https://detroitmi.maps.arcgis.com";

// Public-display Nearmap AOI: [west, south, east, north]
export const DETROIT_AOI_BOUNDS = [-83.29, 42.2549, -82.91, 42.4505];
export const DETROIT_LNG_LAT_BOUNDS = [
  [-83.288, 42.255],
  [-82.91, 42.45],
];

// Citywide map camera defaults
export const DETROIT_CENTER = [-83.07715, 42.37927];
export const DETROIT_DEFAULT_ZOOM = 10.75;
export const DETROIT_MIN_ZOOM = 10;

// Buffered bounds used to decide whether a geolocated user is near Detroit
export const DETROIT_GEOLOCATE_BOUNDS = {
  minLat: 42.25,
  maxLat: 42.5,
  minLng: -83.3,
  maxLng: -82.9,
};

// Public-display terms cap anonymous users at z20 (~6"); City staff can access z21 (~3") and dated captures
export const PUBLIC_MAX_ZOOM = 20;
export const STAFF_MAX_ZOOM = 21;

export const NEARMAP_REFERER = "https://baseunits.detroitmi.gov/";
export const ORG_CHECK_TTL_MS = 10 * 60 * 1000;

const UNTIL_RE = /^\d{4}-\d{2}-\d{2}$/;

export const isValidUntilDate = (until) => {
  if (typeof until !== "string" || !UNTIL_RE.test(until)) return false;
  const [y, m, d] = until.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
};

export const tileLon = (x, z) => (x / 2 ** z) * 360 - 180;

export const tileLat = (y, z) =>
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;

export const isTileInBounds = (z, x, y, bounds = DETROIT_AOI_BOUNDS) => {
  const [w, s, e, n] = bounds;
  return (
    tileLon(x, z) < e &&
    tileLon(x + 1, z) > w &&
    tileLat(y + 1, z) < n &&
    tileLat(y, z) > s
  );
};

export const isPointInBounds = (lon, lat, bounds = DETROIT_AOI_BOUNDS) => {
  const [w, s, e, n] = bounds;
  return lon > w && lon < e && lat > s && lat < n;
};

export const isNearDetroit = (lon, lat, bounds = DETROIT_GEOLOCATE_BOUNDS) =>
  lat >= bounds.minLat &&
  lat <= bounds.maxLat &&
  lon >= bounds.minLng &&
  lon <= bounds.maxLng;

export const isRestrictedNearmapTile = (z, until = null) =>
  z === STAFF_MAX_ZOOM || until !== null;

export const validateTileRequest = ({ z, x, y, until = null }) => {
  if (until !== null && !isValidUntilDate(until)) {
    return { ok: false, status: 400, message: "Bad until" };
  }
  if (
    ![z, x, y].every(Number.isInteger) ||
    z < 0 ||
    z > STAFF_MAX_ZOOM ||
    !isTileInBounds(z, x, y)
  ) {
    return { ok: false, status: 404, message: "Not found" };
  }
  return { ok: true, restricted: isRestrictedNearmapTile(z, until) };
};

export const nearmapTileTemplate = (origin = "", until = null) =>
  `${origin}/nearmap/{z}/{x}/{y}${until ? `?until=${until}` : ""}`;

// Rounded to ~100m (3 decimals) so nearby coverage lookups hit the CDN cache
export const nearmapCoveragePath = (lon, lat) =>
  `/nearmap/coverage?lon=${Number(lon).toFixed(3)}&lat=${Number(lat).toFixed(3)}`;

export const requiresNearmapAuth = (url) =>
  typeof url === "string" &&
  (url.includes(`/nearmap/${STAFF_MAX_ZOOM}/`) || /\/nearmap\/.*until=/.test(url));

export const signNearmapRequest = (url, token) =>
  requiresNearmapAuth(url) && token
    ? { url, headers: { Authorization: `Bearer ${token}` } }
    : { url };

// Thin serverless HTTP handler factory with injectable fetch & clock for in-process testing
export const createNearmapHandler = ({
  apiKey = () => process.env.NEARMAP_API_KEY,
  fetchImpl = (...args) => fetch(...args),
  nowImpl = () => Date.now(),
  orgCheckTtlMs = ORG_CHECK_TTL_MS,
} = {}) => {
  const orgChecks = new Map(); // token -> { ok, expires }
  const nearmapHeaders = { headers: { Referer: NEARMAP_REFERER } };

  const resolveApiKey = () => (typeof apiKey === "function" ? apiKey() : apiKey);

  const isCityEmployeeToken = async (token) => {
    const cached = orgChecks.get(token);
    if (cached && cached.expires > nowImpl()) return cached.ok;
    const self = await fetchImpl(
      `${DETROIT_PORTAL_URL}/sharing/rest/community/self?f=json&token=${encodeURIComponent(token)}`
    )
      .then((r) => r.json())
      .catch(() => null);
    const ok = self?.orgId === DETROIT_ORG_ID;
    orgChecks.set(token, { ok, expires: nowImpl() + orgCheckTtlMs });
    return ok;
  };

  const handleCoverage = async (url) => {
    const [lon, lat] = ["lon", "lat"].map((k) => Number(url.searchParams.get(k)));
    if (!isPointInBounds(lon, lat)) {
      return new Response("Not found", { status: 404 });
    }
    const upstream = await fetchImpl(
      `https://api.nearmap.com/coverage/v2/point/${lon},${lat}?resources=tiles:Vert&limit=100&apikey=${resolveApiKey()}`,
      nearmapHeaders
    );
    if (!upstream.ok) return new Response(null, { status: upstream.status });
    const { surveys = [] } = await upstream.json();
    return Response.json([...new Set(surveys.map((s) => s.captureDate))], {
      headers: {
        "Cache-Control": "public, max-age=86400",
        "Netlify-CDN-Cache-Control": "public, max-age=86400, durable",
      },
    });
  };

  return async (req, context) => {
    const url = new URL(req.url);
    if (url.pathname === "/nearmap/coverage") return handleCoverage(url);

    const until = url.searchParams.get("until");
    const [z, x, y] = ["z", "x", "y"].map((k) => Number(context?.params?.[k]));
    const check = validateTileRequest({ z, x, y, until });
    if (!check.ok) {
      return new Response(check.message, { status: check.status });
    }

    if (check.restricted) {
      const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
      if (!token || !(await isCityEmployeeToken(token))) {
        return new Response("Unauthorized", { status: 401 });
      }
    }

    const upstream = await fetchImpl(
      `https://api.nearmap.com/tiles/v3/Vert/${z}/${x}/${y}.img?apikey=${resolveApiKey()}${until ? `&until=${until}` : ""}`,
      nearmapHeaders
    );
    if (!upstream.ok) return new Response(null, { status: upstream.status });

    const headers = {
      "Content-Type": upstream.headers.get("content-type") || "image/jpeg",
    };
    if (check.restricted) {
      headers["Cache-Control"] = "private, max-age=86400";
    } else {
      headers["Cache-Control"] = "public, max-age=86400";
      headers["Netlify-CDN-Cache-Control"] = "public, max-age=86400, durable";
    }
    return new Response(upstream.body, { headers });
  };
};
