import React from "react";
import { ArrowRightIcon } from "@radix-ui/react-icons";
import { Card, Flex, Text } from "@radix-ui/themes";
import { Link } from "react-router-dom";
import layers from "../data/layers";
import { extractDirectLinks } from "../lib/baseUnits.mjs";
import { icons } from "./FeatureTable";

const RelatedLinks = ({ layer, feature }) => {
  const links = extractDirectLinks(feature, layer);
  if (!links.length) return null;

  return (
    <>
      {links.map(({ targetLayer, displayId, label, url }) => {
        const lyr = layers[targetLayer];
        const textColor = targetLayer === "street" ? "#ffffff" : "#1f2937";
        return (
          <Card
            key={`${targetLayer}:${displayId}`}
            style={{ backgroundColor: lyr.bg_color, color: textColor }}
          >
            <Flex align={"center"} justify={"between"} gap="2">
              <Flex align={"center"} gap={"3"}>
                {icons[targetLayer]}
                <Text size="2" weight={"medium"}>
                  {label}
                </Text>
              </Flex>
              <Link to={url} className="no-underline hover:no-underline shrink-0">
                <Flex
                  className="rounded-full bg-white/85 text-gray-900 hover:bg-white transition-colors"
                  align={"center"}
                  px={"2"}
                  py={"1"}
                  gap={"1"}
                >
                  <Text size={"2"} weight={"bold"} className="font-mono">
                    {displayId}
                  </Text>
                  <ArrowRightIcon />
                </Flex>
              </Link>
            </Flex>
          </Card>
        );
      })}
    </>
  );
};

export default RelatedLinks;
