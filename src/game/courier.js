// The courier's trade: parcels between settlements, what they pay, and what the money buys. No page or rendering code.
import { placeIn, placesNear } from '../world/places.js';
import { hash2 } from '../world/noise.js';
import { SPEC } from '../physics/speeder.js';
export const KEY = 'long-erg.courier';
/** [name, lightest kg, heaviest kg, worth, how easily it is hurt] */
export const GOODS = [
  ['Water filters', 30, 60, 1.0, .3], ['Condenser coils', 45, 88, 1.1, .4], ['Turbine blades', 70, 140, 1.25, .3], ['Seed trays', 15, 35, 1.15, .8], ['Relay cores', 20, 40, 1.4, .9],
  ['Medicine', 8, 20, 1.5, .7], ['Drill heads', 120, 260, 1.5, .1], ['Pump housings', 150, 380, 1.7, .1], ['Glass lenses', 15, 45, 1.7, 1.4],
];
export const PRICES = [300, 800, 1700, 3400], MAX = PRICES.length, SLOTS = 4;
const CAPACITY = [90, 140, 210, 300, 420];
export const UPGRADES = {
  turbines: { name: 'Turbines', does: 'Stronger pull and a higher top speed', at: (n) => `+${n * 12}% thrust` },
  booster: { name: 'Booster', does: 'Harder boost that lasts longer and refills sooner', at: (n) => `+${n * 15}% boost` },
  repulsors: { name: 'Repulsors', does: 'More grip in turns and softer landings', at: (n) => `+${n * 9}% grip` },
  frame: { name: 'Frame', does: 'Harder to be thrown off, and parcels are better protected', at: (n) => `${n * 15}% less damage` },
  rack: { name: 'Cargo rack', does: 'Carry more weight at once', at: (n) => `${CAPACITY[n]} kg` },
};
const r01 = (a, b, s) => hash2(a, b, s) / 4294967296;
const fresh = () => ({ credits: 0, levels: Object.fromEntries(Object.keys(UPGRADES).map((k) => [k, 0])), jobs: [], visits: {}, taken: [], last: null, delivered: 0, earned: 0, at: null, begun: false });
export const settlement = (id) => { const [a, b] = String(id).split(',').map(Number); const p = Number.isInteger(a) && Number.isInteger(b) ? placeIn(a, b) : null; return p?.kind === 'outpost' ? p : null; };
export const settlementsNear = (x, z, range) => placesNear(x, z, range).filter(({ p }) => p.kind === 'outpost');

export class Courier {
  constructor(store = null, saved = null) { this.store = store; this.s = fresh(); let raw = saved; try { raw = JSON.parse(store?.getItem(KEY) || 'null') || saved; } catch { /* unreadable or blocked: start afresh */ } if (raw) this.load(raw); }
  /** Takes only what makes sense from a saved game, so a damaged one cannot break the ride. */
  load(raw) {
    const s = this.s, num = (v, hi = 1e9) => (Number.isFinite(v) ? Math.max(0, Math.min(hi, v)) : 0); s.credits = Math.round(num(raw.credits)); s.delivered = Math.round(num(raw.delivered)); s.earned = Math.round(num(raw.earned)); s.begun = !!raw.begun; s.last = settlement(raw.last) ? raw.last : null; s.at = Array.isArray(raw.at) && raw.at.length === 3 && raw.at.every((v) => Number.isFinite(v) && Math.abs(v) < 1e8) ? raw.at : null;
    for (const k in s.levels) s.levels[k] = Math.round(num(raw.levels?.[k], MAX)); if (raw.visits && typeof raw.visits === 'object') for (const k of Object.keys(raw.visits).slice(-400)) s.visits[k] = Math.round(num(raw.visits[k])); if (Array.isArray(raw.taken)) s.taken = raw.taken.filter((t) => typeof t === 'string').slice(-40);
    for (const j of Array.isArray(raw.jobs) ? raw.jobs : []) if (settlement(j?.to) && GOODS[j.good] && s.jobs.length < SLOTS) s.jobs.push({ id: String(j.id), good: j.good, to: j.to, from: String(j.from ?? ''), km: num(j.km, 100), mass: num(j.mass, 400), pay: Math.round(num(j.pay, 1e5)), cond: num(j.cond, 1), limit: num(j.limit, 1e4), left: num(j.left, 1e4) });
  }
  save() { try { this.store?.setItem(KEY, JSON.stringify(this.s)); } catch { /* the record then lasts for this visit */ } }
  get mass() { return this.s.jobs.reduce((a, j) => a + j.mass, 0); }
  get capacity() { return CAPACITY[this.s.levels.rack]; }
  name(j) { return GOODS[j.good][0]; }
  offer(from, to, good, mass, rush, id) { const km = Math.hypot(to.x - from.x, to.z - from.z) / 1000, pay = Math.round((70 + km * 38) * GOODS[good][3] * (1 + mass / 400) * (rush ? 1.45 : 1) / 5) * 5, limit = rush ? Math.round(km * 1000 / 33 + 35) : 0; return { id, good, to: to.id, from: from.id, km: +km.toFixed(1), mass, pay, cond: 1, limit, left: limit }; }
  /** The very first ride starts with something already on the rack. */
  begin(x, z) { if (this.s.begun) return null; this.s.begun = true; const to = settlementsNear(x, z, 16000)[0]?.p; if (!to) return null; const j = this.offer({ id: 'start', x, z }, to, 0, 40, false, 'first'); this.s.jobs.push(j); this.save(); return j; }
  /** Work on offer at a settlement. It changes each time you come back from somewhere else. */
  board(p) {
    const n = this.s.visits[p.id] || 0, [a, b] = p.id.split(',').map(Number), near = settlementsNear(p.x, p.z, 15000).filter((o) => o.p.id !== p.id).slice(0, 9), out = [], used = new Set(); if (!near.length) return out;
    for (let i = 0; i < 5; i++) { const R = (k) => r01(a * 97 + i * 13 + n * 7, b * 89 + n * 31, 900 + k), id = `${p.id}:${n}:${i}`, light = i < 3, pick = GOODS.map((g, k) => k).filter((k) => (light ? GOODS[k][2] <= 90 : true) && !used.has(k)), good = pick[R(1) * pick.length | 0], [, lo, hi] = GOODS[good]; used.add(good); if (this.s.taken.includes(id)) continue; const to = near[Math.min(near.length - 1, R(2) ** 1.4 * near.length | 0)].p; out.push(this.offer(p, to, good, Math.round(lo + (hi - lo) * R(3)), R(4) < .34, id)); }
    return out;
  }
  /** Why a job cannot be taken, or null. */
  refuse(j) { return this.s.jobs.length >= SLOTS ? 'No room on the rack' : this.mass + j.mass > this.capacity ? `${Math.round(this.mass + j.mass - this.capacity)} kg too heavy` : null; }
  accept(p, id) { const j = this.board(p).find((o) => o.id === id); if (!j || this.refuse(j)) return false; this.s.jobs.push(j); this.s.taken = [...this.s.taken, id].slice(-40); this.save(); return true; }
  drop(id) { const n = this.s.jobs.length; this.s.jobs = this.s.jobs.filter((j) => j.id !== id); this.save(); return this.s.jobs.length < n; }
  worth(j) { const late = j.limit > 0 && j.left <= 0; return Math.max(5, Math.round(j.pay * (.3 + .7 * j.cond) * (late ? .55 : 1))); }
  /** Arrive at a settlement: hands over everything addressed to it and returns the receipts. */
  arrive(p) {
    if (this.s.last !== p.id) { this.s.visits[p.id] = (this.s.visits[p.id] || 0) + 1; this.s.last = p.id; } const done = this.s.jobs.filter((j) => j.to === p.id), out = done.map((j) => ({ name: this.name(j), paid: this.worth(j), full: j.pay, cond: j.cond, late: j.limit > 0 && j.left <= 0, rush: j.limit > 0 }));
    this.s.jobs = this.s.jobs.filter((j) => j.to !== p.id); for (const r of out) { this.s.credits += r.paid; this.s.earned += r.paid; this.s.delivered++; } this.save(); return out;
  }
  update(dt) { this.time = (this.time || 0) + dt; for (const j of this.s.jobs) if (j.limit) j.left = Math.max(0, j.left - dt); if ((this.t = (this.t || 0) + dt) > 5) { this.t = 0; this.save(); } }
  /** A blow of `into` m/s. One tumble or scrape counts once, at its hardest. Returns the worst loss of condition, 0 to 1. */
  jolt(into, soft = 15) {
    let worst = 0; const guard = 1 - .15 * this.s.levels.frame, now = this.time || 0; if (now > (this.until ?? -1)) this.peak = 0; const blow = Math.min(.3, Math.max(0, into - soft) / 110); if (blow <= 0) return 0; this.until = now + 1.5; const more = blow - this.peak; if (more <= 0) return 0; this.peak = blow;
    for (const j of this.s.jobs) { const loss = Math.min(j.cond, more * GOODS[j.good][4] * guard); j.cond -= loss; worst = Math.max(worst, loss); } return worst;
  }
  price(k) { return this.s.levels[k] >= MAX ? null : PRICES[this.s.levels[k]]; }
  buy(k) { const c = UPGRADES[k] && this.price(k); if (!c || this.s.credits < c) return false; this.s.credits -= c; this.s.levels[k]++; this.save(); return true; }
  /** The bike as it now is, load included. */
  spec() {
    const L = this.s.levels, m = SPEC.mass + this.mass, f = m / SPEC.mass; return { ...SPEC, mass: m, inertia: SPEC.inertia.map((v) => v * (1 + (f - 1) * .7)), thrust: SPEC.thrust * (1 + .12 * L.turbines), boost: SPEC.boost * (1 + .15 * L.booster), drain: SPEC.drain * (1 - .1 * L.booster), charge: SPEC.charge * (1 + .2 * L.booster),
      grip: SPEC.grip * (1 + .09 * L.repulsors), stiffness: SPEC.stiffness * f, damping: SPEC.damping * f * (1 + .05 * L.repulsors), maxPadG: SPEC.maxPadG + L.repulsors, hoverMax: SPEC.hoverMax + .15 * L.repulsors, tough: SPEC.tough + 8 * L.frame };
  }
  /** Where to head: the most pressing parcel's settlement. */
  goal(x, z) { let best = null, score = 1e18; for (const j of this.s.jobs) { const p = settlement(j.to); if (!p) continue; const d = Math.hypot(p.x - x, p.z - z), k = j.limit && j.left > 0 ? j.left * 30 : d + 1e6; if (k < score) { score = k; best = { p, j, d }; } } return best; }
}
