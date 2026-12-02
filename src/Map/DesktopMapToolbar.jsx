import React from "react";
import { SegmentedControl, Select, Tooltip } from "@radix-ui/themes";
import {
  CalendarIcon,
  CameraIcon,
  ColumnsIcon,
  CursorArrowIcon,
  LayersIcon,
  RowsIcon,
} from "@radix-ui/react-icons";
import layers from "../data/layers";

const BASEMAP_OPTIONS = [
  { value: "streets", label: "Streets" },
  { value: "satellite", label: "Satellite" },
  { value: "linen", label: "Linen" },
];

const MODE_OPTIONS = [
  { value: "all", label: "All" },
  { value: "parcel", label: "Parcel" },
  { value: "building", label: "Building" },
  { value: "street", label: "Street" },
  { value: "none", label: "None" },
];

const formatDate = (d) =>
  new Date(`${d}T00:00`).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

const DesktopMapToolbar = ({
  style,
  setStyle,
  mode,
  setMode,
  streetview,
  setStreetview,
  svLayout,
  setSvLayout,
  captureDates,
  until,
  setUntil,
  canPickDate,
}) => {
  const shownDate = captureDates?.find((d) => !until || d <= until);
  const modeDotColor = layers[mode]?.color;

  return (
    <div className="shrink-0 bg-white border-b border-gray-200/90 px-3 py-1.5 flex items-center justify-between gap-2 flex-wrap z-10">
      <div className="flex items-center gap-2.5 flex-wrap">
        {/* Basemap selector */}
        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-500">
            <LayersIcon width="14" height="14" />
            <span className="hidden lg:inline">Basemap</span>
          </span>
          <Select.Root value={style} onValueChange={setStyle} size="1">
            <Select.Trigger variant="surface" className="!cursor-pointer" />
            <Select.Content position="popper">
              {BASEMAP_OPTIONS.map((opt) => (
                <Select.Item key={opt.value} value={opt.value}>
                  {opt.label}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
        </div>

        {/* Imagery capture date (satellite only) */}
        {style === "satellite" && captureDates?.length > 0 && shownDate && (
          <>
            <div className="h-4 w-px bg-gray-200" aria-hidden="true" />
            <div className="flex items-center gap-1.5">
              <CalendarIcon width="14" height="14" className="text-gray-500 shrink-0" />
              {canPickDate ? (
                <Select.Root
                  size="1"
                  value={until ? shownDate : "latest"}
                  onValueChange={(v) => setUntil(v === "latest" ? null : v)}
                >
                  <Select.Trigger placeholder="Imagery date" variant="surface" />
                  <Select.Content position="popper">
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
                <span className="text-xs font-medium text-gray-700">
                  {formatDate(shownDate)}
                </span>
              )}
            </div>
          </>
        )}

        <div className="h-4 w-px bg-gray-200" aria-hidden="true" />

        {/* Select Mode segmented control */}
        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-500">
            {modeDotColor ? (
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: modeDotColor }}
              />
            ) : (
              <CursorArrowIcon width="14" height="14" />
            )}
            <span className="hidden xl:inline">Select</span>
          </span>
          <SegmentedControl.Root value={mode} onValueChange={setMode} size="1">
            {MODE_OPTIONS.map((opt) => (
              <SegmentedControl.Item key={opt.value} value={opt.value}>
                {opt.label}
              </SegmentedControl.Item>
            ))}
          </SegmentedControl.Root>
        </div>
      </div>

      {/* Right actions: Street View toggle + Split orientation */}
      <div className="flex items-center gap-1.5">
        {streetview && (
          <div className="flex items-center rounded-md border border-gray-200 bg-gray-50 p-0.5">
            <Tooltip content="Stack Street View above map">
              <button
                type="button"
                onClick={() => setSvLayout("vertical")}
                aria-label="Stack Street View above map"
                aria-pressed={svLayout === "vertical"}
                className={`p-1 rounded transition-colors ${
                  svLayout === "vertical"
                    ? "bg-white text-[#004445] shadow-xs"
                    : "text-gray-500 hover:text-gray-800"
                }`}
              >
                <RowsIcon width="14" height="14" />
              </button>
            </Tooltip>
            <Tooltip content="Show Street View side by side">
              <button
                type="button"
                onClick={() => setSvLayout("horizontal")}
                aria-label="Show Street View side by side"
                aria-pressed={svLayout === "horizontal"}
                className={`p-1 rounded transition-colors ${
                  svLayout === "horizontal"
                    ? "bg-white text-[#004445] shadow-xs"
                    : "text-gray-500 hover:text-gray-800"
                }`}
              >
                <ColumnsIcon width="14" height="14" />
              </button>
            </Tooltip>
          </div>
        )}

        <button
          type="button"
          onClick={() => setStreetview(!streetview)}
          aria-pressed={streetview}
          className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
            streetview
              ? "bg-[#004445] text-white border-[#004445]"
              : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
          }`}
        >
          <CameraIcon
            width="14"
            height="14"
            style={streetview ? { color: "#feb70d" } : undefined}
          />
          <span>Street View</span>
        </button>
      </div>
    </div>
  );
};

export default DesktopMapToolbar;
