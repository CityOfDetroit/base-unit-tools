import { centroid } from "@turf/centroid";
import maplibregl from "maplibre-gl";
import moment from "moment";
import React, { useEffect, useRef, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import layers from "../data/layers";
import { applyBasemap, createBasemapStyle } from "../styles/mapstyle";
import { watchNearmapCoverage } from "../lib/basemap.mjs";
import {
  DETROIT_CENTER,
  DETROIT_DEFAULT_ZOOM,
  DETROIT_MIN_ZOOM,
  PUBLIC_MAX_ZOOM,
  STAFF_MAX_ZOOM,
  isNearDetroit,
  signNearmapRequest,
} from "../lib/nearmapPolicy.mjs";
import { createCameraFovMarker } from "./cameraFovMarker";
import { formatHoverSummary } from "../lib/baseUnits.mjs";

const buildHoverTooltipEl = ({ layerLabel, color, primary, secondary }) => {
  const wrap = document.createElement("div");
  wrap.className = "bu-tip-wrap";

  const top = document.createElement("div");
  top.className = "bu-tip-row";

  const dot = document.createElement("span");
  dot.className = "bu-tip-dot";
  dot.style.backgroundColor = color;
  top.appendChild(dot);

  const lyrEl = document.createElement("span");
  lyrEl.className = "bu-tip-layer";
  lyrEl.textContent = layerLabel;
  top.appendChild(lyrEl);

  if (secondary) {
    const secEl = document.createElement("span");
    secEl.className = "bu-tip-id";
    secEl.textContent = secondary;
    top.appendChild(secEl);
  }

  wrap.appendChild(top);

  if (primary) {
    const main = document.createElement("div");
    main.className = "bu-tip-title";
    main.textContent = primary;
    wrap.appendChild(main);
  }

  return wrap;
};

const MapComponent = ({
  layer,
  setLayer,
  style,
  feature,
  linkedAddresses,
  refetch,
  streetview,
  setSvImages,
  cameraPoseBus,
  onMapillaryDotClick,
  showSvPoints = false,
  followCamera = true,
  centerOnCameraTrigger = 0,
  mapCenterRef,
  approximateTarget = null,
  mode = "all",
  // Nearmap capture dates at the map center go up to the top bar; pickedUntil comes back down
  setCaptureDates,
  pickedUntil = null,
  isMobile = false,
  mobileSheetOpen = false,
}) => {
  const showFeatures = mode !== "none";
  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const cameraMarkerRef = useRef(null);
  const hoverPopupRef = useRef(null);
  const modeRef = useRef(mode);
  const styleRef = useRef(style);
  styleRef.current = style;
  const streetviewRef = useRef(streetview);
  streetviewRef.current = streetview;
  const showSvPointsRef = useRef(showSvPoints);
  showSvPointsRef.current = showSvPoints;
  const followCameraRef = useRef(followCamera);
  followCameraRef.current = followCamera;
  const onMapillaryDotClickRef = useRef(onMapillaryDotClick);
  onMapillaryDotClickRef.current = onMapillaryDotClick;
  const isMobileRef = useRef(isMobile);
  isMobileRef.current = isMobile;
  const mobileSheetOpenRef = useRef(mobileSheetOpen);
  mobileSheetOpenRef.current = mobileSheetOpen;
  const lastFollowedImageIdRef = useRef(null);
  const lastApproximateSeqRef = useRef(null);
  const lastPointerDownOnCanvasRef = useRef(false);
  const { token, isCityEmployee } = useAuth();
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const [mapLoaded, setMapLoaded] = useState(false);
  const [clickedFeatures, setClickedFeatures] = useState([]);

  // Sync Mapillary coverage dot visibility/styling for active Street View & basemap
  const syncMapillaryOverlay = (map) => {
    if (!map || !map.getStyle()) return;

    // Legacy vector-tile camera layers are replaced by the live SVG CameraFovMarker
    if (map.getLayer("mapillary-location")) {
      map.setLayoutProperty("mapillary-location", "visibility", "none");
    }
    if (map.getLayer("mapillary-direction")) {
      map.setLayoutProperty("mapillary-direction", "visibility", "none");
    }

    if (map.getLayer("mapillary-images")) {
      const isSat = styleRef.current === "satellite";
      if (streetviewRef.current && showSvPointsRef.current) {
        map.setPaintProperty("mapillary-images", "circle-radius", {
          base: 1,
          stops: [
            [14, 1],
            [16, 2],
            [17, 2.75],
            [18.5, 3.5],
            [20, 4.5],
          ],
        });
        map.setPaintProperty(
          "mapillary-images",
          "circle-color",
          isSat ? "#2dd4bf" : "#0d9488"
        );
        map.setPaintProperty(
          "mapillary-images",
          "circle-opacity",
          isSat ? 0.5 : 0.32
        );
        map.setPaintProperty(
          "mapillary-images",
          "circle-stroke-color",
          isSat ? "#042f2e" : "#ffffff"
        );
        map.setPaintProperty("mapillary-images", "circle-stroke-width", 0.75);
      } else {
        map.setPaintProperty("mapillary-images", "circle-color", "rgba(20,20,120,0)");
        map.setPaintProperty("mapillary-images", "circle-opacity", 0);
        map.setPaintProperty("mapillary-images", "circle-stroke-width", 0);
      }
    }
  };

  // Query Mapillary images in current viewport when zoomed in enough
  const queryMapillaryImages = () => {
    const map = mapInstance.current;
    if (!map) return;
    if (mapCenterRef) {
      const c = map.getCenter();
      mapCenterRef.current = [c.lng, c.lat];
    }
    if (map.getZoom() > 16.5 && map.getLayer("mapillary-images")) {
      const features = map.queryRenderedFeatures({
        layers: ["mapillary-images"],
      });
      setSvImages(features);
    } else {
      setSvImages([]);
    }
  };

  // Keep mode ref in sync
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const satMaxZoom = isCityEmployee ? STAFF_MAX_ZOOM : PUBLIC_MAX_ZOOM;

  useEffect(() => {
    if (!mapLoaded) {
      loadMap();
    }
  }, [mapLoaded]);

  const loadMap = () => {
    if (mapRef.current && !mapInstance.current) {
      const map = new maplibregl.Map({
        container: mapRef.current,
        style: createBasemapStyle(style || "streets", {
          maxzoom: satMaxZoom,
          until: pickedUntil,
          showFeatures,
        }),
        center: DETROIT_CENTER,
        zoom: DETROIT_DEFAULT_ZOOM,
        minZoom: DETROIT_MIN_ZOOM,
        // z21 and dated Nearmap tiles need the ArcGIS token; the rest stay CDN-cacheable
        transformRequest: (url) => signNearmapRequest(url, tokenRef.current),
      });

      map.on("load", () => {
        setMapLoaded(true);
        syncMapillaryOverlay(map);
      });

      map.on("style.load", () => {
        syncMapillaryOverlay(map);
        if (streetviewRef.current) {
          queryMapillaryImages();
        }
      });

      cameraMarkerRef.current = createCameraFovMarker(
        map,
        styleRef.current === "satellite" ? "dark" : "light"
      );

      // Add navigation controls (zoom in/out)
      map.addControl(new maplibregl.NavigationControl(), "top-right");

      // Add geolocate control (find me)
      const geolocate = new maplibregl.GeolocateControl({
        positionOptions: {
          enableHighAccuracy: true,
        },
        trackUserLocation: false,
      });

      geolocate.on("geolocate", (e) => {
        const { latitude, longitude } = e.coords;

        // Check if user is within or near Detroit
        if (isNearDetroit(longitude, latitude)) {
          map.flyTo({
            center: [longitude, latitude],
            zoom: 17.5,
          });
        }
        // If outside Detroit, don't move the map
      });

      map.addControl(geolocate, "top-right");
 
      map.on("click", (e) => {
        // Ignore ghost clicks from overlays (e.g. mobile Radix Select unmounting on pointerup
        // before the browser dispatches its synthetic click onto the map canvas underneath).
        if (e.originalEvent?.isTrusted && !lastPointerDownOnCanvasRef.current) {
          return;
        }

        // When Street View points are toggled on, clicking a dot jumps the camera there
        if (
          streetviewRef.current &&
          showSvPointsRef.current &&
          onMapillaryDotClickRef.current &&
          map.getLayer("mapillary-images")
        ) {
          const dotPad = isMobileRef.current ? 10 : 5;
          const mlyHits = map.queryRenderedFeatures(
            [
              [e.point.x - dotPad, e.point.y - dotPad],
              [e.point.x + dotPad, e.point.y + dotPad],
            ],
            { layers: ["mapillary-images"] }
          );
          if (mlyHits.length > 0) {
            onMapillaryDotClickRef.current(mlyHits[0]);
            return;
          }
        }

        // Filter layers based on current mode
        const queryLayers = modeRef.current === "all"
          ? Object.keys(layers).map((lyr) => layers[lyr].interaction)
          : [layers[modeRef.current]?.interaction].filter(Boolean);

        if (queryLayers.length === 0) return;

        let features = map.queryRenderedFeatures(e.point, {
          layers: queryLayers,
        });

        // More forgiving tap target when exact pixel misses (especially thin streets / small footprints on touch screens)
        if (features.length === 0) {
          const pad = isMobileRef.current ? 12 : 6;
          features = map.queryRenderedFeatures(
            [
              [e.point.x - pad, e.point.y - pad],
              [e.point.x + pad, e.point.y + pad],
            ],
            { layers: queryLayers }
          );
        }

        setClickedFeatures(features);
      });

      // Desktop hover cursor + lightweight floating tooltip
      const hoverPopup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 12,
        className: "bu-hover-tip",
      });
      hoverPopupRef.current = hoverPopup;

      let hoverRaf = null;
      const clearHover = () => {
        if (hoverRaf) {
          cancelAnimationFrame(hoverRaf);
          hoverRaf = null;
        }
        map.getCanvas().style.cursor = "";
        hoverPopup.remove();
      };

      map.on("mousemove", (e) => {
        if (isMobileRef.current) {
          clearHover();
          return;
        }
        if (hoverRaf) cancelAnimationFrame(hoverRaf);
        const point = e.point;
        const lngLat = e.lngLat;

        hoverRaf = requestAnimationFrame(() => {
          hoverRaf = null;
          if (!mapInstance.current || !map.isStyleLoaded()) return;

          // Prioritize hovering a Mapillary coverage dot when Street View points are visible
          if (
            streetviewRef.current &&
            showSvPointsRef.current &&
            map.getLayer("mapillary-images")
          ) {
            const mlyHits = map.queryRenderedFeatures(
              [
                [point.x - 5, point.y - 5],
                [point.x + 5, point.y + 5],
              ],
              { layers: ["mapillary-images"] }
            );
            if (mlyHits.length > 0) {
              const hit = mlyHits[0];
              const capturedAt = hit?.properties?.captured_at;
              const dateLabel = capturedAt
                ? moment(capturedAt).format("MMM D, YYYY")
                : "";
              map.getCanvas().style.cursor = "pointer";
              hoverPopup
                .setLngLat(lngLat)
                .setDOMContent(
                  buildHoverTooltipEl({
                    layerLabel: "Street View",
                    color: "#0d9488",
                    primary: "Click to move camera here",
                    secondary: dateLabel,
                  })
                )
                .addTo(map);
              return;
            }
          }

          if (modeRef.current === "none") {
            clearHover();
            return;
          }

          const queryLayers =
            modeRef.current === "all"
              ? Object.keys(layers).map((lyr) => layers[lyr].interaction)
              : [layers[modeRef.current]?.interaction].filter(Boolean);

          const existingLayers = queryLayers.filter((id) => map.getLayer(id));
          if (existingLayers.length === 0) {
            clearHover();
            return;
          }

          const hits = map.queryRenderedFeatures(point, {
            layers: existingLayers,
          });

          if (!hits.length) {
            map.getCanvas().style.cursor = "";
            hoverPopup.remove();
            return;
          }

          map.getCanvas().style.cursor = "pointer";
          const topHit = hits[0];
          const lyrKey = Object.keys(layers).find(
            (l) => layers[l].interaction === topHit?.layer?.id
          );
          const info = formatHoverSummary(topHit, lyrKey, layers[lyrKey]);
          if (info) {
            hoverPopup.setLngLat(lngLat).setDOMContent(buildHoverTooltipEl(info)).addTo(map);
          } else {
            hoverPopup.remove();
          }
        });
      });

      map.on("mouseout", clearHover);
      map.on("dragstart", clearHover);
      map.on("zoomstart", clearHover);

      map.on("moveend", queryMapillaryImages);

      // Re-query when Mapillary tiles finish loading (fixes race condition)
      map.on("sourcedata", (e) => {
        if (e.sourceId === "mly" && e.isSourceLoaded) {
          queryMapillaryImages();
        }
      });

      mapInstance.current = map;
    }
  };

  /**
   * When streetview is toggled, zoom in if needed, update coverage dots, and query images immediately
   */
  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;

    if (mapLoaded) {
      syncMapillaryOverlay(map);
    }

    if (streetview) {
      if (map.getZoom() < 17.5) {
        setTimeout(() => {
          if (mapInstance.current && mapInstance.current.getZoom() < 17.5) {
            mapInstance.current.easeTo({
              zoom: 17.51,
            });
          }
        }, 100);
      } else {
        queryMapillaryImages();
      }
      if (cameraPoseBus?.current) {
        cameraMarkerRef.current?.update(cameraPoseBus.current);
      }
    } else {
      setSvImages([]);
      cameraMarkerRef.current?.hide();
      lastFollowedImageIdRef.current = null;
    }
  }, [streetview, mapLoaded]);

  useEffect(() => {
    const map = mapInstance.current;
    if (map && mapLoaded) {
      syncMapillaryOverlay(map);
    }
  }, [showSvPoints, mapLoaded]);

  // Switch basemap, feature visibility, and Nearmap z21/date in place without resetting map state
  useEffect(() => {
    const map = mapInstance.current;
    if (!map || !style || !mapLoaded) return;
    applyBasemap(map, {
      basemap: style,
      maxzoom: satMaxZoom,
      until: pickedUntil,
      showFeatures,
    });
    syncMapillaryOverlay(map);
  }, [style, showFeatures, satMaxZoom, pickedUntil, mapLoaded]);

  // look up capture dates at the map center while on satellite
  useEffect(() => {
    const map = mapInstance.current;
    if (!map || !mapLoaded) return;
    return watchNearmapCoverage(map, {
      enabled: style === "satellite",
      onDates: setCaptureDates,
    });
  }, [style, mapLoaded]);

  /**
   * Effect for when the user clicks on the map
   */
  useEffect(() => {
    if (mapInstance.current && layer && mapLoaded) {
      const currentLyr = layers[layer];

      // If in a specific mode and no features found, don't blank out current selection
      if (clickedFeatures.length === 0 && mode !== "all") {
        return;
      }

      // reset all highlight filters
      Object.keys(layers).forEach((lyr) => {
        let layer = layers[lyr];
        if (!layer.highlight) return;
        mapInstance.current.setFilter(layer.highlight, ["==", "$id", ""]);
      });

      // check for clicked features
      if (clickedFeatures.length > 0) {

        let newFeature = clickedFeatures[0];

        const lyr = Object.keys(layers).find(
          (l) => layers[l].interaction === newFeature?.layer?.id
        );

        const clickProp = layers[lyr]?.click;
        const clickId = clickProp ? newFeature?.properties[clickProp] : newFeature?.id;
        refetch(clickId, lyr);
        setLayer(lyr);

        // get the layer that was clicked
        const filterProp = layers[lyr]?.filter_id || "$id";
        let filter = ["==", filterProp, clickId];
        if (lyr) {
          mapInstance.current.setFilter(layers[lyr]?.highlight, filter);
        }
      }
    }
  }, [clickedFeatures]);

  // Compute camera padding so selected features stay centered in the visible area above the mobile bottom sheet
  const getMobileCameraPadding = () => {
    if (!isMobileRef.current || !mapRef.current) return 0;
    const h = mapRef.current.clientHeight || 0;
    const top = streetview ? 52 : 104;
    const desiredBottom = Math.round(h * 0.48);
    const bottom = Math.max(0, Math.min(desiredBottom, h - top - 80));
    return { top, bottom, left: 16, right: 16 };
  };

  // fly to centroid of selectedFeature (returned from the API)
  // (waits for mapLoaded: with ?id= in the URL the feature can arrive before the style, and
  // setFilter on an unloaded style throws, blanking the page)
  useEffect(() => {
    if (mapInstance.current && mapLoaded && !feature) {
      Object.keys(layers).forEach((lyr) => {
        let l = layers[lyr];
        if (l.highlight && mapInstance.current.getLayer(l.highlight)) {
          mapInstance.current.setFilter(l.highlight, ["==", "$id", ""]);
        }
        if (l.link && mapInstance.current.getLayer(l.link)) {
          mapInstance.current.setFilter(l.link, ["==", "$id", ""]);
        }
      });
    }

    if (mapInstance.current && mapLoaded && feature && feature.properties) {
      const currentLyr = layers[layer];

      Object.keys(layers).forEach((lyr) => {
        let layer = layers[lyr];
        if (!layer.highlight) return;
        mapInstance.current.setFilter(layer.highlight, ["==", "$id", ""]);
      });

      // set that as the clickedFeature
      const filterProp = currentLyr.filter_id || "$id";
      let filter = [
        "==",
        filterProp,
        feature.properties[currentLyr.id_column],
      ];
      mapInstance.current.setFilter(currentLyr.highlight, filter);

      // some address points come back with null geometry; keep the selection, skip the camera move
      if (!feature.geometry) return;
      const center = centroid(feature).geometry.coordinates;
      let zoom = mapInstance.current.getZoom();
      if (streetview && zoom < 17.5) {
        zoom = 17.51;
      };
      if (!streetview && zoom < 17.5) {
        zoom = 16.5;
      };
      mapInstance.current.easeTo({
        center,
        essential: true,
        zoom: zoom,
        padding: getMobileCameraPadding(),
      });
    }
  }, [feature, mapLoaded]);

  // Zoom to the approximate street-centerline area without dropping a pin or selecting a feature
  useEffect(() => {
    const map = mapInstance.current;
    if (!map || !mapLoaded || !approximateTarget) return;
    if (lastApproximateSeqRef.current === approximateTarget.seq) return;
    lastApproximateSeqRef.current = approximateTarget.seq;

    const h = mapRef.current?.clientHeight || 0;
    const w = mapRef.current?.clientWidth || 0;
    const rawPadding = isMobileRef.current
      ? { top: 108, bottom: 72, left: 24, right: 24 }
      : { top: 64, bottom: 32, left: 32, right: 32 };
    const maxV = Math.max(0, Math.floor(h * 0.35));
    const maxH = Math.max(0, Math.floor(w * 0.25));
    const padding = {
      top: Math.min(rawPadding.top, maxV),
      bottom: Math.min(rawPadding.bottom, maxV),
      left: Math.min(rawPadding.left, maxH),
      right: Math.min(rawPadding.right, maxH),
    };

    if (approximateTarget.bounds) {
      map.fitBounds(approximateTarget.bounds, {
        padding,
        maxZoom: approximateTarget.zoom || 16,
        essential: true,
      });
    } else if (approximateTarget.location) {
      map.easeTo({
        center: approximateTarget.location,
        zoom: approximateTarget.zoom || 16,
        padding,
        essential: true,
      });
    }
  }, [approximateTarget, mapLoaded]);

  useEffect(() => {
    if (mapInstance.current && linkedAddresses.length > 0 && mapLoaded && layers[layer]) {
      // get the layers that aren't the current one
      const otherLayers = Object.keys(layers).filter((l) => l !== layer);

      if (layers[layer].link) {
        mapInstance.current.setFilter(layers[layer].link, ["==", "$id", ""]);
      }


      otherLayers.forEach((l) => {
        let lyr = layers[l];
        if (!lyr.link) return;

        let ids = linkedAddresses.map((a) => a.properties[lyr.id_column]);

        ids = ids.filter((id) => id !== null);

        const filterProp = lyr.filter_id || "$id";
        let filter = ["in", filterProp].concat(
          Array.from(new Set(ids))
        );

        mapInstance.current.setFilter(lyr.link, filter);
      });
    }

    if (mapInstance.current && layer === "address" && mapLoaded && feature?.properties) {

      // get the layers that aren't the current one
      const otherLayers = Object.keys(layers).filter((l) => l !== layer);

      mapInstance.current.setFilter(layers[layer].link, ["==", "$id", ""]);

      otherLayers.forEach((l) => {
        let lyr = layers[l];
        if (!lyr.link) return;

        const filterProp = lyr.filter_id || "$id";
        let filter = [
          "==",
          filterProp,
          feature.properties[lyr.id_column] ?? "",
        ];

        mapInstance.current.setFilter(lyr.link, filter);
      });
    }

    if (
      mapInstance.current &&
      linkedAddresses.length === 0 &&
      layer !== "address" &&
      mapLoaded
    ) {
      Object.keys(layers).forEach((l) => {
        let lyr = layers[l];
        if (!lyr.link) return;
        mapInstance.current.setFilter(lyr.link, ["==", "$id", ""]);
      });
    }

    // Update address clusters when linkedAddresses changes
    if (mapInstance.current && mapLoaded) {
      const source = mapInstance.current.getSource("address-clusters");
      if (source && linkedAddresses.length > 0) {
        // Convert linkedAddresses to GeoJSON for clustering
        const addressFeatures = linkedAddresses
          .filter(a => a.geometry)
          .map(a => ({
            type: "Feature",
            geometry: a.geometry,
            properties: a.properties,
          }));

        source.setData({
          type: "FeatureCollection",
          features: addressFeatures,
        });
      } else if (source) {
        source.setData({ type: "FeatureCollection", features: [] });
      }
    }
  }, [linkedAddresses, mapLoaded, layer, feature]);

  useEffect(() => {
    return () => {
      hoverPopupRef.current?.remove();
      hoverPopupRef.current = null;
      cameraMarkerRef.current?.destroy();
      cameraMarkerRef.current = null;
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
      }
    };
  }, []);

  // Keep camera FOV marker contrast matched to active basemap
  useEffect(() => {
    cameraMarkerRef.current?.setTheme(style === "satellite" ? "dark" : "light");
  }, [style]);

  // Imperative 60fps subscription to Mapillary camera pose (lng, lat, bearing, hFov)
  useEffect(() => {
    if (!cameraPoseBus) return;
    const handlePose = (pose) => {
      const marker = cameraMarkerRef.current;
      const map = mapInstance.current;
      if (!marker || !map) return;

      if (!streetviewRef.current || !pose) {
        marker.hide();
        return;
      }

      marker.update(pose);

      // Smart auto-follow: when navigating to a new image that drifts near/off the viewport edge,
      // gently pan the map so the camera stays comfortably in view without fighting manual pans.
      if (
        followCameraRef.current &&
        pose.imageId &&
        pose.imageId !== lastFollowedImageIdRef.current &&
        Number.isFinite(pose.lng) &&
        Number.isFinite(pose.lat)
      ) {
        const isFirstImage = lastFollowedImageIdRef.current === null;
        lastFollowedImageIdRef.current = pose.imageId;
        if (!isFirstImage && !map.isMoving()) {
          const pt = map.project([pose.lng, pose.lat]);
          const canvas = map.getCanvas();
          const w = canvas.clientWidth || 0;
          const h = canvas.clientHeight || 0;
          const marginX = w * 0.16;
          const marginY = h * 0.16;
          if (
            pt.x < marginX ||
            pt.x > w - marginX ||
            pt.y < marginY ||
            pt.y > h - marginY
          ) {
            map.easeTo({
              center: [pose.lng, pose.lat],
              duration: 420,
              padding: getMobileCameraPadding(),
            });
          }
        }
      }
    };

    if (streetviewRef.current && cameraPoseBus.current) {
      handlePose(cameraPoseBus.current);
    }

    return cameraPoseBus.subscribe(handlePose);
  }, [cameraPoseBus, mapLoaded]);

  // Explicit "Center map on camera" action from Street View HUD
  useEffect(() => {
    if (!centerOnCameraTrigger || !mapInstance.current || !cameraPoseBus?.current) return;
    const { lng, lat } = cameraPoseBus.current;
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
    const map = mapInstance.current;
    map.easeTo({
      center: [lng, lat],
      zoom: Math.max(map.getZoom(), 18),
      duration: 450,
      padding: getMobileCameraPadding(),
    });
  }, [centerOnCameraTrigger]);

  useEffect(() => {
    if (mapInstance.current && mapLoaded) {
      mapInstance.current.resize();
    }
  }, [mapLoaded, streetview, isMobile]);

  // Track whether the active pointer/touch gesture started on the MapLibre canvas
  useEffect(() => {
    const onPointerOrTouchStart = (evt) => {
      const canvas = mapInstance.current?.getCanvas?.();
      lastPointerDownOnCanvasRef.current = Boolean(canvas && evt.target === canvas);
    };
    window.addEventListener("pointerdown", onPointerOrTouchStart, true);
    window.addEventListener("touchstart", onPointerOrTouchStart, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerOrTouchStart, true);
      window.removeEventListener("touchstart", onPointerOrTouchStart, true);
    };
  }, []);

  // Keep MapLibre canvas sized properly across container resizes (split view, orientation changes, desktop splitter)
  useEffect(() => {
    if (!mapRef.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (mapInstance.current) {
        mapInstance.current.resize();
      }
    });
    observer.observe(mapRef.current);
    return () => observer.disconnect();
  }, []);

    
  return (
    <div className="w-full h-full">
      <div ref={mapRef} className="w-full h-full" />
    </div>
  );
};

export default MapComponent;
