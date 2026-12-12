let ptVoice = null;

function pickVoice() {
  if (!("speechSynthesis" in window)) return;
  const voices = speechSynthesis.getVoices();
  ptVoice = voices.find((v) => v.lang === "pt-BR") || voices.find((v) => v.lang.startsWith("pt")) || null;
}

if ("speechSynthesis" in window) {
  pickVoice();
  speechSynthesis.addEventListener("voiceschanged", pickVoice);
}

export const voice = {
  enabled: true,
  say(text) {
    if (!this.enabled || !("speechSynthesis" in window) || !text) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "pt-BR";
    u.rate = 1.03;
    if (ptVoice) u.voice = ptVoice;
    speechSynthesis.speak(u);
  },
  stop() {
    if ("speechSynthesis" in window) speechSynthesis.cancel();
  },
};
