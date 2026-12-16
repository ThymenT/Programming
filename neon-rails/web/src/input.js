// Swipe + tap + keyboard input.
// - Swipes fire mid-gesture as soon as the finger passes a distance threshold OR flicks fast enough.
// - Several swipes can be chained without lifting the finger (zig-zag dodges).
// - Uses coalesced pointer samples so fast flicks are detected on the earliest possible frame.
// opts(): { doubleTap: double-tap rides the Hover Deck, tapZones: taps steer instead (see main.js) }
export function bindInput(target, onAction, isButton, sensitivity = () => 1, opts = () => ({})) {
  const pointers = new Map();
  let lastTap = 0, lastX = 0, lastY = 0;
  const base = () => Math.min(window.innerWidth, window.innerHeight);
  const threshold = () => Math.max(12, base() * 0.042 / sensitivity());

  target.addEventListener('pointerdown', (e) => {
    const onButton = isButton(e.target);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY, t: performance.now(), lt: performance.now(), used: false, last: null, onButton, el: e.target });
  });

  const detect = (p, x, y, t) => {
    const dx = x - p.x, dy = y - p.y;
    const dist = Math.hypot(dx, dy);
    const dt = Math.max(1, t - p.lt);
    const th = threshold();
    // a quick flick fires a bit earlier than a slow drag
    const fast = dist / dt > 0.9 && dist > th * 0.55;
    if (dist < th && !fast) return false;
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    // One long drag = one swipe. Chaining works only by changing direction (zig-zag);
    // while the finger keeps going the same way we just follow it, so a reversal is measured from the turn.
    if (dir === p.last) { p.x = x; p.y = y; p.lt = t; return false; }
    p.used = true;
    p.last = dir;
    p.x = x; p.y = y; p.lt = t;
    // how clearly sideways the gesture was (menus use it so angled scrolling doesn't close a panel)
    const ratio = Math.abs(dx) / Math.max(1, Math.abs(dy));
    onAction(dir, { el: p.el, onButton: p.onButton, ratio });
    return true;
  };

  target.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const samples = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    if (samples && samples.length) {
      for (const s of samples) detect(p, s.clientX, s.clientY, s.timeStamp || performance.now());
    } else detect(p, e.clientX, e.clientY, performance.now());
  });

  const end = (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    if (p.used || e.type === 'pointercancel' || p.onButton) return;
    const now = performance.now();
    if (now - p.t > 350 || Math.hypot(e.clientX - p.ox, e.clientY - p.oy) > threshold()) return;
    const o = opts();
    // a double tap has to land in roughly the same spot, so two quick taps across the screen
    // don't spend a Hover Deck; in tap-zone mode taps steer, so the deck is the button only
    const near = Math.hypot(e.clientX - lastX, e.clientY - lastY) < 70;
    if (o.doubleTap !== false && !o.tapZones && now - lastTap < 320 && near) { lastTap = 0; onAction('hover', { el: p.el }); }
    else { lastTap = now; lastX = e.clientX; lastY = e.clientY; onAction('tap', { el: p.el, x: e.clientX }); }
  };
  target.addEventListener('pointerup', end);
  target.addEventListener('pointercancel', end);

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const t = e.target;
    if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT')) return; // typing, not playing
    const map = {
      ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
      ArrowUp: 'up', KeyW: 'up', Space: 'up', ArrowDown: 'down', KeyS: 'down',
      KeyH: 'hover', KeyE: 'ability', Enter: 'tap', KeyP: 'pause', Escape: 'pause',
    };
    const a = map[e.code];
    if (a) { e.preventDefault(); onAction(a, { el: null, key: true }); }
  });
}
