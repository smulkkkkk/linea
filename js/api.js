const PHOTON = "https://photon.komoot.io";
const ROUTERS = {
  car: "https://routing.openstreetmap.de/routed-car",
  bike: "https://routing.openstreetmap.de/routed-bike",
  foot: "https://routing.openstreetmap.de/routed-foot",
};

function label(p) {
  const main = p.name || [p.street, p.housenumber].filter(Boolean).join(", ") || p.city || "Local";
  const streetLine = p.name && p.street ? [p.street, p.housenumber].filter(Boolean).join(", ") : null;
  const sub = [streetLine, p.district, p.city, p.state, p.country]
    .filter((v, i, a) => v && v !== main && a.indexOf(v) === i)
    .join(" · ");
  return { main, sub };
}

export async function searchPlaces(query, near, signal) {
  const url = new URL(PHOTON + "/api/");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "6");
  if (near) {
    url.searchParams.set("lat", near[1].toFixed(5));
    url.searchParams.set("lon", near[0].toFixed(5));
  }
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("Busca indisponível");
  const data = await res.json();
  return data.features.map((f) => ({ coord: f.geometry.coordinates, ...label(f.properties) }));
}

export async function reverse(coord) {
  const url = `${PHOTON}/reverse?lon=${coord[0]}&lat=${coord[1]}&limit=1`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = await res.json();
  const f = data.features[0];
  return f ? label(f.properties) : null;
}

export async function route(mode, from, to, signal) {
  const coords = `${from[0]},${from[1]};${to[0]},${to[1]}`;
  const url = `${ROUTERS[mode]}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("Rota indisponível");
  const data = await res.json();
  if (data.code !== "Ok" || !data.routes.length) throw new Error("Nenhuma rota encontrada");
  const r = data.routes[0];
  const steps = r.legs.flatMap((l) => l.steps);
  return { mode, geometry: r.geometry, distance: r.distance, duration: r.duration, steps };
}
