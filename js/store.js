const PREFIX = "linea:";

const key = (p) => `${p.coord[0].toFixed(5)},${p.coord[1].toFixed(5)}`;
const slim = (p) => ({ coord: p.coord, main: p.main, sub: p.sub || "", kind: p.kind || "" });

export const store = {
  get(name, fallback) {
    try {
      const v = localStorage.getItem(PREFIX + name);
      return v ? JSON.parse(v) : fallback;
    } catch {
      return fallback;
    }
  },
  set(name, value) {
    try {
      localStorage.setItem(PREFIX + name, JSON.stringify(value));
    } catch {}
  },
  recents() {
    return this.get("recents", []);
  },
  pushRecent(p) {
    const list = this.recents().filter((r) => key(r) !== key(p));
    list.unshift(slim(p));
    this.set("recents", list.slice(0, 8));
  },
  clearRecents() {
    this.set("recents", []);
  },
  favorites() {
    return this.get("favorites", []);
  },
  isFavorite(p) {
    return this.favorites().some((f) => key(f) === key(p));
  },
  toggleFavorite(p) {
    const list = this.favorites();
    const exists = list.some((f) => key(f) === key(p));
    this.set("favorites", exists ? list.filter((f) => key(f) !== key(p)) : [slim(p), ...list]);
    return !exists;
  },
  trips() {
    return this.get("trips", []);
  },
  addTrip(trip) {
    this.set("trips", [trip, ...this.trips()].slice(0, 50));
  },
  removeTrip(id) {
    this.set("trips", this.trips().filter((t) => t.id !== id));
  },
  saved(slot) {
    return this.get(slot, null);
  },
  setSaved(slot, p) {
    this.set(slot, slim(p));
  },
};
