const RIPPLE_TARGETS = ".btn, .ctrl, .rail-item, .chip, .mode, .round-btn, .pill, .quick-item, .dir-field, .segmented button, .swatch, .report-btn";

export function initRipples() {
  document.addEventListener("pointerdown", (e) => {
    const el = e.target.closest(RIPPLE_TARGETS);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2.2;
    const s = document.createElement("span");
    s.className = "ripple";
    s.style.width = s.style.height = `${size}px`;
    s.style.left = `${e.clientX - r.left - size / 2}px`;
    s.style.top = `${e.clientY - r.top - size / 2}px`;
    el.appendChild(s);
    s.addEventListener("animationend", () => s.remove());
  });
}

export function splash(x, y) {
  const d = document.createElement("div");
  d.className = "splash";
  d.style.left = `${x}px`;
  d.style.top = `${y}px`;
  d.innerHTML = "<i></i><i></i><i></i>";
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 1200);
}

export function moveBlob(blob, target, vertical = true) {
  if (!blob || !target) return;
  const parent = blob.parentElement.getBoundingClientRect();
  const r = target.getBoundingClientRect();
  const to = vertical ? r.top - parent.top + r.height / 2 : r.left - parent.left + r.width / 2;
  const from = Number(blob.dataset.pos || to);
  blob.dataset.pos = to;
  blob.style.setProperty("--pos", `${to}px`);
  blob.classList.remove("stretch");
  void blob.offsetWidth;
  if (Math.abs(to - from) > 4) blob.classList.add("stretch");
  blob.classList.add("on");
}
