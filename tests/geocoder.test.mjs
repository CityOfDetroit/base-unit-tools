import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  APPROXIMATE_AREA_ZOOM,
  extractValidExtentBounds,
  hasValidBaseUnitId,
  resolveMapGeocodeResult,
} from "../src/lib/geocoder.mjs";

const FIXTURE_LAYERS = {
  address: { id_column: "address_id" },
  building: { id_column: "building_id" },
  parcel: { id_column: "parcel_id" },
  street: { id_column: "street_id" },
};

describe("geocoder — exact base-unit matches", () => {
  it("resolves an exact PointAddress match to the parcel layer by default", () => {
    const candidate = {
      address: "2 WOODWARD AVE, DETROIT, MI, 48226",
      location: { x: -83.0445, y: 42.3292 },
      score: 100,
      attributes: {
        Addr_type: "PointAddress",
        geo_source: "BaseUnits",
        Match_addr: "2 WOODWARD AVE, DETROIT, MI, 48226",
        parcel_id: "01004068-85",
        address_id: 12345,
        building_id: 653,
        street_id: 9001,
      },
    };

    assert.deepEqual(resolveMapGeocodeResult(candidate, "parcel", FIXTURE_LAYERS), {
      kind: "exact",
      layer: "parcel",
      id: "01004068-85",
    });

    assert.deepEqual(resolveMapGeocodeResult(candidate, "building", FIXTURE_LAYERS), {
      kind: "exact",
      layer: "building",
      id: 653,
    });
  });

  it("falls back to address layer for an exact PointAddress that has no linked parcel", () => {
    const candidate = {
      address: "100 EXAMPLE ST",
      location: { x: -83.05, y: 42.34 },
      score: 100,
      attributes: {
        Addr_type: "PointAddress",
        geo_source: "BaseUnits",
        parcel_id: "",
        address_id: 77777,
        building_id: 0,
      },
    };

    assert.deepEqual(resolveMapGeocodeResult(candidate, "parcel", FIXTURE_LAYERS), {
      kind: "exact",
      layer: "address",
      id: 77777,
    });
  });

  it("falls back to parcel when active layer is building but building_id is 0", () => {
    const candidate = {
      address: "100 VACANT LOT ST",
      location: { x: -83.05, y: 42.34 },
      score: 100,
      attributes: {
        Addr_type: "PointAddress",
        parcel_id: "02001234.",
        address_id: 42,
        building_id: 0,
      },
    };

    assert.deepEqual(resolveMapGeocodeResult(candidate, "building", FIXTURE_LAYERS), {
      kind: "exact",
      layer: "parcel",
      id: "02001234.",
    });
  });
});

describe("geocoder — street centerline approximate fallback", () => {
  it("classifies a StreetAddress centerline match as approximate even when street_id is populated", () => {
    const candidate = {
      address: "155 WOODWARD AVE, DETROIT, MI, 48226",
      location: { x: -83.0462, y: 42.3315 },
      extent: { xmin: -83.0472, ymin: 42.3305, xmax: -83.0452, ymax: 42.3325 },
      score: 100,
      attributes: {
        Addr_type: "StreetAddress",
        geo_source: "",
        Side: "R",
        Match_addr: "155 WOODWARD AVE, DETROIT, MI, 48226",
        parcel_id: "",
        address_id: 0,
        building_id: 0,
        street_id: 35901,
      },
    };

    // Even if user was inspecting streets, a StreetAddress centerline match is approximate
    assert.deepEqual(resolveMapGeocodeResult(candidate, "street", FIXTURE_LAYERS), {
      kind: "approximate",
      location: [-83.0462, 42.3315],
      bounds: [
        [-83.0472, 42.3305],
        [-83.0452, 42.3325],
      ],
      zoom: APPROXIMATE_AREA_ZOOM,
      matchedAddress: "155 WOODWARD AVE, DETROIT, MI, 48226",
      addrType: "StreetAddress",
    });
  });

  it("classifies StreetInt and StreetName matches as approximate and handles missing extent", () => {
    const intersection = {
      address: "WOODWARD AVE & MICHIGAN AVE",
      location: { x: -83.0466, y: 42.3314 },
      score: 100,
      attributes: {
        Addr_type: "StreetInt",
        Match_addr: "WOODWARD AVE & MICHIGAN AVE",
        parcel_id: "",
        address_id: 0,
      },
    };

    assert.deepEqual(resolveMapGeocodeResult(intersection, "parcel", FIXTURE_LAYERS), {
      kind: "approximate",
      location: [-83.0466, 42.3314],
      bounds: null,
      zoom: APPROXIMATE_AREA_ZOOM,
      matchedAddress: "WOODWARD AVE & MICHIGAN AVE",
      addrType: "StreetInt",
    });

    const bareStreet = {
      address: "WOODWARD AVE",
      location: { x: -83.06, y: 42.36 },
      extent: { xmin: -83.08, ymin: 42.33, xmax: -83.04, ymax: 42.39 },
      score: 100,
      attributes: {
        Addr_type: "StreetName",
        Match_addr: "WOODWARD AVE",
      },
    };

    const resolved = resolveMapGeocodeResult(bareStreet, "parcel", FIXTURE_LAYERS);
    assert.equal(resolved.kind, "approximate");
    assert.equal(resolved.addrType, "StreetName");
    assert.deepEqual(resolved.bounds, [
      [-83.08, 42.33],
      [-83.04, 42.39],
    ]);
  });

  it("classifies a candidate with no base-unit IDs and valid coordinates as approximate", () => {
    const candidate = {
      address: "9999 UNKNOWN ST",
      location: { x: -83.1, y: 42.38 },
      attributes: {
        parcel_id: "",
        address_id: 0,
        building_id: null,
      },
    };

    assert.equal(resolveMapGeocodeResult(candidate, "parcel", FIXTURE_LAYERS).kind, "approximate");
  });

  it("returns none for null or unusable candidates with invalid coordinates", () => {
    assert.deepEqual(resolveMapGeocodeResult(null), { kind: "none" });
    assert.deepEqual(
      resolveMapGeocodeResult({
        location: { x: 0, y: 0 },
        attributes: { Addr_type: "StreetAddress" },
      }),
      { kind: "none" }
    );
  });

  it("validates base unit IDs and extent bounds safely", () => {
    assert.equal(hasValidBaseUnitId("01004068-85"), true);
    assert.equal(hasValidBaseUnitId(42), true);
    assert.equal(hasValidBaseUnitId(0), false);
    assert.equal(hasValidBaseUnitId("0"), false);
    assert.equal(hasValidBaseUnitId("   "), false);
    assert.equal(hasValidBaseUnitId(null), false);

    assert.equal(extractValidExtentBounds(null), null);
    assert.equal(
      extractValidExtentBounds({ xmin: -83.05, ymin: 42.33, xmax: -83.05, ymax: 42.34 }),
      null
    );
    assert.equal(
      extractValidExtentBounds({ xmin: 200, ymin: 42.33, xmax: 201, ymax: 42.34 }),
      null
    );
  });
});
