// Keyboard, mouse, gamepad and touch, folded into one control state.
import { idle } from '../physics/speeder.js';
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyZ', 'KeyX', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight']);
export class Input {
  constructor(el, { onLook, onKey }) {
    this.k = new Set(); this.state = idle(); this.trim = 0; this.stick = { x: 0, y: 0 }; this.touch = {}; this.onKey = onKey; this.pads = {}; this.enabled = false;
    addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (this.enabled && GAME_KEYS.has(e.code)) e.preventDefault(); if (!e.repeat) { this.k.add(e.code); onKey(e.code); } });
    addEventListener('keyup', (e) => this.k.delete(e.code)); addEventListener('blur', () => this.k.clear());
    let drag = null; el.addEventListener('pointerdown', (e) => { drag = e.pointerId; el.setPointerCapture(e.pointerId); this.last = [e.clientX, e.clientY]; }); el.addEventListener('pointermove', (e) => { if (e.pointerId !== drag) return; onLook((e.clientX - this.last[0]) * .005, (e.clientY - this.last[1]) * .004); this.last = [e.clientX, e.clientY]; }); for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, () => (drag = null));
  }
  bindTouch(root) {
    const st = root.querySelector('#stick'), nub = st.firstElementChild; let id = null; const move = (e) => { if (e.pointerId !== id) return; const r = st.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.stick = { x, y }; nub.style.transform = `translate(${x * R * .6}px,${y * R * .6}px)`; };
    st.addEventListener('pointerdown', (e) => { id = e.pointerId; st.setPointerCapture(id); move(e); }); st.addEventListener('pointermove', move); for (const n of ['pointerup', 'pointercancel']) st.addEventListener(n, () => { id = null; this.stick = { x: 0, y: 0 }; nub.style.transform = ''; });
    for (const b of root.querySelectorAll('[data-hold]')) { const n = b.dataset.hold; b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); this.touch[n] = 1; b.classList.add('on'); }); for (const ev of ['pointerup', 'pointercancel']) b.addEventListener(ev, () => { this.touch[n] = 0; b.classList.remove('on'); }); }
  }
  read(dt, airborne) {
    const k = this.k, h = (...c) => (c.some((x) => k.has(x)) ? 1 : 0), s = this.state, T = this.touch, dz = (v) => (Math.abs(v) < .12 ? 0 : (v - Math.sign(v) * .12) / .88);
    s.throttle = Math.max(h('KeyW'), T.go || 0); s.brake = Math.max(h('KeyS'), T.stop || 0); s.steer = h('KeyD') - h('KeyA') + dz(this.stick.x); s.pitch = h('ArrowUp') - h('ArrowDown'); s.roll = h('ArrowRight', 'KeyE') - h('ArrowLeft', 'KeyQ'); s.boost = !!(h('ShiftLeft', 'ShiftRight') || T.boost); s.flare = !!(h('Space') || T.flare);
    if (!airborne) s.steer += h('ArrowRight') - h('ArrowLeft'); else if (this.stick.y) s.pitch -= dz(this.stick.y);
    if (s.boost && T.boost) s.throttle = 1;
    const g = navigator.getGamepads?.()?.[0] || null; 
    if (g) { const b = (i) => g.buttons[i]?.value || 0; s.throttle = Math.max(s.throttle, b(7)); s.brake = Math.max(s.brake, b(6)); s.steer += dz(g.axes[0] || 0); if (airborne) { s.pitch -= dz(g.axes[1] || 0); s.roll += b(5) - b(4); } s.boost ||= b(0) > .5; s.flare ||= b(1) > .5; this.lookPad = [dz(g.axes[2] || 0) * dt * 2.6, dz(g.axes[3] || 0) * dt * 1.8]; for (const [i, c] of [[0, 'PadA'], [1, 'PadB'], [12, 'PadUp'], [13, 'PadDown'], [2, 'KeyF'], [3, 'KeyC'], [8, 'KeyR'], [9, 'Escape']]) { if (b(i) > .5 && !this.pads[i]) this.onKey(c); this.pads[i] = b(i) > .5; } } else this.lookPad = null;
    this.trim = Math.max(-.4, Math.min(1.05, this.trim + (h('KeyX') - h('KeyZ')) * dt * .8)); s.hoverTrim = this.trim;
    for (const n of ['steer', 'pitch', 'roll']) s[n] = Math.max(-1, Math.min(1, s[n])); return s;
  }
}
