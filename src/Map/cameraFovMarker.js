import maplibregl from "maplibre-gl";

const SVG_NS = "http://www.w3.org/2000/svg";
const SIZE = 196;
const CX = SIZE / 2;
const CY = SIZE / 2;

const THEMES = {
  light: {
    coneStart: "#004445",
    coneStartOpacity: "0.42",
    coneMid: "#0d9488",
    coneMidOpacity: "0.18",
    coneEnd: "#0d9488",
    coneEndOpacity: "0",
    rayColor: "#004445",
    rayOpacity: "0.68",
    arcColor: "#004445",
    arcOpacity: "0.34",
    haloColor: "#ffffff",
    coreColor: "#004445",
    lensColor: "#feb70d",
    shadowOpacity: "0.28",
  },
  dark: {
    coneStart: "#feb70d",
    coneStartOpacity: "0.48",
    coneMid: "#feb70d",
    coneMidOpacity: "0.2",
    coneEnd: "#feb70d",
    coneEndOpacity: "0",
    rayColor: "#feb70d",
    rayOpacity: "0.88",
    arcColor: "#fde68a",
    arcOpacity: "0.48",
    haloColor: "#ffffff",
    coreColor: "#004445",
    lensColor: "#feb70d",
    shadowOpacity: "0.5",
  },
};

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

/**
 * High-frequency, zero-React-overhead MapLibre Marker rendering the Street View
 * camera location, live bearing, and dynamic horizontal Field of View cone.
 */
export function createCameraFovMarker(map, initialTheme = "light") {
  const gradId = `mly-fov-grad-${Math.random().toString(36).slice(2, 9)}`;

  const root = document.createElement("div");
  root.className = "mly-camera-fov-marker";
  root.style.width = `${SIZE}px`;
  root.style.height = `${SIZE}px`;
  root.style.pointerEvents = "none";
  root.style.userSelect = "none";
  root.style.display = "none";
  root.style.willChange = "transform";

  const svg = createSvgEl("svg", {
    width: SIZE,
    height: SIZE,
    viewBox: `0 0 ${SIZE} ${SIZE}`,
    overflow: "visible",
    "aria-hidden": "true",
  });
  svg.style.display = "block";
  svg.style.pointerEvents = "none";

  const defs = createSvgEl("defs");
  const grad = createSvgEl("radialGradient", {
    id: gradId,
    gradientUnits: "userSpaceOnUse",
    cx: CX,
    cy: CY,
    r: 62,
  });
  const stop0 = createSvgEl("stop", { offset: "0%" });
  const stop1 = createSvgEl("stop", { offset: "58%" });
  const stop2 = createSvgEl("stop", { offset: "100%" });
  grad.append(stop0, stop1, stop2);
  defs.appendChild(grad);
  svg.appendChild(defs);

  // FOV filled sector
  const wedgePath = createSvgEl("path", {
    fill: `url(#${gradId})`,
  });

  // Outer rim arc
  const arcPath = createSvgEl("path", {
    fill: "none",
    "stroke-width": "1.25",
    "stroke-linecap": "round",
    "stroke-dasharray": "3 3",
  });

  // Left & right FOV boundary rays
  const raysPath = createSvgEl("path", {
    fill: "none",
    "stroke-width": "1.35",
    "stroke-linecap": "round",
  });

  // Subtle center sightline tick
  const centerTick = createSvgEl("line", {
    x1: CX,
    y1: CY - 10,
    x2: CX,
    y2: CY - 18,
    "stroke-width": "1.5",
    "stroke-linecap": "round",
  });

  // Camera puck shadow, halo, core, and forward lens pip
  const shadowCircle = createSvgEl("circle", {
    cx: CX,
    cy: CY + 1,
    r: 9.5,
    fill: "#000000",
  });

  const haloCircle = createSvgEl("circle", {
    cx: CX,
    cy: CY,
    r: 8.5,
  });

  const coreCircle = createSvgEl("circle", {
    cx: CX,
    cy: CY,
    r: 6,
  });

  const lensPip = createSvgEl("circle", {
    cx: CX,
    cy: CY - 2.3,
    r: 2.2,
  });

  svg.append(
    wedgePath,
    arcPath,
    raysPath,
    centerTick,
    shadowCircle,
    haloCircle,
    coreCircle,
    lensPip
  );
  root.appendChild(svg);

  const marker = new maplibregl.Marker({
    element: root,
    anchor: "center",
    rotationAlignment: "map",
    pitchAlignment: "map",
    subpixelPositioning: true,
  });

  let attached = false;
  let visible = false;
  let lastHFov = null;
  let lastBearing = null;
  let lastLng = null;
  let lastLat = null;
  let currentTheme = null;

  function applyTheme(themeKey) {
    const key = themeKey === "dark" ? "dark" : "light";
    if (key === currentTheme) return;
    currentTheme = key;
    const t = THEMES[key];

    stop0.setAttribute("stop-color", t.coneStart);
    stop0.setAttribute("stop-opacity", t.coneStartOpacity);
    stop1.setAttribute("stop-color", t.coneMid);
    stop1.setAttribute("stop-opacity", t.coneMidOpacity);
    stop2.setAttribute("stop-color", t.coneEnd);
    stop2.setAttribute("stop-opacity", t.coneEndOpacity);

    raysPath.setAttribute("stroke", t.rayColor);
    raysPath.setAttribute("stroke-opacity", t.rayOpacity);
    arcPath.setAttribute("stroke", t.arcColor);
    arcPath.setAttribute("stroke-opacity", t.arcOpacity);
    centerTick.setAttribute("stroke", t.rayColor);
    centerTick.setAttribute("stroke-opacity", "0.55");

    shadowCircle.setAttribute("fill-opacity", t.shadowOpacity);
    haloCircle.setAttribute("fill", t.haloColor);
    coreCircle.setAttribute("fill", t.coreColor);
    lensPip.setAttribute("fill", t.lensColor);
  }

  function updateConeGeometry(hFovDeg) {
    const clampedFov = clamp(Number.isFinite(hFovDeg) ? hFovDeg : 75, 6, 170);
    if (lastHFov !== null && Math.abs(clampedFov - lastHFov) < 0.08) return;
    lastHFov = clampedFov;

    // Narrowing FOV (zooming in) slightly extends the beam length for clear visual zoom feedback
    const zoomFactor = 1 - clamp((clampedFov - 16) / 96, 0, 1);
    const radius = 52 + zoomFactor * 34;

    const halfRad = ((clampedFov * Math.PI) / 180) / 2;
    const sinH = Math.sin(halfRad);
    const cosH = Math.cos(halfRad);

    const x1 = (CX - radius * sinH).toFixed(2);
    const y1 = (CY - radius * cosH).toFixed(2);
    const x2 = (CX + radius * sinH).toFixed(2);
    const y2 = (CY - radius * cosH).toFixed(2);
    const rStr = radius.toFixed(2);
    const largeArc = clampedFov > 180 ? 1 : 0;

    grad.setAttribute("r", rStr);
    wedgePath.setAttribute(
      "d",
      `M ${CX} ${CY} L ${x1} ${y1} A ${rStr} ${rStr} 0 ${largeArc} 1 ${x2} ${y2} Z`
    );
    arcPath.setAttribute(
      "d",
      `M ${x1} ${y1} A ${rStr} ${rStr} 0 ${largeArc} 1 ${x2} ${y2}`
    );
    raysPath.setAttribute("d", `M ${x1} ${y1} L ${CX} ${CY} L ${x2} ${y2}`);
  }

  applyTheme(initialTheme);
  updateConeGeometry(75);

  return {
    update(pose) {
      if (!pose || !Number.isFinite(pose.lng) || !Number.isFinite(pose.lat)) {
        this.hide();
        return;
      }

      if (!attached) {
        marker.setLngLat([pose.lng, pose.lat]).addTo(map);
        attached = true;
        lastLng = pose.lng;
        lastLat = pose.lat;
      } else if (
        lastLng === null ||
        Math.abs(pose.lng - lastLng) > 1e-8 ||
        Math.abs(pose.lat - lastLat) > 1e-8
      ) {
        marker.setLngLat([pose.lng, pose.lat]);
        lastLng = pose.lng;
        lastLat = pose.lat;
      }

      if (Number.isFinite(pose.bearing)) {
        const b = ((pose.bearing % 360) + 360) % 360;
        if (lastBearing === null || Math.abs(b - lastBearing) > 0.04) {
          marker.setRotation(b);
          lastBearing = b;
        }
      }

      if (Number.isFinite(pose.hFov)) {
        updateConeGeometry(pose.hFov);
      }

      if (!visible) {
        root.style.display = "block";
        visible = true;
      }
    },

    setTheme(themeKey) {
      applyTheme(themeKey);
    },

    hide() {
      if (visible) {
        root.style.display = "none";
        visible = false;
      }
    },

    destroy() {
      if (attached) {
        marker.remove();
        attached = false;
      }
      visible = false;
    },
  };
}
