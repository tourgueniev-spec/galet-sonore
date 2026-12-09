(function () {
const { Q } = GALET, U = GALET.util, mtof = U.mtof, cl = U.cl;
const Qd = (...a) => { const p = Q(...a); if (p.x && p.x.div) p.div = p.x.div; return p };
const C = s => s.trim().split(/\s+/).map(x => x == '.' ? null : +x);
const TK = s => s.trim().split(/\s+/).map(x => { const [d, l] = x.split(':'); return { d: d == 'r' ? null : parseInt(d), a: /#$/.test(d) ? 1 : 0, l: +(l || 1) } });

// ---------------------------------------------------------------- voix propres
const PS = m => cl(Math.pow(2, -(m - 62) / 22), .4, 1.7);
function mal(k, t, m, v, o, P) {
  const ctx = k.bus.ctx, f = mtof(m), out = ctx.createGain(), ps = PS(m) * (o.dm || 1), br = .75 + .5 * k.M.bright, att = P.att || .002, parts = [];
  for (let i = 0; i < P.r.length; i++) {
    const fr = f * P.r[i]; if (fr > 14000) continue; const a = v * P.a[i] * (i ? br : 1); if (a < .0004) continue;
    parts.push([fr, a, P.d[i] * ps, 0]); if (i == 0 && P.det) parts.push([fr, a * .7, P.d[i] * ps * .9, P.det]);
  }
  let end = t + .1;
  for (const [fr, a, dec, det] of parts) {
    const x = ctx.createOscillator(), g = ctx.createGain(); x.frequency.value = fr; x.detune.value = det;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + att); g.gain.exponentialRampToValueAtTime(.0001, t + att + dec);
    x.connect(g); g.connect(out); x.start(t); x.stop(t + att + dec + .05); end = Math.max(end, t + att + dec + .05);
  }
  if (P.trem) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = P.trem; lg.gain.value = .28; out.gain.value = .72; l.connect(lg); lg.connect(out.gain); l.start(t); l.stop(end) }
  if (P.clk) { const s = ctx.createBufferSource(), f2 = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = k.bus.noise(); f2.type = 'bandpass'; f2.frequency.value = Math.min(9000, f * P.clk); f2.Q.value = 1.2;
    g.gain.setValueAtTime(v * .5, t); g.gain.exponentialRampToValueAtTime(.0001, t + .015); s.connect(f2); f2.connect(g); g.connect(out); s.start(t, .1); s.stop(t + .03) }
  k.route(out, o.pan || 0, o.rv ?? P.rv, o.dl ?? 0);
}
const MAR = { r: [1, 3.95, 9.8], a: [1, .32, .08], d: [1, .28, .07], clk: 6, rv: .28 };
const VIB = { r: [1, 3.99, 10.1], a: [1, .22, .05], d: [3.2, .5, .1], det: 3, trem: 5.2, rv: .35 };
const XYL = { r: [1, 3, 6], a: [1, .5, .25], d: [.32, .12, .06], clk: 8, rv: .2 };
const GLO = { r: [1, 2.76, 5.4, 8.93], a: [1, .55, .3, .14], d: [1.8, .9, .4, .2], rv: .4 };
const KAL = { r: [1, 5.4, 9], a: [1, .3, .1], d: [1.1, .12, .05], clk: 4, rv: .3 };
const STE = { r: [1, 2, 3.01], a: [1, .5, .22], d: [1.3, .9, .4], det: 4, att: .004, rv: .3 };
const GEN = { r: [1, 2.38, 4.9], a: [1, .38, .15], d: [2.4, 1.1, .5], det: 7, rv: .45 };
const GON = { r: [1, 1.47, 2.09, 2.57], a: [1, .55, .4, .2], d: [7, 4.5, 3, 2], att: .01, rv: .6 };
function piano(k, t, m, v, o) {
  const ctx = k.bus.ctx, f = mtof(m), ps = PS(m) * 1.5 * (o.dm || 1), br = .7 + .6 * k.M.bright, out = ctx.createGain(), A = [1, .65, .38, .24, .13, .08];
  for (let n = 1; n <= 6; n++) { const fr = f * n * Math.sqrt(1 + .0004 * n * n); if (fr > 14000) break; const a = v * A[n - 1] * (n > 1 ? br : 1) * .8, dec = 2.6 / Math.pow(n, .55) * ps;
    for (let j = 0; j < (n == 1 ? 2 : 1); j++) { const x = ctx.createOscillator(), g = ctx.createGain(); x.frequency.value = fr; x.detune.value = j * 3; const aa = j ? a * .6 : a;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(aa, t + .003); g.gain.exponentialRampToValueAtTime(.0001, t + .003 + dec); x.connect(g); g.connect(out); x.start(t); x.stop(t + dec + .06) } }
  const s = ctx.createBufferSource(), f2 = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = k.bus.noise(); f2.type = 'bandpass'; f2.frequency.value = 2200; g.gain.setValueAtTime(v * .12, t); g.gain.exponentialRampToValueAtTime(.0001, t + .012);
  s.connect(f2); f2.connect(g); g.connect(out); s.start(t, .2); s.stop(t + .03);
  out.gain.value = .45; k.route(out, o.pan || 0, o.rv ?? .3, o.dl ?? 0);
}
function sus(g, t, a, v, d, rel) { a = Math.min(a, d * .9); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + d); g.gain.linearRampToValueAtTime(0, t + d + rel) }
function organ(k, t, m, v, o) {
  const ctx = k.bus.ctx, f = mtof(m), d = o.d || .6, rl = o.rl ?? .3, g = ctx.createGain(), A = [1, .55, .3, .2, .1];
  [1, 2, 3, 4, 6].forEach((r, i) => { if (f * r > 12000) return; const x = ctx.createOscillator(), h = ctx.createGain(); x.frequency.value = f * r; h.gain.value = A[i]; x.connect(h); h.connect(g); x.start(t); x.stop(t + d + rl + .05) });
  sus(g, t, o.a ?? .04, v * .3, d, rl); k.route(g, o.pan || 0, o.rv ?? .35, o.dl ?? 0);
}
function vox(k, t, m, v, o) {
  const ctx = k.bus.ctx, f = mtof(m), d = o.d || 1.5, a = o.a ?? .3, rl = o.rl ?? a, g = ctx.createGain(), mix = ctx.createGain(), fm = ctx.createGain(), end = t + d + rl + .1;
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5.1; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(8, t + .6); lfo.connect(lg); lfo.start(t); lfo.stop(end);
  for (const det of [-6, 6]) { const x = ctx.createOscillator(); x.type = 'sawtooth'; x.frequency.value = f; x.detune.value = det; lg.connect(x.detune); x.connect(mix); x.start(t); x.stop(end) }
  const s = ctx.createOscillator(); s.frequency.value = f; const sg = ctx.createGain(); sg.gain.value = .5; s.connect(sg); sg.connect(mix); s.start(t); s.stop(end);
  for (const [fc, q, gv] of [[430, 4, 1], [880, 6, .5]]) { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = fc; b.Q.value = q; const bg = ctx.createGain(); bg.gain.value = gv; mix.connect(b); b.connect(bg); bg.connect(fm) }
  fm.connect(g); sus(g, t, a, v * 2.2, d, rl); k.route(g, o.pan || 0, o.rv ?? .4, o.dl ?? 0);
}
function strs(k, t, m, v, o) {
  const ctx = k.bus.ctx, f = mtof(m), d = o.d || 2, a = o.a ?? d * .4, rl = o.rl ?? a, g = ctx.createGain(), lp = ctx.createBiquadFilter(), end = t + d + rl + .1;
  lp.type = 'lowpass'; lp.frequency.value = 900 + k.M.bright * 1200; lp.Q.value = .5;
  for (const det of [-9, 0, 9]) { const x = ctx.createOscillator(); x.type = 'sawtooth'; x.frequency.value = f; x.detune.value = det; x.connect(lp); x.start(t); x.stop(end) }
  lp.connect(g); sus(g, t, a, v * .3, d, rl); k.route(g, o.pan || 0, o.rv ?? .45, o.dl ?? 0);
}
function cello(k, t, m, v, o) {
  const ctx = k.bus.ctx, f = mtof(m), d = o.d || 1, g = ctx.createGain(), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1;
  if (o.pz) { const dd = Math.max(.35, d); lp.frequency.value = 900; for (const ty of ['sawtooth', 'triangle']) { const x = ctx.createOscillator(); x.type = ty; x.frequency.value = f; x.connect(lp); x.start(t); x.stop(t + dd + .2) }
    lp.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .6, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + .004 + dd) }
  else { lp.frequency.value = 650 + k.M.bright * 600; const end = t + d + .4, lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5.2; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(8, t + .5); lfo.connect(lg); lfo.start(t); lfo.stop(end);
    for (const det of [0, 5]) { const x = ctx.createOscillator(); x.type = 'sawtooth'; x.frequency.value = f; x.detune.value = det; lg.connect(x.detune); x.connect(lp); x.start(t); x.stop(end) }
    lp.connect(g); sus(g, t, .08, v * .45, d, .25) }
  k.route(g, o.pan || 0, o.rv ?? .25, o.dl ?? 0);
}
function subv(k, t, m, v, o) {
  const ctx = k.bus.ctx, f = mtof(m), d = o.d || .6, g = ctx.createGain(), x = ctx.createOscillator(), y = ctx.createOscillator(), yg = ctx.createGain(); x.frequency.value = f; y.frequency.value = f * 2; yg.gain.value = .25;
  x.connect(g); y.connect(yg); yg.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + .01 + d); x.start(t); y.start(t); x.stop(t + d + .1); y.stop(t + d + .1);
  k.route(g, o.pan || 0, o.rv ?? .1, 0);
}
function bois(k, t, m, v, o) {
  const ctx = k.bus.ctx, f = mtof(m), x = ctx.createOscillator(), g = ctx.createGain(); x.frequency.setValueAtTime(f * 1.04, t); x.frequency.exponentialRampToValueAtTime(f, t + .03);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .001); g.gain.exponentialRampToValueAtTime(.0001, t + (o.d ? Math.min(o.d, .25) : .12)); x.connect(g); x.start(t); x.stop(t + .3);
  const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), ng = ctx.createGain(); s.buffer = k.bus.noise(); b.type = 'bandpass'; b.frequency.value = f * 2; b.Q.value = 3; ng.gain.setValueAtTime(v * .5, t); ng.gain.exponentialRampToValueAtTime(.0001, t + .02); s.connect(b); b.connect(ng); ng.connect(g); s.start(t, .3); s.stop(t + .04);
  k.route(g, o.pan || 0, o.rv ?? .2, 0);
}
function clq(k, t, m, v, o) {
  const ctx = k.bus.ctx, f = mtof(m) * 2.4, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = k.bus.noise(); b.type = 'bandpass'; b.frequency.value = Math.min(9000, f); b.Q.value = 1.6;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 6, t + .001); g.gain.exponentialRampToValueAtTime(.0001, t + .06); s.connect(b); b.connect(g); s.start(t, .5); s.stop(t + .08);
  k.route(g, o.pan || 0, o.rv ?? .15, 0);
}
const VOICES = {
  phmari: (k, t, m, v, o) => mal(k, t, m, v, o, MAR), phvibe: (k, t, m, v, o) => mal(k, t, m, v, o, VIB), phxylo: (k, t, m, v, o) => mal(k, t, m, v, o, XYL),
  phglock: (k, t, m, v, o) => mal(k, t, m, v, o, GLO), phkal: (k, t, m, v, o) => mal(k, t, m, v, o, KAL), phsteel: (k, t, m, v, o) => mal(k, t, m, v, o, STE),
  phgend: (k, t, m, v, o) => mal(k, t, m, v, o, GEN), phgong: (k, t, m, v, o) => mal(k, t, m, v, o, GON), phpiano: piano, phorg: organ, phvox: vox, phstr: strs,
  phcello: cello, phsub: subv, phbois: bois, phclq: clq,
};

// ---------------------------------------------------------------- outils
const ev = k => .7 + .5 * k.M.energy;
const sm = x => x * x * (3 - 2 * x);

// paire de voix qui se déphasent. Modes : step (décalage par paliers), build (la voix 2 se construit note par note puis décale),
// glide (glissement continu entre deux verrouillages), breath (va-et-vient lent autour de l'unisson)
function mkPair(df, k) {
  const cs = df.cells || [df.c], ps = { df, ci: 0, cell: C(cs[0]), a: 0, acc: 0, pg: 0, pgB: 0, sb: 0, nb: 0, built: df.mode != 'build', act: false, nudge: 0, every: df.every || 6, n: 0 };
  ps.N = ps.cell.length; ps.orig = ps.cell.slice();
  if (df.mode == 'build') { ps.known = ps.cell.map(() => false); const idx = []; ps.cell.forEach((d, i) => { if (d != null) idx.push(i) });
    for (let i = idx.length - 1; i > 0; i--) { const j = (k.rnd() * (i + 1)) | 0;[idx[i], idx[j]] = [idx[j], idx[i]] } ps.order = idx }
  return ps;
}
function mutate(k, ps) { const df = ps.df || ps, idx = []; ps.cell.forEach((d, i) => { if (d != null) idx.push(i) }); if (!idx.length) return; const i = k.pick(idx); ps.cell[i] = cl(ps.cell[i] + k.pick([-2, -1, 1, 2]), df.lo ?? -3, df.hi ?? 9) }
function pairBar(k, st, ps) {
  const df = ps.df, spd = st.spd;
  if (df.lay2 && !k.lay(df.lay2)) { ps.act = false; return }
  if (!ps.act) { ps.act = true; ps.a = 0; ps.acc = 0; ps.pg = 0; ps.pgB = 0; ps.sb = 0; ps.nb = 0; if (ps.known) { ps.known.fill(false); ps.built = false } }
  ps.pgB = ps.pg; if (k.hold) return;
  ps.pg += spd; const m = df.mode;
  if (m == 'build' && !ps.built) { ps.sb += spd; if (ps.sb >= df.sb) { ps.sb -= df.sb; ps.known[ps.order[ps.nb++]] = true; if (ps.nb >= ps.order.length) ps.built = true } }
  else if (m == 'step' || m == 'build') { ps.acc += spd; if (ps.acc >= ps.every) { ps.acc -= ps.every; ps.a = (ps.a + 1) % ps.N; if (ps.a == 0 && df.evs) ps.every = k.pick(df.evs) } }
  else if (m == 'glide') { const per = df.hold + df.gl; if (ps.pg / per >= ps.N) { ps.pg -= ps.N * per; ps.pgB = Math.max(0, ps.pg - spd); ps.ci = (ps.ci + 1) % df.cells.length; ps.cell = C(df.cells[ps.ci]); ps.N = ps.cell.length; ps.n = 0; ps.orig = ps.cell.slice() } }
  if (df.mu && k.bar > 0 && k.bar % df.mu == 0) mutate(k, ps);
}
function pairStep(k, st, ps) {
  const df = ps.df, N = ps.N, n = ps.n++, i1 = n % N, sd = k.sd, t = k.t, vv = df.v * ev(k), root = df.rt ? st.root : 0, ac = df.ac || 3, d1 = ps.cell[i1];
  if (d1 != null && k.lay(df.lay1)) k.note(df.r1, t, k.deg(d1 + root, df.o1), vv * (i1 % ac == 0 ? 1.18 : 1), { pan: df.p1 ?? -.5, d: df.d || sd * 3 });
  if (!ps.act || !df.r2) return;
  let off = 0, fr = 0, pl = true; const pgN = ps.pgB + (ps.pg - ps.pgB) * k.s / k.spb;
  if (df.mode == 'glide') { const per = df.hold + df.gl, u = pgN / per, i = Math.floor(u), r = (u - i) * per; if (r > df.hold) { fr = sm((r - df.hold) / df.gl); pl = false } off = i + fr }
  else if (df.mode == 'breath') off = Math.round(df.A * (.5 - .5 * Math.cos(6.2832 * pgN / df.per)));
  else off = ps.a;
  off += ps.nudge; const a = Math.floor(off); fr = off - a;
  const idx = (((n + a) % N) + N) % N, d2 = ps.cell[idx], ok = !ps.known || ps.known[idx];
  if (d2 != null && ok && k.lay(df.lay2)) k.note(df.r2, t - fr * sd, k.deg(d2 + (df.dd2 || 0) + root, df.o2 ?? df.o1), vv * (idx % ac == 0 ? 1.15 : 1) * .92, { pan: df.p2 ?? .5, d: df.d || sd * 3, nr: fr > 0 ? 1 : 0 });
  // motif fantôme : quand les deux voix tombent ensemble sur un intervalle consonant, une 3e voix très douce le souligne
  if (df.g && pl && fr == 0 && d1 != null && d2 != null && ok && k.lay(df.lg || 'l') && k.chance(df.gp ?? 1)) {
    const p1 = k.deg(d1 + root, df.o1), p2 = k.deg(d2 + (df.dd2 || 0) + root, df.o2 ?? df.o1), ic = Math.abs(p1 - p2) % 12;
    if (df.gco || [0, 3, 4, 7, 8, 9].includes(ic)) k.note(df.g, t, Math.max(p1, p2) + (df.go ?? 12), vv * .5 * (df.gv || 1), { pan: 0, d: sd * (df.gd || 4), rv: .5 });
  }
}
function common(k, st, x) {
  const n = st.n, sd = k.sd, E = ev(k), r = st.root;
  if (st.bs && k.lay('b')) { const b = st.bs; if (n % b.u == 0) { const d = b.c[(n / b.u) % b.c.length]; if (d != null) k.note('bass', k.t, k.deg(d + r, b.o), b.v * E, { d: (b.d || 4) * sd, pz: b.pz, pan: 0 }) } }
  if (x.pd && k.lay('h') && k.s == 0 && k.bar % x.cb == 0) { const p = x.pd, dur = x.cb * k.spb * sd; for (let j = 0; j < p.n; j++) k.note('pad', k.t, k.deg(r + 2 * j, p.o), p.v * E, { d: dur * .5, a: dur * .5, rl: dur * .55, pan: (j - 1) * .4, nr: 1 }) }
}

// ---------------------------------------------------------------- formes de processus
// cellules d'En Do (réécrites ; d'après l'idée de Riley, pas sa partition)
const CELLS = ['0:1 2:1 0:1 2:1 0:1 2:3', '0:1 2:1 4:1 2:2 r:1 r:2', 'r:1 0:1 2:1 0:1 2:1 0:3', 'r:2 2:1 4:1 3:1 4:1', '4:1 3:1 4:1 3:1 2:3', '4:6 r:2', '0:1 0:1 2:1 4:1 2:1 0:1 -1:2',
  '4:1 2:1 4:1 2:1 4:1 2:1 4:2 r:2', '3#:1 4:1 5:1 4:1 3#:1 4:1 5:3', '2:2 4:2 6:2 4:2', '6:1 4:1 6:1 4:1 6:1 4:1 6:4', '4:1 5:1 6:1 7:2 6:1 5:1 4:2', '0:2 2:2 4:2 7:6',
  '7:1 6:1 4:1 6:1 7:1 6:1 4:1 6:1', '3#:1 4:1 7:1 4:1 3#:1 4:1 7:1 r:1', '7:8'].map(s => { const tk = TK(s); let at = 0; const on = []; for (const e of tk) { if (e.d != null) on[at] = e; at += e.l } return { on, L: at } });

const KIND = {
  pairs(k, st, x) { for (const ps of st.pairs) pairStep(k, st, ps) },
  m18(k, st, x) {
    const n = st.n, r = st.root, E = ev(k), sd = k.sd, t = k.t, tn = [r, r + 2, r + 4, r + 6];
    const SA = [0, 2, 1, 3, 2, 1, 3, 2], SB = [3, 1, 2, 0, 2, 3, 1], SC = [0, 1, 2, 3, 2];
    if (k.lay('m') && n % 2 == 0) k.note('a', t, k.deg(tn[SA[(n / 2) % 8]], 1), .11 * E, { pan: -.5, d: sd * 3 });
    if (k.lay('t') && n % 2 == 1) k.note('a2', t, k.deg(tn[SB[((n - 1) / 2) % 7]], 1), .09 * E, { pan: .5, d: sd * 3 });
    if (k.lay('d') && n % 4 == 0) k.note('c', t, k.deg(tn[SC[(n / 4) % 5]], 2), .07 * E, { pan: .1, d: sd * 4 });
    if (k.lay('l') && k.s == 0 && k.bar % x.cb == 0) { const dur = x.cb * k.spb * sd; k.note('g', t, k.deg(tn[Math.floor(k.bar / x.cb) % 4], 1), .08 * E, { d: dur * .45, a: dur * .5, rl: dur * .5, pan: 0 }) }
  },
  inc(k, st, x) {
    const S = st.inc, t = k.t, sd = k.sd, E = ev(k);
    for (const v of S.v) { if (k.lay(v.lay)) { if (!v.on) { v.on = true; v.ci = S.v.reduce((m, w) => w.on ? Math.max(m, w.ci) : m, 0); v.pos = 0; v.reps = 0; v.need = 2 + ((k.rnd() * 4) | 0); v.done = false } } else v.on = false }
    for (const v of S.v) {
      if (!v.on || v.done) continue; const cell = CELLS[v.ci], e = cell.on[v.pos];
      if (e) k.note(v.role, t, k.deg(e.d + S.tr, v.o) + e.a, v.vel * E, { d: e.l * sd * .95, pan: v.pan });
      if (++v.pos >= cell.L) { v.pos = 0; v.reps++;
        if (v.reps >= v.need) { const mn = S.v.reduce((m, w) => w.on && !w.done ? Math.min(m, w.ci) : m, 99);
          if (v.ci >= CELLS.length - 1) v.done = true; else if (v.ci <= mn + 2 || k.chance(.15)) { v.ci++; v.reps = 0; v.need = 2 + ((k.rnd() * 5) | 0) } else v.need++ } } }
    if (k.lay('b') && st.n % 2 == 0) k.note('g', t, k.deg(0, 3), .04 * E, { pan: .2, d: sd * 1.5 });
    const act = S.v.filter(v => v.on);
    if (act.length && act.every(v => v.done)) { for (const v of S.v) { v.ci = 0; v.reps = 0; v.pos = 0; v.done = false; v.need = 2 + ((k.rnd() * 4) | 0) } S.lap++; S.tr = [0, 3, 4, 0][S.lap % 4] }
  },
  glass(k, st, x) {
    const n = st.n, t = k.t, sd = k.sd, E = ev(k), r = st.root, adv = (S, rp) => { if (++S.j >= x.lens[S.L]) { S.j = 0; if (++S.rp >= rp) { S.rp = 0; S.L = (S.L + 1) % x.lens.length } } };
    if (n % 2 == 0) { const S = st.ga, d = st.cell[S.j]; if (k.lay('m')) k.note('a', t, k.deg(d + r, 1), .1 * E, { pan: -.4, d: sd * 2.4 }); adv(S, x.r1) }
    else { const S = st.gb, d = st.cell[S.j]; if (k.lay('t')) k.note('a2', t, k.deg(d + r, 2), .09 * E, { pan: .4, d: sd * 2.4 }); adv(S, x.r2) }
  },
  tint(k, st, x) {
    const n = st.n, t = k.t, sd = k.sd, E = ev(k);
    if (k.lay('h')) k.note('c', t, k.deg(x.tri[[0, 1, 2, 1][n % 4]], 1), .07 * E, { pan: .15, d: sd * 3 });
    if (k.lay('m')) { if (st.mq <= 0) {
        if (st.qi >= st.seq.length) { st.pc++; const pi = st.pc % 10, p = pi < 6 ? pi + 1 : 11 - pi; st.seq = []; for (let i = 0; i <= p; i++) st.seq.push(i); for (let i = p - 1; i >= 0; i--) st.seq.push(i); st.qi = 0 }
        const first = st.qi == 0 || st.qi == st.seq.length - 1, len = first ? 12 : 8; k.note('a', t, k.deg(st.seq[st.qi], 0), .09 * E, { d: len * sd * .8, a: len * sd * .35, rl: len * sd * .35, pan: -.2 }); st.qi++; st.mq = len }
      st.mq-- }
  },
  poly(k, st, x) { const n = st.n, t = k.t, sd = k.sd, E = ev(k); for (const v of st.vs) { if (!k.lay(v.lay)) continue; const i = n % v.N, d = v.cell[i]; if (d != null) k.note(v.role, t, k.deg(d, v.o), v.v * E * (i % 3 == 0 ? 1.15 : 1), { pan: v.pan, d: sd * 3 }) } },
  kote(k, st, x) {
    const n = st.n, t = k.t, sd = k.sd, E = ev(k), i = n % 16;
    if (n % 2 == 0) { const d = st.line[i]; if (d != null && k.lay('m')) k.note('a', t, k.deg(d, 1), .1 * E, { pan: -.45, d: sd * 4 }) }
    else if (k.lay('t')) { const d = st.line[(i + st.sh + st.nudge) % 16]; if (d != null) k.note('a2', t, k.deg(d, 1), .09 * E, { pan: .45, d: sd * 4 }) }
    if (k.lay('b') && k.s == 0 && k.bar % 4 == 0) k.note('bass', t, k.deg(0, -2), .2 * E, { d: 4, pan: 0 });
    if (k.lay('h') && k.s == 8 && k.bar % 2 == 0) k.note('c', t, k.deg(4, 0), .09 * E, { d: 2, pan: .2 });
    if (k.lay('l') && n % 4 == 2) k.note('g', t, k.deg(0, 3), .035 * E, { d: .3, pan: 0 });
  },
};

// ---------------------------------------------------------------- le style
GALET.style({
  id: 'PHASE', fam: 'SAVANT', bpm: 108, div: 4, swing: 0, kit: 'aucun', evolve: false, autoFx: false, waitForDancer: false, lead: 'a',
  mix: { rv: .35, fb: .1, trim: 2.4, dl: .5 },
  transition: { piece: 'fondu', style: 'fondu' },
  ens: { a: ['phmari'], a2: ['phmari'], c: ['phpiano'], c2: ['phvibe'], g: ['phvibe'], pad: ['phorg'], bass: ['phcello'] },
  voices: VOICES,
  prio: { a: 3, a2: 3, c: 2, c2: 2, bass: 3, g: 1, pad: 1 },
  map: { bright: { base: .35, yInv: .3, light: .12, stroke: .25, energy: .1 } },
  pieces: [
    Qd('MAINS', 112, 60, 'pmaj', 'UN 4 m e3|DEUX 8 mt e5|DERIVE 48 mtl e7|RETOUR 8 mtb e4|@2', 'a:phclq a2:phclq g:phbois bass:phsub',
      { div: 3, pr: [{ r1: 'a', r2: 'a2', c: '0 0 0 . 0 0 . 0 . 0 0 .', o1: 1, dd2: 2, v: .12, mode: 'step', every: 4, evs: [3, 4, 5], lay1: 'm', lay2: 't', ac: 12, g: 'g', gco: 1, go: -36, gv: .9, gd: 2, gp: .6, lg: 'l' }], bs: { c: '0 . . . . . . . . . . .', u: 1, o: -1, v: .16, d: 6 } }),
    Qd('DEUX PIANOS', 88, 52, 'mix', 'UN 8 m e3|DEUX 16 mt e5|DERIVE 64 mt e7|ORGUE 32 mtlh e8|FIN 16 mt e4|RETOUR 16 mt e3|@2', 'a:phpiano a2:phpiano g:phvibe pad:phorg',
      { pr: [{ r1: 'a', r2: 'a2', cells: ['0 1 4 5 6 1 0 5 4 1 6 5', '0 1 4 5 6 1 0 5', '4 5 1 0'], mode: 'glide', hold: 2.5, gl: 1, o1: 1, lay1: 'm', lay2: 't', g: 'g', go: 12, v: .12, ac: 4, p1: -.55, p2: .55, lg: 'l' }], pd: { o: 0, v: .06, n: 3 }, cb: 8 }),
    Qd('BOIS ET METAUX', 100, 50, 'dor', 'BOIS 4 m e2|BATIR 18 mt e4|PHASE 40 mt e6|METAUX 48 mthl e8|PLEIN 40 mthlbd e9|@3', 'a:phxylo a2:phxylo c:phglock c2:phglock g:phvox bass:phmari',
      { div: 3, pr: [
        { r1: 'a', r2: 'a2', c: '4 . 0 2 . 0 4 . 5 4 . 2', mode: 'build', sb: 2, every: 5, o1: 1, lay1: 'm', lay2: 't', v: .12, ac: 3, g: 'g', gco: 1, go: -12, gv: .9, gd: 6, lg: 'd', gp: .5 },
        { r1: 'c', r2: 'c2', c: '0 . 2 4 . 2 5 . 4 . 2 .', mode: 'step', every: 7, o1: 2, lay1: 'h', lay2: 'l', v: .1, ac: 3, p1: -.7, p2: .7 }], bs: { c: '0 . . 0 . . 4 . . 0 . .', u: 1, o: -2, v: .16, d: 4 } }),
    Qd('DIX-HUIT', 104, 50, 'ion', 'PULSE 8 m e3|VAGUE 24 mt e5|CHOEUR 32 mtd e7|PLEIN 33 mtdhl e8|RETOUR 16 mt e4|@1', 'a:phmari a2:phvibe c:phpiano pad:phvox bass:phcello g:phvox',
      { k: 'm18', ch: [0, 5, 3, 4, 0, 2, 5, 3, 1, 4, 0], cb: 3, pd: { o: 0, v: .05, n: 3 }, bs: { c: '0', u: 16, o: -1, v: .14, d: 6 } }),
    Qd('EN DO', 112, 60, 'ion', 'DEPART 6 b e2|CELLULES 40 mb e4|ESSAIM 60 mtb e6|TUTTI 80 mthb e8|PLEIN 80 mthlb e9|@2', 'a:phmari a2:phvibe c:phpiano c2:phkal g:phglock', { k: 'inc' }),
    Qd('ADDITION', 120, 45, 'aeo', 'FIGURE 8 m e3|DEUX 24 mt e5|CHOEUR 32 mth e7|BASSE 32 mthb e8|RETOUR 16 mt e4|@1', 'a:phorg a2:phpiano pad:phvox bass:phcello',
      { k: 'glass', cell: '0 2 4 2 5 4 2 3', lens: [2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3], r1: 3, r2: 4, ch: [0, 5, 3, 4], cb: 4, pd: { o: 0, v: .05, n: 3 }, bs: { c: '0 . 4 .', u: 4, o: -1, v: .13, d: 3 } }),
    Qd('TINTINNABULI', 54, 57, 'aeo', 'MIROIR 16 h e2|VOIX 32 hm e4|CORDES 48 hmb e6|@1', 'a:phvox c:phpiano pad:phstr bass:phcello',
      { div: 2, k: 'tint', tri: [0, 2, 4], cb: 8, pd: { o: 0, v: .05, n: 3 }, bs: { c: '0', u: 64, o: -1, v: .12, d: 24 } }),
    Qd('KALIMBAS', 100, 55, 'pmaj', 'UN 8 m e3|DEUX 16 mt e5|TROIS 48 mth e7|BASSE 32 mthb e8|RETOUR 16 mt e4|@2', 'a:phkal a2:phkal c:phkal bass:phcello',
      { k: 'poly', mu: 6, vs: [{ role: 'a', cell: '5 . 7 9 . 7 . 5 7 . 9 .', lay: 'm', o: 0, v: .1, pan: -.6, lo: 2, hi: 9 }, { role: 'a2', cell: '6 . 8 . 7 5 . 8 .', lay: 't', o: 0, v: .09, pan: .6, lo: 2, hi: 9 }, { role: 'c', cell: '2 . 4 . 3 . 0 2 . 4', lay: 'h', o: 0, v: .09, pan: 0, lo: 0, hi: 5 }], bs: { c: '0', u: 12, o: -1, v: .14, d: .5, pz: 1 } }),
    Qd('KOTEKAN', 108, 50, 'phr', 'GONG 4 b e2|POLOS 8 mb e3|ENTRE 32 mtb e6|KENONG 32 mthb e7|PLEIN 32 mthlb e9|RETOUR 8 mtb e4|@2', 'a:phgend a2:phgend c:phgend g:phbois bass:phgong',
      { k: 'kote', every: 4, mu: 16, line: '0 1 2 1 4 2 1 . 5 4 2 4 1 2 1 .' }),
    Qd('ACIER', 108, 50, 'dor', 'MELODIE 8 m e3|REPONSE 24 mt e5|ACCORDS 32 mth e7|BASSE 32 mthb e8|RETOUR 16 mt e4|@1', 'a:phsteel a2:phsteel c:phsteel bass:phcello',
      { ch: [0, 5, 3, 4], cb: 4, pr: [{ r1: 'a', r2: 'a2', c: '4 . . 5 . 7 . 5 4 . 2 . 4 . . 2', mode: 'breath', A: 3, per: 12, lay1: 'm', lay2: 't', o1: 1, v: .11, ac: 4, mu: 6, lo: -2, hi: 9, p1: -.45, p2: .45, rt: 1 }, { r1: 'c', c: '0 2 4 2 0 2 4 7', mode: 'step', every: 99, lay1: 'h', o1: 0, v: .08, rt: 1, p1: .1 }], bs: { c: '0 . . . . . 4 . 0 . . . . . 4 .', u: 1, o: -1, v: .15, d: .45, pz: 1 } }),
  ],
  init(k, P) {
    const x = P.x, st = { x, n: 0, spd: 1, root: 0, sh: 0, nudge: 0 }; x.cb = x.cb || 8;
    if (x.bs) st.bs = Object.assign({}, x.bs, { c: C(x.bs.c) });
    if (x.pr) st.pairs = x.pr.map(df => mkPair(df, k));
    if (x.k == 'inc') st.inc = { lap: 0, tr: 0, v: [{ role: 'a', lay: 'm', o: 0, vel: .1, pan: -.5 }, { role: 'a2', lay: 't', o: 0, vel: .09, pan: .5 }, { role: 'c', lay: 'h', o: -1, vel: .09, pan: -.1 }, { role: 'c2', lay: 'l', o: 1, vel: .07, pan: .3 }].map(v => Object.assign(v, { on: false, ci: 0, pos: 0, reps: 0, need: 3, done: false })) };
    if (x.k == 'glass') { st.cell = C(x.cell); st.ga = { L: 0, j: 0, rp: 0 }; st.gb = { L: 0, j: 0, rp: 0 } }
    if (x.k == 'tint') { st.seq = [0, 1, 0]; st.qi = 3; st.mq = 0; st.pc = -1 }
    if (x.k == 'poly') st.vs = x.vs.map(v => Object.assign({}, v, { cell: C(v.cell), N: C(v.cell).length, orig: C(v.cell) }));
    if (x.k == 'kote') { st.line = C(x.line); st.lorig = st.line.slice(); st.acc = 0 }
    return st;
  },
  section(k, st) {
    if (/^RETOUR/.test(k.sec.n)) { if (st.pairs) st.pairs.forEach(ps => { ps.cell = ps.orig.slice(); ps.nudge = 0 }); if (st.vs) st.vs.forEach(v => v.cell = v.orig.slice()); if (st.line) { st.line = st.lorig.slice(); st.nudge = 0 } }
  },
  bar(k, st) {
    const x = st.x; st.spd = cl(1 + (k.M.y - .5) * 1.2, .4, 1.7);
    st.root = x.ch ? x.ch[Math.floor(k.bar / x.cb) % x.ch.length] : 0;
    if (st.pairs) st.pairs.forEach(ps => pairBar(k, st, ps));
    if (x.k == 'poly' && x.mu && k.bar > 0 && k.bar % x.mu == 0 && !k.hold) mutate(k, k.pick(st.vs));
    if (x.k == 'kote' && !k.hold) { st.acc += st.spd; if (st.acc >= x.every) { st.acc -= x.every; st.sh = (st.sh + 1) % 16 }
      if (x.mu && k.bar > 0 && k.bar % x.mu == 0) { const idx = []; st.line.forEach((d, i) => { if (d != null) idx.push(i) }); const i = k.pick(idx); st.line[i] = cl(st.line[i] + k.pick([-1, 1]), 0, 5) } }
  },
  step(k, st) { const x = st.x; (KIND[x.k || 'pairs'])(k, st, x); common(k, st, x); st.n++ },
  vary(k, st, amt) { if (st.pairs) mutate(k, k.pick(st.pairs)); else if (st.vs) mutate(k, k.pick(st.vs)) },
  fill(k, st) { for (let j = 0; j < 4; j++) k.note('a', k.t + (k.spb - 4 + j) * k.sd, k.deg(j * 2, 1), .08, { pan: -.3, d: k.sd * 2 }) },
  gesture(k, st, ev) {
    if (ev.type == 'hit') { if (st.pairs) st.pairs[0].nudge++; else if (st.line) st.nudge++ }
    return false;
  },
});
})();
