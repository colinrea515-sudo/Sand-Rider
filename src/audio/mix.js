// What should be heard, from what the bike and the weather are doing. Pure numbers, no audio code.
const c01 = (x) => Math.max(0, Math.min(1, x)), mixf = (a, b, t) => a + (b - a) * c01(t);
export class Mix {
  constructor() { this.spool = .12; this.t = 0; this.o = {}; }
  /** s: power, boost, speed, load (N), clearance, airTime, slip (m/s sideways), storm 0..1, shelter 0..1, rock 0..1, salt 0..1, away (m from bike to listener), aboard, dead */
  update(dt, s) {
    this.t += dt; const want = s.dead ? 0 : .13 + .72 * s.power + (s.boost ? .22 : 0) + Math.min(.10, s.speed * .0009), rate = want > this.spool ? 1.9 : s.dead ? .75 : 1.1; this.spool += (want - this.spool) * (1 - Math.exp(-rate * dt)); // turbines have weight: they wind up and run down
    const o = this.o, k = this.spool, v = s.speed, near = 1 / (1 + (s.away / 9) ** 2), low = c01(1 - s.clearance / 5), out = 1 - s.shelter, gust = .62 + .25 * Math.sin(this.t * .37) + .16 * Math.sin(this.t * .91 + 1.3);
    o.pitch = 62 * 2 ** (k * 2.35); o.turbine = (.02 + .20 * k ** 1.25) * near; o.whine = .018 * k * k * near * (s.aboard ? 1.3 : 1); o.whineHz = 1150 * 2 ** (k * 1.7); o.breath = (.015 + .16 * k * k) * near; o.breathHz = 320 + 1500 * k; o.open = 700 + 5200 * k * k;
    o.boost = (s.boost && !s.dead ? .34 : 0) * near; o.hum = (s.dead ? 0 : .016 + .042 * Math.min(2.5, s.load / 3335) * low) * near; o.humHz = 43 + 9 * Math.min(3, s.load / 3335) + v * .05;
    const w = c01(v / 125); o.wind = .34 * w ** 1.6 * (s.airTime > .3 ? 1.12 : 1) * (s.aboard ? 1.25 : 1); o.windHz = 260 + 1250 * w; o.desert = (.030 + .022 * gust) * (1 - s.storm) * mixf(1, .25, s.shelter); o.desertHz = 240 + 190 * gust;
    o.sand = (.12 * c01(v / 70) + .10 * c01(s.slip / 14)) * low * mixf(1, .35, Math.max(s.rock, s.salt)) * near; o.sandHz = 2300 + 1500 * c01(v / 90) + 900 * s.salt;
    o.storm = .42 * s.storm * mixf(1, .16, s.shelter) * (.8 + .25 * gust); o.stormHz = mixf(520 + 300 * gust, 170, s.shelter); o.grit = .085 * s.storm * out; o.echo = .55 * s.shelter; return o;
  }
}
