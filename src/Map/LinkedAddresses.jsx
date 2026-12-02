import React, { useState } from "react";
import layers from "../data/layers";
import {
  ArrowRightIcon,
  CaretDownIcon,
  CaretRightIcon,
  DownloadIcon,
  SewingPinFilledIcon,
} from "@radix-ui/react-icons";
import { Link } from "react-router-dom";
import { Box, Flex, Text, Card, Separator } from "@radix-ui/themes";
import * as Collapsible from "@radix-ui/react-collapsible";
import { CSVLink } from "react-csv";
import {
  formatAddressLine,
  formatAddressesForCsv,
  formatBaseUnitId,
} from "../lib/baseUnits.mjs";

const LinkedAddresses = ({ layer, linkedAddresses = [], loading = false }) => {
  const [open, setOpen] = useState(true);

  if (layer === "address") {
    return null;
  }

  const formattedData = formatAddressesForCsv(linkedAddresses);

  return (
    <Collapsible.Root open={open} onOpenChange={setOpen}>
      <Box>
        <Card style={{ backgroundColor: layers.address.bg_color }}>
          <Flex align={"center"} gap={"2"} className="dark:text-slate-700">
            <SewingPinFilledIcon className="shrink-0" />
            <Text size="2" weight={"medium"} className="min-w-0">
              {!loading
                ? `${
                    linkedAddresses.length === 0 ? "No" : linkedAddresses.length
                  } addresses linked to this ${layer}`
                : "loading ..."}
            </Text>
            {linkedAddresses.length > 0 && (
              <Collapsible.Trigger asChild>
                <button
                  type="button"
                  aria-label={open ? "Collapse linked addresses" : "Expand linked addresses"}
                  className="ml-auto p-1.5 -mr-1.5 rounded hover:bg-black/10 active:bg-black/15 cursor-pointer shrink-0"
                >
                  {open ? <CaretDownIcon /> : <CaretRightIcon />}
                </button>
              </Collapsible.Trigger>
            )}
          </Flex>
          {!loading && formattedData.length > 1 && (
            <Flex justify="end" mt="1" className="dark:text-slate-700">
              <CSVLink
                data={formattedData}
                filename={`linked_addresses_${new Date().getTime()}.csv`}
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 text-[11px] font-medium opacity-80 hover:opacity-100 no-underline hover:no-underline transition-opacity whitespace-nowrap"
                style={{ color: "inherit" }}
              >
                <DownloadIcon width="12" height="12" />
                <span>export .csv</span>
              </CSVLink>
            </Flex>
          )}
        </Card>

        {!loading && linkedAddresses.length > 0 && (
          <Collapsible.Content>
            <Flex
              direction={"column"}
              p={"2"}
              className="max-h-48 lg:max-h-96 overflow-auto"
            >
              {linkedAddresses.map((address, idx) => {
                const props = address.properties;
                return (
                  <div key={props.address_id}>
                    <Flex
                      direction={"row"}
                      justify={"start"}
                      align={"center"}
                      gap="3"
                      className="py-1"
                    >
                      <Text size="2" weight={"bold"} className="flex-1 min-w-0 break-words">
                        {formatAddressLine(props)}
                      </Text>
                      <Link
                        to={`/map?id=${encodeURIComponent(props.address_id)}&layer=address`}
                        className="no-underline hover:no-underline shrink-0"
                      >
                        <Box
                          className="rounded-full px-1"
                          style={{
                            backgroundColor: layers.address.bg_color,
                            opacity: 0.5,
                          }}
                        >
                          <Flex>
                            <Text
                              size="1"
                              weight={"bold"}
                              className="text-black p-1 font-mono"
                            >
                              {formatBaseUnitId("address", props.address_id)}
                            </Text>
                            <ArrowRightIcon
                              height="22"
                              width="22"
                              className="text-black p-1"
                            />
                          </Flex>
                        </Box>
                      </Link>
                    </Flex>
                    {idx + 1 < linkedAddresses.length && (
                      <Separator size={"4"} my={"1"} />
                    )}
                  </div>
                );
              })}
            </Flex>
          </Collapsible.Content>
        )}
      </Box>
    </Collapsible.Root>
  );
};

export default LinkedAddresses;
