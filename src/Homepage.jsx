import React, { useEffect, useState } from "react";
import { queryFeatures } from "@esri/arcgis-rest-feature-service";
import apps from "./data/apps";
import layers from "./data/layers";
import {
  Box,
  Container,
  Flex,
  Text,
  Heading,
} from "@radix-ui/themes";
import {
  ArrowRightIcon,
  CheckCircledIcon,
  ChevronRightIcon,
  EnterIcon,
  InfoCircledIcon,
} from "@radix-ui/react-icons";
import { Link } from "react-router-dom";
import { useAuth } from "./contexts/AuthContext";
import Icon from "./components/Icon";

// Darker accessible numeral shades matching each base unit's hue on light backgrounds
const COUNT_TEXT_COLORS = {
  address: "#2c5d7c",
  building: "#a53336",
  parcel: "#4d6e23",
  street: "#7a3156",
};

const BigNumber = ({
  label,
  count,
  color,
  loading,
  agoItemId,
  layerNumber,
  unitKey,
}) => {
  const agoItemUrl = `https://detroitmi.maps.arcgis.com/home/item.html?id=${agoItemId}&sublayer=${layerNumber}`;
  const numberColor = COUNT_TEXT_COLORS[unitKey] || color;

  return (
    <div className="bg-white rounded-xl border border-gray-200/90 shadow-xs overflow-hidden flex flex-col transition-all hover:border-gray-300 hover:shadow-sm">
      <Link
        to={`/base-unit/${unitKey}`}
        className="flex-1 px-3 pt-3 pb-2.5 sm:px-4 sm:pt-4 sm:pb-3 flex flex-col items-center text-center no-underline hover:no-underline active:bg-gray-50 transition-colors"
      >
        <span
          className="text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums leading-tight"
          style={{ color: numberColor }}
        >
          {loading ? "—" : count?.toLocaleString()}
        </span>
        <span className="mt-1 inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-gray-700">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: color }}
          />
          <span>{label}</span>
        </span>
      </Link>
      <div className="border-t border-gray-100 px-3 py-1.5 flex items-center justify-between text-[11px] text-gray-500">
        <Link
          to={`/base-unit/${unitKey}`}
          className="font-medium text-gray-600 hover:text-[#004445] no-underline hover:no-underline py-0.5"
        >
          Details →
        </Link>
        <a
          href={agoItemUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-gray-500 hover:text-gray-800 no-underline hover:no-underline py-0.5"
        >
          <CheckCircledIcon width="11" height="11" />
          <span>source</span>
        </a>
      </div>
    </div>
  );
};

const useFeatureCount = (endpoint) => {
  const [count, setCount] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchCount = async () => {
      try {
        const response = await queryFeatures({
          url: endpoint,
          where: "1=1",
          returnCountOnly: true,
        });
        setCount(response.count);
      } catch (error) {
        console.error("Error fetching count:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchCount();
  }, [endpoint]);

  return { count, loading };
};

const Homepage = () => {
  const { isAuthenticated, isInGroup, handleSignIn } = useAuth();

  const addresses = useFeatureCount(layers.address.endpoint);
  const buildings = useFeatureCount(layers.building.endpoint);
  const parcels = useFeatureCount(layers.parcel.endpoint);
  const streets = useFeatureCount(layers.street.endpoint);

  // apps the current user can see, split into general vs. access-gated
  const visibleApps = Object.keys(apps)
    .slice(1)
    .filter((app) => {
      if (apps[app].private && !isAuthenticated) return false;
      if (apps[app].group && !isInGroup(apps[app].group)) return false;
      return true;
    });
  const isRestricted = (app) => apps[app].private || apps[app].group;
  const publicApps = visibleApps.filter((app) => !isRestricted(app));
  const accessibleApps = visibleApps.filter(isRestricted);

  const renderAppCard = (app) => (
    <Link
      to={apps[app].url}
      key={app}
      className="group block no-underline hover:no-underline bg-white rounded-xl border border-gray-200/90 p-3.5 sm:p-4 shadow-xs hover:border-[#004445]/40 hover:shadow-sm active:bg-gray-50 active:scale-[0.99] transition-all"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-lg bg-[#004445]/10 text-[#004445] flex items-center justify-center shrink-0 group-hover:bg-[#004445] group-hover:text-white transition-colors">
          <Icon name={apps[app].icon} width="18" height="18" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm sm:text-base font-semibold text-gray-900 group-hover:text-[#004445] transition-colors">
              {apps[app].name}
            </span>
            <ChevronRightIcon
              width="16"
              height="16"
              className="text-gray-400 group-hover:text-[#004445] group-hover:translate-x-0.5 transition-all shrink-0"
            />
          </div>
          <p className="text-xs sm:text-sm text-gray-600 leading-relaxed mt-0.5 py-0">
            {apps[app].description}
          </p>
        </div>
      </div>
    </Link>
  );

  return (
    <div className="bg-gray-100 dark:bg-gray-800 pb-8">
      {/* Compact Civic Hero Banner */}
      <div
        className="text-white border-b border-[#003334]"
        style={{
          backgroundColor: "#004445",
          backgroundImage:
            "radial-gradient(circle at 85% 20%, rgba(254, 183, 13, 0.14), transparent 45%), linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)",
          backgroundSize: "100% 100%, 24px 24px, 24px 24px",
        }}
      >
        <Container size="2" className="px-4 py-6 sm:py-8">
          <h2 className="cod-style text-xl sm:text-3xl font-extrabold leading-tight text-white">
            Explore Detroit&apos;s Base Units
          </h2>
          <p className="text-sm sm:text-base text-white/85 leading-relaxed mt-2 mb-4 py-0 max-w-xl">
            Base Units are the fundamental addresses, buildings, parcels, and
            streets used to describe our city.
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/map"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold no-underline hover:no-underline shadow-sm active:opacity-90 transition-opacity"
              style={{ backgroundColor: "#feb70d", color: "#003334" }}
            >
              <span>Open the Map</span>
              <ArrowRightIcon width="15" height="15" />
            </Link>
            <Link
              to="/about"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg text-sm font-medium text-white/95 bg-white/10 hover:bg-white/15 active:bg-white/20 no-underline hover:no-underline transition-colors"
            >
              <span>Learn about base units</span>
            </Link>
          </div>
        </Container>
      </div>

      <Container size="2" className="px-4 pt-5 sm:pt-6">
        <Box mb="5">
          <Heading size="4" mb="3" className="text-gray-900">
            Tools available on this site
          </Heading>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            {publicApps.map(renderAppCard)}
          </div>
        </Box>

        {!isAuthenticated && (
          <div
            className="mb-5 rounded-xl overflow-hidden shadow-xs p-3.5 sm:p-4"
            style={{ backgroundColor: "#004445" }}
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex items-start gap-2.5 flex-1 min-w-0">
                <InfoCircledIcon
                  width="18"
                  height="18"
                  style={{ color: "#feb70d", flexShrink: 0, marginTop: "2px" }}
                />
                <Text size="2" style={{ color: "#f2f2f2" }} className="leading-snug">
                  <Text as="span" weight="bold" style={{ color: "#feb70d" }}>
                    City employees:
                  </Text>{" "}
                  Sign in with your{" "}
                  <a
                    href="https://detroitmi.maps.arcgis.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline text-white/95 hover:text-white"
                  >
                    ArcGIS Online
                  </a>{" "}
                  account to access employee-only tools.
                </Text>
              </div>
              <button
                type="button"
                onClick={handleSignIn}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold shrink-0 active:opacity-90 transition-opacity self-start sm:self-center"
                style={{ backgroundColor: "#feb70d", color: "#003334" }}
              >
                <span>Sign in</span>
                <EnterIcon width="13" height="13" />
              </button>
            </div>
          </div>
        )}

        {accessibleApps.length > 0 && (
          <Box mb="5">
            <Heading size="4" mb="3" className="text-gray-900">
              Tools accessible to you
            </Heading>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              {accessibleApps.map(renderAppCard)}
            </div>
          </Box>
        )}

        <Box>
          <Flex align="baseline" justify="between" mb="3" gap="2">
            <Heading size="4" className="text-gray-900">
              Current base units count
            </Heading>
            <Text size="1" color="gray">
              Live data
            </Text>
          </Flex>
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <BigNumber
              label="Addresses"
              count={addresses.count}
              loading={addresses.loading}
              color={layers.address.color}
              agoItemId={layers.address.ago_item_id}
              layerNumber={layers.address.layer_number}
              unitKey="address"
            />
            <BigNumber
              label="Buildings"
              count={buildings.count}
              loading={buildings.loading}
              color={layers.building.color}
              agoItemId={layers.building.ago_item_id}
              layerNumber={layers.building.layer_number}
              unitKey="building"
            />
            <BigNumber
              label="Parcels"
              count={parcels.count}
              loading={parcels.loading}
              color={layers.parcel.color}
              agoItemId={layers.parcel.ago_item_id}
              layerNumber={layers.parcel.layer_number}
              unitKey="parcel"
            />
            <BigNumber
              label="Streets"
              count={streets.count}
              loading={streets.loading}
              color={layers.street.color}
              agoItemId={layers.street.ago_item_id}
              layerNumber={layers.street.layer_number}
              unitKey="street"
            />
          </div>
        </Box>
      </Container>
    </div>
  );
};

export default Homepage;
