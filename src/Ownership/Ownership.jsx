import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Box,
  Button,
  Callout,
  Card,
  DataList,
  Flex,
  Grid,
  SegmentedControl,
  Spinner,
  Text,
  TextField,
} from "@radix-ui/themes";
import { ChevronDownIcon, GlobeIcon } from "@radix-ui/react-icons";
import { queryFeatures } from "@esri/arcgis-rest-feature-service";
import { useAuth } from "../contexts/AuthContext";
import useGeocoder from "../hooks/useGeocoder";
import useBaseFeature from "../hooks/useBaseFeature";
import CardLink, { DataSource } from "../components/CardLink";
import layers from "../data/layers";
import {
  FILL_OPACITY,
  LIST_PAGE,
  OWNER_COLOR,
  OWNERSHIP_CLASS_LIST,
  OWNERSHIP_ITEM_URL,
  POSSIBLE_COLOR,
  SELECTED_COLOR,
  computeOwnershipCounts,
  createOwnershipClient,
  filterOwnerSuggestions,
  filterParcelRows,
  formatMailingAddress,
  isIdentifiedParcel,
  loadCachedOwners,
  mergeWithLandBankRows,
  planOwnershipQueries,
  rankPotentialOwners,
  saveCachedOwners,
} from "../lib/ownership.mjs";
import {
  boundsOf,
  fitOwnershipParcels,
  mountOwnershipMap,
  readLandBankInView,
  setOwnershipDots,
  syncOwnershipBasemap,
  syncOwnershipMapHover,
  syncOwnershipMapSelection,
} from "./ownershipMap";

// Selection colors shown as a swatch beside sidebar text (the map legend holds the 6 classes)
const SWATCH = {
  owner: { background: OWNER_COLOR, opacity: 0.7 },
  selected: { border: `2px solid ${SELECTED_COLOR}`, background: "rgba(0, 183, 255, 0.2)" },
  selectedIdentified: { border: `2px solid ${SELECTED_COLOR}`, background: "rgba(230, 0, 126, 0.7)" },
  selectedPossible: { border: `2px solid ${SELECTED_COLOR}`, background: "rgba(124, 58, 237, 0.25)" },
  possible: { border: `2px dashed ${POSSIBLE_COLOR}`, background: "rgba(124, 58, 237, 0.25)" },
};

const Swatch = ({ type, children }) => (
  <span className="inline-flex items-center gap-1.5">
    <span className="h-2.5 w-2.5 shrink-0" style={SWATCH[type]} />
    {children}
  </span>
);

const num = (loading, n) => (loading ? "…" : n.toLocaleString());

const Heading = ({ title, sub }) => (
  <Box>
    <Text as="div" size="3" weight="medium">{title}</Text>
    {sub != null && <Text as="div" size="1" color="gray">{sub}</Text>}
  </Box>
);

const Rows = ({ rows }) => (
  <DataList.Root size="1">
    {rows.filter(Boolean).map(([label, value, swatch]) => (
      <DataList.Item key={label}>
        <DataList.Label>
          {swatch ? <Swatch type={swatch}>{label}</Swatch> : label}
        </DataList.Label>
        <DataList.Value>{value || "—"}</DataList.Value>
      </DataList.Item>
    ))}
  </DataList.Root>
);

const ParcelRow = ({ p, pre, active, onClick, onHover }) => (
  <button
    className={`flex w-full justify-between gap-2 px-2 py-1 text-left text-sm hover:bg-gray-100 ${active ? "bg-sky-100" : ""}`}
    onClick={onClick}
    onMouseEnter={() => onHover(p.parcel_id)}
    onMouseLeave={() => onHover(null)}
    onFocus={() => onHover(p.parcel_id)}
    onBlur={() => onHover(null)}
  >
    <span>{p.address || p.parcel_id}</span>
    <span className="flex items-center gap-2">
      {pre > 0 && (
        <span
          className="rounded bg-green-100 px-1 text-xs text-green-800"
          title={`Principal residence exemption (PRE) claimed: ${pre}%`}
        >
          PRE{pre < 100 ? ` ${pre}%` : ""}
        </span>
      )}
      {!isIdentifiedParcel(p) && <span className="text-xs text-gray-600">possible additional</span>}
    </span>
  </button>
);

const Ownership = () => {
  const { token } = useAuth();
  const [satellite, setSatellite] = useState(false);
  const [zoomedOut, setZoomedOut] = useState(true);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const mapDiv = useRef(null);
  const [map, setMap] = useState(null);

  const client = useMemo(
    () =>
      createOwnershipClient({
        queryFeaturesImpl: queryFeatures,
        getToken: () => tokenRef.current,
        parcelLayerUrl: layers.parcel.endpoint,
      }),
    []
  );

  const [selected, setSelected] = useState(null);
  const [live, setLive] = useState(null);
  const [ownerFilter, setOwnerFilter] = useState("");
  const [parcels, setParcels] = useState([]);
  const [listLimit, setListLimit] = useState(LIST_PAGE);
  const [listFilter, setListFilter] = useState("");
  const [loadingParcels, setLoadingParcels] = useState(false);
  const [landBank, setLandBank] = useState(null);
  const [landBankRows, setLandBankRows] = useState(null);
  const [pre, setPre] = useState({});
  const [hoverId, setHoverId] = useState(null);

  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [owners, setOwners] = useState(null);
  const [ownersError, setOwnersError] = useState(false);
  const [active, setActive] = useState(null);
  const [searched, setSearched] = useState("");
  const [failed, setFailed] = useState(null);
  const [attempt, setAttempt] = useState(0);

  const flyOnLoad = useRef(null);
  const fitOnLoad = useRef(false);
  const ownerRef = useRef("");
  ownerRef.current = ownerFilter;
  const paramsApplied = useRef(false);
  const ownersRequested = useRef(false);

  const { data: selectedFeature, refetch: loadSelected } = useBaseFeature(null, "parcel");
  const { feature: geocoded, changeAddress, loading: geocoding, error: geocodeError } = useGeocoder();
  const [params, setParams] = useSearchParams();

  const rows = useMemo(
    () => mergeWithLandBankRows(parcels, landBank, landBankRows),
    [parcels, landBank, landBankRows]
  );
  const listed = useMemo(() => filterParcelRows(rows, listFilter), [rows, listFilter]);
  const suggestions = useMemo(() => filterOwnerSuggestions(owners, search), [owners, search]);

  const listOpen = searchOpen && search.trim().length >= 2;
  const options = [{ address: true }, ...suggestions];
  const activeIndex = Math.min(
    active ?? (/^\d/.test(search.trim()) || !suggestions.length ? 0 : 1),
    options.length - 1
  );

  useEffect(() => {
    if (listOpen) {
      document.getElementById(`ownership-option-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
    }
  }, [listOpen, activeIndex]);

  const cluster =
    live?.parcel_id === selected?.parcel_id && live?.entity_cluster != null
      ? Number(live.entity_cluster)
      : null;
  const selectedOwner = cluster != null && isIdentifiedParcel(live) ? live.entity_owner : null;
  const queryPlan = useMemo(
    () => planOwnershipQueries({ ownerFilter, cluster, selectedOwner }),
    [ownerFilter, cluster, selectedOwner]
  );

  const retry = () => {
    setFailed(null);
    setAttempt((a) => a + 1);
  };

  const showOwner = (name) => {
    fitOnLoad.current = true;
    setOwnerFilter(name);
    setSelected(null);
    setSearch(name);
    setSearchOpen(false);
  };

  const goToParcel = (pid) => {
    setOwnerFilter("");
    flyOnLoad.current = pid;
    setSelected({ parcel_id: pid });
  };

  const findAddress = () => {
    const q = search.trim();
    if (!q) return;
    setSearchOpen(false);
    setSearched(q);
    changeAddress(q);
  };

  const choose = (o) => (o.address ? findAddress() : showOwner(o.entity_owner));

  const reset = () => {
    setSelected(null);
    setOwnerFilter("");
    setSearch("");
    setFailed(null);
  };

  // Mount MapLibre map + ownership overlays once authenticated
  useEffect(() => {
    if (!token) return;
    const instance = mountOwnershipMap({
      container: mapDiv.current,
      tokenRef,
      onLoad: setMap,
      onZoomedOutChange: setZoomedOut,
      onPickFeature: (f) => {
        if (f.properties.entity_owner !== ownerRef.current) setOwnerFilter("");
        if (f.layer.id === "filtered-dots") flyOnLoad.current = f.properties.parcel_id;
        setSelected(f.properties);
      },
    });
    return () => {
      setMap(null);
      instance.destroy();
    };
  }, [token]);

  useEffect(() => {
    if (!map) return;
    syncOwnershipBasemap(map, satellite);
  }, [map, satellite]);

  // Fetch live owner + cluster for the selected parcel (tile cluster IDs rotate daily)
  useEffect(() => {
    if (!selected?.parcel_id) return setLive(null);
    loadSelected(selected.parcel_id, "parcel");
    setFailed(null);
    let cancelled = false;
    client
      .fetchParcelOwner(selected.parcel_id)
      .then((attrs) => !cancelled && setLive(attrs))
      .catch(() => !cancelled && setFailed("Couldn't load this parcel's owner."));
    return () => {
      cancelled = true;
    };
  }, [selected?.parcel_id, attempt, client, loadSelected]);

  useEffect(() => {
    const pid = geocoded?.attributes?.parcel_id;
    if (map && pid) goToParcel(pid);
  }, [map, geocoded]);

  useEffect(() => {
    const pid = selectedFeature?.properties?.parcel_id;
    if (!map || !pid || flyOnLoad.current !== pid) return;
    flyOnLoad.current = null;
    map.fitBounds(boundsOf(selectedFeature.geometry), { padding: 120, maxZoom: 17 });
  }, [map, selectedFeature]);

  // Two-way URL synchronization (?owner=, ?parcel=)
  const urlOwner = params.get("owner") ?? "";
  const urlParcel = params.get("parcel") ?? "";
  useEffect(() => {
    if (!map) return;
    paramsApplied.current = true;
    if (urlOwner !== ownerFilter) {
      fitOnLoad.current = !!urlOwner && !urlParcel;
      setOwnerFilter(urlOwner);
      setSearch(urlOwner);
    }
    if (urlParcel !== (selected?.parcel_id ?? "")) {
      flyOnLoad.current = urlParcel || null;
      setSelected(urlParcel ? { parcel_id: urlParcel } : null);
    }
    if (!urlOwner && !urlParcel) setSearch("");
  }, [map, urlOwner, urlParcel]);

  useEffect(() => {
    if (!paramsApplied.current) return;
    const pid = selected?.parcel_id ?? "";
    if (ownerFilter === urlOwner && pid === urlParcel) return;
    setParams({ ...(ownerFilter && { owner: ownerFilter }), ...(pid && { parcel: pid }) });
  }, [ownerFilter, selected?.parcel_id]);

  // Apply declarative selection/hover states to MapLibre
  useEffect(() => {
    if (!map) return;
    syncOwnershipMapSelection(map, { ownerFilter, selected, selectedOwner, parcels });
  }, [map, ownerFilter, selected, selectedOwner, parcels]);

  useEffect(() => {
    if (!map) return;
    syncOwnershipMapHover(map, hoverId);
  }, [map, hoverId]);

  // Identified owner directory (cached in localStorage, refreshed once map settles or search opens)
  useEffect(() => {
    if (!map || ownersRequested.current) return;
    if (!owners) {
      const cached = loadCachedOwners();
      if (cached) setOwners(cached);
    }
    const load = () => {
      if (ownersRequested.current) return;
      ownersRequested.current = true;
      client
        .fetchIdentifiedOwnersDirectory()
        .then((list) => {
          setOwners(list);
          setOwnersError(false);
          saveCachedOwners(list);
        })
        .catch(() => {
          setOwnersError(true);
          ownersRequested.current = false;
        });
    };
    if (searchOpen) load();
    else map.once("idle", load);
    return () => map.off("idle", load);
  }, [map, searchOpen, client]);

  // Load owner or cluster parcels + Land Bank count
  useEffect(() => {
    if (!map) return;
    setFailed(null);
    setOwnershipDots(map, []);
    setParcels([]);
    setLandBank(null);
    setListLimit(LIST_PAGE);
    setListFilter("");
    if (!queryPlan.all.length) return;

    let cancelled = false;
    if (queryPlan.hasLandBank) {
      setLandBank({ count: null });
      client
        .fetchLandBankCount()
        .then((count) => !cancelled && setLandBank({ count }))
        .catch(() => !cancelled && setFailed("Couldn't count the Land Bank's properties."));
    }

    const fit = (list) => {
      if (!fitOnLoad.current) return;
      fitOnLoad.current = false;
      fitOwnershipParcels(map, list, queryPlan.hasLandBank);
    };

    if (!queryPlan.wheres.length) {
      fit([]);
      return () => {
        cancelled = true;
      };
    }

    setLoadingParcels(true);
    client
      .fetchOwnershipParcels(queryPlan.wheres)
      .then((list) => {
        if (cancelled) return;
        setParcels(list);
        fit(list);
        setOwnershipDots(map, list);
      })
      .catch(() => !cancelled && setFailed("Couldn't load the properties."))
      .finally(() => !cancelled && setLoadingParcels(false));

    return () => {
      cancelled = true;
      setLoadingParcels(false);
    };
  }, [map, queryPlan.listKey, attempt, client]);

  // While the Land Bank is shown, list its parcels in view from loaded tiles on map idle
  useEffect(() => {
    if (!map || !landBank) return setLandBankRows(null);
    const update = () => {
      const next = readLandBankInView(map);
      setLandBankRows((old) =>
        old?.map((p) => p.parcel_id).join() === next?.map((p) => p.parcel_id).join() ? old : next
      );
    };
    update();
    map.on("idle", update);
    return () => map.off("idle", update);
  }, [map, !!landBank]);

  // Batch-load PRE % for visible sidebar rows
  const shownIds = listed.slice(0, listLimit).map((p) => p.parcel_id);
  useEffect(() => {
    const missing = shownIds.filter((id) => !(id in pre));
    if (!missing.length) return;
    let cancelled = false;
    client
      .fetchPrePercentages(missing)
      .then((found) => !cancelled && setPre((old) => ({ ...old, ...found })))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [shownIds.join("|"), client]);

  const { identifiedCount, possibleCount, shownCount } = computeOwnershipCounts(parcels, landBank);
  const countLoading = loadingParcels || landBank?.count === null;
  const identified = !!selectedOwner;
  const selectedRecord =
    selected && selectedFeature?.properties?.parcel_id === selected.parcel_id
      ? selectedFeature.properties
      : null;
  const potentialOwners = useMemo(() => rankPotentialOwners(parcels), [parcels]);

  const focusParcel = (p) => {
    setSelected({ parcel_id: p.parcel_id, is_verified: p.is_verified, entity_owner: p.entity_owner });
    map.flyTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 17), duration: 600 });
    if (window.matchMedia("(max-width: 639px)").matches) {
      mapDiv.current.scrollIntoView({ behavior: "smooth" });
    }
  };

  const addressNote =
    searched && search.trim() === searched
      ? geocoding
        ? `Finding “${searched}”…`
        : geocodeError
          ? `No address found for “${searched}”.`
          : geocoded && !geocoded.attributes?.parcel_id
            ? `“${searched}” isn't on a parcel.`
            : null
      : null;

  return (
    <Grid
      columns={{ initial: "1fr", sm: "1fr 3fr" }}
      gap="4"
      p={{ initial: "2", sm: "2", lg: "4" }}
      className="ownership-tool"
    >
      <Box className="relative overflow-hidden sm:h-[80vh] sm:min-h-[400px] sm:min-w-80">
        <Flex direction="column" gap="3" className="h-full">
          <Flex direction="column" gap="3" className="shrink-0">
            <h1 className="text-xl font-bold text-[#004445]">Ownership</h1>

            <Box className="relative">
              <TextField.Root
                placeholder="Search an address or owner…"
                aria-label="Search an address or owner"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={listOpen}
                aria-controls="ownership-options"
                aria-activedescendant={listOpen ? `ownership-option-${activeIndex}` : undefined}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSearchOpen(true);
                  setActive(null);
                }}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => setSearchOpen(false)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    setSearchOpen(true);
                    const step = e.key === "ArrowDown" ? 1 : -1;
                    setActive((activeIndex + step + options.length) % options.length);
                  }
                  if (e.key === "Enter") {
                    e.preventDefault();
                    listOpen ? choose(options[activeIndex]) : findAddress();
                  }
                  if (e.key === "Escape") setSearchOpen(false);
                }}
              />
              {listOpen && (
                <div
                  id="ownership-options"
                  role="listbox"
                  aria-label="Address or owner"
                  className="absolute left-0 right-0 top-full z-10 mt-1 flex max-h-80 flex-col overflow-y-auto rounded border border-gray-200 bg-white py-1 shadow-md"
                >
                  {options.map((o, i) => (
                    <Box key={o.address ? "address" : o.entity_owner}>
                      {i === 1 && (
                        <Text
                          as="div"
                          size="1"
                          color="gray"
                          className="border-t border-gray-100 px-2 pb-0.5 pt-1.5"
                          role="presentation"
                        >
                          Identified owners
                        </Text>
                      )}
                      <div
                        id={`ownership-option-${i}`}
                        role="option"
                        aria-selected={i === activeIndex}
                        className={`flex cursor-pointer justify-between gap-2 px-2 py-1 text-sm ${
                          i === activeIndex ? "bg-gray-100" : ""
                        }`}
                        onMouseEnter={() => setActive(i)}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          choose(o);
                        }}
                      >
                        {o.address ? (
                          <span>Find address “{search.trim()}”</span>
                        ) : (
                          <>
                            <span>{o.entity_owner}</span>
                            <span className="tabular-nums text-gray-600">{o.n.toLocaleString()}</span>
                          </>
                        )}
                      </div>
                    </Box>
                  ))}
                  {suggestions.length === 0 && (
                    <Text
                      as="div"
                      size="1"
                      color="gray"
                      className="border-t border-gray-100 px-2 pt-1.5"
                      role="presentation"
                    >
                      {ownersError
                        ? "Couldn't load owner names. Close and reopen the search to try again."
                        : !owners
                          ? "Loading owner names…"
                          : "No matching identified owners"}
                    </Text>
                  )}
                </div>
              )}
            </Box>

            {!selected && !ownerFilter && (
              <Flex direction="column" gap="2">
                <Text size="2" color="gray">
                  Search for an address or an owner, or zoom in and click a parcel to see its identified owner and
                  everything they own.
                </Text>
                <Text size="1" color="gray">
                  Possible additional properties aren't identified yet, but share an ownership cluster with an owner's
                  identified ones.
                </Text>
              </Flex>
            )}

            {ownerFilter && (
              <Card>
                <Heading
                  title={ownerFilter}
                  sub={
                    !countLoading && !failed && shownCount === 0 ? (
                      "No identified properties under this exact name. Search for the owner to pick it from the list."
                    ) : (
                      <Swatch type="owner">Identified owner · {num(countLoading, shownCount)} properties</Swatch>
                    )
                  }
                />
                {landBank?.count === null && (
                  <Text as="div" size="1" color="gray" mt="1">
                    Counting the Land Bank's properties can take about 10 seconds.
                  </Text>
                )}
                <Flex justify="end" align="center" gap="3" mt="2">
                  <DataSource url={OWNERSHIP_ITEM_URL} />
                </Flex>
              </Card>
            )}

            {selected && (
              <Card>
                <Flex direction="column" gap="3">
                  <Heading
                    title={
                      <Swatch
                        type={
                          cluster == null
                            ? "selected"
                            : identified
                              ? "selectedIdentified"
                              : "selectedPossible"
                        }
                      >
                        {selectedRecord?.address ?? "…"}
                      </Swatch>
                    }
                    sub={selected.parcel_id}
                  />
                  <Box className="rounded bg-gray-50 px-3 py-2">
                    <Text as="div" size="1" color="gray">Identified owner</Text>
                    {cluster == null ? (
                      <Text as="div" size="4" color="gray">…</Text>
                    ) : identified ? (
                      <button
                        className="text-left text-[#004445] underline decoration-[#004445]/30 underline-offset-4 hover:decoration-[#004445]"
                        onClick={() => showOwner(selectedOwner)}
                      >
                        <Text size="5" weight="bold">{selectedOwner}</Text>
                      </button>
                    ) : (
                      <Text as="div" size="5" weight="bold" className="text-gray-600">Not identified</Text>
                    )}
                  </Box>
                  <Rows
                    rows={[
                      identified && ["Owner type", live?.entity_owner_type],
                      identified && !ownerFilter && ["Identified properties", num(countLoading, identifiedCount), "owner"],
                      identified && !ownerFilter && ["Possible additional", num(loadingParcels, possibleCount), "possible"],
                      cluster != null &&
                        !identified && ["Possible additional", num(loadingParcels, Math.max(parcels.length - 1, 0)), "possible"],
                      !identified &&
                        potentialOwners.length > 0 && [
                          "Potential owners",
                          <Flex direction="column" align="start">
                            {potentialOwners.map((name) => (
                              <button
                                key={name}
                                className="text-left underline-offset-2 hover:underline"
                                onClick={() => showOwner(name)}
                              >
                                {name}
                              </button>
                            ))}
                          </Flex>,
                        ],
                      ["Taxpayer", selectedRecord ? selectedRecord.taxpayer_1 : "…"],
                      ["Taxpayer address", selectedRecord ? formatMailingAddress(selectedRecord) : "…"],
                    ]}
                  />
                  <Flex justify="end" align="center" gap="3">
                    <CardLink
                      text="open in map"
                      url={`/map?layer=parcel&id=${encodeURIComponent(selected.parcel_id)}`}
                      icon={<GlobeIcon />}
                    />
                    <DataSource url={OWNERSHIP_ITEM_URL} />
                  </Flex>
                </Flex>
              </Card>
            )}

            {(selected || ownerFilter) && (
              <Flex gap="2" wrap="wrap">
                {!countLoading && shownCount > 1 && (
                  <Button
                    size="1"
                    variant="outline"
                    onClick={() => fitOwnershipParcels(map, parcels, !!landBank)}
                  >
                    Zoom to all {shownCount.toLocaleString()} properties
                  </Button>
                )}
                <Button size="1" variant="outline" color="gray" onClick={reset}>
                  Clear selection
                </Button>
              </Flex>
            )}

            <Flex direction="column" gap="2" aria-live="polite">
              {addressNote && <Text size="2" color="gray">{addressNote}</Text>}
              {failed && (
                <Callout.Root size="1" color="red" role="alert">
                  <Flex align="center" justify="between" gap="3">
                    <Callout.Text>{failed}</Callout.Text>
                    <Button size="1" variant="soft" color="red" onClick={retry}>
                      Retry
                    </Button>
                  </Flex>
                </Callout.Root>
              )}
              {loadingParcels && (
                <Flex align="center" gap="2" py="2">
                  <Spinner />
                  <Text size="2" color="gray">Loading properties…</Text>
                </Flex>
              )}
              {landBank && !landBankRows && (
                <Text size="1" color="gray">
                  The Land Bank's identified properties are too many to list. Zoom in to list the ones in view.
                </Text>
              )}
            </Flex>
          </Flex>

          {(rows.length > 1 || (landBank && landBankRows)) && (
            <Flex direction="column" gap="2" className="min-h-0">
              <Text size="2" weight="medium">
                {!landBank
                  ? "Properties"
                  : parcels.length
                    ? "Possible additional, and Land Bank properties in view"
                    : "Land Bank properties in view"}{" "}
                ({listFilter.trim() ? `${listed.length.toLocaleString()} of ` : ""}
                {rows.length.toLocaleString()})
              </Text>
              {shownIds.some((id) => pre[id] > 0) && (
                <Text size="1" color="gray">
                  PRE: a principal residence exemption is claimed on the property.
                </Text>
              )}
              <TextField.Root
                size="1"
                placeholder="Filter by address or parcel id…"
                value={listFilter}
                onChange={(e) => {
                  setListFilter(e.target.value);
                  setListLimit(LIST_PAGE);
                }}
              />
              {listed.length === 0 ? (
                <Text size="1" color="gray">No properties match.</Text>
              ) : (
                <Box className="max-h-[50vh] min-h-0 overflow-y-auto rounded border border-gray-200 sm:max-h-none">
                  {listed.slice(0, listLimit).map((p) => (
                    <ParcelRow
                      key={p.parcel_id}
                      p={p}
                      pre={pre[p.parcel_id]}
                      active={p.parcel_id === selected?.parcel_id}
                      onClick={() => focusParcel(p)}
                      onHover={setHoverId}
                    />
                  ))}
                  {listed.length > listLimit && (
                    <button
                      className="w-full px-2 py-1 text-sm text-gray-600 hover:bg-gray-100"
                      onClick={() => setListLimit((n) => n + LIST_PAGE)}
                    >
                      Show {Math.min(LIST_PAGE, listed.length - listLimit).toLocaleString()} more
                    </button>
                  )}
                </Box>
              )}
            </Flex>
          )}
        </Flex>
      </Box>

      <Box className="relative h-[70vh] min-h-[400px] sm:h-[80vh]">
        <div ref={mapDiv} className="h-full" />
        {zoomedOut && (
          <Box className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2">
            <Text size="1" className="whitespace-nowrap rounded-full bg-white px-3 py-1 shadow-md">
              Zoom in to see who owns each parcel
            </Text>
          </Box>
        )}
        <Box style={{ position: "absolute", top: 12, right: 12 }}>
          <SegmentedControl.Root
            size="1"
            value={satellite ? "satellite" : "streets"}
            onValueChange={(v) => setSatellite(v === "satellite")}
            className="bg-white shadow"
          >
            <SegmentedControl.Item value="streets">Streets</SegmentedControl.Item>
            <SegmentedControl.Item value="satellite">Satellite</SegmentedControl.Item>
          </SegmentedControl.Root>
        </Box>
        <Card size="1" style={{ position: "absolute", bottom: 12, left: 12 }}>
          <details open className="group">
            <summary className="flex cursor-pointer select-none list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
              <Text size="1" weight="medium" color="gray">Legend</Text>
              <ChevronDownIcon className="text-gray-500 transition-transform group-open:rotate-180" />
            </summary>
            <Flex direction="column" gap="1" mt="2">
              {OWNERSHIP_CLASS_LIST.map(([label, c]) => (
                <Flex key={label} gap="2" align="center">
                  <Box
                    width="12px"
                    height="12px"
                    style={{
                      background: c.replace("rgb(", "rgba(").replace(")", `, ${FILL_OPACITY})`),
                      border: "1px solid #8a8a8a",
                    }}
                  />
                  <Text size="1">{label}</Text>
                </Flex>
              ))}
            </Flex>
          </details>
        </Card>
      </Box>
    </Grid>
  );
};

export default Ownership;
