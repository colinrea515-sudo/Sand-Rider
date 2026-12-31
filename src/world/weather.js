// Time of day and weather. Pure state, no rendering: the clock, the haze, and sandstorms that
// are real fronts crossing the map. You can see one coming, outrun it, or wait it out in a cave.
import { noise, smooth, hash2 } from './noise.js';
import { WIND } from './terrain.js';

export const DAY = 48 * 60;      // seconds of play in one day
export const STORM = { speed: 26, depth: 4600, height: 330, density: 0.0085, wind: 23 };
const TAU = Math.PI * 2;
/** Sun angle for a time of day in hours. It lingers near the horizons, where the light is best. */
export const sunAngle = (h) => { const a = ((h - 6) / 24) * TAU; return a - 0.34 * Math.sin(2 * a); };

export class Weather {
  constructor({ hour = 15.7, day = 1, seed = 1, wait = 45 } = {}) { this.hour = hour; this.day = day; this.seed = seed; this.t = 0; this.storm = null; this.wait = wait; this.inside = 0; this.wind = [0, 0, 0]; this.haze = 1; this.events = []; }
  get angle() { return sunAngle(this.hour); }
  /** Starts a storm upwind of (x, z). */
  startStorm(x, z, lead = 5200) { this.storm = { front: x * WIND.x + z * WIND.z - lead, warned: false, was: 0 }; }
  /** Shelter: 0 in the open, 1 deep in a cave. */
  update(dt, x, z, shelter = 0, skip = 1) {
    this.t += dt; this.hour += (dt * skip * 24) / DAY; while (this.hour >= 24) { this.hour -= 24; this.day++; }
    this.haze = 1.15 + 0.75 * noise(this.t / 260, 3.7, 900 + this.seed) + 0.25 * noise(this.t / 90, 8.1, 901 + this.seed);
    const s = x * WIND.x + z * WIND.z, S = this.storm; let k = 0;
    if (S) {
      S.front += STORM.speed * dt; const ahead = s - S.front; // metres until it arrives; negative inside
      k = smooth(60, -420, ahead) * smooth(-STORM.depth, -STORM.depth + 700, ahead);
      if (!S.warned && ahead < 4200) { S.warned = true; this.events.push('coming'); }
      if (k > 0.35 && S.was <= 0.35) this.events.push('hit'); if (k < 0.2 && S.was >= 0.2) this.events.push(ahead > 0 ? 'outran' : 'passed'); S.was = k;
      if (ahead < -STORM.depth - 1500 || ahead > 9500) { if (ahead > 9500 && S.was === 0) this.events.push('gone'); this.storm = null; this.wait = 420 + 420 * (hash2(this.day, Math.floor(this.t), 77) / 4294967296); }
    } else if ((this.wait -= dt) <= 0) this.startStorm(x, z);
    this.inside = k; const g = 0.72 + 0.28 * Math.sin(this.t * 0.9) * Math.sin(this.t * 0.37 + 1) + 0.12 * Math.sin(this.t * 3.1), w = STORM.wind * k * g * (1 - shelter);
    this.wind[0] = WIND.x * w; this.wind[2] = WIND.z * w;
  }
  get clock() { const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }
}
