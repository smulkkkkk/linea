const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 5280;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const REPORTS_FILE = path.join(DATA_DIR, "reports.json");
const REPORT_TTL = 4 * 60 * 60 * 1000;
const LIVE_TTL = 2 * 60 * 60 * 1000;
const REPORT_TYPES = new Set(["buraco", "blitz", "alagamento", "acidente", "obra", "perigo"]);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const live = new Map();
let reports = [];
try {
  reports = JSON.parse(fs.readFileSync(REPORTS_FILE, "utf8"));
} catch {}

function saveReports() {
  fs.mkdir(DATA_DIR, { recursive: true }, () => fs.writeFile(REPORTS_FILE, JSON.stringify(reports), () => {}));
}

function prune() {
  const now = Date.now();
  reports = reports.filter((r) => now - r.ts < REPORT_TTL);
  for (const [id, t] of live) if (now - t.ts > LIVE_TTL) live.delete(id);
}
setInterval(prune, 60000);

function json(res, code, body) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > 20000) {
        reject(new Error("too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch (e) {
        reject(e);
      }
    });
  });
}

const validCoord = (c) => Array.isArray(c) && c.length === 2 && c.every(Number.isFinite) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90;
const validId = (id) => /^[a-z0-9]{6,16}$/.test(id);

async function api(req, res, url) {
  const parts = url.pathname.split("/").filter(Boolean);

  if (parts[1] === "live" && validId(parts[2] || "")) {
    const id = parts[2];
    if (req.method === "GET") {
      const t = live.get(id);
      return t ? json(res, 200, t) : json(res, 404, { error: "not found" });
    }
    if (req.method === "POST") {
      const b = await readBody(req);
      if (!validCoord(b.coord)) return json(res, 400, { error: "coord" });
      const prev = live.get(id);
      if (prev && prev.key !== b.key) return json(res, 403, { error: "key" });
      live.set(id, {
        key: b.key,
        coord: b.coord,
        heading: Number(b.heading) || 0,
        speed: Number(b.speed) || 0,
        remaining: Number(b.remaining) || 0,
        eta: Number(b.eta) || 0,
        mode: String(b.mode || "car").slice(0, 8),
        dest: validCoord(b.dest) ? b.dest : null,
        destName: String(b.destName || "").slice(0, 120),
        ended: !!b.ended,
        ts: Date.now(),
      });
      return json(res, 200, { ok: true });
    }
  }

  if (parts[1] === "reports") {
    if (req.method === "GET") {
      prune();
      const bbox = (url.searchParams.get("bbox") || "").split(",").map(Number);
      const list = bbox.length === 4 && bbox.every(Number.isFinite)
        ? reports.filter((r) => r.coord[0] >= bbox[0] && r.coord[1] >= bbox[1] && r.coord[0] <= bbox[2] && r.coord[1] <= bbox[3])
        : reports;
      return json(res, 200, list.slice(-500));
    }
    if (req.method === "POST") {
      const b = await readBody(req);
      if (!validCoord(b.coord) || !REPORT_TYPES.has(b.type)) return json(res, 400, { error: "invalid" });
      const r = { id: crypto.randomBytes(5).toString("hex"), type: b.type, coord: b.coord, ts: Date.now(), votes: 1 };
      reports.push(r);
      if (reports.length > 5000) reports = reports.slice(-5000);
      saveReports();
      return json(res, 201, r);
    }
  }

  json(res, 404, { error: "not found" });
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      try {
        await api(req, res, url);
      } catch {
        json(res, 400, { error: "bad request" });
      }
      return;
    }
    const urlPath = decodeURIComponent(url.pathname);
    const file = path.normalize(path.join(ROOT, urlPath === "/" ? "index.html" : urlPath));
    if (!file.startsWith(ROOT) || file.startsWith(DATA_DIR)) {
      res.writeHead(403).end();
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404, { "Content-Type": "text/plain" }).end("404");
        return;
      }
      const headers = { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" };
      if (path.basename(file) === "sw.js") headers["Service-Worker-Allowed"] = "/";
      res.writeHead(200, headers);
      res.end(data);
    });
  })
  .listen(PORT, () => console.log(`LINEA rodando em http://localhost:${PORT}`));
