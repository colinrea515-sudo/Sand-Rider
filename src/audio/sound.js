// The sound of the ride, synthesised: no recordings. Layers run continuously and follow Mix; blows are struck one at a time.
const LAYERS = ['turbine', 'whine', 'breath', 'boost', 'hum', 'wind', 'desert', 'sand', 'storm', 'grit'];
/** Resonances of things that ring when struck: [Hz, level, seconds]. */
const RING = {
  hull: [[172, 1, .5], [263, .7, .42], [418, .55, .36], [611, .4, .28], [987, .28, .2], [1530, .16, .13]],
  crate: [[118, 1, .16], [204, .8, .12], [333, .5, .10], [560, .3, .07], [905, .2, .05]],
  barrel: [[146, 1, .55], [231, .8, .5], [372, .6, .42], [548, .5, .36], [806, .3, .26], [1240, .2, .18]],
  rock: [[310, .8, .05], [720, .6, .035], [1340, .5, .025], [2200, .3, .02]],
};
export class Sound {
  constructor(ctx, { seed = 7 } = {}) {
    this.ctx = ctx; let r = seed; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647); this.rnd = rnd; const S = ctx.sampleRate;
    const noise = (sec, f) => { const n = S * sec | 0, fade = S * .25 | 0, b = ctx.createBuffer(2, n, S); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c), g = f(), raw = new Float32Array(n + fade); let m = 0; for (let i = 0; i < raw.length; i++) { raw[i] = g(rnd() * 2 - 1); m = Math.max(m, Math.abs(raw[i])); } for (let i = 0; i < n; i++) { const k = i < fade ? i / fade : 1; d[i] = (raw[i] * Math.sqrt(k) + (i < fade ? raw[n + i] * Math.sqrt(1 - k) : 0)) / m; } } return b; }; // ends blended into the start, so the loop has no seam
    const white = noise(3, () => (x) => x), pink = noise(5, () => { let a = 0, b = 0, c = 0; return (x) => { a = .99765 * a + x * .099; b = .963 * b + x * .2965; c = .57 * c + x * 1.0527; return a + b + c + x * .1848; }; }), brown = noise(6, () => { let a = 0; return (x) => (a = a * .996 + x * .06); }); this.buf = { white, pink, brown };
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; to && g.connect(to); return g; }, F = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; }, play = (b, to, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, rnd() * b.duration); return s; };
    const soft = ctx.createDynamicsCompressor(); soft.threshold.value = -14; soft.knee.value = 14; soft.ratio.value = 5; soft.attack.value = .004; soft.release.value = .22; this.out = G(1, ctx.destination); const cap = ctx.createWaveShaper(), curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; curve[i] = Math.abs(x) < .7 ? x : Math.sign(x) * (.7 + .26 * Math.tanh((Math.abs(x) - .7) / .26)); } cap.curve = curve; cap.connect(this.out); soft.connect(cap); this.bus = G(1, F('highpass', 26, .6, soft));
    const ir = ctx.createBuffer(2, S * 1.9 | 0, S); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let y = 0; for (let i = 0; i < d.length; i++) { const t = i / S; y += ((rnd() * 2 - 1) - y) * (.55 * Math.exp(-t * 2.2) + .06); d[i] = y * Math.exp(-t * 3.4) * (t < .012 ? 0 : 1); } } const room = ctx.createConvolver(); room.buffer = ir; room.connect(soft); this.echo = G(0, room); this.bus.connect(this.echo);
    this.g = {}; for (const n of LAYERS) this.g[n] = G(0, this.bus); this.p = {}; const g = this.g;
    // Turbines: a pair, a few cents apart, each a comb of blade harmonics opened up by a low-pass as they spool
    const wave = ctx.createPeriodicWave(new Float32Array(18), Float32Array.from({ length: 18 }, (_, i) => (i ? [0, 1, .55, .62, .30, .34, .18, .26, .12, .10, .16, .07, .06, .09, .04, .03, .05, .02][i] : 0))); const lowNode = F('lowpass', 800, .6, g.turbine); this.p.open = lowNode.frequency; this.osc = [];
    for (const [i, d] of [0, 9, -6].entries()) { const o = ctx.createOscillator(); o.setPeriodicWave(wave); o.detune.value = d; const pan = ctx.createStereoPanner(); pan.pan.value = [0, .45, -.45][i]; o.connect(G(.42, pan)); pan.connect(lowNode); o.start(); this.osc.push(o.frequency); }
    this.whine = [0, 14].map((d) => { const o = ctx.createOscillator(); o.type = 'sine'; o.detune.value = d; o.connect(g.whine); o.start(); return o.frequency; });
    const wob = ctx.createOscillator(); wob.frequency.value = 5.3; wob.connect(G(5, this.osc[1])); wob.connect(G(-4, this.osc[2])); wob.start();
    const air = F('bandpass', 700, .8, g.breath); this.p.breathHz = air.frequency; play(pink, G(2.2, air));
    // Boost: a torn, low roar with a crackle riding on it
    const tear = ctx.createWaveShaper(); tear.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 5)); tear.connect(F('lowpass', 1500, .5, g.boost)); play(brown, G(2.4, tear), 1.6); play(pink, F('bandpass', 2600, .7, G(.55, g.boost)), 1.2);
    const hum = [1, 2.01, 3.02].map((m, i) => { const o = ctx.createOscillator(); o.connect(G([.7, .55, .4][i], g.hum)); o.start(); return [o.frequency, m]; }); this.hum = hum;
    const w1 = F('bandpass', 500, .55, g.wind); this.p.windHz = w1.frequency; play(pink, G(2.6, w1)); play(brown, F('highpass', 60, .3, G(.7, g.wind)), 1.3);
    const d1 = F('bandpass', 350, 1.4, g.desert); this.p.desertHz = d1.frequency; play(pink, G(4, d1), .8); const s1 = F('bandpass', 3000, .5, g.sand); this.p.sandHz = s1.frequency; play(white, G(1.7, s1));
    const t1 = F('lowpass', 600, .7, g.storm); this.p.stormHz = t1.frequency; play(pink, G(1.7, t1), .7); play(brown, G(1.1, t1), .8); play(white, F('highpass', 4200, .4, g.grit), .9);
    this.last = {}; this.voices = 0;
  }
  set(param, v, key, t = .06) { if (Math.abs(v - (this.last[key] ?? 1e9)) < Math.abs(v) * .004 + 1e-6) return; this.last[key] = v; param.setTargetAtTime(v, this.ctx.currentTime, t); }
  follow(m) {
    for (const n of LAYERS) this.set(this.g[n].gain, m[n], n); for (const n in this.p) this.set(this.p[n], m[n], n); this.osc.forEach((f, i) => this.set(f, m.pitch, 'o' + i, .04)); this.whine.forEach((f, i) => this.set(f, m.whineHz * (1 + i * .5), 'w' + i)); this.hum.forEach(([f, k], i) => this.set(f, m.humHz * k, 'h' + i)); this.set(this.echo.gain, m.echo, 'echo', .3);
  }
  env(level, attack, decay, to = this.bus, at = 0) { const t = this.ctx.currentTime + at, g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + attack); g.gain.exponentialRampToValueAtTime(Math.max(1e-5, level * .001), t + attack + decay); g.connect(to); return g; }
  tone(f0, f1, level, decay, at = 0, type = 'sine') { const t = this.ctx.currentTime + at, o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + decay * .6); this.keep(o, decay + .05 + at); o.connect(this.env(level, .003, decay, this.bus, at)); o.start(t); o.stop(t + decay + .05); }
  burst(kind, type, f, q, level, decay, at = 0, attack = .003) { const t = this.ctx.currentTime + at, s = this.ctx.createBufferSource(), b = this.ctx.createBiquadFilter(); s.buffer = this.buf[kind]; b.type = type; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(Math.max(40, f * .45), t + decay); b.Q.value = q; s.connect(b); b.connect(this.env(level, attack, decay, this.bus, at)); this.keep(s, decay + .1 + at); s.start(t, this.rnd() * 2); s.stop(t + decay + attack + .05); }
  keep(n) { this.voices++; n.onended = () => { this.voices--; n.disconnect(); }; }
  ring(what, level, pitch = 1) { for (const [f, a, d] of RING[what]) this.tone(f * pitch * (1 + (this.rnd() - .5) * .03), f * pitch * .985, level * a * .4, d); }
  /** kind: land, scrape, hull, crate, barrel, rock, body, crash, boost. into: m/s. */
  strike(kind, into, { gain = 1, size = .5 } = {}) {
    if (this.voices > 70) return; const f = Math.min(1, into / 24), k = (.25 + .75 * f) * gain; if (k < .02) return;
    if (kind === 'land') { this.tone(88 + 30 * f, 34, .75 * k, .22 + .3 * f); this.burst('pink', 'lowpass', 420 + 900 * f, .5, 1.1 * k, .28 + .5 * f); this.burst('white', 'bandpass', 3200, .4, .28 * k, .35 + .8 * f, .03, .05); if (f > .4) this.ring('hull', .16 * f * gain, .8); }
    else if (kind === 'hull') { this.ring('hull', .55 * k); this.burst('white', 'bandpass', 2400, .8, .5 * k, .09); this.tone(120, 45, .5 * k, .2); }
    else if (kind === 'crate' || kind === 'barrel') { this.ring(kind, .6 * k, .92 + this.rnd() * .16); this.burst('white', 'bandpass', 1500, .7, .30 * k, .06); }
    else if (kind === 'rock') { const p = Math.min(2.2, .42 / Math.max(.12, size)); this.ring('rock', .55 * k, p); this.burst('pink', 'bandpass', 900 * p, .9, .8 * k, .07); if (size > .4) this.tone(95, 42, .5 * k, .16); }
    else if (kind === 'body') { this.tone(76, 40, .5 * k, .13); this.burst('pink', 'lowpass', 520, .6, .7 * k, .14); }
    else if (kind === 'crash') { this.tone(130, 28, .9, .7); this.burst('pink', 'lowpass', 2600, .5, 1.2, .7); this.ring('hull', .7); this.ring('barrel', .4, .71); for (let i = 0; i < 7; i++) this.burst('white', 'bandpass', 1400 + this.rnd() * 3600, 3, .35 * (1 - i / 9), .06 + this.rnd() * .08, .05 + i * .07 + this.rnd() * .06); }
    else if (kind === 'pay') [523, 659, 784, 1047].forEach((f, i) => { this.tone(f, f * .998, .16, .5, i * .075, 'triangle'); this.tone(f * 2.01, f * 2, .05, .3, i * .075); });
    else if (kind === 'fit') { this.ring('hull', .3, 1.5); this.burst('white', 'bandpass', 3000, 2, .3, .05); this.burst('white', 'bandpass', 2200, 2, .3, .05, .13); this.tone(392, 390, .12, .3, .2, 'triangle'); }
    else if (kind === 'take') { this.ring('crate', .4); this.burst('pink', 'bandpass', 700, .8, .3, .08); }
    else if (kind === 'boost') { this.tone(150, 42, .45 * gain, .35); this.burst('pink', 'bandpass', 900, .5, .7 * gain, .5, 0, .03); }
  }
  silence(on, t = .08) { this.out.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, t); }
}
