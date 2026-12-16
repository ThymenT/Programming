// Spring-based UI motion: a damped spring per animated value instead of fixed CSS curves, so panels,
// toasts and rewards settle with a little overshoot and react to being interrupted.
// Respects Reduce Motion (body.reduce-motion): values jump straight to the end.
const running = new Set();
let raf = 0;

function tick(now) {
  raf = 0;
  for (const a of running) {
    const dt = Math.min(0.033, (now - a.last) / 1000);
    a.last = now;
    let done = true;
    for (let i = 0; i < a.x.length; i++) {
      // semi-implicit Euler on x'' = -k (x - target) - c x'
      a.v[i] += (-a.k * (a.x[i] - a.to[i]) - a.c * a.v[i]) * dt;
      a.x[i] += a.v[i] * dt;
      if (Math.abs(a.x[i] - a.to[i]) > a.eps[i] || Math.abs(a.v[i]) > a.eps[i] * 10) done = false;
    }
    if (done) a.x = a.to.slice();
    a.apply(a.x);
    if (done) { running.delete(a); if (a.end) a.end(); }
  }
  if (running.size) raf = requestAnimationFrame(tick);
}

const calm = () => document.body.classList.contains('reduce-motion');

// animate the numbers in `from` to `to`, calling apply(values) each frame
export function spring(from, to, apply, { k = 260, c = 20, end = null, eps = null } = {}) {
  if (calm()) { apply(to.slice()); if (end) end(); return null; }
  const a = { x: from.slice(), v: from.map(() => 0), to: to.slice(), k, c, apply, end, last: performance.now(), eps: eps || to.map((t, i) => Math.max(0.001, Math.abs(t - from[i]) * 0.002)) };
  running.add(a);
  apply(a.x);
  if (!raf) raf = requestAnimationFrame(tick);
  return a;
}

export function stop(a) { if (a) running.delete(a); }

// common moves: an element pops in (scale + rise), or slides up into place
export function popIn(el, { scale = 0.6, y = 16, k = 320, c = 18 } = {}) {
  return spring([scale, y, 0], [1, 0, 1], ([s, ty, o]) => { el.style.transform = `translateY(${ty}px) scale(${s})`; el.style.opacity = Math.max(0, Math.min(1, o)); }, { k, c, end: () => { el.style.transform = ''; el.style.opacity = ''; } });
}
export function slideUp(el, { y = 46, k = 240, c = 22 } = {}) {
  return spring([y, 0], [0, 1], ([ty, o]) => { el.style.transform = `translateY(${ty}px)`; el.style.opacity = Math.max(0, Math.min(1, o * 1.4)); }, { k, c, end: () => { el.style.transform = ''; el.style.opacity = ''; } });
}
// a number ticking from a to b (e.g. a coin counter after a reward)
export function countTo(el, a, b, { k = 90, c = 19, fmt = (n) => Math.round(n).toLocaleString() } = {}) {
  return spring([a], [b], ([n]) => { el.textContent = fmt(n); }, { k, c, eps: [0.5] });
}
