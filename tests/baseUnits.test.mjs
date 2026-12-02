import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildFeatureWhere,
  buildLinkedWhere,
  createBaseUnitsClient,
  extractDirectLinks,
  formatAddressLine,
  formatAddressesForCsv,
  formatBaseUnitId,
  formatBaseUnitTitle,
  formatHoverSummary,
  formatStreetName,
  sortLinkedAddresses,
} from "../src/lib/baseUnits.mjs";

const FIXTURE_LAYERS = {
  address: { label: "Address Point", color: "#aac8dd", endpoint: "https://bu.test/0", id_column: "address_id" },
  building: { label: "Building", color: "#cb4d4f", endpoint: "https://bu.test/2", id_column: "building_id" },
  parcel: { label: "Parcel", color: "#a3c870", endpoint: "https://parcels.test/0", id_column: "parcel_id" },
  street: { label: "Street", color: "#94466d", endpoint: "https://bu.test/1", id_column: "street_id" },
};

describe("baseUnits — canonical formatting", () => {
  it("formats addresses, streets, IDs, and titles consistently across all 4 base units", () => {
    assert.equal(
      formatAddressLine({
        street_number: 2,
        street_prefix: null,
        street_name: "WOODWARD",
        street_type: "AVE",
        unit_type: "STE",
        unit_number: "1316",
      }),
      "2 WOODWARD AVE STE 1316"
    );
    assert.equal(
      formatStreetName({ street_prefix: "E", street_name: "JEFFERSON", street_type: "AVE" }),
      "E JEFFERSON AVE"
    );

    assert.equal(formatBaseUnitId("parcel", "01004068-85"), "01004068-85");
    assert.equal(formatBaseUnitId("building", 653), "#653");
    assert.equal(formatBaseUnitId("address", 99), "#99");
    assert.equal(formatBaseUnitId("street", 35901), "#35901");

    assert.equal(formatBaseUnitTitle({ properties: { address: "2 WOODWARD AVE" } }, "parcel"), "2 WOODWARD AVE");
    assert.equal(
      formatBaseUnitTitle({ properties: { street_number: 1611, street_name: "HUBBARD" } }, "address"),
      "1611 HUBBARD"
    );
    assert.equal(
      formatBaseUnitTitle({ properties: { street_prefix: "W", street_name: "WARREN", street_type: "AVE" } }, "street"),
      "W WARREN AVE"
    );
    assert.equal(formatBaseUnitTitle({ properties: { building_id: 653 } }, "building"), null);
  });

  it("formats map hover summaries cleanly for parcels, buildings, streets, and addresses", () => {
    assert.deepEqual(
      formatHoverSummary(
        { properties: { address: "2 WOODWARD AVE", parcel_id: "01004068-85" } },
        "parcel",
        FIXTURE_LAYERS.parcel
      ),
      {
        layerLabel: "Parcel",
        color: "#a3c870",
        primary: "2 WOODWARD AVE",
        secondary: "01004068-85",
      }
    );
    assert.deepEqual(
      formatHoverSummary(
        { properties: { building_id: 653, status: "Current" } },
        "building",
        FIXTURE_LAYERS.building
      ),
      {
        layerLabel: "Building",
        color: "#cb4d4f",
        primary: "#653",
        secondary: "Current",
      }
    );
    assert.deepEqual(
      formatHoverSummary(
        { properties: { street_name: "WOODWARD", street_type: "AVE", street_id: 12 } },
        "street",
        FIXTURE_LAYERS.street
      ),
      {
        layerLabel: "Street",
        color: "#94466d",
        primary: "WOODWARD AVE",
        secondary: "#12",
      }
    );
  });

  it("formats linked addresses for CSV export including safe coordinate rounding", () => {
    const rows = formatAddressesForCsv([
      {
        properties: { address_id: 1, street_number: 2, street_name: "WOODWARD", city: "DETROIT" },
        geometry: { type: "Point", coordinates: [-83.04581234, 42.33142789] },
      },
      {
        properties: { address_id: 2, street_number: 4, street_name: "WOODWARD" },
        geometry: null,
      },
    ]);
    assert.equal(rows[0].lng, "-83.045812");
    assert.equal(rows[0].lat, "42.331428");
    assert.equal(rows[1].lng, "");
    assert.equal(rows[1].lat, "");
  });
});

describe("baseUnits — deterministic linked-address sorting", () => {
  it("sorts by street_name -> numeric street_number -> primary first -> unit_type -> numeric unit_number", () => {
    const unsorted = [
      { properties: { address_id: 1, street_name: "WOODWARD", street_number: 2, unit_type: "STE", unit_number: "10" } },
      { properties: { address_id: 2, street_name: "WOODWARD", street_number: 2, unit_type: "APT", unit_number: "2" } },
      { properties: { address_id: 3, street_name: "WOODWARD", street_number: 2, unit_type: "STE", unit_number: "2" } },
      { properties: { address_id: 4, street_name: "WOODWARD", street_number: 2, unit_type: null, unit_number: null } },
      { properties: { address_id: 5, street_name: "WOODWARD", street_number: 100, unit_type: null, unit_number: null } },
      { properties: { address_id: 6, street_name: "BATES", street_number: 20, unit_type: null, unit_number: null } },
    ];

    const sorted = sortLinkedAddresses(unsorted);
    assert.deepEqual(
      sorted.map((a) => a.properties.address_id),
      [6, 4, 2, 3, 1, 5]
    );
    // Input array is not mutated
    assert.equal(unsorted[0].properties.address_id, 1);
  });
});

describe("baseUnits — SQL predicates and direct links", () => {
  it("escapes parcel IDs safely and emits numeric predicates for integer IDs", () => {
    assert.equal(buildFeatureWhere("parcel", "01004068-85", "parcel_id"), "parcel_id = '01004068-85'");
    assert.equal(buildFeatureWhere("parcel", "01' OR '1'='1", "parcel_id"), "parcel_id = '01'' OR ''1''=''1'");
    assert.equal(buildFeatureWhere("building", "653", "building_id"), "building_id = 653");
    assert.equal(
      buildLinkedWhere("parcel", { properties: { parcel_id: "01004068-85" } }, "parcel_id"),
      "parcel_id = '01004068-85'"
    );
  });

  it("extracts direct links for addresses and buildings, and skips nulls", () => {
    const addrLinks = extractDirectLinks(
      { properties: { building_id: 653, parcel_id: "01004068-85", street_id: null } },
      "address"
    );
    assert.deepEqual(addrLinks, [
      {
        targetLayer: "building",
        id: 653,
        displayId: "#653",
        label: "Linked to building:",
        url: "/map?id=653&layer=building",
      },
      {
        targetLayer: "parcel",
        id: "01004068-85",
        displayId: "01004068-85",
        label: "Linked to parcel:",
        url: "/map?id=01004068-85&layer=parcel",
      },
    ]);

    const bldgLinks = extractDirectLinks({ properties: { parcel_id: "01004068-85" } }, "building");
    assert.equal(bldgLinks.length, 1);
    assert.equal(bldgLinks[0].targetLayer, "parcel");

    assert.deepEqual(extractDirectLinks({ properties: { parcel_id: "01004068-85" } }, "parcel"), []);
  });
});

describe("createBaseUnitsClient — injectable ArcGIS record loader", () => {
  it("makes 1 query when includeLinked is false (Ownership path) and 3 queries for parcel with includeLinked true", async () => {
    const calls = [];
    const client = createBaseUnitsClient({
      layerConfig: FIXTURE_LAYERS,
      queryFeaturesImpl: async (args) => {
        calls.push(args);
        if (args.url === FIXTURE_LAYERS.parcel.endpoint) {
          return { features: [{ properties: { parcel_id: "01004068-85", address: "2 WOODWARD AVE" } }] };
        }
        if (args.url === FIXTURE_LAYERS.address.endpoint) {
          return {
            features: [
              { properties: { address_id: 2, street_name: "WOODWARD", street_number: 2, unit_type: "STE", unit_number: "200" } },
              { properties: { address_id: 1, street_name: "WOODWARD", street_number: 2, unit_type: null, unit_number: null } },
            ],
          };
        }
        if (args.url === FIXTURE_LAYERS.building.endpoint) {
          return { features: [{ id: 653, properties: { building_id: 653 } }] };
        }
        return { features: [] };
      },
    });

    const single = await client.fetchBaseUnitRecord("parcel", "01004068-85");
    assert.equal(calls.length, 1);
    assert.equal(single.feature.properties.parcel_id, "01004068-85");
    assert.deepEqual(single.linkedAddresses, []);

    calls.length = 0;
    const full = await client.fetchBaseUnitRecord("parcel", "01004068-85", { includeLinked: true });
    assert.equal(calls.length, 3);
    assert.deepEqual(
      full.linkedAddresses.map((a) => a.properties.address_id),
      [1, 2]
    );
    assert.equal(full.linkedBuildings.length, 1);
  });

  it("returns [feature] as linkedAddresses for an address without making a redundant address query", async () => {
    const calls = [];
    const client = createBaseUnitsClient({
      layerConfig: FIXTURE_LAYERS,
      queryFeaturesImpl: async (args) => {
        calls.push(args);
        return { features: [{ properties: { address_id: 42, street_name: "WOODWARD", street_number: 2 } }] };
      },
    });

    const rec = await client.fetchBaseUnitRecord("address", 42, { includeLinked: true });
    assert.equal(calls.length, 1);
    assert.equal(rec.linkedAddresses.length, 1);
    assert.equal(rec.linkedAddresses[0].properties.address_id, 42);
    assert.deepEqual(rec.linkedBuildings, []);
  });
});
