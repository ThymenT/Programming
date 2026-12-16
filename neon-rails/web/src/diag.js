// Boot breadcrumbs: main.js points this at a crash-proof native flag, so if the app dies
// we know which step it was on.
let sink = () => {};
export function setStageSink(fn) { sink = fn; }
export function stage(name) { try { sink(name); } catch (e) { /* ignore */ } }
