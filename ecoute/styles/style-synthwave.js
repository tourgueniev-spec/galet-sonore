(function () {
'use strict';
const G = (typeof window != 'undefined' ? window : globalThis).GALET;
const Q = G.Q;
const swCl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const swMtof = m => 440 * Math.pow(2, (m - 69) / 12);

// ---------------------------------------------------------------------------------------------
// Nœuds partagés, créés une fois par bus de style : chorus d'ensemble (Juno), réverbe à porte (caisse claire 80s),
// pompe (sidechain du kick), bande (passe-bas + pleurage pour les pièces « VHS »), ondes et bruits précalculés.
// Chaîne : voix → panoramique → pompe → bande (passe-bas → pleurage) → bus du style ; batterie → bande directement.
// ---------------------------------------------------------------------------------------------
const SW_SH = new WeakMap();
function swS(k) {
  const b = k.bus; let S = SW_SH.get(b.out); if (S) return S;
  const c = b.ctx, sr = c.sampleRate; S = { pd: .3, gs: .6 }; SW_SH.set(b.out, S);
  // bande : passe-bas « cassette » puis pleurage (ligne à retard modulée)
  S.post = c.createGain(); S.tone = c.createBiquadFilter(); S.tone.type = 'lowpass'; S.tone.frequency.value = 19000; S.tone.Q.value = .5;
  S.wob = c.createDelay(.05); S.wob.delayTime.value = .006; S.wl = c.createOscillator(); S.wl.frequency.value = .55; S.wg = c.createGain(); S.wg.gain.value = 0;
  S.wl.connect(S.wg); S.wg.connect(S.wob.delayTime); S.wl.start();
  S.post.connect(S.tone); S.tone.connect(S.wob); b.route(S.wob, 0, 0, 0);
  // pompe
  S.pump = c.createGain(); S.pump.gain.value = 1; S.pump.connect(S.post);
  // chorus d'ensemble façon Juno : deux lignes à retard modulées en opposition, étalées à gauche et à droite
  S.ch = c.createGain(); S.ch.gain.value = .8;
  [[.0035, .52, .0017, -.85], [.0042, .61, .0017, .85]].forEach(([d0, r, dep, pan]) => {
    const dl = c.createDelay(.03); dl.delayTime.value = d0; const l = c.createOscillator(), g = c.createGain(); l.frequency.value = r; g.gain.value = dep;
    l.connect(g); g.connect(dl.delayTime); l.start(); const p = c.createStereoPanner(); p.pan.value = pan; S.ch.connect(dl); dl.connect(p); p.connect(S.pump);
  });
  // réverbe à porte : bruit dense, plat pendant 0,28 s puis coupé net
  S.g = c.createGain(); const cv = c.createConvolver(), L = Math.floor(sr * .34), ir = c.createBuffer(2, L, sr);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < L; i++) { const x = i / L; lp += .55 * ((Math.random() * 2 - 1) - lp); d[i] = lp * (x < .82 ? 1 - .25 * x : (1 - x) / .18 * .8) * Math.min(1, i / (sr * .004)) * .16 } }
  cv.buffer = ir; const gh = c.createBiquadFilter(); gh.type = 'highpass'; gh.frequency.value = 260; const gl = c.createBiquadFilter(); gl.type = 'lowpass'; gl.frequency.value = 7000;
  S.g.connect(cv); cv.connect(gh); gh.connect(gl); gl.connect(S.post);
  // ondes rectangulaires (largeur 0,35 et 0,5), bruit blanc, bruit métallique (charleston)
  const pw = w => { const n = 64, re = new Float32Array(n), im = new Float32Array(n); for (let i = 1; i < n; i++) re[i] = 2 / (i * Math.PI) * Math.sin(i * Math.PI * w); return c.createPeriodicWave(re, im) };
  S.pw35 = pw(.35); S.pw20 = pw(.2);
  const wn = c.createBuffer(1, sr, sr), w = wn.getChannelData(0); for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1; S.wn = wn;
  const mt = c.createBuffer(1, sr, sr), md = mt.getChannelData(0), FR = [205.3, 304.4, 369.6, 522.7, 540, 800].map(f => f * 1.73);
  for (let i = 0; i < md.length; i++) { let v = 0; for (const f of FR) v += ((i * f / sr) % 1 < .5 ? 1 : -1); md[i] = v / 6 + (Math.random() * 2 - 1) * .1 } S.mt = mt;
  S.curve = dr => { const n = 1024, cv2 = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; cv2[i] = Math.tanh(dr * x) / Math.tanh(dr) } return cv2 };
  S.c2 = S.curve(2.2); S.c4 = S.curve(4);
  return S;
}
// sortie d'une voix : panoramique → pompe (ou bande directe pour la batterie), envois réverbe / écho / chorus / porte
function swR(k, n, pan = 0, rv = 0, dl = 0, ch = 0, gr = 0, dry) {
  const c = k.bus.ctx, S = swS(k), p = c.createStereoPanner(); p.pan.value = swCl(pan, -1, 1); n.connect(p); p.connect(dry ? S.post : S.pump);
  const snd = (amt, dst) => { if (!amt) return; const g = c.createGain(); g.gain.value = amt; p.connect(g); g.connect(dst) };
  snd(rv, k.bus.revIn); snd(dl, k.bus.dlyIn); snd(ch, S.ch); snd(gr, S.g);
}
function swO(c, type, f, det = 0, pw) { const o = c.createOscillator(); if (pw) o.setPeriodicWave(pw); else o.type = type; o.frequency.value = f; o.detune.value = det; return o }
// enveloppe : attaque, tenue jusqu'à d, relâche r
function swEnv(g, t, a, v, d, r) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + Math.max(a, d)); g.gain.setTargetAtTime(0, t + Math.max(a, d), r / 3) }
function swNoise(k, t, buf, type, f, q, v, d, pan = 0, rv = 0, gr = 0, f2, a = .001) {
  const c = k.bus.ctx, S = swS(k), s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = S[buf]; s.loop = true;
  fl.type = type; fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + d); fl.Q.value = q;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d);
  s.connect(fl); fl.connect(g); swR(k, g, pan, rv, 0, 0, gr, true); s.start(t, Math.random() * .8); s.stop(t + a + d + .05);
}
function swTone(k, t, f0, f1, dz, v, d, type = 'sine', pan = 0, rv = 0, gr = 0, curve) {
  const c = k.bus.ctx, o = swO(c, type, f0), g = c.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dz);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + d);
  if (curve) { const ws = c.createWaveShaper(); ws.curve = curve; o.connect(ws); ws.connect(g) } else o.connect(g);
  swR(k, g, pan, rv, 0, 0, gr, true); o.start(t); o.stop(t + d + .05);
}

// ---------------------------------------------------------------------------------------------
// Voix (k.note(rôle, t, midi, vel, o)) ; o = {d, a, r, pan, cut, acc, gl (note de départ du glissé)…}
// ---------------------------------------------------------------------------------------------
const V = {};
// JUNO : dent de scie + impulsion désaccordées, filtre qui s'ouvre doucement, dans le chorus
V.juno = (k, t, m, v, o) => {
  const c = k.bus.ctx, S = swS(k), f = swMtof(m), d = o.d || 2, a = o.a ?? .04, r = o.r ?? .7, br = k.M.bright, cut = o.cut || (900 + br * 3600 + k.M.tension * 900);
  const x1 = swO(c, 'sawtooth', f, -7), x2 = swO(c, '', f, 7, S.pw35), l = c.createBiquadFilter(), hp = c.createBiquadFilter(), g = c.createGain(); l.type = 'lowpass'; l.Q.value = 1.3; hp.type = 'highpass'; hp.frequency.value = 160;
  l.frequency.setValueAtTime(cut * .45, t); l.frequency.linearRampToValueAtTime(cut, t + a + .15); l.frequency.setTargetAtTime(cut * .8, t + a + .3, d * .5);
  swEnv(g, t, a, v * .8, d, r); x1.connect(hp); x2.connect(hp); hp.connect(l); l.connect(g); swR(k, g, o.pan || 0, .3, 0, .9);
  const e = t + d + r + .1; x1.start(t); x2.start(t); x1.stop(e); x2.stop(e);
};
// CORDES : string machine, trois dents de scie, attaque lente, chorus plein
V.cordes = (k, t, m, v, o) => {
  const c = k.bus.ctx, f = swMtof(m), d = o.d || 2, a = o.a ?? .3, r = o.r ?? 1.1, cut = 2600 + k.M.bright * 4500;
  const l = c.createBiquadFilter(), h = c.createBiquadFilter(), g = c.createGain(); l.type = 'lowpass'; l.frequency.value = cut; l.Q.value = .4; h.type = 'highpass'; h.frequency.value = 180;
  const xs = [-11, 0, 12].map(dt => swO(c, 'sawtooth', f, dt)); xs.forEach(x => x.connect(h)); h.connect(l); l.connect(g);
  swEnv(g, t, a, v * .55, d, r); swR(k, g, o.pan || 0, .45, 0, 1); const e = t + d + r + .1; xs.forEach(x => { x.start(t); x.stop(e) });
};
// CUIVRES : trois dents de scie, le filtre « souffle » à l'attaque (synth brass)
V.brass = (k, t, m, v, o) => {
  const c = k.bus.ctx, f = swMtof(m), d = o.d || .3, cut = 1000 + k.M.bright * 2800, l = c.createBiquadFilter(), g = c.createGain(); l.type = 'lowpass'; l.Q.value = 2;
  l.frequency.setValueAtTime(220, t); l.frequency.exponentialRampToValueAtTime(cut * 2.4, t + .07); l.frequency.setTargetAtTime(cut, t + .08, .15);
  const xs = [-9, 0, 9].map(dt => swO(c, 'sawtooth', f, dt)); xs.forEach(x => x.connect(l)); l.connect(g);
  swEnv(g, t, .02, v * .6, d, .18); swR(k, g, o.pan || 0, .25, 0, .4); const e = t + d + .3; xs.forEach(x => { x.start(t); x.stop(e) });
};
// PIANO FM (DX) : paire 1:1 qui « aboie » à l'attaque + tine (rapport 14) très bref, déclin naturel
V.epiano = (k, t, m, v, o) => {
  const c = k.bus.ctx, f = swMtof(m), d = Math.max(.6, o.d || 1.2), g = c.createGain(), car = swO(c, 'sine', f), car2 = swO(c, 'sine', f, 6);
  const mo = swO(c, 'sine', f), mg = c.createGain(), ti = swO(c, 'sine', f * 14), tg = c.createGain(), idx = 1.1 + v * 9 + k.M.bright * .8;
  mg.gain.setValueAtTime(f * idx, t); mg.gain.exponentialRampToValueAtTime(f * .12, t + .7); tg.gain.setValueAtTime(f * 1.6, t); tg.gain.exponentialRampToValueAtTime(f * .01, t + .06);
  mo.connect(mg); mg.connect(car.frequency); ti.connect(tg); tg.connect(car.frequency); const g2 = c.createGain(); g2.gain.value = .5; car.connect(g); car2.connect(g2); g2.connect(g);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .9, t + .003); g.gain.setTargetAtTime(v * .25, t + .01, .5); g.gain.setTargetAtTime(0, t + d, .25);
  swR(k, g, o.pan || 0, .3, o.dl ?? .1, .7); const e = t + d + 1.2; [car, car2, mo, ti].forEach(x => { x.start(t); x.stop(e) });
};
// CLOCHE FM (DX) : rapport 3,5, deux porteuses légèrement désaccordées
V.cloche = (k, t, m, v, o) => {
  const c = k.bus.ctx, f = swMtof(m), d = Math.max(.8, o.d || 1.6);
  for (const [ff, vv, pn] of [[f, v, -.2], [f * 1.003, v * .6, .2]]) {
    const cr = swO(c, 'sine', ff), md = swO(c, 'sine', ff * 3.5), mg = c.createGain(), g = c.createGain();
    mg.gain.setValueAtTime(ff * (1.2 + 2.5 * k.M.bright), t); mg.gain.exponentialRampToValueAtTime(ff * .02, t + d * .5); md.connect(mg); mg.connect(cr.frequency); cr.connect(g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vv * .8, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    swR(k, g, (o.pan || 0) + pn, .35, o.dl ?? .3, 0); cr.start(t); md.start(t); cr.stop(t + d + .05); md.stop(t + d + .05);
  }
};
// ARP : corde synthétique, filtre résonant qui se referme vite, dans l'écho
V.arp = (k, t, m, v, o) => {
  const c = k.bus.ctx, f = swMtof(m), d = Math.min(o.d || .2, .4), cut = 700 + k.M.bright * 3200, l = c.createBiquadFilter(), g = c.createGain();
  const a = swO(c, 'sawtooth', f, -5), b = swO(c, 'square', f, 5); l.type = 'lowpass'; l.Q.value = 7;
  l.frequency.setValueAtTime(Math.min(15000, cut * 6), t); l.frequency.setTargetAtTime(cut, t + .002, .045);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .6, t + .002); g.gain.setTargetAtTime(0, t + .005, d * .45);
  a.connect(l); b.connect(l); l.connect(g); swR(k, g, o.pan || 0, .2, o.dl ?? .35, .3); const e = t + d * 2 + .2; a.start(t); b.start(t); a.stop(e); b.stop(e);
};
// BASSE : dent de scie + carré, filtre 24 dB avec enveloppe (la basse des autoroutes de nuit)
V.basse = (k, t, m, v, o) => {
  const c = k.bus.ctx, f = swMtof(m), d = o.d || .2, cut = o.cut || (180 + k.M.bright * 900), em = o.acc ? 6 : 3.5;
  const a = swO(c, 'sawtooth', f, -4), b = swO(c, 'square', f, 4), s = swO(c, 'sine', f), sg = c.createGain(), l1 = c.createBiquadFilter(), l2 = c.createBiquadFilter(), g = c.createGain();
  sg.gain.value = .5; l1.type = l2.type = 'lowpass'; l1.Q.value = 4; l2.Q.value = .7;
  for (const l of [l1, l2]) { l.frequency.setValueAtTime(Math.min(12000, cut * em), t); l.frequency.setTargetAtTime(cut, t + .003, .07) }
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .003); g.gain.setValueAtTime(v * .85, t + d); g.gain.setTargetAtTime(0, t + d, .02);
  a.connect(l1); b.connect(l1); l1.connect(l2); l2.connect(g); s.connect(sg); sg.connect(g); swR(k, g, 0, 0, 0, 0);
  const e = t + d + .15; [a, b, s].forEach(x => { x.start(t); x.stop(e) });
};
// BASSE FM : paire 1:1 à indice qui tombe vite (claquement) + sinus de soutien
V.fmbass = (k, t, m, v, o) => {
  const c = k.bus.ctx, f = swMtof(m), d = o.d || .25, car = swO(c, 'sine', f), mo = swO(c, 'sine', f), mg = c.createGain(), s = swO(c, 'sine', f), g = c.createGain(), sg = c.createGain();
  mg.gain.setValueAtTime(f * (2 + v * 6 + k.M.bright * 2), t); mg.gain.exponentialRampToValueAtTime(f * .3, t + .12); mo.connect(mg); mg.connect(car.frequency);
  sg.gain.value = .6; car.connect(g); s.connect(sg); sg.connect(g);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 1.05, t + .002); g.gain.setTargetAtTime(v * .6, t + .01, .15); g.gain.setTargetAtTime(0, t + d, .03);
  swR(k, g, 0, 0, 0, 0); const e = t + d + .2; [car, mo, s].forEach(x => { x.start(t); x.stop(e) });
};
// REESE : quatre dents de scie désaccordées, saturées (darksynth)
V.reese = (k, t, m, v, o) => {
  const c = k.bus.ctx, S = swS(k), f = swMtof(m), d = o.d || .2, l = c.createBiquadFilter(), ws = c.createWaveShaper(), g = c.createGain(), pre = c.createGain();
  const xs = [-16, -5, 6, 15].map(dt => swO(c, 'sawtooth', f, dt)); pre.gain.value = .5; xs.forEach(x => x.connect(pre)); ws.curve = S.c4; pre.connect(ws);
  l.type = 'lowpass'; l.Q.value = 2.5; const cut = 260 + k.M.bright * 1300 + (o.acc ? 500 : 0); l.frequency.setValueAtTime(cut * 3, t); l.frequency.setTargetAtTime(cut, t + .003, .06);
  ws.connect(l); l.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .8, t + .004); g.gain.setValueAtTime(v * .72, t + d); g.gain.setTargetAtTime(0, t + d, .025);
  swR(k, g, 0, 0, 0, 0); const e = t + d + .15; xs.forEach(x => { x.start(t); x.stop(e) });
};
// SOLO : deux dents de scie, glissé (o.gl), vibrato qui arrive tard, dans l'écho et la réverbe ; o.q5 = quinte ajoutée
function swSolo(k, t, m, v, o) {
  const c = k.bus.ctx, f = swMtof(m), d = o.d || .4, cut = 2600 + k.M.bright * 5000, l = c.createBiquadFilter(), g = c.createGain();
  const xs = [[-6, 'sawtooth', 1], [6, 'sawtooth', 1]]; if (o.q5) xs.push([702, 'sawtooth', .6]); if (o.sq) xs.push([-1200, 'square', .5]);
  const vib = swO(c, 'sine', 5.4), vg = c.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.setValueAtTime(0, t + .22); vg.gain.linearRampToValueAtTime(12 + k.M.tension * 22, t + .22 + Math.min(.6, d)); vib.connect(vg);
  const os = xs.map(([dt, ty, lv]) => { const x = swO(c, ty, f, dt), xg = c.createGain(); xg.gain.value = lv; if (o.gl) { x.frequency.setValueAtTime(swMtof(o.gl), t); x.frequency.exponentialRampToValueAtTime(f, t + .07) } vg.connect(x.detune); x.connect(xg); xg.connect(l); return x });
  l.type = 'lowpass'; l.Q.value = 1.6; l.frequency.setValueAtTime(cut * .6, t); l.frequency.linearRampToValueAtTime(cut, t + .05);
  swEnv(g, t, o.gl ? .004 : .012, v * .42, d, .16); l.connect(g); swR(k, g, o.pan || 0, .3, .32, .15);
  const e = t + d + .3; os.forEach(x => { x.start(t); x.stop(e) }); vib.start(t); vib.stop(e);
}
V.solo = (k, t, m, v, o) => swSolo(k, t, m, v, o);
V.quinte = (k, t, m, v, o) => swSolo(k, t, m, v * .85, Object.assign({}, o, { q5: 1 }));
// CARRÉ : deux impulsions douces, vibrato, un peu de chorus (lead « flûte de synthé »)
V.carre = (k, t, m, v, o) => {
  const c = k.bus.ctx, S = swS(k), f = swMtof(m), d = o.d || .4, l = c.createBiquadFilter(), g = c.createGain(), vib = swO(c, 'sine', 5), vg = c.createGain();
  vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(10 + k.M.tension * 15, t + .4); vib.connect(vg);
  const xs = [swO(c, 'square', f, -4), swO(c, '', f, 4, S.pw20)]; xs.forEach(x => { if (o.gl) { x.frequency.setValueAtTime(swMtof(o.gl), t); x.frequency.exponentialRampToValueAtTime(f, t + .06) } vg.connect(x.detune); x.connect(l) });
  l.type = 'lowpass'; l.frequency.value = 2200 + k.M.bright * 3200; l.Q.value = .8; swEnv(g, t, .02, v * .32, d, .2); l.connect(g); swR(k, g, o.pan || 0, .35, .3, .5);
  const e = t + d + .3; xs.forEach(x => { x.start(t); x.stop(e) }); vib.start(t); vib.stop(e);
};
// VOIX : chœur synthétique (dents de scie dans trois formants « a » ou « o »), vibrato, chorus
V.voix = (k, t, m, v, o) => {
  const c = k.bus.ctx, f = swMtof(m), d = o.d || 1, a = o.a ?? .09, g = c.createGain(), mix = c.createGain(), vib = swO(c, 'sine', 4.8), vg = c.createGain();
  vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(14, t + .5); vib.connect(vg);
  const xs = [swO(c, 'sawtooth', f, -8), swO(c, 'sawtooth', f, 8)]; xs.forEach(x => { if (o.gl) { x.frequency.setValueAtTime(swMtof(o.gl), t); x.frequency.exponentialRampToValueAtTime(f, t + .08) } vg.connect(x.detune); x.connect(mix) });
  const FO = o.vw == 'o' ? [[570, 9, 1], [840, 10, .45], [2410, 12, .2]] : [[760, 8, 1], [1150, 10, .5], [2500, 12, .22]];
  FO.forEach(([ff, q, lv]) => { const b = c.createBiquadFilter(), bg = c.createGain(); b.type = 'bandpass'; b.frequency.value = ff; b.Q.value = q; bg.gain.value = lv * 2.4; mix.connect(b); b.connect(bg); bg.connect(g) });
  swEnv(g, t, a, v * .9, d, o.r ?? .4); swR(k, g, o.pan || 0, .5, .15, .8); const e = t + d + 1; xs.forEach(x => { x.start(t); x.stop(e) }); vib.start(t); vib.stop(e);
};
// SOUFFLE : cymbale à l'envers / vent filtré qui monte (texture)
V.souffle = (k, t, m, v, o) => { const d = o.d || 2; swNoise(k, t, 'wn', 'bandpass', 600, 1.2, v, d, 0, .5, 0, 9000, d * .95) };

// ---------------------------------------------------------------------------------------------
// Batterie « synthwave » : kick rond qui fait pomper la musique, caisse claire dans la réverbe à porte, toms Simmons,
// syndrum « piou », charleston métallique, tambourin. Ajoutée aux batteries communes sous le nom 'synthwave'.
// ---------------------------------------------------------------------------------------------
const KIT = {
  kick(k, t, v, o) {
    const S = swS(k); swTone(k, t, 160, 46, .07, v, .42, 'sine', 0, 0, 0, S.c2); swNoise(k, t, 'wn', 'highpass', 3000, .7, v * .18, .006);
    const p = S.pump.gain, bt = 60 / k.bpm; p.cancelScheduledValues(t); p.setTargetAtTime(1 - S.pd, t, .005); p.setTargetAtTime(1, t + .03, bt * .16);
  },
  snare(k, t, v, o) { const S = swS(k), gr = (o.g ?? S.gs);
    swTone(k, t, 210, 170, .03, v * .5, .11, 'triangle', 0, 0, gr * .6); swNoise(k, t, 'wn', 'bandpass', 2800, .5, v * .7, .17, 0, .08, gr); swNoise(k, t, 'wn', 'highpass', 5000, .7, v * .55, .09, 0, 0, gr * .5) },
  clap(k, t, v, o) { const S = swS(k); for (let j = 0; j < 3; j++) swNoise(k, t + j * .01, 'wn', 'bandpass', 1250, 2, v, .012); swNoise(k, t + .03, 'wn', 'bandpass', 1250, 1.6, v * .7, .13, .1, .1, S.gs * .6) },
  hat(k, t, v, o) { swNoise(k, t, 'mt', 'highpass', 8200, .7, v * 2, o.d || .045, o.pan ?? .3); swNoise(k, t, 'wn', 'highpass', 10000, .7, v * .8, .03, o.pan ?? .3) },
  ohat(k, t, v, o) { swNoise(k, t, 'mt', 'highpass', 7600, .7, v * 2, o.d || .22, o.pan ?? .3); swNoise(k, t, 'wn', 'highpass', 9000, .7, v * .7, o.d || .2, o.pan ?? .3) },
  shaker(k, t, v, o) { swNoise(k, t, 'wn', 'bandpass', 8500, 1.4, v, .05, -.35); swNoise(k, t + .004, 'mt', 'highpass', 9500, .7, v * .5, .03, -.35) },
  tom(k, t, v, o) { const S = swS(k), f = o.f || 140; swTone(k, t, f * 1.7, f, .16, v, .5, 'sine', o.pan || 0, .25, S.gs * .5); swNoise(k, t, 'wn', 'bandpass', f * 6, 2, v * .25, .05, o.pan || 0) },
  perc(k, t, v, o) { const f = o.f || 900; swTone(k, t, f, f * .22, .28, v, .32, 'sine', o.pan || 0, .4, 0) },
  rim(k, t, v, o) { swNoise(k, t, 'wn', 'bandpass', 1700, 6, v, .03, -.2); swTone(k, t, 500, 480, .01, v * .4, .03, 'triangle') },
  crash(k, t, v, o) { swNoise(k, t, 'wn', 'highpass', 4500, .5, v * .5, 1.8, 0, .3); swNoise(k, t, 'mt', 'highpass', 6000, .6, v * .35, 1.2, .2, .2) },
};
G.DRUMS.synthwave = KIT;

// ---------------------------------------------------------------------------------------------
// Harmonie : chaque section a sa suite d'accords (x.h[nom de section] ou x.h.def).
// Jeton : racine en demi-tons au-dessus de la tonique + qualité + « :mesures » (défaut 1). Ex. '8M 10M 3M 7M', '0m9:2'.
// Qualités : M m x7 (septième de dominante) M7 m7 m9 M9 a9 (add9) s4 s2 P (quinte à vide) d (diminué) m11
// ---------------------------------------------------------------------------------------------
const QUAL = { M: [0, 4, 7], m: [0, 3, 7], x7: [0, 4, 7, 10], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10], m9: [0, 3, 7, 10, 14], M9: [0, 4, 7, 11, 14], a9: [0, 4, 7, 14],
  s4: [0, 5, 7], s2: [0, 2, 7], P: [0, 7, 12], d: [0, 3, 6], m11: [0, 3, 7, 10, 17] };
function swProg(str) {
  const out = []; let at = 0;
  for (const tok of str.split(/\s+/).filter(Boolean)) {
    const mm = /^(-?\d+)([A-Za-z][A-Za-z0-9]*)(?::([\d.]+))?$/.exec(tok); if (!mm) continue;
    const len = Math.round(16 * (mm[3] ? +mm[3] : 1)); out.push({ r: +mm[1], q: QUAL[mm[2]] || QUAL.M, at, len }); at += len;
  }
  if (!out.length) out.push({ r: 0, q: QUAL.m, at: 0, len: 16 });
  out.total = at || 16; return out;
}
// Formes de basse en degrés d'accord, 16 pas : R tonique, 3 tierce, 5 quinte, 7 septième (ou octave), O octave, U quinte haute, . silence, - tenue
const BSH = {
  oct8: 'R.O.R.O.R.O.R.O.', oct16: 'ROROROROROROROR5', rol: 'RRRRRRRRRRRRRRRR', gal: 'R.RRR.RRR.RRR.RR', lent: 'R-------5-----O-',
  pomp: '..O...O...O...O.', synco: 'R--R--O-R-5-O-R-', dark: 'RRR.RR.RRR.RR.U.', carp: 'R.R.5.R.O.R.5.R7', arp: 'R35OR35OO53RO53R', marche: 'R-R-O-R-R-R-5-O-',
};
const swIv = (q, code) => { const third = q[1], fifth = q[2], sev = q.length > 3 && q[3] < 12 ? q[3] : 12; return code == 'R' ? 0 : code == '3' ? third : code == '5' ? fifth : code == '7' ? sev : code == 'O' ? 12 : code == 'U' ? fifth + 12 : 0 };
// rythmes de phrase du lead (débuts de notes dans la mesure)
const CELLS = [[0, 3, 6, 8, 10], [0, 4, 8, 12], [0, 6, 12], [0, 2, 4, 8, 11], [0, 3, 6, 10, 12, 14], [0, 8, 10], [2, 4, 6, 8, 12], [0, 3, 6, 9, 12], [0, 8], [0, 6, 8, 14]];

// ---------------------------------------------------------------------------------------------
// Les 10 pièces. Q(nom, tempo, tonique, mode, forme, instruments, réglages, thème)
// Réglages x : h accords par section, b forme de basse (bs par section), ap motif d'arpège (up ud oct rnd), ar pas d'arpège
// (1 = doubles, 2 = croches), dk batterie (four | ht demi-temps | sparse), oh charleston ouvert à contretemps, cl clap avec
// la caisse, gs réverbe à porte, pp pompe, wob pleurage, tone passe-bas bande, sw swing, pew syndrum, stb rythme des
// cuivres, lc rythmes de phrase permis, lo octave du lead, pa attaque des nappes, arr vie de l'arrangement (0..1)
// ---------------------------------------------------------------------------------------------
const PIECES = [
  // 1. Route de nuit : basse en octaves, Juno, solo qui glisse ; refrain F G C E (accord majeur sur la dominante)
  Q('AUTOROUTE', 118, 45, 'aeo', 'NUIT 8 bt e2|ROUTE 8 dbt e4|VILLE 16 dbmh e6|REFRAIN 16 dbmhl a e8|PONT 8 hlt ! e2|MONTEE 4 dbmh ^ e6|REFRAIN 16 dbmhlt a e9|FUITE 8 dbml e7|@2',
    'bass:basse pad:juno/cordes arp:arp lead:solo/quinte stab:brass chant:solo/carre',
    { h: { def: '0m 8M 3M 10M', REFRAIN: '8M 10M 3M 7M', PONT: '5m:2 8M:2' }, b: 'oct8', bs: { REFRAIN: 'oct16', MONTEE: 'oct16' }, ap: 'up', ar: 1, gs: .7, pp: .3, pew: 1, lc: [0, 1, 2, 5, 8] },
    '7:6 5:2 4:4 2:4 6:6 4:2 3:4 4:4 4:6 2:2 0:4 2:4 1:8 r:4 6:4'),
  // 2. Coucher de soleil sur la côte : basse FM syncopée, piano FM, cloches, accords de septième
  Q('PALMIERS', 108, 50, 'ion', 'PLAGE 8 hmt e3|BRISE 8 dbhm e5|BOULEVARD 16 dbmhl e7|REFRAIN 16 dbmhl a e8|CREPUSCULE 8 hmt ! e3|REFRAIN 16 dbmhlt a e9|@2',
    'bass:fmbass pad:juno/epiano arp:cloche/epiano lead:carre/solo chant:carre/voix',
    { h: { def: '5M7 7M 4m7 9m7', REFRAIN: '5M7 7M 9m7 0M7', CREPUSCULE: '5M7:2 4m7:2' }, b: 'synco', ap: 'ud', ar: 2, oh: 1, gs: .5, pp: .22, sw: .06, g: 1, lc: [0, 1, 3, 6, 7] },
    '2:4 4:4 7:8 6:4 4:4 2:4 4:4 5:6 4:2 2:8 1:4 2:4 4:8'),
  // 3. Ballade dreamwave en demi-temps, caisse claire immense, modulation d'un ton au dernier refrain
  Q('MINUIT', 86, 53, 'aeo', 'BRUME 8 ht e2|SOIR 8 dbh e4|CONFIDENCE 16 dbmhl e6|REFRAIN 16 dbmhl a e7|SILENCE 4 h ! e1|REFRAIN 16 dbmhlt a t2 e9|@1',
    'bass:basse/fmbass pad:cordes/juno arp:epiano lead:voix/carre chant:voix',
    { h: { def: '0m9 8M7 3M 10a9', REFRAIN: '8M7 10M 5m7 0m9', SILENCE: '10s4:4' }, b: 'lent', bs: { REFRAIN: 'synco' }, dk: 'ht', ap: 'ud', ar: 2, gs: 1, pp: .15, pa: .5, lc: [2, 5, 8, 9] },
    '4:8 5:4 4:4 3:8 1:4 2:4 2:12 3:4 1:16'),
  // 4. Darksynth : basse reese saturée, phrygien, cuivres en rafales, kick qui écrase
  Q('CHROME', 124, 52, 'phr', 'ALARME 4 dt e4|MACHINE 8 db e5|USINE 16 dbmh e7|ASSAUT 16 dbmhl a e9|ARRET 4 bt ! e2|MONTEE 4 dbm ^ e7|ASSAUT 16 dbmhlt a e9|@2',
    'bass:reese pad:brass/juno arp:arp lead:quinte/solo stab:brass chant:quinte',
    { h: { def: '0m:2 1M 0m', ASSAUT: '0m 8M 1M 10m', ARRET: '0P:4' }, b: 'dark', ap: 'oct', ar: 1, gs: .55, pp: .45, stb: 'x..x..x...x.x...', lc: [0, 3, 4, 7], tone: 15000, g: 1.2 },
    '7:3 7:3 6:2 7:4 4:4 5:3 5:3 4:2 2:8 3:3 3:3 1:2 0:4 1:4 6:6 5:2 3:8'),
  // 5. Film d'horreur à petit budget : ostinato de basse, cloche et piano qui répètent, chœur, batterie rare
  Q('HANTISE', 100, 49, 'hmin', 'SILENCE 8 mt e1|PAS 8 bm e3|OMBRE 16 dbmh e5|PRESENCE 16 dbmhl a e7|CAVE 8 ht ! e2|PRESENCE 16 dbmhlt a e8|@2',
    'bass:basse pad:voix/cordes arp:cloche/epiano lead:carre/voix chant:voix',
    { h: { def: '0m:2 9M:2', PRESENCE: '0m 9M 5m 7M', CAVE: '0m:4' }, b: 'carp', dk: 'sparse', ap: 'oct', ar: 2, gs: .4, pp: .1, pa: .8, lc: [2, 8, 9], arr: .2 },
    '7:8 6:4 4:4 5:12 7:4 2:8 3:4 2:4 6:16'),
  // 6. Cassette usée (chillwave) : pleurage de bande, swing, septièmes, chœur doux
  Q('VHS', 92, 46, 'ion', 'CASSETTE 8 hmt e2|SALON 16 dbhm e5|SOUVENIR 16 dbmhl a e7|BANDE 8 hm ! e3|SOUVENIR 16 dbmhlt a e8|@1',
    'bass:fmbass pad:juno/epiano arp:epiano/cloche lead:voix/carre chant:voix/carre',
    { h: { def: '0M7 9m7 2m7 7x7', SOUVENIR: '5M7 4m7 9m7 7x7', BANDE: '5M7:2 0M7:2' }, b: 'synco', ap: 'ud', ar: 2, gs: .45, pp: .2, sw: .14, wob: .0022, tone: 5200, g: .95, lc: [0, 2, 5, 8] },
    '4:6 2:2 3:8 2:6 1:2 0:8 1:4 2:4 5:8 6:8 4:4 3:4'),
  Q('MUNICH', 122, 50, 'dor', 'DEPART 8 b e3|SEQUENCE 8 db e5|DISCO 16 dbhm e7|THEME 16 dbmhl a e8|PONT 8 bhl e6|MONTEE 4 dbmh ^|THEME 16 dbmhlt a e9|@2',
    'bass:basse pad:cordes/juno arp:arp/cloche lead:solo/quinte stab:brass chant:solo',
    { h: { def: '0m:2 10M:2', THEME: '0m 10M 5M 0m', PONT: '3M 10M 5M:2' }, b: 'gal', bs: { THEME: 'oct16' }, oh: 1, cl: 1, ap: 'oct', ar: 1, gs: .35, pp: .3, stb: '......x.......x.', lc: [0, 3, 4, 7] },
    '4:2 4:2 7:4 6:2 4:2 2:4 6:2 6:2 4:4 2:4 1:4 5:2 5:2 3:4 1:4 3:4 2:4 1:4 0:8'),
  // 8. Spacesynth : arpèges en doubles croches, chœur de robots, cloches, compte à rebours
  Q('ORBITE', 132, 55, 'aeo', 'COMPTE 8 mt e3|LANCEMENT 8 dbm e5|GRAVITE 16 dbmh e7|ORBITE 16 dbmhl a e8|APESANTEUR 8 hmt ! e3|ALLUMAGE 4 dbmh ^|ORBITE 16 dbmhlt a e9|@2',
    'bass:basse pad:voix/juno arp:cloche/arp lead:voix/solo chant:voix/quinte',
    { h: { def: '0m 8M 10M 0m', ORBITE: '0m 3M 10M 7m', APESANTEUR: '8M7:2 3M:2' }, b: 'oct16', ap: 'up', ar: 1, gs: .5, pp: .35, pew: 1, lc: [0, 1, 4, 7] },
    '4:4 7:4 6:4 4:4 6:6 4:2 2:8 3:4 1:4 -1:4 1:4 1:8 4:8'),
  // 9. Poursuite : basse roulante en doubles, cuivres syncopés, toms, refrain héroïque
  Q('POURSUITE', 140, 52, 'aeo', 'SIRENE 4 bt e4|COURSE 8 db e6|RUELLE 16 dbmh e7|POURSUITE 16 dbmhl a e9|IMPASSE 4 mt ! e3|RELANCE 4 dbm ^|POURSUITE 16 dbmhlt a e9|@1',
    'bass:basse/reese pad:brass/juno arp:arp lead:quinte/solo stab:brass chant:quinte',
    { h: { def: '0m 0m 8M 10M', POURSUITE: '0m 3M 8M 7M' }, b: 'rol', ap: 'ud', ar: 1, gs: .6, pp: .35, stb: 'x..x..x.x..x..x.', toms: 1, lc: [0, 3, 4, 7] },
    '0:2 4:2 7:4 6:2 7:2 4:4 2:6 4:2 6:8 5:4 7:4 9:4 7:4 6:12 r:4'),
  // 10. Générique de fin : ballade de puissance, I V vi IV, deux modulations en montant (+1 puis +3)
  Q('GENERIQUE', 104, 48, 'ion', 'FIN 8 h e2|COUPLET 16 dbhm e5|REFRAIN 16 dbmhl a e7|SOLO 16 dbmhl e7|ENVOL 4 dbmh ^|REFRAIN 16 dbmhlt a t1 e9|DERNIER 16 dbmhlt a t3 e9|FIN 8 h ! e2|@1',
    'bass:basse pad:cordes/brass arp:epiano/cloche lead:solo/quinte stab:brass chant:solo',
    { h: { def: '0M 7M 9m 5M', REFRAIN: '5M 7M 4m 9m', DERNIER: '5M 7M 4m 9m', SOLO: '9m 5M 0M 7M', ENVOL: '2m7 7s4 7x7:2', FIN: '5M:4 0M:4' }, b: 'oct8', bs: { SOLO: 'oct16', COUPLET: 'lent' }, ap: 'ud', ar: 2, gs: .9, pp: .2, pa: .3, lc: [0, 2, 5, 8], cy: 0, g: .85 },
    '7:8 5:4 4:4 4:8 6:4 8:4 6:8 4:4 2:4 2:6 4:2 5:8'),
];

// ---------------------------------------------------------------------------------------------
// Aides
// ---------------------------------------------------------------------------------------------
function swTheme(src) { // [{d, at, len}] → tableau de 16·n pas
  if (!src || !src.length) return null; let end = 0; for (const n of src) end = Math.max(end, n.at + n.len);
  const L = Math.max(16, Math.ceil(end / 16) * 16), a = new Array(L).fill(null); for (const n of src) if (n.at < L) a[n.at] = { d: n.d, len: n.len, th: 1 }; a.L = L; return a;
}
function swGenBar(k, a, off, cell, d0, endOn) { // une mesure de phrase : marche aléatoire en degrés
  let d = d0; for (let i = 0; i < cell.length; i++) {
    const s = cell[i], nx = i + 1 < cell.length ? cell[i + 1] : 16; let len = nx - s; if (len > 2 && k.chance(.2)) len = 2;
    a[off + s] = { d, len }; const r = k.rnd(), st = r < .55 ? 1 : r < .85 ? 2 : 3; d += k.chance(.5) ? st : -st; d = swCl(d, -2, 9);
  }
  if (endOn != null) { const last = off + cell[cell.length - 1]; a[last].d = endOn }
}
function swPhrase(k, st, P) { // A A' B A'' (ou appel, silence, appel, silence)
  const a = new Array(64).fill(null); a.L = 64; a.rest = [0, 0, 0, 0];
  const lc = (P.x.lc || [0, 1, 2, 3]).map(i => CELLS[i]), cA = k.pick(lc), cB = k.pick(lc), st0 = 2 + ((k.rnd() * 4) | 0);
  swGenBar(k, a, 0, cA, st0); for (let s = 0; s < 16; s++) if (a[s]) a[16 + s] = { d: a[s].d, len: a[s].len };
  for (let s = 15; s >= 0; s--) if (a[16 + s]) { a[16 + s].d += k.chance(.5) ? 2 : -2; break }
  swGenBar(k, a, 32, cB, st0 + (k.chance(.5) ? 2 : -2), null);
  for (let s = 0; s < 16; s++) if (a[s]) a[48 + s] = { d: a[s].d, len: a[s].len };
  for (let s = 15; s >= 0; s--) if (a[48 + s]) { a[48 + s].d = k.pick([0, 2, 4]); a[48 + s].len = Math.max(a[48 + s].len, 4); break }
  if (k.chance(.35)) { a.rest[1] = 1; a.rest[3] = 1 } // appel, place pour la réponse, appel, place
  return a;
}
function swVaryPhrase(k, a) { if (!a || a === null) return; const b = (k.rnd() * 4) | 0; for (let s = 0; s < 16; s++) { const n = a[b * 16 + s]; if (n && !n.th && k.chance(.3)) { n.d += k.chance(.5) ? 1 : -1; break } } }
// note la plus proche d'une classe de hauteur
const swNear = (m, pc) => { let n = m - (((m - pc) % 12) + 12) % 12; if (m - n > 6) n += 12; return n };
function swSnap(m, ch, force) { let best = m, bd = 99; for (const pc of ch.pcs) { const n = swNear(m, pc), dd = Math.abs(n - m); if (dd < bd) { bd = dd; best = n } } return force || bd == 1 ? best : m }

// ---------------------------------------------------------------------------------------------
G.style({
  id: 'SYNTHWAVE', fam: 'RYTHMES', bpm: 118, div: 4, swing: 0, kit: 'synthwave', groove: 'droit',
  mix: { rv: .3, fb: .38, trim: 1.4, dl: .75 },
  transition: { piece: 'filtre', style: 'mix' },
  ens: { bass: ['basse', 'fmbass'], pad: ['juno', 'cordes'], arp: ['arp', 'cloche'], lead: ['solo', 'carre'], stab: ['brass'], chant: ['solo', 'voix'], tex: ['souffle'] },
  prio: { bass: 3, lead: 2, chant: 2, arp: 1, pad: 1, stab: 1, tex: 0 },
  lead: 'lead',
  map: { bright: { light: .3, yInv: .45, stroke: .2 } },
  voices: V,
  pieces: PIECES,

  init(k, P) {
    const x = P.x, S = swS(k), t = k.t;
    S.pd = x.pp ?? .3; S.gs = x.gs ?? .6;
    S.wg.gain.setTargetAtTime(x.wob || 0, t, .3); S.post.gain.setTargetAtTime(x.g || 1, t, .3); S.tone.frequency.setTargetAtTime(x.tone || 19000, t, .3);
    const st = { x, tr: 0, ci: -1, ch: null, lastSi: null, drop: '', add: '', phr: {}, ph: null, sec: '', bp: null, home: null, bname: '', ai: 0, lastLead: null, leadEnd: -1,
      chantUntil: -1, user: null, voicing: [], pc: 60 + (x.pc || 0), lo: x.lo ?? Math.round((68 - P.key) / 12), fillAt: -1, sw: x.sw || 0, stb: x.stb || null, progs: {} };
    for (const n in x.h) st.progs[n] = swProg(x.h[n]);
    return st;
  },

  section(k, st) {
    const x = st.x, sc = k.sec, name = sc.n;
    // nouveau cycle (retour au début de la boucle) : peut-être tout un cycle dans une autre tonalité, ou retour chez soi
    if (st.lastSi != null && sc.i <= st.lastSi && !k.hold) {
      if (st.tr && k.chance(.6)) st.tr = 0;
      else if (!st.tr && (x.cy ?? 1) && k.chance(.25 * (x.arr ?? .4) * 2)) st.tr = k.pick([2, 1, 3, -2]);
    }
    st.lastSi = sc.i; st.sec = name;
    st.prog = st.progs[name] || st.progs.def || swProg('0m'); st.ci = -1;
    // l'arrangement vit : une couche sort le temps de la section, ou le lead entre où il n'était pas
    st.drop = ''; st.add = '';
    if (!k.hold && sc.i > 0 && !sc.brk) {
      const arr = x.arr ?? .4, mel = ['l', 'h', 'm'].filter(c => sc.l.includes(c));
      if (k.chance(arr * .45) && mel.length > 1) st.drop = k.pick(mel);
      else if (!sc.l.includes('l') && sc.l.includes('d') && k.chance(arr * .3)) st.add = 'l';
    }
    // forme de basse de la section
    const bn = (x.bs && x.bs[name]) || x.b || 'oct8'; if (bn != st.bname || !st.bp) { st.bname = bn; st.home = (BSH[bn] || BSH.oct8).split(''); st.bp = st.home.slice() }
    // phrase du lead : thème dans les sections « a », sinon une phrase par nom de section (on la reconnaît quand elle revient)
    const th = swTheme(st.user || k.theme);
    if (sc.air && th) st.ph = th;
    else { if (!st.phr[name]) st.phr[name] = swPhrase(k, st, k.P); st.ph = st.phr[name] }
  },

  bar(k, st) {
    if (k.hold) return;
    // la basse mute sur un pas faible, puis revient chez elle un pas à la fois
    if (k.chance(.08 + k.M.drift * .25)) st.mutB = true;
    if (st.mutB) { st.mutB = false; swMutBass(k, st) }
    if (k.chance(.2)) { const i = (k.rnd() * 16) | 0; st.bp[i] = st.home[i] }
    if (k.sec.bi % 4 == 0 && k.sec.bi > 0 && k.chance(.3 + k.M.drift * .4)) swVaryPhrase(k, st.ph);
  },

  vary(k, st, amt) { swMutBass(k, st); if (amt > .3) swVaryPhrase(k, st.ph); if (amt > .5 && k.chance(.3)) st.ai += 1 },

  step(k, st) {
    const { s, M } = k, x = st.x, sc = k.sec, E = M.energy, t = k.t + (s % 2 == 1 ? st.sw * k.sd : 0), sd = k.sd;
    const L = c => (k.lay(c) && st.drop != c) || (st.add == c && !sc.brk);
    // --- accord courant ---
    const pos = (sc.bi * 16 + s) % st.prog.total; let ci = 0; for (let i = 0; i < st.prog.length; i++) if (pos >= st.prog[i].at) ci = i;
    const C = st.prog[ci], key = k.key + st.tr, changed = ci != st.ci;
    if (changed) { st.ci = ci; st.ch = { root: key + C.r, q: C.q, pcs: C.q.map(i => (key + C.r + i) % 12), left: C.at + C.len - pos } ; swVoice(k, st) }
    const ch = st.ch;

    // --- batterie ---
    if (L('d')) swDrums(k, st, t, s, E, x, sc);

    // --- basse (degrés d'accord) ---
    if (L('b') && !k.waiting) {
      const code = st.bp[s];
      if (code != '.' && code != '-') {
        let n = 1; while (s + n < 16 && st.bp[s + n] == '-') n++;
        let root = ch.root; while (root > 45) root -= 12; while (root < 31) root += 12;
        const m = root + swIv(ch.q, code), acc = s % 4 == 0;
        k.note('bass', t, m, (acc ? .34 : .27) * (.85 + .2 * E), { d: n > 1 ? n * sd * .95 : sd * .8, acc: acc && E > .6 });
      }
    }

    // --- nappes / cuivres ---
    if (L('h')) {
      if (changed && !st.stb) { const d = Math.max(.4, ch.left * sd - .02); st.voicing.forEach((m, i) => k.note('pad', t, m, .085, { d, a: x.pa ?? .06, pan: (i - 1.5) * .3, nr: i > 0 })) }
      if (st.stb) {
        const pat = st.stb; if (pat[s] == 'x' && (E > .45 || s % 8 == 0)) st.voicing.forEach((m, i) => k.note('stab', t, m, .1 * (s % 4 == 0 ? 1 : .85), { d: sd * 1.6, pan: (i - 1.5) * .3, nr: i > 0 }));
        if (changed && E > .3) st.voicing.slice(0, 3).forEach((m, i) => k.note('pad', t, m - 12 >= 48 ? m - 12 : m, .05, { d: Math.max(.4, ch.left * sd - .02), a: .3, pan: (i - 1) * .5, nr: 1, prio: 0 }));
      }
    }

    // --- arpège ---
    if (L('m')) {
      const rate = x.ar || 2; let play = s % rate == 0; if (rate == 1 && M.density < .35 && s % 2 == 1) play = false;
      if (play) {
        const N = st.arpN, i = st.ai++, ap = x.ap || 'up'; let m;
        if (ap == 'up') m = N[i % N.length]; else if (ap == 'ud') { const p = 2 * N.length - 2, j = i % p; m = N[j < N.length ? j : p - j] }
        else if (ap == 'oct') { const r = N[0], f = N[2] || N[1]; m = [r, r + 12, f, r + 12][i % 4] } else m = k.pick(N);
        if (E > .85 && i % 4 == 3) m += 12;
        k.note('arp', t, m, .075 * (.7 + .3 * k.acc(s)) * (.8 + .3 * E), { d: sd * rate * .9, pan: ((i % 4) - 1.5) * .25, dl: x.ap == 'oct' ? .2 : .35 });
      }
    }

    // --- lead : thème ou phrase ; la caresse fait entrer le soliste n'importe où ---
    const leadOn = L('l'), chant = !leadOn && k.bar < st.chantUntil;
    if ((leadOn || chant) && st.ph) {
      const a = st.ph, p = (sc.bi * 16 + s) % a.L, n = a[p], bar = (p / 16) | 0;
      if (n && !(a.rest && a.rest[bar])) {
        let m = k.deg(n.d, st.lo) + st.tr; m = n.th ? (n.len >= 4 ? swSnap(m, ch, false) : m) : swSnap(m, ch, s % 4 == 0);
        const legato = st.leadEnd == k.st && st.lastLead != null && Math.abs(m - st.lastLead) <= 7;
        k.note(chant ? 'chant' : 'lead', t, m, .14 * (.85 + .2 * E), { d: n.len * sd * .96, gl: legato ? st.lastLead : 0, pan: .1 });
        st.lastLead = m; st.leadEnd = k.st + n.len;
      }
    }

    // --- texture : syndrum « piou », cymbale à l'envers avant une section plus forte ---
    if (L('t')) {
      if (x.pew && s == 14 && sc.bi % 4 == 3 && k.chance(.7)) k.drum('perc', t, .22, { f: k.pick([700, 900, 1200]), pan: k.pick([-.5, .5]) });
      if (s == 0 && sc.bi == sc.b - 1 && !sc.bld) k.note('tex', t, 60, .05, { d: 16 * sd, nr: 1 });
    }
  },

  fill(k, st) { swFill(k, st, k.t, 10) },

  gesture(k, st, ev) {
    if (ev.type == 'stroke') { st.chantUntil = k.bar + 4; return false }       // caresse : le soliste entre pour 4 mesures
    if (ev.type == 'tap3' && ev.notes && ev.notes.length >= 3) {             // trois tapes : le motif devient le thème
      const o0 = ev.notes[0].o || 0; st.user = ev.notes.map((z, i, a) => ({ d: z.d, at: (z.o || 0) - o0, len: Math.max(1, ((a[i + 1] ? a[i + 1].o : (z.o || 0) + 4) - (z.o || 0))) }));
      st.phr = {}; return false;
    }
    return false;
  },
});

// ---------------------------------------------------------------------------------------------
function swMutBass(k, st) {
  if (st.bname == 'lent' || st.bname == 'rol') return;
  let s = 1 + 2 * ((k.rnd() * 8) | 0); if (k.chance(.5)) s = 2 + 4 * ((k.rnd() * 4) | 0);
  if (st.bp[s] == '-' || st.bp[s + 1] == '-') return;
  if (st.bp[s] != '.') st.bp[s] = k.chance(.3) ? '.' : k.pick(['R', 'O', '5', '7', 'U']); else st.bp[s] = k.pick(['R', 'O']);
}
// accord → voicing serré autour du centre (les notes communes restent : liaison des voix), arpège sur deux octaves
function swVoice(k, st) {
  const ch = st.ch; let ivs = ch.q.slice(); if (ivs.length > 4) ivs = [ivs[1], ivs[2], ivs[3], ivs[4]]; else if (ivs.length == 3 && k.M.tension > .55) ivs.push(14);
  const c = st.pc, v = []; for (const iv of ivs) { const pc = (ch.root + iv) % 12; let n = swNear(c, pc); while (v.includes(n)) n += 12; v.push(n) }
  st.voicing = v.sort((a, b) => a - b);
  const N = [], base = 57 + (st.x.ab || 0); for (let o = 0; o < 2; o++) for (const iv of ch.q.slice(0, 4)) { const n = swNear(base + 6 + 12 * o, (ch.root + iv) % 12); if (!N.includes(n)) N.push(n) }
  st.arpN = N.sort((a, b) => a - b);
}
function swFill(k, st, t0, from) { // cascade de toms Simmons + caisse claire
  const sd = k.sd, F = [260, 200, 160, 125, 100, 80];
  for (let j = from, i = 0; j < 16; j++, i++) { if (j % 2 == 1 && from < 12) continue; k.drum('tom', t0 + j * sd, .45 + .05 * i, { f: F[Math.min(F.length - 1, i)], pan: .5 - i * .2 }) }
  k.drum('snare', t0 + 15 * sd, .4, { g: .9 });
}
function swDrums(k, st, t, s, E, x, sc) {
  const dk = x.dk || 'four', bld = sc.bld, bar = sc.bi, last = bar == sc.b - 1;
  // montée : roulement de caisse claire qui accélère, le kick se tait la dernière mesure
  if (bld) {
    const p = sc.pos, every = p < .5 ? 4 : p < .75 ? 2 : 1;
    if (s % every == 0) k.drum('snare', t, .18 + .4 * p, { g: .3 });
    if (!last && s % 4 == 0) k.drum('kick', t, .85);
    if (s % 2 == 0) k.drum('hat', t, .05 + .05 * p);
    return;
  }
  // grosse caisse
  if (dk == 'ht') { if (s == 0 || (s == 10 && E > .5)) k.drum('kick', t, .9) }
  else if (dk == 'sparse') { if (s == 0 || (s == 8 && E > .4) || (s == 11 && E > .75)) k.drum('kick', t, .85) }
  else if (s % 4 == 0 && (E > .22 || s == 0)) k.drum('kick', t, s == 0 ? .95 : .88);
  // caisse claire (dans la réverbe à porte), clap en renfort
  const sn = dk == 'ht' ? s == 8 : dk == 'sparse' ? s == 12 && E > .5 : (s == 4 || s == 12);
  if (sn && E > .3) { k.drum('snare', t, .55); if (x.cl || E > .75) k.drum('clap', t, .3) }
  // charlestons
  const hats = dk == 'sparse' ? E > .55 && s % 4 == 2 : E > .28 && (s % 2 == 0 || E > .66 || k.M.density > .65);
  if (hats) k.drum('hat', t, (s % 4 == 2 ? .07 : .045) * (.7 + .5 * E));
  if (x.oh && s % 4 == 2 && E > .45) k.drum('ohat', t, .06);
  if (E > .82 && s % 2 == 1) k.drum('shaker', t, .035);
  // crash au début des sections fortes, et quand on danse au-delà du plan
  if (s == 0 && ((bar == 0 && sc.e > .6) || (E > .97 && bar % 8 == 0))) k.drum('crash', t, .45);
  // fills : fin de section (toms Simmons) ; pièces « toms » : un roulement toutes les 4 mesures
  if (last && s == 12 && sc.b >= 8 && (E > .5 || x.toms) && !k.hold) swFill(k, st, t - 12 * k.sd, 12);
  else if (x.toms && bar % 4 == 3 && s == 14 && E > .6) { k.drum('tom', t, .4, { f: 180 }); k.drum('tom', t + k.sd, .45, { f: 120 }) }
}
})();
