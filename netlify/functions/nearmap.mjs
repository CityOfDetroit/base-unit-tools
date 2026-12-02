// Thin Netlify Functions HTTP adapter for the Nearmap tile & coverage proxy.
// Licensing rules, Detroit AOI bounds, and org verification live in src/lib/nearmapPolicy.mjs.

import { createNearmapHandler } from "../../src/lib/nearmapPolicy.mjs";

export default createNearmapHandler();

export const config = { path: ["/nearmap/coverage", "/nearmap/:z/:x/:y"] };
