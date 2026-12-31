// Connects the game to the sound: starts on the first press, rests when paused, remembers mute.
import { Mix } from './mix.js';
import { Sound } from './sound.js';
const KEY = 'long-erg.mute';
export class Player {
  constructor() { this.mix = new Mix(); this.s = null; this.gap = {}; try { this.muted = localStorage.getItem(KEY) === '1'; } catch { this.muted = false; } }
  /** Must be called from a key press, click or tap: browsers keep pages silent until then. */
  start() { if (!this.s) { const C = self.AudioContext || self.webkitAudioContext; if (!C) return; try { this.s = new Sound(new C({ latencyHint: 'interactive' })); this.s.out.gain.value = 0; } catch { this.s = null; return; } } this.rest(false); }
  rest(on) { this.resting = on; if (!this.s) return; clearTimeout(this.timer); if (on) { this.s.silence(true, .04); this.timer = setTimeout(() => this.s.ctx.suspend(), 260); } else { this.s.ctx.resume().catch(() => {}); this.s.silence(this.muted, .25); } }
  mute(on = !this.muted) { this.muted = on; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* private windows */ } if (this.s && !this.resting) this.s.silence(on); return on; }
  strike(kind, into, opts = {}) { if (!this.s || this.muted || this.resting) return; const t = this.s.ctx.currentTime, key = kind; if (t - (this.gap[key] ?? -1) < (kind === 'land' ? .12 : .055)) return; this.gap[key] = t; this.s.strike(kind, into, opts); }
  update(dt, state) { const m = this.mix.update(dt, state); if (this.s && !this.muted) this.s.follow(m); }
}
