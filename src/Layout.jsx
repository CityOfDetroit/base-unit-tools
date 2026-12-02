// src/Layout.js
import React from "react";
import { useLocation } from "react-router-dom";
import SiteFooter from "./SiteFooter";
import SiteHeader from "./SiteHeader";
import PwaStatus from "./components/PwaStatus";

const Layout = ({ children }) => {
  const { pathname } = useLocation();
  const isMapRoute = pathname === "/map";

  return (
    <div
      className={
        isMapRoute
          ? "h-dvh overflow-hidden flex flex-col"
          : "min-h-screen flex flex-col"
      }
    >
      <SiteHeader />
      <PwaStatus />
      <div className={isMapRoute ? "flex-1 min-h-0 flex flex-col" : "flex-1"}>
        {children}
      </div>
      {!isMapRoute && <SiteFooter />}
    </div>
  );
};

export default Layout;
