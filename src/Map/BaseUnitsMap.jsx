import { useEffect, useState, useRef, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import layers from "../data/layers";
import useBaseFeature from "../hooks/useBaseFeature";
import useGeocoder from "../hooks/useGeocoder";
import { formatBaseUnitTitle } from "../lib/baseUnits.mjs";
import { resolveMapGeocodeResult } from "../lib/geocoder.mjs";
import ApproximateLocationBanner from "./ApproximateLocationBanner";
import FeatureTable, { FeatureActions } from "./FeatureTable";
import LinkedAddresses from "./LinkedAddresses";
import LinkedBuildings from "./LinkedBuildings";
import RelatedLinks from "./RelatedLinks";
import MapComponent from "./Map";
import MapGeocoder from "./MapGeocoder";
import Mapillary from "./Mapillary";
import { useAuth } from "../contexts/AuthContext";
import ResizeHandle from "./ResizeHandle";
import MobileMapControls from "./MobileMapControls";
import MobileBottomSheet from "./MobileBottomSheet";
import DesktopMapToolbar from "./DesktopMapToolbar";
import MapSidebarEmpty from "./MapSidebarEmpty";

const RECENT_STORAGE_KEY = "baseUnitsRecentFeatures";
const MAX_RECENT = 6;

const loadRecent = () => {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
};

const useIsDesktop = () => {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(min-width: 768px)").matches
      : true
  );

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const onChange = (e) => setIsDesktop(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return isDesktop;
};

const BaseUnitsMap = () => {
  const [params, setParams] = useSearchParams();
  const containerRef = useRef(null);
  const splitContainerRef = useRef(null);
  const mapCenterRef = useRef(null);
  const isDesktop = useIsDesktop();

  // Imperative 60fps camera pose pub/sub between Mapillary and MapLibre (avoids React re-renders)
  const cameraPoseBusRef = useRef(null);
  if (!cameraPoseBusRef.current) {
    const listeners = new Set();
    cameraPoseBusRef.current = {
      current: null,
      subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      emit(pose) {
        this.current = pose;
        listeners.forEach((fn) => fn(pose));
      },
    };
  }

  // Column width state (persisted to localStorage)
  const [leftColumnWidth, setLeftColumnWidth] = useState(() => {
    const saved = localStorage.getItem("mapLayoutLeftWidth");
    const parsed = saved ? parseFloat(saved) : 30;
    return Number.isFinite(parsed) ? Math.min(55, Math.max(22, parsed)) : 30;
  });

  // Persist column width to localStorage
  useEffect(() => {
    localStorage.setItem("mapLayoutLeftWidth", leftColumnWidth.toString());
  }, [leftColumnWidth]);

  // Street View split ratio (persisted to localStorage)
  const [svSplitPercent, setSvSplitPercent] = useState(() => {
    const saved = localStorage.getItem("mapLayoutSvSplit");
    const parsed = saved ? parseFloat(saved) : 48;
    return Number.isFinite(parsed) ? Math.min(75, Math.max(25, parsed)) : 48;
  });

  useEffect(() => {
    localStorage.setItem("mapLayoutSvSplit", svSplitPercent.toString());
  }, [svSplitPercent]);

  // Recent lookups (persisted to localStorage)
  const [recentFeatures, setRecentFeatures] = useState(loadRecent);

  // main pieces of state
  // the currently selected layer
  const [layer, setLayer] = useState(
    params?.get("layer") || params?.get("type") || "parcel"
  );

  // mobile bottom sheet snap state ("collapsed" | "half" | "full")
  const [sheetSnap, setSheetSnap] = useState(() =>
    params?.get("id") ? "half" : "collapsed"
  );

  // streetview state
  let [streetview, setStreetview] = useState(params?.get("streetview") === "true");
  const [svLayout, setSvLayout] = useState(() => {
    const saved = localStorage.getItem("mapLayoutSvOrientation");
    return saved === "horizontal" ? "horizontal" : "vertical";
  });
  useEffect(() => {
    localStorage.setItem("mapLayoutSvOrientation", svLayout);
  }, [svLayout]);
  let targetStreetviewDate = params?.get("streetviewdate") || null;
  let [svImages, setSvImages] = useState([]);
  let [viewerImage, setViewerImage] = useState(null);
  const [showSvPoints, setShowSvPoints] = useState(false);
  const [centerOnCameraTrigger, setCenterOnCameraTrigger] = useState(0);
  const [requestedMapImage, setRequestedMapImage] = useState(null);

  const handleMapillaryDotClick = useCallback((dotFeature) => {
    setRequestedMapImage({ feature: dotFeature, seq: Date.now() });
  }, []);

  // map state
  let [style, setStyle] = useState("streets");

  // Nearmap capture dates at the map center (newest first), and the date city staff picked
  const { isCityEmployee } = useAuth();
  const [captureDates, setCaptureDates] = useState([]);
  const [until, setUntil] = useState(null);
  const pickedUntil = isCityEmployee ? until : null;

  // selection mode state (all, parcel, building, street, none)
  const [mode, setMode] = useState(params?.get("mode") || "all");

  // the primary hook for fetching the current feature + its linked addresses and buildings
  const {
    data: feature,
    loading,
    linkedAddresses,
    linkedBuildings,
    linkedLoading,
    refetch,
    nullify,
  } = useBaseFeature(params?.get("id"), layer, { includeLinked: true });

  const {
    address: geocodedAddress,
    feature: geocodedFeature,
    loading: geocodeLoading,
    error: geocodeError,
    changeAddress: geocodeRefetch,
    clearError: clearGeocodeError,
  } = useGeocoder();

  // Street-centerline / approximate geocode fallback (no pin, no selected feature)
  const [approximateTarget, setApproximateTarget] = useState(null);
  const [approximateBanner, setApproximateBanner] = useState(null);
  const approxSeqRef = useRef(0);

  const paramId = params?.get("id");
  const paramLayer = params?.get("layer");

  // refetch only when the feature id/layer URL params actually change
  useEffect(() => {
    if (paramLayer && paramId) {
      refetch(paramId, paramLayer);
      setLayer(paramLayer);
      if (!isDesktop) {
        setSheetSnap("half");
      }
    } else if (paramLayer && !paramId) {
      setLayer(paramLayer);
    }
  }, [paramId, paramLayer]);

  // Clear approximate banner if a subsequent geocode search fails
  useEffect(() => {
    if (geocodeError) {
      setApproximateBanner(null);
    }
  }, [geocodeError]);

  // update the feature (or zoom to approximate centerline area) when the geocoded feature changes
  useEffect(() => {
    if (!geocodedFeature) return;

    setStreetview(false);
    const resolved = resolveMapGeocodeResult(geocodedFeature, layer, layers);

    if (resolved.kind === "exact") {
      setApproximateBanner(null);
      const newParams = new URLSearchParams(params);
      newParams.set("id", resolved.id);
      newParams.set("layer", resolved.layer);
      setParams(newParams);
      if (!isDesktop) {
        setSheetSnap("half");
      }
      return;
    }

    if (resolved.kind === "approximate") {
      nullify();
      if (params.has("id")) {
        const newParams = new URLSearchParams(params);
        newParams.delete("id");
        setParams(newParams);
      }
      if (!isDesktop) {
        setSheetSnap("collapsed");
      }
      const seq = ++approxSeqRef.current;
      setApproximateTarget({ ...resolved, seq });
      setApproximateBanner({
        query: geocodedAddress,
        matchedAddress: resolved.matchedAddress,
        addrType: resolved.addrType,
      });
    }
  }, [geocodedFeature]);

  // sync params and record recent lookup when the feature changes
  useEffect(() => {
    if (feature) {
      setApproximateBanner(null);
      const lyr = layers[layer];
      const idVal = feature?.properties ? feature.properties[lyr?.id_column] : null;
      if (idVal !== null && idVal !== undefined) {
        const newParams = new URLSearchParams(params);
        newParams.set("id", idVal);
        newParams.set("layer", layer);
        setParams(newParams);

        const title = formatBaseUnitTitle(feature, layer);
        setRecentFeatures((prev) => {
          const entry = { id: String(idVal), layer, title: title || String(idVal) };
          const next = [
            entry,
            ...prev.filter((r) => !(r.id === entry.id && r.layer === entry.layer)),
          ].slice(0, MAX_RECENT);
          try {
            localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // ignore storage errors
          }
          return next;
        });
      }
      if (!isDesktop) {
        setSheetSnap((prev) => (prev === "collapsed" ? "half" : prev));
      }
    }
  }, [feature]);

  // sync mode to URL
  useEffect(() => {
    const currentMode = params?.get("mode");
    if (mode === "all" && currentMode) {
      const newParams = new URLSearchParams(params);
      newParams.delete("mode");
      setParams(newParams);
    } else if (mode !== "all" && currentMode !== mode) {
      const newParams = new URLSearchParams(params);
      newParams.set("mode", mode);
      setParams(newParams);
    }
  }, [mode]);

  // sync streetview to URL (and minimize mobile sheet when opening Street View so the split view stays clear)
  useEffect(() => {
    const currentStreetview = params?.get("streetview");
    if (!streetview) {
      setViewerImage(null);
      cameraPoseBusRef.current?.emit(null);
    }
    if (streetview && !isDesktop) {
      setSheetSnap("collapsed");
    }
    if (streetview && currentStreetview !== "true") {
      const newParams = new URLSearchParams(params);
      newParams.set("streetview", "true");
      setParams(newParams);
    } else if (!streetview && currentStreetview) {
      const newParams = new URLSearchParams(params);
      newParams.delete("streetview");
      newParams.delete("streetviewdate");
      setParams(newParams);
    }
  }, [streetview]);

  // Clear selection
  const handleClearSelection = useCallback(() => {
    nullify();
    setSheetSnap("collapsed");
    const newParams = new URLSearchParams(params);
    newParams.delete("id");
    setParams(newParams);
  }, [nullify, params, setParams]);

  // Clear recent lookups
  const handleClearRecent = () => {
    setRecentFeatures([]);
    try {
      localStorage.removeItem(RECENT_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  // Wrapper around map-click refetch so mobile bottom sheet opens immediately on tap
  const handleFeatureRefetch = (newId, newLayer) => {
    setApproximateBanner(null);
    refetch(newId, newLayer);
    if (!isDesktop && newId) {
      setSheetSnap("half");
    }
  };

  const featureDetailsContent = (
    <>
      <FeatureTable
        {...{
          feature,
          loading,
          layer,
          refetch: handleFeatureRefetch,
          onClear: handleClearSelection,
          showClear: isDesktop,
          showHeaderActions: isDesktop,
        }}
      />
      {feature && layer === "parcel" && (
        <LinkedBuildings
          layer={layer}
          linkedBuildings={linkedBuildings}
          loading={linkedLoading}
        />
      )}
      {feature && <RelatedLinks layer={layer} feature={feature} />}
      {feature && (
        <LinkedAddresses
          layer={layer}
          linkedAddresses={linkedAddresses}
          loading={linkedLoading}
        />
      )}
      {feature && !isDesktop && (
        <FeatureActions
          feature={feature}
          layer={layer}
          className="mt-1 pt-2.5 border-t border-gray-200 px-1"
        />
      )}
    </>
  );

  const isHorizontalSv = isDesktop && streetview && svLayout === "horizontal";

  return (
    <div
      ref={containerRef}
      className="flex-1 min-h-0 flex flex-col md:flex-row relative overflow-hidden bg-gray-100"
    >
      {/* Desktop independently scrollable left sidebar */}
      {isDesktop && (
        <aside
          style={{ width: `${leftColumnWidth}%` }}
          className="min-w-[300px] max-w-[55%] shrink-0 h-full flex flex-col bg-white border-r border-gray-200/90 z-10"
        >
          {/* Sticky search header */}
          <div className="shrink-0 p-3 border-b border-gray-200/80 bg-gray-50/70">
            <MapGeocoder
              {...{
                geocodeRefetch,
                geocodeError,
                geocodeLoading,
                clearGeocodeError,
                refetch: handleFeatureRefetch,
              }}
            />
          </div>

          {/* Independently scrolling detail / empty sidebar */}
          <div
            className={`flex-1 min-h-0 overflow-y-auto px-3 pb-3 flex flex-col gap-3 [&>*]:shrink-0 ${
              feature || loading ? "pt-0" : "pt-3"
            }`}
          >
            {feature || loading ? (
              featureDetailsContent
            ) : (
              <MapSidebarEmpty
                recentFeatures={recentFeatures}
                onClearRecent={handleClearRecent}
              />
            )}
          </div>

          {/* Compact sidebar footer links */}
          <div className="shrink-0 border-t border-gray-200/80 bg-gray-50/80 px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-gray-500">
            <div className="flex items-center gap-2.5 flex-wrap">
              <Link to="/about" className="hover:text-gray-800">
                About
              </Link>
              <a
                href="https://github.com/CityOfDetroit/base-unit-tools"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-gray-800"
              >
                GitHub
              </a>
              <a
                href="https://app.smartsheet.com/b/form/6919c51a844448e2a6811f04a6267292"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-gray-800"
              >
                Feedback
              </a>
            </div>
            <span className="text-gray-400 shrink-0">
              City of Detroit
            </span>
          </div>
        </aside>
      )}

      {/* Desktop resizable divider */}
      {isDesktop && (
        <ResizeHandle
          onResize={setLeftColumnWidth}
          containerRef={containerRef}
          orientation="vertical"
          minPercent={22}
          maxPercent={55}
          defaultPercent={30}
          ariaLabel="Resize sidebar"
        />
      )}

      {/* Right / main map workspace */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col relative overflow-hidden">
        {/* Desktop slim unified top toolbar */}
        {isDesktop && (
          <DesktopMapToolbar
            {...{
              style,
              setStyle,
              mode,
              setMode,
              streetview,
              setStreetview,
              svLayout,
              setSvLayout,
              captureDates,
              until: pickedUntil,
              setUntil,
              canPickDate: isCityEmployee,
            }}
          />
        )}

        {/* Map + optional Street View split area */}
        <div
          ref={splitContainerRef}
          className={`flex-1 min-h-0 flex overflow-hidden ${
            isHorizontalSv ? "flex-row" : "flex-col"
          }`}
        >
          {/* Street View pane (resizable split on desktop, 42% split on mobile) */}
          {streetview && (
            <>
              <div
                style={
                  isDesktop
                    ? isHorizontalSv
                      ? { width: `${svSplitPercent}%` }
                      : { height: `${svSplitPercent}%` }
                    : undefined
                }
                className={
                  isDesktop
                    ? isHorizontalSv
                      ? "h-full shrink-0 relative z-10 min-w-[260px]"
                      : "w-full shrink-0 relative z-10 min-h-[200px]"
                    : "h-[42%] min-h-[200px] max-h-[340px] shrink-0 border-b border-gray-300 relative z-10"
                }
              >
                <Mapillary
                  {...{
                    svImages,
                    feature,
                    viewerImage,
                    setViewerImage,
                    cameraPoseBus: cameraPoseBusRef.current,
                    requestedMapImage,
                    mapCenterRef,
                    showSvPoints,
                    onToggleShowSvPoints: () => setShowSvPoints((v) => !v),
                    onCenterMapOnCamera: () =>
                      setCenterOnCameraTrigger((n) => n + 1),
                    targetStreetviewDate,
                    compact: !isDesktop,
                    onClose: () => setStreetview(false),
                    onDateChange: (dateStr) => {
                      const newParams = new URLSearchParams(params);
                      newParams.set("streetviewdate", dateStr);
                      setParams(newParams);
                    },
                  }}
                />
              </div>

              {isDesktop && (
                <ResizeHandle
                  onResize={setSvSplitPercent}
                  containerRef={splitContainerRef}
                  orientation={isHorizontalSv ? "vertical" : "horizontal"}
                  minPercent={25}
                  maxPercent={75}
                  defaultPercent={50}
                  ariaLabel="Resize Street View pane"
                />
              )}
            </>
          )}

          {/* Map pane (stays mounted in the same tree position across breakpoints & splits) */}
          <div
            className={
              isDesktop
                ? "flex-1 min-w-0 min-h-0 relative"
                : `flex-1 min-h-0 relative mobile-map-shell ${
                    streetview ? "has-streetview" : ""
                  } ${feature || loading ? "has-selection" : ""}`
            }
          >
            {isDesktop && approximateBanner && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-6rem)] pointer-events-none">
                <ApproximateLocationBanner
                  match={approximateBanner}
                  onDismiss={() => setApproximateBanner(null)}
                  className="pointer-events-auto"
                />
              </div>
            )}

            {!isDesktop && (
              <MobileMapControls
                {...{
                  geocodeRefetch,
                  geocodeError,
                  geocodeLoading,
                  clearGeocodeError,
                  refetch: handleFeatureRefetch,
                  style,
                  setStyle,
                  mode,
                  setMode,
                  streetview,
                  setStreetview,
                  captureDates,
                  until: pickedUntil,
                  setUntil,
                  canPickDate: isCityEmployee,
                  approximateBanner,
                  onDismissApproximateBanner: () => setApproximateBanner(null),
                }}
              />
            )}

            <MapComponent
              {...{
                layer,
                setLayer,
                style,
                feature,
                linkedAddresses,
                refetch: handleFeatureRefetch,
                streetview,
                svImages,
                setSvImages,
                cameraPoseBus: cameraPoseBusRef.current,
                onMapillaryDotClick: handleMapillaryDotClick,
                showSvPoints,
                centerOnCameraTrigger,
                mapCenterRef,
                approximateTarget,
                mode,
                setCaptureDates,
                pickedUntil,
                isMobile: !isDesktop,
                mobileSheetOpen: sheetSnap !== "collapsed",
              }}
            />

            {!isDesktop && (
              <MobileBottomSheet
                snap={sheetSnap}
                setSnap={setSheetSnap}
                layer={layer}
                feature={feature}
                loading={loading}
                mode={mode}
                onClear={handleClearSelection}
              >
                {featureDetailsContent}
              </MobileBottomSheet>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default BaseUnitsMap;
