(function () {
'use strict';
const { Q, util } = GALET, { rng, hashS, mtof, cl } = util;

// ---------- gammes heptatoniques (les masques font les gammes plus pauvres) ----------
const SC = { maj: [0, 2, 4, 5, 7, 9, 11], mix: [0, 2, 4, 5, 7, 9, 10], dor: [0, 2, 3, 5, 7, 9, 10], aeo: [0, 2, 3, 5, 7, 8, 10] };
const ALL = [1, 1, 1, 1, 1, 1, 1];
const PENT_MAJ = [1, 1, 1, 0, 1, 1, 0], HEXA_MAJ = [1, 1, 1, 1, 1, 1, 0], PENT_MIN = [1, 0, 1, 1, 1, 0, 1];
const TONE_IDX = [0, 2, 4, 7, 9, 11]; // degrés d'un accord étalé sur 2 octaves
const pcOf = d => ((d % 7) + 7) % 7;

// ---------- cellules rythmiques d'une mesure (début des notes, en pas) ----------
const CELLS = {
  12: { air: [[0, 6], [0, 6, 9], [0, 3, 6, 9], [0, 4, 6, 9]], air_c: [[0, 6], [0], [0, 9]],
        lam: [[0], [0, 6], [0, 9], [0, 6, 9]], lam_c: [[0], [0, 6]],
        jig: [[0, 3, 6, 9], [0, 3, 6, 8, 9, 10], [0, 3, 5, 6, 9], [0, 2, 3, 6, 8, 9]], jig_c: [[0, 6], [0, 3, 6]],
        sparse: [[0], [0, 9], [3], [6], [0, 6]], sparse_c: [[0], [0, 6]],
        river: [[0, 3, 6, 9], [0, 3, 6], [0, 6, 9], [0, 4, 6, 9]], river_c: [[0, 6], [0, 3, 6]],
        lull: [[0, 6], [0, 3, 6], [0, 3, 6, 9]], lull_c: [[0], [0, 6]] },
  16: { march: [[0, 4, 8, 12], [0, 4, 8, 10, 12], [0, 6, 8, 12], [0, 4, 8, 14]], march_c: [[0, 8], [0, 4, 8]] },
};
// motifs d'accompagnement de la harpe : [pas, n° de l'accord étalé]
const HP = {
  12: { sparse: [[0, 2], [6, 3]], roll: [[0, 0], [1, 1], [2, 2], [6, 3], [7, 4], [8, 5]], lyre: [[0, 0], [3, 2], [4, 3], [6, 1], [9, 2], [10, 3]],
        pick: [[0, 0], [2, 2], [3, 1], [5, 2], [6, 0], [8, 2], [9, 1], [11, 2]], lull: [[0, 1], [3, 2], [6, 3], [9, 2]], poly: [[0, 0], [6, 2]], bell: [[0, 5]], none: [] },
  16: { strum: [[0, 0], [4, 1], [6, 2], [8, 0], [12, 1], [14, 2]], sparse: [[0, 2], [8, 3]], roll: [[0, 0], [2, 1], [4, 2], [8, 3], [10, 4], [12, 5]], bell: [[0, 5]], none: [] },
};
const PP = [0, 1, 2, 3, 4, 5, 4, 3, 2, 1]; // aller-retour pour l'arpège continu

// =====================================================================================
// Voix propres (tout synthétisé, aucun échantillon). Signature des voix du moteur : (k, t, m, v, o)
// =====================================================================================
const osc = (ctx, type, f, det = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; return o };
const env = (g, t, a, v, d, r) => { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + Math.max(a, d)); g.gain.linearRampToValueAtTime(0, t + Math.max(a, d) + r) };
function vib(k, t, end, targets, rate, cents, delay) {
  if (!rate || !cents) return; const ctx = k.bus.ctx, l = osc(ctx, 'sine', rate * (.92 + k.rnd() * .16)), g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.setValueAtTime(0, t + delay); g.gain.linearRampToValueAtTime(cents, t + delay + .4);
  l.connect(g); for (const x of targets) g.connect(x.detune); l.start(t); l.stop(end);
}
function scoop(x, f, t, sl) { if (sl) { x.frequency.setValueAtTime(f * Math.pow(2, -sl / 12), t); x.frequency.exponentialRampToValueAtTime(f, t + .07) } }
function breath(k, t, f, nb, level, d, out) {
  const ctx = k.bus.ctx, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = k.bus.noise(); s.loop = true; b.type = 'bandpass'; b.frequency.value = Math.min(9000, f * nb); b.Q.value = 1.4;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + .012); g.gain.linearRampToValueAtTime(level * .35, t + .14); g.gain.setValueAtTime(level * .35, t + d); g.gain.linearRampToValueAtTime(0, t + d + .12);
  s.connect(b); b.connect(g); g.connect(out); s.start(t, k.rnd() * .5); s.stop(t + d + .2);
}
const rv = (k, o, base) => (o.rv ?? base) * (.55 + k.M.space * .9);

// vents : flûte, flûte alto, tin whistle, shakuhachi
const WIND = {
  flute:  { lp: 4,   br: .2,  nb: 3,   vib: [5.2, 7, .35],  a: .05, h: [.16, .05], g: .6 },
  flalto: { lp: 3,   br: .28, nb: 2.5, vib: [4.8, 6, .4],   a: .07, h: [.12, .04], g: .65 },
  whistle:{ lp: 6,   br: .09, nb: 4,   vib: [0, 0, 0],      a: .03, h: [.05, .02], g: .5 },
  shaku:  { lp: 3.2, br: .5,  nb: 2,   vib: [4.5, 14, .55], a: .09, h: [.28, .12], g: .7 },
};
const windV = p => (k, t, m, v, o) => {
  const ctx = k.bus.ctx, f = mtof(m), d = o.d || .8, end = t + d + .4, g = ctx.createGain(), fl = ctx.createBiquadFilter(), xs = [];
  fl.type = 'lowpass'; fl.frequency.value = Math.min(12000, f * p.lp * (.7 + k.M.bright * .8)); fl.Q.value = .6;
  [[1, 1], [2, p.h[0]], [3, p.h[1]]].forEach(([r, a]) => { const x = osc(ctx, 'sine', f * r), xg = ctx.createGain(); scoop(x, f * r, t, o.sl); xg.gain.value = a; x.connect(xg); xg.connect(fl); x.start(t); x.stop(end); if (r == 1) xs.push(x) });
  vib(k, t, end, xs, p.vib[0], p.vib[1], p.vib[2] + Math.min(.2, d * .15));
  env(g, t, p.a, v * p.g, d, .18); fl.connect(g); breath(k, t, f, p.nb, p.br * .5, d, g);
  k.route(g, o.pan ?? -.05, rv(k, o, .55), o.dl ?? .1);
};
// archets : violon / fiddle, violoncelle
const BOW = { violon: { lp: 5, a: .07, vib: [5.6, 13, .25], det: 5, g: .5, body: 2600 }, violoncelle: { lp: 4, a: .12, vib: [5, 10, .3], det: 4, g: .6, body: 450 } };
const bowV = p => (k, t, m, v, o) => {
  const ctx = k.bus.ctx, f = mtof(m), d = o.d || .8, end = t + d + .5, g = ctx.createGain(), fl = ctx.createBiquadFilter(), bd = ctx.createBiquadFilter();
  fl.type = 'lowpass'; fl.frequency.value = Math.min(11000, f * p.lp * (.65 + k.M.bright * 1)); fl.Q.value = .8; bd.type = 'peaking'; bd.frequency.value = p.body; bd.gain.value = 5; bd.Q.value = 1.1;
  const xs = [osc(ctx, 'sawtooth', f, -p.det), osc(ctx, 'sawtooth', f, p.det)]; xs.forEach(x => { scoop(x, f, t, o.sl); x.connect(fl); x.start(t); x.stop(end) });
  vib(k, t, end, xs, p.vib[0], p.vib[1], p.vib[2] + Math.min(.3, d * .2));
  env(g, t, p.a, v * p.g, d, .22); fl.connect(bd); bd.connect(g); breath(k, t, f, 5, .012, d, g);
  k.route(g, o.pan ?? .05, rv(k, o, .5), o.dl ?? .08);
};
// anches : uilleann (chanter), cor anglais, duduk (doublé)
const REED = {
  uilleann:   { fm: [[1100, 7, 1], [2400, 9, .6], [3500, 8, .25]], w: ['sawtooth', 'square'], vib: [0, 0, 0], a: .018, g: .9, dbl: 0 },
  coranglais: { fm: [[800, 6, 1], [1700, 8, .55], [2800, 9, .2]], w: ['sawtooth', 'triangle'], vib: [5, 9, .4], a: .06, g: 1.1, dbl: 0 },
  duduk:      { fm: [[650, 6, 1], [1400, 7, .5], [2300, 8, .18]], w: ['sawtooth', 'sawtooth'], vib: [4.6, 8, .5], a: .09, g: 1.9, dbl: 1 },
};
const reedV = p => (k, t, m, v, o) => {
  const ctx = k.bus.ctx, f = mtof(m), d = o.d || .8, end = t + d + .4, g = ctx.createGain(), xs = [];
  const src = ctx.createGain(); p.w.forEach((w, i) => { const x = osc(ctx, w, f, i ? 4 : -3); scoop(x, f, t, o.sl); x.connect(src); x.start(t); x.stop(end); xs.push(x) });
  if (p.dbl) { const x = osc(ctx, 'sawtooth', f * 2, 2), xg = ctx.createGain(); xg.gain.value = .12; x.connect(xg); xg.connect(src); x.start(t); x.stop(end) } // l'« ison » du duduk
  p.fm.forEach(([fq, q, a]) => { const b = ctx.createBiquadFilter(), bg = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = fq * (1 + (f / 440 - 1) * .12) * (.9 + k.M.bright * .25); b.Q.value = q; bg.gain.value = a; src.connect(b); b.connect(bg); bg.connect(g) });
  vib(k, t, end, xs, p.vib[0], p.vib[1], p.vib[2]); env(g, t, p.a, v * p.g, d, .15);
  k.route(g, o.pan ?? .1, rv(k, o, .45), o.dl ?? .06);
};
// voix : « aah » (solo) et chœur « ooh » (nappe)
const voixV = (k, t, m, v, o) => {
  const ctx = k.bus.ctx, f = mtof(m), d = o.d || .9, end = t + d + .5, g = ctx.createGain(), src = ctx.createGain(), xs = [osc(ctx, 'sawtooth', f, -4), osc(ctx, 'sawtooth', f, 4)];
  xs.forEach(x => { scoop(x, f, t, o.sl); x.connect(src); x.start(t); x.stop(end) }); vib(k, t, end, xs, 5.2, 14, .3 + Math.min(.3, d * .2));
  [[760, 9, 1], [1150, 10, .55], [2650, 12, .22], [3300, 12, .1]].forEach(([fq, q, a]) => { const b = ctx.createBiquadFilter(), bg = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = fq * (.92 + k.M.bright * .2); b.Q.value = q; bg.gain.value = a; src.connect(b); b.connect(bg); bg.connect(g) });
  env(g, t, .1, v * 1.0, d, .3); k.route(g, o.pan ?? -.1, rv(k, o, .6), o.dl ?? .08);
};
const choeurV = (k, t, m, v, o) => {
  const ctx = k.bus.ctx, f = mtof(m), d = o.d || 2, end = t + d + 1.2, g = ctx.createGain(), src = ctx.createGain(), a = o.a ?? Math.min(.9, d * .35);
  const xs = [-9, 0, 8].map(c => { const x = osc(ctx, 'sawtooth', f, c); x.connect(src); x.start(t); x.stop(end); return x }); vib(k, t, end, xs, 4.6, 10, .6);
  [[420, 7, 1], [800, 8, .45], [2400, 10, .12]].forEach(([fq, q, aa]) => { const b = ctx.createBiquadFilter(), bg = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = fq; b.Q.value = q; bg.gain.value = aa; src.connect(b); b.connect(bg); bg.connect(g) });
  env(g, t, a, v * .6, d, .9); k.route(g, o.pan ?? 0, rv(k, o, .7), o.dl ?? .05);
};
// nappes : bourdon (cornemuse / harmonium bas), cordes, harmonium
const padV = p => (k, t, m, v, o) => {
  const ctx = k.bus.ctx, f = mtof(m), d = o.d || 2, end = t + d + 1.5, g = ctx.createGain(), fl = ctx.createBiquadFilter(), a = o.a ?? Math.min(1.4, d * .4);
  fl.type = 'lowpass'; fl.Q.value = .7; fl.frequency.setValueAtTime(p.lp0 * (.7 + k.M.bright * .6), t); fl.frequency.linearRampToValueAtTime(p.lp1 * (.7 + k.M.bright * .6), t + d);
  p.det.forEach(c => { const x = osc(ctx, p.w, f, c); x.connect(fl); x.start(t); x.stop(end) });
  (o.up || []).forEach(([r, a2]) => { const x = osc(ctx, p.w, f * r, 3), xg = ctx.createGain(); xg.gain.value = a2; x.connect(xg); xg.connect(fl); x.start(t); x.stop(end) }); // la quinte (et l'octave) dans la même voix : une seule place au budget
  env(g, t, a, v * p.g, d, 1.1); fl.connect(g); k.route(g, o.pan ?? 0, rv(k, o, .4), o.dl ?? 0);
};
// piano feutré, cloches, basse douce
const pianoV = (k, t, m, v, o) => {
  const ctx = k.bus.ctx, f = mtof(m), d = o.d || 2, g = ctx.createGain(), fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = Math.min(6000, 900 + f * 2 + k.M.bright * 1500 + v * 6000);
  [[1, 1, 1], [2, .5, .7], [3, .22, .5], [4, .1, .4], [6, .04, .3]].forEach(([h, a, dc]) => { const x = osc(ctx, 'sine', f * h * (1 + (h - 1) * .0006)), xg = ctx.createGain(); x.connect(xg); xg.connect(fl);
    xg.gain.setValueAtTime(0, t); xg.gain.linearRampToValueAtTime(a, t + .004); xg.gain.setTargetAtTime(0, t + .004, d * .35 * dc); x.start(t); x.stop(t + d * 2.2) });
  g.gain.value = v * .9; fl.connect(g); k.route(g, o.pan ?? 0, rv(k, o, .45), o.dl ?? .05);
};
const bellV = (k, t, m, v, o) => {
  const ctx = k.bus.ctx, f = mtof(m), d = o.d || 3, g = ctx.createGain();
  [[1, 1, 1], [2.4, .45, .6], [3, .3, .45], [4.2, .18, .3], [5.4, .1, .22]].forEach(([r, a, dc]) => { const x = osc(ctx, 'sine', f * r), xg = ctx.createGain(); x.connect(xg); xg.connect(g);
    xg.gain.setValueAtTime(0, t); xg.gain.linearRampToValueAtTime(a, t + .003); xg.gain.setTargetAtTime(0, t + .003, d * .3 * dc); x.start(t); x.stop(t + d * 1.8) });
  g.gain.value = v * .8; k.route(g, o.pan ?? 0, rv(k, o, .7), o.dl ?? .15);
};
const contreV = (k, t, m, v, o) => {
  const ctx = k.bus.ctx, f = mtof(m), d = o.d || 1.5, g = ctx.createGain(), fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 500 + k.M.bright * 500;
  [['sine', 0], ['triangle', 3]].forEach(([w, c]) => { const x = osc(ctx, w, f, c); x.connect(fl); x.start(t); x.stop(t + d + .6) });
  env(g, t, .05, v * .9, d, .45); fl.connect(g); k.route(g, o.pan ?? 0, rv(k, o, .25), 0);
};

// ---------- cordes pincées : Karplus-Strong (ligne à retard + moyenneur + passe-tout d'accord fin) ----------
// Calculé une fois par note puis mis en cache. C'est l'algorithme qu'on portera tel quel sur l'ESP32.
const KS = {
  harpe:    { rho: .9975, bright: .55, pos: .18, len: 4.5, lp: 5500, det: 0, g: 1 },
  clarsach: { rho: .9985, bright: .8,  pos: .12, len: 6,   lp: 9000, det: 4, g: .8 },  // cordes de laiton : brillante, très longue
  guitare:  { rho: .996,  bright: .35, pos: .12, len: 3,   lp: 3500, det: 0, g: 1.1 },
  koto:     { rho: .996,  bright: .7,  pos: .09, len: 3.5, lp: 7000, det: 0, g: 1 },
  kora:     { rho: .9965, bright: .5,  pos: .3,  len: 3.2, lp: 6000, det: 0, g: 1 },
  cymbalum: { rho: .998,  bright: .8,  pos: .15, len: 4,   lp: 9000, det: 9, g: .8 },  // cordes frappées, doublées : léger chœur
};
const KSC = new Map();
function ksBuffer(ctx, kind, p, midi, ring) {
  const key = kind + '|' + midi + '|' + ctx.sampleRate + '|' + (ring || 0), hit = KSC.get(key); if (hit) return hit;
  const sr = ctx.sampleRate, f = mtof(midi), P = sr / f - .5, N = Math.max(2, Math.floor(P)), dd = P - N, a = (1 - dd) / (1 + dd), len = Math.floor(sr * Math.min(ring || p.len, p.len)), buf = ctx.createBuffer(1, len, sr), out = buf.getChannelData(0);
  const R = rng(hashS(kind) ^ (midi * 7919)), line = new Float32Array(N); let lpv = 0;
  for (let i = 0; i < N; i++) { lpv += p.bright * ((R() * 2 - 1) - lpv); line[i] = lpv }
  const pk = Math.max(1, Math.round(N * p.pos)), ex = new Float32Array(N); for (let i = 0; i < N; i++) ex[i] = line[i] - line[(i + pk) % N]; // position du pincement
  let mean = 0; for (let i = 0; i < N; i++) mean += ex[i]; mean /= N; for (let i = 0; i < N; i++) line[i] = ex[i] - mean;
  const rho = Math.pow(p.rho, 1.3 - (cl(midi, 36, 96) - 36) / 60 * .9); // les aiguës s'éteignent un peu plus vite
  let idx = 0, prev = 0, apx = 0, apy = 0, mx = 0;
  for (let n = 0; n < len; n++) { const x = line[idx], lp = (x + prev) * .5 * rho; prev = x; const y = a * lp + apx - a * apy; apx = lp; apy = y; line[idx] = y; idx = (idx + 1) % N; out[n] = x; if (Math.abs(x) > mx) mx = Math.abs(x) }
  const fade = Math.floor(sr * .25), g = mx ? 1 / mx : 1; for (let n = 0; n < len; n++) out[n] *= g * (n > len - fade ? (len - n) / fade : 1);
  KSC.set(key, buf); return buf;
}
const ksV = (kind, p) => (k, t, m, v, o) => {
  const ctx = k.bus.ctx, g = ctx.createGain(), fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = Math.min(14000, p.lp * (.55 + k.M.bright * .9 + v * 1.6)); fl.Q.value = .5;
  const mi = Math.round(m), rt = o.ring || p.len;
  const play = (cents, amp) => { const s = ctx.createBufferSource(); s.buffer = ksBuffer(ctx, kind, p, mi, rt); s.playbackRate.value = Math.pow(2, cents / 1200); const sg = ctx.createGain(); sg.gain.value = amp; s.connect(sg); sg.connect(fl); s.start(t); s.stop(t + rt) };
  play(0, 1); if (p.det) play(p.det, .6);
  g.gain.value = v * p.g * .8; fl.connect(g); k.route(g, o.pan ?? 0, rv(k, o, .5), o.dl ?? .12);
};

const V = {
  flute: windV(WIND.flute), flalto: windV(WIND.flalto), whistle: windV(WIND.whistle), shaku: windV(WIND.shaku),
  violon: bowV(BOW.violon), violoncelle: bowV(BOW.violoncelle),
  uilleann: reedV(REED.uilleann), coranglais: reedV(REED.coranglais), duduk: reedV(REED.duduk),
  voix: voixV, choeur: choeurV,
  bourdon: padV({ w: 'sawtooth', det: [-7, 0, 7], lp0: 380, lp1: 760, g: .5 }), cordes: padV({ w: 'sawtooth', det: [-12, -4, 5, 13], lp0: 700, lp1: 1500, g: .45 }),
  harmonium: padV({ w: 'square', det: [-5, 5], lp0: 600, lp1: 900, g: .4 }),
  pianoF: pianoV, cloche: bellV, contre: contreV,
};
for (const n in KS) V[n] = ksV(n, KS[n]);
// rôle.nom → voix ; le rôle donne la couche de la forme et la priorité du budget de voix
const ROLES = { l: 2, m: 1, h: 0, t: 1, b: 3 }, voices = {}, layers = {}, prio = {};
const LEVEL = 3.6; // niveau de sortie : calé pour sonner comme les autres styles sur l'hôte autonome (-14 LUFS en pleine section)
for (const r in ROLES) for (const n in V) { const key = r + '.' + n; voices[key] = (k, t, m, v, o) => V[n](k, t, m, v * LEVEL * (k.P.x.vol || 1), o); layers[key] = r; prio[key] = ROLES[r] }
const ORN = { flute: 'cut', flalto: 'cut', whistle: 'cut', uilleann: 'roll', violon: 'slide', violoncelle: 'slide', voix: 'slide', duduk: 'slide', coranglais: 'slide', shaku: 'slide' };

// =====================================================================================
// Composition : un air de 8 mesures par règles, puis ses variations
// =====================================================================================
const isCT = (d, r) => [r % 7, (r + 2) % 7, (r + 4) % 7].map(pcOf).includes(pcOf(d));
function nearest(d, mask, lo, hi) { for (let o = 0; o < 9; o++) for (const c of [d + o, d - o]) if (c >= lo && c <= hi && mask[pcOf(c)]) return c; return d }
// o : {cells, cad, chords:[r0,r1], S, A, T, lo, hi, mask, spb, fixed:[{at,d}] (mesure 0 imposée)}
function genPhrase(R, o) {
  const on = []; let cur = o.S;
  if (o.fixed) { for (const f of o.fixed) on.push({ b: 0, at: f.at, d: f.d, fx: true }); cur = o.fixed[o.fixed.length - 1].d }
  for (let b = o.fixed ? 1 : 0; b < 2; b++) { const set = b ? o.cad : o.cells, c = set[(R() * set.length) | 0]; for (const a of c) on.push({ b, at: a }) }
  const gen = on.filter(x => !x.fx), n = gen.length, ap = Math.max(0, Math.min(n - 2, Math.round(n * (.3 + R() * .35)))); let prevLeap = 0, rep = 0;
  gen.forEach((x, i) => {
    let d;
    if (i == n - 1) d = nearest(o.T, o.mask, o.lo, o.hi);
    else if (i == 0 && !o.fixed) d = nearest(o.S, o.mask, o.lo, o.hi);
    else {
      const want = i <= ap ? o.S + (o.A - o.S) * (ap ? i / ap : 1) : o.A + (o.T - o.A) * ((i - ap) / Math.max(1, n - 1 - ap)), strong = x.at == 0 || x.at == o.spb / 2; let best = cur, bs = -1e9;
      for (let c = cur - 3; c <= cur + 3; c++) {
        if (c < o.lo || c > o.hi || !o.mask[pcOf(c)]) continue; const step = Math.abs(c - cur);
        const s = -Math.abs(c - want) * 1.2 - step * .45 + (strong && isCT(c, o.chords[x.b]) ? 1.5 : 0) + (c == cur ? (rep >= 1 ? -3 : -.9) : 0) + (step > 2 ? -1.1 : 0) + (prevLeap && Math.sign(c - cur) == Math.sign(prevLeap) && step > 0 ? -1 : 0) + R() * .9;
        if (s > bs) { bs = s; best = c }
      }
      d = best;
    }
    prevLeap = Math.abs(d - cur) > 2 ? d - cur : 0; rep = d == cur ? rep + 1 : 0; x.d = d; cur = d;
  });
  return on.map(x => ({ b: x.b, at: x.at, d: x.d }));
}
// remet les notes des temps forts sur des notes d'accord (pour réutiliser un motif sur un autre accord)
function fit(notes, r, spb, mask, lo, hi) {
  return notes.map(n => { if ((n.at == 0 || n.at == spb / 2) && !isCT(n.d, r)) { for (const dd of [-1, 1, -2, 2]) if (isCT(n.d + dd, r) && mask[pcOf(n.d + dd)] && n.d + dd >= lo && n.d + dd <= hi) return { ...n, d: n.d + dd } } return { ...n } });
}
function assemble(phrases, spb) {
  const bars = Array.from({ length: 8 }, () => []);
  phrases.forEach((ph, pi) => ph.forEach(n => bars[pi * 2 + n.b].push({ at: n.at, d: n.d })));
  bars.forEach(b => { b.sort((x, y) => x.at - y.at); b.forEach((n, i) => { n.len = (i + 1 < b.length ? b[i + 1].at : spb) - n.at }) });
  return bars;
}
function genA(R, c) {
  const base = { cells: c.cells, cad: c.cad, lo: c.lo, hi: c.hi, mask: c.mask, spb: c.spb }, ch = c.progA, ph = (b0, S, A, T, fixed) => genPhrase(R, { ...base, chords: [ch[b0], ch[b0 + 1]], S, A, T, fixed });
  const p1 = ph(0, c.S, c.ap, c.half), b0 = p1.filter(n => n.b == 0);
  const p2 = ph(2, c.S, c.ap, 0, fit(b0, ch[2], c.spb, c.mask, c.lo, c.hi));
  const p3 = ph(4, c.ap - 1, c.ap + 1, c.ap - 2);
  const p4 = ph(6, c.S, c.ap, 0, fit(b0, ch[6], c.spb, c.mask, c.lo, c.hi));
  return assemble([p1, p2, p3, p4], c.spb);
}
function genB(R, c) {
  const base = { cells: c.cells, cad: c.cad, lo: c.lo, hi: c.hi, mask: c.mask, spb: c.spb }, ch = c.progB, ph = (b0, S, A, T, fixed) => genPhrase(R, { ...base, chords: [ch[b0], ch[b0 + 1]], S, A, T, fixed }), ab = c.apB;
  const q1 = ph(0, ab - 2, ab, ab - 3), q1b = q1.filter(n => n.b == 0);
  const q2 = ph(2, ab - 3, ab - 1, ab - 4, fit(q1b.map(n => ({ ...n, d: n.d - 1 })), ch[2], c.spb, c.mask, c.lo, c.hi));
  const q3 = ph(4, ab - 3, ab + 1, ab - 1);
  const q4 = ph(6, ab - 2, ab, 1, fit(q1b, ch[6], c.spb, c.mask, c.lo, c.hi)); // finit près de la 2de : le retour de A s'enchaîne
  return assemble([q1, q2, q3, q4], c.spb);
}
const copyBars = bars => bars.map(b => b.map(n => ({ ...n })));
const relen = (bars, spb) => bars.forEach(b => { b.sort((x, y) => x.at - y.at); b.forEach((n, i) => { n.len = (i + 1 < b.length ? b[i + 1].at : spb) - n.at }) });
// notes de passage entre deux notes longues
function dim(bars, spb, R) { const o = copyBars(bars); o.forEach(b => { for (let i = 0; i + 1 < b.length; i++) { const n = b[i], m = b[i + 1], gap = m.d - n.d; if (n.len >= 6 && Math.abs(gap) >= 2 && R() < .7) { const half = Math.floor(n.len / 2); b.splice(i + 1, 0, { at: n.at + half, d: n.d + Math.sign(gap), len: n.len - half }); n.len = half; i++ } } }); return o }
// « le thème se dépouille » (OICHE) : 0 = complet, 1 = temps forts, 2 = une note par mesure, 3 = une note toutes les deux mesures
function strip(bars, spb, lvl) { if (!lvl) return bars; const o = copyBars(bars).map((b, bi) => b.filter((n, i) => lvl == 1 ? (n.at == 0 || n.at == spb / 2 || i == b.length - 1) : lvl == 2 ? i == 0 : (i == 0 && bi % 2 == 0))); relen(o, spb); return o }
const transposeBars = (bars, dd) => bars.map(b => b.map(n => ({ ...n, d: n.d + dd })));
const invertBars = (bars, pivot) => bars.map(b => b.map(n => ({ ...n, d: 2 * pivot - n.d })));

// =====================================================================================
// Les dix pièces : chaque pièce est une situation, avec son harmonie, sa rythmique et son évolution
// =====================================================================================
// A = l'air (8 mesures), B = le pont (8), AR = l'air de retour avec point d'orgue ; la forme boucle sur A.
const FORM = 'INTRO 2 hm|A 8 mbhl|B 8 mbhlt|AR 8 mbhlt|CODA 2 hm|@1';
const FORM_C = 'INTRO 4 hm|A 8 mbhl|B 8 mbhlt|AR 8 mbhlt|CODA 2 hm|@1';
const P = (n, bpm, key, mode, x, form = FORM) => Object.assign(Q(n, bpm, key, mode, form, 'lead:' + x.lead[0], x), x.div ? { div: x.div } : {});
const PIECES = [
  // 1. SKERRY : l'air d'AISLING, classique. Flûte → violon → cornemuse ; contre-chant au violoncelle ; retour au thème nu.
  P('SKERRY', 66, 50, 'dor', { lead: ['flute', 'violon', 'uilleann', 'flute'], sc: 'dor', cells: 'air', progA: [0, 0, 6, 6, 0, 2, 6, 0], progB: [3, 3, 0, 0, 3, 1, 6, 6], S: 4, ap: 6, apB: 8, half: 4, lo: -2, hi: 9,
    harp: ['roll', 'lyre', 'roll', 'sparse'], harpN: 'harpe', bass: 'harpe', drone: 'bourdon', ctr: 'violoncelle', orn: 1, rit: .8 }),
  // 2. ABHAINN : la rivière. Arpège continu de la harpe dont la longueur change à chaque cycle (12, 12, 13, 11 pas) : il se déphase sous la mélodie.
  P('ABHAINN', 60, 55, 'maj', { lead: ['violon', 'flute', 'violon', 'violon'], sc: 'maj', cells: 'river', progA: [0, 3, 0, 4, 0, 3, 4, 0], progB: [5, 5, 3, 3, 1, 4, 4, 4], S: 4, ap: 7, apB: 8, half: 4, lo: -1, hi: 9,
    harp: ['arp', 'arp', 'arp', 'arp'], harpN: 'harpe', bass: 'harpe', drone: 'cordes', ctr: 'choeur', orn: 0, rit: .6, evo: { L: [12, 12, 13, 11] } }),
  // 3. CLOCHAN : la cornemuse. Bourdon fort (tonique, quinte, octave), I et ♭VII qui alternent, jig lente, ornements de chanter.
  P('CLOCHAN', 72, 57, 'mix', { lead: ['uilleann', 'whistle', 'uilleann', 'uilleann'], sc: 'mix', cells: 'jig', progA: [0, 6, 0, 6, 0, 6, 3, 0], progB: [3, 3, 0, 0, 6, 6, 4, 0], S: 4, ap: 6, apB: 8, half: 4, lo: 0, hi: 9,
    harp: ['poly', 'lyre', 'poly', 'poly'], harpN: 'harpe', bass: 'guitare', drone: 'bourdon', ctr: 'violon', orn: 2, rit: .4, droneFifth: true }),
  // 4. SAMHRADH : l'été. La gamme s'enrichit à chaque cycle : pentatonique, + la sixte, gamme complète, puis retour pentatonique.
  P('SAMHRADH', 64, 52, 'maj', { lead: ['voix', 'flute', 'voix', 'whistle'], sc: 'maj', cells: 'air', progA: [0, 0, 5, 5, 0, 0, 4, 0], progB: [3, 3, 0, 0, 5, 4, 4, 0], S: 4, ap: 6, apB: 8, half: 4, lo: -1, hi: 9,
    harp: ['roll', 'lyre', 'roll', 'sparse'], harpN: 'clarsach', bass: 'kora', drone: 'cordes', ctr: 'choeur', orn: 0, rit: .7, evo: { mask: [PENT_MAJ, HEXA_MAJ, ALL, PENT_MAJ] } }),
  // 5. GEIMHREADH : l'hiver, une lamentation. La phrase monte d'un degré à chaque cycle jusqu'au sommet ; le retour à la maison redescend.
  P('GEIMHREADH', 56, 59, 'aeo', { lead: ['violoncelle', 'coranglais', 'violoncelle', 'violoncelle'], sc: 'aeo', cells: 'lam', progA: [0, 6, 5, 4, 0, 6, 4, 0], progB: [2, 2, 3, 3, 5, 6, 4, 4], S: 2, ap: 5, apB: 7, half: 4, lo: -3, hi: 9,
    harp: ['sparse', 'sparse', 'bell', 'none'], harpN: 'harpe', bass: 'contre', drone: 'bourdon', ctr: 'cordes', orn: 0, rit: 1, vol: .8, evo: { rise: [0, 1, 2, 0] } }),
  // 6. CEO : la brume. Trois cellules de 7, 11 et 13 pas (Eno / Berlinan) qui se croisent sur un bourdon ; chacune ne mute qu'après avoir assez tourné.
  P('CEO', 62, 50, 'dor', { lead: ['shaku', 'shaku', 'flalto', 'shaku'], sc: 'dor', cells: 'sparse', progA: [0, 0, 0, 0, 0, 0, 0, 0], progB: [0, 0, 6, 6, 0, 0, 2, 0], S: 4, ap: 6, apB: 7, half: 4, lo: 0, hi: 9, mask: PENT_MIN,
    harp: ['none', 'none', 'none', 'none'], harpN: 'koto', bass: 'cloche', drone: 'bourdon', ctr: 'flalto', orn: 0, rit: 1, noBass: true, eno: [[7, 'koto', 0], [11, 'cloche', 1], [13, 'harpe', 0]] }, FORM_C),
  // 7. TRA : la plage. Guitare en arpèges dont le doigté tourne d'une corde à chaque cycle, cymbalum en ponctuation, whistle au lead.
  P('TRA', 70, 57, 'mix', { lead: ['whistle', 'flute', 'whistle', 'whistle'], sc: 'mix', cells: 'river', progA: [0, 6, 0, 3, 0, 6, 3, 0], progB: [3, 3, 0, 0, 6, 6, 4, 4], S: 4, ap: 6, apB: 8, half: 4, lo: 0, hi: 9,
    harp: ['pick', 'pick', 'pick', 'pick'], harpN: 'guitare', bass: 'guitare', drone: 'harmonium', ctr: 'cymbalum', ctrKind: 'tinkle', orn: 1, rit: .5, evo: { rot: [0, 1, 2, 0] } }),
  // 8. OICHE : la nuit, berceuse. Le thème se dépouille cycle après cycle jusqu'à une seule note, puis tout se rendort.
  P('OICHE', 58, 52, 'dor', { lead: ['coranglais', 'flalto', 'coranglais', 'coranglais'], sc: 'dor', cells: 'lull', progA: [0, 0, 6, 6, 0, 0, 3, 0], progB: [3, 3, 0, 0, 6, 6, 4, 0], S: 4, ap: 6, apB: 7, half: 4, lo: 0, hi: 8,
    harp: ['lull', 'lull', 'sparse', 'bell'], harpN: 'harpe', bass: 'pianoF', drone: 'cordes', ctr: 'voix', orn: 0, rit: 1.1, evo: { strip: [0, 1, 2, 3] } }),
  // 9. CNOC : la colline, marche lente à quatre temps. Contre-chant au 2e cycle, doublure à l'octave au 3e.
  P('CNOC', 68, 55, 'maj', { div: 4, lead: ['uilleann', 'flalto', 'whistle', 'uilleann'], sc: 'maj', cells: 'march', progA: [0, 0, 3, 4, 0, 5, 4, 0], progB: [5, 5, 3, 3, 1, 4, 4, 0], S: 4, ap: 6, apB: 8, half: 4, lo: 0, hi: 9,
    harp: ['strum', 'strum', 'strum', 'sparse'], harpN: 'guitare', bass: 'guitare', drone: 'bourdon', ctr: 'violon', orn: 1, rit: .3 }),
  // 10. DUBH : le noir. Notes très longues ; la sixte se lève un cycle sur deux (mineur ↔ dorien) ; retour au thème d'origine.
  P('DUBH', 54, 50, 'aeo', { lead: ['duduk', 'voix', 'duduk', 'duduk'], sc: 'aeo', cells: 'sparse', progA: [0, 0, 5, 5, 6, 6, 0, 0], progB: [2, 2, 5, 5, 4, 4, 0, 0], S: 4, ap: 6, apB: 7, half: 4, lo: -2, hi: 8,
    harp: ['sparse', 'sparse', 'bell', 'sparse'], harpN: 'harpe', bass: 'harpe', drone: 'choeur', ctr: 'choeur', orn: 0, rit: 1.2, vol: 1.5, evo: { alt: [0, 1, 0, 1] } }),
];

// =====================================================================================
GALET.style({
  id: 'AIR', fam: 'AMBIANT', bpm: 66, div: 3, swing: 0, kit: 'aucun', evolve: false, autoFx: false, waitForDancer: false, lead: 'lead',
  mix: { rv: .55, fb: .16, trim: 1.2, dl: .75 },
  transition: { piece: 'fondu', style: 'fondu' },
  voices, layers, prio, pieces: PIECES,
  map: { bright: { base: .08, light: .4, yInv: .35, stroke: .3, energy: .12 }, density: { base: .2, energy: .35, motion: .3, amb: .1, strokeFast: .2 } },

  init(k, P) {
    const x = P.x, spb = 4 * (P.div || 3), cfg = Object.assign({ mask: ALL }, x), st = { cfg, spb, cycle: -1, root: 0, mut: 0, ctrD: null, boost: 0, L: [], cur: null, lastD: null, sc: SC[cfg.sc] };
    const set = CELLS[spb][cfg.cells], cad = CELLS[spb][cfg.cells + '_c'];
    st.gen = (mask, tag) => { const c = { ...cfg, spb, cells: set, cad, mask }; return { A: genA(rng(hashS(P.n + '|A' + tag)), c), B: genB(rng(hashS(P.n + '|B' + tag)), c) } };
    st.A0 = null; st.eno = cfg.eno ? cfg.eno.map(([L, inst, o], i) => ({ L, inst, o, notes: null, plays: 0, need: 5 + ((hashS(P.n + i) >>> 3) % 6) })) : null;
    st.plan = mkPlan(cfg, 0);
    return st;
  },

  section(k, st) {
    const n = k.sec.n, cfg = st.cfg;
    if (n == 'A') { if (!k.hold || st.cycle < 0) st.cycle++; st.plan = mkPlan(cfg, st.cycle); newCycle(k, st) }
    if (n == 'A' || n == 'AR') st.cur = build(k, st, 'A'); else if (n == 'B') st.cur = build(k, st, 'B');
    if (st.eno) enoInit(k, st);
  },

  bar(k, st) {
    const cfg = st.cfg, n = k.sec.n, bi = k.sec.bi, spb = k.spb, P = st.plan, play = n == 'A' || n == 'AR' || n == 'B';
    const prog = n == 'B' ? cfg.progB : cfg.progA; st.root = play ? prog[bi] : 0;
    st.L = new Array(spb).fill(null);
    if (play && st.cur) { const bar = st.cur[bi] || []; bar.forEach((e, i) => { st.L[e.at] = Object.assign({}, e, { first: bi == 0 && i == 0, lastOfTune: bi == 7 && i == bar.length - 1, prevD: i ? bar[i - 1].d : st.lastD }); st.lastD = e.d }) }
    const t = k.t, sd = k.sd, r = st.root;
    // bourdon : tonique + quinte, toutes les deux mesures
    if (bi % 2 == 0) {
      const dur = 2 * spb * sd, a = dg(k, st, 0, -1);
      k.note('h.' + cfg.drone, t, a, .1, { d: dur, a: Math.min(1.8, dur * .4), rv: .5, prio: 2, up: cfg.droneFifth ? [[1.5, .7], [2, .45]] : [[1.5, .7]] });
    }
    // basse : tonique de l'accord sur le temps 1 (une mesure sur deux, ou chaque mesure à quatre temps)
    if (play && !cfg.noBass && P.strip < 3 && (bi % 2 == 0 || spb == 16)) k.note('b.' + cfg.bass, t, dg(k, st, r, -1), .16 * (P.strip >= 2 ? .7 : 1), { d: 2.2, ring: 3, pan: -.15, rv: .3, prio: 3 });
    // contre-chant : notes longues sur les notes d'accord, sous le chant (pont et retour, cycles 2 et 3)
    if (play && P.ctr && cfg.ctr) {
      if (cfg.ctrKind == 'tinkle') { for (const s of [spb / 2 - 1, spb - 2]) k.note('t.' + cfg.ctr, t + s * sd, dg(k, st, r + (s % 2 ? 4 : 2), 2), .07, { d: 1.2, ring: 2.6, pan: k.rnd() * .8 - .2, prio: 1 }) }
      else {
        const tones = [0, 2, 4, 7].map(j => { let d = r + j; while (d > 5) d -= 7; return d }); // notes de l'accord ramenées dans la tessiture du contre-chant
        let pick = tones[1] ?? tones[0]; if (st.ctrD != null) pick = tones.reduce((b, d) => Math.abs(d - st.ctrD) < Math.abs(b - st.ctrD) ? d : b, tones[0]);
        if (st.ctrD != null && pick == st.ctrD && k.chance(.5)) pick = tones[(tones.indexOf(pick) + 1) % tones.length];
        st.ctrD = pick; k.note('t.' + cfg.ctr, t + rub(k, st, 0), dg(k, st, pick, 0), .075, { d: spb * sd * .96, a: .5, pan: -.3, prio: 1 });
      }
    }
  },

  step(k, st) {
    const s = k.s, spb = k.spb, cfg = st.cfg, P = st.plan, n = k.sec.n, off = rub(k, st, s), play = n == 'A' || n == 'AR' || n == 'B';
    // ----- chant -----
    const e = st.L[s]; if (e && k.lay('l')) lead(k, st, e, k.t + off + .012);
    // ----- harpe composée sur la progression -----
    if (st.eno) { if (k.lay('m')) enoStep(k, st, off); return }
    if (!k.lay('m')) return;
    if (play && P.harpPat == 'arp') { const L = P.L || spb, i = (k.st % L) % PP.length; harpNote(k, st, k.t + off, PP[i], i == 0 ? .2 : .12, 1.3) }
    else {
      const tab = HP[spb] || HP[12], pat = play ? (k.M.density > .6 && P.harpPat == 'sparse' ? 'roll' : P.harpPat) : 'sparse', pt = tab[pat] || tab.sparse || [];
      for (const [at, j] of pt) if (at == s) harpNote(k, st, k.t + off, play ? (P.rot ? (j + P.rot) % 6 : j) : 2 + (j % 2), at == 0 ? .2 : .14, 0);
    }
  },

  // variation légère (drift) : on déplace une note du thème d'un degré ; le thème dérive, mais pas au retour à la maison
  vary(k, st, amt) {
    if (!st.cur || st.plan.home || st.mut >= 6) return;
    const bi = (k.rnd() * 8) | 0, b = st.cur[bi]; if (!b || !b.length) return; const i = (k.rnd() * b.length) | 0, nt = b[i]; if (bi == 7 && i == b.length - 1) return;
    const nd = nt.d + (k.chance(.5) ? 1 : -1); if (!st.cfg.mask[pcOf(nd)]) return; nt.d = nd; st.mut++;
  },

  fill(k, st) { // claquement : un glissando de harpe, une cloche au bout
    const r = st.root || 0;
    for (let j = 0; j < 8; j++) k.note('m.' + st.cfg.harpN, k.t + j * .07, dg(k, st, r + [0, 2, 4, 7, 9, 11, 14, 16][j], 0), .07 + j * .008, { d: 1.6, ring: 3, pan: -.5 + j * .14, rv: .6, prio: 2 });
    k.note('m.cloche', k.t + .62, dg(k, st, r + 18, 0), .05, { d: 3, pan: .4, rv: .8, prio: 2 });
  },
  gesture(k, st, ev) {
    if (ev.type == 'stroke') { st.boost = k.bar + 2; return false } // la caresse orne la mélodie pendant deux mesures
    return false;
  },
  free() { },
});

// =====================================================================================
// Aides
// =====================================================================================
function mkPlan(cfg, c) {
  const m = ((c % 4) + 4) % 4, home = m == 3, ev = cfg.evo || {}, at = (a, d) => (a ? a[m] : d), spb = cfg.div ? 16 : 12;
  return { c, m, home, e: Math.max(0, (c / 4) | 0), orn: cl((cfg.orn || 0) + (home ? 0 : m == 1 ? 1 : m == 2 ? 2 : 0), 0, 3), ctr: !!cfg.ctr && (m == 1 || m == 2), dbl: m == 2, dim: m >= 1, seqB: m == 1, invB: m == 2,
    lead: cfg.lead[m % cfg.lead.length], harpPat: at(cfg.harp, 'sparse'), mask: at(ev.mask, cfg.mask), L: at(ev.L, spb), strip: at(ev.strip, 0), rise: at(ev.rise, 0), alt: at(ev.alt, 0), rot: at(ev.rot, 0) };
}
// début de cycle : l'air (recomposé par le même générateur semé : même pièce, même air) et sa dérive
function newCycle(k, st) {
  const cfg = st.cfg, P = st.plan, maskEvo = !!(cfg.evo && cfg.evo.mask);
  if (!st.A0 || maskEvo) { const g = st.gen(P.mask, 'A' + (maskEvo ? P.m : 0)); st.A0 = g.A; st.B0 = g.B; if (maskEvo || !st.A) { st.A = copyBars(g.A); st.B = copyBars(g.B) } }
  if (P.home) { st.A = copyBars(st.A0); st.B = copyBars(st.B0); st.mut = 0 }
  else if (P.m == 0 && P.c > 0 && !maskEvo) { // une nouvelle époque : un pont neuf, quelques notes du thème déplacées
    const g = st.gen(P.mask, 'E' + P.e), R = rng(hashS(cfg.lead[0] + P.e)); st.B = g.B; st.mut = 0;
    for (let q = 0; q < 2; q++) { const b = st.A[1 + ((R() * 6) | 0)], nt = b[(R() * b.length) | 0], nd = nt.d + (R() < .5 ? 1 : -1); if (cfg.mask[pcOf(nd)]) nt.d = nd }
  }
  st.ctrD = null; st.lastD = null; st.sc = SC[cfg.sc]; if (P.alt && cfg.sc == 'aeo') st.sc = SC.dor;
}
// air d'une section : variations du cycle appliquées à une copie
function build(k, st, which) {
  const P = st.plan, cfg = st.cfg, spb = st.spb; let bars = copyBars(which == 'A' ? st.A : st.B); const R = rng(hashS(cfg.lead[0] + 'v' + P.c + which + k.sec.n));
  if (which == 'B') { if (P.seqB) bars = transposeBars(bars, 2); if (P.invB) bars = invertBars(bars, cfg.apB - 2) }
  if (P.rise && which == 'A') bars = transposeBars(bars, P.rise);
  if (P.dim && (P.m == 2 || k.sec.n == 'AR')) bars = dim(bars, spb, R); // cycle 2 : notes de passage partout ; cycle 1 : seulement au retour de l'air
  if (P.strip) bars = strip(bars, spb, P.strip);
  if (k.sec.n == 'AR') { const lb = bars[7], ln = lb[lb.length - 1]; if (ln) ln.len += 2 * spb } // point d'orgue : la note finale se tient jusque dans la coda
  return bars;
}
function dg(k, st, d, oct) { const sc = st.sc, o = Math.floor(d / 7); return k.key + 12 * (oct + o) + sc[pcOf(d)] }
// rubato : ralentissement en fin de phrase (la mesure paire), plus long à la fin d'une section
function rub(k, st, s) {
  const n = k.sec.n; if (n != 'A' && n != 'AR' && n != 'B') return 0; const bi = k.sec.bi, spb = k.spb, u = cl((s / spb - .5) * 2);
  return bi % 2 == 1 ? st.cfg.rit * (bi == 7 ? .26 : .11) * u * u : 0;
}
function harpNote(k, st, t, j, v, ring) {
  const cfg = st.cfg, d = st.root + TONE_IDX[j % 6]; let m = dg(k, st, d, 0); while (m > k.key + 33) m -= 12;
  k.note('m.' + cfg.harpN, t, m, v * (k.M.density > .35 ? 1 : .85) * (.85 + k.M.energy * .3) * (.9 + k.rnd() * .2), { d: ring || 1.5, ring: ring || (cfg.harpN == 'clarsach' ? 5 : 3.6), pan: ((j % 6) - 2.5) * .12, rv: .5, dl: .12 });
}
function lead(k, st, e, t) {
  const cfg = st.cfg, P = st.plan, name = 'l.' + P.lead, kind = ORN[P.lead] || 'none', sd = k.sd, orn = cl(P.orn + (k.bar < st.boost ? 1 : 0), 0, 3), R = k.rnd;
  const arch = .78 + .3 * cl((e.d - cfg.S + 1) / (cfg.ap - cfg.S + 2)), vel = .1 * arch * (.85 + .25 * k.M.energy) * (e.first ? .85 : 1);
  const m = dg(k, st, e.d, 1), d = Math.max(sd * .8, e.len * sd * .97), repeat = e.prevD != null && e.prevD == e.d;
  let tt = t, dd = d; const o = { prio: 2 };
  // ornements selon le jeu de l'instrument : coup (cut) pour les vents, roulement pour la cornemuse, glissé de départ pour archets et voix
  if (kind == 'cut' || kind == 'roll') {
    if ((repeat || (orn >= 1 && e.len <= 4 && R() < .15 + .15 * orn)) && orn >= 1) k.note(name, t - .05, dg(k, st, e.d + 2, 1), vel * .55, { d: .03, prio: 1, nr: true });
    if (kind == 'roll' && orn >= 2 && e.len >= 6 && R() < .5 + .1 * orn) { // roulement : note, voisine haute, note, voisine basse
      [e.d, e.d + 1, e.d, e.d - 1].forEach((dgr, i) => k.note(name, t + i * .075, dg(k, st, dgr, 1), vel * (i ? .6 : 1), { d: .06, prio: 1, nr: !!i }));
      tt = t + .3; dd = Math.max(.2, d - .3);
    }
  } else if (kind == 'slide' && orn >= 1 && e.len >= 3 && R() < .2 + .2 * orn) o.sl = orn >= 3 ? 1.5 : 1;
  if (orn >= 2 && kind == 'cut' && e.len >= 6 && R() < .35) k.note(name, t + d * .55, dg(k, st, e.d + 1, 1), vel * .5, { d: .05, prio: 1, nr: true }); // petit appui au milieu d'une note tenue
  o.d = dd; k.note(name, tt, m, vel, o);
  if (P.dbl) k.note('l.' + (P.lead == 'violon' ? 'flute' : 'violon'), tt + .008, m + 12, vel * .32, { d: dd, prio: 1, pan: .3, nr: true }); // doublure à l'octave
}
// ----- cellules de CEO : 7, 11 et 13 pas qui se croisent ; une cellule ne mute qu'après avoir assez tourné -----
const PENT_D = [0, 1, 2, 4, 6];
function enoInit(k, st) {
  st.eno.forEach((c, i) => { if (c.notes) return; const R = rng(hashS(k.P.n + 'cell' + i)); c.notes = Array.from({ length: c.L }, () => R() < .32 ? PENT_D[(R() * 5) | 0] + (R() < .3 ? 7 : 0) : null);
    if (!c.notes.some(x => x != null)) c.notes[0] = 0 });
}
function enoStep(k, st, off) {
  const sec = k.sec.n; if (sec == 'CODA' && k.bar % 2) return;
  st.eno.forEach((c, i) => {
    const idx = k.st % c.L;
    if (idx == 0 && k.st > 0) { c.plays++; if (c.plays >= c.need && !k.hold && !st.plan.home) { // elle « mérite » une mutation
      const q = (k.rnd() * c.L) | 0; c.notes[q] = k.chance(.4) ? null : PENT_D[(k.rnd() * 5) | 0] + (k.chance(.3) ? 7 : 0); c.plays = 0; c.need = 5 + ((k.rnd() * 6) | 0) } }
    const d = c.notes[idx]; if (d == null) return;
    k.note('m.' + c.inst, k.t + off, dg(k, st, d + (sec == 'B' && st.cfg.progB[k.sec.bi] == 6 ? -1 : 0), c.o ? 1 : 0), c.inst == 'cloche' ? .05 : .11, { d: 2, ring: 3.5, pan: (i - 1) * .55, rv: .7, dl: .2 });
  });
}
})();
