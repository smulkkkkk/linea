import { icon } from "./icons.js";

const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w\s/.-]/g, " ").replace(/\s+/g, " ").trim();
const tail = (raw, captured) => {
  const words = raw.trim().split(/\s+/);
  return words.slice(Math.max(0, words.length - captured.split(" ").length)).join(" ").replace(/[?!.]+$/, "");
};
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const FAQ = [
  { k: ["oi", "ola", "eae", "e ai", "bom dia", "boa tarde", "boa noite", "salve", "hey"], a: () => pick(["Oiê! Sou a Gotinha 💧 Pergunte qualquer coisa sobre o LINEA ou me peça uma rota.", "Olá! Tô aqui escorrendo no cantinho. Quer ajuda com o quê?", "Oi oi! Me diz pra onde você quer ir que eu traço a rota."]) },
  { k: ["quem e voce", "quem e vc", "seu nome", "voce e", "o que voce e"], a: "Sou a Gotinha, a mascote de gosma do LINEA. Explico como o app funciona e executo comandos, tipo “rota para Paulista” ou “cafés por perto”." },
  { k: ["obrigad", "valeu", "vlw", "brigad", "thanks"], a: () => pick(["De nada! *balança feliz* 💧", "Imagina! Qualquer coisa é só chamar.", "Por nada! Boa viagem ✦"]) },
  { k: ["piada", "engracad", "me faz rir"], a: () => pick(["Por que o GPS terminou o namoro? Porque ele sempre recalculava a rota. 🙃", "Sabe qual é o mapa mais molhado? O de bolso de capa de chuva. Tá, essa foi ruim. 💧", "Eu ia contar uma piada de rotatória, mas ela ficou dando voltas."]) },
  { k: ["como funciona", "o que o app faz", "o que da pra fazer", "funcoes", "recursos", "ajuda", "help", "tutorial", "o que voce faz"], a: "O LINEA mostra o mundo em 3D, busca lugares, traça rotas de carro, bike e a pé com paradas, navega com voz, mostra limite de velocidade e faixas, guarda mapas offline e recebe avisos da comunidade. Toque nas sugestões aqui embaixo pra saber mais!" },
  { k: ["buscar", "busca", "pesquisar", "procurar endereco", "achar lugar", "encontrar"], a: "Digite na barra do topo (ou aperte /). Os resultados aparecem enquanto você escreve, no mundo todo. Os chips abaixo da busca mostram categorias por perto, como cafés e postos." },
  { k: ["rota", "tracar", "caminho", "chegar", "direcao", "direcoes", "como ir"], a: "Abra um lugar e toque em Rotas. O LINEA calcula carro, bike e a pé ao mesmo tempo, com alternativas. Ou me diga “rota para [lugar]” que eu faço por você." },
  { k: ["parada", "paradas", "waypoint", "passar em"], a: "Na tela de rotas, toque em “+ Parada”. Dá pra colocar até 3 paradas no caminho; o x ao lado remove." },
  { k: ["pedagio", "rodovia", "balsa", "evitar"], a: "Na tela de rotas, ative “Sem pedágio”, “Sem rodovia” ou “Sem balsa”. A escolha fica salva para as próximas rotas." },
  { k: ["navegar", "navegacao", "iniciar", "voz", "falar", "curva", "instrucao"], a: "Toque em Iniciar: o mapa segue você em 3D e a voz avisa as curvas em português. O botão de alto-falante silencia, e o de tela mostra a visão geral." },
  { k: ["simular", "simulacao", "testar rota", "testar"], a: "O botão Simular percorre a rota sozinho, ótimo pra ver o trajeto no computador sem sair de casa." },
  { k: ["limite", "velocidade", "velocimetro", "radar", "multa"], a: "Durante a navegação de carro, a plaquinha vermelha mostra o limite da via. Se passar dele, o velocímetro fica vermelho e pulsa." },
  { k: ["faixa", "faixas", "pista"], a: "Perto de uma manobra, aparecem as faixas da via. As acesas são as que você deve usar." },
  { k: ["offline", "sem internet", "sem sinal", "baixar mapa", "download"], a: "Na barra lateral, abra Offline (ícone de download), aproxime a região e toque em “Baixar área visível”. A gota enche conforme baixa. A rota em andamento também fica salva." },
  { k: ["aviso", "avisos", "buraco", "blitz", "alagamento", "acidente", "obra", "perigo", "reportar", "denunciar"], a: "Durante a navegação, toque no triângulo e escolha buraco, blitz, alagamento, acidente, obra ou perigo. Fora dela, use o painel Avisos na barra lateral. Os avisos somem depois de 4 horas." },
  { k: ["ao vivo", "compartilhar viagem", "acompanhar", "localizacao em tempo real", "minha chegada"], a: "Durante a navegação, toque no botão de ondinhas (ao vivo). Sai um link: quem abrir vê você se movendo e a hora de chegada." },
  { k: ["compartilhar", "enviar lugar", "mandar link"], a: "Na ficha do lugar, o botão de compartilhar gera um link que abre o LINEA direto naquele ponto." },
  { k: ["historico", "viagens", "viagem anterior", "percorri"], a: "O painel Viagens, na barra lateral, guarda seus trajetos com mini-mapa, distância e duração." },
  { k: ["salvar", "salvos", "favorito", "casa", "trabalho"], a: "Na ficha do lugar, toque em Salvar ou defina como Casa ou Trabalho. Eles aparecem no painel Salvos e no topo da busca." },
  { k: ["tema", "noite", "escuro", "claro", "dia", "aurora", "ocaso", "luz", "sol", "horario"], a: "No modo Auto, a luz do mapa segue o sol de verdade: aurora rosa, dia, pôr do sol dourado e noite. Dá pra fixar no painel Estilo ou no botão de lua à direita. Ou me diga “tema noite”." },
  { k: ["cor", "cores", "paleta", "holograma", "iris", "bubblegum", "aqua", "chrome", "lime"], a: "No painel Estilo você escolhe a cor do holograma: Iris, Bubblegum, Aqua, Chrome ou Lime. Ou peça “paleta aqua”." },
  { k: ["marcador", "seta", "icone", "carrinho", "avatar"], a: "No painel Estilo, em “Seu marcador”, escolha seta, gota, estrela ou carro." },
  { k: ["clima", "tempo la", "temperatura", "chover", "chuva"], a: "A ficha do lugar mostra o clima no destino. Quer saber agora? Me pergunte “como está o clima”." },
  { k: ["satelite", "camada", "3d", "2d", "predio", "inclinar"], a: "Os botões à direita trocam a luz, ligam o satélite e alternam 3D/2D. Prédios 3D e holograma podem ser desligados em Ajustes." },
  { k: ["pin", "marcar ponto", "botao direito", "segurar", "alfinete"], a: "Clique com o botão direito no mapa (ou segure o dedo no celular) para marcar um ponto e ver o endereço." },
  { k: ["microfone", "busca por voz", "falar busca", "ditado"], a: "O microfone na busca aparece no Chrome e no Edge. O Firefox ainda não tem reconhecimento de voz." },
  { k: ["privacidade", "dados", "rastreia", "seguro", "apagar dados"], a: "Seus salvos, viagens e ajustes ficam só no seu navegador. Em Ajustes dá pra apagar tudo. A localização ao vivo só é enviada se você ligar a viagem ao vivo." },
  { k: ["instalar", "app", "celular", "pwa", "tela inicial"], a: "No navegador do celular, use “Adicionar à tela inicial”. O LINEA abre como app, em tela cheia." },
  { k: ["atalho", "teclado", "tecla"], a: "Atalhos: / foca a busca e Esc fecha painéis." },
  { k: ["perdido", "nao sei onde", "me perdi", "socorro"], a: "Calma! Toque no alvo à direita para centralizar em você, ou me pergunte “onde estou”. Daí é só me dizer pra onde quer ir." },
];

const SUGGEST = ["Como funciona?", "Onde estou?", "Cafés por perto", "Rota para casa", "Como baixar offline?", "Tema noite"];

const THEMES = { noite: "night", escuro: "night", dark: "night", dia: "day", claro: "day", auto: "auto", automatico: "auto", aurora: "dawn", amanhecer: "dawn", madrugada: "dawn", ocaso: "dusk", "por do sol": "dusk", entardecer: "dusk", tarde: "dusk" };
const PALETTES = { iris: "iris", bubblegum: "bubblegum", rosa: "bubblegum", chiclete: "bubblegum", aqua: "aqua", azul: "aqua", agua: "aqua", chrome: "chrome", prata: "chrome", cromado: "chrome", lime: "lime", verde: "lime", limao: "lime" };
const MARKERS = { seta: "arrow", gota: "drop", estrela: "star", carro: "car" };
const PANELS = { salvos: "saved", favoritos: "saved", viagens: "trips", historico: "trips", avisos: "reports", offline: "offline", estilo: "style", visual: "style", ajustes: "settings", configuracoes: "settings", config: "settings" };

export function initBuddy(app) {
  const root = document.createElement("div");
  root.className = "buddy";
  root.dataset.mood = "idle";
  root.innerHTML = `
    <section class="buddy-chat liquid" hidden aria-label="Chat com a Gotinha">
      <header class="bc-head">
        <span class="bc-ava"><i></i><i></i></span>
        <span class="bc-title"><b>Gotinha</b><small class="bc-status">guia do LINEA</small></span>
        <button class="round-btn bc-close" aria-label="Fechar">${icon("close")}</button>
      </header>
      <div class="bc-log" role="log" aria-live="polite"></div>
      <div class="bc-sugg"></div>
      <form class="bc-form">
        <input class="bc-input" type="text" autocomplete="off" placeholder="Pergunte ou peça uma rota…" maxlength="300" />
        <button class="bc-send" type="submit" aria-label="Enviar">${icon("send")}</button>
      </form>
    </section>
    <button class="buddy-blob" aria-label="Abrir a Gotinha">
      <span class="bb-shadow"></span>
      <span class="bb-body">
        <span class="bb-shine"></span>
        <span class="bb-face">
          <span class="bb-eye"><i></i></span><span class="bb-eye"><i></i></span>
          <span class="bb-mouth"></span>
        </span>
        <span class="bb-cheek l"></span><span class="bb-cheek r"></span>
      </span>
      <span class="bb-drip"></span>
      <span class="bb-badge" hidden>1</span>
    </button>`;
  document.body.appendChild(root);

  const $ = (s) => root.querySelector(s);
  const chat = $(".buddy-chat");
  const log = $(".bc-log");
  const input = $(".bc-input");
  const blob = $(".buddy-blob");
  const history = [];
  let ai = "unknown";
  let busy = false;
  let moodTimer = null;

  const setMood = (m, ms) => {
    root.dataset.mood = m;
    clearTimeout(moodTimer);
    if (ms) moodTimer = setTimeout(() => (root.dataset.mood = chat.hidden ? "idle" : "listen"), ms);
  };

  document.addEventListener("pointermove", (e) => {
    const r = blob.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, d / 260);
    root.style.setProperty("--lx", `${((dx / d) * 3.2 * k).toFixed(2)}px`);
    root.style.setProperty("--ly", `${((dy / d) * 2.6 * k).toFixed(2)}px`);
  });

  function blink() {
    root.classList.add("blink");
    setTimeout(() => root.classList.remove("blink"), 160);
    setTimeout(blink, 2500 + Math.random() * 4000);
  }
  setTimeout(blink, 2000);

  function bubble(role, html, actions = []) {
    const el = document.createElement("div");
    el.className = `bc-msg ${role}`;
    el.innerHTML = `<p>${html}</p>`;
    if (actions.length) {
      const row = document.createElement("div");
      row.className = "bc-acts";
      actions.forEach(({ label, run }) => {
        const b = document.createElement("button");
        b.className = "pill";
        b.textContent = label;
        b.addEventListener("click", () => {
          run();
          if (innerWidth <= 720) close();
        });
        row.appendChild(b);
      });
      el.appendChild(row);
    }
    log.appendChild(el);
    log.scrollTo({ top: log.scrollHeight, behavior: "smooth" });
    return el;
  }

  function typing() {
    const el = document.createElement("div");
    el.className = "bc-msg bot typing";
    el.innerHTML = '<div class="goo-loader"><i></i><i></i><i></i></div>';
    log.appendChild(el);
    log.scrollTo({ top: log.scrollHeight, behavior: "smooth" });
    return el;
  }

  function say(text, actions, raw = false) {
    history.push({ role: "assistant", text });
    bubble("bot", raw ? text : esc(text).replace(/\n/g, "<br>"), actions);
    setMood("happy", 1400);
    if (chat.hidden) {
      $(".bb-badge").hidden = false;
      setMood("wiggle", 1500);
    }
  }

  function renderSuggestions(list = SUGGEST) {
    const box = $(".bc-sugg");
    box.innerHTML = "";
    list.forEach((t) => {
      const b = document.createElement("button");
      b.className = "chip";
      b.textContent = t;
      b.addEventListener("click", () => send(t));
      box.appendChild(b);
    });
  }

  function open() {
    chat.hidden = false;
    root.classList.add("open");
    $(".bb-badge").hidden = true;
    setMood("happy", 900);
    if (!log.children.length) {
      say(`Oiê! Eu sou a Gotinha 💧 Sei tudo sobre o LINEA e também faço coisas por você: “rota para casa”, “farmácias por perto”, “tema ocaso”…`);
      renderSuggestions();
    }
    setTimeout(() => input.focus(), 250);
  }

  function close() {
    chat.hidden = true;
    root.classList.remove("open");
    setMood("idle");
  }

  blob.addEventListener("click", () => (chat.hidden ? open() : close()));
  $(".bc-close").addEventListener("click", close);
  input.addEventListener("focus", () => setMood("listen"));
  input.addEventListener("input", () => setMood(input.value ? "listen" : "idle"));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
    e.stopPropagation();
  });
  $(".bc-form").addEventListener("submit", (e) => {
    e.preventDefault();
    send(input.value);
  });

  async function send(raw) {
    const text = raw.trim();
    if (!text || busy) return;
    input.value = "";
    history.push({ role: "user", text });
    bubble("user", esc(text));
    $(".bc-sugg").innerHTML = "";
    busy = true;
    setMood("think");
    const dots = typing();
    try {
      await new Promise((r) => setTimeout(r, 350 + Math.random() * 300));
      const handled = await handleLocal(text);
      if (!handled) await handleAI(text);
    } catch {
      say("Ops, escorreguei aqui. Tenta de novo?");
    }
    dots.remove();
    busy = false;
    if (!$(".bc-sugg").children.length) renderSuggestions(pickSuggestions());
  }

  function pickSuggestions() {
    return SUGGEST.slice().sort(() => Math.random() - 0.5).slice(0, 3);
  }

  async function goTo(query) {
    const q = norm(query);
    if (/^(casa|minha casa|pra casa)$/.test(q) || /^(trabalho|meu trabalho|servico|firma)$/.test(q)) {
      const slot = q.includes("casa") ? "home" : "work";
      const p = app.saved(slot);
      if (!p) {
        say(`Você ainda não definiu ${slot === "home" ? "Casa" : "Trabalho"}. Abra um lugar e toque em “${slot === "home" ? "Casa" : "Trabalho"}” na ficha.`);
        return;
      }
      app.routeTo(p);
      say(`Traçando a rota até ${slot === "home" ? "casa" : "o trabalho"}: ${p.main} ✦`);
      return;
    }
    const it = await app.searchFirst(query);
    if (!it) return say(`Não achei “${query}”. Tenta com o nome da cidade junto?`);
    app.routeTo(it);
    say(`Rota até ${it.main}${it.sub ? ` (${it.sub})` : ""} ✦ Escolha carro, bike ou a pé e toque em Iniciar.`);
  }

  async function handleLocal(raw) {
    const t = norm(raw);
    let m;

    if ((m = t.match(/^(?:quero ir|me leva|me leve|leve me|leva me|rota|tracar rota|trace (?:uma )?rota|caminho|ir|vamos|bora|como (?:eu )?(?:chego|chegar|vou|ir))\s*(?:ate|pra|para|pro|ao|a|na|no|em)?\s+(.+)$/))) {
      await goTo(tail(raw, m[1]));
      return true;
    }

    if ((m = t.match(/^(?:buscar|busca|procurar|procura|pesquisar|pesquisa|mostrar|mostra|achar|acha|abrir|abre|onde fica|onde e|cade)\s+(?:o |a |os |as )?(.+)$/))) {
      const target = m[1];
      if (PANELS[target]) {
        app.openSide(PANELS[target]);
        say(`Abri o painel ${target} na barra lateral ✦`);
        return true;
      }
      const cat = matchCategory(target);
      if (cat) {
        app.runCategory(cat);
        say(`Procurando ${cat.label.toLowerCase()} perto de você…`);
        return true;
      }
      const it = await app.searchFirst(tail(raw, target));
      if (!it) return say(`Não encontrei “${target}”.`), true;
      app.openPlace(it);
      say(`Achei: ${it.main}${it.sub ? `, ${it.sub}` : ""}.`, [{ label: "Traçar rota", run: () => app.routeTo(it) }]);
      return true;
    }

    const cat = matchCategory(t);
    if (cat && (/(perto|proxim|por aqui|aqui perto|tem algum|tem alguma|onde tem|quero|preciso|^.{0,22}$)/.test(t))) {
      app.runCategory(cat);
      say(`Procurando ${cat.label.toLowerCase()} perto de você… Os resultados aparecem no mapa e na lista ✦`);
      return true;
    }

    if ((m = t.match(/(?:tema|luz|modo|deixa|deixar|muda|mudar|coloca|colocar|fica|ficar)\s+(?:o mapa |o tema |no |em |de |para |pra )*(noite|escuro|dark|dia|claro|auto|automatico|aurora|amanhecer|madrugada|ocaso|por do sol|entardecer)/))) {
      const th = THEMES[m[1]];
      app.setTheme(th);
      say(th === "auto" ? "Luz automática: agora o mapa segue o sol de verdade ☀︎" : `Prontinho, luz em ${m[1]} ✦`);
      return true;
    }

    if ((m = t.match(/(?:paleta|cor|holograma|cores)\s+(?:do holograma |da rota |para |pra |em )*(iris|bubblegum|rosa|chiclete|aqua|azul|agua|chrome|prata|cromado|lime|verde|limao)/))) {
      app.setPalette(PALETTES[m[1]]);
      say(`Holograma agora em ${PALETTES[m[1]]} ✦ Ficou lindo, né?`);
      return true;
    }

    if ((m = t.match(/marcador\s+(?:de |em |para |pra )*(seta|gota|estrela|carro)/))) {
      app.setMarker(MARKERS[m[1]]);
      say(m[1] === "gota" ? "Agora você é uma gotinha igual a mim! 💧" : `Marcador trocado para ${m[1]} ✦`);
      return true;
    }

    if (/^(?:liga|ligar|ativa|ativar|desliga|desligar|mostra|mostrar|modo|ver)?\s*(?:o |a )?(?:modo )?satelite$/.test(t)) {
      app.toggleSat();
      say("Troquei a camada de satélite ✦");
      return true;
    }

    if ((m = t.match(/^(?:modo |mapa |ver |vista )?(3d|2d)$/))) {
      app.setPitch(m[1] === "3d");
      say(`Mapa em ${m[1].toUpperCase()} ✦`);
      return true;
    }

    if ((m = t.match(/^(?:abrir|abre|abra|ver|mostra|mostrar|meus|minhas|meu|minha)\s+(salvos|favoritos|viagens|historico|avisos|offline|estilo|visual|ajustes|configuracoes|config)$/)) || (PANELS[t] && (m = [t, t]))) {
      app.openSide(PANELS[m[1]]);
      say(`Abri ${m[1]} na barra lateral ✦`);
      return true;
    }

    if (/(onde (?:eu )?(?:to|estou|esto)|minha localizacao|em que lugar|que lugar e esse|onde to)/.test(t)) {
      const me = app.me();
      if (!me) return say("Ainda não tenho seu GPS. Permita a localização no navegador e toque no alvo à direita."), true;
      app.locate();
      const r = await app.reverse(me).catch(() => null);
      say(r ? `Você está perto de ${r.main}${r.sub ? `, ${r.sub}` : ""} 📍` : `Você está em ${me[1].toFixed(5)}, ${me[0].toFixed(5)} 📍`);
      return true;
    }

    if (/(clima|temperatura|vai chover|esta chovendo|ta chovendo|calor|frio|previsao)/.test(t)) {
      const c = app.me() || app.center();
      const w = await app.weather(c).catch(() => null);
      if (!w) return say("Não consegui ver o clima agora."), true;
      say(`${app.me() ? "Aí onde você está" : "No centro do mapa"}: ${w.temp}°, ${w.label.toLowerCase()}, sensação de ${w.feels}° e vento de ${w.wind} km/h.`);
      return true;
    }

    if (/(por do sol|sol se poe|nascer do sol|sol nasce|anoitece|amanhece|escurece)/.test(t)) {
      const n = app.nextSun();
      const where = app.me() ? "onde você está" : "no centro do mapa";
      if (!n) return say(`Hoje o sol não nasce nem se põe ${where}. Que lugar diferente!`), true;
      const hh = n.date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      say(`${n.type === "sunset" ? "O sol se põe" : "O sol nasce"} às ${hh} (seu horário), ${where}. No modo Auto, o mapa muda de luz junto ✦`);
      return true;
    }

    if (/(quanto tempo|demora|vou levar|leva quanto|quanto leva|que horas chego|chego que horas|minutos|distancia|quantos km|quao longe|longe)/.test(t)) {
      const info = app.routeInfo();
      if (!info) return say("Ainda não tem rota na tela. Me diga “rota para [lugar]” que eu calculo carro, bike e a pé de uma vez."), true;
      const lines = [["car", "🚗 carro"], ["bike", "🚲 bike"], ["foot", "🚶 a pé"]]
        .filter(([k]) => info.modes[k])
        .map(([k, l]) => `${l}: ${info.modes[k].time} (${info.modes[k].dist})`);
      say(`Até ${info.dest}:\n${lines.join("\n")}`);
      return true;
    }

    if (/^(que horas|que hora|horas)/.test(t)) {
      say(`Agora são ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} ⏱`);
      return true;
    }

    let best = null, score = 0;
    for (const f of FAQ) {
      let s = 0;
      for (const k of f.k) if (new RegExp(`(^|\\s)${k}`).test(t)) s += k.split(" ").length + (k.length > 6 ? 0.5 : 0);
      if (s > score) {
        score = s;
        best = f;
      }
    }
    if (best && (score >= 1.5 || t.split(" ").length <= 4)) {
      say(typeof best.a === "function" ? best.a() : best.a);
      return true;
    }
    return false;
  }

  function matchCategory(t) {
    return app.categories.find((c) => {
      const words = [c.label, ...(c.words || [])].map(norm);
      return words.some((w) => w && new RegExp(`(^|\\s)${w.replace(/s$/, "")}s?(\\s|$)`).test(t));
    });
  }

  async function handleAI() {
    if (ai !== "off") {
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ history: history.slice(-12) }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.text) {
          ai = "on";
          $(".bc-status").textContent = "guia do LINEA · IA ligada";
          say(data.text);
          return;
        }
        if (data.error === "sdk" || data.error === "auth" || res.status === 404) ai = "off";
        else if (data.error === "busy") return say("Tô recebendo muita pergunta agora 😵‍💫 Tenta daqui a pouquinho?");
      } catch {
        ai = "off";
      }
    }
    say("Hmm, essa eu não sei responder sozinha. Pergunte sobre o app ou me peça uma ação, tipo “rota para Ibirapuera”, “postos por perto” ou “paleta lime”.");
  }

  return { open, close, say };
}
