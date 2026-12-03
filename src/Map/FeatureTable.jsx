import {
  AspectRatioIcon,
  CheckCircledIcon,
  CheckIcon,
  CopyIcon,
  Cross2Icon,
  CubeIcon,
  DoubleArrowRightIcon,
  Link1Icon,
  SewingPinIcon,
} from "@radix-ui/react-icons";
import { Flex, Spinner, Text, Tooltip } from "@radix-ui/themes";
import React, { useState } from "react";
import layers from "../data/layers";
import {
  buildFeatureWhere,
  formatBaseUnitId,
  formatBaseUnitTitle,
} from "../lib/baseUnits.mjs";
import Address from "./Address";
import Building from "./Building";
import Parcel from "./Parcel";
import Street from "./Street";
import IssueReporter from "./IssueReporter";

export const icons = {
  parcel: <AspectRatioIcon style={{ height: 22, width: 22 }} />,
  building: <CubeIcon style={{ height: 22, width: 22 }} />,
  address: <SewingPinIcon style={{ height: 22, width: 22 }} />,
  street: <DoubleArrowRightIcon style={{ height: 22, width: 22 }} />,
};

export const getFeatureTitle = formatBaseUnitTitle;

export const FeatureActions = ({ feature, layer, className = "" }) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const lyr = layers[layer];
  if (!lyr || !feature) return null;

  const rawId = feature?.properties?.[lyr.id_column];
  const dataSourceUrl =
    rawId !== undefined && rawId !== null
      ? `${lyr.endpoint}/query?where=${encodeURIComponent(
          buildFeatureWhere(layer, rawId, lyr.id_column)
        )}&outFields=*&f=html`
      : lyr.endpoint;
  const permalinkPath = `/map?id=${encodeURIComponent(rawId ?? "")}&layer=${layer}`;

  const copyLink = () => {
    navigator.clipboard
      ?.writeText(`${window.location.origin}${permalinkPath}`)
      .then(() => {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1600);
      })
      .catch(() => {});
  };

  return (
    <div
      className={`flex items-center justify-between flex-wrap gap-2 text-gray-600 ${className}`}
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={copyLink}
          className="inline-flex items-center gap-1 text-[11px] font-medium opacity-80 hover:opacity-100 cursor-pointer transition-opacity"
        >
          {copiedLink ? (
            <>
              <CheckIcon width="12" height="12" className="text-emerald-600" />
              <span>copied</span>
            </>
          ) : (
            <>
              <Link1Icon width="12" height="12" />
              <span>permalink</span>
            </>
          )}
        </button>
        <a
          href={dataSourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[11px] font-medium opacity-80 hover:opacity-100 no-underline hover:no-underline transition-opacity"
          style={{ color: "inherit" }}
        >
          <CheckCircledIcon width="12" height="12" />
          <span>source</span>
        </a>
      </div>
      <IssueReporter feature={feature} layer={layer} />
    </div>
  );
};

const FeatureTable = ({
  layer,
  loading,
  feature,
  refetch,
  onClear,
  showClear = false,
  showHeaderActions = true,
}) => {
  const [copiedId, setCopiedId] = useState(false);

  let lyr = layers[layer];

  if (!lyr) {
    return null;
  }

  const rawId = feature?.properties?.[lyr.id_column];
  const featureId = formatBaseUnitId(layer, rawId);
  const title = formatBaseUnitTitle(feature, layer);
  const isDarkBadge = layer === "street";

  const copyText = (text, setFlag) => {
    if (!text) return;
    navigator.clipboard
      ?.writeText(String(text))
      .then(() => {
        setFlag(true);
        setTimeout(() => setFlag(false), 1600);
      })
      .catch(() => {});
  };

  return (
    <>
      <div className="sticky top-0 z-10 -mx-3 px-4 pt-1.5 pb-2 md:pt-3 md:pb-2.5 bg-white border-b border-gray-200 text-gray-900">
        <Flex align={"center"} justify={"start"} gap={"3"}>
          <div
            className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
            style={{
              backgroundColor: lyr.bg_color,
              color: isDarkBadge ? "#ffffff" : "#111827",
            }}
          >
            {loading ? <Spinner size="2" /> : icons[layer]}
          </div>
          {feature ? (
            <Flex className="w-full min-w-0" direction={"column"} align={"start"} gap="0">
              <Flex align="center" justify={"between"} gap="2" className="w-full">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                  {lyr.label}
                </span>
                <Flex align="center" gap="1" className="shrink-0">
                  {rawId !== undefined && rawId !== null && (
                    <Tooltip content={copiedId ? "Copied!" : "Copy ID"}>
                      <button
                        type="button"
                        onClick={() => copyText(rawId, setCopiedId)}
                        className="inline-flex items-center gap-1 rounded-md py-0.5 px-2 font-mono text-xs font-semibold bg-gray-100 hover:bg-gray-200/80 text-gray-800 cursor-pointer transition-colors"
                      >
                        <span>{loading ? "loading ..." : featureId}</span>
                        {copiedId ? (
                          <CheckIcon width="12" height="12" className="text-emerald-600" />
                        ) : (
                          <CopyIcon width="11" height="11" className="text-gray-400" />
                        )}
                      </button>
                    </Tooltip>
                  )}
                  {showClear && onClear && (
                    <Tooltip content="Clear selection">
                      <button
                        type="button"
                        onClick={onClear}
                        aria-label="Clear selection"
                        className="p-1 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
                      >
                        <Cross2Icon width="14" height="14" />
                      </button>
                    </Tooltip>
                  )}
                </Flex>
              </Flex>
              {!loading && title && (
                <div className="text-base font-bold text-gray-900 leading-snug break-words mt-0.5">
                  {title}
                </div>
              )}
            </Flex>
          ) : (
            <Text size={"2"} className="text-gray-600">
              {loading
                ? `Loading ${lyr.singular}...`
                : layer === "address"
                  ? "Search for an address."
                  : `Select a ${layer} on the map, or search for an address.`}
            </Text>
          )}
        </Flex>

        {feature && showHeaderActions && (
          <FeatureActions
            feature={feature}
            layer={layer}
            className="mt-2.5 pt-2 border-t border-gray-100"
          />
        )}
      </div>

      {feature && (
        <Flex
          align={"start"}
          justify={"between"}
          direction={"column"}
          px={"2"}
          pb={"1"}
          gap={"3"}
        >
          {layer === "parcel" && <Parcel parcel={feature} loading={loading} />}
          {layer === "street" && <Street street={feature} />}
          {layer === "building" && <Building building={feature} />}
          {layer === "address" && <Address address={feature} />}
        </Flex>
      )}
    </>
  );
};

export default FeatureTable;
