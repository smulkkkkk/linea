const FONT = ["Noto Sans Regular"];
const FONT_BOLD = ["Noto Sans Bold"];

const DAY = {
  bg: "#eef0f5", wood: "#e2ebe5", park: "#d6ecdf", water: "#c7d4f3", waterLine: "#adbde8", boundary: "#a99de6",
  minor: "#ffffff", minorCase: "#dde1ea", mid: "#ffffff", midCase: "#cdd3df", major: "#fff8fc", majorCase: "#e7bcd9",
  bldLow: "#ffffff", bldHigh: "#e4dcfb", bldOp: 0.55,
  label: "#6b7080", halo: "#f6f7fa", place: "#22252e", country: "#7a6be0",
  poi: "#8c7af2", poiText: "#5d5675", poiHalo: "#ffffff",
  routeCase: "#ffffff", glowOp: 0.28, alt: "#a9b0c3", altCase: "#ffffff", flow: "rgba(255,255,255,0.9)",
  wallOp: 0.2, beamOp: 0.3, accOp: 0.1, place2: "#14151b", dark: false,
  sky: { "sky-color": "#cfe0ff", "horizon-color": "#fbe9f6", "fog-color": "#f1f2f7" },
  light: { color: "#ffffff", intensity: 0.35, position: [1.4, 200, 35] },
};

export const THEMES = {
  day: DAY,
  dawn: {
    ...DAY,
    bg: "#f6edf1", wood: "#ece6e6", park: "#e2ebe1", water: "#d6d2f2", waterLine: "#bdb5ea", boundary: "#e3a5c8",
    minorCase: "#ead9e2", midCase: "#e2cdd8", major: "#fff3f8", majorCase: "#f2b9d3",
    bldLow: "#fff7fa", bldHigh: "#f6c9dc", halo: "#fbf2f6", label: "#7a6872", country: "#d0659f",
    sky: { "sky-color": "#f8cfe2", "horizon-color": "#ffe6cf", "fog-color": "#f6edf1" },
    light: { color: "#ffd2e6", intensity: 0.45, position: [1.4, 95, 70] },
  },
  dusk: {
    ...DAY,
    bg: "#f3eadf", wood: "#ebe5d6", park: "#e3e6cf", water: "#d3d3ea", waterLine: "#b9b8de", boundary: "#e0a96a",
    minorCase: "#e8dccb", midCase: "#e0cfb8", major: "#fff5e6", majorCase: "#f0c38c",
    bldLow: "#fff8ee", bldHigh: "#f6c98f", halo: "#faf3ea", label: "#7d6c5a", country: "#c9813a",
    sky: { "sky-color": "#f7bd86", "horizon-color": "#ffdcae", "fog-color": "#f3eadf" },
    light: { color: "#ffc27a", intensity: 0.5, position: [1.4, 275, 72] },
  },
  night: {
    bg: "#0d0f15", wood: "#0f1613", park: "#0f1b17", water: "#05060a", waterLine: "#1d2442", boundary: "#5d519f",
    minor: "#1b1e27", minorCase: "#0d0f15", mid: "#262a36", midCase: "#0d0f15", major: "#343849", majorCase: "#151720",
    bldLow: "#1a1d29", bldHigh: "#433a72", bldOp: 0.5,
    label: "#7e8496", halo: "#0d0f15", place: "#dadde7", country: "#a99cff",
    poi: "#a99cff", poiText: "#9aa0b4", poiHalo: "#0d0f15",
    routeCase: "#0d0f15", glowOp: 0.45, alt: "#4c5268", altCase: "#0d0f15", flow: "rgba(255,255,255,0.85)",
    wallOp: 0.28, beamOp: 0.45, accOp: 0.12, place2: "#ffffff", dark: true,
    sky: { "sky-color": "#07080d", "horizon-color": "#1d1640", "fog-color": "#0d0f15" },
    light: { color: "#a99cff", intensity: 0.3, position: [1.4, 210, 30] },
  },
};

export const HOLO = {
  iris: { label: "Iris", day: ["#20cfe8", "#8b7bff", "#f06bb6"], night: ["#5ff6ff", "#a594ff", "#ff8fd8"], ui: "#7ef3ff, #a99cff 42%, #ffa3dc 78%, #ffe0b0" },
  bubblegum: { label: "Bubblegum", day: ["#ff7cc8", "#ff4fa3", "#c86bff"], night: ["#ffa3dc", "#ff6fb5", "#d59bff"], ui: "#ffd0ea, #ff8ccf 45%, #d9a6ff" },
  aqua: { label: "Aqua", day: ["#00bcd4", "#0091ff", "#22d3a6"], night: ["#5ff6ff", "#36b9ff", "#7cffd9"], ui: "#a8f7ff, #7cc8ff 50%, #8affdd" },
  chrome: { label: "Chrome", day: ["#5d6778", "#aeb8c8", "#3d4656"], night: ["#e9eef6", "#9aa6b8", "#ffffff"], ui: "#ffffff, #c9d0db 35%, #8a95a6 55%, #eef2f7" },
  lime: { label: "Lime", day: ["#7ad400", "#00c98d", "#00a6d6"], night: ["#c6ff3d", "#5dffb0", "#00e0ff"], ui: "#e4ff7a, #8dffc7 50%, #7cecff" },
};

export const routeColors = (theme, palette) => {
  const h = HOLO[palette] || HOLO.iris;
  return THEMES[theme].dark ? h.night : h.day;
};

const name = ["coalesce", ["get", "name:pt"], ["get", "name"]];
const zw = (pairs) => ["interpolate", ["exponential", 1.6], ["zoom"], ...pairs];
const empty = () => ({ type: "FeatureCollection", features: [] });

export function makeStyle(theme, opts = {}) {
  const P = THEMES[theme];
  const C = routeColors(theme, opts.palette);
  const vis = (on) => ({ visibility: on === false ? "none" : "visible" });
  const poiFilter = ["all", ["has", "name"], ["<=", ["coalesce", ["get", "rank"], 99], 8]];

  return {
    version: 8,
    name: "linea",
    projection: { type: "globe" },
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    light: { anchor: "map", ...P.light },
    sky: {
      ...P.sky,
      "sky-horizon-blend": 0.6,
      "horizon-fog-blend": 0.6,
      "fog-ground-blend": 0.85,
      "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 6, 0.6, 10, 0],
    },
    sources: {
      omt: {
        type: "vector",
        url: "https://tiles.openfreemap.org/planet",
        attribution:
          '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> · <a href="https://www.openmaptiles.org/" target="_blank">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a>',
      },
      sat: {
        type: "raster",
        tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
        tileSize: 256,
        maxzoom: 19,
        attribution: "Imagens © Esri, Maxar, Earthstar Geographics",
      },
      "me-acc": { type: "geojson", data: empty() },
      route: { type: "geojson", data: empty(), lineMetrics: true },
      "route-alt": { type: "geojson", data: empty() },
      "route-wall": { type: "geojson", data: empty() },
      beam: { type: "geojson", data: empty() },
      places: { type: "geojson", data: empty() },
      reports: { type: "geojson", data: empty() },
      stops: { type: "geojson", data: empty() },
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": P.bg } },
      {
        id: "wood", type: "fill", source: "omt", "source-layer": "landcover",
        filter: ["in", ["get", "class"], ["literal", ["wood", "grass", "farmland"]]],
        paint: { "fill-color": P.wood, "fill-opacity": 0.6 },
      },
      { id: "park", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": P.park, "fill-opacity": 0.8 } },
      { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": P.water } },
      { id: "water-line", type: "line", source: "omt", "source-layer": "water", paint: { "line-color": P.waterLine, "line-width": 0.7, "line-opacity": 0.6 } },
      { id: "sat", type: "raster", source: "sat", layout: vis(opts.satellite === true), paint: { "raster-opacity": 1, "raster-saturation": -0.15 } },
      {
        id: "boundary", type: "line", source: "omt", "source-layer": "boundary",
        filter: ["<=", ["get", "admin_level"], 4],
        paint: { "line-color": P.boundary, "line-width": 0.8, "line-dasharray": [2, 3], "line-opacity": ["interpolate", ["linear"], ["zoom"], 0, 0.7, 8, 0.35] },
      },
      {
        id: "road-minor-case", type: "line", source: "omt", "source-layer": "transportation", minzoom: 13,
        filter: ["in", ["get", "class"], ["literal", ["minor", "service"]]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": P.minorCase, "line-width": zw([13, 1.5, 18, 13]) },
      },
      {
        id: "road-minor", type: "line", source: "omt", "source-layer": "transportation", minzoom: 12,
        filter: ["in", ["get", "class"], ["literal", ["minor", "service"]]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": P.minor, "line-width": zw([12, 0.5, 18, 10]) },
      },
      {
        id: "road-path", type: "line", source: "omt", "source-layer": "transportation", minzoom: 15,
        filter: ["in", ["get", "class"], ["literal", ["path", "pedestrian", "track"]]],
        paint: { "line-color": P.minorCase, "line-width": zw([15, 0.8, 18, 2.5]), "line-dasharray": [2, 1.5] },
      },
      {
        id: "road-mid-case", type: "line", source: "omt", "source-layer": "transportation", minzoom: 10,
        filter: ["in", ["get", "class"], ["literal", ["secondary", "tertiary"]]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": P.midCase, "line-width": zw([10, 1.2, 18, 18]) },
      },
      {
        id: "road-mid", type: "line", source: "omt", "source-layer": "transportation", minzoom: 8,
        filter: ["in", ["get", "class"], ["literal", ["secondary", "tertiary"]]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": P.mid, "line-width": zw([8, 0.5, 18, 14]) },
      },
      {
        id: "road-major-case", type: "line", source: "omt", "source-layer": "transportation", minzoom: 6,
        filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary"]]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": P.majorCase, "line-width": zw([6, 1, 18, 22]) },
      },
      {
        id: "road-major", type: "line", source: "omt", "source-layer": "transportation", minzoom: 5,
        filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary"]]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": P.major, "line-width": zw([5, 0.6, 18, 18]) },
      },
      {
        id: "rail", type: "line", source: "omt", "source-layer": "transportation", minzoom: 12,
        filter: ["in", ["get", "class"], ["literal", ["rail", "transit"]]],
        paint: { "line-color": P.boundary, "line-width": 1, "line-opacity": 0.5, "line-dasharray": [3, 2] },
      },
      { id: "me-acc", type: "fill", source: "me-acc", paint: { "fill-color": C[1], "fill-opacity": P.accOp } },
      {
        id: "route-alt-case", type: "line", source: "route-alt",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": P.altCase, "line-width": 10 },
      },
      {
        id: "route-alt", type: "line", source: "route-alt",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": P.alt, "line-width": 6 },
      },
      { id: "route-alt-hit", type: "line", source: "route-alt", paint: { "line-color": "#000000", "line-width": 24, "line-opacity": 0 } },
      {
        id: "route-glow", type: "line", source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": C[1], "line-width": 26, "line-blur": 16, "line-opacity": P.glowOp },
      },
      {
        id: "route-case", type: "line", source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": P.routeCase, "line-width": 11 },
      },
      {
        id: "route", type: "line", source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-width": 7, "line-gradient": ["interpolate", ["linear"], ["line-progress"], 0, C[0], 0.5, C[1], 1, C[2]] },
      },
      {
        id: "route-flow", type: "line", source: "route",
        layout: { "line-join": "round" },
        paint: { "line-color": P.flow, "line-width": 2, "line-dasharray": [0, 4, 3] },
      },
      {
        id: "buildings-3d", type: "fill-extrusion", source: "omt", "source-layer": "building", minzoom: 14,
        layout: vis(opts.buildings),
        paint: {
          "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 6], 0, P.bldLow, 120, P.bldHigh],
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": P.bldOp,
          "fill-extrusion-vertical-gradient": true,
        },
      },
      {
        id: "route-wall", type: "fill-extrusion", source: "route-wall",
        layout: vis(opts.holo),
        paint: { "fill-extrusion-color": C[0], "fill-extrusion-height": 14, "fill-extrusion-opacity": P.wallOp, "fill-extrusion-vertical-gradient": true },
      },
      {
        id: "beam", type: "fill-extrusion", source: "beam",
        layout: vis(opts.holo),
        paint: { "fill-extrusion-color": C[2], "fill-extrusion-height": 360, "fill-extrusion-opacity": P.beamOp, "fill-extrusion-vertical-gradient": true },
      },
      {
        id: "road-label", type: "symbol", source: "omt", "source-layer": "transportation_name", minzoom: 14,
        layout: { "symbol-placement": "line", "text-field": name, "text-font": FONT, "text-size": 10.5, "text-letter-spacing": 0.04 },
        paint: { "text-color": P.label, "text-halo-color": P.halo, "text-halo-width": 1.5 },
      },
      {
        id: "poi-dot", type: "circle", source: "omt", "source-layer": "poi", minzoom: 16, filter: poiFilter,
        paint: { "circle-radius": 4, "circle-color": P.poi, "circle-stroke-color": P.poiHalo, "circle-stroke-width": 1.5 },
      },
      {
        id: "poi-label", type: "symbol", source: "omt", "source-layer": "poi", minzoom: 16, filter: poiFilter,
        layout: { "text-field": name, "text-font": FONT, "text-size": 10.5, "text-offset": [0, 1.1], "text-anchor": "top", "text-max-width": 8, "text-optional": true },
        paint: { "text-color": P.poiText, "text-halo-color": P.poiHalo, "text-halo-width": 1.4 },
      },
      {
        id: "place-label", type: "symbol", source: "omt", "source-layer": "place",
        filter: ["in", ["get", "class"], ["literal", ["city", "town", "village", "suburb", "neighbourhood"]]],
        layout: {
          "text-field": name, "text-font": FONT, "text-transform": "uppercase", "text-letter-spacing": 0.22,
          "text-size": ["match", ["get", "class"], "city", 13, "town", 11.5, 9.5],
        },
        paint: { "text-color": P.place, "text-halo-color": P.halo, "text-halo-width": 1.3, "text-opacity": 0.85 },
      },
      {
        id: "country-label", type: "symbol", source: "omt", "source-layer": "place", maxzoom: 7,
        filter: ["==", ["get", "class"], "country"],
        layout: { "text-field": name, "text-font": FONT_BOLD, "text-transform": "uppercase", "text-letter-spacing": 0.35, "text-size": 11 },
        paint: { "text-color": P.country, "text-halo-color": P.halo, "text-halo-width": 1 },
      },
      {
        id: "places-dot", type: "circle", source: "places",
        paint: { "circle-radius": 7, "circle-color": C[1], "circle-stroke-color": P.poiHalo, "circle-stroke-width": 2.5 },
      },
      {
        id: "places-label", type: "symbol", source: "places",
        layout: { "text-field": ["get", "name"], "text-font": FONT_BOLD, "text-size": 11, "text-offset": [0, 1.3], "text-anchor": "top", "text-max-width": 9, "text-optional": true },
        paint: { "text-color": P.place2, "text-halo-color": P.halo, "text-halo-width": 1.6 },
      },
      {
        id: "stops-dot", type: "circle", source: "stops",
        paint: { "circle-radius": 9, "circle-color": P.poiHalo, "circle-stroke-color": C[1], "circle-stroke-width": 3 },
      },
      {
        id: "stops-num", type: "symbol", source: "stops",
        layout: { "text-field": ["get", "n"], "text-font": FONT_BOLD, "text-size": 11, "text-allow-overlap": true },
        paint: { "text-color": P.place2 },
      },
      {
        id: "reports-dot", type: "circle", source: "reports", minzoom: 10,
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 5, 16, 11],
          "circle-color": ["match", ["get", "type"], "blitz", "#6c8cff", "alagamento", "#38bdf8", "acidente", "#ff5f7a", "obra", "#f5a524", "buraco", "#a78bfa", "#ff8fd8"],
          "circle-stroke-color": P.poiHalo,
          "circle-stroke-width": 2.5,
          "circle-opacity": 0.95,
        },
      },
      {
        id: "reports-label", type: "symbol", source: "reports", minzoom: 14,
        layout: { "text-field": ["get", "label"], "text-font": FONT_BOLD, "text-size": 10, "text-offset": [0, 1.5], "text-anchor": "top", "text-optional": true },
        paint: { "text-color": P.place2, "text-halo-color": P.halo, "text-halo-width": 1.4 },
      },
    ],
  };
}
