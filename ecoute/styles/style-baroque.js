(function () {
'use strict';
const G = (typeof window != 'undefined' ? window : globalThis).GALET;
const Q = (G && G.Q) || ((n, bpm, key, mo, f, ins = '', x = {}, air = '') => ({ n, bpm, key, mo, f, x, air,
  ins: Object.fromEntries(ins.split(' ').filter(Boolean).map(s => { const [k, v] = s.split(':'); return [k, v.split('/')] })) }));
const bqCl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const bqF = m => 440 * Math.pow(2, (m - 69) / 12);
const bqPc = m => ((Math.round(m) % 12) + 12) % 12;

// ---------------------------------------------------------------------------------
// Nœuds et tables partagés (créés une fois par bus de style)
// ---------------------------------------------------------------------------------
const BQ_SH = new WeakMap();
function bqS(k) {
  const b = k.bus; let S = BQ_SH.get(b.out); if (S) return S;
  const c = b.ctx, sr = c.sampleRate; S = { waves: {} }; BQ_SH.set(b.out, S);
  const wn = c.createBuffer(1, sr * 2, sr), d = wn.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; S.wn = wn;
  // table d'harmoniques mise en cache : fn(h) = amplitude de l'harmonique h
  S.wave = (key, fn) => S.waves[key] || (S.waves[key] = (() => { const N = 56, re = new Float32Array(N), im = new Float32Array(N); for (let h = 1; h < N; h++) im[h] = fn(h); return c.createPeriodicWave(re, im) })());
  return S;
}
function bqN(k, t, type, f, Q, v, a, d, pan = 0, rv = 0, f2) { // éclat de bruit filtré (souffle, jack, grelots)
  const c = k.bus.ctx, S = bqS(k), s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
  s.buffer = S.wn; fl.type = type; fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + a + d); fl.Q.value = Q;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d);
  s.connect(fl); fl.connect(g); k.bus.route(g, pan, rv, 0); s.start(t, Math.random() * 1.5); s.stop(t + a + d + .05);
}
const bqOsc = (c, f, det = 0) => { const o = c.createOscillator(); o.frequency.value = f; o.detune.value = det; return o };

// ---------------------------------------------------------------------------------
// Voix. Signature commune (k, t, midi, vel, o) ; o = {d durée en s, pan, rv, a, vib, reg}
// ---------------------------------------------------------------------------------
// Cordes pincées : table d'harmoniques avec « position de pincement » (peigne), deux ou trois cordes (jeux de 8' et de 4'),
// filtre passe-bas qui se ferme (le timbre s'assombrit), étouffoir qui coupe à la levée de la touche, petit claquement de sautereau.
const BQ_PL = {
  clavecin: { pos: .16, tl: 3.4, th: .6, atk: .0015, c0: 19, c1: 5.5, click: .55, rv: .28 },
  luth:     { pos: .30, tl: 1.7, th: .45, atk: .004, c0: 10, c1: 3.6, click: .25, rv: .3, soft: 1 },
  harpe:    { pos: .42, tl: 2.8, th: .9, atk: .006, c0: 7, c1: 3.2, click: .1, rv: .45, soft: 1 },
};
function bqPluck(P) {
  return (k, t, m, v, o) => {
    const c = k.bus.ctx, S = bqS(k), f = bqF(m), d = o.d || .5, M = k.M;
    const w = S.wave('pl' + P.pos, h => (1 / h) * Math.abs(Math.sin(Math.PI * h * P.pos)) * (h > 26 ? 0 : 1));
    const tau = bqCl(P.tl * Math.pow(P.th / P.tl, (m - 45) / 40), .2, 6);
    const reg = o.reg != null ? o.reg : (M.bright < .28 ? 0 : M.bright < .6 ? 1 : 2);
    const g = c.createGain(), fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = .7;
    const cut0 = Math.min(15000, f * P.c0 * (.75 + M.bright * .55)), cut1 = Math.min(9000, f * P.c1);
    fl.frequency.setValueAtTime(cut0, t); fl.frequency.setTargetAtTime(cut1, t, .1 + tau * .07);
    const end = t + Math.min(d, tau * 3) + .4, os = [];
    const o1 = bqOsc(c, f, 0); o1.setPeriodicWave(w); os.push(o1);
    if (reg >= 1) { const o2 = bqOsc(c, f, 4); o2.setPeriodicWave(w); os.push(o2) }
    if (reg >= 2) { const o3 = bqOsc(c, f * 2, -2); o3.setPeriodicWave(S.wave('pl4', h => (1 / h) * (h > 12 ? 0 : 1))); const g3 = c.createGain(); g3.gain.value = .42; o3.connect(g3); g3.connect(fl); os.push(o3) }
    for (const x of os) if (x !== os[2] || reg < 2) x.connect(fl);
    const vv = v * (reg == 0 ? .95 : reg == 1 ? .78 : .62);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vv, t + P.atk); g.gain.setTargetAtTime(0, t + P.atk, tau / 2.4);
    g.gain.setTargetAtTime(0, t + d, .05);
    fl.connect(g); k.bus.route(g, o.pan || 0, o.rv ?? P.rv, o.dl || 0);
    for (const x of os) { x.start(t); x.stop(end) }
    if (!P.soft || v > .2) bqN(k, t, 'bandpass', 2600 + m * 25, 1.1, v * .3 * P.click, .001, .014, o.pan || 0, 0);
  };
}
// Cordes frottées : dents de scie adoucies, attaque avec « scoop », vibrato tardif, résonances de caisse (formants fixes en Hz).
const BQ_BW = {
  violon:      { e: 1, lp: 8, a: .05, vib: 13, vd: .3, fm: [[290, 5, 5], [520, 6, 3], [2300, 3, 4]], bow: .12 },
  alto:        { e: 1.05, lp: 6.5, a: .06, vib: 11, vd: .32, fm: [[220, 5, 5], [450, 5, 4], [1700, 3, 3]], bow: .12 },
  violoncelle: { e: .95, lp: 6.5, a: .075, vib: 10, vd: .38, fm: [[100, 6, 6], [200, 6, 4], [620, 3, 3]], bow: .1 },
  gambe:       { e: .7, lp: 7, a: .065, vib: 5, vd: .5, fm: [[240, 5, 4], [1150, 4, 6], [2000, 3, 3]], bow: .16 },
  cbarco:      { e: 1, lp: 5, a: .09, vib: 7, vd: .45, fm: [[70, 6, 6], [140, 6, 4], [450, 3, 2]], bow: .08 },
};
function bqBow(P, id) {
  return (k, t, m, v, o) => {
    const c = k.bus.ctx, S = bqS(k), f = bqF(m), M = k.M, d = Math.max(.08, o.d || .6), a = Math.min(o.a ?? P.a, d * .45);
    const w = S.wave('bw' + id, h => Math.pow(h, -P.e) * (h > 30 ? 0 : 1));
    const x1 = bqOsc(c, f * .988, -3), x2 = bqOsc(c, f * .988, 4); x1.setPeriodicWave(w); x2.setPeriodicWave(w);
    for (const x of [x1, x2]) x.frequency.exponentialRampToValueAtTime(f, t + .05);
    const lf = bqOsc(c, 5.1 + (m % 5) * .08), lg = c.createGain(), vib = P.vib * (1 + 2.4 * (M.stroke || 0)) * (o.vib ?? 1);
    lg.gain.setValueAtTime(0, t); lg.gain.setValueAtTime(0, t + P.vd); lg.gain.linearRampToValueAtTime(vib, t + P.vd + .4); lf.connect(lg); lg.connect(x1.detune); lg.connect(x2.detune);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = bqCl(f * P.lp * (.7 + M.bright * .7), 900, 11000); lp.Q.value = .6;
    x1.connect(lp); x2.connect(lp); let last = lp;
    for (const [fq, q, gdb] of P.fm) { const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = fq; pk.Q.value = q; pk.gain.value = gdb; last.connect(pk); last = pk }
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .9, t + a); g.gain.setValueAtTime(v * .9, t + Math.max(a, d)); g.gain.linearRampToValueAtTime(0, t + d + .11);
    last.connect(g); k.bus.route(g, o.pan || 0, o.rv ?? .32, 0);
    for (const x of [x1, x2, lf]) { x.start(t); x.stop(t + d + .2) }
    bqN(k, t, 'bandpass', f * 4, 1, v * P.bow, .004, .05, o.pan || 0, 0);
  };
}
// Anches et flûtes
const BQ_RD = {
  hautbois:  { h: h => Math.pow(h, -.55) * (h == 1 ? .55 : 1), lp: 5200, fm: [[1100, 3, 6], [2800, 3, 4]], a: .04, vib: 6 },
  coranglais:{ h: h => Math.pow(h, -.7) * (h == 1 ? .8 : 1), lp: 3400, fm: [[620, 3, 6], [1500, 3, 4]], a: .05, vib: 6 },
  basson:    { h: h => Math.pow(h, -.8), lp: 2300, fm: [[480, 3, 6], [1100, 3, 3]], a: .05, vib: 4 },
};
function bqReed(P, id) {
  return (k, t, m, v, o) => {
    const c = k.bus.ctx, S = bqS(k), f = bqF(m), d = Math.max(.08, o.d || .5), M = k.M, a = Math.min(o.a ?? P.a, d * .4);
    const w = S.wave('rd' + id, h => P.h(h) * (h > 28 ? 0 : 1)), x = bqOsc(c, f, 0); x.setPeriodicWave(w);
    const lf = bqOsc(c, 5.3), lg = c.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.setValueAtTime(0, t + .25); lg.gain.linearRampToValueAtTime(P.vib * (1 + 2 * (M.stroke || 0)), t + .7); lf.connect(lg); lg.connect(x.detune);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = bqCl(P.lp * (.55 + M.bright * .8), 900, 9000); lp.Q.value = .8; x.connect(lp); let last = lp;
    for (const [fq, q, gdb] of P.fm) { const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = fq; pk.Q.value = q; pk.gain.value = gdb; last.connect(pk); last = pk }
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .8, t + a); g.gain.setValueAtTime(v * .8, t + Math.max(a, d)); g.gain.linearRampToValueAtTime(0, t + d + .09);
    last.connect(g); k.bus.route(g, o.pan || 0, o.rv ?? .3, 0); x.start(t); lf.start(t); x.stop(t + d + .2); lf.stop(t + d + .2);
  };
}
function bqFlute(P) { // traverso (souffle, vibrato lent) et flûte à bec (pure, attaque nette)
  return (k, t, m, v, o) => {
    const c = k.bus.ctx, S = bqS(k), f = bqF(m), d = Math.max(.08, o.d || .5), M = k.M, a = Math.min(o.a ?? P.a, d * .45);
    const w = S.wave('fl' + P.id, h => [1, P.h2, P.h3, .02][h - 1] || 0), x = bqOsc(c, f, 0); x.setPeriodicWave(w);
    const lf = bqOsc(c, 4.8), lg = c.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.setValueAtTime(0, t + .3); lg.gain.linearRampToValueAtTime(P.vib * (1 + 2 * (M.stroke || 0)), t + .8); lf.connect(lg); lg.connect(x.detune);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .85, t + a); g.gain.setValueAtTime(v * .85, t + Math.max(a, d)); g.gain.linearRampToValueAtTime(0, t + d + .1);
    x.connect(g); k.bus.route(g, o.pan || 0, o.rv ?? .32, 0);
    const s = c.createBufferSource(), bf = c.createBiquadFilter(), bg = c.createGain(); s.buffer = S.wn; bf.type = 'bandpass'; bf.frequency.value = Math.min(9000, f * 2.2); bf.Q.value = 2.5;
    bg.gain.setValueAtTime(0, t); bg.gain.linearRampToValueAtTime(v * P.br, t + a); bg.gain.setValueAtTime(v * P.br, t + Math.max(a, d)); bg.gain.linearRampToValueAtTime(0, t + d + .1);
    s.connect(bf); bf.connect(bg); k.bus.route(bg, o.pan || 0, o.rv ?? .3, 0); s.start(t, Math.random() * 1.5); s.stop(t + d + .2);
    x.start(t); lf.start(t); x.stop(t + d + .2); lf.stop(t + d + .2);
  };
}
// Orgue positif : jeux de 8', 4' et de quinte, un peu de tremblant, « chiff » du tuyau à l'attaque
function bqOrgan(k, t, m, v, o) {
  const c = k.bus.ctx, S = bqS(k), f = bqF(m), d = Math.max(.1, o.d || .8), M = k.M;
  const w = S.wave('org', h => [1, .55, .3, .32, 0, .12, 0, .08][h - 1] || 0), x = bqOsc(c, f, 0), y = bqOsc(c, f, 5); x.setPeriodicWave(w); y.setPeriodicWave(w);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = bqCl(f * 7 * (.7 + M.bright * .5), 1200, 8000); lp.Q.value = .4;
  const g = c.createGain(), tr = c.createGain(), lf = bqOsc(c, 3.6), lg = c.createGain(); lg.gain.value = .06; tr.gain.value = .94; lf.connect(lg); lg.connect(tr.gain);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .75, t + .02); g.gain.setValueAtTime(v * .75, t + d); g.gain.linearRampToValueAtTime(0, t + d + .12);
  x.connect(lp); y.connect(lp); lp.connect(g); g.connect(tr); k.bus.route(tr, o.pan || 0, o.rv ?? .4, 0);
  for (const n of [x, y, lf]) { n.start(t); n.stop(t + d + .25) }
  bqN(k, t, 'bandpass', Math.min(9000, f * 4), 3, v * .2, .002, .035, o.pan || 0, 0);
}
// Petite percussion pour les pièces qui se dansent : tambour sur cadre (kick), tambourin (perc, shaker, hat). Absente tant qu'on ne danse pas.
const BQ_DRUMS = {
  kick:   (k, t, v) => { const c = k.bus.ctx, x = bqOsc(c, 118), g = c.createGain(); x.frequency.exponentialRampToValueAtTime(64, t + .14); g.gain.setValueAtTime(v * 1.1, t); g.gain.exponentialRampToValueAtTime(.001, t + .28); x.connect(g); k.bus.route(g, 0, .12, 0); x.start(t); x.stop(t + .32); bqN(k, t, 'lowpass', 600, .7, v * .5, .001, .03) },
  perc:   (k, t, v, o) => { for (let i = 0; i < 3; i++) bqN(k, t + i * .012, 'highpass', 5500, .8, v * (.9 - i * .25), .001, .05 + i * .01, o.pan || .3, .1) },
  shaker: (k, t, v, o) => bqN(k, t, 'bandpass', 6500, 1.2, v * .8, .004, .07, o.pan || -.3, .08),
  hat:    (k, t, v, o) => bqN(k, t, 'highpass', 7500, .8, v * .6, .001, .03, o.pan || .2, .05),
  snare:  (k, t, v, o) => { for (let i = 0; i < 2; i++) bqN(k, t + i * .015, 'highpass', 4800, .8, v * .8, .001, .07, o.pan || .3, .12) },
  rim:    (k, t, v) => bqN(k, t, 'bandpass', 2200, 3, v, .001, .04),
};

// ---------------------------------------------------------------------------------
// Boîte à outils du compositeur : accords, gammes, mélodie sur accords, diminutions, agréments, contrepoint
// Hauteurs = notes MIDI ; une « graine » (k.rnd) tire tout ; les événements sont {at, d, m, s} (pas depuis le début de la section).
// ---------------------------------------------------------------------------------
const BQ_MIN = [0, 2, 3, 5, 7, 8, 10], BQ_MAJ = [0, 2, 4, 5, 7, 9, 11];
const BQ_RN = { i: [0, 'm'], 'ii°': [2, 'd'], III: [3, 'M'], iv: [5, 'm'], v: [7, 'm'], V: [7, 'M'], V7: [7, '7'], VI: [8, 'M'], VII: [10, 'M'], i7: [0, 'm7'], iv7: [5, 'm7'],
  I: [0, 'M'], ii: [2, 'm'], iii: [4, 'm'], IV: [5, 'M'], vi: [9, 'm'], 'vii°': [11, 'd'], II: [2, 'M'], I7: [0, '7'], IV7: [5, '7'], ii7: [2, 'm7'], N: [1, 'M'], 'V/V': [2, 'M'] };
const BQ_QI = { M: [0, 4, 7], m: [0, 3, 7], d: [0, 3, 6], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], M7: [0, 4, 7, 11] };
// accord par son nom romain ; « V/1 » = renversement (tierce à la basse) ; bassOff = note de basse forcée (demi-tons depuis la tonique)
function bqChord(k, name, bassOff) {
  let inv = 0; if (name.includes('/') && name != 'V/V') { const a = name.split('/'); name = a[0]; inv = +a[1] }
  const [r, q] = BQ_RN[name], iv = BQ_QI[q]; let root = k.key + r; while (root > k.key + 7) root -= 12;
  let bass; if (bassOff != null) bass = k.key + bassOff; else { bass = root + iv[inv]; while (bass > k.key + 9) bass -= 12; while (bass < k.key - 12) bass += 12 }
  return { n: name, root, q, iv, pcs: iv.map(x => bqPc(root + x)), bass, dom: (r == 7 && (q == 'M' || q == '7')) || name == 'vii°' };
}
// ensemble des classes de hauteur disponibles pour les notes de passage sur cet accord (sensible relevée sur la dominante en mineur)
function bqSet(k, md, ch) {
  const sc = (md == 'm' ? BQ_MIN : BQ_MAJ).map(x => bqPc(k.key + x)); if (md == 'm' && ch && ch.dom) sc[6] = bqPc(k.key + 11);
  if (ch) for (const p of ch.pcs) if (!sc.includes(p)) sc.push(p); return sc;
}
function bqStep(S, m, dir) { for (let i = 1; i <= 3; i++) { const x = m + dir * i; if (S.includes(bqPc(x))) return x } return m + dir * 2 }
function bqSlots(pat, from, len, u) { const sl = []; let at = from, i = 0; while (at < from + len - 1e-6) { const d = Math.min(pat[i % pat.length], from + len - at); sl.push({ at, d, s: Math.abs(((at - from) / u) % 1) < 1e-6 || (at - from) % u < 1e-6 }); at += d; i++ } return sl }
// mélodie sur accords : notes de l'accord aux temps forts, notes de l'ensemble aux temps faibles, petits intervalles, courbe voulue (cont)
function bqMel(k, o) {
  const out = [], n = o.sl.length; let prev = o.start, pp = null;
  for (let i = 0; i < n; i++) {
    const s = o.sl[i], ch = o.ch(s.at), set = bqSet(k, o.md, ch), want = o.cont(n > 1 ? i / (n - 1) : 0);
    if (o.fix && o.fix[i] != null) { out.push({ at: s.at, d: s.d, m: o.fix[i], s: s.s }); pp = prev; prev = o.fix[i]; continue }
    let best = prev, bs = -1e9;
    for (let m = o.lo; m <= o.hi; m++) {
      const p = bqPc(m); if (s.s ? !ch.pcs.includes(p) : !set.includes(p)) continue;
      const dv = Math.abs(m - prev); let sc = -dv * .9 - Math.abs(m - want) * .26;
      if (dv == 0) sc -= s.s ? 3 : 1.5; if (dv > 5) sc -= 3; if (dv > 9) sc -= 6; if (dv == 6) sc -= 5;
      if (pp != null && dv > 0 && dv <= 2 && Math.sign(m - prev) == Math.sign(prev - pp)) sc += .8;
      if (pp != null && m == pp) sc -= 1.2;
      if (ch.iv.length > 3 && s.s && p == bqPc(ch.root + ch.iv[3])) sc -= 1.4;
      sc += k.rnd() * (o.rr ?? .8); if (sc > bs) { bs = sc; best = m }
    }
    out.push({ at: s.at, d: s.d, m: best, s: s.s }); pp = prev; prev = best;
  }
  return out;
}
// deuxième voix en tierces et en sixtes sous la première (évite les quintes et octaves parallèles)
function bqThirds(k, S, u1, lo, hi) {
  const out = []; let pv = null, pu = null;
  for (const e of u1) {
    const ch = S.cAt(e.at); let best = null, cnt = 0;
    for (let m = e.m - 3; m >= Math.max(lo, e.m - 10); m--) if (ch.pcs.includes(bqPc(m))) {
      const par = pv != null && ((e.m - m) % 12 == 7 || (e.m - m) % 12 == 0) && ((pu - pv) % 12 == (e.m - m) % 12);
      if (par && cnt++ < 1) continue; best = m; break;
    }
    if (best == null) best = Math.max(lo, e.m - 4);
    out.push({ at: e.at, d: e.d, m: best, s: e.s, cad: e.cad }); pv = best; pu = e.m;
  }
  return out;
}
// chemin par degrés conjoints de a vers b en n notes (la dernière est exactement b ; petites broderies quand il reste de la place)
function bqWalk(k, a, b, n, set) {
  if (n <= 1) return [a];
  const pitches = []; for (let m = Math.min(a, b) - 12; m <= Math.max(a, b) + 12; m++) if (set.includes(bqPc(m))) pitches.push(m);
  let ia = 0, ib = 0, da = 99, db = 99; pitches.forEach((p, i) => { if (Math.abs(p - a) < da) { da = Math.abs(p - a); ia = i } if (Math.abs(p - b) < db) { db = Math.abs(p - b); ib = i } });
  const dir = k.rnd() < .5 ? 1 : -1, out = [a];
  for (let j = 1; j < n; j++) {
    let idx = Math.round(ia + (ib - ia) * j / (n - 1));
    if (j < n - 1 && ib == ia) idx = ia + (j % 2 ? dir : 0);
    else if (j < n - 1 && Math.abs(ib - ia) < n - 1 && j % 2 == 1 && k.chance(.5)) idx += dir;
    out.push(pitches[Math.max(0, Math.min(pitches.length - 1, idx))]);
  }
  out[n - 1] = pitches[ib]; return out;
}
// agrément : trille (début sur la note supérieure), mordant ; renvoie une liste d'événements
function bqTrill(k, st, e, set, n16) {
  const up = bqStep(set, e.m, 1), u = st.e16 * (n16 || 1), cnt = Math.max(2, Math.floor((e.d - 2 * u) / u)), out = [];
  for (let i = 0; i < cnt; i++) out.push({ at: e.at + i * u, d: u, m: i % 2 == 0 ? up : e.m, s: false });
  out.push({ at: e.at + cnt * u, d: e.d - cnt * u, m: e.m, s: false }); return out;
}
function bqMordent(k, st, e, set) {
  const lo = bqStep(set, e.m, -1), u = st.e16; return [{ at: e.at, d: u, m: e.m, s: e.s }, { at: e.at + u, d: u, m: lo, s: false }, { at: e.at + 2 * u, d: e.d - 2 * u, m: e.m, s: false }];
}
// diminution : remplit une note longue par des notes de passage jusqu'à la note suivante (art de la « diminution » des XVIe-XVIIe)
function bqDim(k, st, e, nx, lvl) {
  const S = st.S, e8 = st.e8, e16 = st.e16, ch = S.cAt(e.at), set = bqSet(k, st.mode, ch);
  if (e.nd) return [e];
  if ((e.tr || st.ornNext > 0 && e.d >= 4 * e8) && e.d >= 3 * e8) { if (e.tr || e.d >= 4 * e8) { if (st.ornNext > 0 && !e.tr) st.ornNext--; return bqTrill(k, st, e, set) } }
  if (lvl <= 0) return [e];
  if (lvl >= 2 && e.d >= 3 * e8 && e.s && k.chance(st.ornP)) return bqMordent(k, st, e, set).concat([]);
  let unit, keep = 0;
  if (lvl == 1) { if (e.d < 4 * e8) return [e]; unit = e8; keep = Math.floor(e.d / 2 / e8) * e8 }
  else if (lvl == 2) { if (e.d < 2 * e8) return [e]; unit = e8 }
  else { if (e.d < 1.5 * e8) return [e]; unit = e16 }
  let to = nx ? nx.m : e.m + k.pick([-2, 2, 0]); if (Math.abs(to - e.m) > 9) to = e.m;
  if (nx && Math.abs(nx.m - e.m) < 10) { const s2 = bqSet(k, st.mode, S.cAt(nx.at) || ch); to = bqStep(s2, nx.m, e.m > nx.m ? 1 : e.m < nx.m ? -1 : (k.rnd() < .5 ? 1 : -1)) } // on arrive à la note suivante par son voisin
  const n = Math.max(1, Math.floor((e.d - keep) / unit + 1e-6)), out = [];
  if (keep) out.push({ at: e.at, d: keep, m: e.m, s: e.s });
  const path = bqWalk(k, e.m, to, n + (keep ? 1 : 0), set), pa = keep ? path.slice(1) : path;
  for (let i = 0; i < n; i++) {
    const at = e.at + keep + i * unit; let mm = pa[i];
    if ((keep || i > 0) && at % st.u < 1e-6) { const c2 = S.cAt(at), pv = i > 0 ? out[i - 1].m : (keep ? e.m : e.m); if (!c2.pcs.includes(bqPc(mm)) || mm == pv) { let bd = 99; for (let x = -3; x <= 3; x++) { if (x == 0 && !c2.pcs.includes(bqPc(mm))) continue; const cost = Math.abs(x) + (mm + x == pv ? 3 : 0); if (c2.pcs.includes(bqPc(mm + x)) && cost < bd) { bd = cost; var best = mm + x } } if (bd < 99) mm = best } }
    out.push({ at, d: i == n - 1 ? e.d - keep - i * unit : unit, m: mm, s: !keep && i == 0 ? e.s : false });
  }
  return out;
}
// clavier : voicing à trois sons au plus près du précédent (conduite des voix)
function bqVoice(st, ch) {
  const tones = ch.pcs.length > 3 ? [ch.pcs[0], ch.pcs[1], ch.pcs[3]] : ch.pcs.slice(0, 3), prev = st.vl || [60, 64, 67];
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]; let best = null, bc = 1e9;
  for (const p of perms) {
    const v = prev.map((pm, i) => { const pcx = tones[p[i]]; let m = pm - ((pm - pcx) % 12 + 12) % 12; if (pm - m > 6) m += 12; return m });
    let cost = v.reduce((a, m, i) => a + Math.abs(m - prev[i]), 0); const s = v.slice().sort((a, b) => a - b);
    if (new Set(s.map(bqPc)).size < 3) cost += 8; if (s[0] < 55 || s[2] > 79) cost += 6; if (s[2] - s[0] > 14) cost += 3;
    if (cost < bc) { bc = cost; best = s }
  }
  st.vl = best; return best;
}

// ---------------------------------------------------------------------------------
// Partition d'une section et jeu mesure par mesure
// ---------------------------------------------------------------------------------
function bqNewS(len) {
  const S = { len, bass: [], ch: [], u1: [], u2: [], kl: [], kmode: 'chords', gen: null };
  S.cAt = a => { for (let i = S.ch.length - 1; i >= 0; i--) if (S.ch[i].at <= a + 1e-6) return S.ch[i].c; return S.ch[0] && S.ch[0].c };
  return S;
}
// basse : motifs [durée, rôle] r = fondamentale, f = quinte, o = octave, a = approche de la basse suivante
function bqBassPat(k, st, S, j, c, nxt, pat) {
  let at = j * st.m;
  for (const [d, r] of pat) {
    let m = c.bass; if (r == 'f') m = c.bass + 7 > k.key + 12 ? c.bass - 5 : c.bass + 7; else if (r == 'o') m = c.bass + 12 > k.key + 14 ? c.bass : c.bass + 12;
    else if (r == 'a') { const nb = nxt ? nxt.bass : c.bass; m = nb + (nb > c.bass ? -1 : 1) * (Math.abs(nb - c.bass) > 1 ? 2 : 0) || c.bass; if (!bqSet(k, st.mode, nxt || c).includes(bqPc(m))) m = bqStep(bqSet(k, st.mode, nxt || c), nb, nb > c.bass ? -1 : 1) }
    S.bass.push({ at, d, m, s: true, nd: true }); at += d;
  }
}
// constructeur « sur accords » : une progression (liste de noms romains, éventuellement [nom, basse]) répétée sur la section,
// une basse, une mélodie par énoncés de 4 mesures (courbe propre à chaque énoncé), une seconde voix en tierces.
function bqOver(k, st, nm, o) {
  const S = st.S, m = st.m, u = st.u, P = o.prog, per = o.per || 4;
  const chs = []; for (let j = 0; j < nm; j++) { const pr = P[(j + (o.pj || 0)) % P.length], c = Array.isArray(pr) ? bqChord(k, pr[0], pr[1]) : bqChord(k, pr); chs.push(c); S.ch.push({ at: j * m, d: m, c, b: c.bass }) }
  for (let j = 0; j < nm; j++) bqBassPat(k, st, S, j, chs[j], chs[j + 1], o.bpat);
  const lo = k.key + o.lo, hi = k.key + o.hi; let prev = st.lastU1 ?? (k.key + o.start);
  for (let a = 0; a < nm; a += per) {
    const len = Math.min(per, nm - a), kind = o.kind ? o.kind(a / per) : 'arch', pat = o.mpat;
    const sl = []; for (let j = a; j < a + len; j++) { const sj = bqSlots(Array.isArray(pat[0]) ? pat[(j - a) % pat.length] : pat, j * m, m, u); sl.push(...sj) }
    const mid = (lo + hi) / 2, rg = (hi - lo) / 2 - 3;
    const cont = f => kind == 'desc' ? hi - 3 - 2 * rg * f * .8 : kind == 'asc' ? lo + 3 + 2 * rg * f * .8 : mid + rg * Math.sin(Math.PI * f) * .9 - 2;
    const fix = {}; if (o.endTone && a + len >= nm) fix[sl.length - 1] = o.endTone(k, chs[nm - 1], hi, lo);
    const mel = bqMel(k, { sl, ch: S.cAt, md: st.mode, start: prev, lo, hi, cont, rr: o.rr ?? .8, fix });
    for (const e of mel) S.u1.push(e); prev = mel[mel.length - 1].m;
  }
  st.lastU1 = prev;
  // trilles aux cadences : fin de chaque énoncé et de la section
  for (let a = per - 1; a < nm; a += per) { let last = null; for (const e of S.u1) if (e.at < (a + 1) * m && e.at >= a * m) last = e; if (last && last.d >= 4 && k.chance(o.tr ?? .7)) last.tr = true }
  S.u2 = bqThirds(k, S, S.u1, k.key + o.lo - 8, k.key + o.hi - 4);
  S.cads = []; for (let a = per - 1; a < nm; a += per) S.cads.push(a);
}

// lecture : événements d'une voix dans la mesure, avec diminution
function bqVoiceEvs(k, st, list, base, lvl, dmax) {
  const end = base + st.m, out = [];
  for (let i = 0; i < list.length; i++) { const e = list[i]; if (e.at < base - 1e-6 || e.at >= end - 1e-6) continue; for (const x of bqDim(k, st, e, list[i + 1], lvl)) out.push(x) }
  return out;
}
function bqNiveau(k, st) {
  const M = k.M, e = k.sec.e, x = st.x;
  let lv = Math.round(e * 4.4) + (M.dance > .35 ? 1 : 0) + (st.extra || 0) + (k.hold ? 0 : (M.drift > .6 ? 1 : 0));
  return bqCl(lv, x.min ?? 0, x.max ?? 4);
}
// accords du clavier : continuo, luth (strum), harpe (arpège roulé), orgue (tenu)
const BQ_FG = [[0, 1, 2, 1], [0, 2, 1, 2], [0, 1, 2, 3], [2, 1, 0, 1], [0, 2, 3, 2]];
function bqKb(k, st, base, lvl, T, vel) {
  const S = st.S, x = st.x, sd = k.sd * st.q, kind = x.kb || 'cont', e8 = st.e8, e16 = st.e16;
  for (const ce of S.ch) {
    if (ce.at < base - 1e-6 || ce.at >= base + st.m - 1e-6) continue;
    const vo = bqVoice(st, ce.c), t0 = T(ce.at), ds = ce.d * sd, b = ce.b ?? ce.c.bass, end = ce.at + ce.d;
    const acc = k.sec.pos < .02 && ce.at == 0 ? 1 : .5, vv = vel * (.8 + .4 * acc);
    if (kind == 'organ') { for (const mm of vo) k.note('k', t0, mm, vv * .8, { d: ds, pan: -.2 }); k.note('k', t0, b, vv * .9, { d: ds, pan: -.2 }); continue }
    if (kind == 'harp') {
      const tones = [b + 12 > 52 ? b : b + 12, vo[0], vo[1], vo[2], vo[0] + 12], un = lvl >= 2 ? e8 : 2 * e8, up = [0, 1, 2, 3, 4, 3, 2, 1];
      for (let i = 0, a = ce.at; a < end - 1e-6; i++, a += un) k.note('k', T(a), tones[up[i % 8]] + (up[i % 8] == 4 && tones[4] > 86 ? -12 : 0), vv * (up[i % 8] == 3 ? .75 : .9), { d: un * sd * 3, pan: -.25 + .1 * up[i % 8] });
      continue;
    }
    const spread = kind == 'luth' ? .03 : .016, jit = st.x.pre && k.sec.i == 0 ? (k.rnd() - .5) * .08 : 0, pre = st.x.pre && k.sec.i == 0 ? .09 : spread;
    const strum = (at, v2, dir) => { const t1 = T(at) + jit; const ord = dir < 0 ? [2, 1, 0] : [0, 1, 2]; ord.forEach((ix, i) => k.note('k', t1 + i * pre, vo[ix], v2 * (.85 + .15 * ix / 2), { d: Math.min(ds, (end - at) * sd) + .2, pan: -.2 + ix * .08 })) };
    if (lvl <= 1) {
      k.note('k', t0, b, vv * .9, { d: ds, pan: -.1 }); strum(ce.at, vv, kind == 'luth' ? -1 : 1);
      if (lvl == 1) for (let a = ce.at + st.u; a < end - 1e-6; a += st.u) strum(a, vv * .6, 1);
    } else {
      const fg = BQ_FG[(x.fgi + (st.fgI || 0)) % BQ_FG.length], un = lvl == 2 ? e8 : e16, Tn = [vo[0], vo[1], vo[2], vo[0] + 12 > 86 ? vo[0] : vo[0] + 12];
      k.note('k', t0, b, vv, { d: ds, pan: -.1 });
      for (let i = 0, a = ce.at + un; a < end - 1e-6; i++, a += un) k.note('k', T(a), Tn[fg[i % 4]], vv * (.55 + .2 * acc * (i % 4 == 0)), { d: un * sd * 2.4, pan: -.2 + (i % 3) * .1 });
      if (lvl >= 3) k.note('k', t0, b - 12 < 36 ? b : b - 12, vv * .6, { d: ds, pan: -.1 });
    }
  }
}
function bqVel(st, v, ch) { return v }
// une mesure : on planifie toutes ses notes d'un coup (heure = k.t + (pas - début) × durée d'un pas)
function bqPlay(k, st, base) {
  const S = st.S, sd = k.sd * st.q, m = st.m, lvl = st.lvl = bqNiveau(k, st), M = k.M, x = st.x;
  const rit = x.rit ? (S.cads && S.cads.includes(base / m) ? x.rit : 0) : 0;
  const ing = x.ing || 0, e8 = st.e8;
  const T = at => { let t = k.t + (at - base) * sd; const f = (at - base) / m; if (rit) t += sd * m * rit * .05 * f * f; if (ing && at % st.u == e8 && Math.abs(at - Math.round(at)) < 1e-6) t += ing * e8 * sd; return t };
  const dyn = .62 + .5 * bqCl(M.energy, 0, 1.15), V = x.vel || {};
  const play = (role, list, lv, base0, v0, pan, leg) => {
    for (const e of bqVoiceEvs(k, st, list, base, lv)) {
      const acc = (e.at - 0) % m < 1e-6 ? 1 : (e.at % st.u < 1e-6 ? .45 : 0), v = v0 * dyn * (.84 + .2 * acc + (e.s ? .06 : 0));
      k.note(role, T(e.at), e.m, v, { d: e.d * sd + (leg || 0), pan });
    }
  };
  play('b', bqBassEvs(k, st, base, lvl), 0, base, (V.b ?? .34), -.1, .03);
  const lm = Math.min(lvl, x.dm1 ?? 4);
  play('v', S.u1, lm, base, (V.v ?? .3), .22, .04);
  play('w', S.u2, Math.min(Math.max(0, lvl - 1), x.dm1 ?? 4), base, (V.w ?? .25), -.28, .04);
  if (S.u3) play('x', S.u3, Math.max(0, lvl - 1), base, (V.x ?? .22), .3, .04);
  if (S.kmode == 'line') play('k', S.kl, Math.max(0, lvl - 1), base, V.k ?? .26, -.05, .05);
  else bqKb(k, st, base, lvl, T, (V.k ?? .24) * dyn);
  bqDrums(k, st, base, T);
  // orgue positif : tient l'accord dans les tutti (couche t)
  if (st.x.org) for (const ce of S.ch) if (ce.at >= base - 1e-6 && ce.at < base + m - 1e-6 && ce.d >= 4) { const vo = bqVoice({ vl: null }, ce.c); k.note('o', T(ce.at), ce.c.bass + 12, (V.o ?? .14) * dyn, { d: Math.min(ce.d, m) * sd, pan: .05 }); vo.forEach(mm => k.note('o', T(ce.at), mm - 12 < 48 ? mm : mm - 12, (V.o ?? .14) * dyn * .6, { d: Math.min(ce.d, m) * sd, pan: .05 })) }
}
function bqBassEvs(k, st, base, lvl) {
  const S = st.S, out = [], end = base + st.m;
  for (let i = 0; i < S.bass.length; i++) {
    const e = S.bass[i]; if (e.at < base - 1e-6 || e.at >= end - 1e-6) continue; const nx = S.bass[i + 1];
    if (lvl >= 3 && !e.nw && e.d >= 2 * st.u) {
      const n = Math.floor(e.d / st.u), ch = S.cAt(e.at), bp = bqPc(e.m), ups = ch.pcs.map(pc => e.m + ((pc - bp + 12) % 12)).sort((a, b) => a - b).map(mm => mm > k.key + 9 ? mm - 12 : mm), sq = [0, 2, 1, 2];
      for (let q = 0; q < n; q++) out.push({ at: e.at + q * st.u, d: q == n - 1 ? e.d - q * st.u : st.u, m: q == 0 ? e.m : (ups[sq[q % 4] % ups.length] ?? e.m), nw: true });
    } else out.push(e);
  }
  return out;
}
function bqDrums(k, st, base, T) {
  if (!st.x.dm) return; const m = st.m, u = st.u, M = k.M;
  for (let a = 0; a < m; a += u) { const strong = a == 0; k.drum(strong ? 'kick' : 'perc', T(base + a), strong ? .5 : .3, { pan: strong ? 0 : .3 });
    if (M.energy > .75 || M.dance > .3) k.drum('shaker', T(base + a + st.e8), .22, {}) }
}

// ---------------------------------------------------------------------------------
// Contrepoint : lignes consonantes avec les autres voix, blocs rigides (sujet + contre-sujet), harmonie lue dans la partition
// ---------------------------------------------------------------------------------
const bqPos = (k, md, pos, alt) => k.key + 12 * Math.floor(pos / 7) + (md == 'm' ? BQ_MIN : BQ_MAJ)[((pos % 7) + 7) % 7] + (alt || 0);
function bqSound(others, at) { const r = []; for (const arr of others) for (const e of arr) if (e.at <= at + 1e-6 && e.at + e.d > at + 1e-6) { r.push(e.m); break } return r }
function bqCp(k, o) {
  const out = [], n = o.sl.length, md = o.md, sc = (md == 'm' ? BQ_MIN : BQ_MAJ).map(x => bqPc(k.key + x)); if (md == 'm') sc.push(bqPc(k.key + 11));
  let prev = o.start, pp = null; const cons = o.inv ? [3, 4, 8, 9] : [0, 3, 4, 7, 8, 9], last = {};
  for (let i = 0; i < n; i++) {
    const s = o.sl[i], X = bqSound(o.others, s.at); let best = prev, bs = -1e9;
    for (let m = o.lo; m <= o.hi; m++) {
      if (!sc.includes(bqPc(m))) continue;
      const dv = m - prev; if (md == 'm') { const pc = bqPc(m); if (pc == bqPc(k.key + 10) && dv > 0) continue; if (pc == bqPc(k.key + 11) && dv <= 0) continue }
      let sco = -Math.abs(dv) * .8 - Math.abs(m - o.cen) * .12;
      if (Math.abs(dv) > 7) sco -= 4; if (dv == 0) sco -= s.s ? 5 : 3.2; if (Math.abs(dv) == 6) sco -= 5;
      if (pp != null && dv != 0 && Math.sign(dv) == Math.sign(prev - pp) && Math.abs(dv) <= 2) sco += .8;
      if (pp != null && m == pp) sco -= 1;
      X.forEach((x, j) => {
        const ic = Math.abs(m - x) % 12;
        if (s.s) { sco += cons.includes(ic) ? 2.2 : (ic == 5 && !o.inv ? -1.4 : -6.5); if (ic == 0 && m == x) sco -= 3; if ((ic == 7 || ic == 0) && last[j] == ic && dv != 0) sco -= 2.5 }
        else sco += cons.includes(ic) || ic == 0 || ic == 7 ? .4 : -1.1;
      });
      sco += k.rnd() * (o.rr ?? .6); if (sco > bs) { bs = sco; best = m }
    }
    if (s.s) X.forEach((x, j) => { last[j] = Math.abs(best - x) % 12 });
    out.push({ at: s.at, d: s.d, m: best, s: s.s }); pp = prev; prev = best;
  }
  return out;
}
const bqShift = (list, at0, sh) => list.map(e => Object.assign({}, e, { at: e.at + at0, m: e.m + sh }));
// harmonie lue dans la partition, temps par temps (le continuiste lit la basse et les voix)
function bqInfer(k, st, S, len) {
  const ch = []; let prev = null;
  for (let at = 0; at < len - 1e-6; at += st.u) {
    const w = {}; const add = (m, wt) => { const p = bqPc(m); w[p] = (w[p] || 0) + wt };
    let bm = null; for (const e of S.bass) if (e.at <= at + 1e-6 && e.at + e.d > at + 1e-6) bm = e.m;
    if (bm != null) add(bm, 2);
    for (const arr of [S.u1, S.u2, S.u3 || [], S.kl || []]) for (const e of arr) if (e.at <= at + 1e-6 && e.at + e.d > at + 1e-6) { add(e.m, 1); break }
    const roots = Object.keys(w).map(Number);
    if (!roots.length) { if (prev) prev.d += st.u; else { prev = { at, d: st.u, c: bqChord(k, st.mode == 'm' ? 'i' : 'I') }; ch.push(prev) } continue }
    let best = null, bs = -1e9;
    for (const r of roots) for (const q of ['M', 'm', 'd', '7']) {
      const iv = BQ_QI[q], pcs = iv.map(x => (r + x) % 12); let sc = 0;
      for (const p in w) sc += pcs.includes(+p) ? w[p] : -.5 * w[p];
      if (bm != null) sc += pcs.includes(bqPc(bm)) ? .8 : -2; if (bm != null && r == bqPc(bm)) sc += .6;
      if (q == '7') sc -= .8; if (sc > bs) { bs = sc; best = { r, q, iv, pcs } }
    }
    let root = k.key + ((best.r - bqPc(k.key) + 12) % 12); while (root > k.key + 7) root -= 12;
    const c = { n: 'x', root, q: best.q, iv: best.iv, pcs: best.pcs, bass: bm ?? root, dom: ((best.q == 'M' || best.q == '7') && best.r == bqPc(k.key + 7)) || (best.q == 'd' && best.r == bqPc(k.key + 11)) };
    if (prev && prev.c.root == c.root && prev.c.q == c.q && at % st.m != 0) prev.d += st.u; else { prev = { at, d: st.u, c }; ch.push(prev) }
  }
  return ch;
}
// ---------------------------------------------------------------------------------
// Recettes : une par pièce (RC[x.rc](k, st, i, nm) remplit st.S pour la section i de nm mesures)
// ---------------------------------------------------------------------------------
const RC = {};
const bqCopy = (st, src, extra) => { const S = st.S; for (const key of ['bass', 'ch', 'u1', 'u2', 'kl']) S[key] = src[key]; S.cads = src.cads; st.extra = extra || 0 };
const bqSave = (st, i) => { const S = st.S; st.mat[i] = { bass: S.bass, ch: S.ch, u1: S.u1, u2: S.u2, kl: S.kl, cads: S.cads } };
// PASSACAILLE : basse obstinée de quatre mesures (ré do si♭ la), une variation par énoncé
RC.pass = (k, st, i, nm) => {
  const mp = [[12], [12], [8, 4], [4, 8], [4, 4, 4], [4, 4, 4], [6, 2, 4], [4, 2, 2, 4], [4, 4, 4], [8, 4], [12], [12]][i] || [4, 8];
  bqOver(k, st, nm, { prog: [['i', 0], ['VII', -2], ['VI', -4], ['V', -5]], bpat: i == 0 ? [[12, 'r']] : [[4, 'r'], [8, 'r']], mpat: mp, lo: st.rg[0], hi: st.rg[1], start: st.x.st0 ?? 24,
    kind: () => ['desc', 'arch', 'asc'][(st.stmt++) % 3], rr: .8, tr: .75 });
};
// CHACONNE : grille de huit mesures, en mineur puis en majeur relatif (t3), puis retour
RC.cha = (k, st, i, nm) => {
  const mn = [['i', 0], ['V', -5], ['VI', -4], ['III', -9], ['iv', -7], ['i', -12], ['V', -5], ['V', -5]], mj = [['I', 0], ['V', -5], ['vi', -3], ['iii', -8], ['IV', -7], ['I', 0], ['V7', -5], ['V', -5]];
  const mp = [[8, 4], [4, 8], [4, 4, 4], [4, 2, 2, 4], [4, 4, 4], [6, 2, 4], [8, 4]][i % 7];
  bqOver(k, st, nm, { prog: st.mode == 'M' ? mj : mn, bpat: [[4, 'r'], [8, 'r']], mpat: mp, lo: st.rg[0], hi: st.rg[1], start: st.x.st0 ?? 24, kind: a => ['arch', 'desc'][(st.stmt++) % 2], rr: .9, tr: .6, per: 8 });
};
// FOLIA : le thème est écrit une fois (16 mesures), puis varié (diminutions, arpèges) sans jamais changer
RC.fol = (k, st, i, nm) => {
  if (!st.mat.fol) {
    bqOver(k, st, nm, { prog: [['i', 0], ['V', -5], ['i', 0], ['VII', -2], ['III', 3], ['VII', -2], ['i', 0], ['V', -5], ['i', 0], ['V', -5], ['i', 0], ['VII', -2], ['III', 3], ['VII', -2], ['V', -5], ['i', 0]],
      bpat: [[4, 'r'], [8, 'r']], mpat: [[4, 8], [6, 2, 4], [4, 8], [8, 4]], lo: st.rg[0], hi: st.rg[1] - 2, start: st.x.st0 ?? 24, kind: a => ['arch', 'desc', 'arch', 'desc'][a % 4], rr: .5, tr: .8 });
    st.mat.fol = { bass: st.S.bass, ch: st.S.ch, u1: st.S.u1, u2: st.S.u2, kl: st.S.kl, cads: st.S.cads };
  } else bqCopy(st, st.mat.fol, 0);
  st.dimType = i % 3 == 2 ? 'arp' : 'walk';
};
// SARABANDE : A A' B B' (la reprise est ornée) puis un double (tout reparaît en doubles croches)
RC.sar = (k, st, i, nm) => {
  const A = [['i', 0], ['iv', -7], ['V', -5], ['i', 0], ['VI', -4], ['iv', -7], ['V', -5], ['V', -5]], B = [['III', 3], ['VII', -2], ['i', 0], ['iv', -7], ['VI', -4], ['iv', -7], ['V', -5], ['i', 0]];
  const build = (prog, start) => bqOver(k, st, 8, { prog, bpat: [[4, 'r'], [8, 'r']], mpat: [[4, 8], [6, 2, 4], [4, 8], [8, 4]], lo: st.rg[0], hi: st.rg[1] - 2, start, kind: a => 'arch', rr: .5, tr: .85, per: 4 });
  if (i == 0) { st.S.len = 96; build(A, 24); bqSave(st, 'A') }
  else if (i == 1) { bqCopy(st, st.mat.A, 1); st.ornP = bqCl(st.x.ornP + .3, 0, 1) }
  else if (i == 2) { build(B, 24); bqSave(st, 'B') }
  else if (i == 3) { bqCopy(st, st.mat.B, 1) }
  else { // double : A puis B
    const a = st.mat.A, b = st.mat.B, off = 96, S = st.S, sh = (l, o) => l.map(e => Object.assign({}, e, { at: e.at + o }));
    for (const key of ['bass', 'u1', 'u2']) S[key] = a[key].concat(sh(b[key], off)); S.ch = a.ch.concat(b.ch.map(e => Object.assign({}, e, { at: e.at + off }))); S.cads = a.cads.concat(b.cads.map(j => j + 8)); st.extra = 2;
  }
};
// LAMENTO : basse chromatique descendante (ré do# do si si♭ la), au-dessus des retards qui se résolvent vers le bas (7-6, 4-3), puis une cadence
RC.lam = (k, st, i, nm) => {
  const S = st.S, m = st.m, G = [['i', 0], ['V', -1], ['VII', -2], ['IV', -3], ['VI', -4], ['V', -5], ['iv', -7], ['V', -5]];
  const lift = i == 4 ? 5 : 0, lo = k.key + 17 + lift, hi = k.key + 33 + lift;
  const chs = G.map(g => bqChord(k, g[0], g[1]));
  for (let j = 0; j < nm; j++) { const c = chs[j % 8]; S.ch.push({ at: j * m, d: m, c, b: c.bass }); S.bass.push({ at: j * m, d: m, m: c.bass, s: true, nd: true, nw: true }) }
  let s = st.lastU1 ?? k.key + 24;
  for (let j = 0; j < nm; j++) {
    const c = chs[j % 8]; let sus = s; while (sus > hi) sus -= 12; while (sus < lo + 5) sus += 12;
    let r = null; for (let q = sus - 1; q >= sus - 5; q--) if (c.pcs.includes(bqPc(q))) { r = q; break }
    const isChordTone = c.pcs.includes(bqPc(sus)); if (isChordTone || r == null) { r = null; for (let q = sus - 2; q >= sus - 5; q--) if (c.pcs.includes(bqPc(q))) { r = q; break } if (r == null) r = sus - 3 }
    if (r < lo) r += 12;
    S.u1.push({ at: j * m, d: 8, m: sus, s: true, nd: !isChordTone });
    S.u1.push({ at: j * m + 8, d: m - 8, m: r, s: true, tr: (j % 4 == 3) && k.chance(.8) });
    s = r;
  }
  st.lastU1 = s; S.u2 = bqThirds(k, S, S.u1, lo - 8, hi - 4); S.cads = [3, 7];
};
// TOMBEAU : rythmes pointés, un seul souffle qui s'éteint
RC.tom = (k, st, i, nm) => {
  const mp = [[6, 2, 8], [6, 2, 4, 4], [6, 2, 8], [6, 2, 2, 2, 4], [6, 2, 4, 4], [6, 2, 8], [8, 8], [6, 2, 4, 4]];
  const lift = i == 3 ? 4 : 0;
  bqOver(k, st, nm, { prog: [['i', 0], ['VI', -4], ['iv', -7], ['V7', -5], ['i', 0], ['III', 3], ['VII', -2], ['V', -5]], bpat: [[8, 'r'], [8, 'r']], mpat: mp, lo: 14 + lift, hi: 31 + lift, start: 24,
    kind: a => i == 3 ? 'arch' : i >= 4 ? 'desc' : 'arch', rr: .6, tr: .8, per: 4 });
};

// ---------------------------------------------------------------------------------
// Aides : hasard local (une même recette rejouée redonne la même musique), fin de pièce, cadence de secousse
// ---------------------------------------------------------------------------------
function bqRng(seed) { let s = seed | 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
function bqSeeded(k, seed, fn) {
  const r = bqRng(seed), a = k.rnd, b = k.chance, c = k.pick; k.rnd = r; k.chance = p => r() < p; k.pick = A => A[(r() * A.length) | 0];
  try { return fn() } finally { k.rnd = a; k.chance = b; k.pick = c }
}
const bqLong = (st, n) => st.m == 16 ? [[8, 8], [8, 8], [16], [16]].slice(4 - n) : (st.u == 6 ? [[6, 6], [6, 6], [12], [12]] : [[4, 8], [4, 8], [12], [12]]).slice(4 - n);
// FIN : iv V7 I(picarde) I, la ligne descend vers la tonique, trille final, le dernier accord tient la mesure
function bqFin(k, st, nm) {
  const mn = st.mode == 'm', P = mn ? [['iv', -7], ['V7', -5], ['I', 0], ['I', 0]] : [['IV', -7], ['V7', -5], ['I', 0], ['I', 0]], m = st.m;
  const prog = nm >= 4 ? P.slice(0, 4) : P.slice(4 - nm).slice(0, nm);
  bqOver(k, st, nm, { prog, bpat: [[m, 'r']], mpat: bqLong(st, nm), lo: st.rg[0], hi: st.rg[1], start: 22, kind: () => 'desc', rr: .4, tr: 1, per: nm, endTone: (kk, ch) => kk.key + 24 });
  for (const e of st.S.u1) e.nd = e.at < (nm - 2) * m ? e.nd : true;
  st.S.fin = true;
}
function bqCadS(k, st) {
  const keep = st.S, m = st.m; st.S = bqNewS(2 * m); const ex = st.stmt;
  bqOver(k, st, 2, { prog: [['V', -5], ['I', 0]], bpat: [[m, 'r']], mpat: [m == 16 ? [8, 8] : [6, 6], [m]], lo: st.rg[0], hi: st.rg[1], start: 24, kind: () => 'desc', rr: .3, tr: 1, per: 2, endTone: kk => kk.key + 24 });
  const c = st.S; st.S = keep; st.stmt = ex; return c;
}
// ---------------------------------------------------------------------------------
// CONCERTO : ritournelle (tutti) qui revient, épisodes de solo en tons voisins
// ---------------------------------------------------------------------------------
RC.con = (k, st, i, nm) => {
  const n = k.sec.n, major = st.mode == 'M', rg = st.rg, m = st.m;
  const RIT = [['i', 0], ['iv', -7], ['VII', -2], ['III', -9], ['VI', -4], ['ii°', -10], ['V', -5], ['i', 0]];
  const RITM = [['I', 0], ['IV', -7], ['ii', -10], ['V', -5], ['I', 0], ['IV', -7], ['V7', -5], ['I', 0]];
  const EPM = [['I', 0], ['vi', -3], ['ii', -10], ['V', -5], ['I', 0], ['IV', -7], ['V7', -5], ['I', 0]];
  const EPm = [['i', 0], ['V', -5], ['i', 0], ['iv', -7], ['VII', -2], ['III', -9], ['V', -5], ['i', 0]];
  const motor = [[2, 'r'], [2, 'o'], [2, 'r'], [2, 'o'], [2, 'r'], [2, 'o'], [2, 'r'], [2, 'o']], walk = [[4, 'r'], [4, 'f'], [4, 'r'], [4, 'f']];
  if (n.startsWith('RIT')) {
    bqSeeded(k, 7001 + (major ? 1 : 0), () => bqOver(k, st, nm, { prog: major ? RITM : RIT, bpat: motor, mpat: [2, 2, 2, 2, 2, 2, 2, 2], lo: rg[0], hi: rg[1], start: 24, kind: a => ['arch', 'desc'][a % 2], rr: .6, tr: .7, per: 4 }));
    st.lastU1 = null;
  } else {
    const sol = [[1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2], [2, 2, 1, 1, 1, 1, 1, 1, 2, 2, 2], [1, 1, 1, 1, 2, 2, 1, 1, 1, 1, 2, 2], [4, 1, 1, 1, 1, 1, 1, 1, 1, 4]];
    bqOver(k, st, nm, { prog: major ? EPM : EPm, bpat: walk, mpat: sol, lo: rg[0], hi: rg[1] + 2, start: 26, kind: a => ['asc', 'arch', 'desc', 'arch'][(st.stmt++) % 4], rr: 1.1, tr: .5, per: 2, pj: i });
  }
};
// ---------------------------------------------------------------------------------
// CANON : le sol de huit accords, une ligne neuve tous les quatre mesures, copiée quatre mesures plus tard (voix B) et huit (voix C)
// ---------------------------------------------------------------------------------
RC.can = (k, st, i, nm) => {
  const S = st.S, m = st.m, h = m / 2, rg = st.rg;
  const G = [['I', 0], ['V', -5], ['vi', -3], ['iii', -8], ['IV', -7], ['I', -12], ['IV', -7], ['V', -5]];
  for (let j = 0; j < nm * 2; j++) { const g = G[j % 8], c = bqChord(k, g[0], g[1]); S.ch.push({ at: j * h, d: h, c, b: c.bass }); S.bass.push({ at: j * h, d: h, m: c.bass, s: true, nd: true, nw: i > 0 && j % 2 == 1 && st.x.walk }) }
  const rh = st.x.canR || [[4, 4, 4, 4], [2, 2, 2, 2, 2, 2, 2, 2], [2, 2, 1, 1, 2, 2, 1, 1, 4], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]];
  const prog = [0, 0, 1, 1, 2, 2, 3, 3, 2, 1, 0][st.bn || 0] ?? 0; // rythme : noires → croches → mêlé → doubles croches → retour
  const blocks = st.blocks || (st.blocks = []);
  for (let b = 0; b < nm / 4; b++) {
    const gi = (st.bn || 0), ri = Math.min(gi < 2 ? 0 : gi < 4 ? 1 : gi < 7 ? 2 : gi < 9 ? 3 : 2, rh.length - 1), bs = b * 4 * m;
    if (st.mute) { blocks.push(null); st.bn = gi + 1; continue }
    const sl = []; for (let j = 0; j < 4; j++) sl.push(...bqSlots(rh[ri], bs + j * m, m, st.u));
    const cont = f => (rg[0] + rg[1]) / 2 + k.key + (gi % 2 ? -1 : 1) * 4 * Math.sin(Math.PI * f * 1.5) + (gi % 3 - 1) * 2;
    const mel = bqMel(k, { sl, ch: a => S.cAt(a), md: st.mode, start: st.lastU1 ?? k.key + 24, lo: k.key + rg[0], hi: k.key + rg[1], cont, rr: .9 });
    st.lastU1 = mel[mel.length - 1].m; blocks.push(mel.map(e => Object.assign({}, e, { at: e.at - bs, nd: true }))); st.bn = gi + 1;
    if (mel.length) mel[mel.length - 1].tr = false;
  }
  const nb = blocks.length, n0 = nb - nm / 4;
  for (let b = 0; b < nm / 4; b++) {
    const cur = blocks[n0 + b], p1 = blocks[n0 + b - 1], p2 = blocks[n0 + b - 2], bs = b * 4 * m;
    if (cur) for (const e of cur) S.u1.push(Object.assign({}, e, { at: e.at + bs }));
    if (p1) for (const e of p1) S.u2.push(Object.assign({}, e, { at: e.at + bs }));
    if (p2) { S.u3 = S.u3 || []; for (const e of p2) S.u3.push(Object.assign({}, e, { at: e.at + bs, m: e.m - 12 })) }
  }
  S.cads = [3]; if (st.x.canMute && i == 0) { S.u1 = []; S.u2 = []; S.u3 = [] }
};
// ---------------------------------------------------------------------------------
// FUGUE (FUGATO, GIGUE) : sujet, réponse à la quinte, contrepoint libre vérifié, épisodes en séquence, entrées en tons voisins,
// renversement, augmentation, strette, pédale
// ---------------------------------------------------------------------------------
function bqSubj(k, st, o) {
  const sj = o.subj || st.x.subj, out = []; let at = o.at;
  for (const [d, p, a] of sj) {
    const pos = (o.inv ? -p : p) + (o.sh || 0), dd = d * (o.aug || 1);
    out.push({ at, d: dd, m: bqPos(k, st.mode, pos, st.mode == 'm' && !o.inv ? (a || 0) : 0) + (o.oct || 0), s: (at % st.u) < 1e-6, nd: true }); at += dd;
  }
  return out;
}
const bqSubjLen = (st, sj) => (sj || st.x.subj).reduce((a, x) => a + x[0], 0);
// épisode : un motif (début du sujet) répété en séquence descendante, seconde voix en tierces parallèles, ou ascendante
function bqSeq(k, st, o) {
  const mot = o.mot || st.x.mot, out = [], th = []; let at = o.at;
  for (let r = 0; r < o.n; r++) for (const [d, p] of mot) {
    const pos = p + (o.sh || 0) - (o.dir || 1) * r * (o.step || 1);
    out.push({ at, d, m: bqPos(k, st.mode, pos, 0) + (o.oct || 0), s: (at % st.u) < 1e-6, nd: true });
    th.push({ at, d, m: bqPos(k, st.mode, pos - (o.third || 2), 0) + (o.oct2 ?? (o.oct || 0)), s: (at % st.u) < 1e-6, nd: true }); at += d;
  }
  return { main: out, third: th, end: at };
}
function bqPed(k, st, from, to, pos, oct) { // pédale : une note par mesure (tenue)
  const out = []; for (let a = from; a < to - 1e-6; a += st.m) out.push({ at: a, d: st.m, m: bqPos(k, st.mode, pos, 0) + oct, s: true, nd: true, nw: true }); return out;
}
function bqFug(k, st, nm, plan) {
  const S = st.S, m = st.m, len = nm * m, key = k.key, md = st.mode;
  const RGE = { v: [key + 14, key + 31, key + 22], w: [key + 5, key + 22, key + 14], b: [key - 12, key + 7, key - 3] };
  const L = { v: [], w: [], b: [] }, gaps = [];
  for (const vn of ['v', 'w', 'b']) for (const sg of plan[vn] || []) { if (sg.ev) for (const e of sg.ev) L[vn].push(e); else if (sg.free) gaps.push({ vn, from: sg.free[0], to: sg.free[1] }) }
  const pats = st.x.cpats || [[4, 4, 4, 4], [2, 2, 2, 2, 4, 4], [4, 2, 2, 2, 2, 4], [2, 2, 2, 2, 2, 2, 2, 2]];
  const order = { v: 0, w: 1, b: 2 }; gaps.sort((a, b) => order[a.vn] - order[b.vn] || a.from - b.from);
  for (const g of gaps) {
    const sl = []; for (let j = Math.floor(g.from / m); j * m < g.to - 1e-6; j++) { const pt = pats[(k.rnd() * pats.length) | 0]; for (const s of bqSlots(pt, j * m, m, st.u)) if (s.at >= g.from - 1e-6 && s.at + s.d <= g.to + 1e-6) sl.push(s) }
    const [lo, hi, cen] = RGE[g.vn], before = L[g.vn].filter(e => e.at < g.from).sort((a, b) => b.at - a.at)[0];
    const others = ['v', 'w', 'b'].filter(x => x != g.vn).map(x => L[x]);
    const ev = bqCp(k, { sl, md, start: before ? before.m : cen, lo, hi, cen, others, inv: g.vn == 'b' ? false : false, rr: .7 });
    for (const e of ev) { if (g.vn == 'b') e.nw = true; L[g.vn].push(e) }
  }
  for (const vn of ['v', 'w', 'b']) L[vn].sort((a, b) => a.at - b.at);
  for (const e of L.b) e.nw = true;
  S.u1 = L.v; S.u2 = L.w; S.bass = L.b; S.kmode = 'chords'; S.ch = bqInfer(k, st, S, len); S.cads = [nm - 1];
  if (plan.trill && L.v.length) { const l = L.v[L.v.length - 1]; if (l.d >= 4) l.tr = true }
}
RC.fug = (k, st, i, nm) => {
  const n = k.sec.n, m = st.m, sj = st.x.subj, SL = bqSubjLen(st, sj), oc = st.x.octs || { v: 24, w: 12, b: 0 }, v0 = oc.v, w0 = oc.w, b0 = oc.b;
  const O = (vn, at, o) => ({ ev: bqSubj(k, st, Object.assign({ at, oct: vn == 'v' ? v0 : vn == 'w' ? w0 : b0 }, o)) });
  const plan = { v: [], w: [], b: [] }, ans = st.x.ans ?? 4, F = (a, b) => ({ free: [a, b] });
  if (n.startsWith('EXPO')) {
    plan.v = [O('v', 0), F(SL, nm * m)]; plan.w = [{ rest: 1 }, O('w', SL, { sh: ans }), F(2 * SL, nm * m)]; plan.b = [{ rest: 1 }, O('b', 2 * SL, { sh: 0 }), F(3 * SL, nm * m)];
    if (nm * m < 3 * SL + m) plan.b = [{ rest: 1 }, O('b', 2 * SL, { sh: 0 })];
  } else if (n.startsWith('EPI')) {
    const dir = n.endsWith('2') ? -1 : 1, s = bqSeq(k, st, { at: 0, n: nm * 2, sh: dir > 0 ? 4 + (i % 2) * 2 : 0, dir, step: 1, oct: dir > 0 ? v0 : 12, oct2: dir > 0 ? v0 : 12 });
    plan.v = [{ ev: s.main.filter(e => e.at < nm * m) }]; plan.w = [{ ev: s.third.filter(e => e.at < nm * m) }]; plan.b = [F(0, nm * m)];
  } else if (n.startsWith('MED')) {
    const sh = st.x.med ? st.x.med[(i >> 1) % st.x.med.length] : 2, who = i % 4 == 2 ? 'w' : 'v';
    plan[who] = [O(who, 0, { sh }), F(SL, nm * m)]; const other = who == 'v' ? 'w' : 'v'; plan[other] = [F(0, nm * m)]; plan.b = [F(0, nm * m)]; plan.trill = true;
  } else if (n.startsWith('INV')) {
    plan.v = [O('v', 0, { inv: true, sh: 7 }), F(SL, nm * m)]; plan.w = [F(0, m), O('w', m * 2, { inv: true, sh: 4 + 7 - 7 }), F(2 * m + SL, nm * m)]; plan.b = [F(0, nm * m)];
    if (2 * m + SL > nm * m) plan.w = [F(0, m), O('w', m * 2, { inv: true, sh: 4 })];
  } else if (n.startsWith('AUG')) {
    plan.b = [O('b', 0, { aug: 2 }), F(2 * SL, nm * m)]; const s = bqSeq(k, st, { at: 0, n: Math.floor(nm * m / 8), sh: 4, dir: 1, step: 1, oct: v0, oct2: v0 });
    plan.v = [{ ev: s.main.filter(e => e.at + e.d <= 2 * SL + 1e-6) }, F(2 * SL, nm * m)]; plan.w = [{ ev: s.third.filter(e => e.at + e.d <= 2 * SL + 1e-6) }, F(2 * SL, nm * m)];
  } else if (n.startsWith('STRET')) {
    plan.v = [O('v', 0), F(SL, nm * m)]; plan.w = [F(0, m), O('w', m, { sh: ans }), F(m + SL, nm * m)]; plan.b = [F(0, 2 * m), O('b', 2 * m, { sh: 0 }), F(2 * m + SL, nm * m)];
    if (nm >= 6) plan.v = [O('v', 0), F(SL, 3 * m), O('v', 3 * m, { sh: 0 }), F(3 * m + SL, nm * m)];
    plan.trill = false;
  } else if (n.startsWith('PED')) {
    const dp = st.mode == 'm' ? 4 : 4, h = Math.min(2 * m, nm * m - 2 * m);
    plan.b = [{ ev: bqPed(k, st, 0, h, dp - 7, b0 + 0).map(e => Object.assign(e, { m: e.m })) }, { ev: bqPed(k, st, h, nm * m, 0, b0 - 0).map(e => e) }];
    const s = bqSeq(k, st, { at: 0, n: Math.floor(nm * m / 8), sh: 7, dir: 1, step: 1, oct: v0, oct2: v0, mot: [[2, 4], [2, 3], [2, 2], [2, 1]] });
    plan.v = [F(0, nm * m)]; plan.w = [{ ev: s.third.filter(e => e.at < nm * m).map(e => Object.assign(e, { m: e.m - 12 })) }]; plan.trill = true;
    plan.v = [{ ev: s.main.filter(e => e.at < nm * m).map(e => Object.assign(e, { nd: true })) }];
  } else { plan.v = [F(0, nm * m)]; plan.w = [F(0, nm * m)]; plan.b = [F(0, nm * m)] }
  bqFug(k, st, nm, plan);
};
RC.gig = (k, st, i, nm) => { // gigue fuguée : première partie (sujet, réponse, basse), seconde partie sur le sujet renversé, reprises ornées
  const n = k.sec.n, m = st.m, sj = st.x.subj, SL = bqSubjLen(st, sj), F = (a, b) => ({ free: [a, b] });
  const oc = st.x.octs || { v: 24, w: 12, b: 0 }, O = (vn, at, o) => ({ ev: bqSubj(k, st, Object.assign({ at, oct: oc[vn] }, o)) });
  const plan = { v: [], w: [], b: [] }, ans = st.x.ans ?? 4, len = nm * m, B = n.startsWith('B');
  const inv = B ? { inv: true, sh: 7 } : {};
  if (n.startsWith('FIN')) { bqFin(k, st, nm); return }
  if (n.startsWith('CODA')) {
    const s = bqSeq(k, st, { at: 0, n: nm * 2, sh: 7, dir: 1, step: 1, oct: oc.v, oct2: oc.v, mot: [[2, 4], [2, 5], [2, 4], [2, 3], [2, 2], [2, 3]] });
    plan.v = [{ ev: s.main.filter(e => e.at < len) }]; plan.w = [{ ev: s.third.filter(e => e.at < len) }]; plan.b = [F(0, len)]; plan.trill = true; bqFug(k, st, nm, plan); return;
  }
  plan.v = [O('v', 0, inv), F(SL, len)];
  plan.w = [F(0, SL / 2 > m ? m : m), O('w', 2 * m > SL ? m * 2 : SL, Object.assign({ sh: B ? 4 : ans }, B ? { inv: true, sh: 7 + ans - 4 + 0 } : {}))]; // le 2e sujet suit le premier
  plan.w = [F(0, SL), O('w', SL, B ? { inv: true, sh: 7 - ans + 7 + 0 } : { sh: ans }), F(2 * SL, len)];
  if (2 * SL > len) plan.w = [F(0, SL), O('w', SL, B ? { inv: true, sh: 7 } : { sh: ans })];
  plan.b = [F(0, 2 * SL), O('b', 2 * SL, B ? { inv: true, sh: 7 } : { sh: 0 }), F(3 * SL, len)];
  if (3 * SL > len) plan.b = [F(0, 2 * SL), O('b', 2 * SL, B ? { inv: true, sh: 7 } : { sh: 0 })];
  if (2 * SL >= len) plan.b = [F(0, len)];
  plan.trill = true; bqFug(k, st, nm, plan);
  if (n.endsWith('2') || n.endsWith('3')) st.extra = 1;
};

// ---------------------------------------------------------------------------------
// Les dix pièces
// ---------------------------------------------------------------------------------
const bqModes = { aeo: 'm', dor: 'm', phr: 'm', ion: 'M', mix: 'M', lyd: 'M' };
const bqSec = (a) => a.join('|');
const PCS = [
  // 1 PASSACAILLE : basse obstinée de quatre mesures (ré do si♭ la), quinze variations en arche
  Q('PASSACAILLE', 88, 50, 'aeo', bqSec(['THEME 4 b e2', 'V1 4 bm e3', 'V2 4 bml e3', 'V3 4 bml e4', 'V4 4 bml e4', 'V5 4 bmlh e5', 'V6 4 bmlh e6', 'V7 4 bmlh e6', 'V8 4 bmlht e8', 'V9 4 bmlht e9', 'V10 4 bmlht e8', 'V11 4 bmlh e6', 'V12 4 bml e4', 'V13 4 bm e3', 'FIN 4 bml e2']),
    'k:clavecin b:violoncelle v:violon w:alto/hautbois', { rc: 'pass', met: '3', kb: 'cont', fgi: 0, ornP: .2, org: true }),
  // 2 CHACONNE : grille de huit mesures en mineur, section centrale en majeur relatif, retour
  Q('CHACONNE', 96, 55, 'aeo', bqSec(['THEME 8 bm e3', 'VAR1 8 bm e4', 'VAR2 8 bml e5', 'VAR3 8 bml e6', 'MAJEUR 8 bmlh e5 t3', 'MAJEUR2 8 bmlh e6 t3', 'RETOUR 8 bmlh e8', 'VAR7 8 bmlht e9', 'VAR8 8 bmlh e7', 'FIN 4 bml e2']),
    'k:luth b:gambe v:violon/traverso w:alto', { rc: 'cha', met: '3', kb: 'luth', fgi: 1, ornP: .3, modes: ['m', 'm', 'm', 'm', 'M', 'M', 'm', 'm', 'm', 'm'] }),
  // 3 LAMENTO : basse chromatique descendante, retards qui se résolvent vers le bas
  Q('LAMENTO', 60, 50, 'aeo', bqSec(['GROUND 8 b e2', 'PLAINTE 8 bm e3', 'CHANT 8 bml e5', 'ACCABLEMENT 8 bmlh e7', 'ELAN 8 bmlh e8', 'CHUTE 8 bml e4', 'FIN 4 bml e2']),
    'k:luth b:gambe v:coranglais/violon w:violon', { rc: 'lam', kb: 'luth', fgi: 3, ornP: .1, rit: 1, pre: 1, lvmax: 3, dm1: 1 }),
  // 4 FOLIA : le thème de la folia puis des variations qui s'ornent de plus en plus
  Q('FOLIA', 123, 50, 'aeo', bqSec(['THEME 16 bml e3', 'VAR1 16 bml e4', 'VAR2 16 bmlh e6', 'VAR3 16 bmlh e8', 'VAR4 16 bmlht e9', 'FIN 4 bml e3']),
    'k:clavecin b:basson/violoncelle v:bec/violon w:violon', { rc: 'fol', met: '3', kb: 'cont', fgi: 2, ornP: .35, dm: 1 }),
  // 5 CONCERTO : ritournelle en tutti qui revient, épisodes de solo
  Q('CONCERTO', 96, 52, 'aeo', bqSec(['RIT 8 bmlht e8', 'EPI1 8 bml e5 t3', 'RIT2 4 bmlh e7 t3', 'EPI2 8 bml e6', 'EPI3 8 bml e7 t7', 'RIT3 8 bmlht e9', 'FIN 4 bml e3']),
    'k:clavecin b:cbarco/violoncelle v:hautbois w:violon', { rc: 'con', kb: 'cont', fgi: 4, ornP: .3, modes: ['m', 'M', 'M', 'm', 'm', 'm', 'm'], rg: [12, 31], dm: 1 }),
  // 6 SARABANDE : A A' B B' puis un double, la reprise est ornée
  Q('SARABANDE', 72, 53, 'aeo', bqSec(['A 8 bml e3', 'A2 8 bmlh e4', 'B 8 bml e4', 'B2 8 bmlh e5', 'DOUBLE 16 bmlht e7', 'FIN 4 bml e2']),
    'k:luth b:gambe v:traverso/violon w:alto', { rc: 'sar', met: '3', kb: 'luth', fgi: 3, ornP: .35, rit: 1, rg: [10, 29], st0: 20, dm1: 2 }),
  // 7 CANON : le sol de huit accords, une ligne neuve tous les quatre mesures, reprise par les voix suivantes
  Q('CANON', 60, 50, 'ion', bqSec(['GROUND 4 b e2', 'ENTREE1 8 bml e3', 'ENTREE2 8 bmlh e5', 'ENTREE3 8 bmlht e6', 'TRIPLE 8 bmlht e7', 'VARIE 8 bmlht e9', 'CALME 8 bmlh e5', 'FIN 4 bml e2']),
    'k:harpe b:violoncelle v:violon w:traverso x:alto', { rc: 'can', kb: 'harp', fgi: 0, ornP: 0, canMute: 1, lvmax: 2 }),
  // 8 FUGATO : exposition à trois voix, épisodes, entrées en tons voisins, renversement, augmentation, strette, pédale
  Q('FUGATO', 76, 50, 'aeo', bqSec(['EXPO 8 bmlh e4', 'EPI1 4 bmlh e5', 'MED1 6 bmlh e5', 'EPI2 4 bmlh e6', 'INV 6 bmlh e6', 'EPI3 4 bmlh e7', 'AUG 8 bmlh e7', 'STRETTE 6 bmlh e8', 'PEDALE 6 bmlh e9', 'FIN 4 bml e3']),
    'k:positif b:basson/violoncelle v:hautbois w:violon', { rc: 'fug', kb: 'organ', fgi: 0, ornP: 0, lvmax: 2, med: [2, 3, 4], ans: 4,
      subj: [[4, 0], [4, 4], [2, 3], [2, 2], [2, 1], [2, 0], [4, 1], [2, 0], [2, -1, 1], [8, 0]], mot: [[2, 3], [2, 2], [2, 1], [2, 0]] }),
  // 9 TOMBEAU : rythmes pointés, un seul souffle qui s'éteint
  Q('TOMBEAU', 52, 48, 'aeo', bqSec(['GLAS 8 b e1', 'TOMBEAU 8 bm e3', 'PLAINTE 8 bml e5', 'ELEVATION 8 bmlh e7', 'APAISEMENT 8 bml e3', 'SILENCE 8 bm e1', 'FIN 4 bm e1']),
    'k:clavecin b:gambe v:violoncelle w:violon', { rc: 'tom', kb: 'luth', fgi: 0, ornP: .15, rit: 1, pre: 1, lvmax: 3, dm1: 1 }),
  // 10 GIGUE : 6/8 fugué, seconde partie sur le sujet renversé, reprises ornées
  Q('GIGUE', 132, 55, 'aeo', bqSec(['A 12 bmlh e6', 'A2 12 bmlh e7', 'B 12 bmlh e8', 'B2 12 bmlh e9', 'A3 12 bmlht e9', 'CODA 4 bmlh e6', 'FIN 4 bml e3']),
    'k:clavecin b:violoncelle v:violon w:hautbois/violon', { rc: 'gig', met: '6', kb: 'cont', fgi: 2, ornP: .3, dm: 1, ans: 4,
      octs: { v: 12, w: 12, b: 0 }, subj: [[2, 0], [2, 2], [2, 4], [6, 7], [2, 6], [2, 5], [2, 4], [2, 3], [4, 0]], cpats: [[6, 6], [2, 2, 2, 2, 2, 2], [6, 2, 2, 2], [4, 2, 6]], mot: [[2, 4], [2, 3], [2, 2], [2, 1]] }),
];
PCS[9].f = PCS[9].f; // (forme déjà posée)

// ---------------------------------------------------------------------------------
// Le style
// ---------------------------------------------------------------------------------
const BQ_VOICES = {
  clavecin: bqPluck(BQ_PL.clavecin), luth: bqPluck(BQ_PL.luth), harpe: bqPluck(BQ_PL.harpe),
  violon: bqBow(BQ_BW.violon, 'vl'), alto: bqBow(BQ_BW.alto, 'al'), violoncelle: bqBow(BQ_BW.violoncelle, 'vc'), gambe: bqBow(BQ_BW.gambe, 'gb'), cbarco: bqBow(BQ_BW.cbarco, 'cb'),
  hautbois: bqReed(BQ_RD.hautbois, 'ho'), coranglais: bqReed(BQ_RD.coranglais, 'ca'), basson: bqReed(BQ_RD.basson, 'bs'),
  traverso: bqFlute({ id: 'tr', h2: .22, h3: .06, a: .06, vib: 9, br: .09 }), bec: bqFlute({ id: 'bc', h2: .05, h3: .02, a: .025, vib: 3, br: .05 }),
  positif: bqOrgan,
};
if (G && G.DRUMS) G.DRUMS.baroque = BQ_DRUMS;

const BAROQUE = {
  id: 'BAROQUE', fam: 'SAVANT', bpm: 80, div: 4, swing: 0, kit: 'baroque', evolve: false, autoFx: false, lead: 'v',
  mix: { rv: .42, fb: 0, trim: 2.6, dl: .5 },
  transition: { piece: 'fondu', style: 'fondu' },
  ens: { k: ['clavecin'], b: ['violoncelle'], v: ['violon'], w: ['alto'], x: ['alto'], o: ['positif'] },
  layers: { k: 'm', b: 'b', v: 'l', w: 'h', x: 't', o: 't' },
  prio: { b: 3, v: 2, w: 2, x: 1, k: 2, o: 0 },
  voices: BQ_VOICES,
  map: { bright: { base: .1, light: .22, yInv: .5, stroke: .25, energy: .12 } },
  pieces: PCS,
  init(k, P) {
    const x = P.x, met = x.met, m = met ? 12 : 16, md = bqModes[P.mo] || 'm';
    return { x, pm: md, mode: md, m, q: 16 / m, u: met == '6' ? 6 : 4, e8: 2, e16: 1, S: bqNewS(m), mat: {}, stmt: 0, extra: 0, ornP: x.ornP ?? .25, ornNext: 0, fgI: 0, vl: null, lastU1: null,
      rg: x.rg || [14, 34], bn: 0, blocks: null, ending: 0, cadN: 0, base: 0, flo: 0 };
  },
  section(k, st) {
    const sec = k.sec, nm = sec.b, i = sec.i; st.mode = (st.x.modes && st.x.modes[i]) || st.pm; st.S = bqNewS(nm * st.m); st.extra = 0; st.ornP = st.x.ornP ?? .25; st.stmt = 0;
    if (st.ending) return;
    try {
      if (sec.n.startsWith('FIN')) bqFin(k, st, nm); else RC[st.x.rc](k, st, i, nm);
      if (!st.S.ch.length || !st.S.cads) { if (!st.S.cads) st.S.cads = [] }
    } catch (e) { console.error('baroque section', st.x.rc, sec.n, e); st.S = bqNewS(nm * st.m) }
    if (st.x.pre && i == 0) st.pre = true;
  },
  bar(k, st) {
    const sec = k.sec, m = st.m, base = sec.bi * m; st.base = base;
    if (st.ending == 1) { st.cadS = bqCadS(k, st); st.cadN = 0; st.ending = 2 }
    if (st.ending == 2) {
      const keep = st.S; st.S = st.cadS; try { bqPlay(k, st, st.cadN * m) } catch (e) { console.error(e) } st.S = keep;
      st.cadN++; if (st.cadN == 2) { st.ending = 3; k.go('piece', { i: 'hasard', when: 'bar', how: 'fondu' }) } return;
    }
    if (st.ending == 3) return;
    try { bqPlay(k, st, base) } catch (e) { console.error('baroque bar', e) }
    if (sec.n.startsWith('FIN') && sec.bi == sec.b - 1) { st.ending = 3; k.go('piece', { i: '+1', when: 'bar', how: 'fondu' }) }
  },
  vary(k, st, amt) { st.fgI = (st.fgI + 1) % 5; st.ornNext = 1; if (amt > .5) st.extra = Math.min(2, (st.extra || 0) + 1); else st.extra = Math.max(0, (st.extra || 0) - 1) },
  fill(k, st) { // une volée de clavecin : arpège montant sur l'accord du moment, sur la mesure entière
    const S = st.S, c = S.cAt(st.base) || bqChord(k, st.pm == 'm' ? 'i' : 'I'), vo = bqVoice(st, c), n = 8, u = st.m * k.sd * st.q / n;
    for (let i = 0; i < n; i++) k.note('k', k.t + i * u, vo[i % 3] + 12 * Math.floor(i / 3), .26 - .01 * i, { d: u * 2, pan: -.2 + i * .06 });
  },
  gesture(k, st, ev) {
    if (ev.type == 'shake') { if (!st.ending) st.ending = 1; return true } // la secousse finit sur une vraie cadence, puis une autre pièce
    if (ev.type == 'tap3') { st.ornNext = 3; return false }
    return false;
  },
  free(k, st, why) { st.S = bqNewS(st.m); st.ending = 3 },
};
if (G && G.style) G.style(BAROQUE); else (typeof window != 'undefined' ? window : globalThis).GALET_BAROQUE = BAROQUE;
})();
