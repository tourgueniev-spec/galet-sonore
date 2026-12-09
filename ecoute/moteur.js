(function (G) {
'use strict';
const GALET = G.GALET = G.GALET || {};
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const hashS = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h | 1 };
function rng(seed) { let s = seed | 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
GALET.util = { cl, mtof, hashS, rng };

// ---------- gammes (mêmes noms que galet-v1.html) ----------
const MODEN = GALET.MODEN = { phr: [0,1,3,5,7,8,10], aeo: [0,2,3,5,7,8,10], dor: [0,2,3,5,7,9,10], ion: [0,2,4,5,7,9,11], lyd: [0,2,4,6,7,9,11], mix: [0,2,4,5,7,9,10],
  hmin: [0,2,3,5,7,8,11], hij: [0,1,4,5,7,8,10], pmin: [0,3,5,7,10], pmaj: [0,2,4,7,9], wt: [0,2,4,6,8,10], hexA: [0,2,4,5,7,9], hexB: [0,2,3,5,7,10], loc: [0,1,3,5,6,8,10] };
MODEN.maj = MODEN.ion; MODEN.min = MODEN.aeo;

// ---------- pièces : Q identique à la V1 ----------
GALET.Q = (n, bpm, key, mo, f, ins = '', x = {}, air = '') => ({ n, bpm, key, mo, f, x, air,
  ins: Object.fromEntries(ins.split(' ').filter(Boolean).map(s => { const [k, v] = s.split(':'); return [k, v.split('/')] })) });

// Forme : "NOM mesures couches [!] [^] [a] [tN] [cA,B] [pN] [eN]" | … | @retour
function parseForm(str) {
  const secs = []; let loop = 0;
  for (const p of str.split('|')) {
    const q = p.trim(); if (!q) continue;
    if (q[0] == '@') { loop = +q.slice(1); continue }
    const tk = q.split(/\s+/), s = { n: tk[0], b: +tk[1] || 4, l: tk[2] || 'dbmhlt', brk: false, bld: false, air: false, tr: 0, ch: null, ph: 0, e: null };
    for (const x of tk.slice(3)) {
      if (x == '!') s.brk = true; else if (x == '^') s.bld = true; else if (x == 'a') s.air = true;
      else if (x[0] == 't') s.tr = +x.slice(1); else if (x[0] == 'c') s.ch = x.slice(1).split(',').map(Number);
      else if (x[0] == 'p') s.ph = +x.slice(1); else if (x[0] == 'e') s.e = cl(+x.slice(1) / 9);
    }
    if (s.e == null) { const n = new Set(s.l.replace(/[^dbmhlt]/g, '')).size; s.e = cl(.12 + .62 * n / 6 + (s.l.includes('d') ? .18 : 0)); if (s.brk) s.e = Math.min(s.e, .22) }
    secs.push(s);
  }
  if (!secs.length) secs.push({ n: 'A', b: 8, l: 'dbmhlt', brk: false, bld: false, air: false, tr: 0, ch: null, ph: 0, e: .7 });
  return { secs, loop: Math.min(loop, secs.length - 1) };
}
GALET.parseForm = parseForm;
function parseTheme(a, spb) { if (!a) return []; let o = 0; const n = []; for (const tok of a.split(' ')) { const [d, l] = tok.split(':'); const len = +(l || 2); if (d != 'r') n.push({ d: +d, at: o, len }); o += len } return n }

// ---------- styles ----------
GALET.STYLES = GALET.STYLES || []; GALET.byId = GALET.byId || {};
const DEF = { fam: 'RYTHMES', bpm: 120, div: 4, swing: 0, kit: '909', groove: 'droit', ens: {}, layers: {}, prio: {}, voices: {}, pieces: [], map: {}, evolve: true };
GALET.style = function (d) {
  const def = Object.assign({}, DEF, d);
  def.mix = Object.assign({ rv: .25, fb: .25, trim: 2, dl: .75 }, d.mix);
  def.transition = Object.assign({ piece: def.fam == 'AMBIANT' ? 'fondu' : 'filtre', style: def.fam == 'AMBIANT' ? 'fondu' : 'mix' }, d.transition);
  if (def.waitForDancer == null) def.waitForDancer = def.fam == 'RYTHMES';
  if (!def.pieces.length) def.pieces = [GALET.Q(def.id, def.bpm, 48, 'aeo', 'A 8 dbmhlt|B 8 dbmhlt|@0')];
  const i = GALET.STYLES.findIndex(s => s.id == def.id); if (i >= 0) GALET.STYLES[i] = def; else GALET.STYLES.push(def);
  GALET.byId[def.id] = def; if (GALET.onRegister) GALET.onRegister(def); return def;
};

// ---------- gabarits de groove : accent par pas (0..1) ----------
GALET.GROOVES = {
  droit:   [1, .25, .55, .3, .85, .25, .55, .3, .95, .25, .55, .3, .85, .25, .55, .35],
  house:   [1, .2, .7, .35, .9, .2, .75, .35, 1, .2, .7, .35, .9, .2, .8, .4],
  shuffle: [1, .2, .6, .45, .85, .2, .6, .45, .95, .2, .6, .45, .85, .2, .6, .5],
  dembow:  [1, .3, .4, .8, .6, .3, .9, .3, 1, .3, .4, .8, .6, .3, .9, .3],
  ternaire:[1, .35, .6, .85, .35, .6, .95, .35, .6, .85, .35, .65],
  teental: [1, .3, .5, .3, .8, .3, .5, .3, .9, .3, .5, .3, .7, .3, .5, .4],
};

// ---------- branchement capteurs → macros (poids, surchargeables par style.map) ----------
// sources : plan build dance motion x y yInv tiltX light dark amb stroke strokeFast impulse brk energy
GALET.MAP = {
  energy:  { base: 0, plan: .9, dance: .35, amb: .08, strokeFast: .15 }, // assis : ≈ 0,9 au sommet d'une pièce (e9) ; la danse pousse au-delà du plan
  density: { base: .12, energy: .5, motion: .22, amb: .25, strokeFast: .2 },
  bright:  { base: .08, light: .5, yInv: .28, stroke: .3, energy: .18 },
  tension: { base: 0, build: .85, tiltX: .35 },
  space:   { base: .72, amb: -.42, brk: .3, dark: .18, energy: -.2 },
  drift:   { base: .02, motion: .35, impulse: .5 },
};
const MACROS = ['energy', 'density', 'bright', 'tension', 'space', 'drift'];
const TAU = { energy: 1.2, density: .3, bright: .4, tension: .3, space: .8, drift: .2 };

// ---------- danse : périodicité de l'accéléromètre ----------
function Dance() {
  const N = 200, buf = new Float32Array(N); // 4 s à 50 Hz
  const D = { w: 0, nextT: 0, last: 1, lastA: 0, rms: 0, conf: 0, bpm: 0, intensity: 0, lastDanceT: -1e9, stillSince: null, stillSent: false, lastBounce: 0 };
  D.feed = (mag, tMs) => { if (!D.nextT) D.nextT = tMs; D.last = mag; while (D.nextT <= tMs) { buf[D.w % N] = D.last; D.w++; D.nextT += 20 } };
  D.analyze = tMs => {
    if (D.w < N) return null; let m = 0; for (let i = 0; i < N; i++) m += buf[i]; m /= N;
    let e = 0; const x = D.x || (D.x = new Float32Array(N)); for (let i = 0; i < N; i++) { x[i] = buf[(D.w + i) % N] - m; e += x[i] * x[i] }
    D.rms = Math.sqrt(e / N); D.intensity = cl((D.rms - .04) / .3);
    let best = 0, bl = 0; const r = D.r || (D.r = new Float32Array(52));
    for (let L = 14; L <= 51; L++) { let s = 0; for (let i = 0; i + L < N; i++) s += x[i] * x[i + L]; r[L] = e > 1e-9 ? s / e * N / (N - L) : 0; if (L >= 15 && L <= 50 && r[L] > best) { best = r[L]; bl = L } }
    D.conf = cl(best);
    if (bl) { const a = r[bl - 1], b = r[bl], c = r[bl + 1], den = a - 2 * b + c, off = den ? cl(.5 * (a - c) / den, -.5, .5) : 0; D.bpm = 60 / ((bl + off) * .02) }
    const dancing = D.conf > .4 && D.intensity > .12; if (dancing) D.lastDanceT = tMs;
    if (D.rms < .02) { if (D.stillSince == null) D.stillSince = tMs } else { D.stillSince = null; D.stillSent = false }
    return dancing;
  };
  D.level = () => D.intensity * (D.conf > .3 ? 1 : .4);
  return D;
}

// =====================================================================================
// Moteur
// =====================================================================================
GALET.engine = function (host) {
  const E = { host, cur: null, outs: [], dead: [], M: {}, raw: {}, pending: null, budget: 32, follow: false, dance: Dance(), voices: [], fillReq: false, tNow: 0, lastAn: 0, log: [] };
  MACROS.forEach(m => E.M[m] = m == 'space' ? .6 : .3);
  Object.assign(E.M, { motion: 0, x: .5, y: .5, light: .5, amb: .25, stroke: 0, dance: 0 });
  E.setBudget = b => { E.budget = b == 'esp32' ? 12 : b == 'web' ? 32 : +b || 32 };

  // ---------- instance : un style + une pièce, avec son état, son bus et son hasard ----------
  function makeInstance(def, pi) {
    const ctx = host.ctx, I = { def, pi: 0, P: null, F: null, si: 0, sb: 0, bars: 0, st: null, waiting: true, forceLay: null, gone: false };
    I.bus = ctx.createGain(); I.lp = ctx.createBiquadFilter(); I.lp.type = 'lowpass'; I.lp.frequency.value = 20000; I.lp.Q.value = .9;
    I.bus.connect(I.lp); I.lp.connect(host.out());
    I.k = makeKit(I); loadPiece(I, pi); return I;
  }
  function loadPiece(I, pi, t) {
    const def = I.def, L = def.pieces; I.k.t = t ?? Math.max(E.tNow || 0, host.ctx.currentTime); // init et free reçoivent l'heure réelle du changement
    if (I.st && def.free) try { def.free(I.k, I.st, 'piece') } catch (e) { console.error(e) }
    pi = pi == null ? 0 : ((pi % L.length) + L.length) % L.length;
    const P = L[pi]; I.pi = pi; I.P = P; I.F = parseForm(P.f); I.si = 0; I.sb = 0; I.bars = 0; I.forceLay = null; I.started = false;
    I.rnd = rng(hashS(def.id + P.n)); I.div = P.div || def.div; I.theme = parseTheme(P.air, 4 * I.div);
    I.orc = {}; const ens = def.ens || {}; for (const r in ens) { const opts = P.ins[r] || ens[r]; I.orc[r] = [opts[(I.rnd() * opts.length) | 0]] }
    for (const r in P.ins) if (!I.orc[r]) I.orc[r] = [P.ins[r][0]];
    I.bpm = P.bpm || def.bpm; secCtx(I);
    try { I.st = def.init ? def.init(I.k, P) || {} : {} } catch (e) { console.error(def.id, 'init', e); I.st = {} }
    if (host.onPiece) host.onPiece(def, pi, P, orcLabel(I));
  }
  const orcLabel = I => { const ks = Object.keys(I.orc); const k = I.def.lead || ks[0]; return k && I.orc[k] ? I.orc[k].map(n => (host.label && host.label(n)) || n).join(' + ') : '' };
  function secCtx(I) { const s = I.F.secs[I.si]; I.sec = s; I.key = I.P.key + s.tr; I.scale = MODEN[I.P.mo] || MODEN.aeo }
  function planE(I) { const s = I.sec, pos = (I.sb + (I.k.s || 0) / (4 * I.div)) / s.b; if (!s.bld) return s.e; const nx = I.F.secs[I.si + 1] || I.F.secs[I.F.loop]; return s.e + (Math.max(nx.e, s.e + .2) - s.e) * pos * pos }

  // ---------- le kit k ----------
  function makeKit(I) {
    const k = { t: 0, s: 0, st: 0, bar: 0, spb: 16, sd: .1, div: 4, bpm: 120, beat: 0, down: true, M: E.M, p: { dens: 0, br: 0, mut: 0, space: 0, pan: 0 }, sec: null, P: null, key: 48, scale: MODEN.aeo, chord: 0, hold: false, theme: [] };
    k.lay = c => layerOn(I, c);
    k.rnd = () => I.rnd(); k.pick = a => a[(I.rnd() * a.length) | 0]; k.chance = p => I.rnd() < p;
    k.deg = (d, oct = 0) => { const sc = k.scale, n = sc.length, o = Math.floor(d / n); return k.key + 12 * (oct + o) + sc[((d % n) + n) % n] };
    k.triad = (d, n = 3, oct = 0) => { const r = []; for (let j = 0; j < n; j++) r.push(k.deg(d + 2 * j, oct)); return r };
    k.acc = s => { const g = GALET.GROOVES[I.def.groove] || GALET.GROOVES.droit; return g[(s ?? k.s) % g.length] };
    k.note = (role, t, m, v, o = {}) => note(I, role, t, m, v, o);
    k.drum = (type, t, v, o = {}) => drum(I, type, t, v, o);
    k.route = (n, pan = 0, rv = 0, dl = 0) => route(I, n, pan, rv, dl);
    k.bus = { get ctx() { return host.ctx }, out: I.bus, get revIn() { return host.revIn() }, get dlyIn() { return host.dlyIn() }, route: k.route, mtof, noise: () => noiseBuf() };
    k.voice = (prio = 1, d = .5, t = k.t) => budgetOk(prio, t, d); // voix propres : réserver une place dans le budget (false = ne pas jouer)
    k.ring = (m, pan, v, t) => host.ring && host.ring(m, pan || 0, v || 0, t ?? k.t);
    k.go = (what, opts) => E.go(what, opts);
    k.fx = {
      throw: beats => host.throw && host.throw(60 / k.bpm * (beats || 3)),
      sweep: (bars = 1, up = false, t = k.t) => { const f = I.lp.frequency, d = bars * k.spb * k.sd; f.cancelScheduledValues(t); f.setValueAtTime(up ? 300 : f.value || 20000, t); f.exponentialRampToValueAtTime(up ? 20000 : 300, t + d) },
      riser: (bars = 2, v = .08, t = k.t) => riser(I, t, bars * k.spb * k.sd, v),
      duck: (q = .5, t = k.t) => { const g = I.bus.gain; g.cancelScheduledValues(t); g.setValueAtTime(I.gainNow ?? 1, t); g.linearRampToValueAtTime((I.gainNow ?? 1) * (1 - q), t + .01); g.linearRampToValueAtTime(I.gainNow ?? 1, t + k.sd * 2.5) },
    };
    return k;
  }
  function route(I, n, pan, rv, dl) {
    const ctx = host.ctx, p = ctx.createStereoPanner(); p.pan.value = cl(pan, -1, 1); n.connect(p); p.connect(I.bus);
    if (rv) { const g = ctx.createGain(); g.gain.value = rv; p.connect(g); g.connect(host.revIn()) }
    if (dl) { const g = ctx.createGain(); g.gain.value = dl; p.connect(g); g.connect(host.dlyIn()) }
  }
  let NB = null, NBctx = null;
  function noiseBuf() { const ctx = host.ctx; if (NB && NBctx === ctx) return NB; NBctx = ctx; NB = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = NB.getChannelData(0); const r = rng(7); for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1; return NB }
  function riser(I, t, d, v) { const ctx = host.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf(); s.loop = true; f.type = 'bandpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(9000, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + d * .95); g.gain.linearRampToValueAtTime(0, t + d + .02);
    s.connect(f); f.connect(g); route(I, g, 0, .4, 0); s.start(t); s.stop(t + d + .05) }

  // ---------- couches : forme + énergie vivante ----------
  const LORDER = ['d', 'b', 'm', 'h', 't', 'l'];
  function layerOn(I, c) {
    const base = I.forceLay != null ? I.forceLay : I.sec.l;
    if (E.waiting && I.def.waitForDancer && c == 'b') return false; // on a arrêté de danser : basse et grosse caisse attendent (voir drum)
    if (base.includes(c)) return true;
    const ex = E.M.energy - .9 * planE(I); if (ex < .1 || I.forceLay != null) return false;
    const miss = LORDER.filter(x => !base.includes(x)); return miss.indexOf(c) >= 0 && miss.indexOf(c) < (ex > .25 ? 2 : 1);
  }

  // ---------- budget de voix ----------
  const RESERVE = [.5, .7, .85, 1];
  function budgetOk(prio, t, d) {
    const v = E.voices; for (let i = v.length - 1; i >= 0; i--) if (v[i] < t) v.splice(i, 1);
    if (v.length >= E.budget * RESERVE[cl(prio | 0, 0, 3)]) { E.refused = (E.refused || 0) + 1; return false }
    v.push(t + d); return true;
  }

  function note(I, role, t, m, v, o) {
    const def = I.def, lay = def.layers[role]; if (lay && !layerOn(I, lay)) return false;
    const names = I.orc[role] || [role], prio = o.prio ?? def.prio[role] ?? 1, d = o.d ?? I.k.sd * 2;
    if (!budgetOk(prio, t, d + Math.min(.4, d))) return false; // queue proportionnelle à la note
    if (I.def.human) t += (I.rnd() - .5) * .006;
    names.forEach((name, j) => { const vv = names.length > 1 ? v * .72 : v, oo = j ? Object.assign({}, o, { pan: cl((o.pan || 0) + .3, -1, 1) }) : o; play(I, name, t + (j ? .006 : 0), m, vv, oo, role) });
    if (!o.nr) I.k.ring(m, o.pan || 0, o.rk || 0, t);
    return true;
  }
  function play(I, name, t, m, v, o, role) {
    const def = I.def;
    try {
      if (def.voices[name]) return def.voices[name](I.k, t, m, v, o);
      if (GALET.VOICES[name]) return GALET.VOICES[name](I.k, t, m, v, o);
      if (host.inst && host.inst(name)) return host.withOut(I.bus, () => host.inst(name)(t, m, v, o));
      const fb = GALET.FALLBACK[name] || GALET.FALLBACK[(def.layers[role] || 'm')] || 'pluck';
      return GALET.VOICES[fb](I.k, t, m, v, o);
    } catch (e) { console.error(def.id, name, e) }
  }
  function drum(I, type, t, v, o) {
    if (!layerOn(I, 'd')) return false; if (E.waiting && I.def.waitForDancer && (type == 'kick' || type == 'snare' || type == 'clap')) return false; if (!budgetOk(o.prio ?? 3, t, .3)) return false;
    const kit = GALET.DRUMS[o.kit || I.def.kit] || GALET.DRUMS['909'], fn = kit[type] || GALET.DRUMS['909'][type];
    if (fn) { try { fn(I.k, t, v, o) } catch (e) { console.error(e) } }
    if (I.def.pump && type == 'kick') I.k.fx.duck(I.def.pump, t);
    return true;
  }

  // ---------- macros ----------
  E.update = (dt, tMs) => {
    const sn = host.sensors(), R = E.raw; Object.assign(R, sn);
    const D = E.dance; if (tMs - E.lastAn > 250) { E.lastAn = tMs; const dancing = D.analyze(tMs);
      if (dancing && tMs - D.lastBounce > 2000) { D.lastBounce = tMs; E.event({ type: 'bounce', bpm: D.bpm, conf: D.conf }) }
      if (D.stillSince != null && tMs - D.stillSince > 8000 && !D.stillSent) { D.stillSent = true; E.event({ type: 'still' }) } }
    const moveOk = !sn.inf || sn.inf == 'tout' || sn.inf == 'mouvement';
    const danceLvl = moveOk ? D.level() : 0;
    E.waiting = moveOk && tMs - D.lastDanceT < 20000 && D.stillSince != null && tMs - D.stillSince > 3000 && tMs - D.lastDanceT > 3000;
    if (host.hold()) return;
    const I = E.cur; const sec = I && I.sec;
    const src = { plan: I ? planE(I) : .5, build: sec && sec.bld ? (I.sb + 1) / sec.b : 0, dance: danceLvl, motion: sn.motion || 0, x: sn.x ?? .5, y: sn.y ?? .5, yInv: 1 - (sn.y ?? .5),
      tiltX: Math.abs((sn.x ?? .5) - .5) * 2, light: sn.light ?? .5, dark: (sn.light ?? .5) < .08 ? 1 : 0, amb: sn.amb ?? .25, stroke: sn.stroke || 0, strokeFast: sn.strokeFast || 0, impulse: sn.impulse || 0, brk: sec && sec.brk ? 1 : 0 };
    const map = I && I.def.map || {};
    for (const m of MACROS) {
      const w = Object.assign({}, GALET.MAP[m], map[m]); let v = w.base || 0;
      for (const s in w) if (s != 'base') v += w[s] * (s == 'energy' ? E.M.energy : (src[s] || 0));
      const k = 1 - Math.exp(-dt / TAU[m]); E.M[m] += (cl(v) - E.M[m]) * k;
    }
    Object.assign(E.M, { motion: src.motion, x: src.x, y: src.y, light: src.light, amb: src.amb, stroke: src.stroke, dance: danceLvl });
    // suivre le danseur : le tempo glisse vers le sien (×½, ×1, ×2), ±12 % autour du tempo de la pièce
    if (I && !E.glide) { let target = null; if (E.follow && moveOk && D.conf > .45 && D.intensity > .15 && tMs - D.lastDanceT < 4000) {
        const c = [D.bpm / 2, D.bpm, D.bpm * 2].sort((a, b) => Math.abs(a - I.bpm) - Math.abs(b - I.bpm))[0]; if (Math.abs(c / I.bpm - 1) < .12) { target = c; E.followed = true } }
      if (target == null && E.followed) target = I.bpm;
      if (target != null) { const b = host.bpm(); if (Math.abs(target - b) > .05) host.setBpm(b + cl(target - b, -1.5 * dt, 1.5 * dt)); else if (target == I.bpm) E.followed = false } }
  };
  E.accel = (mag, tMs) => E.dance.feed(mag, tMs);

  // ---------- événements ----------
  E.event = ev => {
    const I = E.cur; if (!I) return; if (host.hold() && ev.type != 'bounce' && ev.type != 'still') return;
    if (I.def.gesture) { I.k.t = Math.max(E.tNow || 0, host.ctx.currentTime); try { if (I.def.gesture(I.k, I.st, ev) === true) return } catch (e) { console.error(e) } }
    if (ev.type == 'shake') { host.tapeStop && host.tapeStop(); E.go('piece', { i: 'hasard', when: 'now', how: 'cut', quiet: false }) }
    else if (ev.type == 'hit') E.fillReq = true;
  };

  // ---------- transitions ----------
  E.go = (what, o = {}) => { const I = E.cur; if (!I) return; let i = o.i ?? '+1';
    if (what == 'piece') { const L = I.def.pieces.length; i = i == 'hasard' ? (L < 2 ? I.pi : (I.pi + 1 + ((Math.random() * (L - 1)) | 0)) % L) : typeof i == 'string' ? I.pi + (+i) : i }
    const when = o.when || 'phrase', how = o.how || (what == 'piece' ? I.def.transition.piece : I.def.transition.style);
    let at = I.bars + 1; if (when == 'now') at = -1; else if (when == 'phrase') { at = Math.ceil((I.bars + 1) / 4) * 4; if (at - I.bars < 2) at += 4 }
    E.pending = { what, i, how, at, prepared: false };
  };
  function prepare(I, p, t) { if (p.prepared) return; p.prepared = true; const k = I.k;
    if (p.how == 'filtre') k.fx.sweep(1, false, t); else if (p.how == 'break') I.forceLay = 'd'; else if (p.how == 'cut') k.fx.riser(1, .06, t) }
  function execute(p, t) { const I = E.cur; E.pending = null;
    if (p.what == 'piece') {
      if (p.how == 'fondu' || p.how == 'mix') { const b0 = host.bpm(), N = makeInstance(I.def, p.i); crossTo(N, p.how); glideFrom(b0, N, p.how) }
      else { loadPiece(I, p.i, t); I.waiting = false; const k = I.k, f = I.lp.frequency, bar = 4 * I.div * (60 / host.bpm() / I.div); f.cancelScheduledValues(t);
        if (p.how == 'filtre') { f.setValueAtTime(300, t); f.exponentialRampToValueAtTime(20000, t + bar) } else f.setValueAtTime(20000, t);
        if (p.how == 'cut' || p.how == 'break') drum(I, 'crash', t, .5, {}) }
    } else if (p.what == 'style') E.enter(p.i, { how: p.how });
  }
  // fondu : l'ancienne instance baisse pendant 2 mesures pendant que la nouvelle monte ; mix : idem + tempo qui glisse
  function crossTo(N, how) { const O = E.cur; E.cur = N; N.waiting = true; N.cross = how; if (O) { O.leaving = true; E.outs.push(O) } }
  E.enter = (id, o = {}) => {
    const def = typeof id == 'string' ? GALET.byId[id] : GALET.STYLES[id]; if (!def) return;
    const O = E.cur, b0 = host.bpm(); let pi = o.piece ?? (def.lastPiece ?? ((Math.random() * def.pieces.length) | 0));
    const N = makeInstance(def, pi); E.pending = null;
    if (!O) { E.cur = N; return N }
    let how = o.how || def.transition.style; if (O.div != N.div && how == 'mix') how = 'fondu';
    if (how == 'cut') { kill(O, .05); E.cur = N; return N }
    crossTo(N, how); glideFrom(b0, N, how); return N;
  };
  // mix : le tempo glisse de l'ancien au nouveau sur 2 mesures (si l'écart est < 15 %, sinon il change sur le 1)
  function glideFrom(b0, N, how) { if (how == 'mix' && Math.abs(N.bpm / b0 - 1) < .15) { host.setBpm(b0); E.glide = { from: b0, to: N.bpm, bars: 2, b: 0 } } else { E.glide = null; host.setBpm(N.bpm) } }
  E.leave = () => { if (E.cur) kill(E.cur, .4); E.outs.forEach(o => kill(o, .2)); E.cur = null; E.outs = []; E.pending = null; E.glide = null };
  function kill(I, fade) { if (I.gone) return; I.gone = true; const ctx = host.ctx, n = Math.max(ctx.currentTime, E.tNow || 0), g = I.bus.gain; g.cancelScheduledValues(n); g.setValueAtTime(g.value, n); g.linearRampToValueAtTime(0, n + fade);
    if (I.def.free) try { I.k.t = n; I.def.free(I.k, I.st, 'style') } catch (e) { }
    E.dead.push([n + fade + 6, I]); // débranché plus tard par l'horloge (marche aussi en rendu hors ligne)
    I.def.lastPiece = I.pi }

  // ---------- horloge : appelée à chaque pas par l'hôte ----------
  E.clock = (s, t, sd, absStep) => {
    const I = E.cur; if (!I) return; E.tNow = t;
    while (E.dead.length && E.dead[0][0] < host.ctx.currentTime) { try { E.dead.shift()[1].lp.disconnect() } catch (e) { } } // heure réelle : en rendu hors ligne on ne débranche rien
    const p = E.pending;
    if (p && s == 0 && p.at >= 0 && I.bars + 1 == p.at - 1) prepare(I, p, t);
    if (p && (p.at < 0 || (s == 0 && I.bars + 1 >= p.at))) execute(p, t);
    if (s == 0 && E.glide) { const g = E.glide; g.b++; host.setBpm(g.from + (g.to - g.from) * Math.min(1, g.b / g.bars)); if (g.b >= g.bars) E.glide = null }
    const C = E.cur;
    if (C.waiting && s == 0) { C.waiting = false;
      if (C.cross) { const g = C.bus.gain, d = 2 * 4 * C.div * sd; g.setValueAtTime(0, t); g.linearRampToValueAtTime(1, t + d) } }
    // instances qui partent : continuent de jouer en baissant pendant 2 mesures
    for (let j = E.outs.length - 1; j >= 0; j--) { const O = E.outs[j]; if (O.gone) { E.outs.splice(j, 1); continue }
      if (!O.fadeStart && !C.waiting && s == 0) { O.fadeStart = true; const g = O.bus.gain, d = 2 * 4 * O.div * sd; g.cancelScheduledValues(t); g.setValueAtTime(1, t); g.linearRampToValueAtTime(0, t + d); O.endBar = O.bars + 2 }
      if (O.fadeStart && O.bars >= O.endBar && s == 0) { kill(O, .05); E.outs.splice(j, 1); continue }
      if (O.div == C.div) stepI(O, s, t, sd, absStep) }
    if (!C.waiting) stepI(C, s, t, sd, absStep);
  };
  function stepI(I, s, t, sd, abs) {
    const k = I.k, def = I.def, spb = 4 * I.div;
    if (s == 0 && I.started) { I.bars++; I.sb++; if (I.sb >= I.sec.b) { I.si++; if (I.si >= I.F.secs.length) I.si = I.F.loop; I.sb = 0; I.newSec = true } }
    const first = !I.started; I.started = true;
    if (first) I.newSec = true;
    if (I.newSec) secCtx(I);
    k.s = s; k.st = abs ?? (k.st + 1); k.bar = I.bars; k.spb = spb; k.sd = sd; k.div = I.div; k.bpm = 60 / (sd * I.div); k.beat = Math.floor(s / I.div); k.down = s == 0;
    k.t = t + (def.swing && I.div == 4 && s % 2 == 1 ? def.swing * sd : 0);
    k.P = I.P; k.key = I.key; k.scale = I.scale; k.hold = host.hold(); k.theme = I.theme; k.waiting = !!(E.waiting && def.waitForDancer);
    const sc = I.sec; k.sec = sc; sc.i = I.si; sc.pos = (I.sb + s / spb) / sc.b; k.sec.bi = I.sb; k.chord = sc.ch ? sc.ch[I.sb % sc.ch.length] : 0;
    const M = E.M; k.p.dens = M.density; k.p.br = M.bright; k.p.mut = M.drift; k.p.space = M.space; k.p.pan = (M.x - .5) * 1.6;
    try {
      if (I.newSec) { I.newSec = false; if (def.section) def.section(k, I.st);
        if (sc.brk && def.autoFx !== false) k.fx.throw(3);
        if (sc.bld && def.autoFx !== false) { const d = sc.b * spb * sd; const f = I.lp.frequency; f.cancelScheduledValues(t); f.setValueAtTime(500, t); f.exponentialRampToValueAtTime(20000, t + d); riser(I, t + d * .5, d * .5, .05) } }
      if (s == 0) {
        if (def.bar) def.bar(k, I.st);
        if (!k.hold) {
          if (def.vary && I.rnd() < M.drift * .5) def.vary(k, I.st, M.drift);
          if (def.evolve && I.bars % 16 == 8 && def.ens) evolveOrc(I);
        }
        if (I === E.cur && E.fillReq) { E.fillReq = false; I.fillNow = true }
      }
      if (I.fillNow && s == 0 && def.fill) { I.fillNow = false; def.fill(k, I.st) }
      else if (I.fillNow && !def.fill) I.fillNow = false;
      if (def.step) def.step(k, I.st);
    } catch (e) { if (!I.errLogged) { I.errLogged = true; console.error(def.id, e) } }
  }
  function evolveOrc(I) { const ens = I.P.ins && Object.keys(I.P.ins).length ? Object.assign({}, I.def.ens, I.P.ins) : I.def.ens; const ks = Object.keys(ens).filter(r => ens[r].length > 1); if (!ks.length) return;
    const r = ks[(I.rnd() * ks.length) | 0], o = I.orc[r] || [], x = I.rnd(); let c, n = 0; do { c = ens[r][(I.rnd() * ens[r].length) | 0] } while (o.includes(c) && n++ < 9);
    if (x < .55 || o.length > 1) I.orc[r] = [c]; else I.orc[r] = [o[0], c] }

  E.state = () => { const I = E.cur; if (!I) return {}; return { style: I.def.id, piece: I.pi + 1, name: I.P.n, sec: I.sec.n, bar: I.bars, plan: +planE(I).toFixed(2), orc: JSON.stringify(I.orc), voices: E.voices.length, refused: E.refused || 0,
    M: Object.fromEntries(Object.entries(E.M).map(([a, b]) => [a, +(+b).toFixed(2)])), dance: { bpm: +E.dance.bpm.toFixed(1), conf: +E.dance.conf.toFixed(2), lvl: +E.dance.level().toFixed(2) }, waiting: !!E.waiting, bpm: +host.bpm().toFixed(1), pending: E.pending && E.pending.what + ' ' + E.pending.how } };
  return E;
};

// =====================================================================================
// Synthèse partagée : voix de base (soustractif / FM, peu coûteuses, portables en C)
// Signature commune : (k, t, midi, vel, o) ; o.d durée, o.a attaque, o.pan, o.rv, o.dl
// =====================================================================================
function env(g, t, a, v, d, r = .05) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(0, t + a + d, r + d * .08) }
function osc(ctx, type, f, det = 0) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; return o }
function sub(k, t, m, v, o, types, cut, q, em, a, d, rv, dl) {
  const ctx = k.bus.ctx, f = ctx.createBiquadFilter(), g = ctx.createGain(), end = t + a + d + .6; f.type = 'lowpass'; f.Q.value = q;
  f.frequency.setValueAtTime(Math.min(16000, cut * em), t); f.frequency.exponentialRampToValueAtTime(Math.max(40, cut), t + Math.min(d, .3));
  for (const [ty, det] of types) { const x = osc(ctx, ty, mtof(m), det); x.connect(f); x.start(t); x.stop(end) }
  env(g, t, a, v / Math.sqrt(types.length), d); f.connect(g); k.route(g, o.pan || 0, o.rv ?? rv, o.dl ?? dl);
}
GALET.VOICES = {
  sub:   (k, t, m, v, o) => sub(k, t, m, v * 1.2, o, [['sine', 0]], 4000, .5, 1, .004, o.d || .35, 0, 0),
  basse: (k, t, m, v, o) => sub(k, t, m, v, o, [['sawtooth', 0], ['square', -5]], 180 + k.M.bright * 900, 3, 4, .004, o.d || .25, 0, 0),
  acid:  (k, t, m, v, o) => sub(k, t, m, v, o, [[o.w || 'sawtooth', 0]], 150 + k.M.bright * 1600, 14, (o.acc ? 7 : 4), .003, o.d || .18, .05, .15),
  pluck: (k, t, m, v, o) => sub(k, t, m, v, o, [['sawtooth', -6], ['square', 6]], 500 + k.M.bright * 2500, 2, 5, .002, o.d || .22, .3, .15),
  stab:  (k, t, m, v, o) => sub(k, t, m, v, o, [['sawtooth', -12], ['sawtooth', 12]], 400 + k.M.bright * 2200, 3, 3, .003, o.d || .2, .15, .4),
  pad:   (k, t, m, v, o) => { const d = o.d || 2; sub(k, t, m, v, o, [['sawtooth', -9], ['sawtooth', 9], ['triangle', 0]], 450 + k.M.bright * 1600, .7, 1, o.a ?? d * .3, d * .7, .7, 0) },
  lead:  (k, t, m, v, o) => { const ctx = k.bus.ctx, d = o.d || .4, x = osc(ctx, 'square', mtof(m)), x2 = osc(ctx, 'sawtooth', mtof(m), 7), l = osc(ctx, 'sine', 5.2), lg = ctx.createGain(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(18, t + .3 + d * .3); l.connect(lg); lg.connect(x.detune); lg.connect(x2.detune); f.type = 'lowpass'; f.frequency.value = 900 + k.M.bright * 3500; f.Q.value = 1.5;
    x.connect(f); x2.connect(f); env(g, t, o.a ?? .02, v * .6, d); f.connect(g); k.route(g, o.pan || 0, o.rv ?? .35, o.dl ?? .2); for (const n of [x, x2, l]) { n.start(t); n.stop(t + d + .8) } },
  bell:  (k, t, m, v, o) => { const ctx = k.bus.ctx, f = mtof(m), d = o.d || 2.5, c = osc(ctx, 'sine', f), mo = osc(ctx, 'sine', f * (o.ratio || 3.5)), mg = ctx.createGain(), g = ctx.createGain();
    mg.gain.setValueAtTime(f * (.6 + k.M.bright * 2.5), t); mg.gain.exponentialRampToValueAtTime(f * .02, t + d * .4); mo.connect(mg); mg.connect(c.frequency); c.connect(g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + d); k.route(g, o.pan || 0, o.rv ?? .5, o.dl ?? 0); for (const n of [c, mo]) { n.start(t); n.stop(t + d + .05) } },
  keys:  (k, t, m, v, o) => { const ctx = k.bus.ctx, f = mtof(m), d = o.d || 1, c = osc(ctx, 'sine', f), mo = osc(ctx, 'sine', f), mg = ctx.createGain(), g = ctx.createGain();
    mg.gain.setValueAtTime(f * (1.2 + v * 4), t); mg.gain.exponentialRampToValueAtTime(f * .05, t + .5); mo.connect(mg); mg.connect(c.frequency); c.connect(g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .004); g.gain.setTargetAtTime(0, t + .004, d * .4); k.route(g, o.pan || 0, o.rv ?? .3, o.dl ?? 0); for (const n of [c, mo]) { n.start(t); n.stop(t + d * 2 + .1) } },
  orgue: (k, t, m, v, o) => sub(k, t, m, v, o, [['sine', 0], ['sine', 1200], ['sine', 1902]], 6000, .5, 1, .01, o.d || .5, .4, 0),
};
// instruments de l'orchestre V1 sans hôte (banc d'essai) → voix de base la plus proche ; puis par couche
GALET.FALLBACK = { harpe: 'pluck', koto: 'pluck', kora: 'pluck', guitare: 'pluck', sitar: 'pluck', banjo: 'pluck', pizz: 'pluck', clavecin: 'pluck', luth: 'pluck',
  marimba: 'bell', vibra: 'bell', kalimba: 'bell', celesta: 'bell', glock: 'bell', gender: 'bell', saron: 'bell', cloches: 'bell', steelpan: 'bell', handpan: 'bell', balafon: 'bell', xylo: 'bell',
  piano: 'keys', pianoF: 'keys', rhodes: 'keys', wurli: 'keys', cordes: 'pad', choeur: 'pad', harmonium: 'orgue', orgue: 'orgue', ondes: 'lead', voix: 'lead', flute: 'lead', violon: 'lead',
  violoncelle: 'lead', basse: 'basse', guembri: 'basse', cbarco: 'basse', contrebasse: 'basse',
  b: 'basse', h: 'pad', l: 'lead', m: 'pluck', t: 'bell', d: 'pluck' };

// ---------- batteries communes : 909, 808, acoustique, mains ----------
function nz(k, t, type, fq, v, d, pan = 0, rv = 0, q) { const ctx = k.bus.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = k.bus.noise(); f.type = type; f.frequency.value = fq; f.Q.value = q ?? (type == 'bandpass' ? 3 : .7);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .001); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(f); f.connect(g); k.route(g, pan, rv, 0); s.start(t, Math.random() * .5); s.stop(t + d + .05) }
function tone(k, t, f0, f1, dz, v, d, type = 'sine', pan = 0, drive = 0) { const ctx = k.bus.ctx, o = osc(ctx, type, f0), g = ctx.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dz);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + d);
  if (drive) { const w = ctx.createWaveShaper(), c = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 127.5 - 1; c[i] = Math.tanh(drive * x) / Math.tanh(drive) } w.curve = c; o.connect(w); w.connect(g) } else o.connect(g);
  k.route(g, pan, 0, 0); o.start(t); o.stop(t + d + .05) }
function metal(k, t, v, d, hp = 7000, pan = .2) { const ctx = k.bus.ctx, f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'highpass'; f.frequency.value = hp;
  for (const r of [2, 3, 4.16, 5.43, 6.79, 8.21]) { const o = osc(ctx, 'square', 40 * r * 2.6); o.connect(f); o.start(t); o.stop(t + d + .05) }
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .5, t + .001); g.gain.exponentialRampToValueAtTime(.0001, t + d); f.connect(g); k.route(g, pan, .05, 0) }
const K909 = {
  kick: (k, t, v) => { tone(k, t, 170, 48, .08, v, .42, 'sine', 0, 1.6); nz(k, t, 'highpass', 2500, v * .25, .006) },
  snare: (k, t, v) => { tone(k, t, 240, 180, .05, v * .5, .12, 'triangle'); nz(k, t, 'highpass', 1800, v * .6, .18, 0, .1) },
  clap: (k, t, v) => { for (let j = 0; j < 3; j++) nz(k, t + j * .011, 'bandpass', 1300, v, .012); nz(k, t + .033, 'bandpass', 1300, v * .7, .16, 0, .25) },
  hat: (k, t, v, o) => nz(k, t, 'highpass', 7500, v, o.d || .035, o.pan ?? .25),
  ohat: (k, t, v, o) => nz(k, t, 'highpass', 7000, v, o.d || .28, o.pan ?? .25),
  rim: (k, t, v) => { nz(k, t, 'bandpass', 1700, v, .03, -.2, 0, 6); tone(k, t, 500, 480, .01, v * .4, .03, 'triangle') },
  tom: (k, t, v, o) => tone(k, t, (o.f || 160) * 1.4, o.f || 160, .1, v, .3, 'sine', o.pan || 0),
  shaker: (k, t, v) => nz(k, t, 'bandpass', 6500, v, .05, .35, 0, 1.5),
  perc: (k, t, v, o) => tone(k, t, o.f || 800, (o.f || 800) * .9, .02, v, .08, 'triangle', o.pan || 0),
  crash: (k, t, v) => nz(k, t, 'highpass', 5000, v * .5, 1.6, 0, .3, .5),
};
const K808 = Object.assign({}, K909, {
  kick: (k, t, v) => tone(k, t, 95, 45, .12, v * 1.1, .9, 'sine', 0, 1.2),
  snare: (k, t, v) => { tone(k, t, 330, 300, .02, v * .35, .1, 'sine'); tone(k, t, 180, 170, .02, v * .3, .08, 'sine'); nz(k, t, 'highpass', 2500, v * .5, .15) },
  hat: (k, t, v, o) => metal(k, t, v, o.d || .045, 7000, o.pan ?? .25),
  ohat: (k, t, v, o) => metal(k, t, v, o.d || .35, 6500, o.pan ?? .25),
  perc: (k, t, v, o) => tone(k, t, o.f || 900, o.f || 900, .01, v, .12, 'square', o.pan || 0), // cowbell simplifiée
});
const KAC = Object.assign({}, K909, {
  kick: (k, t, v) => { tone(k, t, 110, 52, .05, v, .28); nz(k, t, 'lowpass', 300, v * .5, .08) },
  snare: (k, t, v) => { tone(k, t, 200, 170, .03, v * .35, .1, 'triangle'); nz(k, t, 'bandpass', 3500, v * .8, .22, 0, .2, .8) },
  hat: (k, t, v, o) => nz(k, t, 'bandpass', 9000, v * 1.2, o.d || .05, o.pan ?? .25, .05, 1.2),
  ohat: (k, t, v, o) => nz(k, t, 'bandpass', 8500, v, o.d || .4, o.pan ?? .25, .1, 1),
});
const KMAINS = Object.assign({}, K909, {
  kick: (k, t, v) => tone(k, t, 95, 70, .05, v, .22), // djembé basse
  snare: (k, t, v) => { nz(k, t, 'bandpass', 1100, v * .9, .07, .1, .1, 2); tone(k, t, 420, 380, .02, v * .4, .06, 'sine', .1) }, // claque
  hat: (k, t, v, o) => nz(k, t, 'bandpass', 6500, v, o.d || .05, o.pan ?? .3, 0, 1.5), // shaker
  perc: (k, t, v, o) => tone(k, t, o.f || 300, (o.f || 300) * .95, .02, v, .12, 'sine', o.pan || 0), // tonalité
  clap: (k, t, v) => { for (let j = 0; j < 2; j++) nz(k, t + j * .015, 'bandpass', 1500, v, .02); },
});
GALET.DRUMS = { '909': K909, '808': K808, acoustique: KAC, mains: KMAINS, aucun: {} };

// =====================================================================================
// Hôte autonome (banc d'essai, rendu hors ligne). La V1 utilise moteur-v1.js à la place.
// =====================================================================================
GALET.standalone = function (ctx, opt = {}) {
  const master = ctx.createGain(); master.gain.value = opt.vol ?? .6;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 4;
  const tapeF = ctx.createBiquadFilter(); tapeF.type = 'lowpass'; tapeF.frequency.value = 20000;
  master.connect(tapeF); tapeF.connect(comp);
  // limiteur final : empêche la saturation numérique (crachotements) quand plusieurs voix s'additionnent
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .002; lim.release.value = .12; comp.connect(lim); lim.connect(ctx.destination);
  const dry = ctx.createGain(); dry.connect(master);
  const rev = ctx.createConvolver(), len = ctx.sampleRate * 2.8, ir = ctx.createBuffer(2, len, ctx.sampleRate); const r = rng(3);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { const x = i / len; lp += .7 * ((r() * 2 - 1) - lp); d[i] = lp * Math.pow(1 - x, 2.4) } }
  rev.buffer = ir; const revIn = ctx.createGain(), revRet = ctx.createGain(); revRet.gain.value = .35; revIn.connect(rev); rev.connect(revRet); revRet.connect(master);
  const dlyIn = ctx.createGain(), dly = ctx.createDelay(2), fb = ctx.createGain(), dlp = ctx.createBiquadFilter(); dly.delayTime.value = .375; fb.gain.value = .3; dlp.type = 'lowpass'; dlp.frequency.value = 2800;
  dlyIn.connect(dly); dly.connect(dlp); dlp.connect(fb); fb.connect(dly); dlp.connect(master);
  const H = { ctx, bpmV: 120, holdV: false, sens: { motion: 0, x: .5, y: .5, light: .5, amb: .25, stroke: 0, strokeFast: 0, impulse: 0, inf: 'tout' }, onBanner: opt.onBanner, onPieceCb: opt.onPiece,
    out: () => dry, revIn: () => revIn, dlyIn: () => dlyIn, bpm: () => H.bpmV, setBpm: b => { H.bpmV = b }, hold: () => H.holdV, sensors: () => H.sens,
    throw: sec => { const n = Math.max(ctx.currentTime, H.E.tNow || 0); fb.gain.cancelScheduledValues(n); fb.gain.setValueAtTime(.85, n); fb.gain.setTargetAtTime(.3, n + sec, .3) },
    tapeStop: () => { const n = Math.max(ctx.currentTime, H.E.tNow || 0), f = tapeF.frequency; f.cancelScheduledValues(n); f.setValueAtTime(20000, n); f.exponentialRampToValueAtTime(160, n + .35); f.setValueAtTime(160, n + .5); f.exponentialRampToValueAtTime(20000, n + 1.4) },
    ring: opt.ring, onPiece: (def, i, P, lab) => { H.bpmV = P.bpm || def.bpm; H.onBanner && H.onBanner(P.n, 'PIECE ' + (i + 1) + '/' + def.pieces.length + (lab ? '\n' + lab : '')); H.onPieceCb && H.onPieceCb(def, i, P) } };
  const E = GALET.engine(H); H.E = E; H.master = master; dly.delayTime.value = .375;
  let s = 0, abs = 0, next = 0, timer = null;
  H.tick = (until) => { const I = E.cur; if (!I) return; while (next < until) { const C = E.cur, div = C.div, sd = 60 / H.bpmV / div; if (H.timeline) H.timeline(next, E, H); E.update(sd, next * 1000); E.clock(s, next, sd, abs);
      if (Math.abs(H.bpmV - (H.dlB || 0)) > 2) { H.dlB = H.bpmV; dly.delayTime.setTargetAtTime(Math.min(1.9, 60 / H.bpmV * (C.def.mix.dl || .75)), next, .2) } revRet.gain.setValueAtTime(C.def.mix.rv * (.6 + E.M.space), next);
      next += sd; abs++; s++; if (s >= 4 * E.cur.div) s = 0 } };
  H.start = () => { next = ctx.currentTime + .1; s = 0; if (ctx.constructor.name != 'OfflineAudioContext') timer = setInterval(() => H.tick(ctx.currentTime + .12), 25) };
  // rendu hors ligne par tranches d'une seconde (bien plus rapide que tout planifier d'un coup)
  H.render = dur => { H.start(); for (let t = 1; t < dur; t++) ctx.suspend(t).then(() => { H.tick(t + 1.2); ctx.resume() }); H.tick(1.2); return ctx.startRendering() };
  H.stop = () => { clearInterval(timer); E.leave() };
  return H;
};
})(typeof window != 'undefined' ? window : globalThis);
