const FONT = ["Noto Sans Regular"];
const FONT_BOLD = ["Noto Sans Bold"];

export const holoStyle = {
  version: 8,
  name: "linea-holo",
  projection: { type: "globe" },
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sky: {
    "sky-color": "#04050a",
    "horizon-color": "#1b1440",
    "fog-color": "#04050a",
    "sky-horizon-blend": 0.6,
    "horizon-fog-blend": 0.7,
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
  },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": "#0c1426" } },

    {
      id: "park", type: "fill", source: "omt", "source-layer": "park",
      paint: { "fill-color": "#0a1f1c", "fill-opacity": 0.55 },
    },
    {
      id: "landcover-wood", type: "fill", source: "omt", "source-layer": "landcover",
      filter: ["in", ["get", "class"], ["literal", ["wood", "grass", "farmland"]]],
      paint: { "fill-color": "#081412", "fill-opacity": 0.5 },
    },
    {
      id: "water", type: "fill", source: "omt", "source-layer": "water",
      paint: { "fill-color": "#03050c" },
    },
    {
      id: "water-edge", type: "line", source: "omt", "source-layer": "water",
      paint: { "line-color": "#5ff6ff", "line-width": 0.7, "line-opacity": 0.45 },
    },
    {
      id: "boundary", type: "line", source: "omt", "source-layer": "boundary",
      filter: ["<=", ["get", "admin_level"], 4],
      paint: {
        "line-color": "#b9a8ff",
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 0, 0.55, 8, 0.25],
        "line-width": 0.8,
        "line-dasharray": [2, 3],
      },
    },

    {
      id: "road-minor", type: "line", source: "omt", "source-layer": "transportation", minzoom: 12,
      filter: ["in", ["get", "class"], ["literal", ["minor", "service", "track", "path", "pedestrian"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#15273b",
        "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 12, 0.4, 18, 7],
      },
    },
    {
      id: "road-mid", type: "line", source: "omt", "source-layer": "transportation", minzoom: 8,
      filter: ["in", ["get", "class"], ["literal", ["secondary", "tertiary"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#1d4a63",
        "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 8, 0.4, 18, 12],
      },
    },
    {
      id: "road-major-glow", type: "line", source: "omt", "source-layer": "transportation", minzoom: 5,
      filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#5ff6ff",
        "line-opacity": 0.08,
        "line-blur": 4,
        "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 5, 2, 18, 30],
      },
    },
    {
      id: "road-major", type: "line", source: "omt", "source-layer": "transportation", minzoom: 5,
      filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#4fc9e6",
        "line-opacity": 0.45,
        "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 5, 0.5, 18, 14],
      },
    },

    {
      id: "buildings-3d", type: "fill-extrusion", source: "omt", "source-layer": "building", minzoom: 14,
      paint: {
        "fill-extrusion-color": [
          "interpolate", ["linear"], ["coalesce", ["get", "render_height"], 6],
          0, "#123a5c", 30, "#2b7fb0", 80, "#6fd8ff", 200, "#d2b8ff",
        ],
        "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
        "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
        "fill-extrusion-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, 0.38],
        "fill-extrusion-vertical-gradient": true,
      },
    },

    {
      id: "road-label", type: "symbol", source: "omt", "source-layer": "transportation_name", minzoom: 14,
      layout: {
        "symbol-placement": "line",
        "text-field": ["coalesce", ["get", "name:pt"], ["get", "name"]],
        "text-font": FONT,
        "text-size": 10,
        "text-letter-spacing": 0.08,
      },
      paint: { "text-color": "#8fb7cc", "text-halo-color": "#04050a", "text-halo-width": 1.4 },
    },
    {
      id: "place-label", type: "symbol", source: "omt", "source-layer": "place",
      filter: ["in", ["get", "class"], ["literal", ["city", "town", "village", "suburb", "neighbourhood"]]],
      layout: {
        "text-field": ["coalesce", ["get", "name:pt"], ["get", "name"]],
        "text-font": FONT,
        "text-transform": "uppercase",
        "text-letter-spacing": 0.25,
        "text-size": ["match", ["get", "class"], "city", 13, "town", 11, 9],
      },
      paint: { "text-color": "#dfe9f5", "text-halo-color": "#04050a", "text-halo-width": 1.2, "text-opacity": 0.85 },
    },
    {
      id: "country-label", type: "symbol", source: "omt", "source-layer": "place", maxzoom: 7,
      filter: ["==", ["get", "class"], "country"],
      layout: {
        "text-field": ["coalesce", ["get", "name:pt"], ["get", "name"]],
        "text-font": FONT_BOLD,
        "text-transform": "uppercase",
        "text-letter-spacing": 0.4,
        "text-size": 11,
      },
      paint: { "text-color": "#b9a8ff", "text-halo-color": "#04050a", "text-halo-width": 1 },
    },
  ],
};
