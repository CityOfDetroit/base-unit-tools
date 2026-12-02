import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DETROIT_CENTER,
  DETROIT_ORG_ID,
  PUBLIC_MAX_ZOOM,
  STAFF_MAX_ZOOM,
  createNearmapHandler,
  isNearDetroit,
  isPointInBounds,
  isRestrictedNearmapTile,
  isTileInBounds,
  isValidUntilDate,
  nearmapCoveragePath,
  nearmapTileTemplate,
  requiresNearmapAuth,
  signNearmapRequest,
  validateTileRequest,
} from "../src/lib/nearmapPolicy.mjs";

// Convert lon/lat to Slippy Map tile coordinates at zoom z
const lonLatToTile = (lon, lat, z) => {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const rad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n
  );
  return { x, y };
};

describe("nearmapPolicy — bounds and date validation", () => {
  it("accepts tiles covering downtown Detroit and rejects tiles outside the AOI", () => {
    const [lon, lat] = DETROIT_CENTER;
    const detroit = lonLatToTile(lon, lat, 18);
    assert.equal(isTileInBounds(18, detroit.x, detroit.y), true);

    // Chicago downtown
    const chicago = lonLatToTile(-87.6298, 41.8781, 18);
    assert.equal(isTileInBounds(18, chicago.x, chicago.y), false);
  });

  it("checks point bounds for coverage and buffered Detroit bounds for geolocate", () => {
    assert.equal(isPointInBounds(-83.0458, 42.3314), true);
    assert.equal(isPointInBounds(-84.0, 42.3314), false);

    assert.equal(isNearDetroit(-83.0458, 42.3314), true);
    assert.equal(isNearDetroit(-73.9857, 40.7484), false);
  });

  it("validates calendar YYYY-MM-DD until dates strictly", () => {
    assert.equal(isValidUntilDate("2025-04-12"), true);
    assert.equal(isValidUntilDate("2024-02-29"), true);
    assert.equal(isValidUntilDate("2025-02-29"), false);
    assert.equal(isValidUntilDate("2025-13-01"), false);
    assert.equal(isValidUntilDate("2025-4-1"), false);
    assert.equal(isValidUntilDate("2025-04-12&extra=1"), false);
  });

  it("enforces z20 public cap, z21/until restriction, and error statuses", () => {
    const [lon, lat] = DETROIT_CENTER;
    const t20 = lonLatToTile(lon, lat, PUBLIC_MAX_ZOOM);
    const t21 = lonLatToTile(lon, lat, STAFF_MAX_ZOOM);

    assert.deepEqual(validateTileRequest({ z: 20, x: t20.x, y: t20.y }), {
      ok: true,
      restricted: false,
    });
    assert.deepEqual(validateTileRequest({ z: 21, x: t21.x, y: t21.y }), {
      ok: true,
      restricted: true,
    });
    assert.deepEqual(
      validateTileRequest({ z: 20, x: t20.x, y: t20.y, until: "2024-09-15" }),
      { ok: true, restricted: true }
    );
    assert.equal(isRestrictedNearmapTile(20, null), false);
    assert.equal(isRestrictedNearmapTile(21, null), true);
    assert.equal(isRestrictedNearmapTile(20, "2024-09-15"), true);

    assert.deepEqual(
      validateTileRequest({ z: 20, x: t20.x, y: t20.y, until: "not-a-date" }),
      { ok: false, status: 400, message: "Bad until" }
    );
    assert.deepEqual(validateTileRequest({ z: 22, x: t21.x * 2, y: t21.y * 2 }), {
      ok: false,
      status: 404,
      message: "Not found",
    });
    assert.deepEqual(validateTileRequest({ z: 18, x: 0, y: 0 }), {
      ok: false,
      status: 404,
      message: "Not found",
    });
  });
});

describe("nearmapPolicy — URL templates and request signing", () => {
  it("builds tile templates and rounded coverage paths", () => {
    assert.equal(
      nearmapTileTemplate("https://baseunits.detroitmi.gov"),
      "https://baseunits.detroitmi.gov/nearmap/{z}/{x}/{y}"
    );
    assert.equal(
      nearmapTileTemplate("https://baseunits.detroitmi.gov", "2024-05-01"),
      "https://baseunits.detroitmi.gov/nearmap/{z}/{x}/{y}?until=2024-05-01"
    );
    assert.equal(
      nearmapCoveragePath(-83.045812, 42.331427),
      "/nearmap/coverage?lon=-83.046&lat=42.331"
    );
  });

  it("signs z21 and dated tile requests only, leaving public tiles CDN-cacheable", () => {
    const pubUrl = "https://baseunits.detroitmi.gov/nearmap/20/100/200";
    const z21Url = "https://baseunits.detroitmi.gov/nearmap/21/200/400";
    const datedUrl = "https://baseunits.detroitmi.gov/nearmap/18/50/90?until=2024-05-01";

    assert.equal(requiresNearmapAuth(pubUrl), false);
    assert.equal(requiresNearmapAuth(z21Url), true);
    assert.equal(requiresNearmapAuth(datedUrl), true);

    assert.deepEqual(signNearmapRequest(pubUrl, "tok"), { url: pubUrl });
    assert.deepEqual(signNearmapRequest(z21Url, null), { url: z21Url });
    assert.deepEqual(signNearmapRequest(z21Url, "tok"), {
      url: z21Url,
      headers: { Authorization: "Bearer tok" },
    });
    assert.deepEqual(signNearmapRequest(datedUrl, "tok"), {
      url: datedUrl,
      headers: { Authorization: "Bearer tok" },
    });
  });
});

describe("createNearmapHandler — HTTP proxy policy and caching", () => {
  const [lon, lat] = DETROIT_CENTER;
  const t20 = lonLatToTile(lon, lat, 20);
  const t21 = lonLatToTile(lon, lat, 21);

  it("serves public z20 tiles with durable public CDN cache headers without calling AGO", async () => {
    const calls = [];
    const handler = createNearmapHandler({
      apiKey: "TEST_KEY",
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return new Response("jpeg-bytes", {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        });
      },
    });

    const res = await handler(
      new Request(`https://baseunits.detroitmi.gov/nearmap/20/${t20.x}/${t20.y}`),
      { params: { z: "20", x: String(t20.x), y: String(t20.y) } }
    );

    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Cache-Control"), "public, max-age=86400");
    assert.equal(
      res.headers.get("Netlify-CDN-Cache-Control"),
      "public, max-age=86400, durable"
    );
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /api\.nearmap\.com\/tiles\/v3\/Vert\/20\//);
    assert.equal(calls[0].init.headers.Referer, "https://baseunits.detroitmi.gov/");
  });

  it("blocks z21 and dated tiles without a valid City of Detroit org token", async () => {
    let fetchCalls = 0;
    const handler = createNearmapHandler({
      apiKey: "TEST_KEY",
      fetchImpl: async () => {
        fetchCalls += 1;
        return new Response(JSON.stringify({ orgId: "someoneElse" }), { status: 200 });
      },
    });

    // Missing header -> 401 before any upstream call
    const noAuth = await handler(
      new Request(`https://baseunits.detroitmi.gov/nearmap/21/${t21.x}/${t21.y}`),
      { params: { z: "21", x: String(t21.x), y: String(t21.y) } }
    );
    assert.equal(noAuth.status, 401);
    assert.equal(fetchCalls, 0);

    // Wrong org -> 401
    const wrongOrg = await handler(
      new Request(
        `https://baseunits.detroitmi.gov/nearmap/20/${t20.x}/${t20.y}?until=2024-06-01`,
        { headers: { Authorization: "Bearer outsider-token" } }
      ),
      { params: { z: "20", x: String(t20.x), y: String(t20.y) } }
    );
    assert.equal(wrongOrg.status, 401);
    assert.equal(fetchCalls, 1);
  });

  it("serves staff z21 tiles with private caching and caches AGO org checks until TTL expires", async () => {
    let now = 1_000_000;
    let orgChecks = 0;
    const handler = createNearmapHandler({
      apiKey: "TEST_KEY",
      nowImpl: () => now,
      orgCheckTtlMs: 5_000,
      fetchImpl: async (url) => {
        if (url.includes("/community/self")) {
          orgChecks += 1;
          return new Response(JSON.stringify({ orgId: DETROIT_ORG_ID }), { status: 200 });
        }
        return new Response("hi-res", {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        });
      },
    });

    const req = () =>
      new Request(`https://baseunits.detroitmi.gov/nearmap/21/${t21.x}/${t21.y}`, {
        headers: { Authorization: "Bearer staff-tok" },
      });
    const ctx = { params: { z: "21", x: String(t21.x), y: String(t21.y) } };

    const r1 = await handler(req(), ctx);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get("Cache-Control"), "private, max-age=86400");
    assert.equal(r1.headers.get("Netlify-CDN-Cache-Control"), null);
    assert.equal(orgChecks, 1);

    // Within TTL: reuses cached org check
    now += 2_000;
    const r2 = await handler(req(), ctx);
    assert.equal(r2.status, 200);
    assert.equal(orgChecks, 1);

    // Past TTL: re-verifies org membership
    now += 4_000;
    const r3 = await handler(req(), ctx);
    assert.equal(r3.status, 200);
    assert.equal(orgChecks, 2);
  });

  it("deduplicates coverage dates inside Detroit and returns 404 outside AOI", async () => {
    const handler = createNearmapHandler({
      apiKey: "TEST_KEY",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            surveys: [
              { captureDate: "2026-03-10" },
              { captureDate: "2026-03-10" },
              { captureDate: "2025-08-21" },
            ],
          }),
          { status: 200 }
        ),
    });

    const ok = await handler(
      new Request("https://baseunits.detroitmi.gov/nearmap/coverage?lon=-83.046&lat=42.331"),
      {}
    );
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), ["2026-03-10", "2025-08-21"]);

    const out = await handler(
      new Request("https://baseunits.detroitmi.gov/nearmap/coverage?lon=-87.630&lat=41.878"),
      {}
    );
    assert.equal(out.status, 404);
  });
});
