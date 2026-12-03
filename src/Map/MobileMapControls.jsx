import React, { useState } from "react";
import { Select, Spinner } from "@radix-ui/themes";
import {
  CalendarIcon,
  CameraIcon,
  Cross2Icon,
  CursorArrowIcon,
  LayersIcon,
  MagnifyingGlassIcon,
} from "@radix-ui/react-icons";
import MapGeocoder from "./MapGeocoder";
import ApproximateLocationBanner from "./ApproximateLocationBanner";
import layers from "../data/layers";
import { suppressNextGhostClick } from "../lib/touchGhostClick.mjs";

const BASEMAP_OPTIONS = [
  { value: "streets", label: "Streets" },
  { value: "satellite", label: "Satellite" },
  { value: "linen", label: "Linen" },
];

const MODE_OPTIONS = [
  { value: "all", label: "All layers", shortLabel: "All" },
  { value: "parcel", label: "Parcel only", shortLabel: "Parcel" },
  { value: "building", label: "Building only", shortLabel: "Building" },
  { value: "street", label: "Street only", shortLabel: "Street" },
  { value: "none", label: "Hide layers", shortLabel: "No layers" },
];

const formatDate = (d) =>
  new Date(`${d}T00:00`).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

const MobileMapControls = ({
  geocodeRefetch,
  geocodeError,
  geocodeLoading,
  clearGeocodeError,
  refetch,
  style,
  setStyle,
  mode,
  setMode,
  streetview,
  setStreetview,
  captureDates,
  until,
  setUntil,
  canPickDate,
  approximateBanner,
  onDismissApproximateBanner,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);

  const showFullSearch = searchOpen || Boolean(geocodeError);
  const activeModeObj = MODE_OPTIONS.find((o) => o.value === mode) || MODE_OPTIONS[0];
  const activeBasemapObj = BASEMAP_OPTIONS.find((o) => o.value === style) || BASEMAP_OPTIONS[0];
  const shownDate = captureDates?.find((d) => !until || d <= until);
  const modeDotColor = layers[mode]?.color;

  const closeSearch = () => {
    clearGeocodeError?.();
    setSearchOpen(false);
  };

  return (
    <div className="absolute top-2.5 inset-x-2.5 z-20 pointer-events-none flex flex-col gap-1.5">
      {showFullSearch ? (
        /* Expanded search bar */
        <div className="pointer-events-auto flex items-start gap-1.5">
          <div className="flex-1 min-w-0">
            <MapGeocoder
              variant="floating"
              geocodeRefetch={geocodeRefetch}
              geocodeError={geocodeError}
              geocodeLoading={geocodeLoading}
              clearGeocodeError={clearGeocodeError}
              refetch={refetch}
              autoFocus
              onSearchSubmitted={() => setSearchOpen(false)}
            />
          </div>
          <button
            type="button"
            onClick={closeSearch}
            aria-label="Close search"
            className="h-[46px] w-[42px] inline-flex items-center justify-center rounded-xl bg-white/95 backdrop-blur-md shadow-md border border-gray-200/90 text-gray-600 active:bg-gray-100 shrink-0"
          >
            <Cross2Icon width="16" height="16" />
          </button>
        </div>
      ) : (
        /* Single compact floating pill bar */
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar px-0.5 py-1 pointer-events-auto">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search address, parcel ID, or intersection"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-white/95 backdrop-blur-md text-gray-800 border border-gray-200/90 shadow-sm active:bg-gray-100 shrink-0"
          >
            {geocodeLoading ? (
              <Spinner size="1" />
            ) : (
              <MagnifyingGlassIcon width="15" height="15" className="text-gray-700" />
            )}
          </button>

        {/* Basemap selector pill */}
        <Select.Root value={style} onValueChange={setStyle}>
          <Select.Trigger
            aria-label="Basemap style"
            variant="ghost"
            style={{ height: 32, paddingTop: 0, paddingBottom: 0, boxSizing: "border-box" }}
            className={`!m-0 !h-8 !py-0 !px-3 !rounded-full !text-xs !font-medium !shadow-sm !border !gap-1.5 shrink-0 whitespace-nowrap !cursor-pointer ${
              style !== "streets"
                ? "!bg-[#004445] !text-white !border-[#004445]"
                : "!bg-white/95 !backdrop-blur-md !text-gray-800 !border-gray-200/90"
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <LayersIcon width="13" height="13" />
              <span>{activeBasemapObj.label}</span>
            </span>
          </Select.Trigger>
          <Select.Content
            position="popper"
            sideOffset={6}
            onPointerUp={suppressNextGhostClick}
            onPointerDownOutside={(e) =>
              suppressNextGhostClick(e.detail?.originalEvent)
            }
          >
            {BASEMAP_OPTIONS.map((opt) => (
              <Select.Item key={opt.value} value={opt.value}>
                {opt.label}
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>

        {/* Select Mode pill */}
        <Select.Root value={mode} onValueChange={setMode}>
          <Select.Trigger
            aria-label="Selection mode"
            variant="ghost"
            style={{ height: 32, paddingTop: 0, paddingBottom: 0, boxSizing: "border-box" }}
            className={`!m-0 !h-8 !py-0 !px-3 !rounded-full !text-xs !font-medium !shadow-sm !border !gap-1.5 shrink-0 whitespace-nowrap !cursor-pointer ${
              mode !== "all"
                ? "!bg-[#004445] !text-white !border-[#004445]"
                : "!bg-white/95 !backdrop-blur-md !text-gray-800 !border-gray-200/90"
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              {modeDotColor ? (
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/80 shrink-0"
                  style={{ backgroundColor: modeDotColor }}
                />
              ) : (
                <CursorArrowIcon width="13" height="13" />
              )}
              <span>{activeModeObj.shortLabel}</span>
            </span>
          </Select.Trigger>
          <Select.Content
            position="popper"
            sideOffset={6}
            onPointerUp={suppressNextGhostClick}
            onPointerDownOutside={(e) =>
              suppressNextGhostClick(e.detail?.originalEvent)
            }
          >
            {MODE_OPTIONS.map((opt) => (
              <Select.Item key={opt.value} value={opt.value}>
                {opt.label}
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>

        {/* Street View toggle pill */}
        <button
          type="button"
          onClick={() => setStreetview(!streetview)}
          aria-pressed={streetview}
          className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-medium shadow-sm border transition-colors shrink-0 whitespace-nowrap ${
            streetview
              ? "bg-[#004445] text-white border-[#004445]"
              : "bg-white/95 backdrop-blur-md text-gray-800 border-gray-200/90 active:bg-gray-100"
          }`}
        >
          <CameraIcon
            width="13"
            height="13"
            style={streetview ? { color: "#feb70d" } : undefined}
          />
          <span>Street View</span>
        </button>

        {/* Imagery date pill (satellite only) */}
        {style === "satellite" && captureDates?.length > 0 && shownDate && (
          canPickDate ? (
            <Select.Root
              value={until ? shownDate : "latest"}
              onValueChange={(v) => setUntil(v === "latest" ? null : v)}
            >
              <Select.Trigger
                aria-label="Imagery capture date"
                variant="ghost"
                style={{ height: 32, paddingTop: 0, paddingBottom: 0, boxSizing: "border-box" }}
                className="!m-0 !h-8 !py-0 !px-3 !rounded-full !text-xs !font-medium !shadow-sm !border !bg-white/95 !backdrop-blur-md !text-gray-800 !border-gray-200/90 shrink-0 whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-1.5">
                  <CalendarIcon width="13" height="13" />
                  <span>{formatDate(shownDate)}</span>
                </span>
              </Select.Trigger>
              <Select.Content
                position="popper"
                sideOffset={6}
                onPointerUp={suppressNextGhostClick}
                onPointerDownOutside={(e) =>
                  suppressNextGhostClick(e.detail?.originalEvent)
                }
              >
                <Select.Item value="latest">
                  Latest ({formatDate(captureDates[0])})
                </Select.Item>
                <Select.Separator />
                {captureDates.map((d) => (
                  <Select.Item key={d} value={d}>
                    {formatDate(d)}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          ) : (
            <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-medium bg-white/95 backdrop-blur-md text-gray-700 border border-gray-200/90 shadow-sm shrink-0 whitespace-nowrap">
              <CalendarIcon width="13" height="13" />
              <span>{formatDate(shownDate)}</span>
            </span>
          )
        )}
        </div>
      )}

      {approximateBanner && !showFullSearch && (
        <div className="pr-11 flex justify-start pointer-events-none">
          <ApproximateLocationBanner
            match={approximateBanner}
            onDismiss={onDismissApproximateBanner}
            className="pointer-events-auto"
          />
        </div>
      )}
    </div>
  );
};

export default MobileMapControls;
