(function () {
'use strict';
const G = (typeof window != 'undefined' ? window : globalThis).GALET;
const Q = G.Q;
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
// hasard déterministe (a, b, c) → 0..1 : les ornements d'une reprise donnée sont reproductibles, mais changent d'une reprise à l'autre
const hsh = (a, b, c) => { let x = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647); x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296 };

const SH = new WeakMap();
function sh(k) { const b = k.bus.out; let s = SH.get(b); if (!s) { s = { w: {} }; SH.set(b, s) } return s }
function wave(k, key, amps) { const s = sh(k); return s.w[key] || (s.w[key] = k.bus.ctx.createPeriodicWave(new Float32Array(amps.length + 1), Float32Array.from([0, ...amps]))) }
const room = k => (k.P && k.P.x && k.P.x.room) || 1;
const kb = k => .75 + .5 * k.M.bright;
const out = (k, g, o, rv, dl, pan) => k.route(g, o.pan ?? pan ?? 0, (o.rv ?? rv) * room(k) * (.8 + .5 * k.M.space), o.dl ?? dl ?? 0);
function noiseBurst(k, t, fq, q, v, d, type = 'bandpass') { const c = k.bus.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = k.bus.noise(); f.type = type; f.frequency.value = fq; f.Q.value = q;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(f); f.connect(g); s.start(t, Math.random() * .5); s.stop(t + d + .05); return g }
function vibrato(k, t, os, d, rate, depth, delay) { if (d < delay + .1) return; const c = k.bus.ctx, l = c.createOscillator(), g = c.createGain(); l.frequency.value = rate; g.gain.setValueAtTime(0, t); g.gain.setValueAtTime(0, t + delay); g.gain.linearRampToValueAtTime(depth, t + delay + .25);
  l.connect(g); os.forEach(x => g.connect(x.detune)); l.start(t); l.stop(t + d + .5) }
function adsr(g, t, a, v, sus, hold, rel) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(v * sus, t + a, .1); g.gain.setTargetAtTime(0, t + hold, rel) }

// ---------------------------------------------------------------------------------------------
// Voix : (k, t, midi, vel, o) ; o = {d durée, a attaque, pan, rv, dl, sl glissé (demi-tons), ds double corde, acc accent}
// ---------------------------------------------------------------------------------------------
const V = {};
// Voix allégées pour le temps réel (tablette) : un oscillateur par note (harmoniques dans une onde précalculée), un filtre statique par note,
// un seul vibrato partagé par tous les instruments du bus, du bruit seulement sur les notes longues.
function vib(k) { const s = sh(k); if (s.vib) return s.vib; const c = k.bus.ctx, l = c.createOscillator(), g = c.createGain(); l.frequency.value = 5.3; g.gain.value = 9; l.connect(g); l.start(); return (s.vib = g) }
function one(k, t, f, end, pw, type, o, lp, v0) { const c = k.bus.ctx, x = c.createOscillator(); if (pw) x.setPeriodicWave(pw); else x.type = type;
  if (o.sl) { x.frequency.setValueAtTime(f * Math.pow(2, -o.sl / 12), t); x.frequency.exponentialRampToValueAtTime(f, t + .08) } else x.frequency.value = f;
  if ((o.d || 0) >= .3 && v0) vib(k).connect(x.detune); x.connect(lp); x.start(t); x.stop(end); return x }
function lpf(c, fq, q) { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = fq; lp.Q.value = q; return lp }
const nz = (k, t, fq, q, v, d) => { const g = noiseBurst(k, t, fq, q, v, d); return g };
V.flute = (k, t, m, v, o) => { const c = k.bus.ctx, f = mtof(m), d = o.d || .3, a = o.a ?? .03, end = t + a + d, g = c.createGain(), lp = lpf(c, Math.min(9000, 900 + f * 4.5 * kb(k)), .4);
  one(k, t, f, end + .15, wave(k, 'fl', [1, .16, .06, .02]), 0, o, lp, 1);
  if (d > .25) nz(k, t, f * 2.6, 1.6, v * .1, Math.min(d, .5)).connect(lp);
  adsr(g, t, a, v, .8, end, .035); lp.connect(g); out(k, g, o, .3, .06, -.1) };
V.whistle = (k, t, m, v, o) => { const c = k.bus.ctx, f = mtof(m), d = o.d || .25, a = o.a ?? .012, end = t + a + d, g = c.createGain(), lp = lpf(c, Math.min(10000, 1500 + f * 3 * kb(k)), .5);
  one(k, t, f, end + .12, wave(k, 'wh', [1, .2, .06]), 0, o, lp, 1);
  if (d > .2) nz(k, t, f * 3.2, 3, v * .15, .05).connect(lp);
  adsr(g, t, a, v * .95, .85, end, .03); lp.connect(g); out(k, g, o, .28, .05, -.1) };
V.fiddle = (k, t, m, v, o) => { const c = k.bus.ctx, d = o.d || .3, a = o.acc ? .012 : (o.a ?? .035), end = t + a + d, g = c.createGain(), pitches = o.ds ? [m, m + o.ds] : [m];
  const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1000; pk.gain.value = 5; pk.Q.value = 1;
  const lp = lpf(c, Math.min(5200, 800 + mtof(m) * 5.5 * kb(k)), .5); lp.connect(pk); pk.connect(g);
  pitches.forEach((p, j) => { const x = one(k, t, mtof(p), end + .2, 0, 'sawtooth', o, lp, !j); if (j) x.detune.value = 4 });
  if (o.acc && d > .2) nz(k, t, mtof(m) * 2.2, .9, v * .12, .06).connect(lp);
  adsr(g, t, a, v * .5, .9, end, .05); out(k, g, o, .24, .05, .05) };
V.uilleann = (k, t, m, v, o) => { const c = k.bus.ctx, f = mtof(m), d = o.d || .3, a = o.a ?? .02, end = t + a + d, g = c.createGain(), lp = lpf(c, Math.min(4200, 1400 + f * 3 * kb(k)), .8);
  const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 900; pk.gain.value = 9; pk.Q.value = 2.5; lp.connect(pk);
  one(k, t, f, end + .12, wave(k, 'uil', [1, .7, .55, .45, .4, .3, .22, .16, .1]), 0, {}, lp, 0);
  adsr(g, t, a, v * .7, .95, end, .03); pk.connect(g); out(k, g, o, .22, .04, .1) };
V.accordion = (k, t, m, v, o) => { const c = k.bus.ctx, f = mtof(m), d = o.d || .3, a = o.a ?? .03, end = t + a + d, g = c.createGain(), lp = lpf(c, Math.min(4600, 1200 + f * 4 * kb(k)), .5);
  const x = one(k, t, f, end + .2, 0, 'sawtooth', {}, lp, 0); x.detune.value = -8; const y = one(k, t, f, end + .2, wave(k, 'acc', [1, .3, .1]), 0, {}, lp, 0); y.detune.value = 8;
  adsr(g, t, a, v * .5, .9, end, .06); lp.connect(g); out(k, g, o, .22, .04, -.2) };
function plk(k, t, m, v, o, P) { const c = k.bus.ctx, f = mtof(m); let dec = P.dec * cl(1 + (52 - m) / 50, .6, 1.8); if (o.d && P.damp) dec = Math.min(dec, Math.max(.12, o.d * 2.2));
  const g = c.createGain(), lp = lpf(c, Math.min(9000, Math.max(300, (P.f0 * P.f1) ** .5 * kb(k) * (.6 + v * 1.6))), P.q || .7);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * P.g, t + .003); g.gain.setTargetAtTime(0, t + .004, dec / 4.2);
  const x = c.createOscillator(); x.setPeriodicWave(wave(k, P.key, P.w)); x.frequency.value = f; x.connect(lp); x.start(t); x.stop(t + dec * 1.3 + .1);
  lp.connect(g); out(k, g, o, P.rv, P.dl, 0) }
const HARP = { key: 'harp', w: [1, .55, .4, .25, .15, .09, .05], f0: 5200, f1: 800, dec: 2.2, g: .55, rv: .35, dl: .12 };
V.harp = (k, t, m, v, o) => plk(k, t, m, v, o, HARP);
V.harpL = (k, t, m, v, o) => plk(k, t, m, v * 1.1, o, HARP);
V.bouzouki = (k, t, m, v, o) => plk(k, t, m, v, o, { key: 'bzk', w: [1, .6, .42, .3, .22, .16, .11, .08, .3], f0: 3200, f1: 650, dec: 1, g: .5, rv: .22, dl: .08, damp: 1 });
V.guitar = (k, t, m, v, o) => plk(k, t, m, v, o, { key: 'gtr', w: [1, .5, .3, .18, .1, .06], f0: 2400, f1: 500, dec: 1.2, g: .55, rv: .2, dl: .06, damp: 1 });
V.banjo = (k, t, m, v, o) => plk(k, t, m, v * 1.05, o, { key: 'bnj', w: [1, .9, .7, .5, .4, .3, .25, .2], f0: 5600, f1: 1800, dec: .32, g: .5, q: 1.2, rv: .16, dl: .05, damp: 1 });
V.bourdon = (k, t, m, v, o) => { const c = k.bus.ctx, f = mtof(m), d = o.d || 4, g = c.createGain(), lp = lpf(c, 420 + 400 * k.M.bright, .6);
  const x = c.createOscillator(), y = c.createOscillator(); x.setPeriodicWave(wave(k, 'bd', [1, .6, .4, .5, .2, .15])); y.type = 'sawtooth'; x.frequency.value = f; y.frequency.value = f * 1.5; x.detune.value = -4; y.detune.value = 3;
  const gy = c.createGain(); gy.gain.value = .25; x.connect(lp); y.connect(gy); gy.connect(lp); x.start(t); y.start(t); x.stop(t + d + 2.5); y.stop(t + d + 2.5);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 1.1); g.gain.setValueAtTime(v, t + d); g.gain.setTargetAtTime(0, t + d, .5); lp.connect(g); out(k, g, o, .25, 0, 0); if (o.reg) o.reg.push(g) };
V.foot = (k, t, m, v, o) => { const c = k.bus.ctx, x = c.createOscillator(), g = c.createGain(); x.frequency.setValueAtTime(95, t); x.frequency.exponentialRampToValueAtTime(52, t + .07); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .9, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + .12);
  x.connect(g); x.start(t); x.stop(t + .15); out(k, g, o, .1, 0, .15) };
// seconde voix (préfixe x) : mêmes instruments, jouée en doublure décalée
['flute', 'whistle', 'fiddle', 'uilleann', 'accordion', 'banjo'].forEach(n => { V['x' + n] = V[n] });
V.accC = V.accordion;

// Bodhrán : kick = baguette vers le bas, snare = vers le haut, hat = effleurement, rim = cadre, tom = main gauche
function skin(k, t, v, f0, f1, d, nzv, pan) { const c = k.bus.ctx, x = c.createOscillator(), g = c.createGain();
  x.frequency.setValueAtTime(f0, t); x.frequency.exponentialRampToValueAtTime(f1, t + .08);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + d); x.connect(g); x.start(t); x.stop(t + d + .05);
  if (nzv && v > .3) noiseBurst(k, t, 420, 1, v * nzv, .03).connect(g); k.route(g, pan, .14, 0) }
G.DRUMS.irlande = {
  kick: (k, t, v, o) => skin(k, t, v * 1.15, o.f || 112, (o.f || 112) * .6, .34, .55, .05),
  snare: (k, t, v, o) => skin(k, t, v * .8, (o.f || 112) * 1.55, (o.f || 112) * 1.25, .16, .7, .1),
  hat: (k, t, v) => k.route(noiseBurst(k, t, 1700, 1.5, v * .9, .03), .1, .1, 0),
  ohat: (k, t, v) => k.route(noiseBurst(k, t, 1600, 1.2, v * .6, .09), .1, .1, 0),
  rim: (k, t, v) => k.route(noiseBurst(k, t, 2300, 5, v * 1.3, .05), .1, .08, 0),
  tom: (k, t, v, o) => skin(k, t, v, o.f || 130, (o.f || 130) * .8, .22, 0, o.pan || .1),
  perc: (k, t, v, o) => V.foot(k, t, 0, v, o),
  shaker: (k, t, v) => k.route(noiseBurst(k, t, 1500, 3, v * .6, .03), .2, .05, 0),
  clap: (k, t, v) => { for (let j = 0; j < 2; j++) k.route(noiseBurst(k, t + j * .012, 1500, 3, v * .5, .015), .2, .05, 0) },
  crash: () => { },
};

// ---------------------------------------------------------------------------------------------
// Danses. u = pas du moteur par croche, eb = croches par mesure de la danse, pb = mesures du moteur par partie (A ou B),
// grp = croches par groupe fort, cells = rythmes d'une mesure (en croches), end = rythmes de cadence,
// gtr = motif d'accompagnement (b basse, D/F/d accords), bod = motif de bodhrán (D bas, u haut, t effleurement), foot = pied.
// ---------------------------------------------------------------------------------------------
const TYPES = {
  jig:   { u: 1, eb: 6, pb: 4, grp: 3, cells: [[1, 1, 1, 1, 1, 1], [3, 1, 1, 1], [1, 1, 1, 3], [3, 3], [2, 1, 2, 1], [1, 2, 1, 2], [2, 1, 1, 1, 1], [1, 1, 2, 1, 1]], w: [4, 3, 2, 1, 2, 1, 1, 1], end: [[3, 3], [2, 1, 3]], gtr: 'b.dF.d', bod: 'DtuDtu', foot: 'x..x..' },
  slip:  { u: 1, eb: 9, pb: 2, grp: 3, cells: [[3, 3, 3], [1, 1, 1, 1, 1, 1, 1, 1, 1], [2, 1, 3, 1, 1, 1], [3, 1, 1, 1, 3], [1, 1, 1, 3, 3], [3, 2, 1, 3]], w: [4, 2, 1, 2, 2, 1], end: [[3, 3, 3], [3, 2, 1, 3]], gtr: 'b.dF.dF.d', bod: 'DtuDtuDtu', foot: 'x..x..x..' },
  reel:  { u: 2, eb: 8, pb: 8, grp: 2, cells: [[1, 1, 1, 1, 1, 1, 1, 1], [2, 1, 1, 2, 1, 1], [1, 1, 2, 1, 1, 2], [2, 2, 1, 1, 1, 1], [1, 1, 1, 1, 2, 2], [2, 1, 1, 1, 1, 2], [1, 1, 1, 1, 1, 1, 2]], w: [5, 2, 2, 2, 2, 1, 1], end: [[2, 2, 4], [1, 1, 2, 4], [4, 4]], gtr: 'b.D.f.D.', bod: 'DutuDutu', foot: 'x.x.x.x.' },
  horn:  { u: 2, eb: 8, pb: 8, grp: 2, cells: [[3, 1, 3, 1], [2, 1, 2, 1, 2], [1, 1, 1, 1, 1, 1, 1, 1], [2, 1, 1, 1, 1, 2], [3, 1, 2, 2]], w: [4, 2, 2, 1, 1], end: [[2, 2, 4], [3, 1, 4]], gtr: 'b.D.f.Dd', bod: 'D.utD.uu', foot: 'x.x.x.x.' },
  polka: { u: 2, eb: 4, pb: 4, grp: 2, cells: [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [2, 2], [1, 1, 1, 1]], w: [3, 2, 2, 2, 1], end: [[2, 2], [1, 1, 2]], gtr: 'bdFd', bod: 'DuDu', foot: 'x.x.' },
};
const PROGS = { m: [[0, 0, 6, 6, 0, 0, 6, 0], [0, 6, 0, 6, 0, 6, 3, 0], [0, 0, 6, 3, 0, 0, 6, 0]], M: [[0, 0, 3, 4, 0, 0, 4, 0], [0, 3, 0, 4, 0, 3, 4, 0], [0, 0, 4, 4, 0, 0, 3, 0]], X: [[0, 0, 6, 6, 0, 0, 6, 0], [0, 6, 0, 6, 0, 6, 3, 0], [0, 0, 3, 3, 0, 0, 4, 0]] };
const famOf = mo => mo == 'ion' || mo == 'lyd' ? 'M' : mo == 'mix' ? 'X' : 'm';
const wpick = (r, a, w) => { let s = 0; for (const x of w) s += x; let q = r() * s; for (let i = 0; i < a.length; i++) { q -= w[i]; if (q <= 0) return a[i] } return a[0] };

// une partie (A ou B) : 8 mesures de danse ; phrases 1-2 / 3-4 / reprise de 1-2 / cadence ; temps forts sur les notes de l'accord
function genPart(r, T, kind, prog) {
  const lo = kind ? 3 : 0, hi = kind ? 12 : 9, bars = [], c0 = wpick(r, T.cells, T.w), c1 = wpick(r, T.cells, T.w), c2 = wpick(r, T.cells, T.w), c2b = r() < .5 ? c2 : wpick(r, T.cells, T.w), E1 = T.end[(r() * T.end.length) | 0], E2 = T.end[(r() * T.end.length) | 0];
  const rh = [c0, c1, c2, E1, c0, c1, c2b, E2];
  const tones = ch => { const a = []; for (let o = -7; o <= 14; o += 7) [0, 2, 4].forEach(i => { const d = ch + i + o; if (d >= lo && d <= hi) a.push(d) }); return a };
  let cur = [0, 2, 4, 7][(r() * 4) | 0] + (kind ? 4 : 0);
  for (let b = 0; b < 8; b++) {
    const list = []; let e = 0; rh[b].forEach(l => { list.push({ e: b * T.eb + e, l, str: (e % T.grp) == 0, d: 0 }); e += l });
    // temps forts : une note de l'accord, presque toujours différente de la précédente (le plus souvent la plus proche, sinon un saut de tierce ou de quarte)
    const start = cur;
    list.forEach(n => { if (n.str) { const tn = tones(prog[b]).filter(x => x != cur && Math.abs(x - cur) <= 5).sort((a, c) => Math.abs(a - cur) - Math.abs(c - cur)), q = r(); const all = tones(prog[b]);
      const p = tn.length && q < .85 ? tn[q < .45 ? 0 : Math.min(1, tn.length - 1)] : all[(r() * all.length) | 0]; n.d = p; cur = p } });
    // temps faibles : notes de passage vers le prochain temps fort ; si on y est déjà, bordure (voisine) puis retour
    const endC = cur; cur = start;
    list.forEach((n, i) => { if (n.str) { cur = n.d; return } const nx = list.slice(i + 1).find(x => x.str), tgt = nx ? nx.d : endC, dir = Math.sign(tgt - cur), q = r();
      const mv = dir != 0 ? (q < .78 ? dir : -dir) : (q < .5 ? 1 : -1); cur = cl(cur + mv, lo, hi); n.d = cur });
    cur = endC;
    list.forEach(n => bars.push(n));
  }
  const byBar = b => bars.filter(n => Math.floor(n.e / T.eb) == b);
  const copy = (from, to, sh) => { const src = byBar(from), dst = byBar(to); if (src.length == dst.length) dst.forEach((n, i) => n.d = cl(src[i].d + sh, lo, hi)) };
  if (r() < .55) copy(0, 2, cl(prog[2] - prog[0], -2, 2));
  copy(0, 4, 0); copy(1, 5, 0);
  const b5 = byBar(5); if (b5.length && r() < .5) b5[b5.length - 1].d += r() < .5 ? 1 : -1;
  const a3 = byBar(3), a7 = byBar(7); a3[a3.length - 1].d = kind ? [2, 4][(r() * 2) | 0] + 4 : [1, 4][(r() * 2) | 0]; a7[a7.length - 1].d = kind ? [0, 7][(r() * 2) | 0] : [0, 4][(r() * 2) | 0];
  bars.forEach((n, i) => { n.rep = i > 0 && bars[i - 1].d == n.d; n.p = n.e * T.u; n.ls = n.l * T.u });
  return bars;
}
function genTune(k, st) {
  const T = st.T, r = k.rnd, P = PROGS[famOf(st.P.mo)], pa = P[(r() * P.length) | 0], pb = P[(r() * P.length) | 0];
  const A = genPart(r, T, 0, pa), B = genPart(r, T, 1, pb), size = T.pb * 4 * (st.spbE), mk = notes => { const m = new Array(size).fill(null); notes.forEach(n => { if (n.p < size) m[n.p] = n }); return m };
  return { notes: [A, B], map: [mk(A), mk(B)], prog: [pa, pb] };
}
// air lent : 4 phrases de 4 mesures (A A' B A''), en arche, longues notes, respirations ; mesure du moteur = 16 pas
const ACELLS = [[8, 4, 4], [6, 2, 4, 4], [4, 4, 8], [12, 4], [8, 8], [4, 4, 4, 4], [10, 2, 4], [6, 6, 4]];
const AIRPROG = [0, 0, 6, 6, 0, 5, 6, 6, 3, 3, 0, 0, 0, 6, 0, 0];
function genAir(k) {
  const r = k.rnd, notes = [];
  const mk = (peak, endD, start) => { const cells = []; for (let b = 0; b < 4; b++) cells.push(b == 3 ? [[12, 4], [16], [8, 8]][(r() * 3) | 0] : ACELLS[(r() * ACELLS.length) | 0]);
    const flat = []; cells.forEach((c, b) => { let o = 0; c.forEach(l => { flat.push({ p: b * 16 + o, ls: l }); o += l }) });
    flat.forEach((n, i) => { const x = i / (flat.length - 1), arch = x < .55 ? start + (peak - start) * (x / .55) : peak + (endD - peak) * ((x - .55) / .45); n.d = Math.round(arch + (i < flat.length - 1 && r() < .4 ? (r() < .5 ? -1 : 1) : 0)) });
    flat[flat.length - 1].d = endD; flat.forEach(n => { n.str = n.p % 8 == 0 }); return flat };
  const A = mk(5, 1, [0, 2, 4][(r() * 3) | 0]), A2 = A.map(n => Object.assign({}, n)), B = mk(8, 2, 4), A3 = A.map(n => Object.assign({}, n));
  A2[A2.length - 1].d = 4; A3[A3.length - 1].d = 0; if (A2.length > 2) A2[A2.length - 2].d += 1;
  [A, A2, B, A3].forEach((ph, i) => ph.forEach(n => notes.push(Object.assign({}, n, { p: n.p + 64 * i })))); notes.forEach((n, i) => { n.rep = i > 0 && notes[i - 1].d == n.d });
  const map = new Array(256).fill(null); notes.forEach(n => { if (n.p < 256) map[n.p] = n });
  return { notes: [notes], map: [map], prog: [AIRPROG] };
}

// ---------------------------------------------------------------------------------------------
// Jeu : une note du thème avec ses ornements, selon le niveau de reprise (st.lvl)
//   0 : thème nu ; 1 : cuts sur les notes répétées, seconde voix ; 2 : rolls sur les notes longues, glissés ; 3 : plus dense, B à l'octave
// ---------------------------------------------------------------------------------------------
function perform(k, st, role, n, t0, o) {
  const sd = k.sd, len = n.ls * sd, lvl = st.lvl + (st.boost > 0 ? 1 : 0) + (k.M.drift > .55 ? 1 : 0), seed = st.tn * 11 + st.pass * 5, h = i => hsh(seed + (o.salt || 0), n.p + i * 97, st.vv);
  let d = n.d + (o.oct || 0); const kind = role.replace(/^x/, '');
  if (lvl >= 1 && !n.str && len < .3 && h(7) < .1 * lvl && !n.rep) d += h(8) < .5 ? 1 : -1;
  const m = k.deg(d, st.mo), up = k.deg(d + 1, st.mo), dn = k.deg(d - 1, st.mo), E = k.M.energy, acc = n.str ? 1 : .72;
  const v = o.v * (.78 + .3 * E) * (.82 + .26 * acc) * (o.dyn || 1), leg = kind == 'fiddle' || kind == 'accordion' || kind == 'harpL' ? .99 : .93, note = (t, mm, vv, dd, oo) => k.note(role, t, mm, vv, Object.assign({ d: dd, pan: o.pan }, oo));
  const canRoll = kind == 'flute' || kind == 'whistle' || kind == 'uilleann';
  if (kind == 'harpL') { note(t0, m, v, len, { rk: 1 }); return }
  if (lvl >= 2 && len >= .3 && h(1) < .22 + .2 * lvl) {
    if (canRoll) { note(t0, m, v, .055, { prio: 1 }); note(t0 + .055, up, v * .7, .03, { nr: 1, prio: 1 }); note(t0 + .085, m, v * .85, .05, { nr: 1, prio: 1 }); note(t0 + .135, dn, v * .7, .03, { nr: 1, prio: 1 }); note(t0 + .165, m, v, len * leg - .165, { nr: 1 }) }
    else { const q = .075; note(t0, m, v * 1.1, q, { acc: 1 }); note(t0 + q, up, v * .75, q * .6, { nr: 1, prio: 1 }); note(t0 + q * 1.6, m, v * .9, q, { nr: 1, prio: 1 }); note(t0 + q * 2.6, m, v, len * leg - q * 2.6, { nr: 1 }) }
    return }
  if (lvl >= 1 && (n.rep || h(2) < .12 * lvl) && len > .12) { const g = .028; note(t0, up, v * .6, g, { nr: 1, prio: 1 }); note(t0 + g, m, v, len * leg - g, { acc: n.str ? 1 : 0 }); return }
  const sl = lvl >= 2 && len > .45 && h(3) < .25 && (kind == 'fiddle' || kind == 'whistle' || kind == 'flute') ? 1.2 : 0;
  note(t0, m, v, len * leg, { acc: n.str && kind == 'fiddle' ? 1 : 0, sl, ds: o.ds && lvl >= 1 && n.str ? o.ds : 0 });
}
// accord (degrés) → notes MIDI ; sus : accord DADGAD sans tierce (plus ouvert)
const chordN = (k, st, r, sus) => sus ? [k.deg(r + 4, st.mo - 1), k.deg(r + 7, st.mo - 1), k.deg(r + 11, st.mo - 1)] : [k.deg(r + 4, st.mo - 1), k.deg(r + 7, st.mo - 1), k.deg(r + 9, st.mo - 1)];
function strum(k, t, notes, v, dir, role, d) { const seq = dir > 0 ? notes : notes.slice().reverse(); seq.forEach((m, i) => k.note(role, t + i * .011, m, v * (.8 + .2 * i / seq.length), { d, pan: -.3 + i * .1, nr: i > 0, prio: 2 })) }

// ---------------------------------------------------------------------------------------------
// Les 10 pièces. Forme : INTRO (le lead seul joue la partie A), T1, T2… (les airs du set ; chaque air garde son compte de mesures
// d'une section à l'autre, donc la reprise suivante est plus ornée), AIR (air lent), CODA (la partie B, le lead seul).
// Couches : l lead, h seconde voix + accordéon de fond, m guitare/bouzouki, b bourdon, d bodhrán, t pied (ou harpe).
// x : type de danse, n airs, lead[] (instruments qui se relaient), h seconde voix, gtr, sus (accords DADGAD), sw (balancement),
//     orn (niveau d'ornement de départ), room (acoustique), harp (arpèges), bed (accordéon de fond), swap (B joué par l'autre instrument), ds (double cordes), ob (B à l'octave)
// ---------------------------------------------------------------------------------------------
const D = (p, div) => Object.assign(p, { div });
const PIECES = [
  D(Q('BALLYSHANE', 116, 50, 'mix', 'INTRO 4 lb e2|T1 16 lbm e4|T1 16 lbmd e5|T2 32 lbmhd e6|T3 32 lbmhdt e8 t2|CODA 4 l e2|@1', '', { type: 'jig', n: 3, lead: ['flute', 'fiddle', 'flute'], h: 'whistle', gtr: 'guitar', sus: 1, sw: 0, room: 1, ob: 1 }), 3),
  D(Q('KILLARNEY', 39, 52, 'dor', 'INTRO 4 lt e2|T1 8 ltb e3|T1 8 ltbm e4|T2 16 ltbmhd e5|T1 8 ltb e3|CODA 4 l e2|@1', '', { type: 'slip', n: 2, lead: ['uilleann', 'flute'], h: 'fiddle', gtr: 'bouzouki', harp: 'arp', room: 1.3, sw: 0 }), 9),
  D(Q('CONNEMARA', 112, 43, 'mix', 'INTRO 8 lb e2|T1 16 lbm e4|T1 16 lbmd e5|T2 32 lbmhd e6|T3 32 lbmhdt e8 t2|CODA 8 l e2|@1', '', { type: 'reel', n: 3, lead: ['uilleann', 'banjo', 'uilleann'], h: 'fiddle', gtr: 'bouzouki', sw: .06, room: 1 }), 4),
  D(Q('DOOLIN', 106, 50, 'dor', 'INTRO 8 l e2|T1 16 lm e3|T1 16 lmh e4|T2 32 lmhdt e6|T3 32 lmbhdt e7|CODA 8 l e2|@1', '', { type: 'reel', n: 3, lead: ['accordion', 'banjo'], swap: 1, h: 'fiddle', gtr: 'guitar', sw: .05, room: .8, bed: 1 }), 4),
  D(Q('INISHMORE', 56, 50, 'dor', 'INTRO 4 lb e1|AIR 16 lb e2|AIR 16 lbt e3|AIR2 16 lbth e4|AIR 16 lbt e3|CODA 4 l e1|@1', '', { type: 'air', n: 2, lead: ['flute', 'uilleann', 'flute'], h: 'fiddle', harp: 'arp', room: 1.8, bed: 1 }), 4),
  D(Q('KERRY', 92, 50, 'ion', 'INTRO 8 lb e2|T1 16 lbm e4|T1 16 lbmd e5|T2 32 lbmhd e6|T1 16 lbmhdt e7|CODA 8 l e2|@1', '', { type: 'horn', n: 2, lead: ['fiddle', 'flute'], h: 'flute', gtr: 'guitar', sw: .33, room: 1 }), 4),
  D(Q('GALWAY', 120, 55, 'ion', 'INTRO 4 lb e2|T1 16 lbmd e5|T2 16 lbmhdt e7|T3 16 lbmhdt e8 t2|T1 16 lbmd e6|CODA 4 l e2|@1', '', { type: 'polka', n: 3, lead: ['accordion', 'fiddle'], h: 'fiddle', gtr: 'guitar', sw: .1, orn: 1, room: .8, bed: 1 }), 4),
  D(Q('DONEGAL', 128, 57, 'dor', 'INTRO 8 l e2|T1 16 lbm e5|T1 16 lbmd e6|T2 32 lbmhdt e8|T3 32 lbmhdt e9 t2|CODA 8 l e3|@1', '', { type: 'reel', n: 3, lead: ['fiddle'], h: 'whistle', ds: 7, gtr: 'bouzouki', sw: .04, orn: 1, room: 1, ob: 1 }), 4),
  D(Q('TARA', 78, 55, 'ion', 'INTRO 4 lt e1|T1 16 lt e2|T1 16 ltb e3|T2 32 lthb e4|T1 16 ltb e3|CODA 4 l e1|@1', '', { type: 'jig', n: 2, lead: ['harpL'], h: 'fiddle', harp: 'arp', gtr: 'guitar', sw: 0, room: 1.6, bed: 1 }), 3),
  D(Q('SLIGO', 110, 55, 'mix', 'INTRO 8 l e2|T1 16 l e2|T2 16 lb e3|T3 16 lbm e4|T4 16 lbmh e5|T5 32 lbmhdt e8|T5 16 lbmhd e6|CODA 8 l e2|@0', '', { type: 'reel', n: 5, lead: ['whistle', 'fiddle', 'flute', 'accordion', 'uilleann'], h: 'fiddle', gtr: 'bouzouki', sw: .06, room: 1.1, bed: 1, ob: 1 }), 4),
];

GALET.style({
  id: 'IRLANDE', fam: 'MONDE', bpm: 112, div: 3, swing: 0, kit: 'irlande', groove: 'droit', autoFx: false, evolve: false, waitForDancer: false,
  mix: { rv: .3, fb: .1, trim: 3, dl: .75 }, transition: { piece: 'fondu', style: 'fondu' },
  ens: {},
  layers: { flute: 'l', whistle: 'l', fiddle: 'l', uilleann: 'l', accordion: 'l', banjo: 'l', harpL: 'l', xflute: 'h', xwhistle: 'h', xfiddle: 'h', xuilleann: 'h', xaccordion: 'h', xbanjo: 'h', accC: 'h',
    guitar: 'm', bouzouki: 'm', bourdon: 'b', harp: 't', foot: 't' },
  prio: { flute: 3, whistle: 3, fiddle: 3, uilleann: 3, accordion: 3, banjo: 3, harpL: 3, xflute: 2, xwhistle: 2, xfiddle: 2, xuilleann: 2, xaccordion: 2, xbanjo: 2, accC: 1, guitar: 2, bouzouki: 2, bourdon: 2, harp: 1, foot: 1 },
  voices: V, pieces: PIECES,
  map: { drift: { base: .06, motion: .35, impulse: .5 } },
  init(k, P) {
    const x = P.x, T = TYPES[x.type] || TYPES.jig, st = { P, x, T, spbE: 4 * (P.div || 3), tunes: [], tb: {}, cnt: {}, drones: [], boost: 0, vv: 0, kind: 'tune', tn: 0, ib: -1, lb: 0, ph: 0, pass: 0, lvl: 0, mo: Math.round((64 - P.key) / 12), lead: 'flute', last: 0 };
    for (let i = 0; i < (x.n || 2); i++) st.tunes.push(x.type == 'air' ? genAir(k) : genTune(k, st));
    st.cur = st.tunes[0];
    return st;
  },
  section(k, st) {
    const n = k.sec.n, m = /^T(\d+)/.exec(n), ai = /^AIR(\d*)/.exec(n); st.ib = -1;
    if (/^INTRO/.test(n)) { st.kind = 'intro'; st.tn = 0 }
    else if (/^CODA/.test(n)) { st.kind = 'coda'; st.tn = st.last }
    else if (ai) { st.kind = 'tune'; st.tn = ((+(ai[1] || 1)) - 1) % st.tunes.length; st.last = st.tn }
    else if (m) { st.kind = 'tune'; st.tn = (+m[1] - 1) % st.tunes.length; st.last = st.tn }
    else { st.kind = 'tune'; st.tn = 0 }
    st.cur = st.tunes[st.tn];
  },
  bar(k, st) {
    const T = st.T, air = st.x.type == 'air', x = st.x; st.ib++; if (st.boost > 0) st.boost--;
    if (st.kind == 'intro') { st.ph = 0; st.lb = st.ib % (air ? 16 : T.pb); st.pass = 0; st.lvl = 0 }
    else if (st.kind == 'coda') { st.ph = air ? 0 : 1; st.lb = st.ib % (air ? 16 : T.pb); st.pass = 1; st.lvl = 1 }
    else { const cb = st.tb[st.tn] = (st.tb[st.tn] == null ? -1 : st.tb[st.tn]) + 1, per = air ? 16 : 4 * T.pb, pb = cb % per;
      st.ph = air ? 0 : (pb < 2 * T.pb ? 0 : 1); st.lb = air ? pb : pb % T.pb; st.pass = Math.floor(cb / per); st.lvl = cl(st.pass + (x.orn || 0), 0, 3) }
    const ld = x.lead; st.lead = ld[(st.tn + st.pass) % ld.length]; if (x.swap && st.ph == 1) st.lead = ld[(st.tn + st.pass + 1) % ld.length];
    st.hv = x.h ? 'x' + x.h : null; st.cur = st.tunes[st.tn];
    if (st.ib % 8 == 0) k.note('bourdon', k.t, k.deg(0, st.mo - 2), .09, { d: 8 * k.spb * k.sd + 1.2, reg: st.drones });
  },
  step(k, st) {
    const T = st.T, x = st.x, E = k.M.energy, s = k.s, sd = k.sd, u = T.u, cur = st.cur; if (!cur) return;
    const pos = st.lb * k.spb + s;
    if (x.type == 'air') return airStep(k, st, pos);
    const note = cur.map[st.ph][pos], onE = pos % u == 0, e = Math.floor(pos / u), ebi = e % T.eb, tbar = Math.floor(e / T.eb), t0 = k.t + (onE && e % 2 == 1 ? (x.sw || 0) * u * sd : 0);
    if (note) {
      const oc = x.ob && st.pass >= 3 && st.ph == 1 ? 7 : 0;
      perform(k, st, st.lead, note, t0, { v: .26, oct: oc, ds: x.ds, pan: -.08 });
      if (st.hv) perform(k, st, st.hv, note, t0 + .012 + hsh(st.tn, pos, 3) * .01, { v: .15, oct: (x.h == 'whistle' && st.lvl >= 2) ? 7 : 0, salt: 41, pan: .25, dyn: .85 });
    }
    if (!onE) return;
    const ch = cur.prog[st.ph][tbar % 8], pat = T.gtr[ebi], gr = x.gtr || 'guitar', gv = .1 + .06 * E;
    if (pat == 'b') k.note(gr, t0, k.deg(ch, st.mo - 2), gv * 1.3, { d: sd * u * 2, prio: 2 });
    else if (pat == 'F') { k.note(gr, t0, k.deg(ch + 4, st.mo - 2), gv, { d: sd * u * 2, prio: 2 }); strum(k, t0, chordN(k, st, ch, x.sus), gv * .75, 1, gr, sd * u * 2) }
    else if (pat == 'D') strum(k, t0, chordN(k, st, ch, x.sus), gv * .9, 1, gr, sd * u * 2);
    else if (pat == 'd' || (E > .62 && ebi % 2 == 1 && hsh(st.tn, pos, st.vv) < .4 * k.M.density)) strum(k, t0 + .01, chordN(k, st, ch, x.sus).slice(1), gv * .5, -1, gr, sd * u);
    if (x.bed && ebi == 0 && k.lay('h')) chordN(k, st, ch, 0).forEach((m, i) => k.note('accC', t0, m + 12, .035, { d: sd * u * T.eb * .95, a: .15, pan: -.25 + i * .1, nr: 1 }));
    if (x.harp && ebi % 2 == 0) { const ar = [0, 2, 4, 7, 4, 2], dd = ar[((ebi / 2) + tbar) % ar.length]; k.note('harp', t0, k.deg(ch + dd, st.mo - (dd < 3 ? 1 : 0)), .11, { pan: .3, nr: 1 }) }
    bodStep(k, st, ebi, tbar, t0, E);
    if (T.foot[ebi] == 'x' && E > .55) k.note('foot', t0, 0, .12 + .08 * E, { nr: 1 });
  },
  vary(k, st) { st.vv++; if (st.cur && st.cur.notes && st.cur.notes[1]) { const A = st.cur.notes[(k.rnd() * 2) | 0], n = A[(k.rnd() * A.length) | 0]; if (n && !n.str && n.ls * k.sd < .25) n.d = cl(n.d + (k.rnd() < .5 ? -1 : 1), 0, 12) } }, // dérive lente : une note faible bouge, le thème reste reconnaissable
  fill(k, st) { for (let j = 0; j < 6; j++) k.drum(j % 2 ? 'snare' : 'tom', k.t + (k.spb - 6 + j) * k.sd, .5, { f: 100 + j * 12 }); st.boost = 2 },
  gesture(k, st, ev) { if (ev.type == 'hit' || ev.type == 'tap3') st.boost = 3; return false },
  free(k, st) { st.drones.forEach(g => { try { g.gain.cancelScheduledValues(k.t); g.gain.setTargetAtTime(0, k.t, .12) } catch (e) { } }); st.drones.length = 0 },
});

function bodStep(k, st, ebi, tbar, t0, E) {
  const T = st.T, p = T.bod[ebi]; if (!p || p == '.') return; const vel = .34 + .5 * E;
  if (tbar == 7 && st.lb == T.pb - 1 && ebi >= T.eb - 3 && E > .5 && st.pass >= 1) { k.drum('tom', t0, vel, { f: 100 + 12 * (ebi - (T.eb - 3)) }); return }
  if (E < .25 && ebi != 0) return; if (E < .45 && p == 't') return;
  k.drum(p == 'D' ? 'kick' : p == 'u' ? 'snare' : p == 'r' ? 'rim' : 'hat', t0, vel * (ebi == 0 ? 1.12 : 1) * (p == 't' ? .5 : 1), { f: 100 + (st.cur.prog[st.ph][tbar % 8] || 0) * 3 });
}
function airStep(k, st, pos) {
  const x = st.x, cur = st.cur, note = cur.map[0][pos], sd = k.sd, E = k.M.energy;
  if (note) { perform(k, st, st.lead, note, k.t + hsh(st.tn, pos, 9) * .015, { v: .24, pan: -.08, dyn: .9 });
    if (st.hv && st.lvl >= 1 && k.lay('h')) perform(k, st, st.hv, note, k.t + .02 + hsh(st.tn, pos, 4) * .02, { v: .12, salt: 17, pan: .25, dyn: .85 }) }
  const ch = AIRPROG[st.lb % 16];
  if (k.s % 2 == 0 && x.harp) { const ar = [0, 2, 4, 7, 4, 2, 4, 2], dd = ar[(k.s / 2) % 8]; k.note('harp', k.t, k.deg(ch + dd, st.mo - (dd < 3 ? 1 : 0)), .1 + .03 * E, { pan: .3, nr: 1 }) }
  if (k.s == 0 && x.bed && k.lay('h')) [0, 2, 4].forEach((d, i) => k.note('accC', k.t, k.deg(ch + d, st.mo), .035, { d: k.spb * sd * .98, a: .5, pan: -.25 + i * .1, nr: 1 }));
}
// Coût ESP32 (budget 12 voix) : 3 à 5 instruments par pièce, sans échantillon. Harpe, bouzouki, guitare, banjo = une onde précalculée + 1 filtre ;
// bodhrán = 1 oscillateur (+ bruit sur les coups forts) ; bourdon = une voix de 2 oscillateurs. Les ornements (cuts, rolls) ont la priorité 1 : ils sautent d'abord quand le budget est plein.
})();
