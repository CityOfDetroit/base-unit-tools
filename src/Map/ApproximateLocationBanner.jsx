import React from "react";
import { Cross2Icon, InfoCircledIcon } from "@radix-ui/react-icons";

const ApproximateLocationBanner = ({ match, onDismiss, className = "" }) => {
  if (!match) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-50/95 backdrop-blur-md border border-amber-300/90 text-amber-950 shadow-md text-xs leading-snug max-w-full ${className}`}
    >
      <InfoCircledIcon
        width="14"
        height="14"
        className="text-amber-700 shrink-0"
        aria-hidden="true"
      />
      <span className="min-w-0">
        <span className="font-semibold">Approximate location</span> — no exact
        address match found.
      </span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss approximate location notice"
          className="p-0.5 -mr-0.5 rounded text-amber-700 hover:text-amber-950 hover:bg-amber-200/60 active:bg-amber-200 transition-colors shrink-0 cursor-pointer"
        >
          <Cross2Icon width="13" height="13" />
        </button>
      )}
    </div>
  );
};

export default ApproximateLocationBanner;
