const PHOTON = "https://photon.komoot.io";
const OVERPASS = "https://overpass-api.de/api/interpreter";
const ROUTERS = {
  car: "https://routing.openstreetmap.de/routed-car",
  bike: "https://routing.openstreetmap.de/routed-bike",
  foot: "https://routing.openstreetmap.de/routed-foot",
};

export const CATEGORIES = [
  {
    id: "cafe", label: "Cafés", icon: "cafe", tag: '"amenity"="cafe"',
    osm: ["amenity:cafe"], words: ["cafe", "café", "coffee", "cafeteria", "a", "c", "s", "m"],
  },
  {
    id: "food", label: "Restaurantes", icon: "food", tag: '"amenity"~"^(restaurant|fast_food)$"',
    osm: ["amenity:restaurant", "amenity:fast_food"], words: ["restaurante", "bar", "lanchonete", "pizzaria", "burger", "sushi", "grill", "cozinha"],
  },
  {
    id: "fuel", label: "Postos", icon: "fuel", tag: '"amenity"="fuel"',
    osm: ["amenity:fuel"], words: ["posto", "auto posto", "shell", "ipiranga", "petrobras", "br", "ale", "fuel"],
  },
  {
    id: "market", label: "Mercados", icon: "cart", tag: '"shop"~"^(supermarket|convenience)$"',
    osm: ["shop:supermarket", "shop:convenience"], words: ["supermercado", "mercado", "carrefour", "pão de açúcar", "extra", "dia", "oxxo", "minuto"],
  },
  {
    id: "pharmacy", label: "Farmácias", icon: "pharmacy", tag: '"amenity"="pharmacy"',
    osm: ["amenity:pharmacy"], words: ["drogaria", "farmácia", "farmacia", "droga raia", "drogasil", "pague menos", "pharmacy"],
  },
  {
    id: "parking", label: "Estacionar", icon: "parking", tag: '"amenity"="parking"',
    osm: ["amenity:parking"], words: ["estacionamento", "parking", "garagem", "estapar", "multipark", "e"],
  },
  {
    id: "hotel", label: "Hotéis", icon: "hotel", tag: '"tourism"~"^(hotel|hostel|guest_house)$"',
    osm: ["tourism:hotel", "tourism:hostel", "tourism:guest_house"], words: ["hotel", "hostel", "pousada", "inn", "suites", "flat"],
  },
  {
    id: "hospital", label: "Hospitais", icon: "hospital", tag: '"amenity"~"^(hospital|clinic)$"',
    osm: ["amenity:hospital", "amenity:clinic"], words: ["hospital", "clínica", "clinica", "pronto", "upa", "santa casa", "saúde"],
  },
];

const KIND = {
  cafe: "Café", restaurant: "Restaurante", fast_food: "Lanchonete", fuel: "Posto de combustível", supermarket: "Supermercado",
  convenience: "Conveniência", pharmacy: "Farmácia", parking: "Estacionamento", hotel: "Hotel", hostel: "Hostel",
  guest_house: "Pousada", hospital: "Hospital", clinic: "Clínica", bar: "Bar", pub: "Pub", bank: "Banco", school: "Escola",
  university: "Universidade", park: "Parque", museum: "Museu", attraction: "Atração", city: "Cidade", town: "Cidade",
  village: "Vila", suburb: "Bairro", neighbourhood: "Bairro", house: "Endereço", street: "Rua", bakery: "Padaria",
  clothes: "Loja de roupas", mall: "Shopping", cinema: "Cinema", theatre: "Teatro", station: "Estação", bus_stop: "Ponto de ônibus",
  airport: "Aeroporto", aerodrome: "Aeroporto", gym: "Academia", fitness_centre: "Academia", ice_cream: "Sorveteria",
};
export const kindLabel = (v) => KIND[v] || (v ? v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : "Local");

function label(p) {
  const street = [p.street, p.housenumber].filter(Boolean).join(", ");
  const main = p.name || street || p.city || "Local";
  const sub = [p.name ? street : null, p.district, p.city, p.state, p.country]
    .filter((v, i, a) => v && v !== main && a.indexOf(v) === i)
    .join(" · ");
  return { main, sub, kind: kindLabel(p.osm_value || p.type) };
}

export async function searchPlaces(query, near, signal) {
  const url = new URL(PHOTON + "/api/");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "8");
  if (near) {
    url.searchParams.set("lat", near[1].toFixed(5));
    url.searchParams.set("lon", near[0].toFixed(5));
  }
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("search");
  const data = await res.json();
  return data.features.map((f) => ({ coord: f.geometry.coordinates, ...label(f.properties) }));
}

export async function reverse(coord) {
  const res = await fetch(`${PHOTON}/reverse?lon=${coord[0]}&lat=${coord[1]}&limit=1`);
  if (!res.ok) return null;
  const data = await res.json();
  const f = data.features[0];
  return f ? label(f.properties) : null;
}

let overpassDown = false;

export async function nearby(cat, center, radius = 2500, signal) {
  if (!overpassDown) {
    try {
      return await nearbyOverpass(cat, center, radius, signal);
    } catch (e) {
      if (signal?.aborted) throw e;
      overpassDown = true;
    }
  }
  return nearbyPhoton(cat, center, radius, signal);
}

async function nearbyPhoton(cat, center, radius, signal) {
  const dLat = radius / 110540;
  const dLon = radius / (111320 * Math.cos((center[1] * Math.PI) / 180));
  const bbox = [center[0] - dLon, center[1] - dLat, center[0] + dLon, center[1] + dLat].map((v) => v.toFixed(5)).join(",");
  const fetchWord = async (w) => {
    const url = new URL(PHOTON + "/api/");
    url.searchParams.set("q", w);
    url.searchParams.set("bbox", bbox);
    url.searchParams.set("limit", "40");
    cat.osm.forEach((t) => url.searchParams.append("osm_tag", t));
    const res = await fetch(url, { signal });
    if (!res.ok) return [];
    return (await res.json()).features;
  };
  const words = cat.words.slice(0, 5);
  const settled = [];
  for (let i = 0; i < words.length; i += 2) {
    if (signal?.aborted) break;
    settled.push(...(await Promise.allSettled(words.slice(i, i + 2).map(fetchWord))));
  }
  if (signal?.aborted) throw new DOMException("aborted", "AbortError");
  const seen = new Set();
  const out = [];
  for (const s of settled) {
    if (s.status !== "fulfilled") continue;
    for (const f of s.value) {
      const id = `${f.properties.osm_type}${f.properties.osm_id}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const l = label(f.properties);
      const named = !!f.properties.name;
      if (!named) {
        l.sub = [l.main, l.sub].filter(Boolean).join(" · ");
        l.main = l.kind;
      }
      out.push({ coord: f.geometry.coordinates, ...l, named });
    }
  }
  if (!out.length && settled.every((s) => s.status === "rejected")) throw new Error("nearby");
  return out;
}

async function nearbyOverpass(cat, center, radius, signal) {
  const q = `[out:json][timeout:15];nwr[${cat.tag}](around:${radius},${center[1]},${center[0]});out center tags 60;`;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 7000);
  signal?.addEventListener("abort", () => ctl.abort());
  let data;
  try {
    const res = await fetch(OVERPASS, {
      method: "POST",
      body: "data=" + encodeURIComponent(q),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: ctl.signal,
    });
    if (!res.ok) throw new Error("nearby");
    data = await res.json();
  } finally {
    clearTimeout(timer);
  }
  if (!Array.isArray(data.elements)) throw new Error("nearby");
  return data.elements
    .map((e) => {
      const t = e.tags || {};
      const coord = e.type === "node" ? [e.lon, e.lat] : e.center ? [e.center.lon, e.center.lat] : null;
      if (!coord) return null;
      const street = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(", ");
      const kind = kindLabel(t.amenity || t.shop || t.tourism);
      return {
        coord,
        main: t.name || t.brand || kind,
        sub: [street, t["addr:suburb"], t["addr:city"]].filter(Boolean).join(" · "),
        kind,
        hours: t.opening_hours || null,
        phone: t.phone || t["contact:phone"] || null,
        web: t.website || t["contact:website"] || null,
        named: !!(t.name || t.brand),
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.named - a.named);
}

export async function getRoutes(mode, from, to, signal) {
  const coords = `${from[0]},${from[1]};${to[0]},${to[1]}`;
  const url = `${ROUTERS[mode]}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true&alternatives=true`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("route");
  const data = await res.json();
  if (data.code !== "Ok" || !data.routes.length) throw new Error("noroute");
  return data.routes.map((r) => ({
    mode,
    geometry: r.geometry,
    distance: r.distance,
    duration: r.duration,
    steps: r.legs.flatMap((l) => l.steps),
  }));
}
