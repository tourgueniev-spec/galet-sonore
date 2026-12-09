(function () {
'use strict';
const G = (typeof window != 'undefined' ? window : globalThis).GALET;
const Q = G.Q;
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

// ---------------------------------------------------------------------------------------------
// VOIX
// ---------------------------------------------------------------------------------------------
function gnOsc(c, type, f, det) { const o = c.createOscillator(); o.type = type; o.frequency.value = f; if (det) o.detune.value = det; return o }
function gnNz(k, t, type, fq, v, d, pan, rv, q) {
  const c = k.bus.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = k.bus.noise(); f.type = type; f.frequency.value = fq; f.Q.value = q ?? 1;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .0015); g.gain.exponentialRampToValueAtTime(.0001, t + d);
  s.connect(f); f.connect(g); k.route(g, pan || 0, rv || 0, 0); s.start(t, (t * 7.3) % .6); s.stop(t + d + .05);
}
function gnTone(k, t, f0, f1, dz, v, d, pan, type) {
  const c = k.bus.ctx, o = gnOsc(c, type || 'sine', f0), g = c.createGain();
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dz);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + d);
  o.connect(g); k.route(g, pan || 0, 0, 0); o.start(t); o.stop(t + d + .05);
}

// Guembri (sintir) : corde de boyau sur caisse en peau. Partiels qui s'éteignent d'autant plus vite qu'ils sont
// hauts, coup de peau grave, clic du doigt, grelots de métal au manche. o.mute = note morte (frappée),
// o.from = glissé qui arrive de cette note, o.to + o.gt = glissé qui part vers cette note après gt secondes.
const GN_AMP = [1, .62, .34, .27, .15, .09, .05];
function gnGmb(k, t, m, v, o) {
  const c = k.bus.ctx, f = mtof(m), L = o.long || 1, out = c.createGain(), br = .5 + k.M.bright * .9;
  out.gain.value = v * .95;
  if (!o.mute) {
    for (let n = 1; n <= 7; n++) {
      const fr = f * n * (1 + .0006 * n * n); if (fr > 9000) break;
      const x = c.createOscillator(), eg = c.createGain(), tau = .17 * L / (1 + .55 * (n - 1)), end = t + Math.min(1.8, tau * 7) + .1;
      x.type = 'sine';
      if (o.from != null) { x.frequency.setValueAtTime(fr * mtof(o.from) / f, t); x.frequency.exponentialRampToValueAtTime(fr, t + (o.gl ?? .07)) }
      else { x.frequency.setValueAtTime(fr * 1.012, t); x.frequency.exponentialRampToValueAtTime(fr, t + .03) }
      if (o.to != null) { const gt = t + (o.gt || .2); x.frequency.setValueAtTime(fr, gt); x.frequency.exponentialRampToValueAtTime(fr * mtof(o.to) / f, gt + .09) }
      eg.gain.setValueAtTime(0, t); eg.gain.linearRampToValueAtTime(GN_AMP[n - 1] * (n > 2 ? br : 1), t + .002); eg.gain.setTargetAtTime(0, t + .002, tau);
      x.connect(eg); eg.connect(out); x.start(t); x.stop(end);
    }
    gnTone(k, t, 125, 78, .05, v * .55, .13, o.pan, 'sine');
    gnNz(k, t, 'bandpass', 1900, v * .22, .012, o.pan, 0, 1.2);
    gnNz(k, t + .004, 'bandpass', 4200, v * .1 * br, .1, o.pan, 0, 3);    // grelots
  } else {
    gnTone(k, t, 150, 72, .045, v * .9, .11, o.pan, 'sine');
    gnTone(k, t, f, f * .98, .03, v * .35, .07, o.pan, 'triangle');
    gnNz(k, t, 'bandpass', 1500, v * .3, .02, o.pan, 0, 1.5);
  }
  k.bus.route(out, o.pan || 0, o.rv ?? .1, o.dl ?? 0);
}
// Ngoni : petite corde pincée, plus claire et plus courte.
function gnNgo(k, t, m, v, o) {
  const c = k.bus.ctx, f = mtof(m), d = (o.d || .4) * (o.long || 1), g = c.createGain(), lp = c.createBiquadFilter();
  lp.type = 'lowpass'; lp.Q.value = 3; lp.frequency.setValueAtTime(Math.min(9000, f * 7), t); lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.4), t + .3);
  for (const dt of [-3, 3]) { const x = gnOsc(c, 'sawtooth', f, dt); x.frequency.setValueAtTime(f * 1.008, t); x.frequency.exponentialRampToValueAtTime(f, t + .03); x.connect(lp); x.start(t); x.stop(t + d + .6) }
  lp.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .8, t + .002); g.gain.setTargetAtTime(0, t + .002, Math.max(.08, d * .35) / 2.2);
  gnNz(k, t, 'bandpass', Math.min(8000, f * 4), v * .3, .02, o.pan, 0, 2);
  k.bus.route(g, o.pan || 0, o.rv ?? .2, o.dl ?? .1);
}
// Voix : sources en dents de scie, vibrato qui s'installe, formants (voyelle), souffle. Glissé depuis la note précédente.
const GN_VOW = { a: [[800, 1], [1150, .5], [2800, .2]], o: [[450, 1], [800, .5], [2830, .1]], e: [[400, 1], [1700, .4], [2600, .2]],
  n: [[330, 1], [1000, .6], [2450, .25]], r: [[1100, 1], [2300, .6], [3400, .25]] };
const GN_KIND = {
  mal: { det: [-7, 7], vow: 'a', Q: 7, gain: 1.6, a: .05, r: .25, vib: [5.2, 14, .35], br: .05, nas: .35 },
  cho: { det: [-16, -5, 6, 17], vow: 'o', Q: 6, gain: 1.15, a: .14, r: .4, vib: [4.6, 9, .5], br: .04, nas: .15, oct: .22 },
  gha: { det: [-12, 12], vow: 'r', Q: 5, gain: 1.4, a: .025, r: .12, vib: [5.8, 16, .25], br: .02, nas: .5, sq: 1 },
};
function gnVoc(k, t, m, v, o, kind) {
  const c = k.bus.ctx, P = GN_KIND[kind], f = mtof(m), d = o.d || 1, a = Math.min(o.a ?? P.a, d * .5), out = c.createGain(), mix = c.createGain(), V = GN_VOW[o.vow || P.vow];
  const stop = t + d + P.r * 4 + .1, gl = o.gl ?? .08, n = P.det.length; mix.gain.value = 1 / Math.sqrt(n);
  const lfo = gnOsc(c, 'sine', P.vib[0]), lg = c.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(P.vib[1], t + a + P.vib[2] + Math.min(.4, d * .3)); lfo.connect(lg); lfo.start(t); lfo.stop(stop);
  const from = o.from != null ? mtof(o.from) : f * Math.pow(2, -.8 / 12);       // glissé depuis la note précédente, sinon petite attaque par en dessous
  const mk = (ty, r, det, ga) => { const x = gnOsc(c, ty, f * r, det), xg = c.createGain(); xg.gain.value = ga;
    x.frequency.setValueAtTime(from * r, t); x.frequency.exponentialRampToValueAtTime(f * r, t + gl); lg.connect(x.detune); x.connect(xg); xg.connect(mix); x.start(t); x.stop(stop) };
  P.det.forEach(dt => mk(P.sq ? 'square' : 'sawtooth', 1, dt, 1));
  if (P.oct) mk('sawtooth', 2, 4, P.oct * Math.sqrt(n));
  const fm = c.createGain();
  V.forEach(([fq, ga]) => { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = fq * (1 + (o.nas ?? P.nas) * .02); b.Q.value = P.Q; const bg = c.createGain(); bg.gain.value = ga * 4; mix.connect(b); b.connect(bg); bg.connect(fm) });
  fm.connect(out);
  if (P.br) { const s = c.createBufferSource(), b = c.createBiquadFilter(), bg = c.createGain(); s.buffer = k.bus.noise(); b.type = 'bandpass'; b.frequency.value = Math.min(6000, f * 5); b.Q.value = 1.2; bg.gain.value = P.br; s.connect(b); b.connect(bg); bg.connect(out); s.start(t, 0); s.stop(stop) }
  out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(v * P.gain, t + a); out.gain.setValueAtTime(v * P.gain, t + Math.max(a, d)); out.gain.setTargetAtTime(0, t + Math.max(a, d), P.r / 3);
  k.bus.route(out, o.pan || 0, o.rv ?? .3, o.dl ?? .08);
}
// Vent : un souffle de bruit filtré qui monte et retombe.
function gnVen(k, t, m, v, o) {
  const c = k.bus.ctx, d = o.d || 4, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), f = mtof(m);
  s.buffer = k.bus.noise(); s.loop = true; b.type = 'bandpass'; b.Q.value = 2.2; b.frequency.setValueAtTime(f * .5, t); b.frequency.linearRampToValueAtTime(f * 1.3, t + d * .6); b.frequency.linearRampToValueAtTime(f * .6, t + d);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + d * .45); g.gain.linearRampToValueAtTime(0, t + d); s.connect(b); b.connect(g); s.start(t, 0); s.stop(t + d + .1);
  k.bus.route(g, o.pan || 0, .5, 0);
}
const GN_VOICES = {
  gmb: gnGmb, ngo: gnNgo, ven: gnVen,
  mal: (k, t, m, v, o) => gnVoc(k, t, m, v, o, 'mal'),
  cho: (k, t, m, v, o) => gnVoc(k, t, m, v, o, 'cho'),
  gha: (k, t, m, v, o) => gnVoc(k, t, m, v, o, 'gha'),
};

// Batterie du style : qraqeb (deux fers qui claquent), tbel (grosse caisse à peau), mains.
G.DRUMS.gnawa = Object.assign({}, G.DRUMS.mains, {
  // hat = qraqeb fermé ; ohat = qraqeb ouvert (les fers qui sonnent)
  hat: (k, t, v, o) => {
    const p = o.pan ?? .25; gnNz(k, t, 'bandpass', 6200, v * .9, o.d || .03, p, .05, 1.1);
    gnNz(k, t, 'highpass', 8200, v * .45, .018, p, 0, .7);
    for (const [fq, ga] of [[2950, .1], [4480, .08], [6420, .05]]) gnTone(k, t, fq, fq * .995, .04, v * ga, .07, p, 'sine');
  },
  ohat: (k, t, v, o) => {
    const p = o.pan ?? .25; gnNz(k, t, 'bandpass', 5800, v * .8, .05, p, .1, 1);
    for (const [fq, ga] of [[2950, .16], [4480, .12], [6420, .08], [7900, .05]]) gnTone(k, t, fq, fq * .99, .1, v * ga, .26, p, 'sine');
  },
  clap: (k, t, v) => { const j = [0, .008, .019, .027]; j.forEach((dt, i) => gnNz(k, t + dt, 'bandpass', 1400 + i * 120, v * (.9 - i * .12), .012, 0, 0, 1.2)); gnNz(k, t + .03, 'bandpass', 1300, v * .6, .11, 0, .28, 1) },
  kick: (k, t, v) => { gnTone(k, t, 118, 56, .09, v * 1.1, .42, 0, 'sine'); gnNz(k, t, 'lowpass', 260, v * .4, .06, 0, 0, 1) },
  perc: (k, t, v, o) => { gnTone(k, t, o.f || 210, (o.f || 210) * .8, .04, v * .9, .13, o.pan || 0, 'sine'); gnNz(k, t, 'bandpass', 900, v * .25, .02, o.pan, 0, 2) },
  tom: (k, t, v, o) => gnTone(k, t, (o.f || 150) * 1.2, o.f || 150, .08, v, .3, o.pan || 0, 'sine'),
});

// ---------------------------------------------------------------------------------------------
// Notation : cellules et phrases
// ---------------------------------------------------------------------------------------------
function gnTok(w) { if (w == '.') return null; if (w == 'x') return { x: 1 }; if (w.includes('~')) { const [a, b] = w.split('~'); return { m: +a, to: +b } } return { m: +w } }
const gnCell = s => { const a = s.replace(/\|/g, ' ').trim().split(/\s+/).map(gnTok); if (a.length != 12) console.warn('GNAWA : cellule de ' + a.length + ' pas', s); return a };
const gnCopy = cells => cells.map(c => c.map(x => x && Object.assign({}, x)));
function gnPhr(s) { let at = 0; const r = []; for (const w of s.split(' ')) { const [m, l] = w.split(':'), len = +(l || 2); if (m != 'r') r.push({ m: +m, at, len }); at += len } return r }
// voisin dans la gamme, au-dessus (+1) ou au-dessous (-1)
const gnNb = (sc, s, dir) => { for (let i = 1; i <= 6; i++) { const c = s + dir * i, pc = ((c % 12) + 12) % 12; if (sc.includes(pc)) return c } return s + dir };
const gnCount = c => c.filter(Boolean).length;

// Mutation d'une cellule : un petit geste à la fois, jamais sur le premier pas (la basse qui ancre).
function gnMut(k, st) {
  const c = st.cells[(k.rnd() * st.cells.length) | 0], ops = st.x.ops || ['nbr', 'add', 'drop', 'shift', 'mute'], op = k.pick(ops);
  const pulses = []; for (let p = 1; p < 12; p++) pulses.push(p);
  if (op == 'add') {
    const rest = pulses.filter(p => !c[p]); if (!rest.length) return; const p = k.pick(rest);
    let q = p - 1; while (q >= 0 && !(c[q] && c[q].m != null)) q--;
    const m = gnNb(k.scale, q >= 0 ? c[q].m : 0, k.pick([-1, 1])); if (m < -12 || m > 15) return; c[p] = { m };
    return;
  }
  const full = pulses.filter(p => c[p]); if (!full.length) return; const p = k.pick(full), n = c[p];
  if (op == 'drop') { if (gnCount(c) > 4) c[p] = null }
  else if (op == 'nbr') { if (n.m != null) { const m = gnNb(k.scale, n.m, k.pick([-1, 1])); if (m >= -12 && m <= 15) c[p] = Object.assign({}, n, { m }) } }
  else if (op == 'shift') { const q = p + 1; if (q < 12 && !c[q]) { c[q] = n; c[p] = null } }
  else if (op == 'mute') { if (n.m != null) c[p] = { x: 1 }; else c[p] = { m: gnNb(k.scale, 0, 1) } }
}

// ---------------------------------------------------------------------------------------------
// Les 10 pièces
//   x.cell  : cellule(s) de guembri ; x.q rythme des qraqeb ('lc' long-court, 'ter' galop, 'e7' 'e5' euclidiens)
//   x.kk    : pas du tbel ; x.cl pas des claquements de mains
//   x.ph    : litanie [{c appel, a réponse}] ; x.open : appel d'ouverture ; x.vow : voyelles [appel, réponse]
//   x.mu    : mutation par section ; x.ops : gestes de mutation permis ; x.ret : retour au thème (mesures)
//   x.orn   : ornements du guembri [[pas, sens]] (x.ornGrow : ils arrivent un par un) ; x.drift : une note qui dérive d'un pas
//   x.cd    : le chant monte d'un degré toutes les 8 mesures, jusqu'à cd, puis revient
//   x.canon, x.strip, x.qrot, x.th3, x.dlg, x.gh : procédés propres à la pièce
// ---------------------------------------------------------------------------------------------
const PIECES = [
  Q('LILA', 92, 38, 'pmin', 'OUVERTURE 8 b e1|QRAQEB 8 bd e3|APPEL 16 bdl e5|TRANSE 16 bdlh e7|RUPTURE 4 b ! e1|RETOUR 16 bdlh e6|FIN 8 bl e3|@1', 'g:gmb v:mal rep:cho', {
    cell: ['0 . x 0 . 3 5 . 3 0 . x', '0 . x 0 . 3 5 . 7 5 3 .'], q: 'lc', kk: [], cl: [3, 9], mu: [.05, .1, .12, .18, 0, .12, .05],
    orn: [[5, -1], [10, -1], [8, 1]], ph: [{ c: '19:3 17:2 15:2 12:3 r:2', a: '15:3 12:3 10:3 7:3' }, { c: '17:2 19:2 22:3 19:2 17:3', a: '15:2 12:2 10:2 7:6' }, { c: '12:6 15:3 12:3', a: '10:3 7:3 5:3 0:3' }], ret: 16 }),
  Q('BLEU', 100, 43, 'dor', 'AUBE 8 b e1|COURANT 16 bdl e4|MAREE 16 bdlh e6|ETALE 8 bl e3|CRUE 16 bdlh e7|RETOUR 8 bl e3|@1', 'g:gmb v:mal rep:cho', {
    cell: ['0 . x 0 . 3 5~7 . 5 3 . 0', '0 . x 0 . 3 5 . 3~5 . 7 .'], q: 'e5', kk: [], cl: [3, 9], mu: [.05, .12, .16, .08, .2, .06], ops: ['nbr', 'shift', 'add', 'nbr'],
    cd: 3, gl: .2, vow: ['o', 'a'], ph: [{ c: '14:4 12:2 10:2 7:4', a: '12:6 7:6' }, { c: '15:3 14:3 12:3 10:3', a: '12:3 10:3 9:3 7:3' }], ret: 24 }),
  Q('BLANC', 96, 45, 'pmaj', 'LUMIERE 8 b e2|QRAQEB 8 bd e4|APPEL 16 bdl e5|CHOEUR 16 bdlh e7|SOUFFLE 4 bh ! e2|RETOUR 16 bdlh e6|@1', 'g:gmb v:mal rep:cho', {
    cell: ['0 . . 0 . 4 7 . 4 0 . 2'], q: 'lc', kk: [], cl: [3, 9], mu: [.03, .06, .08, .1, 0, .08], orn: [[2, 1], [5, -1], [8, 1], [11, -1]], ornGrow: 1,
    ph: [{ c: '16:3 19:2 21:2 19:2 16:3', a: '16:3 14:3 12:6' }, { c: '24:3 21:3 19:3 16:3', a: '14:3 12:3 9:6' }], vow: ['a', 'o'], ret: 32 }),
  Q('ROUGE', 112, 40, 'phr', 'GUEMBRI 4 bd e3|TRANSE 16 bdlh e6|APPEL 16 bdlhm e8|RUPTURE 4 bd ! e2|FEU 16 bdlhm e9|RETOUR 8 bdl e5|@1', 'g:gmb v:mal rep:cho gh:gha', {
    cell: ['0 . x 0 x 1 0 . x 0 . 3', '0 . x 0 x 1 3 . 5 3 1 .'], q: 'ter', kk: [0, 6], cl: [3, 9], mu: [.08, .14, .2, 0, .24, .1], ops: ['nbr', 'add', 'mute', 'shift'], gh: 1,
    ph: [{ c: '20:2 19:2 17:2 15:3 13:1 12:2', a: '17:3 15:3 13:3 12:3' }, { c: '19:3 20:3 22:3 20:3', a: '15:2 13:2 12:2 8:6' }], vow: ['a', 'o'], ret: 16 }),
  Q('NOIR', 84, 33, 'aeo', 'NUIT 8 bt e1|VEILLE 16 bd e3|APPEL 16 bdl e4|DEPOUILLEMENT 16 b e2|RENAISSANCE 16 bdlh e5|@1', 'g:gmb v:mal rep:cho air:ven', {
    cell: ['0 . . 0 . x 3 . x 0 . .', '0 . . 0 . x 5 . 3 0 . x'], q: 'e4', kk: [], cl: [], mu: [.02, .05, .06, 0, .08], strip: 1, ops: ['drop', 'nbr', 'mute'],
    ph: [{ c: '15:4 12:4 r:4', a: '10:4 7:4 r:4' }, { c: '17:6 15:3 12:3', a: '12:6 7:6' }], vow: ['o', 'o'], ret: 32 }),
  Q('JAUNE', 108, 41, 'mix', 'SEUIL 4 bd e3|TRAME 16 bdl e5|TRANSE 16 bdlh e7|ECART 8 bd ! e3|TRANSE2 16 bdlhm e8|@1', 'g:gmb v:mal rep:cho gh:gha', {
    cell: ['0 . 0 x . 3 . 5 . 3 0 .', '0 . 0 x . 3 . 7 . 5 3 .'], q: 'e7', qrot: 1, kk: [0], cl: [3, 9], mu: [.06, .1, .14, .04, .16], gh: 1, ops: ['nbr', 'shift', 'add'],
    ph: [{ c: '19:2 17:2 16:2 14:3 12:3', a: '16:3 14:3 12:6' }, { c: '21:3 19:3 17:3 16:3', a: '14:2 12:2 10:2 9:6' }], ret: 16 }),
  Q('VERT', 104, 36, 'dor', 'BOUCLE 8 b e2|TIERCES 16 bdl e5|CHOEUR 16 bdlh e7|PONT 8 bdlh t5 e6|RETOUR 16 bdlh e7|OUVERT 8 bl e3|@1', 'g:gmb v:mal rep:cho', {
    cell: ['0 . . 3 . x 5 . 3 0 . 3', '0 . . 3 . x 7 . 5 3 . 5'], q: 'lc', kk: [], cl: [3, 9], mu: [.04, .1, .14, .12, .12, .04], th3: 1,
    ph: [{ c: '15:3 14:2 12:2 10:2 7:3', a: '12:3 10:3 9:3 7:3' }, { c: '19:3 17:3 15:3 14:3', a: '14:3 12:3 10:3 7:3' }], vow: ['a', 'o'], ret: 16 }),
  Q('ESSAOUIRA', 96, 43, 'pmin', 'RIVAGE 8 bt e2|NGONI 16 bdmt e4|APPEL 16 bmlt e5|CHOEUR 16 bmlht e7|VENT 8 bt ! e2|RETOUR 16 bmlht e6|@1', 'g:gmb v:mal rep:cho ng:ngo air:ven', {
    cell: ['0 . x 0 . 3 5 . 3 0 . .', '0 . x 0 . 3 7 . 5 3 . .'], q: 'e5', kk: [], cl: [], mu: [.03, .08, .1, .12, 0, .08], canon: 1,
    ph: [{ c: '19:4 17:2 15:3 12:3', a: '15:3 12:3 10:3 7:3' }, { c: '22:3 19:3 17:3 15:3', a: '15:3 12:3 10:6' }], vow: ['o', 'a'], ret: 24 }),
  Q('SIDI MIMOUN', 100, 38, 'aeo', 'OUVERTURE 8 bl e2|APPEL 16 bdl e4|DIALOGUE 16 bdlh e6|TRANSE 16 bdlhm e7|SILENCE 4 b ! e1|RETOUR 16 bdlh e6|@1', 'g:gmb v:mal rep:cho gh:gha', {
    cell: ['0 . x 0 . 3 5 . 3 0 . x', '0 . x 0 . 5 7 . 5 3 . x'], q: 'lc', kk: [], cl: [3, 9], mu: [.03, .08, .12, .16, 0, .1], dlg: 1, gh: 1,
    open: { c: '19:8 17:4', a: '15:6 12:6' }, ph: [{ c: '17:3 15:2 14:2 12:3 r:2', a: '15:3 14:3 12:3 10:3' }, { c: '19:2 17:2 15:2 14:3 12:3', a: '14:3 12:3 10:3 7:3' }], vow: ['o', 'a'], ret: 16 }),
  Q('MOUSSEM', 124, 38, 'hij', 'OUVERTURE 4 bd e3|COUCHES 16 bdl e5|FETE 16 bdlhm e8|RUPTURE 4 b ! e1|FETE2 16 bdlhm e9|RETOUR 8 bdl e5|@1', 'g:gmb v:mal rep:cho gh:gha', {
    cell: ['0 . 0 x 0 1 0 . 4 0 . 1', '0 . 0 x 0 1 4 . 5 4 1 0'], q: 'ter', kk: [0, 6], cl: [3, 9], mu: [.08, .14, .2, 0, .24, .1], ops: ['nbr', 'add', 'shift', 'mute'], gh: 1,
    ph: [{ c: '20:3 19:2 17:2 16:3 13:2', a: '17:3 16:3 13:3 12:3' }, { c: '19:3 20:3 22:3 20:3', a: '16:3 13:3 12:6' }], vow: ['a', 'o'], ret: 16 }),
];
PIECES.forEach(P => { P.x.cell = [].concat(P.x.cell) });

// ---------------------------------------------------------------------------------------------
G.style({
  id: 'GNAWA', fam: 'MONDE', bpm: 100, div: 3, swing: 0, groove: 'droit', kit: 'gnawa', pump: 0, human: true, autoFx: false,
  mix: { rv: .24, fb: .1, trim: 2.6, dl: .75 },
  transition: { piece: 'filtre', style: 'fondu' },
  ens: { g: ['gmb'], ng: ['ngo'], v: ['mal'], rep: ['cho'], gh: ['gha'], air: ['ven'] },
  layers: { g: 'b', ng: 'm', gh: 'm', v: 'l', rep: 'h', air: 't' },
  prio: { g: 3, v: 2, rep: 2, gh: 2, ng: 1, air: 0 },
  lead: 'v',
  voices: GN_VOICES,
  pieces: PIECES,

  init(k, P) {
    const x = P.x, st = { x, cells: x.cell.map(gnCell), cur: [], mask: null, reg: false, ornN: x.ornGrow ? 0 : (x.orn || []).length, shift: 0, cs: 0, fi: 0, lag: 6, lagI: 0, qrot: 0,
      hist: {}, hushBar: -9, callNext: false, cry: false, lastBrk: false, last: {} };
    st.th = gnCopy(st.cells); st.ph = x.ph.map(f => ({ c: gnPhr(f.c), a: gnPhr(f.a) })); st.open = x.open ? { c: gnPhr(x.open.c), a: gnPhr(x.open.a) } : null;
    st.mask = Array(12).fill(1); return st;
  },
  section(k, st) {
    if (st.lastBrk) { st.cells = gnCopy(st.th); st.ornN = st.x.ornGrow ? 0 : st.ornN; st.shift = 0; st.mask.fill(1); st.reg = false; st.cry = true }    // après une rupture : retour au thème
    st.lastBrk = !!k.sec.brk;
  },
  bar(k, st) {
    const x = st.x, b = k.bar, e = k.sec.e;
    // retour au thème à intervalle fixe
    if (b > 0 && b % (x.ret || 16) == 0) { st.cells = gnCopy(st.th); st.mask.fill(1); st.reg = false; st.shift = 0 }
    // mutation de la cellule
    if (!k.hold && !k.sec.brk) {
      const mu = ((x.mu && x.mu[Math.min(k.sec.i, x.mu.length - 1)]) ?? .06 + .2 * e) * (.7 + .6 * k.M.drift);
      if (k.chance(mu)) gnMut(k, st);
    }
    // procédés propres
    if (!k.hold) {
      if (x.ornGrow && b % 4 == 0 && st.ornN < x.orn.length) st.ornN++;
      if (x.drift && b % 8 == 0 && b > 0) st.shift = (st.shift + 1) % 4;
      if (x.cd && b % 8 == 0 && b > 0) st.cs = (st.cs + 1) % (x.cd + 1);
      if (x.qrot && b % 4 == 0 && b > 0) st.qrot = (st.qrot + 1) % 4;
      if (x.canon && b % 8 == 0 && b > 0) { st.lagI = (st.lagI + 1) % 4; st.lag = [6, 5, 4, 3][st.lagI] }
      if (x.strip && b % 4 == 0 && b > 0) {
        const alive = []; for (let p = 1; p < 12; p++) if (st.mask[p] && st.cells.some(c => c[p])) alive.push(p);
        const gone = []; for (let p = 1; p < 12; p++) if (!st.mask[p] && st.cells.some(c => c[p])) gone.push(p);
        if (!st.reg) { if (alive.length > 2) st.mask[k.pick(alive)] = 0; else st.reg = true }
        else { if (gone.length) st.mask[k.pick(gone)] = 1; else st.reg = false }
      }
      // la litanie change lentement de formule, et revient souvent au thème
      if (b > 0 && b % 4 == 0 && st.ph.length > 1 && k.chance(.5)) st.fi = st.fi && k.chance(.45) ? 0 : (st.fi + 1) % st.ph.length;
      // de loin en loin : une mesure où il ne reste que le guembri
      if (b % 8 == 7 && k.sec.e > .5 && k.chance(.1)) st.hushBar = b + 1;
    }
    // mesure courante : cellule + masque + dérive
    const c = st.cells[b % st.cells.length]; st.cur = c.map(n => n && Object.assign({}, n));
    for (let p = 1; p < 12; p++) if (!st.mask[p]) st.cur[p] = null;
    if (x.drift) { const p = x.drift.p; if (st.cur[p] && st.shift) { const n = st.cur[p], q = (p + st.shift) % 12; if (!st.cur[q] && q) { st.cur[q] = n; st.cur[p] = null } } }
  },
  step(k, st) {
    const x = st.x, s = k.s, t = k.t, M = k.M, e = M.energy, sd = k.sd, spb = k.spb, abs = k.bar * spb + s, hush = k.bar == st.hushBar;
    const strong = s % 3 == 0, a = s == 0 ? 1 : strong ? .85 : .62, hum = (k.rnd() - .5) * .014;
    // --- guembri
    const n = st.cur[s];
    if (n && !(k.sec.brk && s % 6)) {
      const m = k.key + (n.m ?? 0), o = { d: sd * 2.6, pan: -.12, long: 1 + .5 * M.stroke };
      if (n.x) o.mute = true; if (n.to != null) { o.to = k.key + n.to; o.gt = sd * .9 }
      if (st.last.g != null && !n.x && n.m != null && Math.abs(m - st.last.g) <= 4 && k.chance(.18)) o.from = st.last.g;   // un petit glissé qui arrive
      k.note('g', t + hum, m, (n.x ? .11 : .19) * (.55 + .45 * a) * (.85 + .3 * k.rnd()), o);
      if (!n.x) { st.last.g = m; st.hist[abs] = m }
    }
    // ornements : une note de passage juste avant le temps, qui reste dans la gamme
    if (x.orn) for (let i = 0; i < st.ornN; i++) { const [p, dir] = x.orn[i]; if (s == p && st.cur[p] && st.cur[p].m != null && !k.sec.brk) k.note('g', t - sd * .38, gnNb(k.scale, k.key + st.cur[p].m, dir) , .1, { d: sd, pan: -.1, long: .6 }) }
    delete st.hist[abs - 40];
    // canon : le ngoni rejoue le guembri une octave plus haut, avec un retard qui se décale
    if (x.canon) { const h = st.hist[abs - st.lag]; if (h != null) k.note('ng', t, h + 12, .1 * (.6 + .4 * a), { d: sd * 1.5, pan: .35 }) }
    // --- qraqeb, mains, tbel (couche d)
    if (k.lay('d') && !hush) {
      const pan = s % 2 ? .28 : -.28;
      let v = 0, ty = 'hat';
      if (x.q == 'ter') { v = strong ? .55 : s % 3 == 1 ? .2 : .32; if (e < .4) v = strong ? .45 : 0; else if (s % 3 == 1 && !k.chance(.75)) v = 0 }
      else if (x.q == 'lc') { v = strong ? .5 : s % 3 == 2 ? .22 : 0; if (e < .3) v = strong && s % 6 == 0 ? .4 : 0 }
      else { const kk = x.q == 'e7' ? 7 : x.q == 'e5' ? 5 : 4, rot = st.qrot; const on = ((((s - rot) % 12) + 12) % 12) * kk % 12 < kk; v = on ? (strong ? .5 : .3) : strong && e > .3 ? .18 : 0; if (e < .3 && !strong) v = 0 }
      if (v && (s == 11 || s == 5) && e > .6 && k.chance(.2)) ty = 'ohat';
      if (v) k.drum(ty, t + hum * .3, 2.8 * v * (.8 + .4 * k.rnd()) * (.7 + .5 * e), { kit: 'gnawa', pan });
      if (x.cl && x.cl.includes(s) && e > .45 && k.chance(.9)) k.drum('clap', t, .45 * (.6 + .5 * e), { kit: 'gnawa' });
      if (x.kk && x.kk.includes(s) && (e > .5 || M.dance > .35)) k.drum('kick', t, .7 * (.7 + .4 * e), { kit: 'gnawa' });
    }
    // --- chant (une mesure d'appel, une mesure de réponse)
    if (s == 0 && !hush) {
      const call = k.bar % 2 == 0, F = (st.open && k.sec.i == 0) ? st.open : st.ph[st.fi % st.ph.length], vow = x.vow || ['a', 'o'];
      if (st.cry) { st.cry = false; if (x.gh) gnPlay(k, st, 'gh', F.c.map(q => ({ m: 12 + (q.m % 12), at: 0, len: 12 })).slice(0, 1), 'r', 1.2); else gnPlay(k, st, 'v', [{ m: 19, at: 0, len: 12 }], vow[0], 1) }
      if (st.callNext) { st.callNext = false; if (k.voice(2, sd * 6)) gnVoc(k, t, k.key + 19, .22, { d: sd * 6, vow: 'a', gl: .15 }, 'mal') }
      if (call) { gnPlay(k, st, 'v', F.c, vow[0], 1); if (x.gh) gnPlay(k, st, 'gh', F.c, 'r', 1, 12) }
      else { gnPlay(k, st, 'rep', F.a, vow[1], .8); if (x.dlg && k.chance(.6)) gnPlay(k, st, 'v', F.a, vow[1], .7, -12) }
    }
    if (s == 0 && k.bar % 2 == 0 && k.lay('t')) k.note('air', t, k.key + 24, .045 * (.6 + .6 * M.space), { d: sd * 24, prio: 0 });
  },
  vary(k, st, amt) { if (k.hold) return; gnMut(k, st); if (amt > .4 && st.x.qrot) st.qrot = (st.qrot + 1) % 4 },
  fill(k, st) {
    for (let j = 0; j < 6; j++) k.drum('hat', k.t + (6 + j) * k.sd, .22 + .08 * j, { kit: 'gnawa', pan: j % 2 ? .28 : -.28 });
    k.drum('clap', k.t + 11 * k.sd, .3, { kit: 'gnawa' });
  },
  gesture(k, st, ev) {
    if (ev.type == 'hit') { st.callNext = true; return false }          // une tape : l'appel du maâlem à la mesure suivante
    if (ev.type == 'tap3') { st.fi = 0; return true }                   // trois coups : retour au thème du chant
    return false;
  },
  free(k, st, why) { },
});

// Joue une phrase chantée : glissé depuis la note précédente, voyelle, décalage de degrés (st.cs), trilles de ghaita.
function gnPlay(k, st, role, ph, vow, vel, oct) {
  const x = st.x, t0 = k.t, sd = k.sd, e = k.M.energy; let prev = null;
  for (const n of ph) {
    let m = n.m; for (let i = 0; i < st.cs; i++) m = gnNb(k.scale, m, 1);
    m += k.key + (oct || 0);
    const t = t0 + n.at * sd, d = n.len * sd * .96, o = { d, vow, pan: role == 'v' ? -.15 : role == 'rep' ? .25 : .1, rk: 2, gl: x.gl };
    if (prev != null && Math.abs(m - prev) <= 5) o.from = prev;
    if (role == 'gh' && n.len >= 2 && e > .6 && k.chance(.5)) {      // la ghaita fait une courte course
      const u = gnNb(k.scale, m, 1);
      k.note('gh', t, m, .14 * vel, Object.assign({}, o, { d: sd * .9 })); k.note('gh', t + sd, u, .12 * vel, Object.assign({}, o, { d: sd * .9, from: m })); if (n.len >= 3) k.note('gh', t + 2 * sd, m, .14 * vel, Object.assign({}, o, { d: d - 2 * sd }));
    } else {
      const v = role == 'v' ? .2 : role == 'rep' ? .15 : .14;
      k.note(role, t, m, v * vel * (.85 + .3 * k.rnd()), o);
      if (role == 'rep' && x.th3) k.note(role, t, gnNb(k.scale, gnNb(k.scale, m, 1), 1), v * vel * .7, Object.assign({}, o, { pan: -.1, nr: true }));
    }
    prev = m;
  }
}
})();
