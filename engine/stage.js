// stage.js - reads STORY (story.js) and TIMING (timing.js) and draws any moment t of the video in either shape.
const Q = new URLSearchParams(location.search), WIDE = Q.get('shape') === 'wide', W = WIDE ? 1920 : 1080, H = WIDE ? 1080 : 1920;
const cv = document.getElementById('stage'); cv.width = W; cv.height = H; c = cv.getContext('2d');
const OUT = ['yard', 'village', 'field', 'river', 'street', 'bazaar', 'roof', 'mosque', 'graveyard', 'school', 'station'];
const SEATS = { chair: 118, stool: 90, bench: 112, sofa: 118, bed: 132, cot: 112, rickshaw: 118 };
const PROBLEMS = []; const oops = (i, m) => { const s = `row ${i + 1}: ${m}`; if (!PROBLEMS.includes(s)) PROBLEMS.push(s); };
const norm = w => String(w).normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]/gu, '').toLowerCase();
let ROWS = [], DUR = 0;
// ---------- timeline: rows inherit the place, props and people of the row before unless they name a new `set`
function build() {
  Object.entries(STORY.cast).forEach(([k, d]) => STORY.cast[k] = makePerson(k, d, STORY.seed || 1));
  const T = window.TIMING; let clock = 0, prev = null;
  ROWS = STORY.rows.map((r, i) => {
    const n = Math.max(1.4, r.say.length / 14), tm = T ? T.rows[i] : { s: clock, e: clock + n }; clock += n;
    const fresh = !!r.set || !prev, R = { ...r, i, s: tm.s, e: tm.e, fresh };
    R.words = T ? T.words.filter(w => w[3] === i) : r.say.split(/\s+/).map((w, k, a) => [w, tm.s + (tm.e - tm.s) * k / a.length, tm.s + (tm.e - tm.s) * (k + 1) / a.length, i]);
    if (!fresh) { for (const k of ['set', 'time', 'look', 'scroll', 'seed', 'place']) if (R[k] == null) R[k] = prev[k]; R.look = { ...prev.look, ...r.look }; }
    const gone = [].concat(r.gone || []), old = fresh ? [] : prev.people.filter(p => !gone.includes(p.who)).map(p => { const q = { ...p, ...(p.then || []).reduce((a, b) => ({ ...a, ...b }), {}) }; if (q.to != null) { q.x = q.to; } for (const k of ['to', 'enter', 'on', 'dur', 'then', 'say', 'exit', 'run']) delete q[k]; return q; }).filter(q => !(prev.people.find(z => z.who === q.who) || {}).exit);
    const names = (r.people || []).map(p => p.who); new Set(names).size < names.length && oops(i, 'the same person is listed twice');
    R.people = [...old.map(q => { const n = (r.people || []).find(p => p.who === q.who); return n ? { ...q, ...n } : q; }), ...(r.people || []).filter(p => !old.some(q => q.who === p.who))];
    R.props = fresh || r.clearProps ? r.props || [] : [...prev.props.filter(p => !gone.includes(p.id || p.p)).map(p => { const q = { ...p }; if (q.to != null) q.x = q.to; delete q.to; delete q.on; delete q.enter; return q; }), ...(r.props || [])];
    R.key = fresh ? (r.place || `${r.set}-${i}`) : prev.key; R.sd = r.seed ?? (STORY.seed || 1) * 7 + strSeed(R.key); if (!fresh) R.sd = r.seed ?? prev.sd;
    R.first = fresh ? i : prev.first; prev = R; return R;
  });
  ROWS.forEach((R, i) => { R.end = ROWS[i + 1] ? ROWS[i + 1].s : (T ? T.dur : R.e + .6); if (i === 0) R.s = 0; });
  DUR = ROWS[ROWS.length - 1].end;
}
// seconds (absolute) of a cue inside a row: a spoken word, "word#2" for its second time, or a number of seconds
function cue(R, on, quiet) {
  if (on == null) return R.s; if (typeof on === 'number') return R.s + on;
  const [w, n] = on.split('#'), parts = w.split(/\s+/).map(norm), hit = R.words.filter((_, k) => parts.every((q, j) => R.words[k + j] && (j ? norm(R.words[k + j][0]).startsWith(q) : norm(R.words[k + j][0]).startsWith(q))))[(n || 1) - 1];
  if (!hit) { if (!quiet) oops(R.i, `the word "${on}" is not in this row's text`); return R.s + (R.end - R.s) * .3; } return hit[1];
}
const talking = (R, t) => R.by && R.words.some(w => t >= w[1] - .05 && t <= w[2] + .07);
const half = () => W / 2 / (WIDE ? 1.05 : 1.15);
// where a person / prop is at t -> {...o, x, walk}
function moved(R, o, t, isPerson) {
  let x0 = o.x || 0, x1 = x0, at0 = cue(R, o.on), speed = o.run ? 620 : o.speed || (isPerson ? 300 : 520); const off = half() + (isPerson ? 170 : 750);
  if (o.enter) x0 = o.enter === 'left' ? -off + Math.min(0, x1) : off + Math.max(0, x1); else if (o.exit) { x1 = o.exit === 'left' ? -off : off; } else if (o.to != null) x1 = o.to; else return { ...o, vx: 0 };
  const dist = Math.abs(x1 - x0), dur = o.dur || Math.min(dist / speed, Math.max(.6, (R.end - at0) * (o.exit ? 1 : .82))), k = clamp((t - at0) / dur), x = mixN(x0, x1, k), on = k > 0 && k < 1, A = isPerson ? (AGES[(STORY.cast[o.who] || {}).age] || AGES.adult).s * (o.s || 1) : 1, dir = Math.sign(x1 - x0);
  return { ...o, x, vx: on ? dir : 0, walk: on && isPerson && o.pose !== 'sit' ? Math.abs(x - x0) / ((o.run ? 310 : 200) * A) * TAU : null, rolled: (x - x0) / 60, hidden: !!o.enter && k <= 0, face: isPerson && (on || (o.exit && k >= 1)) ? dir : o.face, carryFace: dir };
}
function peopleAt(R, t) {
  const L = R.people.map(o0 => { let o = { ...o0 }; for (const th of o0.then || []) if (t >= cue(R, th.on)) { const { on, ...x } = th; Object.assign(o, x); } const m = moved(R, o, t, true); if (o.show != null && t < cue(R, o.show)) m.hidden = true; if (o.hide != null && t >= cue(R, o.hide)) m.hidden = true; if (o.walk === true && (m.walk == null || m.walk === true)) m.walk = (t - ROWS[R.first].s) * (o.run ? 12 : 7.4); if (o.walk === false) m.walk = null; if (o.sitOn) { m.pose = 'sit'; m.seat = m.seat || SEATS[o.sitOn] || 112; } m.talk = R.by === o.who && talking(R, t); return m; }).filter(o => !o.hidden && STORY.cast[o.who]);
  const sp = L.find(o => o.who === R.by);
  for (const o of L) { const others = L.filter(q => q !== o), tgt = (typeof o.lookAt === 'string' ? others.find(q => q.who === o.lookAt) : null) || (o !== sp && sp) || others.sort((a, b) => Math.abs(a.x - o.x) - Math.abs(b.x - o.x))[0]; if (o.face == null) o.face = tgt ? (tgt.x >= o.x ? 1 : -1) : 1; if (Array.isArray(o.lookAt)) o.look = [o.lookAt[0] * o.face, o.lookAt[1]]; else if (tgt && !o.vx) { const ha = headY(o), hb = headY(tgt); o.look = [Math.sign(tgt.x - o.x) * o.face, clamp((hb - ha) / 260, -1, 1)]; } else o.look = [.8, 0]; }
  return L;
}
const sc = o => (AGES[STORY.cast[o.who].age] || AGES.adult).s * (o.s || 1) * (STORY.cast[o.who].tall || 1);
const headY = o => (o.y || 0) - (o.pose === 'lie' ? 70 : o.pose === 'floor' ? 254 : o.pose === 'sit' ? 242 + (o.seat || 118) / sc(o) : 436) * sc(o);
// ---------- camera: frames whole bodies, never half a neighbour, with room above for bubbles
function frameOf(R, t) {
  const L = peopleAt(R, t).map(o => ({ ...o, x: o.exit ? (R.people.find(p => p.who === o.who).x || 0) : o.to != null ? o.to : R.people.find(p => p.who === o.who).x || 0 })), q = WIDE && R.camWide != null ? R.camWide : R.cam, obj = q && typeof q === 'object' && !Array.isArray(q) ? q : {};
  let want = typeof q === 'string' && q !== 'wide' ? [q] : Array.isArray(q) ? q : obj.on ? [].concat(obj.on) : q === 'wide' || obj.x != null ? null : R.by ? [R.by] : null;
  if (want && !L.some(o => want.includes(o.who))) want = null;
  const span = o => { const s = sc(o), h = (o.pose === 'lie' ? 265 : o.pose === 'sit' ? 118 : o.item === 'umbrella' ? 235 : 108) * s, e = R.people.find(p => p.who === o.who), xs = e.to != null && !want ? [e.x || 0, e.to] : [o.x]; return [Math.min(...xs) - h, Math.max(...xs) + h]; };
  let pick_ = want ? L.filter(o => want.includes(o.who)) : L, l = -230, r = 230, base = 0, top = -500;
  if (pick_.length) { l = Math.min(...pick_.map(o => span(o)[0])); r = Math.max(...pick_.map(o => span(o)[1])); base = Math.max(...pick_.map(o => o.y || 0)); top = Math.min(...pick_.map(o => headY(o) - 75 * sc(o))); }
  if (obj.fit) { l = Math.min(l, obj.fit[0]); r = Math.max(r, obj.fit[1]); } const card = R.set === 'card';
  const zmax = WIDE ? (want ? 1.5 : 1.22) : (want ? 1.92 : 1.5), zmin = WIDE ? .6 : .74, fill = WIDE ? .78 : .9, calc = () => clamp(W * fill / (r - l), zmin, zmax); let z = calc();
  for (let n = 0; n < 4 && want; n++) { const cx = (l + r) / 2, hw = W / 2 / z; let ch = false; for (const o of L) { const [a, b] = span(o); if (b > cx - hw && a < cx + hw && (a < cx - hw + 6 || b > cx + hw - 6)) { const nl = Math.min(l, a), nr = Math.max(r, b); if (nl < l - 1 || nr > r + 1) { l = nl; r = nr; ch = true; } } } if (!ch) break; z = calc(); }
  if (card && !L.length) { z = WIDE ? 1.15 : 1.35; return { x: obj.x || 0, y: obj.y ?? -300, z: z * (obj.z || 1) }; }
  z *= obj.z || 1; z = Math.min(z, (H * (WIDE ? .8 : .72)) / Math.max(160, base - top + 60)); const x = obj.x ?? (l + r) / 2, hgt = (base - top) * z, feet = WIDE ? Math.min(H * .9, H * .58 + hgt / 2) : Math.min(H * .84, H * .57 + hgt / 2);
  return { x, y: obj.y ?? base - (feet - H / 2) / z, z };
}
function camera(R, t) {
  const goal = (R, t) => { const f = frameOf(R, R.s + .01), n = R.i % 2 ? 1 : -1, k = (t - R.s) / Math.max(1, R.end - R.s), d = R.still ? 0 : .035 * n * (k - .5); return { ...f, z: f.z * (1 + d) }; };
  const b = goal(R, t), P = ROWS[R.i - 1]; if (R.fresh || !P) return b; const a = goal(P, P.end), k = ease((t - R.s) / Math.min(1.25, R.end - R.s)); return { x: mixN(a.x, b.x, k), y: mixN(a.y, b.y, k), z: a.z * Math.pow(b.z / a.z, k) };
}
// ---------- speech bubbles: drawn on the screen (always the same reading size), placed where no head is covered
function wrapText(txt, max, size) { c.font = `700 ${size}px ${FONT}`; const out = []; let line = ''; for (const w of txt.split(/\s+/)) { const n = line ? line + ' ' + w : w; if (c.measureText(n).width > max && line) { out.push(line); line = w; } else line = n; } out.push(line); return out; }
function bubble(R, b, t, heads, cam) {
  const who = b.who || R.by, s0 = cue(R, b.on), s1 = b.off != null ? cue(R, b.off) : Math.min(R.end, s0 + (b.hold || 60)); if (t < s0 || t >= s1) return; const hd = heads.find(h => h.who === who); if (!hd) { oops(R.i, `bubble for "${who}", who is not on screen`); return; }
  const size = (WIDE ? 50 : 58) * (b.size || 1), L = wrapText(b.t, WIDE ? 520 : 500, size), lh = size * 1.22, bw = Math.max(...L.map(x => c.measureText(x).width)) + 64, bh = L.length * lh + 42, m = 34, topSafe = WIDE ? 40 : 170;
  const k = pop((t - s0) / .28) * (s1 - t < .12 && s1 < R.end ? (s1 - t) / .12 : 1), tries = []; for (const dy of b.think ? [64, 110, 170, 240] : [26, 70, 130, 210]) for (const dx of [0, .42, -.42, .75, -.75]) tries.push([hd.x + dx * bw, hd.top - dy - bh / 2]); for (const q of [1, -1]) tries.push([hd.x + q * (hd.r + bw / 2 + 34), hd.y - 20]);
  const fit = ([x, y]) => [clamp(x, m + bw / 2, W - m - bw / 2), clamp(y, topSafe + bh / 2, H - 300)], clear = ([x, y]) => heads.every(h => x + bw / 2 < h.x - h.r - 4 || x - bw / 2 > h.x + h.r + 4 || y + bh / 2 < h.top + 2 || y - bh / 2 > h.y + h.r); const P = tries.map(fit), g = P.find(clear); if (!g) oops(R.i, `bubble "${b.t}" covers a head: shorten it or use a wider cam`); const [x, y] = g || P[0];
  const col = b.think ? '#8f89a8' : mix(STORY.cast[who].topCol, INK, .3), fill = b.shout ? '#ffe9b8' : '#ffffff'; c.save(); c.translate(hd.x * .25 + x * .75, y + bh / 2); c.scale(k, k); c.translate(-(hd.x * .25 + x * .75), -(y + bh / 2));
  const side = y + bh / 2 > hd.top + 12, tx = clamp(hd.x, x - bw / 2 + 44, x + bw / 2 - 44), tipx = side ? (x > hd.x ? x - bw / 2 - 30 : x + bw / 2 + 30) : mixN(tx, hd.x, .6), tipy = side ? hd.y + 8 : Math.min(hd.top - 4, y + bh / 2 + 44);
  if (b.think) { for (const [q, rr] of [[.35, 13], [.75, 8]]) oval(mixN(tx, hd.x, q), mixN(y + bh / 2 + 8, hd.top, q), rr, rr, fill, 5, col); box(x - bw / 2, y - bh / 2, bw, bh, bh / 2, fill, 6, col); } else { const tail = () => { if (side) { const ex = x > hd.x ? x - bw / 2 : x + bw / 2; c.moveTo(ex, y - 18); c.lineTo(tipx, tipy); c.lineTo(ex, y + 18); } else { c.moveTo(tx - 20, y + bh / 2 - 3); c.quadraticCurveTo(tx - 4, y + bh / 2 + 16, tipx, tipy); c.quadraticCurveTo(tx + 14, y + bh / 2 + 14, tx + 20, y + bh / 2 - 3); } }; shape(tail, fill, 6, col); box(x - bw / 2, y - bh / 2, bw, bh, 26, fill, 6, col); c.beginPath(); tail(); c.fillStyle = fill; c.fill(); }
  L.forEach((s, i) => words(s, x, y + (i - (L.length - 1) / 2) * lh, size, INK)); c.restore(); if (b.t.length > 30) oops(R.i, `bubble "${b.t}" is long: keep 1-4 words`); if (L.length > 2) oops(R.i, `bubble "${b.t}" has more than 2 lines`);
}
const ctxOf = (R, t) => ({ ...(R.look || {}), time: R.time || 'day', seed: R.sd, key: R.key, scroll: R.scroll ? (t - ROWS[R.first].s) * (R.scroll === true ? 250 : R.scroll) : R.look?.scroll });
function drawRow(R, t) {
  const cam = camera(R, t), sh = (R.fx || []).filter(f => f.fx === 'shake').reduce((a, f) => { const q = t - cue(R, f.on); return a + (q > 0 && q < .45 ? (1 - q / .45) * (f.k || 14) : 0); }, 0), v = { l: cam.x - W / 2 / cam.z, r: cam.x + W / 2 / cam.z, t: cam.y - H / 2 / cam.z, b: cam.y + H / 2 / cam.z };
  c.save(); c.translate(W / 2 + Math.sin(t * 71) * sh, H / 2 + Math.cos(t * 83) * sh); c.scale(cam.z, cam.z); c.translate(-cam.x, -cam.y); const pad = { l: v.l - 30, r: v.r + 30, t: v.t - 30, b: v.b + 30 }, q = ctxOf(R, t);
  if (!SETS[R.set]) { oops(R.i, `no set called "${R.set}"`); c.fillStyle = '#ccc'; c.fillRect(v.l, v.t, 5000, 5000); } else SETS[R.set](pad, q, t);
  const night = { night: 'rgba(26,24,88,.40)', evening: 'rgba(190,80,60,.13)', rain: 'rgba(60,80,110,.20)', morning: 'rgba(255,190,110,.10)' }[q.time], outdoors = OUT.includes(R.set) || R.outdoors; if (night && outdoors) { c.fillStyle = night; c.fillRect(pad.l, pad.t, pad.r - pad.l, pad.b - pad.t); } else if (q.time === 'night' && R.set !== 'card') { c.fillStyle = q.dark ? 'rgba(26,24,88,.42)' : 'rgba(26,24,88,.16)'; c.fillRect(pad.l, pad.t, pad.r - pad.l, pad.b - pad.t); }
  const L = peopleAt(R, t), drawProp = p0 => { const p = moved(R, p0, t, false); if (p.hidden || (p.show != null && t < cue(R, p.show)) || (p.hide != null && t >= cue(R, p.hide))) return; const f = PROPS[p.p]; if (!f) return oops(R.i, `no prop called "${p.p}"`); const s = (p.s || 1) * (p.show != null && !p.noPop ? pop((t - cue(R, p.show)) / .3) : 1); if (s <= 0) return; at(p.x || 0, p.y || 0, s, () => f({ ...p, roll: 0, ...(p.rolled ? { roll: 1 } : p.roll ? { roll: p.roll } : {}), tl: t, when: q => cue(R, q), k: clamp((t - R.s) / (R.end - R.s)), talking: talking(R, t) ? R.by : null }, p.rolled ? (p.face === -1 ? -p.rolled : p.rolled) : t), p.rot || 0, p.face || 1); };
  const items = [...R.props.map(p => ({ z: p.z ?? (p.front ? 1e4 : (p.y || 0) - 30), f: () => drawProp(p) })), ...L.map(o => ({ z: o.z ?? (o.y || 0), f: () => { const p = STORY.cast[o.who]; if (o.act && !ACTS[o.act]) oops(R.i, `no act called "${o.act}"`); if (o.item && !ITEMS[o.item]) oops(R.i, `no item called "${o.item}"`); const g = { y: 0, mood: 'calm', ...o, y: o.y || 0 }; o.pose === 'lie' ? lying(p, g, t) : person(p, g, t); } }))].sort((a, b) => a.z - b.z); items.forEach(i => i.f());
  for (const x of R.text || []) { const s0 = cue(R, x.on), k = pop((t - s0) / .3); if (k > 0) at(x.x || 0, x.y ?? -560, k, () => { if (x.plate) { c.font = `700 ${x.size || 90}px ${FONT}`; const w = c.measureText(x.t).width + 60; box(-w / 2, -(x.size || 90) * .72, w, (x.size || 90) * 1.44, 20, x.plate, 5); } words(x.t, 0, 0, x.size || 90, x.col || INK); }); }
  if (q.time === 'rain' && outdoors) for (let i = 0; i < 90; i++) { const p = (t * (1.3 + rnd(i, 2) * .5) + rnd(i, 3)) % 1, x = pad.l + rnd(i, 4) * (pad.r - pad.l), y = pad.t + p * (pad.b - pad.t); stroke([[x, y], [x - 9, y + 44]], 'rgba(235,245,255,.5)', 2.6); }
  c.restore(); const heads = L.map(o => { const A = AGES[STORY.cast[o.who].age] || AGES.adult, s = sc(o), x = (o.x + (o.pose === 'lie' ? -186 * s * o.face : 4) - cam.x) * cam.z + W / 2, y = (headY(o) - cam.y) * cam.z + H / 2; return { who: o.who, x, y, r: 62 * A.head * s * cam.z, top: y - ((o.item === 'umbrella' ? 190 : 0) + 76 * A.head) * s * cam.z }; });
  return { cam, heads, L };
}
function frame(t) {
  t = clamp(t, 0, DUR - .001); const R = ROWS.find(r => t < r.end) || ROWS[ROWS.length - 1]; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; const { heads, cam } = drawRow(R, t);
  const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .5, W / 2, H / 2, Math.hypot(W, H) * .56); g.addColorStop(0, 'rgba(43,33,69,0)'); g.addColorStop(1, 'rgba(43,33,69,.13)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  for (const b of [].concat(R.bubble || [])) bubble(R, b, t, heads, cam);
  for (const f of R.fx || []) if (f.fx === 'flash') { const q = t - cue(R, f.on); if (q >= 0 && q < .22) { c.fillStyle = `rgba(255,255,255,${.75 * (1 - q / .22)})`; c.fillRect(0, 0, W, H); } } else if (f.fx === 'dim') { const k = ease((t - cue(R, f.on)) / .8); c.fillStyle = `rgba(24,18,48,${.45 * k})`; c.fillRect(0, 0, W, H); }
  // a coloured sheet sweeps across at the start of a row marked turn:true
  for (const [X, q] of [[R, t - R.s], [ROWS[R.i + 1], R.end - t]]) if (X && X.turn && q >= 0 && q < .26) { const k = 1 - q / .26, inn = X === R, col = mix(pick(CLOTH, X.i, 3), '#fff4e2', .45), w = W * 1.3 * ease(k); c.fillStyle = col; c.beginPath(); if (inn) { c.moveTo(W + 10, 0); c.lineTo(W - w, 0); c.lineTo(W - w + 160, H); c.lineTo(W + 10, H); } else { c.moveTo(-10, 0); c.lineTo(w, 0); c.lineTo(w - 160, H); c.lineTo(-10, H); } c.fill(); }
  if (R.i === 0 && t < .35) { c.fillStyle = `rgba(255,255,255,${.8 * (1 - t / .35)})`; c.fillRect(0, 0, W, H); } if (DUR - t < .7) { c.fillStyle = `rgba(24,18,48,${1 - (DUR - t) / .7})`; c.fillRect(0, 0, W, H); }
  if (STORY.mark) { c.save(); c.globalAlpha = .62; c.shadowColor = 'rgba(30,20,50,.55)'; c.shadowBlur = 8; words(STORY.mark, W - 40, WIDE ? H - 44 : H - 330, WIDE ? 30 : 34, '#ffffff', 600, 'right'); c.restore(); }
}
// checks every row and returns a plain list of things to fix
function audit() {
  ROWS.forEach((R, i) => { const len = R.end - R.s; for (const k of [.06, .5, .95]) { const t = R.s + len * k; frame(t); const cam = camera(R, t), L = peopleAt(R, t); L.forEach((o, a) => { const s = sc(o), sx = (o.x - cam.x) * cam.z + W / 2, w = (o.pose === 'lie' ? 250 : 62) * s * cam.z, fy = ((o.y || 0) - cam.y) * cam.z + H / 2; if (!o.vx && !o.enter && !o.exit && sx + w > 0 && sx - w < W && (sx - w < -4 || sx + w > W + 4)) oops(i, `${o.who} is cut by the edge of the frame`); if (sx + w > 0 && sx - w < W && fy > H + 4) oops(i, `${o.who}'s feet are below the frame`); L.slice(a + 1).forEach(p => { if (!o.vx && !p.vx && !o.hug && !p.hug && o.pose !== 'lie' && p.pose !== 'lie' && Math.abs(o.x - p.x) < (o.pose === 'sit' || p.pose === 'sit' ? 150 : 105) * Math.max(sc(o), sc(p)) && Math.abs(headY(o) - headY(p)) < 130) oops(i, `${o.who} and ${p.who} stand on top of each other`); }); }); }
    if (len > 8) oops(i, `is ${len.toFixed(1)} s long: split it or add an action on a word`); for (const f of R.sfx || []) cue(R, f.on); if (R.by && !STORY.cast[R.by]) oops(i, `"${R.by}" is not in the cast`); R.people.forEach(p => STORY.cast[p.who] || oops(i, `"${p.who}" is not in the cast`)); if (R.by && STORY.cast[R.by] && !R.people.some(p => p.who === R.by) && !R.voiceOff) oops(i, `${R.by} speaks but is not on screen (add voiceOff:true if that is meant)`); });
  return PROBLEMS;
}
// everything the sound tool needs
function soundCues() { const E = []; ROWS.forEach(R => { for (const f of R.sfx || []) E.push({ n: f.n, t: cue(R, f.on, 1), g: f.g || 1, d: f.d }); for (const b of [].concat(R.bubble || [])) E.push({ n: 'pop', t: cue(R, b.on, 1), g: .5 }); for (const o of R.people) if (o.enter || o.to != null || o.exit) E.push({ n: 'steps', t: cue(R, o.on, 1), d: Math.min(2.6, R.end - cue(R, o.on, 1)), g: .6, run: !!o.run }); if (R.fresh) { let e = R.end; for (let j = R.i + 1; ROWS[j] && !ROWS[j].fresh; j++) e = ROWS[j].end; const out = OUT.includes(R.set), am = R.amb || (R.time === 'rain' ? 'rain' : out && R.time === 'night' ? 'crickets' : ['street', 'station', 'bus'].includes(R.set) ? 'road' : R.set === 'river' ? 'water' : out ? 'birds' : null); if (am && am !== 'none') E.push({ n: am, t: R.s, d: e - R.s, bed: true, g: 1 }); } }); return { dur: DUR, cues: E, music: (STORY.music || [{ row: 1, mood: 'warm' }]).map(m => ({ t: ROWS[(m.row || 1) - 1].s, mood: m.mood })) }; }
window.ready = (async () => { try { await Promise.race([Promise.all([500, 600, 700].map(w => document.fonts.load(`${w} 40px "Baloo Da 2"`, 'কখগ ১২৩ abc'))), new Promise(r => setTimeout(r, 9000))]); } catch (e) {} build(); return { dur: DUR, rows: ROWS.map(r => ({ s: r.s, end: r.end, say: r.say })), w: W, h: H, font: document.fonts.check('700 40px "Baloo Da 2"', 'ক') }; })();
window.grab = (t, q = .92) => { frame(t); return cv.toDataURL('image/jpeg', q); };
