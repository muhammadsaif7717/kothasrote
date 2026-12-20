// draw.js - canvas helpers shared by everything else.
let c = null;                       // current 2D context (set by stage.js)
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mixN = (a, b, k) => a + (b - a) * k;
const ease = k => { k = clamp(k); return k * k * (3 - 2 * k); };
const pop = k => { k = clamp(k); return k <= 0 ? 0 : 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2); };
const rnd = (seed, i = 0) => { const v = Math.sin(seed * 127.1 + i * 311.7 + 17.3) * 43758.5453; return v - Math.floor(v); };
const pick = (arr, seed, i = 0) => arr[Math.floor(rnd(seed, i) * arr.length) % arr.length];
const strSeed = s => [...String(s)].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) % 99991, 7);
const hex = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const mix = (a, b, k) => { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(mixN(v, B[i], k)).toString(16).padStart(2, '0')).join(''); };
const INK = '#2b2145';                                   // every outline is a tint of this plum ink, never black
const inkOf = col => mix(col, INK, .66);
const dark = (col, k = .18) => mix(col, INK, k);
const light = (col, k = .25) => mix(col, '#ffffff', k);
// filled shape with a tinted outline. fn builds the path; lw 0 = no outline
function shape(fn, fill, lw = 4, stroke) { c.beginPath(); fn(); if (fill) { c.fillStyle = fill; c.fill(); } if (lw) { c.lineWidth = lw; c.lineJoin = c.lineCap = 'round'; c.strokeStyle = stroke || (fill && fill[0] === '#' ? inkOf(fill) : INK); c.stroke(); } }
const box = (x, y, w, h, r, fill, lw = 4, stroke) => shape(() => c.roundRect(x, y, w, h, r), fill, lw, stroke);
const oval = (x, y, rx, ry, fill, lw = 4, stroke, rot = 0) => shape(() => c.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot, 0, TAU), fill, lw, stroke);
const poly = (pts, fill, lw = 4, stroke) => shape(() => { pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); }, fill, lw, stroke);
function stroke(pts, col, w = 4) { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.strokeStyle = col; c.lineWidth = w; c.lineJoin = c.lineCap = 'round'; c.stroke(); }
function curve(x1, y1, qx, qy, x2, y2, col, w = 4) { c.beginPath(); c.moveTo(x1, y1); c.quadraticCurveTo(qx, qy, x2, y2); c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.stroke(); }
// bendy limb a -> joint -> b
function limb(a, j, b, w, col, w2 = w) { const go = (ww, cc) => { c.beginPath(); c.moveTo(...a); c.quadraticCurveTo(mixN(a[0], j[0], .95), mixN(a[1], j[1], .95), (j[0] + b[0]) / 2, (j[1] + b[1]) / 2); c.lineTo(...b); c.lineWidth = ww; c.strokeStyle = cc; c.lineJoin = c.lineCap = 'round'; c.stroke(); }; go(w + 7, inkOf(col)); go(w, col); }
// two-bone reach: returns [joint, end]; bend = +1 / -1 chooses the elbow side
function reach(a, b, l1, l2, bend = 1) { let dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1; const m = (l1 + l2) * .995; if (d > m) { b = [a[0] + dx / d * m, a[1] + dy / d * m]; dx = b[0] - a[0]; dy = b[1] - a[1]; d = m; } const u = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - u * u)) * bend; return [[a[0] + dx / d * u - dy / d * h, a[1] + dy / d * u + dx / d * h], b]; }
function at(x, y, s, fn, rot = 0, sx = 1) { c.save(); c.translate(x, y); if (rot) c.rotate(rot); c.scale(s * sx, s); fn(); c.restore(); }
function glow(x, y, r, col = '255,214,140', a = .5) { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(1, `rgba(${col},0)`); c.save(); c.globalCompositeOperation = 'screen'; c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); c.restore(); }
const FONT = '"Baloo Da 2","Noto Sans Bengali","Nirmala UI","Bangla Sangam MN",sans-serif';
function words(txt, x, y, size, col = INK, weight = 700, align = 'center') { c.font = `${weight} ${size}px ${FONT}`; c.textAlign = align; c.textBaseline = 'alphabetic'; const m = c.measureText(txt); c.fillStyle = col; c.fillText(txt, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); return m.width; }
const softShadow = (x, y, rx, ry = rx * .16) => { c.fillStyle = 'rgba(43,33,69,.16)'; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill(); };
