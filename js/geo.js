const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

export function distance(a, b) {
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function bearing(a, b) {
  const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
  const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1])) - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

export function indexLine(coords) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + distance(coords[i - 1], coords[i]));
  return { coords, cum, total: cum[cum.length - 1] };
}

export function project(line, p) {
  const { coords, cum } = line;
  const kx = 111320 * Math.cos(rad(p[1]));
  const ky = 110540;
  let best = { along: 0, offset: Infinity };
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i], b = coords[i + 1];
    const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * ky;
    const bx = (b[0] - p[0]) * kx, by = (b[1] - p[1]) * ky;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? -(ax * dx + ay * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const off = Math.hypot(ax + t * dx, ay + t * dy);
    if (off < best.offset) best = { along: cum[i] + t * (cum[i + 1] - cum[i]), offset: off };
  }
  return best;
}

export function pointAt(line, along) {
  const { coords, cum, total } = line;
  along = Math.max(0, Math.min(total, along));
  let i = 1;
  while (i < cum.length - 1 && cum[i] < along) i++;
  const a = coords[i - 1], b = coords[i];
  const seg = cum[i] - cum[i - 1] || 1;
  const t = (along - cum[i - 1]) / seg;
  return { coord: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], bearing: bearing(a, b) };
}

export function sliceFrom(line, along) {
  const { coords, cum } = line;
  const start = pointAt(line, along).coord;
  const rest = coords.filter((_, i) => cum[i] > along);
  return [start, ...rest];
}

export function wallPolygons(coords, halfWidth = 1.2) {
  const features = [];
  const step = Math.max(1, Math.floor(coords.length / 3000));
  for (let i = 0; i < coords.length - step; i += step) {
    const a = coords[i], b = coords[i + step];
    const kx = 111320 * Math.cos(rad(a[1])), ky = 110540;
    const dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky;
    const len = Math.hypot(dx, dy);
    if (len < 0.5) continue;
    const ox = ((-dy / len) * halfWidth) / kx, oy = ((dx / len) * halfWidth) / ky;
    features.push({
      type: "Feature",
      properties: {},
      geometry: {
        type: "Polygon",
        coordinates: [[[a[0] + ox, a[1] + oy], [b[0] + ox, b[1] + oy], [b[0] - ox, b[1] - oy], [a[0] - ox, a[1] - oy], [a[0] + ox, a[1] + oy]]],
      },
    });
  }
  return { type: "FeatureCollection", features };
}

export function circle(center, radius = 6, n = 40) {
  const kx = 111320 * Math.cos(rad(center[1])), ky = 110540;
  const ring = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    ring.push([center[0] + (Math.cos(t) * radius) / kx, center[1] + (Math.sin(t) * radius) / ky]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } };
}

export function sunAltitude(date, lat, lon) {
  const d = date.getTime() / 86400000 - 10957.5;
  const M = rad(357.5291 + 0.98560028 * d);
  const C = rad(1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + rad(102.9372) + Math.PI;
  const e = rad(23.4397);
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.sin(L) * Math.cos(e), Math.cos(L));
  const H = rad(280.16 + 360.9856235 * d) + rad(lon) - ra;
  const phi = rad(lat);
  return deg(Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)));
}

export const isDaytime = (date, lat, lon) => sunAltitude(date, lat, lon) > -0.833;

export function nextSunChange(date, lat, lon) {
  const day = isDaytime(date, lat, lon);
  for (let m = 5; m <= 48 * 60; m += 5) {
    const t = new Date(date.getTime() + m * 60000);
    if (isDaytime(t, lat, lon) !== day) return { type: day ? "sunset" : "sunrise", date: t };
  }
  return null;
}

export function sunPhase(date, lat, lon) {
  const alt = sunAltitude(date, lat, lon);
  if (alt > 7) return "day";
  if (alt < -5) return "night";
  const rising = sunAltitude(new Date(date.getTime() + 15 * 60000), lat, lon) > alt;
  return rising ? "dawn" : "dusk";
}

export function encodePolyline(coords, precision = 1e6) {
  let out = "", pLat = 0, pLon = 0;
  const enc = (v) => {
    v = v < 0 ? ~(v << 1) : v << 1;
    let s = "";
    while (v >= 0x20) {
      s += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    return s + String.fromCharCode(v + 63);
  };
  for (const [lon, lat] of coords) {
    const a = Math.round(lat * precision), b = Math.round(lon * precision);
    out += enc(a - pLat) + enc(b - pLon);
    pLat = a;
    pLon = b;
  }
  return out;
}

export function decodePolyline(str, precision = 1e6) {
  const coords = [];
  let i = 0, lat = 0, lon = 0;
  const next = () => {
    let result = 0, shift = 0, b;
    do {
      b = str.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < str.length) {
    lat += next();
    lon += next();
    coords.push([lon / precision, lat / precision]);
  }
  return coords;
}

export function simplify(coords, minDist = 15, max = 400) {
  if (coords.length < 3) return coords.slice();
  let out = [coords[0]];
  for (const c of coords.slice(1)) if (distance(out[out.length - 1], c) >= minDist) out.push(c);
  if (out[out.length - 1] !== coords[coords.length - 1]) out.push(coords[coords.length - 1]);
  if (out.length > max) {
    const step = out.length / max;
    out = Array.from({ length: max }, (_, k) => out[Math.floor(k * step)]).concat([out[out.length - 1]]);
  }
  return out;
}

const LANE = {
  left: "↰", right: "↱", "slight left": "↖", "slight right": "↗", "sharp left": "↲", "sharp right": "↳",
  straight: "↑", uturn: "↶", none: "↑",
};
export const laneArrow = (lane) => LANE[lane.valid && lane.valid_indication ? lane.valid_indication : lane.indications?.[0]] || "↑";

export function fmtDuration(s) {
  const m = Math.max(1, Math.round(s / 60));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return r ? `${h} h ${String(r).padStart(2, "0")}` : `${h} h`;
}

export function fmtDistance(m) {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace(".", ",")} km`;
}

export function fmtClock(secondsFromNow) {
  return new Date(Date.now() + secondsFromNow * 1000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

const SIDE = {
  left: "à esquerda", right: "à direita", "slight left": "levemente à esquerda", "slight right": "levemente à direita",
  "sharp left": "acentuadamente à esquerda", "sharp right": "acentuadamente à direita", straight: "em frente", uturn: "o retorno",
};
const ARROW = {
  left: "↰", right: "↱", "slight left": "↖", "slight right": "↗", "sharp left": "↲", "sharp right": "↳", straight: "↑", uturn: "↶",
};

export function instruction(step) {
  const { type, modifier, exit } = step.maneuver;
  const side = SIDE[modifier] || "";
  const on = step.name ? ` na ${step.name}` : "";
  const into = step.name ? ` para ${step.name}` : "";
  let text;
  switch (type) {
    case "depart": text = `Siga${on}`; break;
    case "arrive": text = step.isStop ? "Você chegou à parada" : "Você chegou ao destino"; break;
    case "roundabout":
    case "rotary": text = `Na rotatória, pegue a ${exit || 1}ª saída${into}`; break;
    case "exit roundabout":
    case "exit rotary": text = `Saia da rotatória${into}`; break;
    case "merge": text = `Entre ${side}${into}`; break;
    case "on ramp": text = `Pegue o acesso ${side}${into}`; break;
    case "off ramp": text = `Pegue a saída ${side}${into}`; break;
    case "fork": text = `Na bifurcação, mantenha-se ${side}${into}`; break;
    case "end of road": text = `No fim da via, vire ${side}${into}`; break;
    case "continue":
    case "new name": text = modifier === "straight" || !modifier ? `Continue${on}` : `Continue ${side}${on}`; break;
    default:
      if (modifier === "uturn") text = `Faça o retorno${on}`;
      else if (modifier === "straight") text = `Siga em frente${on}`;
      else text = `Vire ${side}${into}`;
  }
  const arrow = type === "arrive" ? "◎" : type === "roundabout" || type === "rotary" ? "⟳" : ARROW[modifier] || "↑";
  return { text: text.replace(/\s+/g, " ").trim(), arrow };
}

function spokenDistance(m) {
  if (m < 1000) return `${Math.max(10, Math.round(m / 50) * 50 || Math.round(m / 10) * 10)} metros`;
  const km = (m / 1000).toFixed(1).replace(".", ",").replace(",0", "");
  return `${km} quilômetro${km === "1" ? "" : "s"}`;
}

export function spokenInstruction(step, meters, now) {
  const { text } = instruction(step);
  if (now) return text;
  return `Em ${spokenDistance(meters)}, ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}
