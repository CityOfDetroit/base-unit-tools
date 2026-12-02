import React, { useEffect, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { Cross1Icon, ReloadIcon } from "@radix-ui/react-icons";

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

const PwaStatus = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      const checkForUpdate = () => {
        if (navigator.onLine) {
          registration.update().catch(() => {});
        }
      };
      const intervalId = window.setInterval(
        checkForUpdate,
        UPDATE_CHECK_INTERVAL_MS
      );
      const onVisibilityChange = () => {
        if (document.visibilityState === "visible") checkForUpdate();
      };
      document.addEventListener("visibilitychange", onVisibilityChange);
      window.addEventListener(
        "beforeunload",
        () => {
          window.clearInterval(intervalId);
          document.removeEventListener("visibilitychange", onVisibilityChange);
        },
        { once: true }
      );
    },
  });

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return (
    <>
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="shrink-0 bg-amber-100 dark:bg-amber-950/90 text-amber-950 dark:text-amber-100 border-b border-amber-300 dark:border-amber-800 px-3 py-1.5 text-xs sm:text-sm text-center"
        >
          You&apos;re offline. Maps, geocoding, and live parcel lookups require
          an internet connection.
        </div>
      )}

      {needRefresh && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-3 sm:right-4 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-50 max-w-sm rounded-lg border border-[#004445]/25 bg-white dark:bg-slate-900 text-gray-900 dark:text-gray-100 shadow-lg px-3.5 py-3 flex items-center gap-3"
        >
          <div className="min-w-0 flex-1 text-xs sm:text-sm leading-snug">
            <div className="font-semibold text-[#004445] dark:text-emerald-300">
              Update available
            </div>
            <div className="text-gray-600 dark:text-gray-300">
              Reload to get the latest version of Base Unit Tools.
            </div>
          </div>
          <button
            type="button"
            onClick={() => updateServiceWorker(true)}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-[#004445] hover:bg-[#003334] text-white text-xs font-semibold px-2.5 py-1.5 transition-colors cursor-pointer"
          >
            <ReloadIcon width="13" height="13" />
            Reload
          </button>
          <button
            type="button"
            onClick={() => setNeedRefresh(false)}
            aria-label="Dismiss update notification"
            className="shrink-0 inline-flex items-center justify-center rounded-md p-1 text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Cross1Icon width="13" height="13" />
          </button>
        </div>
      )}
    </>
  );
};

export default PwaStatus;
