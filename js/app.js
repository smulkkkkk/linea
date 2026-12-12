import { makeStyle, HOLO, routeColors } from "./map-style.js";
import {
  searchPlaces, reverse, getRoutes, nearby, CATEGORIES, kindLabel, speedLimits, weather,
  postLive, getLive, getReports, postReport,
} from "./api.js";
import {
  distance, bearing, indexLine, project, pointAt, sliceFrom, wallPolygons, circle,
  fmtDuration, fmtDistance, fmtClock, instruction, spokenInstruction, sunPhase, nextSunChange,
  encodePolyline, decodePolyline, simplify, laneArrow,
} from "./geo.js";
import { store } from "./store.js";
import { voice } from "./voice.js";
import { icon, hydrateIcons } from "./icons.js";
import { registerSW, downloadRegion, offlineStats, clearOffline } from "./offline.js";
import { initRipples, splash, moveBlob } from "./fx.js";
import { initBuddy } from "./buddy.js";

const $ = (id) => document.getElementById(id);
const empty = () => ({ type: "FeatureCollection", features: [] });
const WIDE = () => innerWidth > 720;
const uid = (n = 10) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");

const settings = {
  theme: "auto", palette: "iris", marker: "arrow", voice: true, buildings: true, holo: true, satellite: false, reports: true,
  ...store.get("settings", {}),
};
settings.avoid = { toll: false, highway: false, ferry: false, ...(settings.avoid || {}) };
const saveSettings = () => store.set("settings", settings);
voice.enabled = settings.voice;

const state = {
  me: null, heading: null, speed: 0, accuracy: null,
  view: "browse", returnView: "browse", searchTarget: "place", panel: null,
  place: null, origin: null, dest: null, stops: [], placeResults: [],
  mode: "car", routes: {}, routeIdx: 0, line: null,
  navigating: false, simulating: false, following: true,
  stepCum: [], spoken: {}, offRoute: 0, rerouting: false, limits: null, navInfo: null, rec: null,
  live: null, watch: null, reports: [], reportsDown: false, tripShown: false, autoStart: false,
  pitched: true, theme: null, spinning: true, wakeLock: null,
};

const PHASE_LABEL = { day: "dia", dawn: "amanhecer", dusk: "pôr do sol", night: "noite" };
const THEME_ICON = { auto: "auto", dawn: "partly", day: "sun", dusk: "partly", night: "moon" };
const REPORT_TYPES = [
  { id: "buraco", label: "Buraco", icon: "pothole", color: "#a78bfa" },
  { id: "blitz", label: "Blitz", icon: "police", color: "#6c8cff" },
  { id: "alagamento", label: "Alagamento", icon: "flood", color: "#38bdf8" },
  { id: "acidente", label: "Acidente", icon: "crash", color: "#ff5f7a" },
  { id: "obra", label: "Obra", icon: "works", color: "#f5a524" },
  { id: "perigo", label: "Perigo", icon: "alert", color: "#ff8fd8" },
];
const reportType = (id) => REPORT_TYPES.find((r) => r.id === id) || REPORT_TYPES[5];

hydrateIcons();
initRipples();
registerSW();

function initialTheme() {
  if (settings.theme !== "auto") return settings.theme;
  const h = new Date().getHours();
  return h >= 6 && h < 17 ? "day" : h >= 17 && h < 19 ? "dusk" : h >= 5 && h < 6 ? "dawn" : "night";
}
state.theme = initialTheme();
document.documentElement.dataset.theme = state.theme;
applyPaletteUI();

const map = new maplibregl.Map({
  container: "map",
  style: makeStyle(state.theme, settings),
  center: [-40, -12],
  zoom: 1.7,
  maxPitch: 80,
  attributionControl: { compact: true },
});
const src = (id) => map.getSource(id);

function spin() {
  if (!state.spinning) return;
  if (!map.isMoving()) {
    const c = map.getCenter();
    map.jumpTo({ center: [c.lng + 0.05, c.lat] });
  }
  requestAnimationFrame(spin);
}
const stopSpin = () => (state.spinning = false);
["mousedown", "touchstart", "wheel"].forEach((ev) => map.on(ev, stopSpin));

map.on("load", () => {
  styleReady = true;
  spin();
  animateFlow();
  applyTheme(true);
  setInterval(() => applyTheme(), 60000);
  const params = new URLSearchParams(location.search);
  if (params.get("watch")) startWatch(params.get("watch"));
  else openFromUrl(params);
  checkResume();
  loadReports();
});

const DASHES = [
  [0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0],
  [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5],
];
let dashStep = 0, lastDash = 0;
function animateFlow(t = 0) {
  if (t - lastDash > 60 && map.getLayer("route-flow")) {
    dashStep = (dashStep + 1) % DASHES.length;
    map.setPaintProperty("route-flow", "line-dasharray", DASHES[dashStep]);
    lastDash = t;
  }
  requestAnimationFrame(animateFlow);
}

function themeCenter() {
  if (state.me) return state.me;
  const c = map.getCenter();
  return [c.lng, c.lat];
}

function resolveTheme() {
  if (settings.theme !== "auto") return settings.theme;
  const c = themeCenter();
  return sunPhase(new Date(), c[1], c[0]);
}

function applyTheme(force = false) {
  const t = resolveTheme();
  const changed = t !== state.theme;
  state.theme = t;
  updateThemeUI();
  if (!changed && !force) return;
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]').content = t === "night" ? "#0b0c10" : "#eef0f5";
  restyle();
}

let styleReady = false;
function restyle() {
  applyPaletteUI();
  refreshMarkers();
  if (!styleReady) return;
  const st = makeStyle(state.theme, settings);
  for (const layer of st.layers) {
    if (!map.getLayer(layer.id)) continue;
    for (const [k, v] of Object.entries(layer.paint || {})) map.setPaintProperty(layer.id, k, v);
  }
  map.setSky(st.sky);
  map.setLight(st.light);
}

function applyPaletteUI() {
  const h = HOLO[settings.palette] || HOLO.iris;
  document.documentElement.style.setProperty("--iri-stops", h.ui);
}

function updateThemeUI() {
  $("themeBtn").innerHTML = icon(THEME_ICON[settings.theme]);
  document.querySelectorAll("[data-theme-opt]").forEach((b) => b.classList.toggle("active", b.dataset.themeOpt === settings.theme));
  const c = themeCenter();
  const next = nextSunChange(new Date(), c[1], c[0]);
  const when = next
    ? `${next.type === "sunset" ? "Pôr do sol" : "Nascer do sol"} às ${next.date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
    : "";
  $("sunInfo").textContent = settings.theme === "auto"
    ? `Segue o sol onde você está. Agora: ${PHASE_LABEL[state.theme]}${when ? ` · ${when}` : ""}.`
    : `Luz fixa em ${PHASE_LABEL[settings.theme]}.${when ? ` ${when}.` : ""}`;
}

function setTheme(mode) {
  settings.theme = mode;
  saveSettings();
  applyTheme(true);
}

const MARKERS = {
  arrow: '<path d="M12 2.2 L20 21 L12 16.6 L4 21 Z" fill="url(#G)" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/>',
  drop: '<path d="M12 2.3c4 5 7 8.6 7 12.3a7 7 0 01-14 0c0-3.7 3-7.3 7-12.3z" fill="url(#G)" stroke="#fff" stroke-width="1.2"/><ellipse cx="9.4" cy="13.4" rx="1.5" ry="2.6" fill="#fff" opacity=".75"/>',
  star: '<path d="M12 1.6c.9 6.3 3.7 9.1 10 10-6.3.9-9.1 3.7-10 10-.9-6.3-3.7-9.1-10-10 6.3-.9 9.1-3.7 10-10z" fill="url(#G)" stroke="#fff" stroke-width="1"/>',
  car: '<rect x="6.3" y="2.4" width="11.4" height="19.2" rx="4.6" fill="url(#G)" stroke="#fff" stroke-width="1.1"/><rect x="8.2" y="6" width="7.6" height="4.2" rx="1.6" fill="#15161c" opacity=".5"/><rect x="8.2" y="15.2" width="7.6" height="3" rx="1.2" fill="#15161c" opacity=".35"/>',
};
const MARKER_LABEL = { arrow: "Seta", drop: "Gota", star: "Estrela", car: "Carro" };

function markerSVG(kind, colors) {
  const id = `g${uid(6)}`;
  return `<svg viewBox="0 0 24 24"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${colors[0]}"/><stop offset=".5" stop-color="${colors[1]}"/><stop offset="1" stop-color="${colors[2]}"/></linearGradient></defs>
    ${(MARKERS[kind] || MARKERS.arrow).replaceAll("url(#G)", `url(#${id})`)}</svg>`;
}

const meEl = document.createElement("div");
meEl.className = "me";
const meMarker = new maplibregl.Marker({ element: meEl, rotationAlignment: "map", pitchAlignment: "map" });

const friendEl = document.createElement("div");
friendEl.className = "me friend";
const friendMarker = new maplibregl.Marker({ element: friendEl, rotationAlignment: "map", pitchAlignment: "map" });

const destEl = document.createElement("div");
destEl.className = "beacon";
const destMarker = new maplibregl.Marker({ element: destEl, anchor: "bottom", offset: [0, -4] });

const originEl = document.createElement("div");
originEl.className = "origin-dot";
const originMarker = new maplibregl.Marker({ element: originEl });

function refreshMarkers() {
  meEl.innerHTML = markerSVG(settings.marker, HOLO[settings.palette].night);
  friendEl.innerHTML = markerSVG("car", ["#ffb3c8", "#ff5f7a", "#ff9ee8"]);
}
refreshMarkers();

let toastTimer;
function toast(msg, ms = 3000) {
  const t = $("toast");
  t.classList.remove("show");
  void t.offsetWidth;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), ms);
}

function stagger(list) {
  [...list.children].forEach((el, i) => el.style.setProperty("--i", Math.min(i, 14)));
}

function setView(v) {
  if (!["search", "side"].includes(v)) state.returnView = v;
  state.view = v;
  document.body.dataset.view = v;
  $("searchPanel").hidden = v !== "search";
  $("placeSheet").hidden = v !== "place";
  $("dirSheet").hidden = v !== "directions";
  $("sidePanel").hidden = v !== "side";
  $("watchSheet").hidden = v !== "watch";
  $("navTop").hidden = v !== "nav";
  $("navBottom").hidden = v !== "nav";
  $("speedo").hidden = v !== "nav";
  if (v !== "nav") $("navReportBox").hidden = true;
  if (v !== "side") {
    state.panel = null;
    if (state.tripShown) {
      state.tripShown = false;
      if (!state.line) clearRouteLayers();
    }
    setRailActive(v === "search" ? "search" : null);
  }
}

function setRailActive(panel) {
  let target = null;
  document.querySelectorAll(".rail-item").forEach((b) => {
    const on = b.dataset.panel === panel;
    b.classList.toggle("active", on);
    if (on) target = b;
  });
  const blob = $("railBlob");
  const drop = document.querySelector(".rail-drop");
  if (!target) {
    blob.classList.remove("on");
    return;
  }
  moveBlob(blob, target, WIDE());
  drop.style.setProperty("--pos", blob.style.getPropertyValue("--pos"));
}

function sidePadding() {
  return WIDE()
    ? { top: 90, bottom: 90, left: 540, right: 90 }
    : { top: 120, bottom: Math.round(innerHeight * 0.62), left: 40, right: 40 };
}

function fitTo(coords, opts = {}) {
  if (!coords.length) return;
  if (!state.navigating) map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  const b = new maplibregl.LngLatBounds();
  coords.forEach((c) => b.extend(c));
  map.fitBounds(b, { padding: sidePadding(), maxZoom: 16.5, duration: 1400, pitch: state.pitched ? 45 : 0, ...opts });
}

function setDestMarker(coord) {
  destMarker.setLngLat(coord).addTo(map);
  src("beam")?.setData({ type: "FeatureCollection", features: [circle(coord, 7)] });
}

function clearDestMarker() {
  destMarker.remove();
  src("beam")?.setData(empty());
}

let firstFix = true;
let lastFixCoord = null;

function startGPS() {
  if (!("geolocation" in navigator)) {
    $("locateBtn").classList.add("err");
    return;
  }
  navigator.geolocation.watchPosition(
    (pos) => {
      const { longitude, latitude, accuracy, heading, speed } = pos.coords;
      const coord = [longitude, latitude];
      let hdg = heading;
      if ((hdg == null || isNaN(hdg)) && lastFixCoord && distance(lastFixCoord, coord) > 4) hdg = bearing(lastFixCoord, coord);
      lastFixCoord = coord;
      state.me = coord;
      state.accuracy = accuracy;
      state.speed = speed || 0;
      if (hdg != null && !isNaN(hdg)) state.heading = hdg;
      $("locateBtn").classList.remove("err");
      $("locateBtn").classList.add("live");
      if (state.simulating) return;
      src("me-acc")?.setData({ type: "FeatureCollection", features: accuracy < 400 ? [circle(coord, accuracy)] : [] });
      onPosition(coord, state.heading, state.speed);
      if (firstFix) {
        firstFix = false;
        stopSpin();
        applyTheme();
        if (state.view === "browse" && !state.place) {
          map.flyTo({ center: coord, zoom: 16, pitch: state.pitched ? 55 : 0, bearing: -15, duration: 4000, essential: true });
        }
        if (state.autoStart) maybeAutoStart();
      }
    },
    (err) => {
      $("locateBtn").classList.add("err");
      if (firstFix && err.code === 1) toast("Localização desativada. Você ainda pode buscar e traçar rotas.", 4200);
    },
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }
  );
}

function onPosition(coord, heading, speed) {
  meMarker.setLngLat(coord);
  if (!meMarker._map) meMarker.addTo(map);
  if (heading != null) meMarker.setRotation(heading);
  if (state.navigating) {
    updateSpeed(speed || 0);
    navTick(coord, heading);
  }
}

const q = $("q");
let searchTimer = null;
let searchCtl = null;
let listItems = [];
let selIndex = -1;

CATEGORIES.forEach((cat, i) => {
  const b = document.createElement("button");
  b.className = "chip";
  b.style.setProperty("--i", i);
  b.innerHTML = `${icon(cat.icon)}<span>${cat.label}</span>`;
  b.addEventListener("click", () => runCategory(cat, b));
  $("chips").appendChild(b);
});
document.querySelectorAll(".ctrl").forEach((c, i) => c.style.setProperty("--i", i));

const PLACEHOLDERS = { place: "Buscar lugares e endereços", origin: "Escolher ponto de partida", dest: "Escolher destino", stop: "Adicionar uma parada" };

function openSearch(target = "place") {
  state.searchTarget = target;
  q.placeholder = PLACEHOLDERS[target.startsWith("stop") ? "stop" : target];
  if (target !== "place") q.value = "";
  setView("search");
  $("qClear").hidden = !q.value;
  if (q.value.trim().length >= 2) runSearch(q.value.trim());
  else renderHome();
  requestAnimationFrame(() => q.focus());
}

function closeSearch() {
  q.blur();
  searchCtl?.abort();
  if (state.searchTarget !== "place") setView("directions");
  else setView(state.returnView === "place" && state.place ? "place" : "browse");
}

q.addEventListener("focus", () => {
  if (state.view !== "search") openSearch(state.view === "directions" ? state.searchTarget : "place");
});

q.addEventListener("input", () => {
  $("qClear").hidden = !q.value;
  clearTimeout(searchTimer);
  const v = q.value.trim();
  if (v.length < 2) return renderHome();
  searchTimer = setTimeout(() => runSearch(v), 280);
});

q.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (!listItems.length) return;
    selIndex = (selIndex + (e.key === "ArrowDown" ? 1 : -1) + listItems.length) % listItems.length;
    [...$("results").children].forEach((li, i) => li.classList.toggle("sel", i === selIndex));
  } else if (e.key === "Enter") {
    e.preventDefault();
    const it = listItems[selIndex >= 0 ? selIndex : 0];
    if (it) choose(it);
  } else if (e.key === "Escape") closeSearch();
});

$("sbLead").addEventListener("click", () => (state.view === "search" ? closeSearch() : q.focus()));

$("qClear").addEventListener("click", () => {
  q.value = "";
  $("qClear").hidden = true;
  setPlaces([]);
  document.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
  if (state.view !== "search") openSearch("place");
  else renderHome();
  q.focus();
});

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SR) {
  $("micBtn").hidden = false;
  let rec = null;
  $("micBtn").addEventListener("click", () => {
    if (rec) return rec.stop();
    rec = new SR();
    rec.lang = "pt-BR";
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    $("micBtn").classList.add("listening");
    toast("Pode falar…", 2000);
    rec.onresult = (e) => {
      const text = [...e.results].map((r) => r[0].transcript).join(" ");
      q.value = text;
      $("qClear").hidden = !text;
      if (e.results[e.results.length - 1].isFinal) {
        if (state.view !== "search") openSearch(state.view === "directions" ? state.searchTarget : "place");
        runSearch(text.trim());
      }
    };
    rec.onerror = () => toast("Não consegui ouvir. Tente de novo.");
    rec.onend = () => {
      $("micBtn").classList.remove("listening");
      rec = null;
    };
    rec.start();
  });
}

function renderSlots() {
  const home = store.saved("home");
  const work = store.saved("work");
  $("homeSub").textContent = home ? home.main : "Definir";
  $("workSub").textContent = work ? work.main : "Definir";
  document.querySelectorAll("[data-slot-sub]").forEach((el) => {
    const p = store.saved(el.dataset.slotSub);
    el.textContent = p ? p.main : "Definir";
  });
}

function renderHome() {
  $("quick").hidden = state.searchTarget !== "place";
  renderSlots();
  const home = store.saved("home");
  const work = store.saved("work");
  const items = [];
  if (state.searchTarget === "origin" && state.me) items.push({ mine: true, main: "Sua localização", sub: "GPS", icon: "locate" });
  if (state.searchTarget !== "place") {
    if (home) items.push({ ...home, icon: "home", sub: home.sub || "Casa" });
    if (work) items.push({ ...work, icon: "work", sub: work.sub || "Trabalho" });
  }
  const favs = store.favorites().map((f) => ({ ...f, icon: "star" }));
  const recents = store.recents().map((r) => ({ ...r, icon: "clock" }));
  items.push(...favs, ...recents);
  $("clearRecents").hidden = !recents.length;
  renderList(items, favs.length ? "Salvos e recentes" : "Recentes", "Busque um endereço, lugar ou cidade em qualquer lugar do mundo");
}

function listItem(it, onClick, onRemove) {
  const li = document.createElement("li");
  li.innerHTML = `<span class="ri${it.mine ? " mine" : ""}">${icon(it.icon || "pin")}</span><span class="rt"><b></b><small></small></span><span class="rd"></span>`;
  li.querySelector("b").textContent = it.main;
  li.querySelector("small").textContent = [it.kind && it.kind !== "Local" && it.kind !== it.main ? it.kind : null, it.sub].filter(Boolean).join(" · ");
  if (!it.mine && it.coord && state.me) li.querySelector(".rd").textContent = fmtDistance(distance(state.me, it.coord));
  if (onRemove) {
    const x = document.createElement("button");
    x.className = "row-act";
    x.innerHTML = icon("trash");
    x.addEventListener("click", (e) => {
      e.stopPropagation();
      onRemove();
    });
    li.appendChild(x);
  }
  li.addEventListener("mousedown", (e) => e.preventDefault());
  li.addEventListener("click", onClick);
  return li;
}

function loaderLi() {
  return `<li class="empty"><div class="goo-loader"><i></i><i></i><i></i></div></li>`;
}

function renderList(items, title, emptyMsg, loading = false) {
  $("listTitle").textContent = title || "";
  const ul = $("results");
  ul.innerHTML = "";
  listItems = items;
  selIndex = -1;
  if (loading) {
    ul.innerHTML = loaderLi();
    return;
  }
  if (!items.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = emptyMsg || "Nada encontrado";
    ul.appendChild(li);
    return;
  }
  items.forEach((it) => ul.appendChild(listItem(it, () => choose(it))));
  stagger(ul);
}

async function runSearch(v) {
  searchCtl?.abort();
  searchCtl = new AbortController();
  $("quick").hidden = true;
  if (!listItems.length) renderList([], "Resultados", "", true);
  try {
    const list = await searchPlaces(v, themeCenter(), searchCtl.signal);
    renderList(list.map((it) => ({ ...it, icon: "pin" })), "Resultados", "Nada encontrado. Tente outro nome ou endereço.");
  } catch (e) {
    if (e.name !== "AbortError") renderList([], "Resultados", navigator.onLine ? "Busca indisponível no momento. Tente de novo." : "Sem internet. A busca volta quando a conexão voltar.");
  }
}

function choose(it) {
  if (!it.mine) store.pushRecent(it);
  q.blur();
  const t = state.searchTarget;
  if (t === "origin") {
    state.origin = it.mine ? null : it;
    openDirections();
  } else if (t === "dest") {
    state.dest = it;
    openDirections();
  } else if (t === "stopnew") {
    state.stops.push(it);
    openDirections();
  } else if (t.startsWith("stop:")) {
    state.stops[Number(t.slice(5))] = it;
    openDirections();
  } else openPlace(it);
}

$("clearRecents").addEventListener("click", () => {
  store.clearRecents();
  renderHome();
});

document.querySelectorAll(".quick-item").forEach((b) =>
  b.addEventListener("click", () => {
    const p = store.saved(b.dataset.slot);
    if (p) {
      state.dest = p;
      state.origin = null;
      state.stops = [];
      openDirections();
    } else toast(`Abra um lugar e toque em “${b.dataset.slot === "home" ? "Casa" : "Trabalho"}” para salvar.`);
  })
);

function setPlaces(items) {
  state.placeResults = items;
  src("places")?.setData({
    type: "FeatureCollection",
    features: items.map((it, i) => ({ type: "Feature", properties: { i, name: it.main }, geometry: { type: "Point", coordinates: it.coord } })),
  });
}

let catCtl = null;
async function runCategory(cat, chip) {
  stopSpin();
  document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === chip));
  state.searchTarget = "place";
  q.value = cat.label;
  $("qClear").hidden = false;
  setView("search");
  $("quick").hidden = true;
  $("clearRecents").hidden = true;
  renderList([], `${cat.label} por perto`, "", true);
  const c = map.getZoom() >= 12 ? [map.getCenter().lng, map.getCenter().lat] : themeCenter();
  catCtl?.abort();
  catCtl = new AbortController();
  try {
    let items = await nearby(cat, c, 2500, catCtl.signal);
    items = items
      .map((it) => ({ ...it, icon: cat.icon }))
      .sort((a, b) => (b.named - a.named) || distance(c, a.coord) - distance(c, b.coord))
      .slice(0, 30)
      .sort((a, b) => distance(c, a.coord) - distance(c, b.coord));
    setPlaces(items);
    renderList(items, `${cat.label} por perto`, "Nada encontrado nesta área. Mova o mapa e tente de novo.");
    if (items.length) fitTo(items.map((i) => i.coord), { maxZoom: 16 });
  } catch (e) {
    if (e.name !== "AbortError") renderList([], `${cat.label} por perto`, "Serviço de lugares ocupado. Tente de novo em instantes.");
  }
}

let etaCtl = null;
let wxCtl = null;
function openPlace(it) {
  stopSpin();
  state.place = it;
  state.searchTarget = "place";
  q.value = it.main;
  $("qClear").hidden = false;
  setDestMarker(it.coord);
  originMarker.remove();
  setView("place");
  $("plKind").textContent = it.kind || "Local";
  $("plName").textContent = it.main;
  $("plAddr").textContent = it.sub || "";
  renderPlaceMeta(it, null);
  renderPlaceExtra(it);
  updatePlaceButtons();
  $("plWeather").hidden = true;
  const offset = WIDE() ? [240, 40] : [0, -Math.round(innerHeight * 0.22)];
  map.flyTo({ center: it.coord, zoom: Math.max(Math.min(map.getZoom(), 17), 15.5), pitch: state.pitched ? 50 : 0, offset, duration: 1600, essential: true });

  if (!it.sub) {
    reverse(it.coord).then((r) => {
      if (!r || state.place !== it) return;
      it.sub = [r.main !== it.main ? r.main : null, r.sub].filter(Boolean).join(" · ");
      $("plAddr").textContent = it.sub;
    }).catch(() => {});
  }

  etaCtl?.abort();
  if (state.me) {
    etaCtl = new AbortController();
    getRoutes("car", [state.me, it.coord], settings.avoid, etaCtl.signal)
      .then((rs) => state.place === it && renderPlaceMeta(it, rs[0]))
      .catch(() => {});
  }

  wxCtl?.abort();
  wxCtl = new AbortController();
  weather(it.coord, wxCtl.signal).then((w) => {
    if (state.place !== it) return;
    const box = $("plWeather");
    box.innerHTML = `<span class="w-ic">${icon(w.icon)}</span><span><b>${w.temp}°</b><small>${w.label} · sensação ${w.feels}° · vento ${w.wind} km/h</small></span>`;
    box.hidden = false;
  }).catch(() => {});
}

function renderPlaceMeta(it, carRoute) {
  const tags = [];
  if (state.me) tags.push(`<span class="tag">${icon("pin")}${fmtDistance(distance(state.me, it.coord))}</span>`);
  if (carRoute) tags.push(`<span class="tag iri">${icon("car")}${fmtDuration(carRoute.duration)}</span>`);
  tags.push(`<span class="tag">${it.coord[1].toFixed(5)}, ${it.coord[0].toFixed(5)}</span>`);
  $("plMeta").innerHTML = tags.join("");
}

function renderPlaceExtra(it) {
  const box = $("plExtra");
  box.innerHTML = "";
  const add = (ic, text, href) => {
    const a = document.createElement(href ? "a" : "div");
    if (href) {
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener";
    }
    a.innerHTML = icon(ic);
    a.append(document.createTextNode(text));
    box.appendChild(a);
  };
  if (it.hours) add("clock", it.hours);
  if (it.phone) add("phone", it.phone, `tel:${it.phone.replace(/\s/g, "")}`);
  if (it.web) add("globe", it.web.replace(/^https?:\/\//, "").replace(/\/$/, ""), it.web.startsWith("http") ? it.web : `https://${it.web}`);
}

const sameCoord = (a, b) => a && b && a.coord[0].toFixed(5) === b.coord[0].toFixed(5) && a.coord[1].toFixed(5) === b.coord[1].toFixed(5);

function updatePlaceButtons() {
  const p = state.place;
  if (!p) return;
  const fav = store.isFavorite(p);
  $("plSave").classList.toggle("saved", fav);
  $("plSave").innerHTML = `${icon(fav ? "starFill" : "star")}<span>${fav ? "Salvo" : "Salvar"}</span>`;
  $("plHome").classList.toggle("on", !!sameCoord(store.saved("home"), p));
  $("plWork").classList.toggle("on", !!sameCoord(store.saved("work"), p));
}

function closePlace() {
  state.place = null;
  clearDestMarker();
  q.value = "";
  $("qClear").hidden = true;
  setView("browse");
}

$("plClose").addEventListener("click", closePlace);
$("plRoute").addEventListener("click", () => {
  state.dest = state.place;
  state.origin = null;
  state.stops = [];
  openDirections();
});
$("plSave").addEventListener("click", () => {
  const on = store.toggleFavorite(state.place);
  toast(on ? "Salvo nos seus lugares ✦" : "Removido dos salvos");
  updatePlaceButtons();
});
$("plShare").addEventListener("click", () => sharePlace(state.place));
$("plHome").addEventListener("click", () => {
  store.setSaved("home", state.place);
  toast("Definido como Casa");
  updatePlaceButtons();
});
$("plWork").addEventListener("click", () => {
  store.setSaved("work", state.place);
  toast("Definido como Trabalho");
  updatePlaceButtons();
});

async function shareLink(title, text, url) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (e) {
      if (e.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast("Link copiado");
  } catch {
    prompt("Copie o link:", url);
  }
}

function sharePlace(p) {
  if (!p) return;
  const url = `${location.origin}${location.pathname}?to=${p.coord[1].toFixed(6)},${p.coord[0].toFixed(6)}&n=${encodeURIComponent(p.main)}`;
  shareLink(p.main, `${p.main} · LINEA`, url);
}

function openFromUrl(p) {
  const to = p.get("to");
  if (!to) return;
  const [lat, lon] = to.split(",").map(Number);
  if (isNaN(lat) || isNaN(lon)) return;
  openPlace({ coord: [lon, lat], main: p.get("n") || "Local compartilhado", sub: "", kind: "Compartilhado" });
}

function renderDirFields() {
  const box = $("dirFields");
  box.innerHTML = "";
  const field = (dot, label, cls, onClick, onRemove) => {
    const b = document.createElement("button");
    b.className = `dir-field ${cls || ""}`;
    b.innerHTML = `<i class="${dot}"></i><span></span>`;
    b.querySelector("span").textContent = label;
    b.addEventListener("click", onClick);
    if (onRemove) {
      const x = document.createElement("span");
      x.className = "x";
      x.innerHTML = icon("close");
      x.addEventListener("click", (e) => {
        e.stopPropagation();
        onRemove();
      });
      b.appendChild(x);
    }
    box.appendChild(b);
  };
  field("dot-o", state.origin ? state.origin.main : "Sua localização", state.origin ? "" : "mine", () => openSearch("origin"));
  state.stops.forEach((s, i) =>
    field("dot-s", s.main, "", () => openSearch(`stop:${i}`), () => {
      state.stops.splice(i, 1);
      openDirections();
    })
  );
  field("dot-d", state.dest.main, "", () => openSearch("dest"));
  $("addStop").disabled = state.stops.length >= 3;
  document.querySelectorAll(".avoid").forEach((b) => {
    const k = b.dataset.avoid;
    b.classList.toggle("on", !!settings.avoid[k]);
    b.hidden = state.mode !== "car" && k !== "ferry";
  });
}

function openDirections() {
  setView("directions");
  renderDirFields();
  setDestMarker(state.dest.coord);
  if (state.origin) originMarker.setLngLat(state.origin.coord).addTo(map);
  else originMarker.remove();
  src("stops")?.setData({
    type: "FeatureCollection",
    features: state.stops.map((s, i) => ({ type: "Feature", properties: { n: String(i + 1) }, geometry: { type: "Point", coordinates: s.coord } })),
  });
  $("steps").hidden = true;
  planRoutes(true);
}

$("addStop").addEventListener("click", () => {
  if (state.stops.length >= 3) return toast("Até 3 paradas por rota");
  openSearch("stopnew");
});
document.querySelectorAll(".avoid").forEach((b) =>
  b.addEventListener("click", () => {
    const k = b.dataset.avoid;
    settings.avoid[k] = !settings.avoid[k];
    saveSettings();
    b.classList.toggle("on", settings.avoid[k]);
    planRoutes(false);
  })
);

$("dirBack").addEventListener("click", () => {
  routeCtl?.abort();
  clearRouteLayers();
  originMarker.remove();
  src("stops")?.setData(empty());
  state.routes = {};
  state.stops = [];
  if (state.dest) openPlace(state.dest);
  else setView("browse");
});
$("dirSwap").addEventListener("click", () => {
  const from = state.origin || (state.me ? { coord: state.me, main: "Sua localização", sub: "", isMe: true } : null);
  if (!from) return toast("Sem localização para inverter");
  const to = state.dest;
  state.dest = from;
  state.origin = to.isMe ? null : to;
  state.stops.reverse();
  openDirections();
});

let routeCtl = null;

async function planRoutes(fit) {
  const from = state.origin?.coord || state.me;
  if (!from) {
    toast("Escolha um ponto de partida");
    openSearch("origin");
    return;
  }
  const points = [from, ...state.stops.map((s) => s.coord), state.dest.coord];
  document.querySelectorAll(".mode-eta").forEach((el) => (el.textContent = "···"));
  $("routeList").innerHTML = loaderLi();
  $("goBtn").disabled = true;
  clearRouteLayers();

  routeCtl?.abort();
  routeCtl = new AbortController();
  const signal = routeCtl.signal;
  state.routes = {};
  state.routeIdx = 0;
  const modes = ["car", "bike", "foot"];
  let shown = false;

  await Promise.all(
    modes.map(async (m) => {
      const eta = document.querySelector(`.mode[data-mode="${m}"] .mode-eta`);
      try {
        const list = await getRoutes(m, points, settings.avoid, signal);
        state.routes[m] = list;
        eta.textContent = fmtDuration(list[0].duration);
        if (m === state.mode) {
          showRoutes(fit);
          shown = true;
        }
      } catch (e) {
        if (e.name !== "AbortError") eta.textContent = "—";
      }
    })
  );
  if (signal.aborted) return;
  if (!shown) {
    const any = modes.find((m) => state.routes[m]);
    if (any) selectMode(any, fit);
    else if (state.resumeRoute) {
      state.routes[state.mode] = [state.resumeRoute];
      showRoutes(fit);
      toast("Sem internet: usando a rota salva no aparelho");
    } else $("routeList").innerHTML = `<li class="empty">${navigator.onLine ? "Não foi possível traçar uma rota até esse local." : "Sem internet para calcular rotas agora."}</li>`;
  }
  state.resumeRoute = null;
  if (state.autoStart) maybeAutoStart();
}

function maybeAutoStart() {
  if (!state.autoStart || !currentRoute() || !state.me) return;
  state.autoStart = false;
  startNav(false);
}

function selectMode(m, fit = true) {
  state.mode = m;
  state.routeIdx = 0;
  document.querySelectorAll(".mode").forEach((b) => b.classList.toggle("active", b.dataset.mode === m));
  renderDirFields();
  showRoutes(fit);
}

document.querySelectorAll(".mode").forEach((b) => b.addEventListener("click", () => selectMode(b.dataset.mode)));

const currentRoute = () => (state.routes[state.mode] || [])[state.routeIdx];

function viaName(r) {
  let best = null;
  for (const s of r.steps) if (s.name && (!best || s.distance > best.distance)) best = s;
  return best ? best.name : null;
}

function showRoutes(fit) {
  const list = state.routes[state.mode];
  if (!list || !list.length) {
    clearRouteLayers();
    $("routeList").innerHTML = `<li class="empty">Sem rota para este modo.</li>`;
    $("goBtn").disabled = true;
    return;
  }
  state.routeIdx = Math.min(state.routeIdx, list.length - 1);
  const r = list[state.routeIdx];
  state.line = indexLine(r.geometry.coordinates);
  src("route").setData({ type: "Feature", properties: {}, geometry: r.geometry });
  src("route-alt").setData({
    type: "FeatureCollection",
    features: list.map((x, i) => (i === state.routeIdx ? null : { type: "Feature", properties: { idx: i }, geometry: x.geometry })).filter(Boolean),
  });
  src("route-wall").setData(wallPolygons(r.geometry.coordinates));
  $("goBtn").disabled = false;

  const ul = $("routeList");
  ul.innerHTML = "";
  const fastest = Math.min(...list.map((x) => x.duration));
  const avoiding = Object.values(settings.avoid).some(Boolean) && (state.mode === "car" || settings.avoid.ferry);
  list.forEach((x, i) => {
    const li = document.createElement("li");
    li.className = i === state.routeIdx ? "active" : "";
    const via = viaName(x);
    const diff = x.duration - fastest;
    const extra = [];
    if (state.stops.length) extra.push(`<span class="tag">${state.stops.length} parada${state.stops.length > 1 ? "s" : ""}</span>`);
    if (avoiding && x.engine === "osrm") extra.push('<span class="tag">evitar indisponível agora</span>');
    li.innerHTML = `<span class="rl-time">${fmtDuration(x.duration)}</span><span class="rl-arrive">chega ${fmtClock(x.duration)}</span>
      <span class="rl-sub">${fmtDistance(x.distance)}${via ? ' · via <span class="via"></span>' : ""}${diff < 30 ? ' <span class="tag iri">mais rápida</span>' : ` <span class="tag">+${fmtDuration(diff)}</span>`}${extra.join("")}</span>`;
    if (via) li.querySelector(".via").textContent = via;
    li.addEventListener("click", () => selectRoute(i));
    ul.appendChild(li);
  });
  stagger(ul);

  const ol = $("steps");
  ol.innerHTML = "";
  r.steps.forEach((s) => {
    const ins = instruction(s);
    const li = document.createElement("li");
    li.innerHTML = `<span class="st-arrow">${ins.arrow}</span><span></span><span class="st-d">${s.distance > 0 ? fmtDistance(s.distance) : ""}</span>`;
    li.children[1].textContent = ins.text;
    ol.appendChild(li);
  });
  stagger(ol);

  if (fit) fitTo(r.geometry.coordinates, { maxZoom: 17 });
}

function selectRoute(i) {
  state.routeIdx = i;
  showRoutes(false);
}

function clearRouteLayers() {
  ["route", "route-alt", "route-wall"].forEach((s) => src(s)?.setData(empty()));
  state.line = null;
}

$("stepsBtn").addEventListener("click", () => {
  const ol = $("steps");
  ol.hidden = !ol.hidden;
  $("stepsBtn").classList.toggle("on", !ol.hidden);
  if (!ol.hidden) ol.scrollIntoView({ behavior: "smooth", block: "nearest" });
});

const THRESHOLDS = { car: [800, 250, 45], bike: [250, 80, 20], foot: [120, 40, 12] };
let simFrame = null;

function computeStepCum(r) {
  state.stepCum = [];
  let acc = 0;
  for (const s of r.steps) {
    state.stepCum.push(acc);
    acc += s.distance;
  }
}

async function loadSpeedLimits(r) {
  state.limits = null;
  $("limitSign").hidden = true;
  if (r.mode !== "car") return;
  try {
    const coords = simplify(r.geometry.coordinates, 4, 3500);
    const data = await speedLimits(encodePolyline(coords));
    const shape = decodePolyline(data.shape);
    const seg = new Array(Math.max(0, shape.length - 1)).fill(0);
    for (const e of data.edges) {
      if (!e.speed_limit || e.speed_limit <= 0 || e.speed_limit > 200) continue;
      for (let k = e.begin_shape_index; k < e.end_shape_index && k < seg.length; k++) seg[k] = e.speed_limit;
    }
    if (state.navigating) state.limits = { line: indexLine(shape), seg };
  } catch {}
}

function limitAt(coord) {
  const L = state.limits;
  if (!L) return 0;
  const { along } = project(L.line, coord);
  const cum = L.line.cum;
  let lo = 0, hi = cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= along) lo = mid;
    else hi = mid;
  }
  return L.seg[lo] || 0;
}

function updateSpeed(ms) {
  const kmh = Math.round(ms * 3.6);
  $("speedVal").textContent = kmh;
  const coord = state.navInfo?.coord;
  const lim = coord ? limitAt(coord) : 0;
  $("limitSign").hidden = !lim;
  if (lim) $("limitVal").textContent = lim;
  $("speedBubble").classList.toggle("over", !!lim && kmh > lim + 3);
}

async function startNav(simulate) {
  if (!currentRoute()) return;
  if (!simulate && !state.me) return toast("Sem sinal de GPS. Use “Simular” para ver o trajeto.");
  if (!simulate && state.origin) {
    state.origin = null;
    originMarker.remove();
    await planRoutes(false);
    if (!currentRoute()) return;
  }
  const r = currentRoute();
  state.navigating = true;
  state.simulating = simulate;
  state.following = true;
  state.spoken = {};
  state.offRoute = 0;
  state.stops.forEach((s) => (s.reached = false));
  computeStepCum(r);
  setView("nav");
  setOverviewIcon();
  $("navMute").innerHTML = icon(settings.voice ? "volume" : "mute");
  $("navLive").classList.toggle("on", !!state.live);
  $("lanes").hidden = true;
  map.setPadding({ top: Math.round(innerHeight * 0.42), bottom: 0, left: 0, right: 0 });
  requestWakeLock();
  const start = simulate ? r.geometry.coordinates[0] : state.me;
  state.rec = { points: [start], dist: 0, start: Date.now(), dest: state.dest.main, mode: state.mode, sim: simulate };
  state.navInfo = { coord: start, heading: 0, speed: 0, remaining: r.distance, eta: r.duration };
  if (!simulate) {
    store.set("activeTrip", {
      dest: state.dest, stops: state.stops, mode: state.mode, ts: Date.now(),
      route: { mode: r.mode, engine: r.engine, geometry: r.geometry, distance: r.distance, duration: r.duration, steps: r.steps },
    });
  }
  loadSpeedLimits(r);
  voice.say(instruction(r.steps[0]).text + (r.steps[1] ? `. Depois, ${instruction(r.steps[1]).text.toLowerCase()}` : ""));
  if (simulate) runSimulation();
  else navTick(state.me, state.heading);
}

function saveTrip() {
  const rec = state.rec;
  state.rec = null;
  if (!rec || rec.dist < 50) return;
  store.addTrip({
    id: uid(8), date: rec.start, dest: rec.dest, mode: rec.mode, sim: rec.sim,
    dist: Math.round(rec.dist), dur: Math.round((Date.now() - rec.start) / 1000),
    points: simplify(rec.points, 10, 150).map((c) => [+c[0].toFixed(5), +c[1].toFixed(5)]),
  });
}

function stopNav(arrived = false) {
  state.navigating = false;
  state.simulating = false;
  cancelAnimationFrame(simFrame);
  voice.stop();
  releaseWakeLock();
  saveTrip();
  stopLive(arrived);
  store.set("activeTrip", null);
  state.limits = null;
  $("speedBubble").classList.remove("over");
  map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  if (state.me) {
    meMarker.setLngLat(state.me);
    if (state.heading != null) meMarker.setRotation(state.heading);
  } else meMarker.remove();
  if (arrived) {
    clearRouteLayers();
    src("stops")?.setData(empty());
    state.routes = {};
    state.stops = [];
    openPlace(state.dest);
  } else {
    setView("directions");
    showRoutes(true);
  }
}

function renderLanes(step, prev, toMan) {
  const box = $("lanes");
  const lanes = step?.intersections?.[0]?.lanes || (prev?.intersections || []).slice().reverse().find((i) => i.lanes)?.lanes;
  if (!lanes || lanes.length < 2 || toMan > 600) {
    box.hidden = true;
    return;
  }
  const html = lanes.map((l) => `<span class="${l.valid ? "ok" : ""}">${laneArrow(l)}</span>`).join("");
  if (box.innerHTML !== html) box.innerHTML = html;
  box.hidden = false;
}

function navTick(coord, heading) {
  const line = state.line;
  const r = currentRoute();
  if (!line || !r || !state.navigating) return;

  const { along, offset } = project(line, coord);
  const remaining = Math.max(0, line.total - along);

  if (state.rec) {
    const last = state.rec.points[state.rec.points.length - 1];
    const d = distance(last, coord);
    if (d > 12) {
      state.rec.points.push(coord);
      state.rec.dist += d;
    }
  }

  state.stops.forEach((s) => {
    if (!s.reached && distance(coord, s.coord) < 40) {
      s.reached = true;
      voice.say(`Você chegou à parada ${s.main}`);
      toast(`Parada: ${s.main}`);
    }
  });

  if (distance(coord, state.dest.coord) < 25 || remaining < 15) {
    state.navigating = false;
    $("navArrow").textContent = "◎";
    $("navDist").textContent = "Chegou";
    $("navInstr").textContent = state.dest.main;
    $("navNext").hidden = true;
    $("lanes").hidden = true;
    voice.say("Você chegou ao destino");
    state.navInfo = { ...state.navInfo, coord, remaining: 0, eta: 0 };
    setTimeout(() => stopNav(true), 2600);
    return;
  }

  if (!state.simulating && offset > 45) {
    state.offRoute++;
    if (state.offRoute >= 3 && !state.rerouting) reroute();
  } else state.offRoute = 0;

  let idx = state.stepCum.findIndex((d) => d > along + 3);
  if (idx === -1) idx = r.steps.length - 1;
  const step = r.steps[idx];
  const ins = instruction(step);
  const toMan = Math.max(0, state.stepCum[idx] - along);
  $("navArrow").textContent = ins.arrow;
  $("navDist").textContent = fmtDistance(toMan);
  $("navInstr").textContent = ins.text;
  renderLanes(step, r.steps[idx - 1], toMan);

  const next = r.steps[idx + 1];
  if (next && toMan < 400) {
    const ni = instruction(next);
    $("navNext").hidden = false;
    $("navNext").textContent = `Depois ${ni.arrow}  ${ni.text}`;
  } else $("navNext").hidden = true;

  const th = THRESHOLDS[state.mode];
  const said = state.spoken[idx] || (state.spoken[idx] = new Set());
  for (const t of th) {
    if (toMan <= t && !said.has(t)) {
      th.filter((x) => x >= t).forEach((x) => said.add(x));
      voice.say(spokenInstruction(step, toMan, t === th[th.length - 1]));
      break;
    }
  }

  const remTime = r.duration * (remaining / line.total);
  $("navArrive").textContent = `Chega ${fmtClock(remTime)}`;
  $("navRem").textContent = `${fmtDuration(remTime)} · ${fmtDistance(remaining)}`;

  const ahead = pointAt(line, along + 25).bearing;
  state.navInfo = { coord, heading: heading ?? ahead, speed: state.simulating ? state.navInfo?.speed || 0 : state.speed, remaining, eta: remTime };
  meMarker.setRotation(heading ?? ahead);
  if (!state.following) return;
  const cam = { center: coord, bearing: ahead, pitch: state.pitched ? 68 : 0, zoom: state.mode === "car" ? 17.2 : 18 };
  if (state.simulating) map.jumpTo(cam);
  else map.easeTo({ ...cam, duration: 950, easing: (t) => t });
}

async function reroute() {
  state.rerouting = true;
  toast("Recalculando rota…");
  voice.say("Recalculando rota");
  try {
    const points = [state.me, ...state.stops.filter((s) => !s.reached).map((s) => s.coord), state.dest.coord];
    const list = await getRoutes(state.mode, points, settings.avoid);
    state.routes[state.mode] = list;
    state.routeIdx = 0;
    showRoutes(false);
    computeStepCum(list[0]);
    state.spoken = {};
    loadSpeedLimits(list[0]);
  } catch {
    toast("Sem conexão para recalcular. Siga a linha da rota.");
  }
  state.offRoute = 0;
  state.rerouting = false;
}

function runSimulation() {
  const line = state.line;
  const speed = { car: 13.9, bike: 5.5, foot: 1.4 }[state.mode];
  const factor = Math.max(3, line.total / 100 / speed);
  let along = 0;
  let last = performance.now();
  state.navInfo.speed = speed;
  const frame = (now) => {
    if (!state.simulating || !state.navigating) return;
    along += speed * factor * Math.min(0.5, (now - last) / 1000);
    last = now;
    const p = pointAt(line, along);
    meMarker.setLngLat(p.coord);
    if (!meMarker._map) meMarker.addTo(map);
    navTick(p.coord, p.bearing);
    updateSpeed(speed);
    simFrame = requestAnimationFrame(frame);
  };
  simFrame = requestAnimationFrame(frame);
}

function setOverviewIcon() {
  $("navOverview").innerHTML = icon(state.following ? "overview" : "locate");
  $("navOverview").setAttribute("aria-label", state.following ? "Visão geral" : "Retomar");
}

$("goBtn").addEventListener("click", () => startNav(false));
$("simBtn").addEventListener("click", () => startNav(true));
$("navExit").addEventListener("click", () => stopNav(false));
$("navMute").addEventListener("click", () => {
  settings.voice = !settings.voice;
  voice.enabled = settings.voice;
  if (!settings.voice) voice.stop();
  saveSettings();
  $("optVoice").checked = settings.voice;
  $("navMute").innerHTML = icon(settings.voice ? "volume" : "mute");
  toast(settings.voice ? "Voz ativada" : "Voz desativada");
});
$("navOverview").addEventListener("click", () => {
  state.following = !state.following;
  setOverviewIcon();
  if (!state.following) {
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    const meNow = meMarker.getLngLat();
    const rest = state.line ? sliceFrom(state.line, project(state.line, [meNow.lng, meNow.lat]).along) : [];
    fitTo(rest, { padding: { top: 200, bottom: 130, left: 50, right: 50 }, pitch: 30 });
  } else map.setPadding({ top: Math.round(innerHeight * 0.42), bottom: 0, left: 0, right: 0 });
});
map.on("dragstart", () => {
  if (state.navigating && state.following) {
    state.following = false;
    setOverviewIcon();
  }
});

async function requestWakeLock() {
  try {
    state.wakeLock = await navigator.wakeLock?.request("screen");
  } catch {}
}
function releaseWakeLock() {
  state.wakeLock?.release?.().catch(() => {});
  state.wakeLock = null;
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && state.navigating) requestWakeLock();
});

async function startLive() {
  const id = uid(10);
  const key = uid(16);
  const push = async (extra = {}) => {
    const n = state.navInfo;
    if (!n) return;
    await postLive(id, {
      key, coord: n.coord, heading: n.heading, speed: n.speed, remaining: n.remaining, eta: n.eta,
      mode: state.mode, dest: state.dest?.coord, destName: state.dest?.main, ...extra,
    });
  };
  try {
    await push();
  } catch {
    toast("Viagem ao vivo precisa do servidor do LINEA rodando (npm start)", 4500);
    return;
  }
  state.live = { id, key, push, timer: setInterval(() => push().catch(() => {}), 4000) };
  $("navLive").classList.add("on");
  shareLink("Minha viagem no LINEA", `Acompanhe minha chegada em ${state.dest?.main || "destino"}`, `${location.origin}${location.pathname}?watch=${id}`);
}

function stopLive(arrived) {
  if (!state.live) return;
  clearInterval(state.live.timer);
  state.live.push({ ended: true, remaining: arrived ? 0 : state.navInfo?.remaining || 0 }).catch(() => {});
  state.live = null;
  $("navLive").classList.remove("on");
}

$("navLive").addEventListener("click", () => {
  if (state.live) {
    stopLive(false);
    toast("Compartilhamento encerrado");
  } else startLive();
});

function startWatch(id) {
  if (!/^[a-z0-9]{6,16}$/.test(id)) return;
  stopSpin();
  setView("watch");
  let first = true;
  const tick = async () => {
    try {
      const t = await getLive(id);
      if (!t) {
        $("watchSub").textContent = "Viagem não encontrada ou já encerrada.";
        return;
      }
      $("watchTitle").textContent = t.destName ? `Indo para ${t.destName}` : "Acompanhando viagem";
      const age = Math.round((Date.now() - t.ts) / 1000);
      const arrive = new Date(t.ts + t.eta * 1000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      $("watchSub").textContent = t.ended ? (t.remaining < 50 ? "Chegou ao destino ✦" : "Compartilhamento encerrado.") : `Atualizado há ${age}s`;
      $("watchEta").textContent = t.ended ? "—" : arrive;
      $("watchRem").textContent = fmtDistance(t.remaining);
      $("watchSpd").textContent = Math.round(t.speed * 3.6);
      friendMarker.setLngLat(t.coord).setRotation(t.heading).addTo(map);
      if (t.dest) setDestMarker(t.dest);
      if (first) {
        first = false;
        map.flyTo({ center: t.coord, zoom: 15, pitch: 50, duration: 2500 });
      } else map.easeTo({ center: t.coord, duration: 1200 });
      if (t.ended) clearInterval(state.watch?.timer);
    } catch {
      $("watchSub").textContent = "Sem conexão com o servidor do LINEA.";
    }
  };
  state.watch = { id, timer: setInterval(tick, 3000) };
  tick();
}

$("watchClose").addEventListener("click", () => {
  clearInterval(state.watch?.timer);
  state.watch = null;
  friendMarker.remove();
  clearDestMarker();
  history.replaceState(null, "", location.pathname);
  setView("browse");
});

function checkResume() {
  const t = store.get("activeTrip", null);
  if (!t || Date.now() - t.ts > 6 * 3600 * 1000) return store.set("activeTrip", null);
  $("resumeSub").textContent = `Para ${t.dest.main}`;
  $("resumeBar").hidden = false;
  $("resumeGo").onclick = () => {
    $("resumeBar").hidden = true;
    state.dest = t.dest;
    state.stops = t.stops || [];
    state.origin = null;
    state.mode = t.mode;
    document.querySelectorAll(".mode").forEach((b) => b.classList.toggle("active", b.dataset.mode === t.mode));
    state.resumeRoute = t.route;
    state.autoStart = true;
    if (!state.me) toast("Aguardando GPS para retomar…");
    openDirections();
  };
  $("resumeNo").onclick = () => {
    $("resumeBar").hidden = true;
    store.set("activeTrip", null);
  };
}

let reportsTimer = null;
async function loadReports() {
  if (!settings.reports || state.reportsDown) return src("reports")?.setData(empty());
  if (map.getZoom() < 10) return;
  const b = map.getBounds();
  try {
    state.reports = await getReports([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
    src("reports")?.setData({
      type: "FeatureCollection",
      features: state.reports.map((r) => ({ type: "Feature", properties: { id: r.id, type: r.type, label: reportType(r.type).label, ts: r.ts }, geometry: { type: "Point", coordinates: r.coord } })),
    });
    if (state.panel === "reports") renderReportList();
  } catch {
    state.reportsDown = true;
  }
}
map.on("moveend", () => {
  clearTimeout(reportsTimer);
  reportsTimer = setTimeout(loadReports, 700);
});

const ago = (ts) => {
  const m = Math.round((Date.now() - ts) / 60000);
  return m < 1 ? "agora" : m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)} h`;
};

function reportButtons(box, onPick) {
  box.innerHTML = "";
  REPORT_TYPES.forEach((t) => {
    const b = document.createElement("button");
    b.className = "report-btn";
    b.innerHTML = `<span class="r-ic" style="background:${t.color}">${icon(t.icon)}</span>${t.label}`;
    b.addEventListener("click", () => onPick(t));
    box.appendChild(b);
  });
}

async function sendReport(t) {
  if (state.reportsDown) {
    state.reportsDown = false;
  }
  const coord = state.navInfo && state.navigating ? state.navInfo.coord : state.me || [map.getCenter().lng, map.getCenter().lat];
  if (!state.me && !state.navigating) toast("Sem GPS: aviso marcado no centro do mapa");
  try {
    await postReport(t.id, coord);
    toast(`${t.label} avisado ✦ obrigado`);
    voice.say(`${t.label} registrado`);
    state.reportsDown = false;
    loadReports();
  } catch {
    toast("Avisos precisam do servidor do LINEA rodando (npm start)", 4500);
  }
}

function renderReportList() {
  const ul = $("reportList");
  ul.innerHTML = "";
  const c = themeCenter();
  const list = state.reports.slice().sort((a, b) => distance(c, a.coord) - distance(c, b.coord)).slice(0, 20);
  if (!list.length) {
    ul.innerHTML = `<li class="empty">${state.reportsDown ? "Servidor de avisos indisponível." : "Nenhum aviso nesta área."}</li>`;
    return;
  }
  list.forEach((r) => {
    const t = reportType(r.type);
    const li = listItem({ main: t.label, sub: ago(r.ts), coord: r.coord, icon: t.icon }, () => {
      map.flyTo({ center: r.coord, zoom: 16.5, duration: 1400 });
    });
    li.querySelector(".ri").style.background = t.color;
    li.querySelector(".ri").style.color = "#fff";
    ul.appendChild(li);
  });
  stagger(ul);
}

reportButtons($("reportGrid"), sendReport);
reportButtons($("navReportBox"), (t) => {
  $("navReportBox").hidden = true;
  sendReport(t);
});
$("navReport").addEventListener("click", () => ($("navReportBox").hidden = !$("navReportBox").hidden));

const PANELS = {
  saved: { title: "Salvos", eyebrow: "Seus lugares", render: renderSaved },
  trips: { title: "Viagens", eyebrow: "Histórico", render: renderTrips },
  reports: { title: "Avisos", eyebrow: "Comunidade", render: renderReportList },
  offline: { title: "Offline", eyebrow: "Sem sinal", render: renderOffline },
  style: { title: "Estilo", eyebrow: "Visual", render: renderStyle },
  settings: { title: "Ajustes", eyebrow: "LINEA", render: () => {} },
};

function openSide(panel) {
  if (panel === "search") {
    setView(state.place ? "place" : "browse");
    q.focus();
    return;
  }
  if (state.view === "side" && state.panel === panel) return closeSide();
  const p = PANELS[panel];
  setView("side");
  state.panel = panel;
  $("sidePanel").dataset.panel = panel;
  $("sideTitle").textContent = p.title;
  $("sideEyebrow").textContent = p.eyebrow;
  p.render();
  setRailActive(panel);
  $("sidePanel").style.animation = "none";
  void $("sidePanel").offsetWidth;
  $("sidePanel").style.animation = "";
}

function closeSide() {
  setView(state.returnView === "place" && state.place ? "place" : state.returnView === "directions" && state.dest ? "directions" : "browse");
}

document.querySelectorAll(".rail-item").forEach((b) => b.addEventListener("click", () => openSide(b.dataset.panel)));
$("railLogo").addEventListener("click", () => {
  closeSide();
  map.flyTo({ zoom: 1.8, pitch: 0, bearing: 0, duration: 2600 });
});
$("sideClose").addEventListener("click", closeSide);

function renderSaved() {
  renderSlots();
  const ul = $("savedList");
  ul.innerHTML = "";
  const favs = store.favorites();
  if (!favs.length) {
    ul.innerHTML = '<li class="empty">Toque em “Salvar” na ficha de um lugar para guardá-lo aqui.</li>';
    return;
  }
  favs.forEach((f) =>
    ul.appendChild(listItem({ ...f, icon: "star" }, () => openPlace(f), () => {
      store.toggleFavorite(f);
      renderSaved();
    }))
  );
  stagger(ul);
}

function tripSVG(points, colors) {
  if (!points || points.length < 2) return '<svg class="trip-map"></svg>';
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const span = Math.max(maxX - minX, (maxY - minY) * 1.1, 1e-6);
  const sx = (x) => 10 + ((x - minX) / span) * 44 + (44 - ((maxX - minX) / span) * 44) / 2;
  const sy = (y) => 54 - ((y - minY) / span) * 44 - (44 - ((maxY - minY) / span) * 44) / 2;
  const d = points.map((p, i) => `${i ? "L" : "M"}${sx(p[0]).toFixed(1)} ${sy(p[1]).toFixed(1)}`).join(" ");
  const id = `t${uid(5)}`;
  const s = points[0], e = points[points.length - 1];
  return `<svg class="trip-map" viewBox="0 0 64 64"><defs><linearGradient id="${id}"><stop offset="0" stop-color="${colors[0]}"/><stop offset=".5" stop-color="${colors[1]}"/><stop offset="1" stop-color="${colors[2]}"/></linearGradient></defs>
    <path d="${d}" fill="none" stroke="url(#${id})" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="${sx(s[0])}" cy="${sy(s[1])}" r="3" fill="${colors[0]}"/><circle cx="${sx(e[0])}" cy="${sy(e[1])}" r="3.5" fill="${colors[2]}"/></svg>`;
}

const MODE_LABEL = { car: "carro", bike: "bike", foot: "a pé" };

function renderTrips() {
  const trips = store.trips();
  const totalKm = trips.reduce((a, t) => a + t.dist, 0);
  const totalS = trips.reduce((a, t) => a + t.dur, 0);
  $("tripStats").innerHTML = `
    <div class="stat"><b>${trips.length}</b><span class="eyebrow">viagens</span></div>
    <div class="stat"><b>${fmtDistance(totalKm)}</b><span class="eyebrow">percorrido</span></div>
    <div class="stat"><b>${trips.length ? fmtDuration(totalS) : "0 min"}</b><span class="eyebrow">em rota</span></div>`;
  const ul = $("tripList");
  ul.innerHTML = "";
  if (!trips.length) {
    ul.innerHTML = '<li class="empty">Suas viagens aparecem aqui depois que você navegar com o LINEA.</li>';
    return;
  }
  const colors = routeColors(state.theme, settings.palette);
  trips.forEach((t) => {
    const li = document.createElement("li");
    const date = new Date(t.date).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
    li.innerHTML = `${tripSVG(t.points, colors)}<span><b></b><small>${date} · ${fmtDistance(t.dist)} · ${fmtDuration(t.dur)} · ${MODE_LABEL[t.mode] || t.mode}${t.sim ? " · simulação" : ""}</small></span>`;
    li.querySelector("b").textContent = t.dest;
    const x = document.createElement("button");
    x.className = "row-act";
    x.innerHTML = icon("trash");
    x.addEventListener("click", (e) => {
      e.stopPropagation();
      store.removeTrip(t.id);
      renderTrips();
    });
    li.appendChild(x);
    li.addEventListener("click", () => {
      if (state.navigating || t.points.length < 2) return;
      src("route").setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: t.points } });
      state.tripShown = true;
      fitTo(t.points, { maxZoom: 16 });
    });
    ul.appendChild(li);
  });
  stagger(ul);
}

let dlCtl = null;
async function renderOffline() {
  const s = await offlineStats();
  if (!dlCtl) {
    $("offInfo").textContent = s.tiles
      ? `${s.tiles} pedaços de mapa guardados neste aparelho. ${navigator.onLine ? "" : "Você está sem internet agora."}`
      : "Baixe a área visível para navegar sem sinal.";
    setMeter(s.tiles ? 100 : 0, s.tiles ? "✓" : "0%");
  }
}

function setMeter(pct, label) {
  $("dropFill").style.setProperty("--fill", `${pct}%`);
  $("dropPct").textContent = label ?? `${Math.round(pct)}%`;
}

$("offDownload").addEventListener("click", async () => {
  if (dlCtl) {
    dlCtl.abort();
    return;
  }
  if (map.getZoom() < 9) return toast("Aproxime o mapa da região que você quer guardar");
  const tpl = map.getSource("omt")?.tiles?.[0];
  if (!tpl) return toast("Mapa ainda carregando, tente de novo");
  const b = map.getBounds();
  dlCtl = new AbortController();
  $("offDownload").innerHTML = `${icon("close")}<span>Cancelar</span>`;
  $("offTitle").textContent = "Baixando…";
  try {
    const res = await downloadRegion(
      tpl, "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
      [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], map.getZoom(),
      (done, total, bytes) => {
        setMeter((done / total) * 100);
        $("offInfo").textContent = `${done} de ${total} · ${(bytes / 1048576).toFixed(1)} MB`;
      },
      dlCtl.signal
    );
    toast(`Área salva ✦ ${(res.bytes / 1048576).toFixed(1)} MB (zoom ${res.zMin}–${res.zMax})`, 4000);
  } catch {
    toast(dlCtl?.signal.aborted ? "Download cancelado" : "Não foi possível baixar agora");
  }
  dlCtl = null;
  $("offDownload").innerHTML = `${icon("download")}<span>Baixar área visível</span>`;
  $("offTitle").textContent = "Mapas no aparelho";
  renderOffline();
});

$("offClear").addEventListener("click", async () => {
  if (!confirm("Apagar os mapas baixados deste aparelho?")) return;
  await clearOffline();
  toast("Mapas offline apagados");
  renderOffline();
});

window.addEventListener("offline", () => toast("Sem internet · usando mapas salvos", 4000));
window.addEventListener("online", () => toast("Conexão de volta ✦"));

function renderStyle() {
  updateThemeUI();
  const sw = $("swatches");
  sw.innerHTML = "";
  Object.entries(HOLO).forEach(([k, h]) => {
    const b = document.createElement("button");
    b.className = `swatch${settings.palette === k ? " active" : ""}`;
    b.innerHTML = `<i style="background:linear-gradient(135deg, ${h.ui})"></i>${h.label}`;
    b.addEventListener("click", () => {
      settings.palette = k;
      saveSettings();
      restyle();
      renderStyle();
    });
    sw.appendChild(b);
  });
  const mk = $("markerPick");
  mk.innerHTML = "";
  Object.keys(MARKERS).forEach((k) => {
    const b = document.createElement("button");
    b.className = `swatch${settings.marker === k ? " active" : ""}`;
    b.innerHTML = `<i>${markerSVG(k, HOLO[settings.palette].night)}</i>${MARKER_LABEL[k]}`;
    b.addEventListener("click", () => {
      settings.marker = k;
      saveSettings();
      refreshMarkers();
      renderStyle();
    });
    mk.appendChild(b);
  });
}

const CLICKABLE = ["route-alt-hit", "places-dot", "poi-dot", "reports-dot"];
let popup = null;

map.on("click", (e) => {
  if (state.view === "nav") return;
  const layers = (state.view === "directions" ? ["route-alt-hit"] : CLICKABLE).filter((id) => map.getLayer(id));
  const f = map.queryRenderedFeatures(e.point, { layers })[0];
  if (!f) {
    if (state.view === "search") closeSearch();
    return;
  }
  if (f.layer.id === "route-alt-hit") return selectRoute(f.properties.idx);
  if (f.layer.id === "places-dot") return openPlace(state.placeResults[f.properties.i]);
  if (f.layer.id === "reports-dot") {
    popup?.remove();
    popup = new maplibregl.Popup({ closeButton: false, offset: 14 })
      .setLngLat(f.geometry.coordinates)
      .setHTML(`${reportType(f.properties.type).label}<small>${ago(f.properties.ts)}</small>`)
      .addTo(map);
    return;
  }
  if (f.layer.id === "poi-dot") {
    const p = f.properties;
    openPlace({ coord: f.geometry.coordinates.slice(), main: p["name:pt"] || p.name, sub: "", kind: kindLabel(p.subclass || p.class) });
  }
});

map.on("mousemove", (e) => {
  const layers = CLICKABLE.filter((id) => map.getLayer(id));
  map.getCanvas().style.cursor = map.queryRenderedFeatures(e.point, { layers }).length ? "pointer" : "";
});

async function dropPin(lngLat, point) {
  if (["nav", "watch"].includes(state.view)) return;
  if (point) {
    const r = map.getCanvas().getBoundingClientRect();
    splash(r.left + point.x, r.top + point.y);
  }
  const coord = [lngLat.lng, lngLat.lat];
  const it = { coord, main: "Local marcado", sub: "", kind: "Pin" };
  openPlace(it);
  const r = await reverse(coord).catch(() => null);
  if (r && state.place === it) {
    it.main = r.main;
    it.sub = r.sub;
    $("plName").textContent = it.main;
    $("plAddr").textContent = it.sub;
  }
}

map.on("contextmenu", (e) => dropPin(e.lngLat, e.point));

let pressTimer = null;
let pressStart = null;
const canvasBox = map.getCanvasContainer();
canvasBox.addEventListener("touchstart", (e) => {
  if (e.touches.length !== 1) return clearTimeout(pressTimer);
  const t = e.touches[0];
  pressStart = [t.clientX, t.clientY];
  pressTimer = setTimeout(() => {
    const rect = map.getCanvas().getBoundingClientRect();
    const pt = { x: pressStart[0] - rect.left, y: pressStart[1] - rect.top };
    dropPin(map.unproject([pt.x, pt.y]), pt);
    navigator.vibrate?.(15);
  }, 600);
}, { passive: true });
canvasBox.addEventListener("touchmove", (e) => {
  const t = e.touches[0];
  if (pressStart && Math.hypot(t.clientX - pressStart[0], t.clientY - pressStart[1]) > 10) clearTimeout(pressTimer);
}, { passive: true });
["touchend", "touchcancel"].forEach((ev) => canvasBox.addEventListener(ev, () => clearTimeout(pressTimer)));

$("themeBtn").addEventListener("click", () => {
  const order = ["auto", "dawn", "day", "dusk", "night"];
  const next = order[(order.indexOf(settings.theme) + 1) % order.length];
  setTheme(next);
  toast(next === "auto" ? `Luz automática · agora ${PHASE_LABEL[state.theme]}` : `Luz: ${PHASE_LABEL[next]}`);
});

function setSatellite(on) {
  settings.satellite = on;
  saveSettings();
  map.setLayoutProperty("sat", "visibility", on ? "visible" : "none");
  $("layersBtn").classList.toggle("on", on);
  $("optSat").checked = on;
}
$("layersBtn").addEventListener("click", () => setSatellite(!settings.satellite));
$("layersBtn").classList.toggle("on", settings.satellite);

$("pitchBtn").addEventListener("click", () => {
  state.pitched = !state.pitched;
  $("pitchBtn").querySelector(".ctrl-txt").textContent = state.pitched ? "3D" : "2D";
  map.easeTo({ pitch: state.pitched ? 55 : 0, duration: 700 });
});

$("compassBtn").addEventListener("click", () => map.easeTo({ bearing: 0, duration: 600 }));
map.on("rotate", () => ($("needle").style.transform = `rotate(${-map.getBearing()}deg)`));

$("locateBtn").addEventListener("click", () => {
  stopSpin();
  if (state.navigating) {
    state.following = true;
    setOverviewIcon();
    map.setPadding({ top: Math.round(innerHeight * 0.42), bottom: 0, left: 0, right: 0 });
    return;
  }
  if (!state.me) return toast("Aguardando sinal de GPS…");
  map.flyTo({ center: state.me, zoom: 16.5, pitch: state.pitched ? 55 : 0, duration: 1600 });
});

document.querySelectorAll("[data-theme-opt]").forEach((b) => b.addEventListener("click", () => setTheme(b.dataset.themeOpt)));

$("optVoice").checked = settings.voice;
$("optBuildings").checked = settings.buildings;
$("optHolo").checked = settings.holo;
$("optSat").checked = settings.satellite;
$("optReports").checked = settings.reports;

$("optVoice").addEventListener("change", (e) => {
  settings.voice = e.target.checked;
  voice.enabled = settings.voice;
  saveSettings();
  if (settings.voice) voice.say("Instruções por voz ativadas");
});
$("optBuildings").addEventListener("change", (e) => {
  settings.buildings = e.target.checked;
  saveSettings();
  map.setLayoutProperty("buildings-3d", "visibility", settings.buildings ? "visible" : "none");
});
$("optHolo").addEventListener("change", (e) => {
  settings.holo = e.target.checked;
  saveSettings();
  ["route-wall", "beam"].forEach((id) => map.setLayoutProperty(id, "visibility", settings.holo ? "visible" : "none"));
});
$("optSat").addEventListener("change", (e) => setSatellite(e.target.checked));
$("optReports").addEventListener("change", (e) => {
  settings.reports = e.target.checked;
  saveSettings();
  state.reportsDown = false;
  loadReports();
});
$("clearAll").addEventListener("click", () => {
  if (!confirm("Apagar histórico, viagens, favoritos, Casa e Trabalho?")) return;
  ["home", "work", "activeTrip"].forEach((k) => store.set(k, null));
  store.clearRecents();
  store.set("favorites", []);
  store.set("trips", []);
  toast("Dados apagados");
});

document.addEventListener("keydown", (e) => {
  const typing = document.activeElement && ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName);
  if (e.key === "/" && !typing) {
    e.preventDefault();
    q.focus();
  } else if (e.key === "Escape" && !typing) {
    if (state.view === "place") closePlace();
    else if (state.view === "side") closeSide();
    else if (state.view === "directions") $("dirBack").click();
  }
});

window.addEventListener("resize", () => {
  if (state.panel) setRailActive(state.panel);
  else if (state.view === "search") setRailActive("search");
});

initBuddy({
  categories: CATEGORIES,
  saved: (slot) => store.saved(slot),
  me: () => state.me,
  center: () => [map.getCenter().lng, map.getCenter().lat],
  reverse: (c) => reverse(c),
  weather: (c) => weather(c),
  nextSun: () => {
    const c = themeCenter();
    return nextSunChange(new Date(), c[1], c[0]);
  },
  async searchFirst(text) {
    const list = await searchPlaces(text, themeCenter());
    return list[0] || null;
  },
  openPlace: (it) => {
    store.pushRecent(it);
    openPlace(it);
  },
  routeTo(it) {
    if (state.navigating) stopNav(false);
    store.pushRecent(it);
    state.dest = it;
    state.origin = null;
    state.stops = [];
    openDirections();
  },
  runCategory(cat) {
    const chip = $("chips").children[CATEGORIES.indexOf(cat)];
    runCategory(cat, chip);
  },
  setTheme,
  setPalette(p) {
    settings.palette = p;
    saveSettings();
    restyle();
    if (state.panel === "style") renderStyle();
  },
  setMarker(m) {
    settings.marker = m;
    saveSettings();
    refreshMarkers();
    if (state.panel === "style") renderStyle();
  },
  toggleSat: () => setSatellite(!settings.satellite),
  setPitch(on) {
    if (state.pitched !== on) $("pitchBtn").click();
  },
  openSide,
  routeInfo() {
    if (!state.dest || !Object.keys(state.routes).length) return null;
    const modes = {};
    for (const [k, list] of Object.entries(state.routes)) {
      if (list && list[0]) modes[k] = { time: fmtDuration(list[0].duration), dist: fmtDistance(list[0].distance) };
    }
    return Object.keys(modes).length ? { dest: state.dest.main, modes } : null;
  },
  locate: () => $("locateBtn").click(),
});

startGPS();
