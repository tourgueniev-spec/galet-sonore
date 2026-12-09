(function () {
'use strict';
const G = GALET, Q = G.Q, cl = G.util.cl, mtof = G.util.mtof;

// ---------------------------------------------------------------------------------
// Nœuds partagés par bus de style : filtre « cassette » (tout passe par lui), tangage lent (wow) + rapide (flutter), trémolo.
// ---------------------------------------------------------------------------------
const SH = new WeakMap();
function LS(k) {
  const b = k.bus; let S = SH.get(b.out); if (S) return S;
  const c = b.ctx; S = {}; SH.set(b.out, S);
  S.in = c.createGain(); S.lp = c.createBiquadFilter(); S.lp.type = 'lowpass'; S.lp.frequency.value = 3200; S.lp.Q.value = .5;
  S.hp = c.createBiquadFilter(); S.hp.type = 'highpass'; S.hp.frequency.value = 60;
  S.in.connect(S.lp); S.lp.connect(S.hp); b.route(S.hp, 0, 0, 0);
  S.wow = c.createGain();                                   // somme en cents, branchée sur le detune de chaque oscillateur
  const mk = (r, a) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = r; g.gain.value = a; o.connect(g); g.connect(S.wow); o.start(); return g };
  S.w1 = mk(.53, 3); S.w2 = mk(5.9, .8); S.w3 = mk(.17, 2);
  S.trem = c.createGain(); { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 4.7; g.gain.value = .012; o.connect(g); g.connect(S.trem); o.start() }
  return S;
}
function out(k, n, o, rv, dl, pan) {
  const S = LS(k), c = k.bus.ctx, p = c.createStereoPanner(); p.pan.value = cl(o.pan ?? pan ?? 0, -1, 1); n.connect(p); p.connect(S.in);
  const r = o.rv ?? rv; if (r) { const g = c.createGain(); g.gain.value = r; p.connect(g); g.connect(k.bus.revIn) }
  const d = o.dl ?? dl; if (d) { const g = c.createGain(); g.gain.value = d; p.connect(g); g.connect(k.bus.dlyIn) }
}
const OSC = (k, type, f, det = 0) => { const o = k.bus.ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; LS(k).wow.connect(o.detune); return o };
function noise(k, t, type, f, q, v, a, d, o2 = {}, f2) {
  const c = k.bus.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
  s.buffer = k.bus.noise(); fl.type = type; fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + a + d); fl.Q.value = q;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d);
  s.connect(fl); fl.connect(g); out(k, g, o2, o2.rv ?? .1, 0); s.start(t, Math.random() * .5); s.stop(t + a + d + .05);
}
// somme de partiels sinusoïdaux [[rapport, amplitude, durée]] (piano, vibraphone, kalimba, célesta, koto…)
function parts(k, t, m, v, o, P, a = .003, B = 0, rv = .2, dl = 0) {
  const c = k.bus.ctx, f = mtof(m), mx = Math.max(...P.map(p => p[2])), dm = o.d ? cl((o.d * 1.7 + .3) / mx, .12, 1) : 1, mg = c.createGain();
  mg.gain.value = v;
  for (const [r, amp, dc] of P) {
    const fr = f * r * Math.sqrt(1 + B * r * r); if (fr > 15000) continue;
    const os = OSC(k, 'sine', fr), g = c.createGain(), e = t + a + dc * dm;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + a); g.gain.exponentialRampToValueAtTime(.0001, e); os.connect(g); g.connect(mg); os.start(t); os.stop(e + .05);
  }
  out(k, mg, o, rv, dl);
}
const regDur = m => cl(Math.pow(2, (60 - m) / 22), .4, 2.2);   // les graves sonnent plus longtemps
function vibrato(k, o, t, rate, depth, delay) {
  const c = k.bus.ctx, l = c.createOscillator(), g = c.createGain(); l.frequency.value = rate; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(depth, t + delay); l.connect(g); l.start(t); l.stop(t + 6); g.connect(o.detune); return l;
}
// voix soufflées (flûte, shakuhachi) et à anche : sinus + souffle bande étroite
function wind(k, t, m, v, o, harm, breath, a, vibD, bq, rv) {
  const c = k.bus.ctx, f = mtof(m), d = o.d || .6, g = c.createGain(), end = t + d + .5;
  for (const [r, am] of harm) { const x = OSC(k, 'sine', f * r), xg = c.createGain(); xg.gain.value = am; x.connect(xg); xg.connect(g); vibrato(k, x, t, 5.1, vibD, .25); x.start(t); x.stop(end) }
  const s = c.createBufferSource(), nf = c.createBiquadFilter(), ng = c.createGain(); s.buffer = k.bus.noise(); s.loop = true; nf.type = 'bandpass'; nf.frequency.value = f * 2; nf.Q.value = bq; ng.gain.value = breath; s.connect(nf); nf.connect(ng); ng.connect(g); s.start(t); s.stop(end);
  const e = c.createGain(); g.connect(e); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(v, t + a); e.gain.setValueAtTime(v * .92, t + Math.max(a, d)); e.gain.setTargetAtTime(0, t + d, .09);
  out(k, e, o, rv, .12);
}
function bowed(k, t, m, v, o, cut, a, det, rv) {
  const c = k.bus.ctx, f = mtof(m), d = o.d || 1, fl = c.createBiquadFilter(), g = c.createGain(), end = t + d + 1;
  fl.type = 'lowpass'; fl.frequency.value = cut; fl.Q.value = .8;
  for (const dt of [-det, det]) { const x = OSC(k, 'sawtooth', f, dt); vibrato(k, x, t, 5.3, 9, .4); x.connect(fl); x.start(t); x.stop(end) }
  fl.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .6, t + a); g.gain.setValueAtTime(v * .55, t + Math.max(a, d)); g.gain.setTargetAtTime(0, t + d, .25);
  out(k, g, o, rv, .08);
}

// ---------------------------------------------------------------------------------
// Voix propres : appelées par k.note(rôle, t, midi, vel, o) selon les noms d'instruments de la pièce
// ---------------------------------------------------------------------------------
const V = {
  rhodes(k, t, m, v, o) {
    const c = k.bus.ctx, f = mtof(m), d = o.d || 1.4, car = OSC(k, 'sine', f), mod = OSC(k, 'sine', f), mg = c.createGain(), tine = OSC(k, 'sine', f * 14), tg = c.createGain(), g = c.createGain(), end = t + d * 1.6 + 1;
    mg.gain.setValueAtTime(f * (.7 + v * 9), t); mg.gain.exponentialRampToValueAtTime(f * .05 + .01, t + .5 + regDur(m) * .12); mod.connect(mg); mg.connect(car.frequency);
    tg.gain.setValueAtTime(v * .5, t); tg.gain.exponentialRampToValueAtTime(.0001, t + .07); tine.connect(tg); tg.connect(g); car.connect(g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 1.4, t + .004); g.gain.setTargetAtTime(0, t + .004, Math.min(d, 2.6) * .42 * regDur(m) / 1.2); LS(k).trem.connect(g.gain);
    for (const n of [car, mod, tine]) { n.start(t); n.stop(end) } out(k, g, o, .22, .04);
  },
  wurli(k, t, m, v, o) {
    const c = k.bus.ctx, f = mtof(m), d = o.d || 1.2, fl = c.createBiquadFilter(), g = c.createGain(), end = t + d * 1.4 + .8;
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(Math.min(9000, f * 6), t); fl.frequency.exponentialRampToValueAtTime(f * 1.8 + 200, t + .35); fl.Q.value = 1.2;
    for (const [ty, r, am] of [['sawtooth', 1, .5], ['square', 2, .16], ['sine', 1, .5]]) { const x = OSC(k, ty, f * r), xg = c.createGain(); xg.gain.value = am; x.connect(xg); xg.connect(fl); x.start(t); x.stop(end) }
    fl.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .005); g.gain.setTargetAtTime(0, t + .005, Math.min(d, 2.2) * .35); LS(k).trem.connect(g.gain); out(k, g, o, .2, .05);
  },
  pianoF(k, t, m, v, o) { const r = regDur(m); parts(k, t, m, v * 1.5, o, [[1, 1, 2.4 * r], [2, .4, 1.3 * r], [3, .14, .8 * r], [4, .06, .5 * r], [5, .03, .3 * r]], .006, .0003, .22, .03); noise(k, t, 'bandpass', 600, 1, v * .15, .002, .02, { rv: 0 }) },
  piano(k, t, m, v, o) { const r = regDur(m); parts(k, t, m, v * 1.4, o, [[1, 1, 2.6 * r], [2, .55, 1.6 * r], [3, .3, 1 * r], [4, .18, .7 * r], [5, .1, .5 * r], [6, .06, .35 * r], [7, .03, .25 * r]], .004, .0005, .2, .03); noise(k, t, 'bandpass', 1800, 1, v * .25, .001, .02, { rv: 0 }) },
  vibra(k, t, m, v, o) { const c = k.bus.ctx, r = 1;
    parts(k, t, m, v * 1.6, o, [[1, 1, 3.2 * r], [4, .28, .8], [10.2, .07, .25]], .002, 0, .3, .1); },
  guitjazz(k, t, m, v, o) {
    const c = k.bus.ctx, f = mtof(m), d = o.d || .6, fl = c.createBiquadFilter(), g = c.createGain(), end = t + 1.8;
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(Math.min(3500, f * 5), t); fl.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.3), t + .3); fl.Q.value = .9;
    const x = OSC(k, 'sawtooth', f, -3), y = OSC(k, 'triangle', f, 3), z = OSC(k, 'sine', f * .5); const zg = c.createGain(); zg.gain.value = .3; z.connect(zg); zg.connect(fl);
    x.connect(fl); y.connect(fl); fl.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 1.2, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + Math.min(1.5, .4 + d));
    for (const n of [x, y, z]) { n.start(t); n.stop(end) } noise(k, t, 'bandpass', 2200, 2, v * .2, .001, .015, { rv: 0 }); out(k, g, o, .22, .12);
  },
  pizz(k, t, m, v, o) {
    const c = k.bus.ctx, f = mtof(m), d = o.d || .5, fl = c.createBiquadFilter(), g = c.createGain(), end = t + d + .8;
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(900, t); fl.frequency.exponentialRampToValueAtTime(260, t + .25); fl.Q.value = .9;
    const x = OSC(k, 'triangle', f), y = OSC(k, 'sine', f * 2); y.detune.value = 4; const yg = c.createGain(); yg.gain.value = .25; y.connect(yg); yg.connect(fl);
    x.frequency.setValueAtTime(f * 1.012, t); x.frequency.exponentialRampToValueAtTime(f, t + .05); x.connect(fl); fl.connect(g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 1.5, t + .004); g.gain.setTargetAtTime(0, t + .004, Math.min(d, .9) * .5 + .06);
    for (const n of [x, y]) { n.start(t); n.stop(end) } noise(k, t, 'bandpass', 300, 1.5, v * .5, .001, .03, { rv: 0 }); out(k, g, o, .05, 0);
  },
  basse(k, t, m, v, o) {
    const c = k.bus.ctx, f = mtof(m), d = o.d || .45, fl = c.createBiquadFilter(), g = c.createGain(), end = t + d + .6;
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(520, t); fl.frequency.exponentialRampToValueAtTime(190, t + .2); fl.Q.value = 1;
    const x = OSC(k, 'sine', f), y = OSC(k, 'sawtooth', f, -4), yg = c.createGain(); yg.gain.value = .22; y.connect(yg); yg.connect(fl); x.connect(fl); fl.connect(g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 1.25, t + .006); g.gain.setValueAtTime(v * 1.1, t + Math.max(.01, d * .55)); g.gain.setTargetAtTime(0, t + d * .6, .08 + d * .1);
    for (const n of [x, y]) { n.start(t); n.stop(end) } out(k, g, o, .03, 0);
  },
  kalimba(k, t, m, v, o) { parts(k, t, m, v * 1.4, o, [[1, 1, 1.5], [5.4, .22, .18], [9.2, .06, .08]], .001, 0, .3, .12); },
  celesta(k, t, m, v, o) { parts(k, t, m, v * 1.3, o, [[1, 1, 2.2], [4, .3, .5], [6.9, .08, .25]], .001, 0, .38, .15); },
  boite(k, t, m, v, o) { parts(k, t, m, v * 1.2, o, [[1, 1, 1.1], [2.76, .3, .35], [5.4, .12, .15]], .001, 0, .4, .12); },
  koto(k, t, m, v, o) { const c = k.bus.ctx;
    parts(k, t, m, v * 1.3, o, [[1, 1, 1.3], [2, .55, .7], [3, .35, .4], [4, .2, .3], [5, .12, .2], [6, .06, .15]], .001, .0002, .25, .15) },
  steelpan(k, t, m, v, o) { parts(k, t, m, v * 1.3, o, [[1, 1, 1.4], [2, .55, .9], [3.01, .22, .4], [4.05, .1, .3]], .003, 0, .3, .15); },
  flute(k, t, m, v, o) { wind(k, t, m, v * 1.1, o, [[1, 1], [2, .12], [3, .04]], .22, .09, 6, 2.5, .3) },
  shakuhachi(k, t, m, v, o) { wind(k, t, m, v * 1.1, o, [[1, 1], [2, .25]], .6, .12, 14, 4, .35) },
  clarinette(k, t, m, v, o) {
    const c = k.bus.ctx, f = mtof(m), d = o.d || .8, fl = c.createBiquadFilter(), g = c.createGain(), end = t + d + .6;
    fl.type = 'lowpass'; fl.frequency.value = Math.min(2600, f * 5); fl.Q.value = .6;
    for (const [r, am] of [[1, 1], [3, .32], [5, .16], [7, .07]]) { const x = OSC(k, 'sine', f * r), xg = c.createGain(); xg.gain.value = am; x.connect(xg); xg.connect(fl); vibrato(k, x, t, 4.8, 7, .5); x.start(t); x.stop(end) }
    fl.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .7, t + .05); g.gain.setValueAtTime(v * .62, t + Math.max(.05, d)); g.gain.setTargetAtTime(0, t + d, .08); out(k, g, o, .28, .1);
  },
  violoncelle(k, t, m, v, o) { bowed(k, t, m, v, o, 1300, .14, 7, .32) },
  cordes(k, t, m, v, o) { bowed(k, t, m, v * .8, Object.assign({}, o, { d: o.d || 3 }), 1700, .6, 11, .4) },
  voix(k, t, m, v, o) {
    const c = k.bus.ctx, f = mtof(m), d = o.d || 1, g = c.createGain(), end = t + d + .8, m1 = c.createGain();
    for (const dt of [-6, 0, 6]) { const x = OSC(k, 'sawtooth', f, dt); vibrato(k, x, t, 5, 12, .4); x.connect(m1); x.start(t); x.stop(end) }
    for (const [ff, q, am] of [[380, 6, 1], [900, 7, .5], [2400, 8, .12]]) { const b = c.createBiquadFilter(), bg = c.createGain(); b.type = 'bandpass'; b.frequency.value = ff; b.Q.value = q; bg.gain.value = am; m1.connect(b); b.connect(bg); bg.connect(g) }
    const e = c.createGain(); g.connect(e); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(v * 1.1, t + .16); e.gain.setValueAtTime(v, t + Math.max(.16, d)); e.gain.setTargetAtTime(0, t + d, .2); out(k, e, o, .4, .12);
  },
};

// ---------------------------------------------------------------------------------
// Batteries : boom-bap doux (kick court et sourd, caisse claire étouffée, charleston voilé) et version balais
// ---------------------------------------------------------------------------------
function dtone(k, t, f0, f1, dz, v, d, type, lp, pan) {
  const c = k.bus.ctx, o = c.createOscillator(), g = c.createGain(), fl = c.createBiquadFilter(); o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dz);
  fl.type = 'lowpass'; fl.frequency.value = lp || 2500; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(fl); fl.connect(g); k.route(g, pan || 0, 0, 0); o.start(t); o.stop(t + d + .05);
}
function dnoise(k, t, type, f, q, v, d, pan, rv, lpf) {
  const c = k.bus.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), lp = c.createBiquadFilter(), g = c.createGain(); s.buffer = k.bus.noise(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; lp.type = 'lowpass'; lp.frequency.value = lpf || 9000;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .001); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(fl); fl.connect(lp); lp.connect(g); k.route(g, pan || 0, rv || 0, 0); s.start(t, Math.random() * .5); s.stop(t + d + .05);
}
const KL = {
  kick: (k, t, v) => { dtone(k, t, 128, 46, .1, v * 1.15, .34, 'sine', 1500); dnoise(k, t, 'lowpass', 900, .5, v * .22, .012) },
  snare: (k, t, v, o) => { dnoise(k, t, 'bandpass', 1900, .8, v * .85, .17, o.pan ?? -.05, .14, 6200); dtone(k, t, 190, 150, .05, v * .42, .09, 'triangle', 2500) },
  hat: (k, t, v, o) => dnoise(k, t, 'highpass', 7000, .7, v, o.d || .028, o.pan ?? .22, 0, 11000),
  ohat: (k, t, v, o) => dnoise(k, t, 'highpass', 6500, .7, v, o.d || .2, o.pan ?? .22, .05, 10000),
  rim: (k, t, v, o) => { dnoise(k, t, 'bandpass', 1700, 5, v, .03, o.pan ?? -.2, .1); dtone(k, t, 520, 480, .01, v * .35, .03, 'triangle', 3000) },
  shaker: (k, t, v, o) => dnoise(k, t, 'bandpass', 5500, 1.4, v, .06, o.pan ?? .3, 0, 9000),
  perc: (k, t, v, o) => dtone(k, t, o.f || 700, (o.f || 700) * .93, .02, v, .06, 'sine', 3000, o.pan),
  tom: (k, t, v, o) => dtone(k, t, (o.f || 150) * 1.3, o.f || 150, .09, v, .26, 'sine', 1800, o.pan),
  clap: (k, t, v) => { for (let j = 0; j < 2; j++) dnoise(k, t + j * .012, 'bandpass', 1300, 1, v * .7, .02, 0, .1, 5000); dnoise(k, t + .026, 'bandpass', 1300, 1, v * .5, .12, 0, .2, 5000) },
  crash: (k, t, v) => dnoise(k, t, 'highpass', 4500, .5, v * .3, 1.2, 0, .3, 9000),
};
const KB = Object.assign({}, KL, {   // balais : tout est caresse
  kick: (k, t, v) => dtone(k, t, 105, 52, .07, v * .85, .26, 'sine', 900),
  snare: (k, t, v, o) => { dnoise(k, t, 'bandpass', 3300, .6, v * .5, .22, o.pan ?? -.05, .2, 6000); dtone(k, t, 170, 150, .04, v * .18, .07, 'triangle', 1800) },
  hat: (k, t, v, o) => dnoise(k, t, 'bandpass', 6800, .8, v * .8, .05, o.pan ?? .22, 0, 9000),
  ohat: (k, t, v, o) => dnoise(k, t, 'bandpass', 6000, .7, v * .7, .3, o.pan ?? .22, .1, 8500),
});
G.DRUMS.lofi = KL; G.DRUMS.lofibrush = KB;

// ---------------------------------------------------------------------------------
// Décor sonore : lits continus (vinyle toujours, puis café / pluie / ville…) et petits événements
// ---------------------------------------------------------------------------------
function crackleBuf(k, seed) {
  const c = k.bus.ctx, sr = c.sampleRate, n = sr * 8, b = c.createBuffer(1, n, sr), d = b.getChannelData(0); let s = seed >>> 0;
  const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 };
  let i = 0; while (i < n) { i += 1 + Math.floor(-Math.log(1 - r()) * sr / 7); const a = Math.pow(r(), 3) * (r() < .08 ? 1 : .35), L = 3 + Math.floor(r() * 18); for (let j = 0; j < L && i + j < n; j++) d[i + j] += (r() * 2 - 1) * a * Math.exp(-j / (L * .35)) }
  for (let j = 0; j < n; j++) d[j] += (r() * 2 - 1) * .012;
  return b;
}
function bed(k, t, buf, type, f, q, gain, lfoR, lfoD, pan) {
  const c = k.bus.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; s.loopEnd = buf.duration - .001; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = gain;
  s.connect(fl); fl.connect(g); let l = null; if (lfoR) { l = c.createOscillator(); const lg = c.createGain(); l.frequency.value = lfoR; lg.gain.value = gain * lfoD; l.connect(lg); lg.connect(g.gain); l.start(t) }
  k.route(g, pan || 0, 0, 0); s.start(t, Math.random() * 3); return { s, g, l };
}
const BEDS = {   // lits par pièce : [type, f, Q, gain, lfoHz, lfoDepth]
  cafe: [['bandpass', 520, .6, .006, .13, .6]],
  pluie: [['highpass', 1800, .4, .012, 0, 0], ['lowpass', 380, .5, .02, .07, .4]],
  desk: [['bandpass', 400, .5, .002, .1, .5]],
  ville: [['lowpass', 320, .6, .02, .05, .7], ['bandpass', 900, .5, .004, .09, .8]],
  vinyle: [],
  rail: [['lowpass', 220, .8, .022, .6, .15]],
  vent: [['bandpass', 700, 1.2, .012, .06, .9], ['highpass', 4000, .5, .002, .04, .8]],
  club: [['bandpass', 700, .7, .008, .11, .5], ['lowpass', 1600, .5, .004, .07, .6]],
  mer: [['lowpass', 900, .5, .018, .1, .85], ['highpass', 3000, .5, .003, .1, .9]],
  biblio: [['lowpass', 260, .6, .005, 0, 0]],
};
const rate = (k, p) => p * k.sd * 16 / 16;   // probabilité par pas ≈ par seconde

// ---------------------------------------------------------------------------------
// Harmonie : accords [racine en demi-tons depuis la tonique, type] ; conduite des voix (voice leading)
// ---------------------------------------------------------------------------------
const CT = { M9: [0, 4, 7, 11, 14], M7: [0, 4, 7, 11], M6: [0, 4, 7, 9, 14], M7s: [0, 4, 7, 11, 18], m9: [0, 3, 7, 10, 14], m7: [0, 3, 7, 10], m11: [0, 3, 7, 10, 14, 17], m6: [0, 3, 7, 9],
  d13: [0, 4, 10, 14, 21], d9: [0, 4, 7, 10, 14], d7: [0, 4, 7, 10], sus: [0, 5, 7, 10, 14], h7: [0, 3, 6, 10], alt: [0, 4, 10, 15] };
const COLOR = { M9: 'M7', M7: 'M9', m9: 'm7', m7: 'm9', d13: 'd9', d9: 'd13', sus: 'd13', M6: 'M9', m6: 'm9' };
function voicing(key, ch, prev) {
  const iv = CT[ch.t].slice(1).slice(0, 4), pcs = iv.map(i => (key + ch.r + i) % 12), cand = [];
  for (let r = 0; r < pcs.length; r++) for (const lo of [53, 57, 61, 65]) {
    let n = lo + ((pcs[r] - lo) % 12 + 12) % 12; const set = [n];
    for (let j = 1; j < pcs.length; j++) { n += ((pcs[(r + j) % pcs.length] - n) % 12 + 12) % 12 || 12; set.push(n) }
    if (set[0] >= 53 && set[set.length - 1] <= 79 && set[set.length - 1] - set[0] <= 20) cand.push(set);
  }
  if (!cand.length) return iv.map(i => 55 + (((key + ch.r + i - 55) % 12) + 12) % 12).sort((a, b) => a - b);
  const mean = s => s.reduce((a, b) => a + b, 0) / s.length;
  const cost = s => { let c = Math.abs(mean(s) - 64) * 1.2; if (prev) for (let i = 0; i < Math.max(s.length, prev.length); i++) c += Math.abs(s[Math.min(i, s.length - 1)] - prev[Math.min(i, prev.length - 1)]); return c };
  return cand.sort((a, b) => cost(a) - cost(b))[0];
}
function mutate(k, st, cyc, base) {
  const x = st.P.x, ch = base.map(c => ({ a: { r: c[0], t: c[1] }, b: null })), n = ch.length, m = cyc % 4, amt = x.mut ?? 1;
  if (!cyc || !amt) return ch;
  const last = ch[n - 1];
  if (m == 1 && /^d/.test(last.a.t)) { last.a = { r: (last.a.r + 6) % 12, t: 'd9' } }                       // substitution du triton
  if (m == 2 && n > 1) { const nx = ch[0].a.r; last.a = { r: (nx + 2) % 12, t: 'm7' }; last.b = { r: (nx + 7) % 12, t: 'd13' } }   // ii–V vers le retour
  if (m == 3) { const c0 = ch[0].a; c0.t = COLOR[c0.t] || c0.t; if (n > 2 && k.chance(.7)) { const c1 = ch[1 + ((k.rnd() * (n - 2)) | 0)].a; c1.t = COLOR[c1.t] || c1.t } }
  if (x.borrow && m == 2 && n > 3) ch[n - 2].a = { r: x.borrow[0], t: x.borrow[1] };                      // accord emprunté
  for (let i = 1; i < n - 1; i++) if (k.chance(.18 * amt) && !ch[i].b) ch[i].a.t = COLOR[ch[i].a.t] || ch[i].a.t;
  return ch;
}
function build(k, st, cyc) {
  const x = st.P.x; st.cur = mutate(k, st, cyc, x.prog); st.vo = [];
  for (const c of st.cur) { const va = voicing(k.key, c.a, st.prevV), vb = c.b ? voicing(k.key, c.b, va) : null; st.vo.push([va, vb]); st.prevV = vb || va }
  st.cyc = cyc;
}
const lowRoot = (key, r) => 36 + ((key + r) % 12);   // basse : do2 à si2

// motifs : [pas (0-31), indice dans l'accord (0 fondamentale, 1 tierce, 2 quinte, 3 septième, 4 neuvième, 5…), durée en pas, octave]
function phrase(mot, v, n) {
  const a = mot.map(x => x.slice());
  if (v == 'A') return a;
  if (v == 'a') { const l = a[a.length - 1]; l[1] += 1; if (a.length > 2) a[a.length - 2][1] += 1; return a }                  // réponse : la fin monte
  if (v == 'b') return a.map(x => [x[0], x[1] - 1 + (x[0] % 3 ? 0 : 2), x[2], x[3]]);                                           // variante : autres notes d'accord
  if (v == 'r') { const ps = a.map(x => x[1]).reverse(); return a.map((x, i) => [x[0], ps[i], x[2], x[3]]) }                    // rétrograde
  if (v == 's') return a.map(x => [Math.min(31, x[0] + 2), x[1], x[2], x[3]]);                                                  // décalée (syncope)
  if (v == 'o') return a.map((x, i) => [x[0], x[1], x[2], x[3] + (i == a.length - 1 ? 1 : 0)]);
  if (v == 'h') return a.slice(0, Math.max(2, a.length >> 1));                                                                  // fragment
  return a;
}

// ---------------------------------------------------------------------------------
// Les 10 pièces
// ---------------------------------------------------------------------------------
const K = s => s.split('').map(c => c);
const PIECES = [
  Q('CAFE MATIN', 82, 51, 'ion', 'RADIO 4 ht e2|BEAT 16 dbh e5|BEAT 16 dbhm e6|PAUSE 4 hm ! e2|BEAT 16 dbhmlt e7|DERIVE 8 dbh e4|@1', 'keys:rhodes bass:basse mel:vibra inv:flute pad:cordes',
    { prog: [[2, 'm9'], [7, 'd13'], [0, 'M9'], [9, 'm9']], sw: .24, lag: 18, tone: 3300, crk: .5, wow: 1, dec: 'cafe', comp: 'stab', snr: 'snare', kick: 'x.......x.o.....', snare: [4, 12], ghost: [7, 15], hat: '8', kitn: 'lofi',
      bassp: [[0, 'r', 3], [10, 'f', 2]], mot: [[2, 2, 3, 0], [6, 3, 2, 0], [8, 4, 6, 0], [18, 3, 3, 0], [22, 2, 3, 0], [26, 1, 6, 0]], phr: 'A a - b', sol: 'long', borrow: [5, 'm7'] }),
  Q('PLUIE', 76, 48, 'ion', 'GOUTTES 4 t e1|SOUS LA PLUIE 16 bht e3|PIANO 16 bhmt e4|ORAGE LOIN 8 dbhlt e5|ECLAIRCIE 8 hmt ! e2|@1', 'keys:pianoF bass:pizz mel:celesta inv:violoncelle pad:cordes',
    { prog: [[5, 'M9'], [4, 'm7'], [2, 'm9'], [7, 'd13']], sw: .18, lag: 12, tone: 2500, crk: .25, wow: .8, dec: 'pluie', comp: 'arp', snr: 'rim', kick: 'x.........o.....', snare: [12], ghost: [], hat: 'shk', kitn: 'lofibrush',
      bassp: [[0, 'r', 4], [8, 'f', 3]], mot: [[0, 4, 4, 0], [6, 3, 3, 0], [10, 2, 5, 0], [20, 1, 4, 0], [26, 2, 5, 0]], phr: 'A - a b', sol: 'long', mut: .7 }),
  Q('DEVOIRS', 86, 53, 'dor', 'CAHIER 4 hb e3|BEAT 16 dbh e5|BEAT 16 dbhm e6|PAUSE 4 h ! e2|RETOUR 16 dbhmlt e7|@1', 'keys:wurli bass:basse mel:kalimba inv:clarinette pad:cordes',
    { prog: [[9, 'm9'], [5, 'M9'], [0, 'M9'], [7, 'd13']], sw: .27, lag: 22, tone: 3400, crk: .4, wow: 1.1, dec: 'desk', comp: 'charleston', snr: 'snare', kick: 'x..x....x.....o.', snare: [4, 12], ghost: [2, 10, 15], hat: '8', kitn: 'lofi',
      bassp: [[0, 'r', 3], [3, 'f', 2], [10, 'r', 2]], mot: [[0, 4, 2, 0], [3, 3, 2, 0], [6, 2, 4, 0], [16, 4, 2, 0], [19, 2, 3, 0], [22, 1, 6, 0]], phr: 'A b A a', sol: 'long' }),
  Q('TOIT', 72, 50, 'dor', 'NUIT 8 ht e2|VILLE 16 dbh e4|BEAT 16 dbhmt e5|CIEL 8 hlt ! e3|BEAT 16 dbhmlt e6|@1', 'keys:rhodes bass:pizz mel:koto inv:shakuhachi pad:cordes',
    { prog: [[0, 'M7'], [9, 'm7'], [2, 'm9'], [7, 'd13']], sw: .2, lag: 24, tone: 2800, crk: .35, wow: 1.2, dec: 'ville', comp: 'sparse', snr: 'snare', kick: 'x.........o.....', snare: [8], ghost: [14], hat: 'off', kitn: 'lofi',
      bassp: [[0, 'r', 6], [10, 'f', 3]], mot: [[4, 4, 6, 0], [12, 3, 4, 0], [16, 2, 6, 0], [26, 1, 5, 0]], phr: 'A - a -', sol: 'long' }),
  Q('VINYLE', 88, 55, 'dor', 'CRAQUE 4 h e3|CHOP 8 dbh e5|CHOP 8 dbhm e6|STUTTER 4 dh e5|CHOP 16 dbhmlt e7|COUPE 4 b ! e2|@1', 'keys:piano bass:basse mel:guitjazz inv:flute pad:cordes',
    { prog: [[2, 'm9'], [5, 'M9'], [4, 'm7'], [9, 'm9']], sw: .32, lag: 30, tone: 3000, crk: .95, wow: 1.5, dec: 'vinyle', comp: 'stab', snr: 'snare', kick: 'x..x..x...x.....', snare: [4, 12], ghost: [7, 9, 14], hat: '8', kitn: 'lofi', chop: true,
      bassp: [[0, 'r', 3], [3, 'o', 2], [6, 'f', 2], [10, 'r', 2]], mot: [[2, 1, 3, 0], [6, 2, 2, 0], [8, 3, 4, 0], [16, 4, 3, 0], [20, 3, 2, 0], [24, 2, 5, 0]], phr: 'A r A a', sol: 'long' }),
  Q('TRAIN', 80, 46, 'dor', 'QUAI 4 bt e2|ROULE 16 dbht e5|ROULE 16 dbhmt e6|TUNNEL 8 hlt ! e3|ROULE 16 dbhmlt e7|@1', 'keys:vibra bass:pizz mel:rhodes inv:clarinette pad:cordes',
    { prog: [[0, 'm9'], [5, 'm9'], [10, 'd13'], [3, 'M7']], sw: .2, lag: 14, tone: 3300, crk: .4, wow: 1, dec: 'rail', comp: 'bossa', snr: 'snare', kick: 'x..x....x..x....', snare: [4, 12], ghost: [10, 15], hat: '16', kitn: 'lofi', borrow: [8, 'M7'],
      bassp: [[0, 'r', 2], [4, 'f', 2], [8, 'r', 2], [12, 'a', 2]], mot: [[0, 2, 2, 0], [2, 3, 2, 0], [4, 4, 4, 0], [12, 3, 2, 0], [16, 2, 3, 0], [20, 1, 3, 0], [26, 0, 4, 1]], phr: 'A a A b', sol: 'long' }),
  Q('NEIGE', 70, 49, 'ion', 'FLOCONS 8 ht e1|MANTEAU 16 bhmt e3|SILENCE 4 t ! e1|MANTEAU 16 bhmlt e4|@1', 'keys:pianoF bass:basse mel:boite inv:violoncelle pad:cordes',
    { prog: [[0, 'M7'], [2, 'm7'], [7, 'sus'], [5, 'M9']], sw: .1, lag: 8, tone: 2300, crk: .22, wow: .7, dec: 'vent', comp: 'arp', snr: 'rim', kick: 'x...............', snare: [], ghost: [], hat: 'shk', kitn: 'lofibrush', mut: .5,
      bassp: [[0, 'r', 8]], mot: [[0, 4, 5, 1], [8, 3, 4, 1], [14, 2, 6, 0], [24, 4, 6, 0]], phr: 'A - - a', sol: 'long' }),
  Q('JAZZ CLUB', 90, 48, 'dor', 'COMPTE 4 h e3|THEME 16 dbhm e5|SOLO 16 dbhl e6|THEME 16 dbhm e5|SOLO 8 dbhlt e7|@1', 'keys:rhodes bass:pizz mel:vibra inv:guitjazz pad:cordes',
    { prog: [[2, 'm9'], [7, 'd13'], [0, 'M9'], [9, 'd13'], [2, 'm9'], [7, 'd13'], [0, 'M9'], [0, 'M6']], sw: .4, lag: 10, tone: 3600, crk: .3, wow: .9, dec: 'club', comp: 'bossa', snr: 'snare', kick: 'x.......x.......', snare: [4, 12], ghost: [7, 10, 15], hat: 'ride', kitn: 'lofibrush', walk: true,
      bassp: 'walk', mot: [[0, 3, 2, 0], [2, 4, 2, 0], [4, 2, 4, 0], [10, 1, 2, 0], [12, 2, 3, 0], [20, 4, 3, 0], [24, 3, 6, 0]], phr: 'A a A b', sol: 'walk' }),
  Q('ETE', 84, 52, 'lyd', 'PLAGE 4 ht e2|BEAT 16 dbhm e5|BEAT 16 dbhmlt e6|VAGUES 8 hlt ! e3|BEAT 16 dbhmlt e7|@1', 'keys:wurli bass:basse mel:steelpan inv:flute pad:cordes',
    { prog: [[0, 'M9'], [7, 'M7'], [9, 'm9'], [5, 'M9']], sw: .22, lag: 16, tone: 4200, crk: .3, wow: 1.1, dec: 'mer', comp: 'charleston', snr: 'snare', kick: 'x.....x...x.....', snare: [4, 12], ghost: [14], hat: '8', kitn: 'lofi',
      bassp: [[0, 'r', 3], [6, 'f', 2], [10, 'o', 2]], mot: [[0, 4, 2, 0], [2, 4, 2, 0], [4, 2, 4, 0], [10, 3, 2, 0], [12, 2, 2, 0], [14, 4, 6, 0], [22, 3, 3, 0], [26, 2, 4, 0]], phr: 'A a b A', sol: 'long' }),
  Q('BIBLIOTHEQUE', 74, 51, 'ion', 'SILENCE 8 ht e1|RAYONS 16 bhm e3|LECTURE 16 dbhmt e4|NOTE 8 hlt ! e2|@1', 'keys:pianoF bass:pizz mel:celesta inv:clarinette pad:cordes',
    { prog: [[0, 'M7'], [5, 'M7'], [4, 'm7'], [9, 'm9']], sw: .12, lag: 10, tone: 2400, crk: .28, wow: .7, dec: 'biblio', comp: 'sparse', snr: 'rim', kick: 'x.........o.....', snare: [12], ghost: [], hat: 'shk', kitn: 'lofibrush', mut: .6,
      bassp: [[0, 'r', 5], [10, 'f', 3]], mot: [[0, 4, 3, 1], [4, 3, 3, 1], [8, 2, 8, 0], [20, 1, 4, 0], [26, 2, 5, 0]], phr: 'A - b -', sol: 'long' }),
];
PIECES.forEach(P => { const x = P.x; x.kick = x.kick.split(''); x.mut = x.mut ?? 1 });

// ---------------------------------------------------------------------------------
// Le style
// ---------------------------------------------------------------------------------
const COMP = {
  whole: [[0, 15, 1]], stab: [[0, 5, 1], [6, 2, .6], [11, 4, .8]], bossa: [[0, 3, 1], [3, 3, .7], [6, 3, .8], [10, 3, .8], [13, 3, .6]],
  sparse: [[0, 10, 1], [10, 6, .55]], charleston: [[0, 5, 1], [6, 9, .7]], arp: [],
};

G.style({
  id: 'LOFI', fam: 'RYTHMES', bpm: 82, div: 4, swing: 0, groove: 'droit', kit: 'lofi', evolve: false, autoFx: false, waitForDancer: false, lead: 'mel',
  mix: { rv: .24, fb: .22, trim: 2.6, dl: .75 },
  transition: { piece: 'filtre', style: 'fondu' },
  ens: { keys: ['rhodes'], bass: ['basse'], mel: ['vibra'], inv: ['flute'], pad: ['cordes'] },
  layers: { keys: 'h', bass: 'b', mel: 'm', inv: 'l', pad: 't' },
  prio: { bass: 3, keys: 2, mel: 2, inv: 2, pad: 0 },
  voices: V,
  map: { bright: { light: .3, y: .7 } },
  pieces: PIECES,

  init(k, P) {
    const x = P.x, st = { P, len: x.prog.length, cyc: -1, cur: null, vo: [], prevV: null, kick: x.kick.slice(), nodUntil: 0, wowB: 0, dark: false, beds: [], prevL: '', soloN: 60, lastMel: -1, h: ((k.rnd() * 6.28) || 0) };
    const t = k.t, seed = Math.floor(k.rnd() * 1e9);
    // vinyle : une seule poussière de 8 s qui boucle (on la reconnaît d'un tour à l'autre)
    const cb = crackleBuf(k, seed), crk = bed(k, t, cb, 'highpass', 1300, .5, .5 * (x.crk || .3), 0, 0, 0); st.beds.push(crk); st.crk = crk;
    for (const b of (BEDS[x.dec] || [])) st.beds.push(bed(k, t, k.bus.noise(), b[0], b[1], b[2], b[3], b[4], b[5], 0));
    return st;
  },
  free(k, st) { for (const b of st.beds) { try { b.g.gain.cancelScheduledValues(k.t); b.g.gain.setTargetAtTime(0, k.t, .12); b.s.stop(k.t + 1); if (b.l) b.l.stop(k.t + 1) } catch (e) { } } },

  section(k, st) {
    const x = st.P.x, L = k.sec.l;
    if (x.dec == 'club' && st.prevL.includes('l') && !L.includes('l')) st.applause = k.t + .3;       // la salle applaudit la fin du solo
    st.prevL = L;
  },

  bar(k, st) {
    const x = st.P.x, S = LS(k), t = k.t, bi = k.bar % st.len, cyc = Math.floor(k.bar / st.len);
    if (!st.cur || (bi == 0 && cyc != st.cyc && !k.hold)) build(k, st, cyc);
    // le son s'ouvre avec l'énergie de la section, se ferme dans les breaks et dans la poche ; la cassette tangue un peu plus en vieillissant
    const e = k.sec.e, br = k.sec.brk ? .55 : 1, cut = (st.dark ? 1300 : x.tone * (.62 + .5 * e) * br) * (.7 + .6 * k.M.bright);
    S.lp.frequency.setTargetAtTime(cl(cut, 700, 9000), t, .5);
    const age = cl(k.bar / 120, 0, 1), wb = x.wow * (1 + .6 * age) * (1 + 2.5 * st.wowB);
    S.w1.gain.setTargetAtTime(3 * wb, t, .8); S.w2.gain.setTargetAtTime(.8 * wb, t, .8); S.w3.gain.setTargetAtTime(2 * wb, t, .8);
    if (st.crk) st.crk.g.gain.setTargetAtTime((k.sec.brk ? 1.4 : 1) * .5 * x.crk * (1 + .5 * age), t, .5);
    if (k.t > st.nodUntil) st.wowB = Math.max(0, st.wowB - .3);
    if (x.chop && st.cur && k.sec.n == 'STUTTER' && bi % 2 == 1) st.stut = true; else st.stut = false;
    if (x.dec == 'vinyle' && k.bar % 8 == 0 && k.chance(.7)) noise(k, t, 'bandpass', 900, 1, .05, .001, .04, { rv: 0 });
    if (x.dec == 'biblio' && k.chance(.14) && k.lay('t')) noise(k, t + k.rnd() * 2, 'bandpass', 3200, .8, .04, .06, .3, { rv: .15, pan: k.rnd() - .5 });   // page tournée
    if (x.dec == 'ville' && k.lay('t') && k.chance(.1)) { const tt = t + k.rnd() * 3, f0 = 300 + k.rnd() * 200; noise(k, tt, 'bandpass', f0, 3, .018, .8, 1.4, { rv: .2, pan: k.rnd() - .5 }, f0 * 1.5) }   // voiture au loin
    if (st.applause && x.dec == 'club') { const a0 = st.applause; st.applause = 0; for (let i = 0; i < 26; i++) noise(k, a0 + i * .045 + k.rnd() * .03, 'bandpass', 2200 + k.rnd() * 2200, 2, .03, .002, .03, { rv: .3, pan: k.rnd() - .5 }) }
  },

  step(k, st) {
    const x = st.P.x, s = k.s, sd = k.sd, M = k.M, bar = k.bar, e = M.energy, bi = bar % st.len;
    if (!st.cur) return;
    const ch = st.cur[bi], half = ch.b && s >= 8 ? 1 : 0, cc = half ? ch.b : ch.a, vo = st.vo[bi][half], dens = M.density;
    const T = k.t + (s % 2 ? sd * x.sw : 0), hu = ms => (k.rnd() - .5) * 2 * ms / 1000;
    const lagBase = x.lag / 1000 * (1 + .45 * Math.sin(bar * .53 + st.h)), nod = k.t < st.nodUntil || M.dance > .25, ve = .72 + .3 * e;
    const kit = { kit: x.kitn };

    // ---- batterie : boom-bap qui flotte ----
    if (k.lay('d')) {
      const kk = st.kick[s]; if (kk == 'x' || kk == 'o') k.drum('kick', T + lagBase * .25 + hu(3), (kk == 'x' ? .62 : .4) * ve, kit);
      if (bi % 4 == 3 && s == 14 && k.chance(.35 + .3 * dens + (nod ? .2 : 0))) k.drum('kick', T + hu(3), .35 * ve, kit);
      if (x.snare.includes(s)) k.drum(x.snr, T + lagBase + hu(3), (x.snr == 'rim' ? .12 : .24) * ve, kit);
      for (const g of x.ghost) if (s == g && k.chance(.2 + .12 * (Math.floor(bar / st.len) % 3) + .3 * dens + (nod ? .25 : 0))) k.drum(x.snr == 'rim' ? 'rim' : 'snare', T + lagBase * .8 + hu(5), (x.snr == 'rim' ? .05 : .06) * ve, kit);
      const hv = [1, .42, .7, .42][s % 4], hm = x.hat;
      if (hm == '8' && s % 2 == 0) k.drum('hat', T + hu(4), .042 * hv * ve * (nod && s % 4 == 0 ? 1.3 : 1), kit);
      else if (hm == '8' && dens > .55 && k.chance(.35)) k.drum('hat', T + hu(4), .018, kit);
      else if (hm == '16') k.drum('hat', T + hu(4), .03 * [1, .4, .7, .45][s % 4] * ve, kit);
      else if (hm == 'off' && s % 4 == 2) k.drum('hat', T + hu(4), .045 * ve, kit);
      else if (hm == 'shk' && s % 2 == 0 && (s % 4 == 0 || dens > .4)) k.drum('shaker', T + hu(5), .035 * hv * ve, kit);
      else if (hm == 'ride') { const sw3 = [0, 4, 7, 8, 12, 15].includes(s); if (sw3) k.drum('hat', T + hu(4), (s % 8 == 0 || s % 8 == 4 ? .05 : .035) * ve, kit) }
      if (s == 14 && hm == '8' && k.chance(.2)) k.drum('ohat', T, .035 * ve, kit);
    }

    // ---- basse : fondamentale, quinte, octave, note d'approche chromatique vers l'accord suivant ----
    if (k.lay('b')) {
      const nx = st.cur[(bi + 1) % st.len], nxr = lowRoot(k.key, nx.a.r), root = lowRoot(k.key, cc.r);
      const pat = x.bassp == 'walk' ? [[0, 'r', 3], [4, 'w', 3], [8, 'f', 3], [12, 'a', 3]] : x.bassp;
      for (const [ps, kind, len] of pat) {
        if (s != ps) continue;
        let m = root; if (kind == 'f') m = root + 7; else if (kind == 'o') m = root + 12; else if (kind == 'w') m = root + (CT[cc.t][1] || 4); else if (kind == 'a') m = nxr + (k.chance(.5) ? 1 : -1); else if (kind == 'b7') m = root + 10;
        if (x.walk && kind == 'f' && half) m = lowRoot(k.key, (ch.b || cc).r) + 7;
        if (m > 49) m -= 12;
        k.note('bass', T + lagBase * .4 + hu(4), m, (kind == 'r' ? .3 : .24) * ve + (k.acc(s) - 1) * .02, { d: len * sd * .9 });
      }
    }

    // ---- accords (clavier) : voicings conduits, parfois étalés comme une main de pianiste ----
    if (k.lay('h')) {
      const cmp = x.comp, pats = COMP[cmp];
      if (cmp == 'arp') {
        if (s % 2 == 0 && (s % 4 == 0 || k.chance(.5 + .3 * dens))) {
          const v2 = vo.concat(vo.map(n => n + 12)), idx = ((s >> 1) + bar * 3) % (vo.length * 2 - 1), m = vo[idx % vo.length] + (idx >= vo.length ? 12 : 0) + (bar % 4 == 3 ? 0 : 0);
          k.note('keys', T + hu(6), m, .05 + (s == 0 ? .02 : 0), { d: sd * 6, pan: ((idx % 3) - 1) * .3 });
        }
      } else {
        for (const [ps, len, vel] of pats) {
          if (s != ps) continue; if (ps > 0 && k.chance(.15 + (Math.floor(bar / st.len) % 2 ? .12 : 0))) continue;
          const sprd = .016 + k.rnd() * .01, hold = Math.min(len, ps == 0 ? 15 : 8);
          vo.forEach((n, i) => k.note('keys', T + i * sprd + hu(3), n, (.052 + .012 * i / vo.length) * vel * (.8 + .3 * e), { d: hold * sd, pan: (i - 1.5) * .22, nr: i > 0 }));
          if (st.stut && ps == 0) vo.forEach((n, i) => { k.note('keys', T + sd * 4 + i * .012, n, .03, { d: sd * 2, nr: true }); k.note('keys', T + sd * 6 + i * .012, n, .022, { d: sd * 1.5, nr: true }) });
        }
      }
    }
    // ---- nappe lente (pièces où la couche t porte un pad) ----
    if (s == 0 && bi % 2 == 0 && k.lay('t') && x.dec != 'rail' && x.dec != 'vinyle') vo.slice(0, 3).forEach((n, i) => k.note('pad', T + i * .03, n - 12, .018, { d: sd * 30, nr: true, pan: (i - 1) * .4 }));

    // ---- mélodie : 2 mesures qui reviennent variées (question, réponse, souffle) ----
    if (k.lay('m') && bar % 2 == 0 && s == 0) st.mph = phrase(x.mot, x.phr.split(' ')[Math.floor(bar / 2) % x.phr.split(' ').length], 0);
    if (k.lay('m') && st.mph && st.mph !== 'x') {
      const pos = (bar % 2) * 16 + s, vs = x.phr.split(' ')[Math.floor(bar / 2) % x.phr.split(' ').length];
      if (vs != '-') for (const [ps, ix, len, oc] of st.mph) if (ps == pos) {
        const iv = CT[cc.t], n = iv.length, ii = Math.max(0, ix), m = k.key + cc.r + iv[ii % n] + 12 * Math.floor(ii / n) + 12 + 12 * oc;
        const vv = .06 * (.75 + .3 * e) * (k.rnd() * .2 + .9);
        k.note('mel', T + hu(8), m, vv, { d: len * sd * .95, pan: .25 });
        if (dens > .65 && k.chance(.5)) k.note('mel', T + sd * 3, m, vv * .35, { d: sd * 2, pan: -.3, nr: true });
      }
    }

    // ---- invité : longues notes de l'accord, ou une ligne qui marche (club) ----
    if (k.lay('l')) {
      const iv = CT[cc.t], n = iv.length;
      if (x.sol == 'walk') {
        if (s % 2 == 0 && k.chance(.7)) {
          const strong = s % 8 == 0, ix = strong ? [1, 3, 4, 2][(bar + s) % 4] : null; let m;
          if (strong) m = k.key + cc.r + iv[ix % n] + 12 * Math.floor(ix / n) + 12; else { st.soloN = clamp((st.soloN || 62) + k.pick([-2, -1, 1, 2, 2, -3]), 58, 80); m = nearestScale(k, st.soloN) }
          if (strong) st.soloN = m; k.note('inv', T + hu(10), m, .05 * (.8 + .3 * e), { d: sd * (strong ? 3 : 1.6), pan: -.2 });
        }
      } else if (s == 0 && bar % 4 == 0 && k.chance(.9)) { const ix = [4, 3, 2, 1][((bar / 4) | 0) % 4], m = k.key + cc.r + iv[ix % n] + 12 * Math.floor(ix / n) + 12; k.note('inv', T, m, .06, { d: sd * 28, pan: -.25 }); }
      else if (s == 10 && bar % 4 == 2 && k.chance(.55)) { const ix = [2, 4, 3][((bar / 4) | 0) % 3], m = k.key + cc.r + iv[ix % n] + 12 * Math.floor(ix / n) + 12; k.note('inv', T, m, .05, { d: sd * 14, pan: -.25 }) }
    }

    // ---- décor : petits événements propres à la pièce (couche t) ----
    if (k.lay('t')) {
      const dc = x.dec, c = k.chance;
      if (dc == 'cafe' && c(.03)) { const f = 3000 + k.rnd() * 2500; for (const r of [1, 2.4]) parts(k, T + k.rnd() * sd, 0, .012, { rv: .3, pan: k.rnd() - .5 }, [[1, 1, .25]], .001, 0) ; noise(k, T, 'bandpass', f, 6, .02, .001, .09, { rv: .25, pan: k.rnd() - .5 }) }
      else if (dc == 'pluie' && c(.35)) noise(k, T + k.rnd() * sd, 'bandpass', 2500 + k.rnd() * 3500, 3, .012 + k.rnd() * .018, .001, .02, { rv: .2, pan: k.rnd() * 1.6 - .8 });
      else if (dc == 'desk' && c(.025)) noise(k, T, 'bandpass', 900 + k.rnd() * 500, 4, .035, .001, .035, { rv: .1, pan: k.rnd() * .6 - .3 });
      else if (dc == 'rail' && [0, 3, 8, 11].includes(s)) { noise(k, T, 'bandpass', 700, 3, s % 8 == 0 ? .028 : .02, .001, .05, { rv: .08, pan: -.3 }) }
      else if (dc == 'club' && c(.02)) noise(k, T, 'bandpass', 4200 + k.rnd() * 1500, 7, .02, .001, .08, { rv: .3, pan: k.rnd() - .5 });
      else if (dc == 'mer' && s == 0 && bar % 4 == 1 && c(.4)) noise(k, T, 'bandpass', 5000, 1, .012, 1.2, 1.4, { rv: .3, pan: -.4 });
    }
  },

  vary(k, st, amt) {
    const x = st.P.x, i = [3, 6, 7, 9, 10, 11, 13, 15][(k.rnd() * 8) | 0], cnt = st.kick.filter(c => c != '.').length;
    if (st.kick[i] == '.' && cnt < 5) st.kick[i] = 'o'; else if (st.kick[i] == 'o') st.kick[i] = '.';
  },
  fill(k, st) { const x = st.P.x, sd = k.sd, kit = { kit: x.kitn }; for (const [p, v] of [[12, .06], [13, .08], [14, .1], [15, .12]]) k.drum(x.snr == 'rim' ? 'rim' : 'snare', k.t + p * sd + (p % 2 ? sd * x.sw : 0), v, kit) },
  gesture(k, st, ev) {
    if (ev.type == 'stroke') { st.wowB = 1; st.nodUntil = Math.max(st.nodUntil, k.t + 6) }
    else if (ev.type == 'bounce') st.nodUntil = k.t + 8;
    else if (ev.type == 'dark') st.dark = true; else if (ev.type == 'light') st.dark = false;
    return false;
  },
});
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)) }
function nearestScale(k, n) { const sc = k.scale, base = k.key % 12; let best = n, bd = 99; for (let m = n - 2; m <= n + 2; m++) { const pc = (((m - base) % 12) + 12) % 12; if (sc.includes(pc) && Math.abs(m - n) < bd) { bd = Math.abs(m - n); best = m } } return best }
})();
