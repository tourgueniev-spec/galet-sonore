(function () {
const { Q } = GALET;
const dubDesks = new WeakMap(); // une table par bus de sortie (le moteur donne un bus par style)

// ---------- outils ----------
const dubCl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const dubMtof = m => 440 * Math.pow(2, (m - 69) / 12);
function dubEnv(g, t, a, v, d) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d) }
// "deg:durée deg:durée | …" (durées en pas, r = silence) → [{s, d, l}] sur toute la longueur
function dubSeq(str) { const out = []; let s = 0; for (const tok of str.replace(/\|/g, ' ').split(/\s+/).filter(Boolean)) { const [d, l] = tok.split(':'); if (d != 'r') out.push({ s, d: +d, l: +l }); s += +l } out.len = s; return out }

// ---------- la table de mixage dub ----------
// pistes → (fader, coupe) → duck (kick) → filtre DJ (passe-bas puis passe-haut) → sortie
// envois : écho à bande ping-pong (saturé, pleurage, se dissout) et ressort (réverbe à ressort synthétisée)
function dubDesk(k) {
  const B = k.bus, c = B.ctx; let D = dubDesks.get(B.out); if (D) return D;
  D = { c, strips: {} };
  const out = c.createGain(); out.gain.value = .8; const lim = c.createDynamicsCompressor(); lim.threshold.value = -8; lim.knee.value = 4; lim.ratio.value = 10; lim.attack.value = .003; lim.release.value = .12; out.connect(lim); lim.connect(B.out);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 20000; lp.Q.value = 1.1;
  const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 18; hp.Q.value = 1.1;
  lp.connect(hp); hp.connect(out); D.lp = lp; D.hp = hp; D.main = lp;
  // musique (tout sauf kick et basse) passe par un duck commandé par le kick
  D.duck = c.createGain(); D.duck.connect(lp);
  D.bduck = c.createGain(); D.bduck.connect(lp); // la basse pompe un peu aussi
  // --- écho à bande ping-pong ---
  const eIn = c.createGain(), dL = c.createDelay(4), dR = c.createDelay(4), hpE = c.createBiquadFilter(), lpE = c.createBiquadFilter(), bpL = c.createBiquadFilter(), bpR = c.createBiquadFilter();
  hpE.type = 'highpass'; hpE.frequency.value = 220; lpE.type = 'lowpass'; lpE.frequency.value = 3200;
  for (const b of [bpL, bpR]) { b.type = 'lowpass'; b.frequency.value = 2600; b.Q.value = .5 }
  const sat = c.createWaveShaper(); { const n = 2048, cv = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; cv[i] = Math.tanh(1.6 * x) / Math.tanh(1.6) } sat.curve = cv }
  const fbLR = c.createGain(), fbRL = c.createGain(), pL = c.createStereoPanner(), pR = c.createStereoPanner(), eRet = c.createGain();
  pL.pan.value = -.55; pR.pan.value = .55; fbLR.gain.value = fbRL.gain.value = .5; eRet.gain.value = .9;
  D.eGate = c.createGain(); // fermé = « dub hold » (l'écho ne reçoit plus rien et tourne sur lui-même)
  eIn.connect(D.eGate); D.eGate.connect(hpE); hpE.connect(lpE); lpE.connect(dL);
  dL.connect(sat); sat.connect(bpL); bpL.connect(pL); bpL.connect(fbLR); fbLR.connect(dR);
  dR.connect(bpR); bpR.connect(pR); bpR.connect(fbRL); fbRL.connect(dL);
  pL.connect(eRet); pR.connect(eRet); eRet.connect(D.duck);
  // pleurage et scintillement de la bande
  Object.assign(D, { eIn, dL, dR, fbLR, fbRL, lpE, bpL, bpR, eRet });
  // --- ressort : réponse synthétisée (gazouillis dispersifs qui reviennent toutes les ~33 ms + queue) ---
  const sIn = c.createGain(), sHp = c.createBiquadFilter(), conv = c.createConvolver(), sRet = c.createGain();
  sHp.type = 'highpass'; sHp.frequency.value = 350; sRet.gain.value = .55;
  { const sr = c.sampleRate, len = Math.floor(sr * 2.6), ir = c.createBuffer(2, len, sr); let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch), per = (ch ? .0371 : .0329) * sr, cl = Math.floor(.028 * sr);
      let lp1 = 0; for (let i = 0; i < len; i++) { const x = i / sr; lp1 += .25 * (r() - lp1); d[i] = lp1 * .18 * Math.exp(-x * 2.1) }
      for (let n = 0, at = Math.floor(.004 * sr); at + cl < len; n++, at += Math.floor(per * (1 + .03 * r()))) {
        const amp = Math.pow(.83, n) * (n % 2 ? -1 : 1); let ph = 0;
        for (let j = 0; j < cl; j++) { const u = j / cl, f = 4200 * Math.pow(.07, u); ph += 2 * Math.PI * f / sr; d[at + j] += amp * Math.sin(ph) * Math.sin(Math.PI * u) * .5 } } }
    conv.buffer = ir }
  sIn.connect(sHp); sHp.connect(conv); conv.connect(sRet); sRet.connect(D.duck);
  D.sIn = sIn; D.sRet = sRet;
  // un peu d'écho part dans le ressort (le son des studios jamaïcains)
  { const g = c.createGain(); g.gain.value = .18; eRet.connect(g); g.connect(sIn) }
  // un peu de grande réverbe commune
  if (B.revIn) { const g = c.createGain(); g.gain.value = .12; eRet.connect(g); g.connect(B.revIn) }
  // --- pistes ---
  // nom : [vers (duck|bduck|main), fader, envoi écho, envoi ressort]
  const ST = { kick: ['main', 1, 0, 0], snare: ['duck', .9, .12, .35], hats: ['duck', 1.15, .05, .02], perc: ['duck', .8, .35, .25],
    bass: ['bduck', 1, 0, 0], skank: ['duck', 1.1, .3, .22], organ: ['duck', .85, .08, .1], lead: ['duck', .95, .3, .12],
    siren: ['duck', .55, .7, .15], pings: ['duck', .6, .6, .05], noise: ['duck', .5, .25, 0] };
  for (const n in ST) { const [to, f, e, s] = ST[n], i = c.createGain(), fd = c.createGain(), dr = c.createGain(), se = c.createGain(), ss = c.createGain();
    fd.gain.value = f; se.gain.value = e; ss.gain.value = s; i.connect(fd); fd.connect(dr); dr.connect(to == 'main' ? lp : D[to]);
    fd.connect(se); se.connect(eIn); fd.connect(ss); ss.connect(sIn);
    D.strips[n] = { in: i, fader: fd, dry: dr, se, ss, f0: f, e0: e, s0: s } }
  // souffle de bande et craquements (une boucle de bruit filtrée)
  { const sr = c.sampleRate, b = c.createBuffer(1, sr * 2, sr), d = b.getChannelData(0); let s = 3;
    const r = () => ((s = (s * 48271) % 2147483647) / 2147483647);
    for (let i = 0; i < d.length; i++) d[i] = (r() * 2 - 1) * .3 + (r() < .0009 ? (r() * 2 - 1) * 3 : 0);
    D.hissBuf = b; D.hissF = c.createBiquadFilter(); D.hissF.type = 'bandpass'; D.hissF.frequency.value = 3800; D.hissF.Q.value = .35;
    D.hiss = c.createGain(); D.hiss.gain.value = 0; D.hissF.connect(D.hiss); D.hiss.connect(D.strips.noise.in) }
  D.nbuf = (() => { const sr = c.sampleRate, b = c.createBuffer(1, sr, sr), d = b.getChannelData(0); let s = 11; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823.5 - 1 } return b })();
  dubDesks.set(B.out, D); return D
}
// sources qui tournent en continu (pleurage de la bande, souffle) : démarrées par init, arrêtées par free (pas de fuite quand on quitte le style)
function dubRun(D, t) { const c = D.c, L = [];
  for (const [f, a] of [[.42, .0022], [5.7, .00025]]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.value = a; o.connect(g); g.connect(D.dL.delayTime); g.connect(D.dR.delayTime); o.start(t); L.push(o) }
  const src = c.createBufferSource(); src.buffer = D.hissBuf; src.loop = true; src.connect(D.hissF); src.start(t); L.push(src); return L }
// envoi d'un nœud vers une piste (avec panoramique)
function dubTo(D, n, node, pan = 0) { const p = D.c.createStereoPanner(); p.pan.value = dubCl(pan, -1, 1); node.connect(p); p.connect(D.strips[n].in) }
function dubNoise(D, t, n, type, f, q, v, a, d, pan = 0) {
  const c = D.c, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = D.nbuf; fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  dubEnv(g, t, a, v, d); s.connect(fl); fl.connect(g); dubTo(D, n, g, pan); s.start(t, (t * 7.3) % .8); s.stop(t + a + d + .05) }

// ---------- batterie dub ----------
const dubDrum = {
  // kick rond accordé sur la tonique (40 à 62 Hz), clic léger ; pompe la musique
  kick(D, t, v, f, x = {}) {
    const c = D.c, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f * 3.2, t); o.frequency.exponentialRampToValueAtTime(f, t + .055);
    dubEnv(g, t, .003, v, x.d || .5); o.connect(g); dubTo(D, 'kick', g); o.start(t); o.stop(t + (x.d || .5) + .05);
    dubNoise(D, t, 'kick', 'highpass', 3000, .7, v * .12, .001, .008);
    const dq = x.duck ?? .55; for (const [gn, k] of [[D.duck.gain, 1], [D.bduck.gain, .35]]) { gn.cancelScheduledValues(t); gn.setValueAtTime(1, t); gn.linearRampToValueAtTime(1 - dq * k, t + .012); gn.setTargetAtTime(1, t + .04, .07) } },
  // rimshot (cross-stick) : deux tons brefs + clic, très envoyé dans le ressort
  rim(D, t, v, pan = .1) { const c = D.c; for (const [f, a] of [[1720, .5], [810, .35]]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f; dubEnv(g, t, .001, v * a, .035); o.connect(g); dubTo(D, 'snare', g, pan); o.start(t); o.stop(t + .06) }
    dubNoise(D, t, 'snare', 'bandpass', 2600, 2, v * .7, .001, .025, pan) },
  // caisse claire « dub » : corps + timbre, longue dans le ressort
  snare(D, t, v, pan = .05, tone = 190) { const c = D.c, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(tone * 1.6, t); o.frequency.exponentialRampToValueAtTime(tone, t + .03);
    dubEnv(g, t, .001, v * .55, .11); o.connect(g); dubTo(D, 'snare', g, pan); o.start(t); o.stop(t + .15);
    dubNoise(D, t, 'snare', 'highpass', 1500, .7, v * .8, .001, .16, pan); dubNoise(D, t, 'snare', 'bandpass', 4200, 1, v * .3, .001, .05, pan) },
  hat(D, t, v, pan = .3, open = 0) { dubNoise(D, t, 'hats', 'highpass', open ? 6800 : 8200, .8, v, .001, open ? .22 : .028, pan) },
  shaker(D, t, v, pan = -.25) { dubNoise(D, t, 'hats', 'bandpass', 6200, 1.2, v, .012, .045, pan) },
  // tom électronique des années 80 (syndrum) : sinus qui plonge
  syn(D, t, v, f = 220, pan = 0) { const c = D.c, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f * 1.9, t); o.frequency.exponentialRampToValueAtTime(f * .55, t + .35);
    dubEnv(g, t, .002, v, .38); o.connect(g); dubTo(D, 'perc', g, pan); o.start(t); o.stop(t + .45) },
  // tir laser (sweep très rapide), classique du dub numérique
  zap(D, t, v, pan = 0) { const c = D.c, o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.setValueAtTime(2600, t); o.frequency.exponentialRampToValueAtTime(140, t + .18);
    dubEnv(g, t, .001, v * .5, .18); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3000; o.connect(f); f.connect(g); dubTo(D, 'perc', g, pan); o.start(t); o.stop(t + .22) },
  // nyabinghi : fundeh (tambour aigu) et gros tambour
  fundeh(D, t, v, pan = -.2) { const c = D.c, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(330, t); o.frequency.exponentialRampToValueAtTime(240, t + .08);
    dubEnv(g, t, .001, v, .16); o.connect(g); dubTo(D, 'perc', g, pan); o.start(t); o.stop(t + .2); dubNoise(D, t, 'perc', 'bandpass', 1200, 1.5, v * .4, .001, .03, pan) },
};

// ---------- voix (instruments du dub) ----------
// toutes : (k, t, m, v, o) ; o.d = durée (s), o.ch = notes de l'accord, o.pan
const dubV = {
  // basse : sinus + triangle filtré, légère saturation, glissé depuis la note précédente ; o.wob = wobble
  bass(k, t, m, v, o) {
    const D = dubDesk(k), c = D.c, f = dubMtof(m), d = o.d || .3, a = c.createOscillator(), b = c.createOscillator(), fl = c.createBiquadFilter(), sh = c.createWaveShaper(), g = c.createGain(), mx = c.createGain();
    a.frequency.setValueAtTime(o.from ? dubMtof(o.from) : f, t); if (o.from) a.frequency.exponentialRampToValueAtTime(f, t + .045);
    b.type = o.wob ? 'sawtooth' : 'triangle'; b.frequency.setValueAtTime(a.frequency.value, t); if (o.from) b.frequency.exponentialRampToValueAtTime(f, t + .045);
    fl.type = 'lowpass'; fl.Q.value = o.wob ? 7 : .7; fl.frequency.value = o.wob ? 200 : 520 + (o.br || 0) * 500;
    if (o.wob) { const l = c.createOscillator(), lg = c.createGain(); l.type = 'sine'; l.frequency.value = o.wob; lg.gain.value = 650; l.connect(lg); lg.connect(fl.frequency); l.start(t); l.stop(t + d + .1) }
    { const n = 1024, cv = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; cv[i] = Math.tanh(1.9 * x) } sh.curve = cv }
    mx.gain.value = o.wob ? .8 : .4; a.connect(sh); b.connect(fl); fl.connect(mx); mx.connect(sh); sh.connect(g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.setValueAtTime(v * .9, t + Math.max(.01, d - .04)); g.gain.linearRampToValueAtTime(0, t + d + .03);
    dubTo(D, 'bass', g); for (const x of [a, b]) { x.start(t); x.stop(t + d + .06) } },
  // guitare skank : accord étouffé, très court, coupé net
  skank(k, t, m, v, o) {
    const D = dubDesk(k), c = D.c; (o.ch || [m]).forEach((n, i) => { const tt = t + i * .006 * (o.up ? -1 : 1) + (o.up ? .018 : 0), f = dubMtof(n), x = c.createOscillator(), y = c.createOscillator(), bp = c.createBiquadFilter(), hp = c.createBiquadFilter(), g = c.createGain();
      x.type = 'sawtooth'; y.type = 'square'; x.frequency.value = f; y.frequency.value = f * 1.003; bp.type = 'bandpass'; bp.frequency.value = 1300 + (o.br || .5) * 1400; bp.Q.value = .9; hp.type = 'highpass'; hp.frequency.value = 380;
      dubEnv(g, tt, .002, v * .5, o.d || .085); x.connect(bp); y.connect(bp); bp.connect(hp); hp.connect(g); dubTo(D, 'skank', g, (o.pan || .15) + (i - 1) * .06); x.start(tt); y.start(tt); x.stop(tt + .2); y.stop(tt + .2) });
    dubNoise(D, t, 'skank', 'bandpass', 2400, 1.4, v * .35, .001, .02, o.pan || .15); },
  // orgue « bubble » : tirettes (16', 8', 5 1/3', 4') + clic de touche
  organ(k, t, m, v, o) {
    const D = dubDesk(k), c = D.c, d = o.d || .12; (o.ch || [m]).forEach(n => { const f = dubMtof(n), g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .3, t + .004); g.gain.setValueAtTime(v * .3, t + d); g.gain.linearRampToValueAtTime(0, t + d + .03);
      for (const [r, a] of [[.5, .5], [1, 1], [1.5, .55], [2, .45], [3, .18]]) { const x = c.createOscillator(), ga = c.createGain(); x.frequency.value = f * r; ga.gain.value = a * .35; x.connect(ga); ga.connect(g); x.start(t); x.stop(t + d + .05) }
      dubTo(D, 'organ', g, o.pan ?? -.2) }); dubNoise(D, t, 'organ', 'bandpass', 3500, 3, v * .08, .001, .006, -.2) },
  // accord de dub techno : deux scies désaccordées par note, filtre résonant qui s'ouvre et se referme
  stab(k, t, m, v, o) {
    const D = dubDesk(k), c = D.c, cut = 280 + (o.br ?? .5) * 2600, d = o.d || .22, soft = o.soft; (o.ch || [m]).forEach((n, i) => { for (const det of [-9, 9]) { const x = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain();
      x.type = 'sawtooth'; x.frequency.value = dubMtof(n); x.detune.value = det; fl.type = 'lowpass'; fl.Q.value = soft ? 1 : 4.5; fl.frequency.setValueAtTime(cut * (soft ? 1.2 : 2.4), t); fl.frequency.exponentialRampToValueAtTime(cut * .45, t + d * .7);
      if (soft) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .16, t + .03); g.gain.exponentialRampToValueAtTime(.0001, t + d) } else dubEnv(g, t, .002, v * .16, d);
      x.connect(fl); fl.connect(g); dubTo(D, 'skank', g, (i - 1.5) * .12); x.start(t); x.stop(t + d + .05) } }); },
  // piano électrique FM (dub techno de nuit)
  keys(k, t, m, v, o) {
    const D = dubDesk(k), c = D.c, d = o.d || .5; (o.ch || [m]).forEach((n, i) => { const f = dubMtof(n), car = c.createOscillator(), mo = c.createOscillator(), mg = c.createGain(), g = c.createGain();
      car.frequency.value = f; mo.frequency.value = f; mg.gain.setValueAtTime(f * (1.2 + (o.br || .5) * 2), t); mg.gain.exponentialRampToValueAtTime(f * .08, t + .4);
      mo.connect(mg); mg.connect(car.frequency); car.connect(g); dubEnv(g, t, .002, v * .22, d); dubTo(D, 'skank', g, (i - 1.5) * .15); car.start(t); mo.start(t); car.stop(t + d + .05); mo.stop(t + d + .05) }) },
  // mélodica : anche (onde riche) + formant + souffle, attaque glissée par en dessous
  melodica(k, t, m, v, o) {
    const D = dubDesk(k), c = D.c, f = dubMtof(m), d = o.d || .4, x = c.createOscillator(), y = c.createOscillator(), bp = c.createBiquadFilter(), lp = c.createBiquadFilter(), g = c.createGain();
    x.type = 'sawtooth'; y.type = 'square'; for (const z of [x, y]) { z.frequency.setValueAtTime(f * .97, t); z.frequency.exponentialRampToValueAtTime(f, t + .05) } y.detune.value = 7;
    const vb = c.createOscillator(), vg = c.createGain(); vb.frequency.value = 5.2; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(9, t + Math.min(d, .5)); vb.connect(vg); vg.connect(x.detune); vg.connect(y.detune);
    bp.type = 'peaking'; bp.frequency.value = 1250; bp.gain.value = 7; bp.Q.value = 1.4; lp.type = 'lowpass'; lp.frequency.value = 3600;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .2, t + .03); g.gain.setValueAtTime(v * .18, t + Math.max(.04, d - .05)); g.gain.linearRampToValueAtTime(0, t + d + .06);
    const yg = c.createGain(); yg.gain.value = .6; x.connect(bp); y.connect(yg); yg.connect(bp); bp.connect(lp); lp.connect(g); dubTo(D, 'lead', g, o.pan ?? -.1);
    for (const z of [x, y, vb]) { z.start(t); z.stop(t + d + .1) } dubNoise(D, t, 'lead', 'bandpass', f * 3, 2, v * .06, .02, Math.min(.15, d), o.pan ?? -.1); },
  // section de cuivres (trompette, sax ténor, trombone) : trois voix, filtre qui « claque » à l'attaque
  horns(k, t, m, v, o) {
    const D = dubDesk(k), c = D.c, d = o.d || .3; [[0, .9, .25], [-12, .7, -.25], [-5, .45, 0]].forEach(([iv, a, pan], i) => { const f = dubMtof(m + iv), x = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain();
      x.type = 'sawtooth'; x.frequency.setValueAtTime(f * .985, t); x.frequency.exponentialRampToValueAtTime(f, t + .04); x.detune.value = (i - 1) * 6;
      fl.type = 'lowpass'; fl.Q.value = 1.5; fl.frequency.setValueAtTime(700, t); fl.frequency.linearRampToValueAtTime(2400 + (o.br || .5) * 1800, t + .05); fl.frequency.setTargetAtTime(1500, t + .08, .15);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .13 * a, t + .025); g.gain.setValueAtTime(v * .11 * a, t + Math.max(.03, d - .04)); g.gain.linearRampToValueAtTime(0, t + d + .05);
      x.connect(fl); fl.connect(g); dubTo(D, 'lead', g, pan); x.start(t); x.stop(t + d + .1) }); },
  // sirène de sound system : oscillateur balayé par un LFO dont la vitesse monte
  siren(k, t, m, v, o) {
    const D = dubDesk(k), c = D.c, d = o.d || 1.5, x = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), g = c.createGain(), fl = c.createBiquadFilter();
    x.type = o.sq ? 'square' : 'triangle'; x.frequency.setValueAtTime(dubMtof(m), t); x.frequency.linearRampToValueAtTime(dubMtof(m) * (o.up || 1.5), t + d);
    l.type = o.lfo || 'square'; l.frequency.setValueAtTime(o.r0 || 3, t); l.frequency.exponentialRampToValueAtTime(o.r1 || 9, t + d); lg.gain.value = dubMtof(m) * .35; l.connect(lg); lg.connect(x.frequency);
    fl.type = 'lowpass'; fl.frequency.value = 2800; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .09, t + .05); g.gain.setValueAtTime(v * .09, t + d - .1); g.gain.linearRampToValueAtTime(0, t + d);
    x.connect(fl); fl.connect(g); dubTo(D, 'siren', g, o.pan || 0); x.start(t); l.start(t); x.stop(t + d + .05); l.stop(t + d + .05); },
  // petits « pings » FM sur des boucles de longueurs premières (dub techno)
  ping(k, t, m, v, o) {
    const D = dubDesk(k), c = D.c, f = dubMtof(m), car = c.createOscillator(), mo = c.createOscillator(), mg = c.createGain(), g = c.createGain();
    car.frequency.value = f; mo.frequency.value = f * (o.ratio || 3.5); mg.gain.setValueAtTime(f * 2, t); mg.gain.exponentialRampToValueAtTime(f * .05, t + .1);
    mo.connect(mg); mg.connect(car.frequency); car.connect(g); dubEnv(g, t, .001, v * .12, .16); dubTo(D, 'pings', g, o.pan || 0); car.start(t); mo.start(t); car.stop(t + .2); mo.stop(t + .2); },
  // nappe sombre (dub techno brumeux)
  pad(k, t, m, v, o) {
    const D = dubDesk(k), c = D.c, d = o.d || 4; (o.ch || [m]).forEach((n, i) => { const x = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain(); x.type = 'sawtooth'; x.frequency.value = dubMtof(n); x.detune.value = (i % 2 ? 1 : -1) * 7;
      fl.type = 'lowpass'; fl.frequency.value = 350 + (o.br || .5) * 900; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .05, t + d * .35); g.gain.linearRampToValueAtTime(0, t + d);
      x.connect(fl); fl.connect(g); dubTo(D, 'organ', g, (i - 1.5) * .3); x.start(t); x.stop(t + d + .05) }) },
};

// ---------- riddims (16 pas) ----------
// k: kick, sn: caisse/rim, h: charley fermé, o: charley ouvert, sh: shaker, sk: skank, org: bulle d'orgue
const DUB_RID = {
  onedrop:  { k: [8], rim: [8], h: [0, 2, 4, 6, 8, 10, 12, 14], gh: [3, 11, 15], o: [], sk: [4, 12], org: [6, 7, 14, 15], orgL: [2, 10] },
  rockers:  { k: [0, 8], rim: [], sn: [8], h: [0, 2, 4, 6, 8, 10, 12, 14], gh: [5, 13, 15], o: [14], sk: [4, 12], org: [6, 7, 14, 15], orgL: [2, 10] },
  steppers: { k: [0, 4, 8, 12], sn: [8], h: [], o: [2, 6, 10, 14], sh: [1, 3, 5, 7, 9, 11, 13, 15], gh: [15], sk: [2, 6, 10, 14], org: [3, 7, 11, 15], orgL: [] },
  four:     { k: [0, 4, 8, 12], sn: [], h: [], o: [2, 6, 10, 14], sh: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], gh: [], sk: [], org: [], orgL: [] },
  half:     { k: [0, 10], sn: [8], h: [0, 3, 6, 9, 12, 14], o: [], sh: [], gh: [7, 15], sk: [4, 12], org: [], orgL: [] },
  digi:     { k: [0, 8], sn: [12], rim: [4], h: [0, 2, 4, 6, 8, 10, 12, 14], gh: [], o: [6], sk: [4, 12], org: [2, 3, 10, 11], orgL: [] },
  binghi:   { k: [0], sn: [], rim: [], fun: [4, 12], fun2: [6, 7, 14], h: [], o: [], sh: [2, 6, 10, 14], gh: [], sk: [4, 12], org: [6, 14], orgL: [2, 10] },
};
// grooves de basse en dub techno (pas → degré 0)
const DUB_GROOVE = { off: 'r:2 0:2 r:2 0:2 r:2 0:2 r:2 0:2', drone: '0:16', dot: '0:3 r:3 0:2 r:2 0:3 r:3', roll: '0:2 r:1 0:1 r:2 0:2 r:2 0:2 r:1 4:1 0:2', quad: '0:4 r:4 0:4 r:4' };

// ---------- les 10 pièces ----------
// x : rid (riddim), bs (ligne de basse 2 mesures, degrés relatifs à l'accord), sk (instrument d'accord), vo (accord : degrés empilés),
//     org (orgue bubble), ld (chant : melodica | horns | none), si (sirène), pg (pings), dl (écho en temps), fb (retour d'écho), sp (ressort),
//     sw (swing), mv (activité de la table : 0..1), wob (wobble basse, Hz), hiss, kick (Hz conseillé = auto), eu (motif euclidien des accords dub techno)
const dubPieces = Q => [
  Q('RACINES', 76, 45, 'aeo',
    'INTRO 4 dbm c0|RIDDIM 16 dbmh c0,0,3,3|MELODICA 16 dbmhl c0,0,3,3 e6|DUB 8 db ! c0|VERSION 16 dbmht c0,0,3,4 e7|ECHO 4 ml ! c0|@1',
    '', { rid: 'onedrop', bs: 'r:2 0:2 r:2 0:1 2:1 4:3 r:1 3:2 2:2 | 0:4 r:2 -1:2 0:2 r:2 4:2 2:2', sk: 'skank', vo: [0, 2, 4], org: 1, ld: 'melodica', dl: .75, fb: .5, sp: .6, sw: .14, mv: .45, hiss: .5 },
    '7:2 r:2 4:2 5:2 7:6 5:2 | 4:4 2:2 4:2 0:8 | r:4 4:2 5:2 7:4 9:2 8:2 | 7:8 r:8'),
  Q('ROCKERS', 82, 50, 'dor',
    'INTRO 4 d|RIDDIM 16 dbm c0,0,-1,-1|CUIVRES 16 dbmhl c0,0,-1,-1 e7|DUB 8 dbt ! c0|CUIVRES 16 dbmhl c0,3,0,-1 e8|@1',
    '', { rid: 'rockers', bs: '0:3 0:1 r:2 4:2 r:2 3:2 2:2 0:2 | r:2 -2:2 -1:2 0:4 2:2 3:2 4:2', sk: 'skank', vo: [0, 2, 4], org: 1, ld: 'horns', dl: .5, fb: .45, sp: .5, sw: .1, mv: .5, hiss: .3 },
    'r:4 4:1 r:1 4:1 r:1 5:2 4:2 2:2 0:2 | r:16'),
  Q('STEPPERS', 142, 52, 'aeo',
    'INTRO 8 d e4|RIDDIM 16 db e6|SKANK 16 dbmh c0,0,-2,-2 e7|SIRENE 16 dbmht c0,0,-2,-2 e8|DUB 8 bt ! c0|MONTEE 4 dbt ^ c0|RIDDIM 16 dbmhl c0,0,-2,-2 e9|@2',
    '', { rid: 'steppers', bs: '0:2 0:2 0:2 7:2 0:2 0:2 4:2 3:2 | 0:2 0:2 0:2 7:2 2:2 2:2 3:2 4:2', sk: 'skank', vo: [0, 2, 4], org: 1, ld: 'horns', si: 1, dl: .75, fb: .55, sp: .35, sw: 0, mv: .6, hiss: .2 },
    '4:3 4:3 2:2 r:2 3:2 2:2 0:2 | 4:6 3:2 2:4 r:4'),
  Q('BETON', 122, 41, 'dor',
    'INTRO 8 dt c0|PULSE 16 dbm c0 e5|CHAMBRE 32 dbmt c0,0,0,0,3,3,3,3 e6|TROU 8 mt ! c0|PULSE 32 dbmt c0,0,-2,-2 e7|@1',
    '', { rid: 'four', bs: 'off', sk: 'stab', vo: [0, 2, 4, 6, 8], eu: [3, 16, 2], pg: 1, ld: 'none', dl: .75, fb: .62, sp: .15, sw: .04, mv: .35, hiss: .6 }),
  Q('BROUILLARD', 116, 43, 'aeo',
    'BRUME 8 ht c0 e2|PAS 16 dmht c0 e4|NUIT 32 dbmht c0,0,-2,-2 e5|VIDE 8 ht ! c0|NUIT 32 dbmht c0,0,-3,-2 e5|@1',
    '', { rid: 'four', bs: 'drone', sk: 'stab', soft: 1, vo: [0, 2, 4, 6], eu: [2, 16, 3], pad: 1, ld: 'none', dl: 1, fb: .58, sp: .3, sw: 0, mv: .3, hiss: 1, kickSparse: 1 }),
  Q('SCIENCE', 78, 48, 'aeo',
    'INTRO 4 dbt|RIDDIM 16 dbmt c0,0,-2,-2 e6|LABO 16 dbmt c0,0,-2,-2 e7|DUB 8 bt ! c0|LABO 16 dbmht c0,3,-2,-2 e7|@1',
    '', { rid: 'digi', bs: '0:6 r:2 3:2 2:2 0:2 r:2 | -2:4 r:4 -3:2 -2:2 0:4', sk: 'keys', vo: [0, 2, 4], org: 0, zap: 1, ld: 'none', dl: .5, fb: .6, sp: .7, sw: .08, mv: .85, hiss: .3 }),
  Q('SOUS-SOL', 140, 53, 'phr',
    'INTRO 8 dt e4|DROP 16 dbt e8|SKANK 16 dbmt c0,0,1,0 e8|TROU 8 mt ! c0|MONTEE 4 dt ^|DROP 16 dbmt c0,0,1,0 e9|@1',
    '', { rid: 'half', bs: '0:6 r:2 0:4 -2:4 | 0:6 r:2 3:2 2:2 0:4', wob: 1, sk: 'stab', vo: [0, 2, 4], si: 1, ld: 'none', dl: .75, fb: .6, sp: .3, sw: .06, mv: .5, hiss: .3 }),
  Q('ORIENT', 84, 43, 'hmin',
    'INTRO 4 dbh c0|RIDDIM 16 dbmh c0,0,3,4|MELODICA 16 dbmhl c0,0,3,4 e7|DUB 8 bh ! c0|MELODICA 16 dbmhlt c0,0,3,4 e7|@1',
    '', { rid: 'onedrop', bs: 'r:2 0:2 0:2 r:2 4:4 3:2 1:2 | 0:2 r:2 -1:2 0:6 r:4', sk: 'skank', vo: [0, 2, 4], org: 1, ld: 'melodica', dl: .75, fb: .5, sp: .55, sw: .12, mv: .4, hiss: .4 },
    '0:2 1:2 2:4 1:2 0:2 -1:4 | 0:12 r:4 | 4:2 5:2 6:4 5:2 4:2 2:4 | 1:6 0:2 r:8'),
  Q('NUIT', 124, 46, 'dor',
    'INTRO 8 dt c0|ROUTE 32 dbmt c0,0,0,0,-2,-2,-2,-2 e6|PHARES 16 dbmht c3,3,-2,-2 e7|TUNNEL 8 mt ! c0|ROUTE 32 dbmt c0,0,-2,-2 e7|@1',
    '', { rid: 'four', bs: 'dot', sk: 'keys', vo: [0, 2, 4, 6], eu: [5, 16, 1], pg: 1, pad: 1, ld: 'none', dl: 1.5, fb: .55, sp: .2, sw: .05, mv: .4, hiss: .4 }),
  Q('SOUND SYSTEM', 150, 50, 'phr',
    'INTRO 4 d e5|RIDDIM 16 dbm c0 e7|CUIVRES 16 dbmhl c0,0,1,1 e8|SIRENE 8 dbmt c0 e9|DUB 8 bt ! c0|MONTEE 4 dbt ^|CUIVRES 16 dbmhlt c0,0,1,-1 e9|@1',
    '', { rid: 'steppers', bs: '0:3 0:3 0:2 1:2 0:2 r:2 -2:2 | 0:3 0:3 0:2 3:2 1:2 0:2 r:2', sk: 'skank', vo: [0, 2, 4], org: 1, ld: 'horns', si: 1, dl: .75, fb: .55, sp: .4, sw: 0, mv: .75, hiss: .2 },
    '0:3 0:3 2:2 r:2 3:2 2:2 0:2 | 4:6 3:2 2:4 r:4'),
];

// ---------- la table qui joue toute seule : les « gestes » de l'ingénieur ----------
// chaque geste : durée en mesures, ce qu'il fait au début et à la fin
const DUB_MOVES = {
  // coupe la batterie (basse et accords seuls)
  dropD: { bars: [1, 2], on: (D, t) => dubFade(D, ['kick', 'snare', 'hats', 'perc'], 0, t), off: (D, t) => dubFade(D, ['kick', 'snare', 'hats', 'perc'], 1, t) },
  // coupe la basse, qui retombe sur le 1 suivant
  dropB: { bars: [1, 2], on: (D, t) => dubFade(D, ['bass'], 0, t), off: (D, t) => dubFade(D, ['bass'], 1, t) },
  // « drum & bass » : tout sauf batterie et basse disparaît
  db: { bars: [2, 4], on: (D, t) => dubFade(D, ['skank', 'organ', 'lead', 'pings'], 0, t), off: (D, t) => dubFade(D, ['skank', 'organ', 'lead', 'pings'], 1, t) },
  // l'accord ne sort plus que par l'écho
  wetSk: { bars: [1, 2], on: (D, t) => { dubSend(D, 'skank', 1.4, t); dubDry(D, 'skank', 0, t) }, off: (D, t) => { dubSend(D, 'skank', 1, t); dubDry(D, 'skank', 1, t) } },
  // la caisse part dans le ressort et l'écho
  wetSn: { bars: [1, 1], on: (D, t) => { dubSend(D, 'snare', 4, t); dubSpring(D, 'snare', 2, t) }, off: (D, t) => { dubSend(D, 'snare', 1, t); dubSpring(D, 'snare', 1, t) } },
  // l'écho s'emballe une mesure
  swell: { bars: [1, 1], on: (D, t, st) => { st.swell = 1 }, off: (D, t, st) => { st.swell = 0 } },
  // filtre passe-haut qui monte puis retombe sur le 1
  sweep: { bars: [2, 2], on: (D, t, st, k) => { st.hpMove = { t0: t, t1: t + k.sd * k.spb * 2 } }, off: (D, t, st) => { st.hpMove = null } },
  // tout s'arrête sur le dernier temps, et retombe sur le 1 (la « coupure » qui fait sauter la piste)
  stop: { bars: [1, 1], late: 1, on: () => {}, off: () => {} },
  siren: { bars: [1, 2], on: (D, t, st) => { st.sirenOn = 1 }, off: (D, t, st) => { st.sirenOn = 0 } },
};
function dubFade(D, names, v, t) { for (const n of names) { const g = D.strips[n].fader.gain; g.cancelScheduledValues(t); g.setTargetAtTime(D.strips[n].f0 * v, t, v ? .01 : .02) } }
function dubSend(D, n, mul, t) { const s = D.strips[n]; s.se.gain.cancelScheduledValues(t); s.se.gain.setTargetAtTime(Math.min(1.5, s.e0 * mul), t, .01) }
function dubSpring(D, n, mul, t) { const s = D.strips[n]; s.ss.gain.cancelScheduledValues(t); s.ss.gain.setTargetAtTime(Math.min(1.5, s.s0 * mul), t, .01) }
function dubDry(D, n, v, t) { const s = D.strips[n]; s.dry.gain.cancelScheduledValues(t); s.dry.gain.setTargetAtTime(v, t, .015) }
// le ressort qu'on secoue (le « crash » du ressort)
function dubCrash(D, t, v = 1) { const c = D.c, s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(); s.buffer = D.nbuf; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = .8;
  dubEnv(g, t, .001, v * 1.4, .09); s.connect(f); f.connect(g); g.connect(D.sIn); s.start(t); s.stop(t + .15) }

// ---------- le style ----------
GALET.style({
  id: 'DUB', fam: 'RYTHMES',
  bpm: 76, div: 4, swing: 0,
  mix: { rv: .12, fb: 0, trim: .8, dl: .75 },   // fb 0 : l'écho commun reste fermé, le style a le sien
  kit: 'aucun', autoFx: false,   // breaks et montées : gérés par la table dub
  transition: { piece: 'break', style: 'filtre' },
  ens: {}, layers: { bass: 'b', skank: 'm', stab: 'm', keys: 'm', organ: 'h', pad: 'h', melodica: 'l', horns: 'l', siren: 't', ping: 't' },
  prio: { bass: 3, skank: 2, stab: 2, keys: 2, organ: 1, pad: 1, melodica: 2, horns: 2, siren: 1, ping: 0 },
  voices: dubV,
  pieces: dubPieces(Q),
  map: { energy: { dance: .6 } },

  init(k, P) {
    const D = dubDesk(k), x = P.x, R = DUB_RID[x.rid] || DUB_RID.onedrop;
    const st = { D, x, R, bs: dubSeq(DUB_GROOVE[x.bs] || x.bs), th: P.air ? dubSeq(P.air) : null, prevB: null, mv: null, nextMv: 4, swell: 0, hpMove: null, sirenOn: 0,
      ghost: R.gh.filter(() => k.rnd() < .7), skDrop: [], plan: 'A', fillBar: false, throwNext: 0, thPass: 0, sirenAt: -1, rew: 0 };
    // motif euclidien des accords (dub techno) : k impulsions sur n pas, tourné de r
    if (x.eu) { const [n, len, r] = x.eu; st.eu = []; for (let i = 0; i < len; i++) if (((i + r) * n) % len < n) st.eu.push(i) }
    // pings : 3 boucles de 13, 17 et 23 croches, notes de l'accord
    if (x.pg) st.pg = [13, 17, 23].map(L => Array.from({ length: L }, () => k.rnd() < .28 ? k.pick([0, 2, 4, 6, 7]) : null));
    // réglage de la table pour la pièce
    const t = Math.max(k.t, D.busyUntil || 0); if (!D.run) D.run = dubRun(D, Math.max(k.t, D.c.currentTime));
    for (const n in D.strips) { const s = D.strips[n]; s.fader.gain.setTargetAtTime(s.f0, t, .05); s.dry.gain.setTargetAtTime(1, t, .05); s.se.gain.setTargetAtTime(s.e0, t, .05); s.ss.gain.setTargetAtTime(s.s0, t, .05) }
    dubSend(D, 'skank', x.soft ? 1.1 : x.sk == 'stab' ? 2.3 : x.sk == 'keys' ? 1.6 : 1, t); dubSpring(D, 'snare', (x.sp || .5) * 2.4, t);
    D.sRet.gain.setTargetAtTime(.25 + (x.sp || .5) * .6, t, .3); D.hiss.gain.setTargetAtTime(.012 * (x.hiss || 0), t, .5);
    D.eGate.gain.setTargetAtTime(1, t, .02);
    return st
  },

  section(k, st) {
    // break (!) : envoi massif dans l'écho + ressort qui claque
    if (k.sec.brk && !k.hold) { st.throwNext = 2; dubCrash(st.D, k.t, .7) }
  },

  bar(k, st) {
    const D = st.D, x = st.x, M = k.M, t = k.t, bp = k.bar % 4;
    // phrase A A A B : la 4e mesure est une variante (plus creuse ou plus chargée selon l'énergie)
    st.plan = bp == 3 ? (M.energy > .65 ? 'busy' : 'sparse') : 'A';
    // dernière mesure avant un retour de section : roulement + lancer
    st.fillBar = k.sec.bi == k.sec.b - 1 && !k.sec.brk;
    // fin d'un geste de table
    if (st.mv && k.bar >= st.mv.end) { DUB_MOVES[st.mv.k].off(D, t, st, k); st.mv = null; st.nextMv = k.bar + 1 + (k.rnd() * 3 | 0) }
    // nouveau geste : plus on danse / bouge, plus l'ingénieur s'active
    const act = (x.mv || .4) * (.4 + .7 * M.energy + .9 * (M.dance || 0) + .4 * M.drift);
    if (!k.hold && !st.mv && k.bar >= st.nextMv && !k.sec.brk && k.sec.bi > 0 && k.chance(act * .45)) {
      const opts = ['dropD', 'dropD', 'dropB', 'db', 'wetSk', 'wetSn', 'swell', 'sweep', 'stop'];
      if (x.si) opts.push('siren', 'siren'); if (x.rid == 'four') opts.push('wetSk', 'swell');
      const kk = k.pick(opts), mv = DUB_MOVES[kk], len = mv.bars[0] + (k.rnd() * (mv.bars[1] - mv.bars[0] + 1) | 0);
      st.mv = { k: kk, end: k.bar + len, t0: k.bar }; mv.on(D, t, st, k)
    }
    // petites variations dans la mesure (jamais en HOLD)
    if (!k.hold && k.chance(.15 + .4 * M.drift)) st.skDrop = (st.x.rid == 'four' ? (st.eu || []) : st.R.sk).filter(() => k.rnd() < .12 * (1 + M.drift));
    else st.skDrop = [];
    // l'écho : temps (en temps musicaux), retour (pièce + espace + inclinaison), couleur
    const T = Math.min(3.9, 60 / k.bpm * (x.dl || .75));
    D.dL.delayTime.setTargetAtTime(T, t, .15); D.dR.delayTime.setTargetAtTime(T, t, .15);
  },

  step(k, st) {
    const D = st.D, x = st.x, R = st.R, M = k.M, s = k.s, t = k.t, sd = k.sd, p = k.p, lay = k.lay;
    // --- réglages continus pilotés par les capteurs (2 fois par temps) ---
    if (s % 2 == 0) {
      // inclinaison avant/arrière = filtre DJ : en arrière passe-bas (sous l'eau), en avant passe-haut (les aigus seuls)
      const y = M.y ?? .5; let lpF = 20000, hpF = 18;
      if (!k.hold) { if (y < .38) lpF = 250 * Math.pow(80, y / .38); else if (y > .62) hpF = 18 * Math.pow(50, (y - .62) / .38) }
      if (st.hpMove) { const u = dubCl((t - st.hpMove.t0) / (st.hpMove.t1 - st.hpMove.t0)); hpF = Math.max(hpF, 18 * Math.pow(60, u * u)) }
      if (k.sec.bld) { const u = k.sec.pos; hpF = Math.max(hpF, 18 * Math.pow(30, u)) }
      D.lp.frequency.setTargetAtTime(lpF, t, .06); D.hp.frequency.setTargetAtTime(hpF, t, .06);
      // inclinaison latérale = « wet » : à gauche sec, à droite tout part dans l'écho
      const xw = M.x ?? .5, wet = .55 + 1.3 * xw;
      const fb = dubCl((x.fb || .5) + .25 * (p.space - .5) + .15 * (xw - .5) + (st.swell ? .42 : 0) + (k.sec.brk ? .15 : 0) + (st.throwNext ? .2 : 0), 0, st.swell ? .97 : .9);
      D.fbLR.gain.setTargetAtTime(fb, t, .08); D.fbRL.gain.setTargetAtTime(fb, t, .08); D.eRet.gain.setTargetAtTime(.5 + .5 * wet, t, .2);
      D.lpE.frequency.setTargetAtTime(900 + 3800 * p.br, t, .2); D.bpL.frequency.setTargetAtTime(1400 + 2200 * p.br, t, .3); D.bpR.frequency.setTargetAtTime(1300 + 2000 * p.br, t, .3);
    }
    const mvk = st.mv && st.mv.k, stopNow = mvk == 'stop' && s >= 12;  // la coupure : dernier temps en silence
    if (stopNow) return;
    const sw = (s % 2 == 1 ? (x.sw || 0) * sd : 0), tt = t + sw;         // swing propre au style
    const keyRoot = k.key, ch = k.chord || 0;
    // basse : registre 28..40 (41 à 82 Hz)
    let bRoot = keyRoot - 12; while (bRoot > 40) bRoot -= 12; while (bRoot < 28) bRoot += 12;
    const deg = (d, base) => k.deg(d, 0) - keyRoot + base;               // degré → note autour d'une base
    // ---------------- batterie ----------------
    if (lay('d')) {
      const dens = p.dens, spar = st.plan == 'sparse', busy = st.plan == 'busy', fl = st.fillBar && s >= 8;
      const kf = dubMtof(bRoot) < 40 ? dubMtof(bRoot + 7) : dubMtof(bRoot);  // kick accordé
      let kicks = R.k; if (x.kickSparse && M.energy < .45) kicks = [0]; if (spar && x.rid != 'four' && x.rid != 'steppers') kicks = R.k.slice(0, 1);
      if (kicks.includes(s) && !(fl && s >= 12)) dubDrum.kick(D, t, .95, kf, { duck: x.rid == 'four' ? .6 : .4 });
      if (busy && s == 15 && x.rid != 'onedrop') dubDrum.kick(D, t, .5, kf, { duck: .2 });
      if ((R.rim || []).includes(s)) dubDrum.rim(D, t, .5);
      if ((R.sn || []).includes(s)) { dubDrum.snare(D, t, .7, .05); if (st.throwNext) { dubSend(D, 'snare', 5, t); dubSend(D, 'snare', 1, t + sd * 3) } }
      if (st.ghost.includes(s) && dens > .35) dubDrum.rim(D, tt, .16 + .1 * dens, -.15);
      // charleston : sur les croches, plus de doubles avec la danse ; ouvert en contretemps
      if (R.h.includes(s) || (dens > .62 && s % 2 == 1 && R.h.length && !spar)) dubDrum.hat(D, tt, (s % 4 == 2 ? .13 : .08) * (.6 + .5 * dens), .3);
      if ((R.o || []).includes(s) && !spar) dubDrum.hat(D, tt, .07 + .05 * M.energy, .35, 1);
      if ((R.sh || []).includes(s) && (dens > .3 || s % 2 == 1)) dubDrum.shaker(D, tt, (s % 4 == 2 ? .09 : .05) * (.5 + .7 * dens));
      if ((R.fun || []).includes(s)) dubDrum.fundeh(D, tt, .35);
      if ((R.fun2 || []).includes(s) && dens > .4) dubDrum.fundeh(D, tt, .18, .2);
      // roulement de fin de section (militant) : caisse en doubles qui monte, part dans le ressort
      if (fl && s >= 12) { dubDrum.snare(D, tt, .25 + .1 * (s - 12), .1 - (s - 12) * .08, 200 + 15 * (s - 12)); if (s == 15) dubCrash(D, t + sd, .3) }
      if (busy && (s == 14 || s == 15) && dens > .5) dubDrum.rim(D, tt, .25, .3);
      // dub numérique : syndrums et lasers
      if (x.zap && lay('t')) { if (s == 14 && (k.bar % 2 == 1) && k.chance(.5 + .3 * M.energy)) dubDrum.syn(D, tt, .45, dubMtof(bRoot + 24 + k.pick([0, 3, 7])));
        if (s == 7 && k.chance(.15 + .3 * M.drift)) dubDrum.zap(D, tt, .35, k.pick([-.6, .6])) }
    }
    // ---------------- basse ----------------
    if (lay('b')) {
      const L = st.bs.len, pos = (k.bar % (L / 16 | 0 || 1)) * 16 + s;
      for (const n of st.bs) if (n.s == pos) {
        if (st.plan == 'sparse' && n.s % 4 != 0 && n.s % 16 > 8 && x.rid != 'four') continue;   // variante B creuse : moins de notes
        let m = deg(ch + n.d, bRoot); if (m < 26) m += 12; if (m > 47) m -= 12;
        const dur = Math.max(.08, n.l * sd * (x.rid == 'steppers' ? .7 : .92));
        k.note('bass', t + sw, m, .55 + .1 * M.energy, { d: dur, from: st.prevB != null && Math.abs(st.prevB - m) < 8 && k.chance(.35) ? st.prevB : 0, wob: x.wob ? (st.plan == 'busy' ? 6 : 2) * k.bpm / 60 / 2 : 0, br: p.br, prio: 3 });
        st.prevB = m }
      if (st.plan == 'busy' && s == 14 && M.energy > .6) k.note('bass', tt, deg(ch + 4, bRoot) + (deg(ch + 4, bRoot) > 45 ? -12 : 0), .4, { d: sd * 1.5, prio: 3 });
    }
    // ---------------- accords : skank / stab / keys ----------------
    const vo = (x.vo || [0, 2, 4]).map(d => { let m = deg(ch + d, keyRoot + 12); while (m > 70) m -= 12; while (m < 53) m += 12; return m }).sort((a, b) => a - b);
    if (lay('m')) {
      const pat = x.rid == 'four' ? st.eu : R.sk, hit = pat && pat.includes(s) && !st.skDrop.includes(s);
      if (hit || (x.rid == 'four' && p.dens > .78 && s == 15)) {
        const v = .9, thr = st.throwNext && s >= 8;
        if (thr) { dubSend(D, 'skank', 3, t); dubDry(D, 'skank', .4, t); dubSend(D, 'skank', x.sk == 'stab' ? 2.3 : 1, t + sd * 2); dubDry(D, 'skank', 1, t + sd * 4); st.throwNext = Math.max(0, st.throwNext - 1) }
        if (x.sk == 'skank') { k.note('skank', tt, vo[0], v, { ch: vo, br: p.br, pan: .2, prio: 2 }); if (x.rid == 'steppers' || (st.plan == 'busy' && k.chance(.5))) k.note('skank', tt + sd, vo[0], v * .45, { ch: vo, br: p.br, pan: .2, up: 1, d: .05 }) }
        else if (x.sk == 'stab') k.note('stab', tt, vo[0], v, { ch: vo, br: p.br, soft: x.soft, d: x.soft ? sd * 6 : .2 + .1 * p.space, prio: 2 });
        else k.note('keys', tt, vo[0], v, { ch: vo, br: p.br, d: sd * (2 + 3 * p.space), prio: 2 });
      }
    }
    // ---------------- orgue bubble / nappe ----------------
    if (lay('h')) {
      if (x.org) { if (R.org.includes(s) && (s % 2 == 0 || p.dens > .45)) k.note('organ', tt, vo[0], s % 2 ? .45 : .7, { ch: vo, d: sd * .8, pan: -.25, prio: 1 });
        if (R.orgL.includes(s)) k.note('organ', tt, deg(ch, keyRoot), .6, { d: sd * .9, pan: -.3, prio: 1 }) }
      if (x.pad && s == 0 && k.bar % 2 == 0) k.note('pad', t, vo[0], .8, { ch: vo, d: sd * 32 * 1.02, br: p.br, prio: 1 });
    }
    // ---------------- chant : mélodica / cuivres (thème de la pièce, repris et varié) ----------------
    if (lay('l') && st.th && x.ld != 'none') {
      const L = st.th.len, bars = L / 16, cyc = Math.floor(k.sec.bi / bars), pos = (k.sec.bi % bars) * 16 + s;
      // une passe sur deux le thème joue ; l'autre passe, l'écho répond (et, avec de l'énergie, une improvisation)
      const on = cyc % 2 == 0 || M.energy > .82;
      if (on) for (const n of st.th) if (n.s == pos) {
        let d = n.d; if (!k.hold && cyc % 2 == 1 && k.chance(.3 + .4 * M.drift)) d += k.pick([-1, 1, 2, -2]);
        let m = deg(d, keyRoot + 12); while (m < 60) m += 12; while (m > 81) m -= 12;
        const last = !st.th.some(o => o.s > n.s);
        if (last) { dubSend(D, 'lead', 2.5, t); dubSend(D, 'lead', 1, t + n.l * sd + sd * 2) }
        k.note(x.ld, t + sw, m, .85, { d: n.l * sd * (x.ld == 'horns' ? .75 : .95), br: p.br, prio: 2 });
      }
    }
    // ---------------- texture : pings, sirène, craquements ----------------
    if (lay('t')) {
      if (st.pg && s % 2 == 0) { const e = (k.bar * k.spb + s) / 2; st.pg.forEach((L, i) => { const d = L[e % L.length]; if (d != null && k.chance(.4 + .5 * p.dens)) k.note('ping', tt, deg(ch + d, keyRoot + 24), .7, { pan: [-.5, .5, 0][i], ratio: [3.5, 2, 1.41][i], prio: 0 }) }) }
      if (x.si && (st.sirenOn || (s == 0 && k.bar % 8 == 4 && k.chance(.4 + .4 * M.energy))) && s % 8 == 0 && st.sirenAt != k.bar * 2 + (s >> 3)) {
        st.sirenAt = k.bar * 2 + (s >> 3); k.note('siren', t, keyRoot + 24 + k.pick([0, 7, 12]), .9, { d: sd * 8, r0: k.pick([2, 4, 6]), r1: k.pick([8, 12, 16]), up: k.pick([1, 1.5, .66]), sq: k.chance(.5), lfo: k.pick(['square', 'triangle', 'sawtooth']), pan: k.pick([-.4, .4]), prio: 1 }) }
    }
    if (s == 15 && st.throwNext && !k.sec.brk) st.throwNext = Math.max(0, st.throwNext - 1);
  },

  vary(k, st, amt) {
    // petite variation : un fantôme de plus ou de moins, la ligne de basse qui bouge d'une note, le motif des accords qui tourne
    if (k.chance(.5)) st.ghost = st.R.gh.filter(() => k.rnd() < .5 + amt * .4);
    if (st.bs.length && k.chance(amt)) { const n = k.pick(st.bs); if (n.s % 8 != 0) n.d += k.pick([-1, 1, 2, -2]) }
    if (st.eu && k.chance(amt * .6)) st.eu = st.eu.map(s => (s + 1) % 16);
  },

  fill(k, st) {
    // claquement / tape : la caisse part dans le ressort et l'écho, l'accord suivant est lancé
    const D = st.D; dubDrum.snare(D, k.t, .6, .1); dubSend(D, 'snare', 5, k.t); dubSend(D, 'snare', 1, k.t + k.sd * 4); dubCrash(D, k.t, .25); st.throwNext = 1;
  },

  gesture(k, st, ev) {
    const D = st.D;
    if (ev.type == 'hit') { st.throwNext = 2; dubCrash(D, Math.max(k.t, D.c.currentTime), .5); return false }       // on laisse aussi le fill du moteur
    if (ev.type == 'shake') { const t = Math.max(k.t, D.c.currentTime); D.busyUntil = t + .9;
      // le « rewind » du sound system : l'écho se fige et la bande file en arrière (temps d'écho qui s'effondre),
      // la musique s'efface une demi-mesure, puis le moteur lance une nouvelle pièce
      D.eGate.gain.setTargetAtTime(0, t, .01); for (const d of [D.dL, D.dR]) { d.delayTime.cancelScheduledValues(t); d.delayTime.setValueAtTime(d.delayTime.value || .4, t); d.delayTime.linearRampToValueAtTime(.012, t + .7) }
      D.fbLR.gain.setTargetAtTime(.96, t, .01); D.fbRL.gain.setTargetAtTime(.96, t, .01);
      D.duck.gain.cancelScheduledValues(t); D.duck.gain.setTargetAtTime(.15, t, .03); D.duck.gain.setTargetAtTime(1, t + .9, .1);
      D.bduck.gain.cancelScheduledValues(t); D.bduck.gain.setTargetAtTime(0, t, .03); D.bduck.gain.setTargetAtTime(1, t + .9, .05);
      D.eGate.gain.setTargetAtTime(1, t + .9, .05); for (const g of [D.fbLR.gain, D.fbRL.gain]) g.setTargetAtTime(.5, t + .9, .1);
      dubCrash(D, t, 1); return false                                                     // le moteur change de pièce
    }
    if (ev.type == 'still') { st.swell = 0; return false }
    return false
  },

  // why : 'piece' (on garde la bande qui tourne) ou 'style' (on arrête tout)
  free(k, st, why) { const D = st.D, t = Math.max(k.t, D.c.currentTime); D.hiss.gain.setTargetAtTime(0, t, .3); for (const g of [D.fbLR.gain, D.fbRL.gain]) g.setTargetAtTime(.35, t, .3);
    if (why == 'piece') return; for (const o of D.run || []) try { o.stop(t + 1.5) } catch (e) { } D.run = null },
});
})();
