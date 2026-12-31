// Finding places: the compass across the top, names when you arrive, and a record that survives a reload.
import { placesNear } from '../world/places.js';
import { regionAt, REGION_NAMES } from '../world/terrain.js';
const KEY = 'long-erg.found', WORD = { wreck: 'Wreck', ruin: 'Ruin', outpost: 'Settlement', arch: 'Arch', cave: 'Cave' };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Journal {
  constructor(root, note) {
    this.root = root; this.note = note; this.found = new Set(); this.t = 9; this.near = []; this.region = null; this.held = 0; this.quiet = 6;
    try { for (const k of JSON.parse(localStorage.getItem(KEY) || '[]')) this.found.add(k); } catch { /* storage may be blocked; the record then lasts for this visit */ }
    const el = (c, t = '') => { const e = document.createElement('div'); e.className = c; e.textContent = t; root.append(e); return e; };
    this.points = ['N', 'E', 'S', 'W'].map((t, i) => [el('pt', t), i * Math.PI / 2]); this.marks = Array.from({ length: 4 }, () => { const e = el('mk'); e.innerHTML = '<i></i><span></span>'; return { e, s: e.lastChild }; }); this.clock = document.querySelector('#clock');
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify([...this.found])); } catch { /* as above */ } }
  update(dt, x, z, heading, weather) {
    const half = Math.PI * .42, put = (e, a) => { const d = wrap(a - heading), v = Math.abs(d) < half; e.style.opacity = v ? Math.min(1, (half - Math.abs(d)) * 4) : 0; if (v) e.style.left = `${50 + (d / half) * 50}%`; return v; };
    for (const [e, a] of this.points) put(e, a);
    if ((this.t += dt) > .4) { this.t = 0; this.near = placesNear(x, z, 5200).slice(0, 4); this.clock.textContent = `Day ${weather.day}, ${weather.clock}`;
      const hit = this.near.find(({ p, d }) => d < p.radius + 12 && !this.found.has(p.id)); if (hit) { this.found.add(hit.p.id); this.save(); this.note(`${hit.p.name}. ${this.found.size === 1 ? 'Your first find' : `${this.found.size} places found`}`, 5); this.quiet = 6; }
      const r = regionAt(x, z); if (r !== this.region) { if ((this.held += 1) > 5) { if (this.region && this.quiet <= 0) this.note(REGION_NAMES[r], 4); this.region = r; this.held = 0; } } else this.held = 0; }
    this.quiet -= dt;
    this.marks.forEach(({ e, s }, i) => { const n = this.near[i]; if (!n) { e.style.opacity = 0; return; } const dx = n.p.x - x, dz = n.p.z - z, d = Math.hypot(dx, dz); if (put(e, Math.atan2(dx, -dz))) { const known = this.found.has(n.p.id), t = `${WORD[n.p.kind]} ${d < 950 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1)} km`}`; if (s.textContent !== t) s.textContent = t; e.classList.toggle('known', known); s.style.visibility = Math.abs(wrap(Math.atan2(dx, -dz) - heading)) < .30 && !this.marks.slice(0, i).some((m) => m.lit) ? 'visible' : 'hidden'; this.marks[i].lit = s.style.visibility === 'visible'; } else this.marks[i].lit = false; });
  }
}
