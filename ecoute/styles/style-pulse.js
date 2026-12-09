(function () {
'use strict';
const G = (typeof window != 'undefined' ? window : globalThis).GALET;
const Q = G.Q;
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

// ---------------------------------------------------------------------------------------------
// VOIX
// ---------------------------------------------------------------------------------------------
function puOsc(c, type, f, det) { const o = c.createOscillator(); o.type = type; o.frequency.value = f; if (det) o.detune.value = det; return o }
// Barres et lames : somme de partiels sinusoïdaux inharmoniques, chacun avec sa propre chute.
const PU_MAT = {
  mar: { r: [1, 3.93, 9.2], a: [1, .34, .1], d: [1.1, .3, .1] },
  xyl: { r: [1, 3.1, 7.2], a: [1, .45, .15], d: [.45, .14, .05] },
  vib: { r: [1, 4.01, 10.2], a: [1, .22, .07], d: [3, .6, .15], trem: 1 },
  cel: { r: [1, 4.1, 8.7, 13.2], a: [1, .35, .15, .06], d: [1.8, .7, .3, .12] },
  stl: { r: [1, 2.005, 3.01, 4.2], a: [1, .75, .35, .18], d: [1.6, 1.2, .7, .35], det: 1 },
  kal: { r: [1, 5.8, 16.2], a: [1, .3, .07], d: [1.5, .32, .08] },
  glk: { r: [1, 2.32, 4.25, 6.63], a: [1, .5, .3, .14], d: [3.4, 2.4, 1.5, .8] },
  bel: { r: [1, 2.0, 2.4, 3.0, 4.2], a: [1, .6, .45, .3, .15], d: [4.2, 3, 2.4, 1.6, .9] },
  mrb: { r: [1, 3.9], a: [1, .25], d: [.7, .12] },
};
function puModal(k, t, m, v, o, mat) {
  const c = k.bus.ctx, f = mtof(m), M = PU_MAT[mat], L = o.long || 1, g = c.createGain(), end = [];
  let tot = 0; M.a.forEach(a => tot += a);
  M.r.forEach((r, i) => {
    const fr = f * r; if (fr > 11000) return;
    const x = puOsc(c, 'sine', fr, M.det && i < 2 ? (i ? 4 : -4) : 0), eg = c.createGain(), dec = M.d[i] * L * (m < 52 ? .9 : 1);
    eg.gain.setValueAtTime(0, t); eg.gain.linearRampToValueAtTime(M.a[i] / tot * (i ? .6 + v * 2 : 1), t + .002); eg.gain.setTargetAtTime(0, t + .002, dec / 4.6);
    x.connect(eg); eg.connect(g); x.start(t); x.stop(t + dec * 1.1 + .1); end.push(x);
  });
  g.gain.value = v * 1.6;
  if (M.trem) { const l = puOsc(c, 'sine', 4.6), lg = c.createGain(); lg.gain.value = .22; g.gain.value = v * 1.6 * .8; l.connect(lg); lg.connect(g.gain); l.start(t); l.stop(t + 3.6) }
  k.bus.route(g, o.pan || 0, o.rv ?? .3, o.dl ?? .15);
}
// Cordes pincées : dents de scie dont le filtre se referme, léger glissement d'attaque, clic de doigt.
function puString(k, t, m, v, o, p) {
  const c = k.bus.ctx, f = mtof(m), d = p.dec * (o.long || 1), g = c.createGain(), lp = c.createBiquadFilter(), out = c.createGain();
  lp.type = 'lowpass'; lp.Q.value = p.q || 1.5;
  lp.frequency.setValueAtTime(Math.min(14000, f * (p.c0 || 9)), t); lp.frequency.exponentialRampToValueAtTime(Math.max(90, f * (p.c1 || 1.7)), t + d * .55);
  for (const dt of p.det || [0]) {
    const x = puOsc(c, p.w || 'sawtooth', f, dt); if (p.bend) { x.frequency.setValueAtTime(f * (1 + p.bend), t); x.frequency.exponentialRampToValueAtTime(f, t + .05) }
    x.connect(lp); x.start(t); x.stop(t + d + .4);
  }
  lp.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * (p.gain || 1), t + .003); g.gain.setTargetAtTime(0, t + .003, d / 4.6);
  g.connect(out);
  if (p.click) { const s = c.createBufferSource(), h = c.createBiquadFilter(), cg = c.createGain(); s.buffer = k.bus.noise(); h.type = 'bandpass'; h.frequency.value = Math.min(9000, f * 5); h.Q.value = 1.2;
    cg.gain.setValueAtTime(v * p.click, t); cg.gain.exponentialRampToValueAtTime(.0001, t + .03); s.connect(h); h.connect(cg); cg.connect(out); s.start(t); s.stop(t + .05) }
  k.bus.route(out, o.pan || 0, o.rv ?? .25, o.dl ?? .1);
}
// Basses : contrebasse pincée, guembri (corde et peau), marimba basse.
function puBass(k, t, m, v, o, kind) {
  const c = k.bus.ctx, f = mtof(m), d = (o.d || .4), g = c.createGain(), lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  if (kind == 'pz') {
    const a = puOsc(c, 'sine', f), b = puOsc(c, 'triangle', f * 2), bg = c.createGain(); bg.gain.value = .35; lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(260, t + .25);
    a.frequency.setValueAtTime(f * 1.012, t); a.frequency.exponentialRampToValueAtTime(f, t + .04);
    a.connect(lp); b.connect(bg); bg.connect(lp); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 1.5, t + .004); g.gain.setTargetAtTime(0, t + .004, Math.max(.12, d * .5) / 3);
    for (const x of [a, b]) { x.start(t); x.stop(t + d * 2 + .5) }
  } else {
    const a = puOsc(c, 'sawtooth', f, -5), b = puOsc(c, 'square', f, 5), s = puOsc(c, 'sine', f), sg = c.createGain(); sg.gain.value = .6; lp.Q.value = 2.5;
    lp.frequency.setValueAtTime(f * 6, t); lp.frequency.exponentialRampToValueAtTime(Math.max(120, f * 1.6), t + .22);
    a.connect(lp); b.connect(lp); s.connect(sg); sg.connect(lp); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 1.1, t + .005); g.gain.setTargetAtTime(0, t + .005, Math.max(.1, d * .45) / 3);
    for (const x of [a, b, s]) { x.start(t); x.stop(t + d * 2 + .5) }
  }
  lp.connect(g); k.bus.route(g, o.pan || 0, o.rv ?? .08, 0);
}
// Voix tenues : cordes, anche, chœur, verre, flûte, clarinette, shakuhachi, ondes. Spécification déclarative.
const PU_SUS = {
  crd: { osc: [['sawtooth', 1, -9, 1], ['sawtooth', 1, 9, 1], ['triangle', 1, 0, .6]], lp: 5, a: .35, r: .5, gain: .5, vib: [4.8, 6, .6] },
  hrm: { osc: [['square', 1, -4, .6], ['sawtooth', 2, 4, .3], ['square', 1, 5, .6]], lp: 6, a: .08, r: .25, gain: .45 },
  chr: { osc: [['sawtooth', 1, -6, 1], ['sawtooth', 1, 6, 1]], fm: [[700, 6, 1], [1220, 8, .7], [2600, 10, .3]], a: .4, r: .6, gain: 1.1, vib: [5, 9, .5] },
  vrr: { osc: [['sine', 1, 0, 1], ['sine', 2, 3, .45], ['sine', 3.01, -3, .3], ['sine', 5.02, 2, .15]], lp: 14, a: .6, r: .9, gain: .5 },
  flu: { osc: [['sine', 1, 0, 1], ['sine', 2, 0, .08]], lp: 9, a: .09, r: .15, gain: .6, vib: [5.2, 12, .35], br: .06 },
  clr: { osc: [['square', 1, 0, 1], ['sine', 3, 0, .2]], lp: 4.5, a: .06, r: .12, gain: .45, vib: [4.8, 7, .4], br: .02 },
  shk: { osc: [['triangle', 1, 0, 1], ['sine', 2, 0, .1]], lp: 7, a: .12, r: .2, gain: .55, vib: [5.5, 20, .3], br: .14 },
  vox: { osc: [['sawtooth', 1, -4, 1], ['sawtooth', 1, 4, 1]], fm: [[600, 9, 1], [1040, 10, .6], [2250, 12, .25]], a: .15, r: .35, gain: 1, vib: [5.2, 10, .4] },
  ond: { osc: [['sine', 1, 0, 1], ['sine', 2, 6, .25], ['triangle', 3, 0, .05]], lp: 10, a: .12, r: .3, gain: .6, vib: [5.4, 14, .5] },
};
function puSus(k, t, m, v, o, kind) {
  const c = k.bus.ctx, S = PU_SUS[kind], f = mtof(m), d = o.d || 1, a = o.a ?? Math.min(S.a, d * .6), g = c.createGain(), mix = c.createGain(), stop = t + d + S.r * 4 + .2, oscs = [];
  let tot = 0; S.osc.forEach(x => tot += x[3]); mix.gain.value = 1 / Math.sqrt(tot);
  let vibG = null; if (S.vib) { const l = puOsc(c, 'sine', S.vib[0]); vibG = c.createGain(); vibG.gain.setValueAtTime(0, t); vibG.gain.linearRampToValueAtTime(S.vib[1], t + a + S.vib[2]); l.connect(vibG); l.start(t); l.stop(stop); oscs.push(l) }
  let dest = mix;
  if (S.fm) { const sum = c.createGain(); S.fm.forEach(([fq, q, ga]) => { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = fq; b.Q.value = q; const bg = c.createGain(); bg.gain.value = ga; mix.connect(b); b.connect(bg); bg.connect(sum) }); dest = sum; sum.connect(g); }
  else { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(14000, f * S.lp + k.M.bright * 800); lp.Q.value = .8; mix.connect(lp); lp.connect(g) }
  for (const [ty, r, det, ga] of S.osc) { const x = puOsc(c, ty, f * r, det), xg = c.createGain(); xg.gain.value = ga; if (vibG) vibG.connect(x.detune); x.connect(xg); xg.connect(mix); x.start(t); x.stop(stop); oscs.push(x) }
  if (S.br) { const s = c.createBufferSource(), b = c.createBiquadFilter(), bg = c.createGain(); s.buffer = k.bus.noise(); b.type = 'bandpass'; b.frequency.value = Math.min(9000, f * 3); b.Q.value = 1.5; bg.gain.value = S.br; s.connect(b); b.connect(bg); bg.connect(mix); s.start(t); s.stop(stop) }
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * S.gain, t + a); g.gain.setValueAtTime(v * S.gain, t + Math.max(a, d)); g.gain.setTargetAtTime(0, t + Math.max(a, d), S.r / 3);
  k.bus.route(g, o.pan || 0, o.rv ?? .4, o.dl ?? .1);
}
const PU_VOICES = {
  mar: (k, t, m, v, o) => puModal(k, t, m, v, o, 'mar'), xyl: (k, t, m, v, o) => puModal(k, t, m, v, o, 'xyl'), vib: (k, t, m, v, o) => puModal(k, t, m, v, o, 'vib'),
  cel: (k, t, m, v, o) => puModal(k, t, m, v, o, 'cel'), stl: (k, t, m, v, o) => puModal(k, t, m, v, o, 'stl'), kal: (k, t, m, v, o) => puModal(k, t, m, v, o, 'kal'),
  glk: (k, t, m, v, o) => puModal(k, t, m, v, o, 'glk'), bel: (k, t, m, v, o) => puModal(k, t, m, v, o, 'bel'), mrb: (k, t, m, v, o) => puModal(k, t, m, v * 1.2, o, 'mrb'),
  kor: (k, t, m, v, o) => puString(k, t, m, v, o, { w: 'triangle', dec: 1.7, c0: 7, c1: 1.6, det: [-3, 3], click: .25, gain: 1.4 }),
  kot: (k, t, m, v, o) => puString(k, t, m, v, o, { w: 'sawtooth', dec: 1.0, c0: 10, c1: 1.4, q: 2.5, bend: .012, click: .5, gain: .9 }),
  san: (k, t, m, v, o) => puString(k, t, m, v, o, { w: 'sawtooth', dec: 2, c0: 8, c1: 2.2, det: [-7, 0, 7], click: .35, gain: .75 }),
  ngo: (k, t, m, v, o) => puString(k, t, m, v, o, { w: 'sawtooth', dec: .38, c0: 6, c1: 1.5, q: 5, det: [-2, 2], click: .6, gain: 1 }),
  pz: (k, t, m, v, o) => puBass(k, t, m, v, o, 'pz'), gue: (k, t, m, v, o) => puBass(k, t, m, v, o, 'gue'),
};
for (const n in PU_SUS) PU_VOICES[n] = ((n) => (k, t, m, v, o) => puSus(k, t, m, v, o, n))(n);

// ---------------------------------------------------------------------------------------------
// Registre à décalage, euclide, gravité harmonique
// ---------------------------------------------------------------------------------------------
const puReg = (rnd, L) => {
  // on tire le registre jusqu'à ce que ses fenêtres de 3 bits donnent au moins 5 valeurs différentes (sinon la mélodie ne fait que deux notes)
  let R, tries = 0;
  do { R = Array.from({ length: L }, () => rnd() < .5 ? 1 : 0); const v = new Set(); for (let i = 0; i < L; i++) v.add(R[i] * 4 + R[(i + 1) % L] * 2 + R[(i + 2) % L]); if (v.size >= Math.min(5, L - 1)) break } while (tries++ < 40);
  return R;
};
// un cran : le dernier bit revient en tête, inversé avec la probabilité mu
function puStep(R, mu, rnd) { const b = R.pop(); R.unshift(rnd() < mu ? 1 - b : b) }
const puVal = (R, rev) => rev ? R[R.length - 1] * 4 + R[R.length - 2] * 2 + R[R.length - 3] : R[0] * 4 + R[1] * 2 + R[2];
const puOn = (idx, kk, P, rot) => (((((idx - rot) % P) + P) % P) * kk) % P < kk;
function puSnap(k, d, ct, ch) {
  const n = k.scale.length; let best = d, bd = 99;
  for (const c of ct) { let diff = ((((ch + c) - d) % n) + n) % n; if (diff > n / 2) diff -= n; if (Math.abs(diff) < bd) { bd = Math.abs(diff); best = d + diff } }
  return best;
}
const puN = (k, st, r, t, m, v, o) => k.note(r, t, m, v * st.g, o);
const puD = (k, st, ty, t, v, o) => k.drum(ty, t, v * st.g, o);
const puMu = (k, st) => {
  if (k.hold) return 0;
  const m = st.mu[Math.min(k.sec.i, st.mu.length - 1)] ?? .1, a = Array.isArray(m) ? m[0] : m, b = Array.isArray(m) ? m[1] : m;
  let v = (a + (b - a) * k.sec.pos) * (.75 + .5 * k.M.drift) * st.wv;
  if (k.M.stroke > .5) v *= .08;       // caresse maintenue : le motif est gelé
  if (k.M.dance > .5) v *= .55;        // on danse : le motif se tient
  if (st.burst > 0) v = Math.max(v, .4);
  return cl(v, 0, .9);
};

// ---------------------------------------------------------------------------------------------
// Les 10 pièces
//   x.ln : lignes mélodiques {r rôle, P période (pas), k onsets euclidiens, L longueur du registre, oc octave, dur pas, v vélocité,
//          rot rotation, rev lit à l'envers, shared:'a' partage le registre de la ligne a, mode:'list' ostinato, lag canon}
//   x.mu : courbe de mutation par section [début, fin] ; x.ke kicks sur 16, x.hh base du charleston, x.kit batterie, x.proc procédé
// ---------------------------------------------------------------------------------------------
const PIECES = [
  Q('HORLOGE', 108, 45, 'aeo', 'TIC 4 m e2|ROUAGE 16 dbm e5|RESSORT 16 dbmh e6 c0,3,4,5|VERROU 8 dbmh e5 c0,3|@1', 'a:kal/mar bass:pz pad:crd', {
    g: 1.6, proc: 'rot', kit: 'mains', ke: 4, hh: 4, rim: 1, shk: 1,
    ln: [{ r: 'a', P: 16, k: 5, L: 8, dur: 2, oc: 1, v: .09 }, { r: 'b', P: 16, k: 3, L: 16, oc: 2, dur: 3, v: .05, rot: 2 }],
    mu: [[0, 0], [0, .03], [.03, .08], [.05, 0]],
  }, '4:2 3:2 2:2 0:2'),
  Q('RIVIERE', 100, 50, 'dor', 'SOURCE 8 m e2|COURANT 16 dbm e5|DELTA 16 dbmh e6 c0,3,4,5|MER 16 dbmhl e6 c3,4,0,0|@1', 'a:mar/vib bass:mrb pad:vrr/hrm inv:flu', {
    g: 1.6, proc: 'river', kit: 'mains', ke: 3, hh: 5, shk: 1,
    ln: [{ r: 'a', P: 16, k: 7, L: 16, dur: 2, oc: 1, v: .085 }, { r: 'b', P: 16, k: 3, L: 8, oc: 2, v: .05, dur: 3, rot: 5 }],
    mu: [[0, .02], [.04, .16], [.1, .3], [.2, .03]],
  }),
  Q('MACHINE', 116, 48, 'phr', 'MOTEUR 4 dm e3|PISTON 16 dbm e6 c0,1|VAPEUR 16 dbmh e7 c0,1,0,-1|PANNE 4 m e1 !|REPRISE 16 dbmht e8 c0,1|@1', 'a:stl/xyl bass:gue pad:hrm', {
    g: 1, proc: 'panne', kit: '808', ke: 5, hh: 8, rim: 1,
    ln: [{ r: 'a', P: 16, k: 9, L: 8, dur: 1, oc: 1, v: .08 }, { r: 'b', P: 12, k: 5, L: 12, oc: 2, v: .05, dur: 1 }],
    mu: [[0, .02], [.03, .12], [.1, .35], [.4, .4], [.3, .02]],
  }),
  Q('ATOMES', 124, 52, 'lyd', 'NOYAU 4 m e3|ORBITES 16 dbm e5 c0,1|FUSION 16 dbmht e8 c0,1,4,3|DECAY 16 dbmh e6 c0,3|@1', 'a:xyl/mar b:glk/cel bass:mrb pad:crd', {
    g: 1, proc: 'canon', kit: '808', ke: 4, hh: 7, shk: 1,
    ln: [{ r: 'a', P: 7, k: 4, L: 8, dur: 1, oc: 1, v: .085 }, { r: 'b', P: 11, k: 5, L: 8, oc: 1, v: .06, dur: 2, mode: 'canon', lag: 3 }],
    mu: [[0, .02], [.03, .1], [.1, .3], [.2, .02]],
  }),
  Q('KORA PULSE', 104, 53, 'pmaj', 'INTRO 4 m e2|PONT 16 dbm e5 c0,2|CIEL 16 dbmhl e7 c0,2,3,1|RETOUR 8 dbm e5 c0,2|@1', 'a:kor b:kal/cel bass:pz pad:chr inv:vox', {
    g: 1.7, proc: 'ornament', th: 1, kit: 'mains', ke: 3, hh: 5, shk: 1, ct: [0, 1, 3],
    ln: [{ r: 'b', P: 16, k: 6, L: 8, oc: 2, dur: 1, v: .055 }],
    mu: [[0, 0], [.04, .12], [.1, .28], [.1, .02]],
  }, '4:2 3:2 2:2 0:2 1:4'),
  Q('ACIER', 120, 43, 'aeo', 'FORGE 4 dm e3|MARTEAU 16 dbm e6 c0,0,5,3|TREMPE 16 dbmh e7 c5,3,4,0|ENCLUME 8 dbm e5 c0|@1', 'a:san/stl b:vib/xyl bass:gue pad:crd', {
    g: 1.4, proc: 'meter', kit: 'acoustique', ke: 4, hh: 6, rim: 1,
    ln: [{ r: 'a', P: 7, k: 5, L: 8, dur: 1, oc: 1, v: .085 }, { r: 'b', P: 5, k: 3, L: 5, oc: 2, dur: 1, v: .05 }],
    mu: [[0, .02], [.04, .1], [.1, .3], [.15, .02]],
  }),
  Q('VENT DU SUD', 96, 46, 'mix', 'BRISE 8 m e3|SOUFFLE 16 dbm e5 c0,6|TEMPETE 16 dbmhl e7 c0,6,3,4|CALME 8 dm e3 c0|@1', 'a:ngo/kor bass:gue pad:hrm inv:clr', {
    g: 1.7, proc: 'grow', kit: 'mains', ke: 3, hh: 4, shk: 1,
    ln: [{ r: 'a', P: 16, k: 9, mode: 'list', L: 8, dur: 1, oc: 1, v: .08 }, { r: 'b', P: 16, k: 4, L: 8, oc: 2, dur: 2, v: .04, rot: 3 }],
    mu: [[0, .02], [.03, .1], [.1, .25], [.1, .02]],
  }),
  Q('VERRE', 112, 48, 'ion', 'TINTE 8 m e2|PRISME 16 mb e3 c0,3|LUMIERE 16 mbh e4 c0,3,4,5|BRISURE 8 mh e3 c4|@1', 'a:glk/cel b:bel bass:mrb pad:vrr', {
    g: 2.4, proc: 'sparse', kit: 'aucun', ke: 0, hh: 0,
    ln: [{ r: 'a', P: 16, k: 3, mode: 'list', L: 5, dur: 4, oc: 1, v: .09, long: 1.5 }, { r: 'b', P: 16, k: 2, L: 8, oc: 2, dur: 6, v: .04, rot: 6, long: 1.5 }],
    mu: [[0, 0], [0, .04], [.04, .1], [.05, 0]],
  }),
  Q('TISSAGE', 102, 50, 'pmin', 'FIL 8 m e3|TRAME 16 dbm e5 c0,2|ETOFFE 16 dbmhl e7 c0,2,3,4|LISIERE 8 dm e4 c0|@1', 'a:kot b:kal/kor bass:pz pad:hrm inv:shk', {
    g: 1.6, proc: 'mirror', kit: 'mains', ke: 4, hh: 5, shk: 1, ct: [0, 1, 3],
    ln: [{ r: 'a', P: 16, k: 7, L: 8, dur: 2, oc: 1, v: .09 }, { r: 'b', P: 16, k: 5, shared: 'a', rev: true, oc: 2, dur: 2, v: .055, rot: 2 }],
    mu: [[0, .02], [.05, .12], [.12, .3], [.15, .02]],
  }, '0:3 2:1 3:4 1:4'),
  Q('NEON', 128, 45, 'dor', 'VEILLE 4 m e3|COURANT 16 dbm e6 c0,3|ARC 16 dbmht e8 c0,3,6,4|ECLAT 8 dbmh e7 c0,3|@1', 'a:vib/mar bass:pz/gue pad:crd', {
    g: 1, proc: 'wave', kit: '808', ke: 4, hh: 8, rim: 1, shk: 1,
    ln: [{ r: 'a', P: 16, k: 9, L: 16, dur: 1, oc: 1, v: .08 }, { r: 'b', P: 16, k: 5, L: 8, oc: 2, dur: 1, v: .045, rot: 3 }],
    mu: [[0, .03], [.05, .25], [.1, .45], [.2, .05]],
  }),
];

// ---------------------------------------------------------------------------------------------
GALET.style({
  id: 'PULSE', fam: 'MONDE', bpm: 108, div: 4, swing: .04, groove: 'droit', kit: 'mains', pump: 0,
  mix: { rv: .3, fb: .25, trim: 3.2, dl: .75 },
  transition: { piece: 'filtre', style: 'mix' },
  ens: { a: ['kal', 'mar', 'stl', 'kot', 'kor', 'vib', 'cel', 'xyl', 'san', 'ngo'], b: ['kal', 'cel', 'glk', 'kor', 'xyl'], bass: ['pz', 'gue', 'mrb'], pad: ['crd', 'hrm', 'chr', 'vrr'], inv: ['flu', 'clr', 'shk', 'vox', 'ond'] },
  layers: { a: 'm', b: 't', bass: 'b', pad: 'h', inv: 'l' },
  prio: { bass: 3, a: 2, b: 1, inv: 2, pad: 1 },
  lead: 'a', autoFx: false,
  voices: PU_VOICES,
  pieces: PIECES,

  init(k, P) {
    const x = P.x, st = { x, g: x.g || 1, n: 0, burst: 0, wv: 1, mu: x.mu || [.1], lines: [], walk: 0, drop: new Set(), unison: 0, th: 0, tapTheme: null };
    for (const sp of x.ln) {
      const L = Object.assign({ P: 16, k: 5, L: 8, oc: 1, dur: 2, v: .08, rot: 0, rev: false, mode: 'reg', pan: 0, lag: 0, long: 1 }, sp);
      L.R = sp.shared ? null : puReg(k.rnd, L.L); L.hist = []; L.list = []; L.ptr = 0; L.last = 0;
      if (L.mode == 'list') { const n = x.proc == 'sparse' ? 5 : 3; for (let i = 0; i < n; i++) L.list.push(Math.floor(k.rnd() * 8)) }
      st.lines.push(L);
    }
    st.lines.forEach(L => { if (L.shared) L.R = st.lines.find(l => l.r == L.shared).R });
    st.lines.forEach((L, i) => { L.pan = i ? .3 : -.25 });
    return st;
  },
  section(k, st) { st.burst = 0 },
  bar(k, st) {
    const b = k.bar, x = st.x;
    if (st.burst > 0) st.burst--;
    st.wv = x.proc == 'wave' ? .35 + .65 * (.5 + .5 * Math.sin(2 * Math.PI * b / 8)) : 1;
    const A = st.lines[0];
    switch (x.proc) {
      case 'rot': if (b % 8 == 7) st.lines.forEach((L, i) => { L.rot = (L.rot + 1) % L.P }); break;
      case 'river': st.walk = Math.round(2 * Math.sin(b * Math.PI / 8) + Math.sin(b * 1.3)); break;
      case 'panne':
        if (b % 8 == 5 && k.chance(.7)) { st.drop.clear(); const n = 4 + ((k.rnd() * 3) | 0); for (let i = 0; i < n; i++) st.drop.add((k.rnd() * 16) | 0) }
        else if (st.drop.size) { st.drop.delete(st.drop.values().next().value) }
        break;
      case 'grow':
        if (b % 8 == 0 && !k.hold) { if (!st.shrink) { A.list.push(Math.floor(k.rnd() * 8)); if (A.list.length >= 12) st.shrink = true } else { A.list.shift(); if (A.list.length <= 3) st.shrink = false } }
        break;
      case 'sparse':
        if (b % 16 == 0 && !k.hold) { const i = (k.rnd() * A.list.length) | 0; A.list[i] = Math.floor(k.rnd() * 8) }
        break;
    }
    // la nappe : un accord toutes les deux mesures, tenu
    if (b % 2 == 0 && k.lay('h')) {
      const d = k.sd * k.spb * 2 * .98, vol = .026 + .02 * k.M.energy, ms = k.triad(k.chord, k.scale.length > 5 ? 3 : 3, 0).map(m => m - 12);
      ms.forEach((m, i) => puN(k,st,'pad', k.t, m, vol, { d, pan: (i - 1) * .4, nr: i > 0, rk: 3, rv: .5 }));
    }
    // l'invité : une longue note tous les quatre mesures, sur une note de l'accord
    if (b % 4 == 1 && k.lay('l') && k.chance(.55 + .3 * k.M.energy)) {
      const d = k.sd * k.spb * 1.4, dd = k.chord + k.pick([0, 2, 4, 1]);
      puN(k,st,'inv', k.t + k.sd * 2, k.deg(dd, 1), .06, { d, a: .2, pan: .2, rv: .5, dl: .2, prio: 2 });
    }
  },
  step(k, st) {
    const x = st.x, s = k.s, M = k.M, e = M.energy, spb = k.spb, abs = k.bar * spb + s, t = k.t, mu = puMu(k, st);
    st.n++;
    const ct = x.ct || (k.scale.length > 5 ? [0, 2, 4] : [0, 1, 3]), ch = k.chord;
    const strong = s % 8 == 0 || (s % 4 == 0 && k.chance(.35)), cad = k.bar % 4 == 3 && s >= 12;
    const A = st.lines[0];
    let playedA = false, unison = false;
    st.lines.forEach((L, li) => {
      const idx = L.P == 16 ? s : abs;
      let on = puOn(idx, L.k, L.P, L.rot);
      if (on && st.drop.has(s) && x.proc == 'panne' && li == 0) on = false;
      if (!on) return;
      if (!k.chance(.78 + .22 * M.density)) return;
      // lecture
      let deg;
      if (L.mode == 'list') { deg = L.list[L.ptr++ % L.list.length]; if (k.chance(mu * .5) && !k.hold) L.list[(L.ptr - 1) % L.list.length] = Math.floor(k.rnd() * 8) }
      else if (L.mode == 'canon') { const h = A.hist; deg = h.length > L.lag ? h[h.length - 1 - L.lag] : 3 }
      else { if (!L.shared) puStep(L.R, mu, k.rnd); deg = puVal(L.R, L.rev) }
      L.hist.push(deg); if (L.hist.length > 24) L.hist.shift();
      let d = deg + (x.base || 0) + (x.proc == 'river' ? st.walk : 0) + (L.oc > 1 ? 2 : 0);
      if (strong) d = puSnap(k, d, ct, ch); else if (cad) d = puSnap(k, d, [0], ch);
      const a = k.acc(s), vel = L.v * (.7 + .5 * a) * (.7 + .5 * e);
      const pan = L.pan + (k.rnd() - .5) * .25;
      puN(k,st,L.r, t, k.deg(d, L.oc), vel, { d: L.dur * k.sd * 1.2, pan, rv: .3 + .3 * M.space, dl: li ? .3 : .12, long: L.long, rk: li });
      if (li == 0) playedA = true;
      if (x.proc == 'canon' && li == 1 && abs % 77 == 0) unison = true;
    });
    // canon : rendez-vous à l'unisson tous les 77 pas (7 contre 11)
    if (x.proc == 'canon' && abs % 77 == 0 && abs > 0) { puN(k,st,'b', t, k.deg(ch + 7, 2), .08, { d: k.sd * 8, long: 2, pan: 0, rv: .6, dl: .3, prio: 2 }); k.ring(60, 0, 1, t) }
    // le thème de la pièce (KORA PULSE) : stable, pendant que le registre orne
    if (x.th && k.theme.length && k.lay('m')) { const pos = (k.bar * 16 + s) % 32; for (const n of k.theme) if (n.at == pos) puN(k,st,'a', t, k.deg(n.d + ch, 1), .09, { d: n.len * k.sd * .95, prio: 2, long: 1.3 }) }
    // batterie : le pouls euclidien, ce que l'on suit du pied
    const kit = x.kit;
    if (kit != 'aucun' && x.ke) {
      if (puOn(s, x.ke, 16, 0)) puD(k,st,'kick', t, .6 + .15 * k.acc(s), { kit });
      if (x.rim && s % 8 == 4 && e > .4) puD(k,st,'rim', t, .16, { kit });
      const hn = Math.round(2 + M.density * (x.hh || 6));
      if (x.hh && puOn((s + 2) % 16, Math.min(hn, 12), 16, 1) && e > .3) puD(k,st,'hat', t, .05 * (.6 + k.acc(s)), { kit });
      if (x.shk && s % 2 == 1 && e > .5 && k.chance(.5)) puD(k,st,'shaker', t, .04, { kit });
    }
    // basse : euclidienne, décalée du kick, un pas sur quatre à la quinte
    if (x.ke && k.lay('b')) {
      const be = x.proc == 'canon' ? 3 : 3 + ((x.ke) % 3);
      if (puOn((s + 2) % 16, be, 16, 0)) puN(k,st,'bass', t, k.deg(ch + ((s % 8 == 6) ? 4 : 0), -1), .3 * (.6 + .4 * k.acc(s)), { d: k.sd * 1.8, prio: 3 });
    } else if (!x.ke && s == 0 && k.bar % 2 == 0 && k.lay('b')) puN(k,st,'bass', t, k.deg(ch, -1), .22, { d: k.sd * 24, prio: 3, long: 2 });
  },
  vary(k, st, amt) { if (k.hold) return; const L = st.lines[0]; if (L.R && amt > .3) puStep(L.R, .5, k.rnd); if (amt > .45) st.lines[st.lines.length - 1].rot = (st.lines[st.lines.length - 1].rot + 1) % 16 },
  fill(k, st) { const kit = st.x.kit; if (kit == 'aucun') { for (let j = 0; j < 4; j++) puN(k,st,'b', k.t + (12 + j) * k.sd, k.deg(k.chord + 2 * j, 2), .05, { d: k.sd * 2, long: 1.5 }); return } for (let j = 0; j < 4; j++) puD(k,st,j % 2 ? 'perc' : 'tom', k.t + (12 + j) * k.sd, .3, { kit, f: 220 - j * 25, pan: j * .2 - .3 }) },
  gesture(k, st, ev) {
    if (ev.type == 'hit') { st.burst = 2; return false }                       // une tape secoue le registre deux mesures
    if (ev.type == 'still') { st.burst = 0; return false }
    if (ev.type == 'tap3' && ev.notes && ev.notes.length) { const L = st.lines[0]; if (L.R) ev.notes.slice(0, 3).forEach((n, i) => { L.R[i] = n & 1 ? 1 : 0 }); return true }
    return false;
  },
  free(k, st, why) { },
});
})();
