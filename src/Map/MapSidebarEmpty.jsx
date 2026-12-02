import React from "react";
import { Link } from "react-router-dom";
import { ClockIcon, Cross2Icon } from "@radix-ui/react-icons";
import layers from "../data/layers";

const MapSidebarEmpty = ({ recentFeatures, onClearRecent }) => {
  return (
    <div className="flex flex-col gap-4">
      {/* Getting started hint */}
      <div className="rounded-xl bg-[#004445]/[0.05] border border-[#004445]/15 p-3.5">
        <p className="text-xs font-semibold text-[#004445] py-0">
          Inspect any Detroit base unit
        </p>
        <p className="text-xs text-gray-600 leading-relaxed mt-1 py-0">
          Click a parcel, building, or street on the map, or search by address,
          parcel ID, or intersection above.
        </p>
      </div>

      {/* Recent lookups */}
      {recentFeatures?.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between px-0.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
              <ClockIcon width="12" height="12" />
              <span>Recent</span>
            </span>
            <button
              type="button"
              onClick={onClearRecent}
              className="inline-flex items-center gap-0.5 text-[11px] text-gray-400 hover:text-gray-700"
            >
              <Cross2Icon width="11" height="11" />
              <span>Clear</span>
            </button>
          </div>

          <div className="rounded-xl border border-gray-200/90 bg-white divide-y divide-gray-100 overflow-hidden">
            {recentFeatures.map((item) => {
              const lyr = layers[item.layer];
              return (
                <Link
                  key={`${item.layer}:${item.id}`}
                  to={`/map?id=${encodeURIComponent(item.id)}&layer=${item.layer}`}
                  className="px-2.5 py-2 flex items-center gap-2.5 hover:bg-gray-50 active:bg-gray-100 transition-colors no-underline hover:no-underline"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: lyr?.color || "#004445" }}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-gray-800 truncate">
                      {item.title || item.id}
                    </div>
                    <div className="text-[11px] text-gray-500 flex items-center gap-1.5">
                      <span>{lyr?.label || item.layer}</span>
                      <span className="font-mono text-gray-400 truncate">
                        {item.layer === "parcel" ? item.id : `#${item.id}`}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default MapSidebarEmpty;
