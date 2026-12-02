import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  LAND_BANK,
  OWNERSHIP_CLASS_COLORS,
  OWNERSHIP_LAYER_URL,
  buildFilteredDotsGeoJSON,
  buildOwnershipClassColorExpression,
  classifyOwnership,
  computeMapSelectionState,
  computeOwnershipCounts,
  createOwnershipClient,
  escapeSql,
  filterOwnerSuggestions,
  filterParcelRows,
  formatMailingAddress,
  loadCachedOwners,
  mergeParcelLists,
  mergeWithLandBankRows,
  planOwnershipQueries,
  rankPotentialOwners,
  saveCachedOwners,
  sortByAddress,
} from "../src/lib/ownership.mjs";

// Minimal evaluator for the MapLibre expression subset produced by buildOwnershipClassColorExpression
const evalExpr = (expr, props) => {
  if (!Array.isArray(expr)) return expr;
  const [op, ...args] = expr;
  if (op === "get") return props[args[0]];
  if (op === "literal") return args[0];
  if (op === "coalesce") {
    for (const a of args) {
      const v = evalExpr(a, props);
      if (v !== null && v !== undefined) return v;
    }
    return null;
  }
  if (op === "==") return evalExpr(args[0], props) === evalExpr(args[1], props);
  if (op === "!") return !evalExpr(args[0], props);
  if (op === "in") return evalExpr(args[1], props).includes(evalExpr(args[0], props));
  if (op === "case") {
    for (let i = 0; i < args.length - 1; i += 2) {
      if (evalExpr(args[i], props)) return evalExpr(args[i + 1], props);
    }
    return evalExpr(args[args.length - 1], props);
  }
  throw new Error(`Unsupported op: ${op}`);
};

describe("ownership — taxonomy parity (JS classifier vs MapLibre paint expression)", () => {
  it("classifies every owner type identically in JS and MapLibre expression", () => {
    const expr = buildOwnershipClassColorExpression();
    const cases = [
      [{ is_verified: 0, entity_owner_type: "City of Detroit" }, "Not Identified"],
      [{ is_verified: null, entity_owner_type: null }, "Not Identified"],
      [{ is_verified: 1, entity_owner_type: "City of Detroit" }, "Municipally Owned"],
      [{ is_verified: 1, entity_owner_type: "Non-Profit" }, "Religious/Non-Profit"],
      [{ is_verified: 1, entity_owner_type: "Religious Institution" }, "Religious/Non-Profit"],
      [{ is_verified: 1, entity_owner_type: "Educational" }, "Educational"],
      [{ is_verified: 1, entity_owner_type: "Government" }, "Governmental Entity/Utility"],
      [{ is_verified: 1, entity_owner_type: "Utility" }, "Governmental Entity/Utility"],
      [{ is_verified: 1, entity_owner_type: "Private" }, "Identified"],
      [{ is_verified: 1, entity_owner_type: null }, "Identified"],
    ];

    for (const [parcel, expectedClass] of cases) {
      assert.equal(classifyOwnership(parcel), expectedClass);
      assert.equal(evalExpr(expr, parcel), OWNERSHIP_CLASS_COLORS[expectedClass]);
    }
  });
});

describe("ownership — query planning & Land Bank rules", () => {
  it("escapes single quotes in owner names", () => {
    assert.equal(escapeSql("O'Reilly's LLC"), "O''Reilly''s LLC");
    const plan = planOwnershipQueries({ ownerFilter: "O'Reilly's LLC" });
    assert.deepEqual(plan.wheres, ["entity_owner = 'O''Reilly''s LLC'"]);
    assert.equal(plan.hasLandBank, false);
  });

  it("splits an identified parcel's cluster into two indexed queries instead of an OR scan", () => {
    const plan = planOwnershipQueries({ cluster: 441, selectedOwner: "DTE Energy" });
    assert.deepEqual(plan.wheres, [
      "entity_owner = 'DTE Energy'",
      "entity_cluster = 441 AND is_verified = 0",
    ]);
    assert.equal(plan.hasLandBank, false);
  });

  it("pulls out the Land Bank for count-only handling while preserving cluster possible-additional queries", () => {
    const ownerOnly = planOwnershipQueries({ ownerFilter: LAND_BANK });
    assert.equal(ownerOnly.hasLandBank, true);
    assert.deepEqual(ownerOnly.wheres, []);

    const clusterPlan = planOwnershipQueries({ cluster: 99, selectedOwner: LAND_BANK });
    assert.equal(clusterPlan.hasLandBank, true);
    assert.deepEqual(clusterPlan.wheres, ["entity_cluster = 99 AND is_verified = 0"]);
  });

  it("queries the whole cluster for an unidentified parcel", () => {
    const plan = planOwnershipQueries({ cluster: 77, selectedOwner: null });
    assert.deepEqual(plan.wheres, ["entity_cluster = 77"]);
    assert.equal(plan.hasLandBank, false);
  });
});

describe("ownership — sorting, merging, counts, ranking, and map selection", () => {
  it("sorts numerically by address without mutating input and deduplicates merged lists", () => {
    const input = [
      { parcel_id: "b", address: "100 WOODWARD" },
      { parcel_id: "a", address: "2 WOODWARD" },
      { parcel_id: "c", address: "20 WOODWARD" },
    ];
    const sorted = sortByAddress(input);
    assert.deepEqual(
      sorted.map((p) => p.parcel_id),
      ["a", "c", "b"]
    );
    assert.equal(input[0].parcel_id, "b"); // original untouched

    const merged = mergeParcelLists([
      [{ parcel_id: "1", address: "2 MAIN" }],
      [
        { parcel_id: "1", address: "2 MAIN" },
        { parcel_id: "2", address: "1 MAIN" },
      ],
    ]);
    assert.deepEqual(
      merged.map((p) => p.parcel_id),
      ["2", "1"]
    );
  });

  it("merges Land Bank viewport rows, filters rows/suggestions, and formats mailing addresses", () => {
    const merged = mergeWithLandBankRows(
      [{ parcel_id: "p1", address: "20 OAK" }],
      { count: 57000 },
      [
        { parcel_id: "p1", address: "20 OAK" },
        { parcel_id: "p2", address: "5 OAK" },
      ]
    );
    assert.deepEqual(
      merged.map((p) => p.parcel_id),
      ["p2", "p1"]
    );
    assert.equal(filterParcelRows(merged, "5 oak").length, 1);
    assert.equal(filterParcelRows(merged, "P1").length, 1);

    const owners = [
      { entity_owner: "Bedrock", n: 100 },
      { entity_owner: "City of Detroit", n: 500 },
    ];
    assert.deepEqual(filterOwnerSuggestions(owners, "b"), []);
    assert.deepEqual(
      filterOwnerSuggestions(owners, "bed").map((o) => o.entity_owner),
      ["Bedrock"]
    );

    assert.equal(
      formatMailingAddress({
        taxpayer_address: "2 WOODWARD",
        taxpayer_city: "DETROIT",
        taxpayer_state: "MI",
        taxpayer_zip_code: "48226",
      }),
      "2 WOODWARD DETROIT, MI 48226"
    );
  });

  it("computes counts, ranks potential owners largest-first, and derives map selection state", () => {
    const parcels = [
      { parcel_id: "1", is_verified: 1, entity_owner: "Alpha", lng: -83.05, lat: 42.33 },
      { parcel_id: "2", is_verified: 1, entity_owner: "Beta", lng: -83.05, lat: 42.33 },
      { parcel_id: "3", is_verified: 1, entity_owner: "Beta", lng: -83.05, lat: 42.33 },
      { parcel_id: "4", is_verified: 0, entity_owner: null, lng: -83.05, lat: 42.33 },
    ];

    assert.deepEqual(computeOwnershipCounts(parcels, { count: 10 }), {
      listedIdentified: 3,
      identifiedCount: 13,
      possibleCount: 1,
      shownCount: 14,
    });
    assert.deepEqual(rankPotentialOwners(parcels), ["Beta", "Alpha"]);

    const selState = computeMapSelectionState({
      ownerFilter: "",
      selected: parcels[1],
      selectedOwner: "Beta",
      parcels,
    });
    assert.equal(selState.shownOwner, "Beta");
    assert.equal(selState.selectedId, "2");
    assert.deepEqual(selState.possibleIds, ["4"]);

    const geo = buildFilteredDotsGeoJSON(parcels);
    assert.equal(geo.type, "FeatureCollection");
    assert.equal(geo.features.length, 4);
    assert.deepEqual(geo.features[0].geometry.coordinates, [-83.05, 42.33]);
  });

  it("round-trips cached owners safely through an injected storage adapter", () => {
    const store = new Map();
    const fakeStorage = {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
    };
    assert.equal(loadCachedOwners(fakeStorage), null);
    saveCachedOwners([{ entity_owner: "DTE", n: 42 }], fakeStorage);
    assert.deepEqual(loadCachedOwners(fakeStorage), [{ entity_owner: "DTE", n: 42 }]);
  });
});

describe("createOwnershipClient — injectable ArcGIS query adapter", () => {
  it("fetches single-parcel owner with escaped SQL and token forwarding", async () => {
    const calls = [];
    const client = createOwnershipClient({
      getToken: () => "staff-token",
      queryFeaturesImpl: async (args) => {
        calls.push(args);
        return {
          features: [
            { attributes: { parcel_id: "01004068-85", entity_owner: "City", is_verified: 1 } },
          ],
        };
      },
    });

    const rec = await client.fetchParcelOwner("01004068-85");
    assert.equal(rec.entity_owner, "City");
    assert.equal(calls[0].url, OWNERSHIP_LAYER_URL);
    assert.equal(calls[0].authentication, "staff-token");
    assert.equal(calls[0].where, "parcel_id = '01004068-85'");
  });

  it("paginates 10k parcel chunks, fetches 2-page owner directory, and POST-batches PRE %", async () => {
    const calls = [];
    const client = createOwnershipClient({
      getToken: "tok",
      parcelLayerUrl: "https://parcels.test/0",
      queryFeaturesImpl: async (args) => {
        calls.push(args);
        if (args.url === "https://parcels.test/0") {
          return {
            features: [{ attributes: { parcel_id: "p1", pct_pre_claimed: 100 } }],
          };
        }
        if (args.groupByFieldsForStatistics) {
          if (args.resultOffset === 0) {
            return {
              features: [{ attributes: { entity_owner: "Small", n: 3 } }],
              exceededTransferLimit: true,
            };
          }
          return {
            features: [{ attributes: { entity_owner: "Large", n: 50 } }],
            exceededTransferLimit: false,
          };
        }
        if (args.resultOffset === 0) {
          return {
            features: [
              { attributes: { parcel_id: "2", address: "10 MAIN" }, centroid: { x: -83, y: 42 } },
            ],
            exceededTransferLimit: true,
          };
        }
        return {
          features: [
            { attributes: { parcel_id: "1", address: "2 MAIN" }, centroid: { x: -83, y: 42 } },
            // No centroid -> skipped safely
            { attributes: { parcel_id: "bad", address: "3 MAIN" } },
          ],
          exceededTransferLimit: false,
        };
      },
    });

    const parcels = await client.fetchParcelsByWhere("entity_cluster = 1");
    assert.deepEqual(
      parcels.map((p) => p.parcel_id),
      ["1", "2"]
    );

    const directory = await client.fetchIdentifiedOwnersDirectory();
    assert.deepEqual(
      directory.map((d) => d.entity_owner),
      ["Large", "Small"]
    );

    // 3 IDs with batchSize=2 -> 2 POST batches; missing IDs default to 0
    const pre = await client.fetchPrePercentages(["p1", "p2", "p3"], 2);
    assert.deepEqual(pre, { p1: 100, p2: 0, p3: 0 });
    const preCalls = calls.filter((c) => c.url === "https://parcels.test/0");
    assert.equal(preCalls.length, 2);
    assert.equal(preCalls[0].httpMethod, "POST");
  });
});
