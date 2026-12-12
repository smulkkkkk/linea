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
    const cx = ax + t * dx, cy = ay + t * dy;
    const off = Math.hypot(cx, cy);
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

export function wallPolygons(coords, halfWidth = 1.2) {
  const features = [];
  const step = Math.max(1, Math.floor(coords.length / 3000));
  for (let i = 0; i < coords.length - step; i += step) {
    const a = coords[i], b = coords[i + step];
    const kx = 111320 * Math.cos(rad(a[1])), ky = 110540;
    const dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky;
    const len = Math.hypot(dx, dy);
    if (len < 0.5) continue;
    const nx = (-dy / len) * halfWidth, ny = (dx / len) * halfWidth;
    const ox = nx / kx, oy = ny / ky;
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

export function circle(center, radius = 6, n = 32) {
  const kx = 111320 * Math.cos(rad(center[1])), ky = 110540;
  const ring = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    ring.push([center[0] + (Math.cos(t) * radius) / kx, center[1] + (Math.sin(t) * radius) / ky]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } };
}

export function fmtDuration(s) {
  const m = Math.max(1, Math.round(s / 60));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h}h ${String(r).padStart(2, "0")}` : `${h}h`;
}

export function fmtDistance(m) {
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace(".", ",")} km`;
}

export function fmtClock(secondsFromNow) {
  const d = new Date(Date.now() + secondsFromNow * 1000);
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

const SIDE = {
  left: "à esquerda", right: "à direita", "slight left": "levemente à esquerda", "slight right": "levemente à direita",
  "sharp left": "acentuadamente à esquerda", "sharp right": "acentuadamente à direita", straight: "em frente", uturn: "retorno",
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
    case "arrive": text = "Você chegou ao destino"; break;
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
