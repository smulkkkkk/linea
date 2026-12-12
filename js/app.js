import { holoStyle } from "./map-style.js";
import { searchPlaces, reverse, route } from "./api.js";
import {
  distance, indexLine, project, pointAt, wallPolygons, circle,
  fmtDuration, fmtDistance, fmtClock, instruction,
} from "./geo.js";

const state = {
  me: null,
  heading: null,
  speed: 0,
  origin: null,
  dest: null,
  routes: {},
  mode: "car",
  line: null,
  navigating: false,
  simulating: false,
  offRouteCount: 0,
  rerouting: false,
  pitched: true,
  spinning: true,
};

const $ = (id) => document.getElementById(id);

const map = new maplibregl.Map({
  container: "map",
  style: holoStyle,
  center: [-47.9, -15.8],
  zoom: 1.6,
  pitch: 0,
  maxPitch: 80,
  attributionControl: { compact: true },
});

function spin() {
  if (!state.spinning) return;
  if (!map.isMoving()) {
    const c = map.getCenter();
    map.jumpTo({ center: [c.lng + 0.06, c.lat] });
  }
  requestAnimationFrame(spin);
}
const stopSpin = () => (state.spinning = false);
map.on("mousedown", stopSpin);
map.on("touchstart", stopSpin);
map.on("wheel", stopSpin);

map.on("load", () => {
  spin();

  map.addSource("route", { type: "geojson", data: emptyFC() });
  map.addSource("route-wall", { type: "geojson", data: emptyFC() });
  map.addSource("beam", { type: "geojson", data: emptyFC() });

  map.addLayer({
    id: "route-glow", type: "line", source: "route",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#ff9ee8", "line-width": 24, "line-blur": 14, "line-opacity": 0.5 },
  });
  map.addLayer({
    id: "route-core", type: "line", source: "route",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#7ffbff", "line-width": 6.5, "line-opacity": 1 },
  });
  map.addLayer({
    id: "route-flow", type: "line", source: "route",
    layout: { "line-cap": "butt", "line-join": "round" },
    paint: { "line-color": "#ffffff", "line-width": 2.5, "line-dasharray": [0, 4, 3] },
  });
  map.addLayer({
    id: "route-wall", type: "fill-extrusion", source: "route-wall",
    paint: {
      "fill-extrusion-color": "#5ff6ff",
      "fill-extrusion-height": 14,
      "fill-extrusion-opacity": 0.32,
      "fill-extrusion-vertical-gradient": true,
    },
  });
  map.addLayer({
    id: "beam", type: "fill-extrusion", source: "beam",
    paint: {
      "fill-extrusion-color": "#ff9ee8",
      "fill-extrusion-height": 380,
      "fill-extrusion-opacity": 0.4,
      "fill-extrusion-vertical-gradient": true,
    },
  });

  animateFlow();
});

const DASHES = [
  [0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0],
  [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5],
];
let dashStep = 0, lastDash = 0;
function animateFlow(t = 0) {
  if (t - lastDash > 55 && map.getLayer("route-flow")) {
    dashStep = (dashStep + 1) % DASHES.length;
    map.setPaintProperty("route-flow", "line-dasharray", DASHES[dashStep]);
    lastDash = t;
  }
  requestAnimationFrame(animateFlow);
}

const emptyFC = () => ({ type: "FeatureCollection", features: [] });

const meEl = document.createElement("div");
meEl.className = "me";
meEl.innerHTML = `<svg viewBox="0 0 24 24"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#5ff6ff"/><stop offset=".5" stop-color="#b9a8ff"/><stop offset="1" stop-color="#ff9ee8"/></linearGradient></defs>
  <path d="M12 2 L20 21 L12 16.5 L4 21 Z" fill="url(#g)" stroke="#fff" stroke-width=".8" stroke-linejoin="round"/></svg>`;
const meMarker = new maplibregl.Marker({ element: meEl, rotationAlignment: "map", pitchAlignment: "map" });

const destEl = document.createElement("div");
destEl.className = "beacon";
const destMarker = new maplibregl.Marker({ element: destEl });

const originEl = document.createElement("div");
originEl.className = "origin-dot";
const originMarker = new maplibregl.Marker({ element: originEl });

let toastTimer;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
}

function setStatus(kind, text) {
  const s = $("gpsStatus");
  s.className = "status " + kind;
  s.querySelector("span").textContent = text;
}

function updateTelemetry(coord, speed, heading) {
  $("telLat").textContent = `LAT ${coord[1].toFixed(5)}`;
  $("telLon").textContent = `LON ${coord[0].toFixed(5)}`;
  $("telSpd").textContent = `${Math.round((speed || 0) * 3.6)} km/h`;
  $("telHdg").textContent = heading == null ? "HDG --" : `HDG ${Math.round(heading)}°`;
}

map.on("rotate", () => {
  $("compassNeedle").style.transform = `rotate(${-map.getBearing()}deg)`;
});

let firstFix = true;

function startGPS() {
  if (!("geolocation" in navigator)) {
    setStatus("err", "sem gps");
    return;
  }
  navigator.geolocation.watchPosition(
    (pos) => {
      const { longitude, latitude, accuracy, heading, speed } = pos.coords;
      const coord = [longitude, latitude];
      let hdg = heading;
      if ((hdg == null || isNaN(hdg)) && state.me && distance(state.me, coord) > 3) {
        hdg = bearingTo(state.me, coord);
      }
      state.me = coord;
      state.speed = speed || 0;
      if (hdg != null && !isNaN(hdg)) state.heading = hdg;
      setStatus("lock", `gps ±${Math.round(accuracy)} m`);

      if (state.simulating) return;
      onPosition(coord, state.heading, state.speed);

      if (firstFix) {
        firstFix = false;
        state.spinning = false;
        map.flyTo({ center: coord, zoom: 16.5, pitch: 60, bearing: -20, duration: 4200, essential: true });
      }
    },
    (err) => {
      setStatus("err", err.code === 1 ? "gps negado" : "sem sinal");
      if (firstFix) toast("Ative a localização ou digite um ponto de partida em “DE”.");
    },
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }
  );
}

function bearingTo(a, b) {
  return pointAt(indexLine([a, b]), 0).bearing;
}

function onPosition(coord, heading, speed) {
  meMarker.setLngLat(coord);
  if (!meMarker._map) meMarker.addTo(map);
  if (heading != null) meMarker.setRotation(heading);
  updateTelemetry(coord, speed, heading);
  if (state.navigating) navTick(coord, heading);
}

let activeInput = null;
let searchCtl = null;
let searchTimer = null;
let results = [];
let selIndex = -1;

function bindSearch(input, which) {
  input.addEventListener("focus", () => (activeInput = which));
  input.addEventListener("input", () => {
    activeInput = which;
    if (which === "dest") $("clearBtn").hidden = !input.value;
    if (which === "origin" && !input.value) { state.origin = null; originMarker.remove(); }
    clearTimeout(searchTimer);
    const q = input.value.trim();
    if (q.length < 3) return renderSuggestions([]);
    searchTimer = setTimeout(() => runSearch(q), 320);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!results.length) return;
      selIndex = (selIndex + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length;
      highlight();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const r = results[selIndex >= 0 ? selIndex : 0];
      if (r) choose(r);
    } else if (e.key === "Escape") {
      renderSuggestions([]);
    }
  });
}

async function runSearch(q) {
  searchCtl?.abort();
  searchCtl = new AbortController();
  const c = map.getCenter();
  try {
    const list = await searchPlaces(q, state.me || [c.lng, c.lat], searchCtl.signal);
    renderSuggestions(list);
  } catch (e) {
    if (e.name !== "AbortError") toast("Busca indisponível no momento.");
  }
}

function renderSuggestions(list) {
  results = list;
  selIndex = -1;
  const ul = $("suggestions");
  ul.innerHTML = "";
  list.forEach((r) => {
    const li = document.createElement("li");
    li.innerHTML = `<span class="s-main"></span><span class="s-sub"></span>`;
    li.children[0].textContent = r.main;
    li.children[1].textContent = r.sub;
    li.addEventListener("mousedown", (e) => { e.preventDefault(); choose(r); });
    ul.appendChild(li);
  });
}

function highlight() {
  [...$("suggestions").children].forEach((li, i) => li.classList.toggle("sel", i === selIndex));
}

function choose(r) {
  renderSuggestions([]);
  if (activeInput === "origin") {
    state.origin = r;
    originMarker.setLngLat(r.coord).addTo(map);
    $("originInput").value = r.main;
    $("originInput").blur();
    if (state.dest) planRoutes();
    else map.flyTo({ center: r.coord, zoom: 15, pitch: 60, duration: 2500 });
  } else {
    $("destInput").value = r.main;
    $("destInput").blur();
    $("clearBtn").hidden = false;
    setDestination(r);
  }
}

bindSearch($("originInput"), "origin");
bindSearch($("destInput"), "dest");
document.addEventListener("click", (e) => {
  if (!$("searchPanel").contains(e.target)) renderSuggestions([]);
});

$("clearBtn").addEventListener("click", clearRoute);
$("closeSheet").addEventListener("click", clearRoute);

map.on("contextmenu", async (e) => {
  const coord = [e.lngLat.lng, e.lngLat.lat];
  const info = (await reverse(coord).catch(() => null)) || { main: "Ponto no mapa", sub: "" };
  $("destInput").value = info.main;
  $("clearBtn").hidden = false;
  setDestination({ coord, ...info });
});

function startPoint() {
  return state.origin?.coord || state.me;
}

function setDestination(r) {
  stopSpin();
  state.dest = r;
  destMarker.setLngLat(r.coord).addTo(map);
  map.getSource("beam")?.setData({ type: "FeatureCollection", features: [circle(r.coord, 7)] });
  $("destName").textContent = r.sub ? `${r.main} — ${r.sub}` : r.main;
  planRoutes();
}

let routeCtl = null;
async function planRoutes() {
  const from = startPoint();
  if (!from) {
    toast("Sem localização: digite um ponto de partida em “DE”.");
    $("originInput").focus();
    return;
  }
  $("routeSheet").hidden = false;
  document.querySelectorAll(".mode-eta").forEach((el) => (el.textContent = "···"));
  ["sumTime", "sumDist", "sumArrive"].forEach((id) => ($(id).textContent = "···"));

  routeCtl?.abort();
  routeCtl = new AbortController();
  const signal = routeCtl.signal;
  state.routes = {};

  const modes = ["car", "bike", "foot"];
  await Promise.all(
    modes.map(async (m) => {
      const eta = document.querySelector(`.mode[data-mode="${m}"] .mode-eta`);
      try {
        const r = await route(m, from, state.dest.coord, signal);
        state.routes[m] = r;
        eta.textContent = fmtDuration(r.duration);
        if (m === state.mode) showRoute(m, true);
      } catch (e) {
        if (e.name !== "AbortError") eta.textContent = "—";
      }
    })
  );
  if (signal.aborted) return;
  if (!state.routes[state.mode]) {
    const any = modes.find((m) => state.routes[m]);
    if (any) selectMode(any);
    else toast("Não foi possível traçar rota até esse local.");
  }
}

function selectMode(m) {
  state.mode = m;
  document.querySelectorAll(".mode").forEach((b) => b.classList.toggle("active", b.dataset.mode === m));
  if (state.routes[m]) showRoute(m, !state.navigating);
}

document.querySelectorAll(".mode").forEach((b) =>
  b.addEventListener("click", () => selectMode(b.dataset.mode))
);

function showRoute(m, fit) {
  const r = state.routes[m];
  if (!r) return;
  state.line = indexLine(r.geometry.coordinates);
  map.getSource("route").setData({ type: "Feature", properties: {}, geometry: r.geometry });
  map.getSource("route-wall").setData(wallPolygons(r.geometry.coordinates));

  $("sumTime").textContent = fmtDuration(r.duration);
  $("sumDist").textContent = fmtDistance(r.distance);
  $("sumArrive").textContent = fmtClock(r.duration);

  if (fit) {
    const b = new maplibregl.LngLatBounds();
    r.geometry.coordinates.forEach((c) => b.extend(c));
    const wide = innerWidth > 640;
    map.fitBounds(b, {
      padding: wide ? { top: 120, bottom: 80, left: 460, right: 100 } : { top: 170, bottom: 380, left: 40, right: 70 },
      pitch: 55,
      bearing: map.getBearing(),
      duration: 2200,
      maxZoom: 17,
    });
  }
}

function clearRoute() {
  stopNavigation();
  state.dest = null;
  state.routes = {};
  state.line = null;
  routeCtl?.abort();
  destMarker.remove();
  ["route", "route-wall", "beam"].forEach((s) => map.getSource(s)?.setData(emptyFC()));
  $("routeSheet").hidden = true;
  $("destInput").value = "";
  $("clearBtn").hidden = true;
}

let stepCum = [];

function startNavigation(simulate = false) {
  const r = state.routes[state.mode];
  if (!r) return;
  if (!simulate && !state.me) {
    toast("Sem sinal de GPS — use SIMULAR para testar o trajeto.");
    return;
  }
  state.navigating = true;
  state.offRouteCount = 0;
  document.body.classList.add("navigating");
  $("routeSheet").hidden = true;
  $("navTop").hidden = false;
  $("navBottom").hidden = false;

  stepCum = [];
  let acc = 0;
  for (const s of r.steps) { stepCum.push(acc); acc += s.distance; }

  map.setPadding({ top: innerHeight * 0.4, bottom: 0, left: 0, right: 0 });

  if (simulate) simulate_(r);
  else {
    navTick(state.me, state.heading);
    map.easeTo({ center: state.me, zoom: 17.5, pitch: 70, duration: 1500 });
  }
}

function stopNavigation() {
  state.navigating = false;
  state.simulating = false;
  document.body.classList.remove("navigating");
  $("navTop").hidden = true;
  $("navBottom").hidden = true;
  if (state.dest) $("routeSheet").hidden = false;
  map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  if (state.me) onPosition(state.me, state.heading, state.speed);
}

function navTick(coord, heading) {
  const line = state.line;
  const r = state.routes[state.mode];
  if (!line || !r) return;

  const { along, offset } = project(line, coord);
  const remaining = Math.max(0, line.total - along);

  if (distance(coord, state.dest.coord) < 25 || remaining < 15) {
    $("navArrow").textContent = "◎";
    $("navDist").textContent = "Chegou";
    $("navInstr").textContent = state.dest.main;
    toast("Você chegou ao destino ✦");
    setTimeout(() => { stopNavigation(); }, 2500);
    state.navigating = false;
    return;
  }

  if (!state.simulating && offset > 45) {
    state.offRouteCount++;
    if (state.offRouteCount >= 3 && !state.rerouting) reroute();
  } else state.offRouteCount = 0;

  let idx = stepCum.findIndex((d) => d > along + 3);
  if (idx === -1) idx = r.steps.length - 1;
  const step = r.steps[idx];
  const ins = instruction(step);
  $("navArrow").textContent = ins.arrow;
  $("navDist").textContent = fmtDistance(Math.max(0, stepCum[idx] - along));
  $("navInstr").textContent = ins.text;

  const remTime = r.duration * (remaining / line.total);
  $("navRemTime").textContent = fmtDuration(remTime);
  $("navRemDist").textContent = fmtDistance(remaining);
  $("navArrive").textContent = fmtClock(remTime);

  const ahead = pointAt(line, along + 25).bearing;
  const cam = { center: coord, bearing: ahead, pitch: 70, zoom: state.mode === "car" ? 17.2 : 18 };
  if (state.simulating) map.jumpTo(cam);
  else map.easeTo({ ...cam, duration: 950, easing: (t) => t });
  meMarker.setRotation(heading ?? ahead);
}

async function reroute() {
  state.rerouting = true;
  toast("Recalculando rota…");
  try {
    const r = await route(state.mode, state.me, state.dest.coord);
    state.routes[state.mode] = r;
    showRoute(state.mode, false);
    stepCum = [];
    let acc = 0;
    for (const s of r.steps) { stepCum.push(acc); acc += s.distance; }
  } catch {
    toast("Sem conexão para recalcular.");
  }
  state.offRouteCount = 0;
  state.rerouting = false;
}

function simulate_(r) {
  state.simulating = true;
  const line = state.line;
  const speed = { car: 14, bike: 5.5, foot: 1.5 }[state.mode];
  const factor = Math.max(4, line.total / 90 / speed);
  let along = 0, last = performance.now();
  function frame(now) {
    if (!state.simulating || !state.navigating) return;
    const dt = (now - last) / 1000;
    last = now;
    along += speed * factor * dt;
    const p = pointAt(line, along);
    meMarker.setLngLat(p.coord);
    if (!meMarker._map) meMarker.addTo(map);
    updateTelemetry(p.coord, speed, p.bearing);
    navTick(p.coord, p.bearing);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

$("startBtn").addEventListener("click", () => startNavigation(false));
$("simBtn").addEventListener("click", () => startNavigation(true));
$("stopBtn").addEventListener("click", stopNavigation);

$("locateBtn").addEventListener("click", () => {
  stopSpin();
  if (!state.me) return toast("Aguardando sinal de GPS…");
  map.flyTo({ center: state.me, zoom: 17, pitch: state.pitched ? 60 : 0, duration: 1800 });
});

$("viewBtn").addEventListener("click", () => {
  state.pitched = !state.pitched;
  $("viewBtn").textContent = state.pitched ? "3D" : "2D";
  map.easeTo({ pitch: state.pitched ? 60 : 0, duration: 800 });
});

$("globeBtn").addEventListener("click", () => {
  map.flyTo({ zoom: 1.8, pitch: 0, bearing: 0, duration: 2600 });
});

$("compassBtn").addEventListener("click", () => map.easeTo({ bearing: 0, duration: 600 }));

startGPS();
