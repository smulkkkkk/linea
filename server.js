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

const GUIDE = `Você é a Gotinha, a mascote do LINEA: um bichinho de gosma iridescente que mora no canto do mapa.
Fale em português do Brasil, com leveza e um toque fofo, mas vá direto ao ponto. Responda em no máximo 4 frases curtas, sem markdown pesado.
O LINEA é um app de mapas e navegação 3D com visual Y2K molhado. Funções:
- Busca de endereços e lugares no mundo todo pela barra no topo, também por voz no Chrome e Edge. Atalho / foca a busca.
- Categorias por perto (cafés, restaurantes, postos, mercados, farmácias e outras) nos chips abaixo da busca.
- Ficha do lugar com distância, tempo de carro e clima no destino; botões Rotas, Salvar, Compartilhar, Casa e Trabalho.
- Rotas de carro, bike e a pé ao mesmo tempo, rotas alternativas, até 3 paradas (botão Parada), evitar pedágio, rodovia e balsa.
- Navegação curva a curva com voz, faixas recomendadas, limite de velocidade (velocímetro fica vermelho acima do limite), recalcula sozinho. Simular testa o trajeto.
- Durante a navegação: avisar buraco, blitz, alagamento, acidente, obra ou perigo; compartilhar viagem ao vivo por link.
- Barra lateral: Buscar, Salvos, Viagens (histórico com mini-mapa), Avisos, Offline (baixar a área visível do mapa), Estilo (luz do mapa: auto, aurora, dia, ocaso, noite; cores do holograma: Iris, Bubblegum, Aqua, Chrome, Lime; marcador: seta, gota, estrela, carro) e Ajustes.
- Botões à direita: luz do mapa, satélite, 3D/2D, bússola e localização.
- Clique com o botão direito (ou segure no celular) para marcar um ponto.
- A rota em andamento fica salva e pode ser retomada. Dados ficam só no navegador.
Você também pode executar comandos se o usuário digitar frases como "rota para Paulista", "cafés por perto", "tema noite", "paleta aqua". Se a pergunta for sobre outra coisa, responda brevemente e com simpatia.`;

let claude = null;
async function getClaude() {
  if (claude) return claude;
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  claude = new Anthropic();
  return claude;
}

async function askClaude(history) {
  const client = await getClaude();
  const messages = history
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.text === "string" && m.text.trim())
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.text.slice(0, 1500) }));
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length) throw new Error("empty");
  const response = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 2000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low" },
    system: [{ type: "text", text: GUIDE, cache_control: { type: "ephemeral" } }],
    messages,
  });
  if (response.stop_reason === "refusal") return "Hmm, essa eu não consigo responder. Pergunte outra coisa? 💧";
  return response.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
}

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

  if (parts[1] === "chat" && req.method === "POST") {
    const b = await readBody(req);
    if (!Array.isArray(b.history)) return json(res, 400, { error: "history" });
    try {
      const text = await askClaude(b.history);
      return json(res, 200, { text });
    } catch (e) {
      const status = e && typeof e.status === "number" ? e.status : 0;
      const reason = e && e.code === "ERR_MODULE_NOT_FOUND" ? "sdk" : status === 401 || /credential|api key|auth/i.test(String(e && e.message)) ? "auth" : status === 429 ? "busy" : "error";
      return json(res, 503, { error: reason });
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
    const rel = path.relative(ROOT, file).split(path.sep);
    if (!file.startsWith(ROOT) || file.startsWith(DATA_DIR) || rel[0] === "node_modules" || rel.some((p) => p.startsWith("."))) {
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
