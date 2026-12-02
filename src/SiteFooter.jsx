import { Container, Flex, Separator, Text } from "@radix-ui/themes";
import React from "react";
import { Link } from "react-router-dom";
import { useAuth } from "./contexts/AuthContext";
import apps from "./data/apps";
import Icon from "./components/Icon";
import { GitHubLogoIcon } from "@radix-ui/react-icons";

const SiteFooter = () => {
  const { isAuthenticated, isInGroup } = useAuth();

  let filteredApps = Object.keys(apps).filter((app) => {
    if (apps[app].private && !isAuthenticated) return false;
    if (apps[app].group && !isInGroup(apps[app].group)) return false;
    return true;
  });

  return (
    <footer className="px-4 py-6 sm:p-6 border-t border-gray-300/70">
      <Container size={"5"}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-6">
          <Flex direction={"column"} gap={"1"}>
            <Text size="2" weight={"bold"} className="mb-1 text-gray-900">
              Tools
            </Text>
            {filteredApps.map((key) => {
              return (
                <Link to={apps[key].url} key={key} className="py-0.5">
                  <Flex align="center" gap="2">
                    <Icon name={apps[key].icon} />
                    <Text size={"2"}>{apps[key].name}</Text>
                  </Flex>
                </Link>
              );
            })}
          </Flex>

          <Flex direction={"column"} gap={"1"}>
            <Text size="2" weight={"bold"} className="mb-1 text-gray-900">
              Base Units
            </Text>
            <Link to="/base-unit/address" className="py-0.5">
              <Text size={"2"}>Addresses</Text>
            </Link>
            <Link to="/base-unit/building" className="py-0.5">
              <Text size={"2"}>Buildings</Text>
            </Link>
            <Link to="/base-unit/parcel" className="py-0.5">
              <Text size={"2"}>Parcels</Text>
            </Link>
            <Link to="/base-unit/street" className="py-0.5">
              <Text size={"2"}>Streets</Text>
            </Link>
          </Flex>

          <Flex direction={"column"} gap={"1"}>
            <Text size="2" weight={"bold"} className="mb-1 text-gray-900">
              Resources
            </Text>
            <Link to="/about" className="py-0.5">
              <Text size={"2"}>About the base units</Text>
            </Link>
            <a
              href="https://data.detroitmi.gov/"
              target="_blank"
              rel="noopener noreferrer"
              className="py-0.5"
            >
              <Text size={"2"}>Open Data Portal</Text>
            </a>
          </Flex>

          <Flex direction="column" gap="1">
            <Text size="2" weight={"bold"} className="mb-1 text-gray-900">
              About this site
            </Text>
            <a
              href="https://github.com/CityOfDetroit/base-unit-tools"
              target="_blank"
              rel="noopener noreferrer"
              className="py-0.5"
            >
              <Flex direction="row" align="center" gap={"1"}>
                <Text size={"2"}>View on GitHub</Text>
                <GitHubLogoIcon />
              </Flex>
            </a>
            <a
              href="https://app.smartsheet.com/b/form/6919c51a844448e2a6811f04a6267292"
              target="_blank"
              rel="noopener noreferrer"
              className="py-0.5"
            >
              <Flex direction="row" align="center" gap={"1"}>
                <Text size={"2"}>Contact / feedback</Text>
              </Flex>
            </a>
          </Flex>
        </div>
        <Separator size="4" className="my-4 w-full" />
        <Flex align={"center"} className="w-full" justify={"center"}>
          <Text size={"1"} color="gray">
            City of Detroit, {new Date().getFullYear()}
          </Text>
        </Flex>
      </Container>
    </footer>
  );
};

export default SiteFooter;
