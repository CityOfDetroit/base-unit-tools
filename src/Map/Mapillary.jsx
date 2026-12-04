import { Select, Tooltip } from "@radix-ui/themes";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  Cross2Icon,
  Crosshair2Icon,
  DotsHorizontalIcon,
  ExternalLinkIcon,
  MinusIcon,
  PlusIcon,
} from "@radix-ui/react-icons";
import bearing from "@turf/bearing";
import centroid from "@turf/centroid";
import distance from "@turf/distance";
import { SimpleMarker, Viewer } from "mapillary-js";
import "mapillary-js/dist/mapillary.css";
import moment from "moment";
import React, { useCallback, useEffect, useRef, useState } from "react";
import _ from "underscore";
import { suppressNextGhostClick } from "../lib/touchGhostClick.mjs";

/**
 * Wrap a value on the interval [min, max].
 */
function wrap(value, min, max) {
  const interval = max - min;
  let v = value;
  while (v > max || v < min) {
    if (v > max) {
      v -= interval;
    } else if (v < min) {
      v += interval;
    }
  }
  return v;
}

/**
 * Convert a desired bearing to a basic X image coordinate for a 360 panorama.
 */
function bearingToBasic(desiredBearing, nodeBearing) {
  const basic = (desiredBearing - nodeBearing) / 360 + 0.5;
  return wrap(basic, 0, 1);
}

/**
 * Safely read image coordinates [lng, lat] from a Mapillary v4 Image instance.
 */
function getImageCoords(image) {
  if (!image) return null;
  if (
    image.lngLat &&
    Number.isFinite(image.lngLat.lng) &&
    Number.isFinite(image.lngLat.lat)
  ) {
    return [image.lngLat.lng, image.lngLat.lat];
  }
  const coreGeom = image._core?.geometry;
  if (Array.isArray(coreGeom?.coordinates)) {
    return coreGeom.coordinates;
  }
  if (Number.isFinite(coreGeom?.lng) && Number.isFinite(coreGeom?.lat)) {
    return [coreGeom.lng, coreGeom.lat];
  }
  return null;
}

/**
 * Compute Mapillary basic [x, y] center to look from `start` toward `end`.
 */
function computeLookCenter(image, start, end) {
  const nodeBearing =
    image?.computedCompassAngle ??
    image?.compassAngle ??
    image?.properties?.compass_angle;
  if (!Number.isFinite(nodeBearing) || !start || !end) return null;

  const desiredBearing = bearing(start, end);
  const basicX = bearingToBasic(desiredBearing, nodeBearing);
  return [basicX, 0.46];
}

function getCapturedAt(image) {
  return image?.capturedAt ?? image?._spatial?.captured_at ?? null;
}

function getSequenceId(image) {
  return image?.sequenceId ?? image?._core?.sequence?.id ?? null;
}

const Mapillary = ({
  svImages,
  feature,
  viewerImage,
  setViewerImage,
  cameraPoseBus,
  requestedMapImage,
  mapCenterRef,
  showSvPoints = false,
  onToggleShowSvPoints,
  onCenterMapOnCamera,
  targetStreetviewDate,
  onDateChange,
  compact = false,
  onClose,
}) => {
  const [sequenceImages, setSequenceImages] = useState([]);
  const [selectedImage, setSelectedImage] = useState(null);
  const [lastFeatureId, setLastFeatureId] = useState(null);
  const [viewer, setViewer] = useState(null);
  const [loading, setLoading] = useState(false);
  const [paneWidth, setPaneWidth] = useState(900);

  const mlyViewerRef = useRef(null);
  const viewerRef = useRef(null);
  const featureRef = useRef(feature);
  const currentImageRef = useRef(null);
  const latestPoseRef = useRef(null);
  const moveSeqRef = useRef(0);
  const zoomTweenRef = useRef(null);

  // Direct DOM refs for zoom button disabled state (zero React re-renders during zoom)
  const zoomOutBtnRef = useRef(null);
  const zoomInBtnRef = useRef(null);

  featureRef.current = feature;

  const updateZoomButtons = useCallback((pose) => {
    if (!pose || !Number.isFinite(pose.zoom)) return;
    if (zoomOutBtnRef.current) {
      zoomOutBtnRef.current.disabled = pose.zoom <= 0.02;
    }
    if (zoomInBtnRef.current) {
      zoomInBtnRef.current.disabled = pose.zoom >= 2.98;
    }
  }, []);

  // Initialize Mapillary viewer & 60fps camera pose/FOV pipeline
  useEffect(() => {
    if (!mlyViewerRef.current) return;

    const containerEl = mlyViewerRef.current;
    const mly = new Viewer({
      accessToken: "MLY|4690399437648324|de87555bb6015affa20c3df794ebab15",
      container: containerEl,
      component: {
        marker: true,
        bearing: false,
        cover: true,
        attribution: false,
        sequence: false,
        cache: true,
        direction: true,
        zoom: false,
      },
      imageId: null,
    });

    mly.deactivateCover();
    viewerRef.current = mly;

    let disposed = false;
    let rafId = null;
    let poseSeq = 0;

    const readAndEmitPose = () => {
      rafId = null;
      if (disposed) return;
      const seq = ++poseSeq;

      Promise.all([
        mly.getPointOfView().catch(() => null),
        mly.getFieldOfView().catch(() => null),
        mly.getPosition().catch(() => null),
        mly.getZoom().catch(() => null),
      ]).then(([pov, vFov, pos, zoom]) => {
        if (disposed || seq !== poseSeq) return;

        const img = currentImageRef.current;
        const fallbackCoords = getImageCoords(img);
        const lng =
          pos && Number.isFinite(pos.lng) ? pos.lng : fallbackCoords?.[0];
        const lat =
          pos && Number.isFinite(pos.lat) ? pos.lat : fallbackCoords?.[1];

        if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;

        const width = containerEl.clientWidth || 16;
        const height = containerEl.clientHeight || 9;
        const aspect = height > 0 ? width / height : 16 / 9;

        const safeVFov = Number.isFinite(vFov) && vFov > 0 ? vFov : 55;
        const vFovRad = (safeVFov * Math.PI) / 180;
        const hFov = Math.min(
          170,
          Math.max(8, (2 * Math.atan(aspect * Math.tan(vFovRad / 2)) * 180) / Math.PI)
        );

        const pose = {
          lng,
          lat,
          bearing: Number.isFinite(pov?.bearing) ? pov.bearing : 0,
          tilt: Number.isFinite(pov?.tilt) ? pov.tilt : 0,
          vFov: safeVFov,
          hFov,
          zoom: Number.isFinite(zoom) ? zoom : 0,
          imageId: img?.id ? String(img.id) : null,
        };

        latestPoseRef.current = pose;
        updateZoomButtons(pose);
        cameraPoseBus?.emit(pose);
      });
    };

    const schedulePoseEmit = () => {
      if (disposed || rafId !== null) return;
      rafId = requestAnimationFrame(readAndEmitPose);
    };

    mly.on("image", (event) => {
      currentImageRef.current = event.image;
      setViewerImage(event);
      schedulePoseEmit();
    });

    mly.on("pov", schedulePoseEmit);
    mly.on("fov", schedulePoseEmit);
    mly.on("position", schedulePoseEmit);

    setViewer(mly);

    let observer;
    if (typeof ResizeObserver !== "undefined") {
      setPaneWidth(containerEl.clientWidth || 900);
      observer = new ResizeObserver((entries) => {
        if (disposed) return;
        const nextWidth = Math.round(
          entries?.[0]?.contentRect?.width ?? containerEl.clientWidth ?? 900
        );
        if (nextWidth > 0) {
          setPaneWidth((prev) => (Math.abs(prev - nextWidth) >= 4 ? nextWidth : prev));
        }
        mly.resize();
        schedulePoseEmit();
      });
      observer.observe(containerEl);
    }

    return () => {
      disposed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (zoomTweenRef.current !== null) {
        cancelAnimationFrame(zoomTweenRef.current);
        zoomTweenRef.current = null;
      }
      observer?.disconnect();
      viewerRef.current = null;
      currentImageRef.current = null;
      cameraPoseBus?.emit(null);
      mly.remove();
      setViewer(null);
    };
  }, [cameraPoseBus, setViewerImage, updateZoomButtons]);

  // Sync zoom button state as soon as the HUD mounts or switches layout
  useEffect(() => {
    if (viewerImage && latestPoseRef.current) {
      updateZoomButtons(latestPoseRef.current);
    }
  }, [viewerImage, compact, updateZoomButtons]);

  // Add/update the gold feature marker inside Mapillary 3D space when the feature changes
  useEffect(() => {
    if (!viewer) return;
    const markerComponent = viewer.getComponent("marker");
    markerComponent.remove(["default-id"]);

    if (feature?.geometry) {
      const coords = centroid(feature).geometry.coordinates;
      const defaultMarker = new SimpleMarker(
        "default-id",
        { lat: coords[1], lng: coords[0] },
        {
          ballColor: "#feb70d",
          ballOpacity: 0.5,
          color: "#feb70d",
          opacity: 0.28,
          interactive: false,
          radius: 2.5,
        }
      );
      markerComponent.add([defaultMarker]);
    }
  }, [feature, viewer]);

  // Aim viewer camera toward the currently selected feature
  const aimAtFeature = useCallback((img, targetFeature) => {
    const mly = viewerRef.current;
    if (!mly || !img || !targetFeature?.geometry) return;
    const imageCoords = getImageCoords(img);
    const featureCentroid = centroid(targetFeature)?.geometry?.coordinates;
    const lookCenter = computeLookCenter(img, imageCoords, featureCentroid);
    if (lookCenter) {
      mly.setCenter(lookCenter);
    }
  }, []);

  // Move to a specific image ID cleanly (canceling stale async look-center callbacks)
  const navigateToImageId = useCallback(
    (imageId, { aimFeature = true, resetZoom = false } = {}) => {
      const mly = viewerRef.current;
      if (!mly || !imageId) return;
      const seq = ++moveSeqRef.current;

      mly
        .moveTo(String(imageId))
        .then((img) => {
          if (seq !== moveSeqRef.current) return;
          currentImageRef.current = img;
          if (resetZoom) {
            mly.setZoom(0);
          }
          if (aimFeature && featureRef.current) {
            aimAtFeature(img, featureRef.current);
          }
        })
        .catch(() => {
          // Ignore CancelMapillaryError when rapid switching supersedes an in-flight moveTo
        });
    },
    [aimAtFeature]
  );

  // Navigate when selectedImage changes (feature switch or capture date change)
  useEffect(() => {
    if (viewer && selectedImage?.properties?.id) {
      navigateToImageId(selectedImage.properties.id, { aimFeature: true });
    }
  }, [selectedImage, viewer, navigateToImageId]);

  // Jump directly to a Mapillary coverage dot clicked on the map
  useEffect(() => {
    if (!viewer || !requestedMapImage?.feature?.properties?.id) return;
    const dotFeature = requestedMapImage.feature;
    navigateToImageId(dotFeature.properties.id, { aimFeature: Boolean(featureRef.current) });
    if (onDateChange && dotFeature.properties.captured_at) {
      onDateChange(moment(dotFeature.properties.captured_at).format("YYYYMMDD"));
    }
  }, [requestedMapImage, viewer, navigateToImageId]);

  // Filter nearby panoramas by capture date when svImages or feature changes
  useEffect(() => {
    const anchorCoords = feature?.geometry
      ? centroid(feature).geometry.coordinates
      : mapCenterRef?.current;

    if (!anchorCoords || !svImages || svImages.length === 0) {
      if (!svImages || svImages.length === 0) {
        setSequenceImages([]);
      }
      setLoading(false);
      return;
    }

    setLoading(true);
    const anchorPoint = { type: "Point", coordinates: anchorCoords };

    const withDist = svImages
      .filter((img) => img?.geometry?.coordinates)
      .map((img) => ({
        image: img,
        dist: distance(anchorPoint, img.geometry),
      }));

    const near = withDist.filter((d) => d.dist < 0.04);
    const far = withDist.filter((d) => d.dist < 0.08);
    let pool = near.length > 0 ? near : far.length > 0 ? far : withDist;

    // Sort closest first, deduplicate by sequence, then newest capture date first
    pool = _.sortBy(pool, (d) => d.dist).map((d) => d.image);
    pool = _.uniq(pool, (img) => img.properties.sequence_id);
    pool = _.sortBy(pool, (img) => img.properties.captured_at).reverse();
    pool = _.uniq(pool, (img) =>
      moment(img.properties.captured_at).format("YYYY-MM-DD")
    );

    setSequenceImages(pool);

    const featureId = feature
      ? feature?.id ||
        feature?.properties?.id ||
        JSON.stringify(feature?.geometry?.coordinates)
      : "__map_center__";
    const featureChanged = featureId !== lastFeatureId;
    const hasLoadedImage = Boolean(currentImageRef.current);

    if (featureChanged || !hasLoadedImage) {
      if (pool.length > 0) {
        let imageToSelect = pool[0];
        if (targetStreetviewDate) {
          const targetMoment = moment(targetStreetviewDate, "YYYYMMDD");
          if (targetMoment.isValid()) {
            imageToSelect = _.min(pool, (img) =>
              Math.abs(moment(img.properties.captured_at).diff(targetMoment))
            );
          }
        }
        setSelectedImage(imageToSelect);
      }
      setLastFeatureId(featureId);
    }

    setLoading(false);
  }, [svImages, feature]);

  // Smoothly animate Mapillary zoom level for +/-/reset buttons
  const animateZoomTo = useCallback((targetZoom) => {
    const mly = viewerRef.current;
    if (!mly) return;

    if (zoomTweenRef.current !== null) {
      cancelAnimationFrame(zoomTweenRef.current);
      zoomTweenRef.current = null;
    }

    const clampedTarget = Math.min(3, Math.max(0, targetZoom));
    const startZoom = Number.isFinite(latestPoseRef.current?.zoom)
      ? latestPoseRef.current.zoom
      : 0;
    const duration = 160;
    const startTime = performance.now();

    const step = (now) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      mly.setZoom(startZoom + (clampedTarget - startZoom) * eased);
      if (t < 1) {
        zoomTweenRef.current = requestAnimationFrame(step);
      } else {
        zoomTweenRef.current = null;
      }
    };

    zoomTweenRef.current = requestAnimationFrame(step);
  }, []);

  const handleZoomDelta = (delta) => {
    const current = Number.isFinite(latestPoseRef.current?.zoom)
      ? latestPoseRef.current.zoom
      : 0;
    animateZoomTo(current + delta);
  };

  const handleSelectDateBySequence = (seqId) => {
    const newImage = sequenceImages.find(
      (img) => img.properties.sequence_id === seqId
    );
    if (!newImage) return;
    setSelectedImage(newImage);
    if (onDateChange) {
      onDateChange(moment(newImage.properties.captured_at).format("YYYYMMDD"));
    }
  };

  const handleOpenInMapillary = () => {
    const img = currentImageRef.current || viewerImage?.image;
    const pose = latestPoseRef.current;
    const imgId = img?.id || selectedImage?.properties?.id;
    const coords =
      pose && Number.isFinite(pose.lng) && Number.isFinite(pose.lat)
        ? [pose.lng, pose.lat]
        : getImageCoords(img) || selectedImage?.geometry?.coordinates;

    if (!imgId || !coords) return;

    const base = `https://www.mapillary.com/app/?lat=${coords[1]}&lng=${coords[0]}&z=18&pKey=${imgId}&focus=photo`;
    const nodeBearing = img?.computedCompassAngle ?? img?.compassAngle;
    const xParam =
      Number.isFinite(pose?.bearing) && Number.isFinite(nodeBearing)
        ? `&x=${bearingToBasic(pose.bearing, nodeBearing).toFixed(4)}&y=0.5`
        : "";
    window.open(`${base}${xParam}`, "_blank", "noopener,noreferrer");
  };

  const activeSequenceId = getSequenceId(viewerImage?.image);
  const activeCapturedAt = getCapturedAt(viewerImage?.image);
  const currentDateIdx = sequenceImages.findIndex(
    (img) => img.properties.sequence_id === activeSequenceId
  );
  // sequenceImages is newest-first: index + 1 is older, index - 1 is newer
  const canStepOlder =
    currentDateIdx >= 0 && currentDateIdx < sequenceImages.length - 1;
  const canStepNewer = currentDateIdx > 0;

  return (
    <div className="relative w-full h-full bg-gray-950 overflow-hidden select-none">
      {/* Keep viewer DOM node mounted in the exact same slot across layout changes */}
      <div className="w-full h-full" id="mly-viewer" ref={mlyViewerRef} />

      {/* Subtle edge vignette so floating glass HUD stays readable over bright skies/snow */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/45 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 to-transparent"
        aria-hidden="true"
      />

      {/* Empty / loading state */}
      {(loading || (svImages.length === 0 && !viewerImage)) && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none px-4 z-10">
          <div className="px-4 py-2.5 rounded-xl bg-gray-950/80 backdrop-blur-md border border-white/10 text-white text-center shadow-lg">
            <p className="text-xs font-medium py-0">
              {loading ? "Loading street imagery..." : "No nearby street imagery"}
            </p>
            {!loading && (
              <p className="text-[11px] text-gray-300 py-0 mt-0.5">
                Zoom in or pan the map to load street imagery
              </p>
            )}
          </div>
        </div>
      )}

      {/* TOP HUD BAR */}
      <div className="absolute top-2.5 inset-x-2.5 z-10 flex items-center justify-between gap-2 pointer-events-none">
        {/* Top-left: Date timeline stepper & selector (desktop) */}
        {!compact && viewerImage ? (
          <div className="pointer-events-auto inline-flex items-center gap-0.5 rounded-full bg-gray-950/75 backdrop-blur-md border border-white/15 text-white px-1.5 py-1 shadow-md">
            {sequenceImages.length > 1 && (
              <Tooltip content="Older capture">
                <button
                  type="button"
                  disabled={!canStepOlder}
                  onClick={() =>
                    canStepOlder &&
                    handleSelectDateBySequence(
                      sequenceImages[currentDateIdx + 1].properties.sequence_id
                    )
                  }
                  aria-label="Older street imagery date"
                  className="p-1 rounded-full text-white/85 hover:bg-white/15 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-default"
                >
                  <ChevronLeftIcon width="14" height="14" />
                </button>
              </Tooltip>
            )}

            <div className="inline-flex items-center px-1.5">
              {sequenceImages.length > 1 && !loading ? (
                <Select.Root
                  size="1"
                  value={activeSequenceId || ""}
                  onValueChange={handleSelectDateBySequence}
                >
                  <Select.Trigger
                    variant="ghost"
                    className="!text-white !text-xs !font-medium !h-6 !px-1 !cursor-pointer"
                  />
                  <Select.Content
                    position="popper"
                    onPointerUp={suppressNextGhostClick}
                    onPointerDownOutside={(e) =>
                      suppressNextGhostClick(e.detail?.originalEvent)
                    }
                  >
                    {sequenceImages.map((image) => (
                      <Select.Item
                        value={image.properties.sequence_id}
                        key={image.properties.sequence_id}
                      >
                        {moment(image.properties.captured_at).format(
                          "MMM D, YYYY"
                        )}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select.Root>
              ) : (
                <span className="text-xs font-medium px-1">
                  {activeCapturedAt
                    ? moment(activeCapturedAt).format("MMM D, YYYY")
                    : "Street View"}
                </span>
              )}
            </div>

            {sequenceImages.length > 1 && (
              <Tooltip content="Newer capture">
                <button
                  type="button"
                  disabled={!canStepNewer}
                  onClick={() =>
                    canStepNewer &&
                    handleSelectDateBySequence(
                      sequenceImages[currentDateIdx - 1].properties.sequence_id
                    )
                  }
                  aria-label="Newer street imagery date"
                  className="p-1 rounded-full text-white/85 hover:bg-white/15 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-default"
                >
                  <ChevronRightIcon width="14" height="14" />
                </button>
              </Tooltip>
            )}
          </div>
        ) : (
          <div />
        )}

        {/* Top-right: Quick actions (desktop) or Close (mobile) */}
        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
          {!compact && viewerImage && (
            <>
              {onCenterMapOnCamera && (
                <Tooltip content="Center map on camera">
                  <button
                    type="button"
                    onClick={onCenterMapOnCamera}
                    aria-label="Center map on camera"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-gray-950/75 hover:bg-gray-950/90 backdrop-blur-md border border-white/15 text-white shadow-md transition-colors cursor-pointer shrink-0"
                  >
                    <Crosshair2Icon width="13" height="13" />
                  </button>
                </Tooltip>
              )}

              {onToggleShowSvPoints && (
                <Tooltip
                  content={
                    showSvPoints
                      ? "Hide Street View points on map"
                      : "Show Street View points on map"
                  }
                >
                  <button
                    type="button"
                    onClick={onToggleShowSvPoints}
                    aria-pressed={showSvPoints}
                    aria-label="Toggle Street View points on map"
                    className={`inline-flex items-center justify-center gap-1.5 h-7 px-2.5 rounded-full backdrop-blur-md border text-xs font-medium shadow-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      showSvPoints
                        ? "bg-[#004445]/90 border-[#2dd4bf]/50 text-[#2dd4bf] hover:bg-[#004445]"
                        : "bg-gray-950/75 border-white/15 text-white/85 hover:bg-gray-950/90 hover:text-white"
                    }`}
                  >
                    <DotsHorizontalIcon width="14" height="14" className="shrink-0" />
                    <span>Show points</span>
                  </button>
                </Tooltip>
              )}
            </>
          )}

          {onClose && (
            <Tooltip content="Close Street View">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Street View"
                className={
                  compact
                    ? "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-black/70 backdrop-blur-sm text-white text-xs font-medium active:bg-black/90 cursor-pointer shrink-0"
                    : "inline-flex items-center justify-center w-7 h-7 rounded-full bg-gray-950/75 hover:bg-gray-950/90 backdrop-blur-md border border-white/15 text-white/90 hover:text-white shadow-md transition-colors cursor-pointer shrink-0"
                }
              >
                <Cross2Icon width="13" height="13" />
                {compact && <span>Close</span>}
              </button>
            </Tooltip>
          )}
        </div>
      </div>

      {/* BOTTOM HUD BAR */}
      {viewerImage && (
        <div className="absolute bottom-2.5 inset-x-2.5 z-10 flex items-center justify-between gap-2 pointer-events-none">
          {/* Bottom-left: Mobile date picker OR Desktop compact zoom controls */}
          {compact ? (
            <div className="pointer-events-auto flex items-center gap-1.5 bg-black/70 backdrop-blur-sm text-white rounded-full px-2.5 py-1 text-xs">
              {sequenceImages.length > 1 && !loading ? (
                <Select.Root
                  size="1"
                  value={activeSequenceId || ""}
                  onValueChange={handleSelectDateBySequence}
                >
                  <Select.Trigger
                    variant="ghost"
                    className="!text-white !text-xs !font-medium !h-6 !px-1"
                  />
                  <Select.Content
                    position="popper"
                    onPointerUp={suppressNextGhostClick}
                    onPointerDownOutside={(e) =>
                      suppressNextGhostClick(e.detail?.originalEvent)
                    }
                  >
                    {sequenceImages.map((image) => (
                      <Select.Item
                        value={image.properties.sequence_id}
                        key={image.properties.sequence_id}
                      >
                        {moment(image.properties.captured_at).format(
                          "MMM D, YYYY"
                        )}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select.Root>
              ) : (
                <span className="font-medium">
                  {activeCapturedAt
                    ? moment(activeCapturedAt).format("MMM D, YYYY")
                    : ""}
                </span>
              )}
            </div>
          ) : (
            <div className="pointer-events-auto inline-flex items-center gap-0.5 rounded-full bg-gray-950/75 backdrop-blur-md border border-white/15 text-white px-1 py-1 shadow-md">
              <Tooltip content="Zoom out">
                <button
                  ref={zoomOutBtnRef}
                  type="button"
                  onClick={() => handleZoomDelta(-0.65)}
                  aria-label="Zoom out Street View"
                  className="p-1 rounded-full text-white/90 hover:bg-white/15 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-default"
                >
                  <MinusIcon width="13" height="13" />
                </button>
              </Tooltip>

              <span className="h-3.5 w-px bg-white/15" aria-hidden="true" />

              <Tooltip content="Zoom in">
                <button
                  ref={zoomInBtnRef}
                  type="button"
                  onClick={() => handleZoomDelta(0.65)}
                  aria-label="Zoom in Street View"
                  className="p-1 rounded-full text-white/90 hover:bg-white/15 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-default"
                >
                  <PlusIcon width="13" height="13" />
                </button>
              </Tooltip>
            </div>
          )}

          {/* Bottom-right: Open exact current view in Mapillary */}
          <button
            type="button"
            onClick={handleOpenInMapillary}
            className="pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-950/75 hover:bg-gray-950/90 backdrop-blur-md border border-white/15 text-white text-xs font-medium shadow-md transition-colors cursor-pointer"
          >
            <span>Mapillary</span>
            <ExternalLinkIcon width="11" height="11" className="text-white/80" />
          </button>
        </div>
      )}
    </div>
  );
};

export default Mapillary;
