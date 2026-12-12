import { makeStyle } from "./map-style.js";
import { searchPlaces, reverse, getRoutes, nearby, CATEGORIES, kindLabel } from "./api.js";
import {
  distance, bearing, indexLine, project, pointAt, sliceFrom, wallPolygons, circle,
  fmtDuration, fmtDistance, fmtClock, instruction, spokenInstruction, isDaytime, nextSunChange,
} from "./geo.js";
import { store } from "./store.js";
import { voice } from "./voice.js";
import { icon, hydrateIcons } from "./icons.js";

const $ = (id) => document.getElementById(id);
const empty = () => ({ type: "FeatureCollection", features: [] });
const WIDE = () => innerWidth > 720;

const settings = { theme: "auto", voice: true, buildings: true, holo: true, satellite: false, ...store.get("settings", {}) };
const saveSettings = () => store.set("settings", settings);
voice.enabled = settings.voice;

const state = {
  me: null, heading: null, speed: 0, accuracy: null,
  view: "browse", returnView: "browse", searchTarget: "place",
  place: null, origin: null, dest: null, placeResults: [],
  mode: "car", routes: {}, routeIdx: 0, line: null,
  navigating: false, simulating: false, following: true,
  stepCum: [], spoken: {}, offRoute: 0, rerouting: false,
  pitched: true, theme: null, spinning: true, wakeLock: null,
};

hydrateIcons();

function initialTheme() {
  if (settings.theme !== "auto") return settings.theme;
  const h = new Date().getHours();
  return h >= 6 && h < 18 ? "day" : "night";
}
state.theme = initialTheme();
document.documentElement.dataset.theme = state.theme;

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
  spin();
  animateFlow();
  applyTheme(true);
  setInterval(() => applyTheme(), 60000);
  openFromUrl();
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
  return isDaytime(new Date(), c[1], c[0]) ? "day" : "night";
}

function applyTheme(force = false) {
  const t = resolveTheme();
  updateThemeUI(t);
  if (t === state.theme && !force) return;
  state.theme = t;
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]').content = t === "day" ? "#eef0f5" : "#0b0c10";
  if (!map.isStyleLoaded() && !force) return;
  const st = makeStyle(t, settings);
  for (const layer of st.layers) {
    if (!map.getLayer(layer.id)) continue;
    for (const [k, v] of Object.entries(layer.paint || {})) map.setPaintProperty(layer.id, k, v);
  }
  map.setSky(st.sky);
}

function updateThemeUI(t) {
  const name = settings.theme === "auto" ? "auto" : settings.theme === "day" ? "sun" : "moon";
  $("themeBtn").innerHTML = icon(name);
  document.querySelectorAll("[data-theme-opt]").forEach((b) => b.classList.toggle("active", b.dataset.themeOpt === settings.theme));
  const c = themeCenter();
  const next = nextSunChange(new Date(), c[1], c[0]);
  const now = t === "day" ? "dia" : "noite";
  const when = next ? `${next.type === "sunset" ? "Pôr do sol" : "Nascer do sol"} às ${next.date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "";
  $("sunInfo").textContent = settings.theme === "auto"
    ? `Segue o sol onde você está. Agora: ${now}${when ? ` · ${when}` : ""}.`
    : `Tema fixo em ${settings.theme === "day" ? "dia" : "noite"}.${when ? ` ${when}.` : ""}`;
}

function setTheme(mode) {
  settings.theme = mode;
  saveSettings();
  applyTheme(true);
}

const meEl = document.createElement("div");
meEl.className = "me";
meEl.innerHTML = `<svg viewBox="0 0 24 24"><defs><linearGradient id="meg" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#7ef3ff"/><stop offset=".5" stop-color="#a99cff"/><stop offset="1" stop-color="#ffa3dc"/></linearGradient></defs>
  <path d="M12 2.2 L20 21 L12 16.6 L4 21 Z" fill="url(#meg)" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
const meMarker = new maplibregl.Marker({ element: meEl, rotationAlignment: "map", pitchAlignment: "map" });

const destEl = document.createElement("div");
destEl.className = "beacon";
const destMarker = new maplibregl.Marker({ element: destEl });

const originEl = document.createElement("div");
originEl.className = "origin-dot";
const originMarker = new maplibregl.Marker({ element: originEl });

let toastTimer;
function toast(msg, ms = 3000) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), ms);
}

function setView(v) {
  if (v !== "search" && v !== "settings") state.returnView = v;
  state.view = v;
  document.body.dataset.view = v;
  $("searchPanel").hidden = v !== "search";
  $("placeSheet").hidden = v !== "place";
  $("dirSheet").hidden = v !== "directions";
  $("settingsSheet").hidden = v !== "settings";
  $("navTop").hidden = v !== "nav";
  $("navBottom").hidden = v !== "nav";
  $("speedo").hidden = v !== "nav";
}

function sidePadding() {
  return WIDE()
    ? { top: 90, bottom: 90, left: 470, right: 90 }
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
    $("speedVal").textContent = Math.round((speed || 0) * 3.6);
    navTick(coord, heading);
  }
}

const q = $("q");
let searchTimer = null;
let searchCtl = null;
let listItems = [];
let selIndex = -1;

function buildChips() {
  const wrap = $("chips");
  CATEGORIES.forEach((cat) => {
    const b = document.createElement("button");
    b.className = "chip";
    b.innerHTML = `${icon(cat.icon)}<span>${cat.label}</span>`;
    b.addEventListener("click", () => runCategory(cat, b));
    wrap.appendChild(b);
  });
}
buildChips();

function openSearch(target = "place") {
  state.searchTarget = target;
  const placeholders = { place: "Buscar lugares e endereços", origin: "Escolher ponto de partida", dest: "Escolher destino" };
  q.placeholder = placeholders[target];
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
  const back = state.returnView === "search" ? "browse" : state.returnView;
  if (state.searchTarget !== "place") setView("directions");
  else setView(back === "place" && state.place ? "place" : "browse");
}

q.addEventListener("focus", () => {
  if (state.view !== "search") openSearch(state.view === "directions" ? state.searchTarget : "place");
});

q.addEventListener("input", () => {
  $("qClear").hidden = !q.value;
  clearTimeout(searchTimer);
  const v = q.value.trim();
  if (v.length < 2) {
    renderHome();
    return;
  }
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
  } else if (e.key === "Escape") {
    closeSearch();
  }
});

$("sbLead").addEventListener("click", () => {
  if (state.view === "search") closeSearch();
  else q.focus();
});

$("qClear").addEventListener("click", () => {
  q.value = "";
  $("qClear").hidden = true;
  setPlaces([]);
  document.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
  if (state.view !== "search") openSearch("place");
  else renderHome();
  q.focus();
});

function renderHome() {
  $("quick").hidden = state.searchTarget !== "place";
  const home = store.saved("home");
  const work = store.saved("work");
  $("homeSub").textContent = home ? home.main : "Definir";
  $("workSub").textContent = work ? work.main : "Definir";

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

function renderList(items, title, emptyMsg, loading = false) {
  $("listTitle").textContent = title || "";
  const ul = $("results");
  ul.innerHTML = "";
  listItems = items;
  selIndex = -1;
  if (loading) {
    ul.innerHTML = `<li class="empty"><div class="spinner"></div></li>`;
    return;
  }
  if (!items.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = emptyMsg || "Nada encontrado";
    ul.appendChild(li);
    return;
  }
  items.forEach((it) => {
    const li = document.createElement("li");
    li.innerHTML = `<span class="ri${it.mine ? " mine" : ""}">${icon(it.icon || "pin")}</span><span class="rt"><b></b><small></small></span><span class="rd"></span>`;
    li.querySelector("b").textContent = it.main;
    li.querySelector("small").textContent = [it.kind && it.kind !== "Local" && it.kind !== it.main ? it.kind : null, it.sub].filter(Boolean).join(" · ");
    if (!it.mine && it.coord && state.me) li.querySelector(".rd").textContent = fmtDistance(distance(state.me, it.coord));
    li.addEventListener("mousedown", (e) => e.preventDefault());
    li.addEventListener("click", () => choose(it));
    ul.appendChild(li);
  });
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
    if (e.name !== "AbortError") renderList([], "Resultados", "Busca indisponível no momento. Tente de novo.");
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
  } else {
    openPlace(it);
  }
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
      openDirections();
    } else {
      toast(`Abra um lugar e toque em “${b.dataset.slot === "home" ? "Casa" : "Trabalho"}” para salvar.`);
    }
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
  const center = map.getZoom() >= 12 ? themeCenter() : state.me || themeCenter();
  const c = map.getZoom() >= 12 ? [map.getCenter().lng, map.getCenter().lat] : center;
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
  const offset = WIDE() ? [210, 40] : [0, -Math.round(innerHeight * 0.22)];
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
    getRoutes("car", state.me, it.coord, etaCtl.signal)
      .then((rs) => state.place === it && renderPlaceMeta(it, rs[0]))
      .catch(() => {});
  }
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
    if (href) { a.href = href; a.target = "_blank"; a.rel = "noopener"; }
    a.className = "muted";
    a.style.display = "flex";
    a.style.alignItems = "center";
    a.style.gap = "10px";
    a.innerHTML = icon(ic);
    a.append(document.createTextNode(text));
    box.appendChild(a);
  };
  if (it.hours) add("clock", it.hours);
  if (it.phone) add("phone", it.phone, `tel:${it.phone.replace(/\s/g, "")}`);
  if (it.web) add("globe", it.web.replace(/^https?:\/\//, "").replace(/\/$/, ""), it.web.startsWith("http") ? it.web : `https://${it.web}`);
}

function updatePlaceButtons() {
  const p = state.place;
  if (!p) return;
  const fav = store.isFavorite(p);
  $("plSave").classList.toggle("saved", fav);
  $("plSave").innerHTML = `${icon(fav ? "starFill" : "star")}<span>${fav ? "Salvo" : "Salvar"}</span>`;
  const same = (s) => s && s.coord[0].toFixed(5) === p.coord[0].toFixed(5) && s.coord[1].toFixed(5) === p.coord[1].toFixed(5);
  $("plHome").classList.toggle("on", !!same(store.saved("home")));
  $("plWork").classList.toggle("on", !!same(store.saved("work")));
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

async function sharePlace(p) {
  if (!p) return;
  const url = `${location.origin}${location.pathname}?to=${p.coord[1].toFixed(6)},${p.coord[0].toFixed(6)}&n=${encodeURIComponent(p.main)}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: p.main, text: `${p.main} · LINEA`, url });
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

function openFromUrl() {
  const p = new URLSearchParams(location.search);
  const to = p.get("to");
  if (!to) return;
  const [lat, lon] = to.split(",").map(Number);
  if (isNaN(lat) || isNaN(lon)) return;
  openPlace({ coord: [lon, lat], main: p.get("n") || "Local compartilhado", sub: "", kind: "Compartilhado" });
}

function openDirections() {
  setView("directions");
  const o = $("dirOrigin");
  o.classList.toggle("mine", !state.origin);
  o.querySelector("span").textContent = state.origin ? state.origin.main : "Sua localização";
  $("dirDest").querySelector("span").textContent = state.dest.main;
  setDestMarker(state.dest.coord);
  if (state.origin) originMarker.setLngLat(state.origin.coord).addTo(map);
  else originMarker.remove();
  $("steps").hidden = true;
  planRoutes(true);
}

$("dirOrigin").addEventListener("click", () => openSearch("origin"));
$("dirDest").addEventListener("click", () => openSearch("dest"));
$("dirBack").addEventListener("click", () => {
  routeCtl?.abort();
  clearRouteLayers();
  originMarker.remove();
  const d = state.dest;
  state.routes = {};
  if (d) openPlace(d);
  else setView("browse");
});
$("dirSwap").addEventListener("click", () => {
  const from = state.origin || (state.me ? { coord: state.me, main: "Sua localização", sub: "", isMe: true } : null);
  if (!from) return toast("Sem localização para inverter");
  const to = state.dest;
  state.dest = from;
  state.origin = to.isMe ? null : to;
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
  document.querySelectorAll(".mode-eta").forEach((el) => (el.textContent = "···"));
  $("routeList").innerHTML = `<li class="empty"><div class="spinner"></div></li>`;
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
        const list = await getRoutes(m, from, state.dest.coord, signal);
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
    else {
      $("routeList").innerHTML = `<li class="empty">Não foi possível traçar uma rota até esse local.</li>`;
    }
  }
}

function selectMode(m, fit = true) {
  state.mode = m;
  state.routeIdx = 0;
  document.querySelectorAll(".mode").forEach((b) => b.classList.toggle("active", b.dataset.mode === m));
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
  list.forEach((x, i) => {
    const li = document.createElement("li");
    li.className = i === state.routeIdx ? "active" : "";
    const via = viaName(x);
    const diff = x.duration - fastest;
    li.innerHTML = `<span class="rl-time">${fmtDuration(x.duration)}</span><span class="rl-arrive">chega ${fmtClock(x.duration)}</span>
      <span class="rl-sub">${fmtDistance(x.distance)}${via ? ` · via <span class="via"></span>` : ""}${diff < 30 ? ' <span class="tag iri">mais rápida</span>' : ` <span class="tag">+${fmtDuration(diff)}</span>`}</span>`;
    if (via) li.querySelector(".via").textContent = via;
    li.addEventListener("click", () => selectRoute(i));
    ul.appendChild(li);
  });

  const ol = $("steps");
  ol.innerHTML = "";
  r.steps.forEach((s) => {
    const ins = instruction(s);
    const li = document.createElement("li");
    li.innerHTML = `<span class="st-arrow">${ins.arrow}</span><span></span><span class="st-d">${s.distance > 0 ? fmtDistance(s.distance) : ""}</span>`;
    li.children[1].textContent = ins.text;
    ol.appendChild(li);
  });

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
  computeStepCum(r);
  setView("nav");
  setOverviewIcon();
  $("navMute").innerHTML = icon(settings.voice ? "volume" : "mute");
  map.setPadding({ top: Math.round(innerHeight * 0.42), bottom: 0, left: 0, right: 0 });
  requestWakeLock();
  voice.say(instruction(r.steps[0]).text + (r.steps[1] ? `. Depois, ${instruction(r.steps[1]).text.toLowerCase()}` : ""));
  if (simulate) runSimulation();
  else navTick(state.me, state.heading);
}

function stopNav(arrived = false) {
  state.navigating = false;
  state.simulating = false;
  cancelAnimationFrame(simFrame);
  voice.stop();
  releaseWakeLock();
  map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  if (state.me) {
    meMarker.setLngLat(state.me);
    if (state.heading != null) meMarker.setRotation(state.heading);
  } else meMarker.remove();
  if (arrived) {
    clearRouteLayers();
    state.routes = {};
    openPlace(state.dest);
  } else {
    setView("directions");
    showRoutes(true);
  }
}

function navTick(coord, heading) {
  const line = state.line;
  const r = currentRoute();
  if (!line || !r || !state.navigating) return;

  const { along, offset } = project(line, coord);
  const remaining = Math.max(0, line.total - along);

  if (distance(coord, state.dest.coord) < 25 || remaining < 15) {
    state.navigating = false;
    $("navArrow").textContent = "◎";
    $("navDist").textContent = "Chegou";
    $("navInstr").textContent = state.dest.main;
    $("navNext").hidden = true;
    voice.say("Você chegou ao destino");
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
    const list = await getRoutes(state.mode, state.me, state.dest.coord);
    state.routes[state.mode] = list;
    state.routeIdx = 0;
    showRoutes(false);
    computeStepCum(list[0]);
    state.spoken = {};
  } catch {
    toast("Sem conexão para recalcular");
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
  $("speedVal").textContent = Math.round(speed * 3.6);
  const frame = (now) => {
    if (!state.simulating || !state.navigating) return;
    along += speed * factor * Math.min(0.5, (now - last) / 1000);
    last = now;
    const p = pointAt(line, along);
    meMarker.setLngLat(p.coord);
    if (!meMarker._map) meMarker.addTo(map);
    navTick(p.coord, p.bearing);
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
    fitTo(rest, { padding: { top: 180, bottom: 120, left: 50, right: 50 }, pitch: 30 });
  } else {
    map.setPadding({ top: Math.round(innerHeight * 0.42), bottom: 0, left: 0, right: 0 });
  }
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

const CLICKABLE = ["route-alt-hit", "places-dot", "poi-dot"];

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
  if (f.layer.id === "poi-dot") {
    const p = f.properties;
    openPlace({ coord: f.geometry.coordinates.slice(), main: p["name:pt"] || p.name, sub: "", kind: kindLabel(p.subclass || p.class) });
  }
});

map.on("mousemove", (e) => {
  const layers = CLICKABLE.filter((id) => map.getLayer(id));
  map.getCanvas().style.cursor = map.queryRenderedFeatures(e.point, { layers }).length ? "pointer" : "";
});

async function dropPin(lngLat) {
  if (state.view === "nav") return;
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

map.on("contextmenu", (e) => dropPin(e.lngLat));

let pressTimer = null;
let pressStart = null;
map.getCanvasContainer().addEventListener("touchstart", (e) => {
  if (e.touches.length !== 1) return clearTimeout(pressTimer);
  const t = e.touches[0];
  pressStart = [t.clientX, t.clientY];
  pressTimer = setTimeout(() => {
    const rect = map.getCanvas().getBoundingClientRect();
    dropPin(map.unproject([pressStart[0] - rect.left, pressStart[1] - rect.top]));
    navigator.vibrate?.(15);
  }, 600);
}, { passive: true });
map.getCanvasContainer().addEventListener("touchmove", (e) => {
  const t = e.touches[0];
  if (pressStart && Math.hypot(t.clientX - pressStart[0], t.clientY - pressStart[1]) > 10) clearTimeout(pressTimer);
}, { passive: true });
["touchend", "touchcancel"].forEach((ev) => map.getCanvasContainer().addEventListener(ev, () => clearTimeout(pressTimer)));

$("themeBtn").addEventListener("click", () => {
  const order = ["auto", "day", "night"];
  const next = order[(order.indexOf(settings.theme) + 1) % 3];
  setTheme(next);
  toast(next === "auto" ? `Tema automático · agora ${state.theme === "day" ? "dia" : "noite"}` : next === "day" ? "Tema dia" : "Tema noite");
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

$("menuBtn").addEventListener("click", () => {
  updateThemeUI(state.theme);
  setView("settings");
});
$("setClose").addEventListener("click", () => setView(state.returnView === "place" && state.place ? "place" : "browse"));
document.querySelectorAll("[data-theme-opt]").forEach((b) => b.addEventListener("click", () => setTheme(b.dataset.themeOpt)));

$("optVoice").checked = settings.voice;
$("optBuildings").checked = settings.buildings;
$("optHolo").checked = settings.holo;
$("optSat").checked = settings.satellite;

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
$("clearAll").addEventListener("click", () => {
  if (!confirm("Apagar histórico, favoritos, Casa e Trabalho?")) return;
  ["recents", "favorites", "home", "work"].forEach((k) => store.set(k, null));
  store.clearRecents();
  store.set("favorites", []);
  toast("Dados apagados");
});

document.addEventListener("keydown", (e) => {
  const typing = document.activeElement && ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName);
  if (e.key === "/" && !typing) {
    e.preventDefault();
    q.focus();
  } else if (e.key === "Escape" && !typing) {
    if (state.view === "place") closePlace();
    else if (state.view === "settings") setView("browse");
    else if (state.view === "directions") $("dirBack").click();
  }
});

startGPS();
