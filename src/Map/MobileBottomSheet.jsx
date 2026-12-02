import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  Cross2Icon,
} from "@radix-ui/react-icons";
import { Spinner } from "@radix-ui/themes";
import layers from "../data/layers";
import { formatBaseUnitId, formatBaseUnitTitle } from "../lib/baseUnits.mjs";
import { icons } from "./FeatureTable";

const EMPTY_COLLAPSED_PX = 52;
const SELECTED_COLLAPSED_PX = 76;

const MODE_PROMPTS = {
  all: "Tap a parcel, building, or street to inspect",
  parcel: "Tap any parcel on the map to inspect",
  building: "Tap any building footprint to inspect",
  street: "Tap any street segment to inspect",
  none: "Base unit layers hidden — switch mode to inspect",
};

const MobileBottomSheet = ({
  snap,
  setSnap,
  layer,
  feature,
  loading,
  mode,
  onClear,
  children,
}) => {
  const sheetRef = useRef(null);
  const scrollRef = useRef(null);
  const dragState = useRef(null);
  const [dragHeightPx, setDragHeightPx] = useState(null);

  const hasSelection = Boolean(feature || loading);
  const collapsedPx = hasSelection ? SELECTED_COLLAPSED_PX : EMPTY_COLLAPSED_PX;
  const lyr = layers[layer];

  // Reset scroll to top when switching features
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [feature, layer]);

  const getContainerHeight = () => {
    const parent = sheetRef.current?.parentElement;
    return parent ? parent.clientHeight : window.innerHeight * 0.85;
  };

  const getTargetHeightStyle = () => {
    if (dragHeightPx !== null) {
      return `${dragHeightPx}px`;
    }
    if (snap === "collapsed") return `${collapsedPx}px`;
    if (snap === "half") return "48%";
    return "100%";
  };

  const startDrag = (clientY, pointerId, captureEl) => {
    const containerH = getContainerHeight();
    const currentH = sheetRef.current?.getBoundingClientRect().height || collapsedPx;
    dragState.current = {
      startY: clientY,
      startH: currentH,
      containerH,
      lastY: clientY,
      lastTime: performance.now(),
      velocityY: 0,
      moved: false,
    };
    if (captureEl && pointerId !== undefined) {
      try {
        captureEl.setPointerCapture(pointerId);
      } catch {
        // ignore if unsupported
      }
    }
  };

  const moveDrag = (clientY) => {
    const state = dragState.current;
    if (!state) return;
    const dy = clientY - state.startY;
    if (Math.abs(dy) > 4) state.moved = true;

    const now = performance.now();
    const dt = Math.max(now - state.lastTime, 1);
    state.velocityY = (clientY - state.lastY) / dt; // px/ms, positive = dragging down
    state.lastY = clientY;
    state.lastTime = now;

    const maxH = state.containerH * 0.92;
    const nextH = Math.max(collapsedPx, Math.min(maxH, state.startH - dy));
    setDragHeightPx(nextH);
  };

  const endDrag = () => {
    const state = dragState.current;
    if (!state) return;
    dragState.current = null;

    if (!state.moved) {
      setDragHeightPx(null);
      return;
    }

    const finalH = dragHeightPx ?? state.startH;
    const ratio = finalH / state.containerH;
    const v = state.velocityY; // positive = downward flick, negative = upward flick

    let nextSnap = snap;
    if (v > 0.45) {
      // Fast flick down
      nextSnap = snap === "full" ? "half" : "collapsed";
    } else if (v < -0.45) {
      // Fast flick up
      nextSnap = snap === "collapsed" ? "half" : "full";
    } else {
      // Nearest snap point
      if (ratio < 0.28) {
        nextSnap = "collapsed";
      } else if (ratio < 0.68) {
        nextSnap = "half";
      } else {
        nextSnap = "full";
      }
    }

    // If no feature is selected, don't snap to full empty sheet unless half
    if (!hasSelection && nextSnap === "full") {
      nextSnap = "collapsed";
    }

    setDragHeightPx(null);
    setSnap(nextSnap);
  };

  const handleHeaderPointerDown = (e) => {
    // Don't hijack clicks on buttons inside the header
    if (e.target.closest("button")) return;
    startDrag(e.clientY, e.pointerId, e.currentTarget);
  };

  const handleHeaderPointerMove = (e) => {
    if (!dragState.current) return;
    moveDrag(e.clientY);
  };

  const handleHeaderPointerUp = () => {
    endDrag();
  };

  const handleToggleSnap = () => {
    if (!hasSelection) {
      setSnap("collapsed");
      return;
    }
    if (snap === "collapsed") setSnap("half");
    else if (snap === "half") setSnap("full");
    else setSnap("half");
  };

  // Feature summary string for collapsed/header bar
  const featureId =
    feature && lyr ? formatBaseUnitId(layer, feature.properties?.[lyr.id_column]) : "";
  const primaryTitle = feature ? formatBaseUnitTitle(feature, layer) : null;

  return (
    <section
      ref={sheetRef}
      aria-label="Feature details"
      style={{ height: getTargetHeightStyle() }}
      className={`absolute inset-x-0 bottom-0 ${
        snap === "full" || dragHeightPx !== null ? "z-30" : "z-20"
      } ${
        snap === "full" && dragHeightPx === null ? "rounded-t-none" : "rounded-t-2xl"
      } flex flex-col bg-white shadow-[0_-6px_24px_rgba(0,0,0,0.15)] border-t border-gray-200/90 overflow-hidden ${
        dragHeightPx === null ? "transition-[height] duration-200 ease-out" : ""
      }`}
    >
      {/* Drag Handle & Sheet Top Bar */}
      <div
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={handleHeaderPointerUp}
        className="shrink-0 bg-white touch-none select-none cursor-grab active:cursor-grabbing"
      >
        {/* Drag pill (standalone when collapsed, or integrated into compact action strip when open) */}
        {!(hasSelection && snap !== "collapsed") && (
          <div
            onClick={handleToggleSnap}
            className="flex justify-center pt-2.5 pb-1.5"
          >
            <div className="w-10 h-1 rounded-full bg-gray-300" />
          </div>
        )}

        {/* Empty / prompt state when no feature is selected */}
        {!hasSelection && (
          <div className="px-4 pb-2.5 flex items-center justify-center gap-2 text-xs text-gray-600">
            <span className="w-2 h-2 rounded-full bg-[#004445]/60 shrink-0" />
            <span className="truncate">{MODE_PROMPTS[mode] || MODE_PROMPTS.all}</span>
          </div>
        )}

        {/* Compact summary bar when collapsed with an active selection */}
        {hasSelection && snap === "collapsed" && (
          <div
            onClick={() => setSnap("half")}
            className="px-3.5 pb-2.5 flex items-center gap-2.5"
          >
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
              style={{
                backgroundColor: lyr?.bg_color || "#e5e7eb",
                color: layer === "street" ? "#ffffff" : "#111827",
              }}
            >
              {loading ? <Spinner size="1" /> : icons[layer]}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  {lyr?.label || "Feature"}
                </span>
                {featureId && (
                  <span className="text-xs font-mono text-gray-500 truncate">
                    {featureId}
                  </span>
                )}
              </div>
              <div className="text-sm font-semibold text-gray-900 truncate">
                {loading ? "Loading feature..." : primaryTitle || featureId}
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSnap("half");
              }}
              aria-label="Expand details"
              className="p-2 rounded-full text-gray-500 hover:bg-gray-100 active:bg-gray-200 shrink-0"
            >
              <ChevronUpIcon width="18" height="18" />
            </button>
            {onClear && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClear();
                }}
                aria-label="Clear selection"
                className="p-2 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 active:bg-gray-200 shrink-0"
              >
                <Cross2Icon width="16" height="16" />
              </button>
            )}
          </div>
        )}

        {/* Single sleek drag handle + controls strip when half or full (flows directly into the sticky FeatureTable header) */}
        {hasSelection && snap !== "collapsed" && (
          <div className="relative h-8 px-3 flex items-center justify-end">
            <div
              onClick={handleToggleSnap}
              className="absolute left-1/2 -translate-x-1/2 py-2 px-4 cursor-pointer"
            >
              <div className="w-10 h-1 rounded-full bg-gray-300" />
            </div>
            <div className="flex items-center gap-0.5 shrink-0 relative z-10">
              <button
                type="button"
                onClick={() => setSnap(snap === "full" ? "half" : "full")}
                aria-label={snap === "full" ? "Half height" : "Expand full height"}
                className="p-1 rounded-full text-gray-500 hover:bg-gray-100 active:bg-gray-200 transition-colors"
              >
                {snap === "full" ? (
                  <ChevronDownIcon width="15" height="15" />
                ) : (
                  <ChevronUpIcon width="15" height="15" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setSnap("collapsed")}
                aria-label="Minimize panel"
                className="px-1.5 py-0.5 rounded-md text-[11px] font-semibold text-gray-600 hover:bg-gray-100 active:bg-gray-200 transition-colors"
              >
                Map
              </button>
              {onClear && (
                <button
                  type="button"
                  onClick={onClear}
                  aria-label="Clear selection"
                  className="p-1 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 active:bg-gray-200 transition-colors"
                >
                  <Cross2Icon width="14" height="14" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Scrollable sheet body */}
      {hasSelection && snap !== "collapsed" && (
        <div
          ref={scrollRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pt-0 pb-6 flex flex-col gap-2.5 [&>*]:shrink-0"
        >
          {children}
        </div>
      )}
    </section>
  );
};

export default MobileBottomSheet;
