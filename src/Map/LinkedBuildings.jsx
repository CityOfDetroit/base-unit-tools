import React, { useState } from "react";
import layers from "../data/layers";
import {
  ArrowRightIcon,
  CaretDownIcon,
  CaretRightIcon,
  CubeIcon,
} from "@radix-ui/react-icons";
import { Link } from "react-router-dom";
import { Box, Flex, Text, Card, Separator } from "@radix-ui/themes";
import * as Collapsible from "@radix-ui/react-collapsible";
import { formatBaseUnitId } from "../lib/baseUnits.mjs";

const LinkedBuildings = ({ layer, linkedBuildings = [], loading = false }) => {
  const [open, setOpen] = useState(true);

  return (
    <Collapsible.Root open={open} onOpenChange={setOpen}>
      <Box>
        <Card style={{ backgroundColor: layers.building.bg_color }}>
          <Flex align={"center"} gap={"2"} className="dark:text-slate-700">
            <CubeIcon />
            <Text size="2" weight={"medium"}>
              {!loading
                ? `${
                    linkedBuildings.length === 0 ? "No" : linkedBuildings.length
                  } buildings linked to this ${layer}`
                : "loading ..."}
            </Text>
            {linkedBuildings.length > 0 && (
              <Collapsible.Trigger asChild>
                <button
                  type="button"
                  aria-label={open ? "Collapse linked buildings" : "Expand linked buildings"}
                  className="ml-auto p-1.5 -mr-1.5 rounded hover:bg-black/10 active:bg-black/15"
                >
                  {open ? <CaretDownIcon /> : <CaretRightIcon />}
                </button>
              </Collapsible.Trigger>
            )}
          </Flex>
        </Card>

        {!loading && linkedBuildings.length > 0 && (
          <Collapsible.Content>
            <Flex
              direction={"column"}
              p={"2"}
              className="max-h-48 lg:max-h-96 overflow-auto"
            >
              {linkedBuildings.map((building, idx) => {
                const props = building.properties;
                const bid = props?.building_id ?? building.id;
                return (
                  <div key={bid}>
                    <Flex
                      direction={"row"}
                      justify={"start"}
                      align={"center"}
                      gap="3"
                      className="py-1"
                    >
                      <Text size="2" weight={"bold"} className="flex-1 min-w-0 break-words">
                        {bid}
                      </Text>
                      <Link
                        to={`/map?id=${encodeURIComponent(bid)}&layer=building`}
                        className="no-underline hover:no-underline shrink-0"
                      >
                        <Box
                          className="rounded-full px-1"
                          style={{
                            backgroundColor: layers.building.bg_color,
                            opacity: 0.5,
                          }}
                        >
                          <Flex>
                            <Text
                              size="1"
                              weight={"bold"}
                              className="text-black p-1 font-mono"
                            >
                              {formatBaseUnitId("building", bid)}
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
                    {idx + 1 < linkedBuildings.length && (
                      <Separator size={"4"} my="1" />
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

export default LinkedBuildings;
