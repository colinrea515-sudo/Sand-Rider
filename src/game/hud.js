const $ = (s) => document.querySelector(s);
export class Hud {
  constructor() { this.t = 0; this.best = 0; this.noteT = 0; }
  progress(f) { $('#bar').style.transform = `scaleX(${Math.min(1, f)})`; }
  ready(restored) { $('#load').hidden = true; $('#start').hidden = false; $('#start').textContent = restored ? 'Keep riding' : 'Ride'; $('#start').focus(); }
  start(touch) { document.body.dataset.state = 'ride'; if (touch) document.body.classList.add('touch'); }
  pause(on) { document.body.dataset.state = on ? 'pause' : 'ride'; if (on) { $('#start').textContent = 'Keep riding'; $('#start').focus(); } }
  toggle() { document.body.classList.toggle('bare'); }
  fail(m) { document.body.dataset.state = 'fail'; $('#load').hidden = true; $('#start').hidden = true; $('#error').textContent = m; $('#error').hidden = false; }
  note(m, t = 1.8) { $('#note').textContent = m; $('#note').classList.add('show'); this.noteT = t; }
  jump(e) { const r = Math.round(e.top), best = r > this.best && r > 5; if (best) this.best = r; const how = e.into < 9 ? 'Clean landing' : e.into < 20 ? 'Hard landing' : 'Heavy impact'; this.note(`${how}. ${r} m off the ground, ${Math.round(e.distance)} m across, ${e.airTime.toFixed(1)} s${best && this.best > r - 1 ? '. Best height yet' : ''}`); this.noteT = 4; }
  update(dt, s, trim) {
    if (this.noteT > 0 && (this.noteT -= dt) <= 0) $('#note').classList.remove('show'); if ((this.t += dt) < .07) return; this.t = 0;
    $('#speed').textContent = Math.round(s.speed * 3.6); $('#energy').style.transform = `scaleX(${s.energy})`; $('#energy').classList.toggle('spent', !!s.spent);
    const air = s.airTime > .4; $('#alt').textContent = air ? `${Math.round(s.clearance)} m above ground` : `Hover ${s.hoverH.toFixed(1)} m`; $('#alt').classList.toggle('air', air);
  }
}
