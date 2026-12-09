(function () {
'use strict';
const G = (typeof window != 'undefined' ? window : globalThis).GALET;
if (!G || !G.style) { console.error('brume.js : charger moteur.js avant ce fichier'); return }
const Q = G.Q, MODEN = G.MODEN;
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

// =============================================================================================
// VOIX. Trois constructeurs : modal (corps qui sonnent : cordes pincées, lames, cloches), nappe (tenues), chant (archet, souffle).
// Signature commune (k, t, midi, vel, o) ; o.d durée, o.a attaque, o.pan, o.rv, o.dl.
// =============================================================================================
// modal : somme de partiels sinusoïdaux qui meurent chacun à leur vitesse. p = [rapport, amplitude, facteur de durée].
function modal(sp) {
  return (k, t, m, v, o) => {
    const c = k.bus.ctx, f = mtof(m), g = c.createGain(), dm = Math.pow(2, (60 - m) / 30), atk = sp.atk || .003;
    const dec = Math.min(sp.dec * cl(dm, .45, 1.7), o.d ? Math.max(.3, o.d * 1.6) : 9), br = cl(.35 + v * 5 + k.M.bright * .5, .2, 1.4);
    g.gain.value = 1;
    if (sp.trem) { const l = c.createOscillator(), lg = c.createGain(); g.gain.value = .75; l.frequency.value = sp.trem; lg.gain.value = .25; l.connect(lg); lg.connect(g.gain); l.start(t); l.stop(t + dec + .2) }
    sp.p.forEach(([r, a, dd], j) => {
      if (f * r > 15000) return;
      const n = sp.det && j < 2 ? 2 : 1;
      for (let q = 0; q < n; q++) {
        const x = c.createOscillator(), pg = c.createGain(), fr = f * r; x.frequency.value = fr; if (n > 1) x.detune.value = q ? 4 : -3;
        if (sp.dip && j < 2) { x.frequency.setValueAtTime(fr * (1 + sp.dip), t); x.frequency.exponentialRampToValueAtTime(fr, t + .07) }
        const amp = v * a * Math.pow(br, j * .8) * (sp.gain || 1) / n, de = dec * (dd || 1);
        pg.gain.setValueAtTime(0, t); pg.gain.linearRampToValueAtTime(amp, t + atk); pg.gain.exponentialRampToValueAtTime(.0001, t + atk + de);
        x.connect(pg); pg.connect(g); x.start(t); x.stop(t + atk + de + .05);
      }
    });
    if (sp.click) { const s = c.createBufferSource(), b = c.createBiquadFilter(), cg = c.createGain(); s.buffer = k.bus.noise(); b.type = 'bandpass'; b.frequency.value = Math.min(9000, f * 4); b.Q.value = 1.2;
      cg.gain.setValueAtTime(v * sp.click * .6, t); cg.gain.exponentialRampToValueAtTime(.0001, t + .02); s.connect(b); b.connect(cg); cg.connect(g); s.start(t, k.rnd() * .5); s.stop(t + .03) }
    k.route(g, o.pan || 0, o.rv ?? .5, o.dl ?? 0);
  };
}
// mise en forme commune : passe-bas, ou bande de formants (voyelles)
function shape(c, k, mix, sp) {
  if (sp.form) { const sum = c.createGain(); sp.form.forEach(([ff, q, gg]) => { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = ff; b.Q.value = q; const bg = c.createGain(); bg.gain.value = gg; mix.connect(b); b.connect(bg); bg.connect(sum) }); return sum }
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(16000, (sp.cut || 3000) + k.M.bright * (sp.br || 0)); lp.Q.value = sp.q || .6; mix.connect(lp); return lp;
}
// nappe : plusieurs oscillateurs désaccordés, attaque et relâche lentes
function nappe(sp) {
  return (k, t, m, v, o) => {
    const c = k.bus.ctx, f = mtof(m), d = o.d || 3, g = c.createGain(), mix = c.createGain(), a = o.a ?? Math.min(d * .45, sp.atk), end = t + d + sp.rel + .3;
    let lg = null; if (sp.vib) { const l = c.createOscillator(); lg = c.createGain(); l.frequency.value = 5.2; lg.gain.value = sp.vib; l.connect(lg); l.start(t); l.stop(end) }
    for (const [ty, det, mul, am] of sp.o) { const x = c.createOscillator(), ag = c.createGain(); x.type = ty; x.frequency.value = f * mul; x.detune.value = det; ag.gain.value = am ?? 1;
      if (lg) lg.connect(x.detune); x.connect(ag); ag.connect(mix); x.start(t); x.stop(end) }
    shape(c, k, mix, sp).connect(g);
    const V = v * (sp.gain || 1); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(V, t + a); g.gain.setValueAtTime(V, t + Math.max(a, d)); g.gain.setTargetAtTime(0, t + Math.max(a, d), sp.rel / 3);
    k.route(g, o.pan || 0, o.rv ?? .65, o.dl ?? 0);
  };
}
// chant : un souffle ou un archet, attaque douce, vibrato qui arrive, glissé d'attaque facultatif
function chant(sp) {
  return (k, t, m, v, o) => {
    const c = k.bus.ctx, f = mtof(m), d = o.d || 2, g = c.createGain(), mix = c.createGain(), end = t + d + .45;
    const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = sp.vr || 5.3; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(sp.vd || 10, t + Math.min(d * .7, .9)); l.connect(lg); l.start(t); l.stop(end);
    for (const [ty, det, mul, am] of sp.o) { const x = c.createOscillator(), ag = c.createGain(); x.type = ty; x.detune.value = det; ag.gain.value = am ?? 1;
      const fr = f * mul; if (sp.sl) { x.frequency.setValueAtTime(fr * Math.pow(2, -sp.sl / 12), t); x.frequency.exponentialRampToValueAtTime(fr, t + .22) } else x.frequency.value = fr;
      lg.connect(x.detune); x.connect(ag); ag.connect(mix); x.start(t); x.stop(end) }
    shape(c, k, mix, sp).connect(g);
    if (sp.nas) { const b = c.createBiquadFilter(), bg = c.createGain(); b.type = 'bandpass'; b.frequency.value = sp.nf || 1300; b.Q.value = 2; bg.gain.value = sp.nas; mix.connect(b); b.connect(bg); bg.connect(g) }
    if (sp.bn) { const s = c.createBufferSource(), b = c.createBiquadFilter(), bg = c.createGain(); s.buffer = k.bus.noise(); s.loop = true; b.type = 'bandpass'; b.frequency.value = Math.min(9000, f * (sp.bf || 3)); b.Q.value = 1.4; bg.gain.value = sp.bn;
      s.connect(b); b.connect(bg); bg.connect(g); s.start(t, k.rnd() * .5); s.stop(end) }
    const a = sp.atk, V = v * (sp.gain || 1); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(V, t + a); g.gain.setValueAtTime(V * .9, t + Math.max(a, d - .05)); g.gain.linearRampToValueAtTime(0, t + d + (sp.rel || .3));
    k.route(g, o.pan || 0, o.rv ?? .6, o.dl ?? 0);
  };
}
const harm = (n, s, a0 = 1) => Array.from({ length: n }, (_, i) => [i + 1, a0 * Math.pow(s, i), Math.pow(.72, i)]);
const VOICES = {
  // cordes pincées
  harpe:    modal({ p: harm(6, .55), dec: 2.6, click: .35 }),
  clarsach: modal({ p: [[1, 1, 1], [2, .6, .75], [3, .42, .55], [4, .28, .4], [5, .18, .3], [6, .12, .22], [7, .08, .16]], dec: 2.1, click: .45 }),
  koto:     modal({ p: [[1, 1, 1], [2, .55, .6], [3, .38, .4], [4.02, .26, .3], [6.1, .12, .2]], dec: 1.7, dip: .012, click: .8 }),
  guzheng:  modal({ p: [[1, 1, 1], [2, .5, .7], [3, .34, .5], [4.02, .22, .35], [5.1, .12, .25]], dec: 2.6, dip: .02, click: .6 }),
  kora:     modal({ p: [[1, 1, 1], [2, .6, .6], [3, .4, .45], [4.01, .25, .3], [5.02, .15, .22]], dec: 1.5, click: .5, det: 1 }),
  guitare:  modal({ p: [[1, 1, 1], [2, .55, .7], [3, .35, .5], [4, .2, .4], [5, .1, .3]], dec: 1.4, click: .6 }),
  oud:      modal({ p: [[1, 1, 1], [2, .7, .8], [3, .5, .6], [4, .35, .5], [5, .25, .4]], dec: 1.2, dip: .005, click: .9 }),
  pizz:     modal({ p: [[1, 1, 1], [2, .5, .5], [3, .25, .3]], dec: .5, click: .4 }),
  santour:  modal({ p: [[1, 1, 1], [2, .5, .8], [3, .4, .6], [4, .3, .45], [5.1, .18, .3]], dec: 2.3, click: 1, det: 1 }),
  cymbalum: modal({ p: [[1, 1, 1], [2, .6, .7], [3, .45, .5], [4.03, .3, .4], [5.1, .2, .3]], dec: 1.8, click: 1.1, det: 1 }),
  // lames et cloches
  kalimba:  modal({ p: [[1, 1, 1], [5.4, .28, .15], [10.7, .08, .08]], dec: 1.6, click: .2 }),
  boite:    modal({ p: [[1, 1, 1], [4.1, .5, .2], [9.2, .2, .1]], dec: .95 }),
  glock:    modal({ p: [[1, 1, 1], [2.76, .5, .5], [5.4, .3, .3], [8.93, .15, .15]], dec: 3.5, click: .3 }),
  celesta:  modal({ p: [[1, 1, 1], [4, .45, .35], [6.9, .2, .2], [10, .1, .1]], dec: 2.4, atk: .004 }),
  crotales: modal({ p: [[1, .8, 1], [2.76, .9, .7], [5.4, .6, .5], [8.9, .4, .3]], dec: 5, click: .2 }),
  vibra:    modal({ p: [[1, 1, 1], [4, .4, .25], [10, .12, .1]], dec: 3.8, trem: 4.5 }),
  marimba:  modal({ p: [[1, 1, 1], [4, .25, .1], [9.9, .08, .04]], dec: .95, click: .4 }),
  handpan:  modal({ p: [[1, 1, 1], [2, .55, .7], [3, .25, .4]], dec: 3, dip: .006, atk: .006 }),
  steelpan: modal({ p: [[1, 1, 1], [2, .6, .7], [3, .35, .5], [4, .2, .35]], dec: 1.7, click: .3, atk: .004 }),
  cloches:  modal({ p: [[.5, .5, 1.2], [1, 1, 1], [1.19, .7, .8], [1.56, .4, .6], [2, .5, .5], [2.51, .3, .35], [3.01, .2, .25]], dec: 5.5, click: .15 }),
  pianoF:   modal({ p: [[1, 1, 1], [2.002, .6, .6], [3.006, .35, .4], [4.012, .2, .3], [5.02, .1, .2], [6.03, .07, .15]], dec: 3, click: .6, atk: .004 }),
  // nappes
  cordes:   nappe({ o: [['sawtooth', -9, 1], ['sawtooth', 9, 1], ['sawtooth', 0, 1, .6]], cut: 700, br: 1500, atk: 1.6, rel: 1.5, gain: .55 }),
  choeur:   nappe({ o: [['sawtooth', -6, 1], ['sawtooth', 6, 1]], form: [[650, 6, 1], [1100, 7, .7], [2600, 8, .3]], atk: 1.4, rel: 1.6, vib: 7, gain: 1.3 }),
  verre:    nappe({ o: [['sine', -3, 1], ['sine', 3, 1], ['sine', 0, 2, .4], ['sine', 0, 3, .25], ['sine', 2, 4, .12]], cut: 5000, br: 3000, atk: 1.8, rel: 2.2, gain: .8 }),
  orgue:    nappe({ o: [['sine', 0, 1], ['sine', 0, 2, .6], ['sine', 0, 3, .3], ['sine', 0, 4, .2]], cut: 3500, br: 1500, atk: .5, rel: .7, gain: .7 }),
  ondes:    nappe({ o: [['sine', 0, 1], ['sine', 0, 2, .3]], cut: 4000, br: 2000, atk: 1, rel: 1.2, vib: 14, gain: 1 }),
  harmonium: nappe({ o: [['sawtooth', -4, 1], ['square', 4, 1, .6]], cut: 1400, br: 800, atk: .3, rel: .6, gain: .5 }),
  accordeon: nappe({ o: [['sawtooth', -14, 1], ['sawtooth', 0, 1], ['square', 14, 1, .5]], cut: 2200, br: 900, atk: .25, rel: .5, gain: .4 }),
  clarbasse: nappe({ o: [['square', 0, 1], ['triangle', 0, 1, .5]], cut: 900, br: 600, atk: .5, rel: .8, gain: .8 }),
  // chants (invité)
  violoncelle: chant({ o: [['sawtooth', -5, 1], ['sawtooth', 5, 1], ['sine', 0, .5, .5]], cut: 1500, br: 1400, atk: .22, vd: 12, rel: .35, gain: .55 }),
  violon:   chant({ o: [['sawtooth', -6, 1], ['sawtooth', 6, 1]], cut: 2800, br: 1500, atk: .15, vd: 14, rel: .3, gain: .45 }),
  erhu:     chant({ o: [['sawtooth', -4, 1], ['sawtooth', 4, 1]], cut: 2500, br: 1000, nas: .5, nf: 1400, sl: .8, atk: .1, vd: 22, vr: 6, rel: .25, gain: .45 }),
  duduk:    chant({ o: [['sawtooth', 0, 1], ['square', 0, 1, .6]], cut: 1500, br: 600, nas: .7, nf: 1100, bn: .12, bf: 3, atk: .12, vd: 8, rel: .25, gain: .5 }),
  ney:      chant({ o: [['sine', 0, 1], ['triangle', 0, 1, .2]], cut: 5000, bn: .35, bf: 3, sl: .3, atk: .15, vd: 10, rel: .3, gain: 1 }),
  shakuhachi: chant({ o: [['sine', 0, 1], ['sine', 0, 2, .12]], cut: 6000, bn: .45, bf: 2.5, sl: .7, atk: .18, vd: 10, rel: .4, gain: 1 }),
  flalto:   chant({ o: [['sine', 0, 1], ['triangle', 0, 1, .3]], cut: 5000, bn: .22, bf: 3, atk: .1, vd: 9, rel: .3, gain: 1 }),
  cor:      chant({ o: [['sawtooth', 0, 1], ['sawtooth', 4, 1]], cut: 650, br: 900, atk: .2, vd: 5, rel: .3, gain: .55 }),
  voix:     chant({ o: [['sawtooth', -4, 1], ['sawtooth', 4, 1]], form: [[700, 6, 1], [1150, 7, .6], [2700, 8, .25]], atk: .15, vd: 16, rel: .35, gain: 1.1 }),
};

// =============================================================================================
// COMPOSITION. Chaque pièce = quatre boucles de longueurs premières + une loi + une nappe + un thème + une conjonction.
// =============================================================================================
const nt = (k, st, d, o = 0) => { const sc = st.sc, n = sc.length; return k.key + 12 * (o + Math.floor(d / n)) + sc[((d % n) + n) % n] };
const SC = n => MODEN[n] || MODEN.aeo;

// --- les lois : bar (début de mesure), gate (laisse jouer ?), post (après une note jouée), pan, shift ---
const LAW = {
  // MARÉE : les longueurs des boucles respirent, lentement ; la mer est la nappe qui avance et recule
  maree: {
    bar(k, st) { if (k.hold) return; const A = (st.x.ta ?? 1) * (.4 + .6 * k.sec.e);
      st.loops.forEach((lp, i) => { const s = Math.sin(2 * Math.PI * (k.bar / (st.x.tp || 20) + i / 4)); lp.len = Math.max(2, lp.base + Math.round(A * s)) }) },
  },
  // JARDIN : presque rien ; un plafond de notes par mesure ; des mesures de silence ; le vide se peuple puis se vide
  wabi: {
    bar(k, st) { st.cnt = 0; st.cap = Math.round(.5 + 4.5 * k.sec.e * (.7 + .6 * k.M.density)); st.rest = k.sec.e < .35 && k.chance(.4) },
    gate(k, st, i, c) { return !st.rest && st.cnt < st.cap && c.r < st.gate * .7 ? 1 : 0 },
    post(k, st) { st.cnt++ },
  },
  // GLACE : une boucle ne joue que si les autres se taisent ; le reflet revient trois pas plus tard, une octave plus haut ; au dégel, tout se superpose
  glace: {
    rot: true,
    gate(k, st, i, c) { return (st.played && st.secI < st.x.melt) || c.r >= st.gate ? 0 : 1 },
    post(k, st, i, lp, c, m, vel, t) { if (st.secI >= 1 && k.chance(.7)) k.note('b', t + 3 * st.rt * k.sd, m + 12, vel * .4, { d: 2, pan: -lp.pan, rv: .8, nr: true }) },
  },
  // PLUIE : les boucles deviennent des gouttes ; l'averse, c'est la densité ; l'éclaircie rend la mélodie
  pluie: {
    gate(k, st) { return k.rnd() < st.gate * .55 ? .4 + k.rnd() * .6 : 0 },
    pan: (k) => (k.rnd() - .5) * 1.6,
    post(k, st, i, lp, c, m, vel, t) { if (k.chance(.18 * st.gate)) k.note('b', t + .09, m + 12, vel * .5, { d: .5, pan: (k.rnd() - .5) * 1.6, rv: .5, nr: true }) },
  },
  // ÉTOILES : elles s'allument une à une (table act par section), chacune joue une note à la fois, très longue
  etoiles: {
    gate(k, st, i, c, tk, lp) { return i < (st.x.act[st.secI] ?? 4) && (lp.busy || 0) <= k.t && c.r < st.gate * .6 ? 1 : 0 },
    post(k, st, i, lp, c, m, vel, t) { lp.busy = t + 3.2 },
  },
  // SABLE : un bourdon, des grains de sable qui déplacent une cellule d'un degré, un mirage (écho décalé), le mode qui glisse de section en section
  sable: {
    bar(k, st) { if (k.hold) return; const mm = st.x.mods && st.x.mods[st.secI]; if (mm) st.sc = mm;
      if (k.bar % 4 == 3) { const lp = st.loops[(k.rnd() * 4) | 0], c = lp.cells[(k.rnd() * lp.len) | 0]; if (!c.cj && !c.sig) c.d = cl(c.d + (k.chance(.5) ? 1 : -1), 0, 9) } },
    post(k, st, i, lp, c, m, vel, t) { if (st.secI >= 2 && k.chance(.3)) k.note('b', t + 3 * st.rt * k.sd, m, vel * .3, { d: 2, pan: -lp.pan, rv: .8, dl: .5, nr: true }) },
  },
  // OISEAUX : un appel appelle une réponse ; les réponses se multiplient (dialogue puis polyphonie) ; des mesures de silence entre les chants
  oiseaux: {
    bar(k, st) { st.quiet = k.chance(Math.max(.04, .16 - .03 * st.secI)) },
    gate(k, st, i, c) { return !st.quiet && c.r < st.gate ? 1 : 0 },
    post(k, st, i, lp, c, m, vel, t) { if (k.chance(.12 + .1 * st.secI)) { const j = (i + 1) % 4; k.note(st.loops[j].role, t + k.pick([1, 2, 3]) * st.rt * k.sd, m + k.pick([-2, 0, 2, 4, 7]), vel * .7, { d: 1.2, pan: -lp.pan, rv: .5, nr: true }) } },
  },
  // NEF : peu de notes dans une longue résonance ; le registre monte de la nef aux vitraux, puis redescend à la crypte
  nef: {
    bar(k, st) { st.climb = st.x.climb[st.secI] ?? 0 },
  },
  // CELLULE : la même cellule lue par quatre boucles de longueurs différentes ; elle passe de l'une à l'autre, de plus en plus ornée
  cellule: {
    bar(k, st) { st.who = st.secI % 4; if (k.hold) return;
      if (k.bar % 4 == 3) { const j = (k.rnd() * st.cell.length) | 0; st.cell[j] = cl(st.cell[j] + k.pick([-1, 1]), 0, 9); st.loops.forEach(lp => lp.cells.forEach((c, q) => { if (!c.cj && !c.sig) c.d = st.cell[q % st.cell.length] })) } },
    gate(k, st, i, c) { return c.r < st.gate ? (i == st.who ? 1 : .45) : 0 },
    post(k, st, i, lp, c, m, vel, t) { if (k.chance(Math.min(.6, .1 * st.secI))) k.note(lp.role, t - .11, m - 2, vel * .5, { d: .4, pan: lp.pan, rv: .4, nr: true }) },
  },
  // HOULE : balancement ternaire ; la houle enfle sur 8 mesures, la tempête la creuse, l'accalmie la calme
  houle: {
    bar(k, st) { const sw = st.x.sw?.[st.secI] ?? .3; st.amp = 1 - sw + sw * (.5 + .5 * Math.sin(2 * Math.PI * k.bar / 8)) },
    gate(k, st, i, c, tk) { const a = [1, .45, .65, .95, .45, .65][tk % 6]; return c.r < st.gate * (.55 + .6 * a) ? a * (st.amp ?? 1) : 0 },
  },
};

const PIECES = [
  // Q(nom, tempo, tonique MIDI, mode, forme, instruments, réglages x, thème « degré:pas … »)
  // x : lens longueurs des boucles, oct octaves, rt pas par note, dn densité, law loi, pal degrés permis, nd durée des notes (s), pb mesures par accord de nappe,
  //     dro bourdon (degrés), cj:false = pas de conjonction, cjd degrés de la conjonction, + réglages propres à la loi
  Q('BRUME DE MER', 84, 50, 'dor',
    'AUBE 8 hm e2 c0|MAREE 12 mh e4 c0,0,3,3|PLEINE 16 mbht e7 c0,3,4,5|CONJONCTION 4 mbhtl a e9 c0|SOLO 12 mbhl e6 c5,4|RETOUR 8 hm e3 c0|@1',
    'a:harpe/koto/celesta b:glock/crotales/kalimba c:pianoF/pizz pad:cordes/verre inv:violoncelle/shakuhachi',
    { lens: [5, 7, 11, 13], oct: [12, 24, 12, 0], law: 'maree', ta: 1, tp: 20, rt: 2, dn: 1.25, pal: [0, 1, 2, 3, 4, 5, 7], pb: 2, rv: .55 },
    '4:4 2:4 4:6 3:2 2:8'),
  Q('JARDIN SEC', 96, 48, 'pmaj',
    'GRAINE 6 m e1 c0|POUSSE 12 mb e3 c0,2|FLEUR 16 mbth e8 c0,2,3,1|CONJONCTION 4 mbhtl a e9 c0|RACINE 8 mh e2 c0,1|SILENCE 4 m e0 c0|@0',
    'a:koto/guzheng/kalimba b:kalimba/boite c:guzheng/kora pad:verre/ondes inv:shakuhachi',
    { lens: [3, 5, 7, 11], oct: [12, 24, 0, 12], law: 'wabi', rt: 4, dn: 1, pal: [0, 1, 2, 3, 4], pb: 4, rv: .45, nd: 1.6 },
    '0:6 2:6 4:4 3:8 r:8'),
  Q('LAC GELE', 72, 45, 'aeo',
    'GLACE 8 hm e2 c0|REFLET 16 mbh e4 c0,5|FONTE 16 mbhtl e6 c0,5,3,4|DEGEL 8 mbhl a e9 c0|RETOUR 8 hm e2 c0|@1',
    'a:celesta/glock b:crotales/glock c:pianoF pad:orgue/verre inv:shakuhachi',
    { lens: [7, 11, 13, 17], oct: [12, 24, 12, 0], law: 'glace', melt: 2, rt: 2, dn: 1.3, pal: [0, 2, 4, 5, 6, 7], pb: 4, rv: .7, nd: 1.8 },
    '0:4 4:4 3:4 2:6 0:10'),
  Q('PLUIE FINE', 88, 52, 'aeo',
    'GOUTTES 8 tm e2 c0|AVERSE 16 mbt e6 c0,3|ORAGE 8 mbtl e9 c0,5,3,5|ECLAIRCIE 16 mbth e5 c3,4,0,0|BRUINE 8 tm e2 c0|@1',
    'a:pianoF/celesta b:boite/glock c:harpe pad:choeur/verre inv:voix/shakuhachi',
    { lens: [5, 7, 9, 11], oct: [12, 24, 12, 0], law: 'pluie', rt: 2, dn: 1.2, pal: [0, 1, 2, 3, 4, 5, 6], pb: 4, rv: .5, nd: .5, cj: false },
    '4:3 2:3 0:6 r:4 2:3 3:3 4:10'),
  Q('NUIT CLAIRE', 66, 47, 'lyd',
    'OBSCURITE 6 h e1 c0|UNE 8 hm e2 c0|DEUX 8 hmt e3 c0,1|VOUTE 12 hmtb e5 c0,1,4,0|CONJONCTION 4 hmtbl a e9 c0|ASTRES 12 hmtb e6 c1,0|AUBE 8 hm e2 c0|@1',
    'a:vibra/glock b:glock/crotales c:handpan pad:ondes/verre inv:ondes/shakuhachi',
    { lens: [5, 7, 11, 13], oct: [12, 24, 24, 0], law: 'etoiles', act: [0, 1, 2, 3, 4, 3, 1], rt: 4, dn: 1.3, pal: [0, 1, 2, 4, 5], pb: 4, rv: .7, nd: 3.4 },
    '0:8 4:8 2:8 3:8'),
  Q('DESERT', 92, 50, 'hij',
    'SABLE 8 bm e2|DUNES 16 mbh e5 c0,1|MIRAGE 16 mbhl e7 c0,1,0,-1|OASIS 4 mbhtl a e9 c0|VENT 12 mbh e4 c0,-1|NUIT 8 bh e2 c0|@1',
    'a:oud/santour b:santour/kalimba c:kora pad:harmonium/accordeon inv:duduk/ney',
    { lens: [5, 7, 11, 13], oct: [12, 24, 12, 0], law: 'sable', rt: 2, dn: 1.2, pal: [0, 1, 2, 3, 4, 5], pb: 4, rv: .5, dro: [0, 4],
      mods: [MODEN.hij, MODEN.hij, MODEN.phr, MODEN.phr, MODEN.aeo, MODEN.aeo] },
    '0:4 1:2 2:2 3:6 2:2 1:2 0:8'),
  Q('FORET', 80, 50, 'dor',
    'MOUSSE 8 hm e2 c0|SOUS-BOIS 16 mbh e4 c0,3|CLAIRIERE 16 mbthl e7 c3,4,0,5|CONJONCTION 4 mbhtl a e9 c0|CANOPEE 12 mbth e6 c5,4|AUBE 8 hm e2 c0|@1',
    'a:guitare/kalimba b:kalimba/boite c:pizz/guitare pad:cordes/clarbasse inv:flalto/duduk',
    { lens: [3, 7, 11, 13], oct: [12, 24, 12, 0], law: 'oiseaux', rt: 2, dn: 1.3, pal: [0, 1, 2, 3, 4, 5], pb: 2, rv: .45, nd: .9 },
    '4:2 5:2 4:4 2:4 0:4 r:4'),
  Q('CATHEDRALE', 60, 45, 'aeo',
    'NEF 8 hb e2 c0,0,5,5|VITRAUX 12 hmb e4 c0,0,5,5,3,3|CHOEUR 12 hmbtl e7 c0,5,3,4|CONJONCTION 4 hmbtl a e9 c0|ANGELUS 12 hmbt e5 c5,3|CRYPTE 8 hb e2 c0|@1',
    'a:clarsach/cloches b:cloches/crotales c:pianoF pad:choeur/orgue inv:voix/cor',
    { lens: [7, 11, 13, 19], oct: [12, 12, 24, 0], law: 'nef', rt: 8, dn: 1.2, pal: [0, 2, 4, 5, 7], pb: 4, rv: .85, nd: 4, dro: [0, 4], climb: [0, 0, 12, 12, 24, 12, 0] },
    '0:8 2:8 4:8 3:8'),
  Q('ORIENT', 100, 50, 'pmin',
    'THE 4 m e1 c0|SOIE 16 mb e4 c0,3|PAGODE 16 mbth e6 c0,3,2,4|CONJONCTION 4 mbhtl a e9 c0|JADE 12 mbhl e7 c0,3|BRUME 8 mh e2 c0|@1',
    'a:guzheng/koto b:kalimba/santour c:koto/guzheng pad:verre/ondes inv:erhu/duduk',
    { lens: [4, 5, 7, 9], oct: [12, 24, 12, 0], law: 'cellule', rt: 2, dn: 1.2, pal: [0, 1, 2, 3, 4], pb: 4, rv: .45, nd: 1.2 },
    '0:4 2:4 3:4 4:6 3:2 2:4 0:8'),
  Object.assign(Q('PORT', 76, 53, 'mix',
    'QUAI 8 bm e3 c0|HOULE 16 mbh e5 c0,0,6,6|LARGE 16 mbhtl e7 c0,6,4,3|CONJONCTION 4 mbhtl a e9 c0|TEMPETE 8 mbhtl e8 c0,6|ACCALMIE 12 bh e2 c0|@1',
    'a:cymbalum/steelpan b:steelpan/handpan c:marimba pad:accordeon/harmonium inv:violon/clarbasse',
    { lens: [5, 7, 11, 13], oct: [12, 24, 12, 0], law: 'houle', rt: 2, dn: 1.25, pal: [0, 1, 2, 4, 5, 6], pb: 2, rv: .5, nd: 1, sw: [.1, .3, .4, .2, .6, .15] },
    '4:3 5:3 4:6 2:6 0:3 r:3 2:3 4:6'), { div: 3 }),
];

const ROLES = ['a', 'b', 'a', 'c'];

// transformation du thème (Aurora) : 0 original, 1 inversion, 2 réponse une tierce plus haut, 3 augmentation
function themeFor(th, cyc) {
  const c = cyc % 4; if (!th.length) return [];
  const d0 = th[0].d;
  return th.map(n => c == 1 ? { d: 2 * d0 - n.d, at: n.at, len: n.len } : c == 2 ? { d: n.d + 2, at: n.at, len: n.len } : c == 3 ? { d: n.d, at: n.at * 2, len: n.len * 2 } : n);
}

const BRUME = {
  id: 'BRUME', fam: 'AMBIANT', bpm: 84, div: 4, swing: 0, kit: 'aucun',
  mix: { rv: .5, fb: .25, trim: 3.2, dl: .75 },
  transition: { piece: 'fondu', style: 'fondu' },
  ens: { a: ['harpe'], b: ['glock'], c: ['pianoF'], pad: ['cordes'], inv: ['violoncelle'], dro: ['orgue'] },
  layers: { a: 'm', b: 't', c: 'b', pad: 'h', inv: 'l', dro: 'b' },
  prio: { a: 2, b: 1, c: 2, inv: 2, pad: 1, dro: 1 },
  lead: 'inv', autoFx: false, waitForDancer: false,
  voices: VOICES,
  map: { bright: { light: .35, yInv: .5, stroke: .3, energy: .05 }, energy: { dance: 0, strokeFast: 0 }, density: { motion: 0, strokeFast: 0 } },
  pieces: PIECES,

  init(k, P) {
    const x = P.x, F = G.parseForm(P.f), st = { x, law: x.law, sc: SC(P.mo), rt: x.rt || 2, n: 0, loops: [], off: [], secI: 0, climb: 0, who: 0, gate: .5, cnt: 0, cap: 9, played: 0, lastChord: -1,
      cyc: 0, th: k.theme, cur: [], thBar: 0, sig: null, restore: null, F, droT: -99, conj: false, pre: false };
    const pal = x.pal || [0, 2, 4], cell0 = Array.from({ length: 5 }, () => k.pick(pal)), spb = 4 * (P.div || 4);
    const tl = Math.max(0, ...k.theme.map(n => n.at + n.len)); st.ti = Math.max(4, 2 * Math.ceil(tl / spb));
    st.cell = cell0;
    x.lens.forEach((len, i) => {
      const cells = Array.from({ length: len + 6 }, (_, q) => ({ d: x.law == 'cellule' ? cell0[q % cell0.length] : k.pick(pal), r: k.rnd(), age: 0 }));
      st.loops.push({ len, base: len, cells, oct: (x.oct || [12, 24, 12, 0])[i], role: ROLES[i], pan: (i % 2 ? .55 : -.55) * (.8 + .2 * k.rnd()), busy: 0 }); st.off.push(0);
    });
    return st;
  },

  section(k, st) { st.secI = k.sec.i },

  bar(k, st) {
    const L = LAW[st.law] || {}, sec = k.sec, spb = k.spb;
    st.secI = sec.i;
    const nx = st.F.secs[sec.i + 1] || st.F.secs[st.F.loop];
    st.pre = st.x.cj !== false && !!nx && nx.air && sec.bi == sec.b - 1;
    st.gate = cl((st.x.dn || 1) * (.1 + .9 * sec.e) * (.7 + .6 * k.M.density) * (st.pre ? .25 : 1));
    if (L.bar) L.bar(k, st);
    // les cellules recalées pour la conjonction retrouvent leur place à la mesure suivante
    if (st.restore) { st.restore.forEach(r => { r.lp.cells[0] = r.c }); st.restore = null }
    if (st.sig && k.bar > st.sig.until) { const s = st.sig; s.lp.cells[s.i] = s.c; st.sig = null }
    // CONJONCTION : les boucles sont recalées sur le même temps et tombent ensemble sur un accord
    st.conj = false;
    if (st.x.cj !== false && sec.air && sec.bi == 0) {
      st.conj = true; const tk0 = Math.ceil(st.n / st.rt), tones = st.x.cjd || [0, 4, 2, 7]; st.restore = [];
      st.loops.forEach((lp, i) => { st.off[i] = tk0; st.restore.push({ lp, c: lp.cells[0] }); lp.cells[0] = { d: tones[i % tones.length], r: 0, age: 0, cj: true } });
    }
    // nappe : triade tenue, renouvelée quand l'harmonie change ou toutes les pb mesures
    if (k.bar % (st.x.pb || 2) == 0 || k.chord != st.lastChord) {
      const dur = (st.x.pb || 2) * spb * k.sd * 1.05, ch = k.chord, fat = k.M.tension > .35 || sec.e > .7;
      [0, 2, 4].concat(fat ? [7] : []).forEach((q, j) => k.note('pad', k.t + j * .05, nt(k, st, ch + q, -1), (st.conj ? .05 : st.pre ? .04 : .032) * (j == 3 ? .6 : 1), { d: dur, pan: (j - 1) * .35, a: st.pre ? dur * .8 : undefined, rv: .7 }));
      st.lastChord = ch;
    }
    // bourdon
    if (st.x.dro && k.bar - st.droT >= 8) { st.droT = k.bar; st.x.dro.forEach((q, j) => k.note('dro', k.t, nt(k, st, q, -2), .03, { d: 8 * spb * k.sd, rv: .5, pan: j ? .3 : -.3, nr: true })) }
    // thème : joué par l'invité, transformé à chaque retour
    if (st.th.length && k.bar % st.ti == 0) { st.cur = themeFor(st.th, st.cyc++); st.thBar = k.bar }
  },

  step(k, st) {
    const n = st.n++, L = LAW[st.law] || {}, sd = k.sd, t = k.t;
    // thème (couche l)
    if (st.cur.length && k.lay('l')) { const pos = (k.bar - st.thBar) * k.spb + k.s;
      for (const q of st.cur) if (q.at == pos) k.note('inv', t, nt(k, st, q.d, 1), .075, { d: q.len * sd * .96, pan: .1, rv: .6, prio: 2 }) }
    if (n % st.rt) return;
    const tk = n / st.rt, N = st.loops.length, nd = st.x.nd || st.rt * sd * 3;
    st.played = 0;
    for (let q = 0; q < N; q++) {
      const i = (q + (L.rot ? tk : 0)) % N, lp = st.loops[i];
      const pos = (((tk - st.off[i]) % lp.len) + lp.len) % lp.len, c = lp.cells[pos];
      const w = L.gate ? L.gate(k, st, i, c, tk, lp, pos) : (c.r < st.gate ? 1 : 0);
      if (!w) continue;
      const m = nt(k, st, c.d + k.chord, (lp.oct + st.climb) / 12), cj = c.cj && st.conj;
      const vel = (c.sig ? .11 : .09) * (1 - .12 * i) * (cj ? 1.5 : 1) * w * (.85 + .3 * k.rnd());
      const pan = L.pan ? L.pan(k, st, i) : lp.pan * (.6 + .6 * k.M.space);
      const ok = k.note(c.sig ? 'b' : lp.role, t, m, vel, { d: nd, pan, rv: cl(.3 + .5 * k.M.space, 0, 1) * (st.x.rv ? st.x.rv / .5 : 1) * .8, dl: i == 1 ? .22 : 0, prio: cj ? 3 : undefined });
      if (ok) { c.age++; st.played++; if (L.post) L.post(k, st, i, lp, c, m, vel, t) }
    }
  },

  // une cellule n'est mutée qu'après avoir été jouée plusieurs fois (Berlinan), et d'un pas conjoint
  vary(k, st, amt) {
    if (k.hold) return; const lp = k.pick(st.loops), q = (k.rnd() * lp.len) | 0, c = lp.cells[q]; if (!c || c.age < 2 || c.cj || c.sig) return;
    c.d = cl(c.d + k.pick([-1, 1, 1, 2]), 0, 9); c.age = 0; if (amt > .4) c.r = k.rnd();
  },
  // tape : une cloche « signée » entre dans une boucle pendant huit mesures, puis s'efface
  gesture(k, st, ev) {
    if ((ev.type == 'hit' || ev.type == 'tap3') && !k.hold && !st.sig) {
      const lp = k.pick(st.loops), i = (k.rnd() * lp.len) | 0, c = lp.cells[i], d = k.pick([0, 2, 4, 7]);
      if (c.cj) return true;
      st.sig = { lp, i, c, until: k.bar + 8 }; lp.cells[i] = { d, r: 0, age: 0, sig: true };
      k.note('b', k.t + .02, nt(k, st, d + k.chord, (lp.oct + 12) / 12), .11, { d: 3, pan: lp.pan, rv: .7 });
      return true;
    }
    return ev.type == 'bounce';
  },
};
G.style(BRUME);
})();
