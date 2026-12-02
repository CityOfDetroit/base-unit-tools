import React, { useEffect, useRef, useState } from "react";
import { Spinner, Text } from "@radix-ui/themes";
import {
  Cross2Icon,
  MagnifyingGlassIcon,
  SewingPinIcon,
} from "@radix-ui/react-icons";
import { suggest } from "@esri/arcgis-rest-geocoding";
import { geocoderUrl } from "../hooks/useGeocoder";
import MapControl from "./MapControl";

const PARCEL_REGEX = /^([0,1,2][0-9])([0-9]{6,})([0-9A-Z.\-]{1,})$/i;

const MapGeocoder = ({
  geocodeRefetch,
  geocodeError,
  geocodeLoading = false,
  clearGeocodeError,
  refetch,
  variant = "card",
  autoFocus = false,
  onSearchSubmitted,
}) => {
  const [geocodeValue, setGeocodeValue] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const suggestTimer = useRef(null);
  const suggestSeq = useRef(0);

  useEffect(() => {
    if (autoFocus && inputRef.current) {
      inputRef.current.focus();
    }
  }, [autoFocus]);

  // Dismiss suggestions when tapping/clicking outside
  useEffect(() => {
    const handlePointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  useEffect(() => {
    return () => clearTimeout(suggestTimer.current);
  }, []);

  const submitQuery = (rawQuery) => {
    const query = rawQuery.trim();
    if (!query) return;

    suggestSeq.current += 1;
    clearTimeout(suggestTimer.current);
    setSuggestions([]);
    setShowSuggestions(false);
    setActiveIndex(-1);
    inputRef.current?.blur();

    if (PARCEL_REGEX.test(query)) {
      refetch(query.toUpperCase(), "parcel");
    } else {
      geocodeRefetch(query);
    }

    onSearchSubmitted?.(query);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (activeIndex >= 0 && suggestions[activeIndex]) {
      const picked = suggestions[activeIndex];
      setGeocodeValue(picked);
      submitQuery(picked);
      return;
    }
    submitQuery(geocodeValue);
  };

  const handleChange = (event) => {
    const value = event.target.value;
    setGeocodeValue(value);
    setActiveIndex(-1);
    clearGeocodeError?.();

    const trimmed = value.trim();
    const seq = ++suggestSeq.current;
    clearTimeout(suggestTimer.current);

    if (trimmed.length < 3 || PARCEL_REGEX.test(trimmed)) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    suggestTimer.current = setTimeout(() => {
      suggest(trimmed, {
        endpoint: geocoderUrl,
        params: { maxSuggestions: 5 },
      })
        .then((r) => {
          if (suggestSeq.current !== seq) return;
          const items = (r?.suggestions || []).map((s) => s.text).filter(Boolean);
          setSuggestions(items);
          setShowSuggestions(items.length > 0);
        })
        .catch(() => {
          if (suggestSeq.current !== seq) return;
          setSuggestions([]);
          setShowSuggestions(false);
        });
    }, 180);
  };

  const handleKeyDown = (event) => {
    if (!showSuggestions || suggestions.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (event.key === "Escape") {
      setShowSuggestions(false);
      setActiveIndex(-1);
    }
  };

  const handleClear = () => {
    suggestSeq.current += 1;
    clearTimeout(suggestTimer.current);
    setGeocodeValue("");
    setSuggestions([]);
    setShowSuggestions(false);
    setActiveIndex(-1);
    clearGeocodeError?.();
    inputRef.current?.focus();
  };

  const suggestionsList = showSuggestions && suggestions.length > 0 && (
    <ul
      role="listbox"
      className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden divide-y divide-gray-100"
    >
      {suggestions.map((item, idx) => (
        <li key={item} role="option" aria-selected={idx === activeIndex}>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setGeocodeValue(item);
              submitQuery(item);
            }}
            className={`w-full text-left px-3 py-2.5 flex items-center gap-2.5 text-sm transition-colors ${
              idx === activeIndex
                ? "bg-[#004445]/10 text-[#004445] font-medium"
                : "text-gray-800 hover:bg-gray-50 active:bg-gray-100"
            }`}
          >
            <SewingPinIcon className="w-4 h-4 text-gray-400 shrink-0" />
            <span className="truncate">{item}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  if (variant === "floating") {
    return (
      <div ref={containerRef} className="relative w-full">
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-1.5 bg-white/95 backdrop-blur-md rounded-xl shadow-md border border-gray-200/90 pl-3 pr-1.5 py-1.5 focus-within:ring-2 focus-within:ring-[#004445]/40 focus-within:border-[#004445]"
        >
          <span className="text-gray-500 shrink-0 flex items-center">
            {geocodeLoading ? (
              <Spinner size="2" />
            ) : (
              <MagnifyingGlassIcon width="18" height="18" />
            )}
          </span>
          <input
            ref={inputRef}
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={geocodeValue}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onFocus={() => {
              if (suggestions.length > 0) setShowSuggestions(true);
            }}
            placeholder="Address, parcel ID, or intersection"
            aria-label="Search address, parcel, or intersection"
            className="w-full min-w-0 bg-transparent text-base text-gray-900 placeholder:text-gray-500 outline-none py-1"
          />
          {geocodeValue && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear search"
              className="p-1.5 text-gray-400 hover:text-gray-700 active:bg-gray-100 rounded-full shrink-0"
            >
              <Cross2Icon width="15" height="15" />
            </button>
          )}
          <button
            type="submit"
            disabled={!geocodeValue.trim() || geocodeLoading}
            className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#004445] text-white disabled:opacity-40 active:opacity-90 transition-opacity"
          >
            Go
          </button>
        </form>

        {suggestionsList}

        {geocodeError && (
          <div className="mt-1.5 px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs font-medium flex items-center justify-between gap-2 shadow-sm">
            <span>{geocodeError}</span>
            {clearGeocodeError && (
              <button
                type="button"
                onClick={clearGeocodeError}
                aria-label="Dismiss error"
                className="text-red-500 hover:text-red-700 p-0.5"
              >
                <Cross2Icon width="12" height="12" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative w-full">
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5 w-full">
        <div className="relative flex-1 flex items-center">
          <MagnifyingGlassIcon
            width="15"
            height="15"
            className="absolute left-2.5 text-gray-400 pointer-events-none"
          />
          <input
            ref={inputRef}
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            value={geocodeValue}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onFocus={() => {
              if (suggestions.length > 0) setShowSuggestions(true);
            }}
            placeholder="Address, parcel ID, or intersection"
            aria-label="Search address, parcel, or intersection"
            className="w-full h-9 pl-8 pr-8 text-sm rounded-lg border border-gray-300 bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#004445]/30 focus:border-[#004445]"
          />
          {geocodeLoading ? (
            <span className="absolute right-2.5 flex items-center text-gray-400">
              <Spinner size="1" />
            </span>
          ) : (
            geocodeValue && (
              <button
                type="button"
                onClick={handleClear}
                aria-label="Clear search"
                className="absolute right-1.5 p-1 text-gray-400 hover:text-gray-600 rounded"
              >
                <Cross2Icon width="13" height="13" />
              </button>
            )
          )}
        </div>
        <button
          type="submit"
          disabled={!geocodeValue.trim() || geocodeLoading}
          className="h-9 px-3 rounded-lg text-xs font-semibold bg-[#004445] text-white disabled:opacity-40 hover:opacity-90 transition-opacity shrink-0 cursor-pointer"
        >
          Go
        </button>
      </form>

      {suggestionsList}

      {geocodeError && (
        <Text className="text-red-800 block mt-1.5" size="1" weight="bold">
          {geocodeError}
        </Text>
      )}
    </div>
  );
};

export default MapGeocoder;
