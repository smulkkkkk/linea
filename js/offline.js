const TILES = "linea-tiles";
const FONTS = ["Noto Sans Regular", "Noto Sans Bold"];
const RANGES = ["0-255", "256-511", "8192-8447"];

export function registerSW() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return false;
  navigator.serviceWorker.register("./sw.js").catch(() => {});
  return true;
}

const lon2x = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat, z) => {
  const r = (Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

export function planRegion(bounds, zoom, maxTiles = 2500) {
  const [w, s, e, n] = bounds;
  const zMin = Math.max(0, Math.floor(zoom) - 3);
  let zMax = Math.min(14, Math.max(zMin + 1, Math.floor(zoom) + 2));
  const count = (z) => (lon2x(e, z) - lon2x(w, z) + 1) * (lat2y(s, z) - lat2y(n, z) + 1);
  let total = 0;
  for (let z = zMin; z <= zMax; z++) total += count(z);
  while (total > maxTiles && zMax > zMin) {
    total -= count(zMax);
    zMax--;
  }
  const list = [];
  for (let z = zMin; z <= zMax; z++) {
    for (let x = lon2x(w, z); x <= lon2x(e, z); x++) {
      for (let y = lat2y(n, z); y <= lat2y(s, z); y++) list.push([z, x, y]);
    }
  }
  return { tiles: list, zMin, zMax };
}

export async function downloadRegion(tileTemplate, glyphTemplate, bounds, zoom, onProgress, signal) {
  if (!("caches" in window)) throw new Error("nocache");
  const cache = await caches.open(TILES);
  const { tiles, zMin, zMax } = planRegion(bounds, zoom);
  const urls = tiles.map(([z, x, y]) => tileTemplate.replace("{z}", z).replace("{x}", x).replace("{y}", y));
  for (const f of FONTS) for (const r of RANGES) urls.push(glyphTemplate.replace("{fontstack}", encodeURIComponent(f)).replace("{range}", r));
  let done = 0, bytes = 0, failed = 0;
  const queue = urls.slice();
  const worker = async () => {
    while (queue.length) {
      if (signal?.aborted) return;
      const url = queue.shift();
      try {
        if (!(await cache.match(url))) {
          const res = await fetch(url, { signal });
          if (res.ok) {
            const blob = await res.clone().blob();
            bytes += blob.size;
            await cache.put(url, res);
          } else failed++;
        }
      } catch {
        if (signal?.aborted) return;
        failed++;
      }
      done++;
      onProgress?.(done, urls.length, bytes);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return { total: urls.length, failed, bytes, zMin, zMax };
}

export async function offlineStats() {
  if (!("caches" in window)) return { tiles: 0 };
  const cache = await caches.open(TILES);
  const keys = await cache.keys();
  return { tiles: keys.filter((k) => k.url.endsWith(".pbf") && !k.url.includes("/fonts/")).length };
}

export async function clearOffline() {
  if ("caches" in window) await caches.delete(TILES);
}
