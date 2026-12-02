import { Button, Container } from "@radix-ui/themes";
import {
  Cross1Icon,
  EnterIcon,
  ExitIcon,
  HamburgerMenuIcon,
  PersonIcon,
} from "@radix-ui/react-icons";
import React, { useEffect, useState } from "react";
import SiteAuth from "./components/SiteAuth";
import { useAuth } from "./contexts/AuthContext";
import { Link, useLocation } from "react-router-dom";
import apps from "./data/apps";
import layers from "./data/layers";
import Icon from "./components/Icon";

const BASE_UNIT_LINKS = [
  { key: "address", label: "Addresses" },
  { key: "building", label: "Buildings" },
  { key: "parcel", label: "Parcels" },
  { key: "street", label: "Streets" },
];

const SiteHeader = () => {
  const { isAuthenticated, isInGroup, username, handleSignIn, handleSignOut } = useAuth();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  // Close mobile menu when route changes
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // Close on Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const visibleApps = Object.keys(apps).filter((key) => {
    if (apps[key].private && !isAuthenticated) return false;
    if (apps[key].group && !isInGroup(apps[key].group)) return false;
    return true;
  });

  return (
    <header className="flex flex-col shrink-0 relative z-40 border-b border-gray-300/70">
      <Container size={"5"} className="px-1 sm:px-0">
        <div className="flex justify-between items-center gap-2">
          <div className="flex gap-2 items-center min-w-0">
            <Link to="/" className="shrink-0">
              <img
                src="/logo-black.png"
                alt="City of Detroit logo"
                className="h-9 w-9 sm:h-12 sm:w-12"
              />
            </Link>
            <div className="flex flex-col min-w-0">
              <Link to="/" className="hover:no-underline">
                <h1 className="cod-style !text-lg sm:!text-2xl leading-tight whitespace-nowrap truncate">
                  Base Unit Tools
                </h1>
              </Link>
              <span className="text-xs w-96 hidden md:block leading-4">
                Explore Detroit&apos;s addresses, buildings, parcels, and streets.
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden md:block">
              <SiteAuth
                {...{ isAuthenticated, username, handleSignIn, handleSignOut }}
              />
            </div>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-md text-gray-700 hover:bg-gray-300/60 active:bg-gray-300 transition-colors"
            >
              {menuOpen ? (
                <Cross1Icon width="17" height="17" />
              ) : (
                <HamburgerMenuIcon width="19" height="19" />
              )}
            </button>
          </div>
        </div>
      </Container>

      {/* Mobile slide-down navigation menu */}
      {menuOpen && (
        <>
          <div
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
            className="md:hidden fixed inset-0 top-[53px] bg-black/30 backdrop-blur-[1px] z-30"
          />
          <nav
            aria-label="Mobile navigation"
            className="md:hidden absolute left-0 right-0 top-full bg-white border-b border-gray-200 shadow-lg z-40 px-4 py-3.5 max-h-[calc(100dvh-53px)] overflow-y-auto"
          >
            <div className="mb-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 px-2 mb-1.5">
                Tools
              </div>
              <div className="flex flex-col gap-0.5">
                {visibleApps.map((key) => {
                  const app = apps[key];
                  const active = pathname === app.url;
                  return (
                    <Link
                      key={key}
                      to={app.url}
                      className={`flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-sm font-medium no-underline hover:no-underline transition-colors ${
                        active
                          ? "bg-[#004445] text-white"
                          : "text-gray-800 hover:bg-gray-100 active:bg-gray-200"
                      }`}
                    >
                      <Icon name={app.icon} width="16" height="16" />
                      <span>{app.name}</span>
                    </Link>
                  );
                })}
                <Link
                  to="/public-safety-lookup"
                  className={`flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-sm font-medium no-underline hover:no-underline transition-colors ${
                    pathname === "/public-safety-lookup"
                      ? "bg-[#004445] text-white"
                      : "text-gray-800 hover:bg-gray-100 active:bg-gray-200"
                  }`}
                >
                  <Icon name="MagnifyingGlassIcon" width="16" height="16" />
                  <span>Public Safety Lookup</span>
                </Link>
              </div>
            </div>

            <div className="border-t border-gray-100 pt-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 px-2 mb-1.5">
                Base Units
              </div>
              <div className="grid grid-cols-2 gap-1.5 mb-2">
                {BASE_UNIT_LINKS.map(({ key, label }) => {
                  const url = `/base-unit/${key}`;
                  const active = pathname === url;
                  return (
                    <Link
                      key={key}
                      to={url}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm font-medium no-underline hover:no-underline transition-colors ${
                        active
                          ? "bg-[#004445]/10 text-[#004445]"
                          : "text-gray-700 hover:bg-gray-100 active:bg-gray-200"
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: layers[key].color }}
                      />
                      <span>{label}</span>
                    </Link>
                  );
                })}
              </div>
              <Link
                to="/about"
                className={`block px-2.5 py-2 rounded-lg text-sm font-medium no-underline hover:no-underline transition-colors ${
                  pathname === "/about"
                    ? "bg-[#004445]/10 text-[#004445]"
                    : "text-gray-600 hover:bg-gray-100 active:bg-gray-200"
                }`}
              >
                About the base units →
              </Link>
            </div>

            <div className="border-t border-gray-100 pt-3 mt-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 px-2 mb-2">
                Account
              </div>
              {isAuthenticated ? (
                <div className="flex items-center justify-between gap-2 px-2">
                  <div className="flex items-center gap-2 min-w-0 text-sm text-gray-700">
                    <PersonIcon className="shrink-0 text-gray-500" />
                    <span className="truncate font-medium">{username}</span>
                  </div>
                  <Button
                    onClick={() => {
                      setMenuOpen(false);
                      handleSignOut();
                    }}
                    size="2"
                    variant="soft"
                    color="ruby"
                    className="shrink-0"
                  >
                    <span>Log out</span>
                    <ExitIcon />
                  </Button>
                </div>
              ) : (
                <div className="px-2">
                  <Button
                    onClick={() => {
                      setMenuOpen(false);
                      handleSignIn();
                    }}
                    size="2"
                    variant="soft"
                    color="blue"
                    className="!w-full"
                  >
                    <span>ArcGIS Online login</span>
                    <EnterIcon />
                  </Button>
                </div>
              )}
            </div>
          </nav>
        </>
      )}
    </header>
  );
};

export default SiteHeader;
