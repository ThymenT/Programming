// Local play log: how runs end and where the game hitches. Kept on the phone only (localStorage);
// Settings → Play log copies it as plain text, so it can be pasted into a chat. Nothing is sent.
const KEY = 'nr.playlog';
const MAX_RUNS = 40;

let data = null;
function load() {
  if (data) return data;
  try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { data = null; }
  if (!data || typeof data !== 'object' || !Array.isArray(data.runs)) data = { runs: [], sessions: 0 };
  return data;
}
function persist() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* ignore */ } }

export function logSession() { load().sessions++; persist(); }

// one run in progress: long frames are counted per district
let cur = null;
export function runStarted(mode, char) {
  cur = { mode, char, t0: Date.now(), hitch: 0, worst: 0, worstAt: '', frames: 0, slow: 0 };
}

// called every frame while running; ms = logic + draw time of the frame, dt = the frame's real step
export function frameTime(ms, dt, where) {
  if (!cur) return;
  cur.frames++;
  if (dt > 1 / 40) cur.slow++;
  if (ms > 50 || dt > 0.07) {
    cur.hitch++;
    const w = Math.max(ms, dt * 1000);
    if (w > cur.worst) { cur.worst = Math.round(w); cur.worstAt = where; }
  }
}

export function runEnded(r) {
  if (!cur) return;
  const d = load();
  d.runs.push({
    at: new Date().toISOString().slice(5, 16).replace('T', ' '),
    mode: cur.mode, char: cur.char,
    sec: Math.round((Date.now() - cur.t0) / 1000),
    dist: Math.round(r.dist || 0), score: Math.round(r.score || 0),
    cause: r.cause || '', where: r.where || '',
    hitch: cur.hitch, worst: cur.worst, worstAt: cur.worstAt,
    slowPct: cur.frames ? Math.round((cur.slow / cur.frames) * 100) : 0,
  });
  if (d.runs.length > MAX_RUNS) d.runs.splice(0, d.runs.length - MAX_RUNS);
  cur = null;
  persist();
}

export function summary() {
  const d = load(), n = d.runs.length;
  if (!n) return 'No runs logged yet.';
  const hitches = d.runs.reduce((s, r) => s + r.hitch, 0);
  const avg = Math.round(d.runs.reduce((s, r) => s + r.sec, 0) / n);
  return `${n} runs · ${avg} s on average · ${hitches} hitches`;
}

export function asText(build, extra = '') {
  const d = load();
  const lines = [`Neon Rails play log · version ${build} · ${d.sessions} sessions`, extra].filter(Boolean);
  // what ends runs most
  const causes = {};
  for (const r of d.runs) if (r.cause) causes[r.cause] = (causes[r.cause] || 0) + 1;
  const top = Object.entries(causes).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ');
  if (top) lines.push('Ended by: ' + top);
  for (const r of d.runs) {
    lines.push(`${r.at} ${r.mode} ${r.char} ${r.sec}s ${r.dist}m ${r.score}pts ${r.cause}${r.where ? ' @' + r.where : ''}` +
      ` | hitches ${r.hitch}${r.worst ? ` worst ${r.worst}ms @${r.worstAt}` : ''} slow ${r.slowPct}%`);
  }
  return lines.join('\n');
}

export function clearLog() { data = { runs: [], sessions: 0 }; persist(); }
