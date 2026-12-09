(function(){
'use strict';
const G=(typeof GALET!=='undefined')?GALET:null;
const Q=(G&&G.Q)||((n,bpm,key,mo,f,ins='',x={},air='')=>({n,bpm,key,mo,f,x,air,
 ins:Object.fromEntries(ins.split(' ').filter(Boolean).map(s=>{const[k,v]=s.split(':');return[k,v.split('/')]}))}));
const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mtof=m=>440*Math.pow(2,(m-69)/12), ftom=f=>69+12*Math.log2(f/440);
const PP=(a,b,x)=>a+(b-a)*cl(x);
// intonation juste : 12 degrés (Sa, re, Re, ga, Ga, Ma, Ma*, Pa, dha, Dha, ni, Ni)
const JI=[1,16/15,9/8,6/5,5/4,4/3,45/32,3/2,8/5,5/3,9/5,15/8];
const fq=(sa,s)=>{const o=Math.floor(s/12);return sa*JI[s-12*o]*Math.pow(2,o)};

// ---------------------------------------------------------------------------------
// Les ragas : asc/desc = degrés permis en montant / en descendant, vadi/samv = notes de repos,
// tan = première corde du tanpura (Pa, ou Ma/Ni si le raga n'a pas de Pa), pak = phrases signature,
// and = degrés à andolan (oscillation lente), samS = note du sam (Sa sauf marwa : tension non résolue)
// ---------------------------------------------------------------------------------
const RG={
 yaman:{asc:[0,2,4,6,7,9,11],desc:[0,2,4,6,7,9,11],vadi:4,samv:11,tan:-5,pak:[[-1,2,4],[2,4,6,7],[9,7,6,4,2,0],[-1,2,4,2,0]],and:[],samS:0},
 bhairav:{asc:[0,1,4,5,7,8,11],desc:[0,1,4,5,7,8,11],vadi:8,samv:1,tan:-5,pak:[[0,4,5,7],[7,8,7,5,4,1,0],[4,5,4,1,0],[11,12,8,7]],and:[1,8],samS:0},
 bhupali:{asc:[0,2,4,7,9],desc:[0,2,4,7,9],vadi:4,samv:9,tan:-5,pak:[[4,2,0,-3,0,2,4],[7,9,7,4],[4,7,9,12],[9,7,4,2,0]],and:[],samS:0},
 malkauns:{asc:[0,3,5,8,10],desc:[0,3,5,8,10],vadi:5,samv:0,tan:-7,pak:[[-2,0,3,5],[5,3,0],[8,5,3,0],[10,8,5,8,5,3,0]],and:[3],samS:0},
 darbari:{asc:[0,2,3,5,7,8,10],desc:[0,2,3,5,7,8,10],vadi:2,samv:7,tan:-5,pak:[[2,3,2,0,-2,0],[5,3,2,0],[7,5,3,2,0],[10,8,7,5,3,2,0]],and:[3,8],samS:0},
 todi:{asc:[0,1,3,6,7,8,11],desc:[0,1,3,6,7,8,11],vadi:8,samv:3,tan:-5,pak:[[0,1,3],[3,6,7,8],[8,7,6,3,1,0],[1,3,1,0]],and:[],samS:0},
 desh:{asc:[0,2,5,7,11],desc:[0,2,4,5,7,9,10],vadi:2,samv:7,tan:-5,pak:[[2,5,7,11,12],[12,10,9,7],[9,5,4,2,4,0,2],[5,7,9,10,9,7]],and:[],samS:0},
 bageshri:{asc:[0,3,5,9,10],desc:[0,2,3,5,7,9,10],vadi:5,samv:0,tan:-5,pak:[[10,9,5],[3,5,9,10,12],[10,9,7,5,3,2,0],[5,3,2,0]],and:[],samS:0},
 marwa:{asc:[0,1,4,6,9,11],desc:[0,1,4,6,9,11],vadi:1,samv:9,tan:-1,pak:[[11,9,6,4,1,0],[-1,1,6,9],[9,6,4,1]],and:[],samS:-1},
};
const mkPL=R=>{const A=new Set(R.asc),D=new Set(R.desc),L=[];for(let s=-12;s<=24;s++){const c=((s%12)+12)%12;if(A.has(c)||D.has(c))L.push({s,a:A.has(c),d:D.has(c)})}return L};
const nearI=(L,s)=>{let b=0,bd=1e9;for(let j=0;j<L.length;j++){const d=Math.abs(L[j].s-s);if(d<bd){bd=d;b=j}}return b};
const upI=(L,i)=>{let j=i+1;while(j<L.length&&!L[j].a)j++;return j<L.length?j:i};
const dnI=(L,i)=>{let j=i-1;while(j>=0&&!L[j].d)j--;return j>=0?j:i};

// instruments : off = octave ajoutée, lo/hi = ambitaux, gl = goût du glissé (meend), pl = instrument pincé
const INS={bansuri:{off:12,lo:-12,hi:17,gl:.45},shehnai:{off:12,lo:-7,hi:15,gl:.3},sarangi:{off:0,lo:-5,hi:17,gl:.9},voix:{off:0,lo:-5,hi:14,gl:.95},
 sitar:{off:0,lo:-5,hi:22,gl:.8,pl:1},sarod:{off:0,lo:-5,hi:19,gl:.85,pl:1},santour:{off:12,lo:-7,hi:15,gl:0,pl:1}};

// tala : b = bols par matra (un matra = un temps du moteur), kh = matras « khali » (bayan muet)
const TL={
 teental:{b:['dha','dhin','dhin','dha','dha','dhin','dhin','dha','dha','tin','tin','ta','ta','dhin','dhin','dha'],kh:[8,9,10,11]},
 jhaptal:{b:['dhin','na','dhin','dhin','na','tin','na','dhin','dhin','na'],kh:[5,6]},
 rupak:{b:['tin','tin','na','dhin','na','dhin','na'],kh:[0,1,2]},
 ektal:{b:['dhin','dhin','dhage','trk','tu','na','ka','ta','dhage','trk','dhin','na'],kh:[4,5,6,7]},
 dadra:{b:['dha','dhin','na','dha','tu','na'],kh:[]},
 keherwa:{b:['dha','ge','na','ti','na','ka','dhin','na'],kh:[4,5]},
};

// ---------------------------------------------------------------------------------
// Voix (appelées par k.note(rôle, t, midi, vel, o) ; o = {f, d, gf, gt, pan, rv, dl, vb, and, chik, bol …})
// ---------------------------------------------------------------------------------
const CV={};
const curve=dr=>{if(CV[dr])return CV[dr];const n=512,c=new Float32Array(n);for(let i=0;i<n;i++){const x=i/(n-1)*2-1;c[i]=Math.tanh(dr*x)/Math.tanh(dr)}return CV[dr]=c};
const PW={};
const pwave=(c,key,fn)=>{let m=PW.m;if(!m||PW.c!==c){m=PW.m={};PW.c=c}return m[key]||(m[key]=fn())};
function env(g,t,a,v,d){g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(v,t+a);g.gain.setTargetAtTime(0,t+a,d/4)}
function envS(g,t,a,v,dur,r){const e=t+Math.max(a,dur);g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(v,t+a);g.gain.setValueAtTime(v,e);g.gain.setTargetAtTime(0,e,r/3)}
function glide(p,t,f,o){p.setValueAtTime(o.gf||f,t);if(o.gf)p.exponentialRampToValueAtTime(f,t+(o.gt||.15))}
function vibr(c,oscs,t,rate,cents,delay,dur){const l=c.createOscillator(),g=c.createGain();l.frequency.value=rate;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(cents,t+delay+.4);
 l.connect(g);for(const o of oscs)g.connect(o.detune);l.start(t);l.stop(t+dur)}
const RT=(k,g,o,rv,dl,pan=0)=>k.bus.route(g,o.pan??pan,o.rv??rv,o.dl??dl);

function tanpura(k,t,m,v,o){const c=k.bus.ctx,f=o.f,d=o.d||6;
 const w=pwave(c,'tan',()=>{const n=40,re=new Float32Array(n),im=new Float32Array(n);for(let i=1;i<n;i++)im[i]=1/Math.pow(i,.75);return c.createPeriodicWave(re,im)});
 const x=c.createOscillator(),y=c.createOscillator(),lp=c.createBiquadFilter(),pk=c.createBiquadFilter(),g=c.createGain();
 x.setPeriodicWave(w);y.setPeriodicWave(w);x.frequency.value=f;y.frequency.value=f;y.detune.value=3;
 lp.type='lowpass';lp.frequency.setValueAtTime(3200,t);lp.frequency.setTargetAtTime(1100,t+.05,1.4);lp.Q.value=.6;
 pk.type='peaking';pk.Q.value=5;pk.gain.value=11;pk.frequency.setValueAtTime(f*3,t);pk.frequency.exponentialRampToValueAtTime(Math.min(7000,f*14),t+d*.7); // jivari : le fil qui vibre sur le chevalet balaie les harmoniques
 x.connect(lp);y.connect(lp);lp.connect(pk);pk.connect(g);
 g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(v*.3,t+.012);g.gain.setTargetAtTime(v*.19,t+.05,.5);g.gain.setTargetAtTime(0,t+.9,d/4.5);
 RT(k,g,o,.4,.05,o.pan||0);x.start(t);y.start(t);x.stop(t+d*1.25);y.stop(t+d*1.25)}

function sympathetic(k,t,f,v,d,pan){const c=k.bus.ctx,g=c.createGain();
 for(const [r,a] of [[1,1],[2,.35]]){const x=c.createOscillator(),h=c.createGain();x.frequency.value=f*r;x.detune.value=(r==1?4:-3);h.gain.value=a;x.connect(h);h.connect(g);x.start(t);x.stop(t+d*1.3)}
 g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(v,t+.06);g.gain.setTargetAtTime(0,t+.06,d/4);k.bus.route(g,pan,.55,0)}

function sitar(k,t,m,v,o){const c=k.bus.ctx,f=o.f,chik=!!o.chik,d=chik?.2:Math.max(.4,Math.min(o.d||1.5,3.4)),br=.45+.55*k.M.bright;
 const a=c.createOscillator(),b=c.createOscillator(),ws=c.createWaveShaper(),lp=c.createBiquadFilter(),pk=c.createBiquadFilter(),g=c.createGain();
 a.type='sawtooth';b.type='sawtooth';b.detune.value=6;glide(a.frequency,t,f,o);glide(b.frequency,t,f,o);
 ws.curve=curve(chik?4:2.6); // jawari : le fil qui frôle le chevalet ajoute des harmoniques serrées
 lp.type='lowpass';lp.Q.value=1.6;lp.frequency.setValueAtTime(Math.min(10000,f*(chik?9:7)*br+700),t);lp.frequency.setTargetAtTime(Math.max(450,f*2.2),t+.01,d*.22);
 pk.type='peaking';pk.frequency.value=1700;pk.Q.value=1.2;pk.gain.value=5;
 a.connect(ws);b.connect(ws);ws.connect(lp);lp.connect(pk);pk.connect(g);env(g,t,.003,v*(chik?.34:.42),d);
 if(o.and)vibr(c,[a,b],t,2.2,22,0,d*1.5);
 RT(k,g,o,.32,.14,o.pan||-.1);a.start(t);b.start(t);a.stop(t+d*1.6);b.stop(t+d*1.6);
 if(!chik&&o.sym!==false)sympathetic(k,t,f,v*.1,Math.min(2.6,d*1.2),.1)} // cordes sympathiques

function sarod(k,t,m,v,o){const c=k.bus.ctx,f=o.f,d=Math.max(.4,Math.min(o.d||1.5,3)),br=.45+.55*k.M.bright;
 const a=c.createOscillator(),b=c.createOscillator(),lp=c.createBiquadFilter(),g=c.createGain();
 a.type='sawtooth';b.type='triangle';b.detune.value=4;glide(a.frequency,t,f,o);glide(b.frequency,t,f,o);
 lp.type='lowpass';lp.Q.value=2.2;lp.frequency.setValueAtTime(Math.min(9000,f*8*br+600),t);lp.frequency.setTargetAtTime(Math.max(380,f*1.8),t+.01,d*.2);
 a.connect(lp);b.connect(lp);lp.connect(g);env(g,t,.004,v*.4,d);
 if(o.and)vibr(c,[a,b],t,2.2,24,0,d*1.5);
 RT(k,g,o,.35,.1,o.pan||.1);a.start(t);b.start(t);a.stop(t+d*1.6);b.stop(t+d*1.6);
 const n=k.bus.ctx.createBufferSource(),nb=c.createBiquadFilter(),ng=c.createGain(); // clic de la plaque métallique
 n.buffer=k.bus.noise();nb.type='bandpass';nb.frequency.value=3200;nb.Q.value=1.4;ng.gain.setValueAtTime(v*.1,t);ng.gain.exponentialRampToValueAtTime(.0001,t+.03);n.connect(nb);nb.connect(ng);RT(k,ng,o,.1,0,0);n.start(t,Math.random());n.stop(t+.05)}

function santour(k,t,m,v,o){const c=k.bus.ctx,f=o.f,d=Math.max(.5,Math.min(o.d||1.6,2.6)),g=c.createGain(),br=k.M.bright;
 for(const dt of [-5,0,6]){const x=c.createOscillator(),mo=c.createOscillator(),mg=c.createGain(),h=c.createGain();x.frequency.value=f;x.detune.value=dt;mo.frequency.value=f*2.003;
  mg.gain.setValueAtTime(f*(.8+1.6*br),t);mg.gain.exponentialRampToValueAtTime(f*.04,t+.18);mo.connect(mg);mg.connect(x.frequency);x.connect(h);h.gain.value=.34;h.connect(g);x.start(t);mo.start(t);x.stop(t+d*1.5);mo.stop(t+d*1.5)}
 env(g,t,.002,v*.33,d);RT(k,g,o,.45,.18,o.pan||.15)}

function bansuri(k,t,m,v,o){const c=k.bus.ctx,f=o.f,dur=Math.max(.3,o.d||1),g=c.createGain(),x=c.createOscillator(),x2=c.createOscillator(),x3=c.createOscillator(),h2=c.createGain(),h3=c.createGain();
 x.type='sine';x2.type='sine';x3.type='sine';glide(x.frequency,t,f,o);glide(x2.frequency,t,f*2,{gf:o.gf&&o.gf*2,gt:o.gt});glide(x3.frequency,t,f*3,{gf:o.gf&&o.gf*3,gt:o.gt});
 h2.gain.value=.26+.2*k.M.bright;h3.gain.value=.07;x.connect(g);x2.connect(h2);h2.connect(g);x3.connect(h3);h3.connect(g);
 envS(g,t,Math.min(.14,dur*.4),v*.34,dur,.22);vibr(c,[x,x2,x3],t,5.1,o.and?30:(o.vb??7),.5,dur+.5);
 const n=c.createBufferSource(),nb=c.createBiquadFilter(),ng=c.createGain(); // souffle
 n.buffer=k.bus.noise();n.loop=true;nb.type='bandpass';nb.frequency.value=f*2.2;nb.Q.value=5;envS(ng,t,.08,v*.07,dur,.2);n.connect(nb);nb.connect(ng);
 RT(k,g,o,.5,.06,o.pan||0);RT(k,ng,o,.5,0,0);const e=t+dur+.4;for(const z of [x,x2,x3])z.start(t),z.stop(e);n.start(t,Math.random());n.stop(e)}

function reed(k,t,v,o,f,form,cut,q,vr,vd){const c=k.bus.ctx,dur=Math.max(.3,o.d||1),g=c.createGain(),a=c.createOscillator(),b=c.createOscillator(),sum=c.createGain();
 a.type='sawtooth';b.type='sawtooth';b.detune.value=form?5:9;glide(a.frequency,t,f,o);glide(b.frequency,t,f,o);a.connect(sum);b.connect(sum);
 const mix=c.createGain();mix.gain.value=1;
 for(const [fr,Q,gn] of form){const bp=c.createBiquadFilter();bp.type='bandpass';bp.frequency.value=fr;bp.Q.value=Q;const h=c.createGain();h.gain.value=gn;sum.connect(bp);bp.connect(h);h.connect(mix)}
 const lp=c.createBiquadFilter();lp.type='lowpass';lp.frequency.value=cut*(.55+.6*k.M.bright);lp.Q.value=.8;mix.connect(lp);lp.connect(g);
 envS(g,t,Math.min(.12,dur*.4),v,dur,.2);vibr(c,[a,b],t,vr,o.and?32:vd,.35,dur+.5);RT(k,g,o,.45,.06,o.pan||0);a.start(t);b.start(t);a.stop(t+dur+.4);b.stop(t+dur+.4)}
const shehnai=(k,t,m,v,o)=>reed(k,t,v*.42,o,o.f,[[1150,5,1.1],[2500,4,.7]],4500,5,5.6,10);
const sarangi=(k,t,m,v,o)=>reed(k,t,v*.4,o,o.f,[[900,3,1],[1900,3,.6]],2400,.8,4.6,13);
const voix=(k,t,m,v,o)=>{const V={a:[[800,8,1],[1150,9,.6],[2900,10,.25]],o:[[450,8,1],[800,9,.5],[2830,10,.2]],u:[[325,8,1],[700,9,.4],[2700,10,.15]]},vv=V[o.vow||'a'];return reed(k,t,v*.5,o,o.f,vv,3500,1,5,12)};

// tabla : dayan (droite, accordé sur Sa) + bayan (gauche, glisse sous la paume)
function tabla(k,t,m,v,o){const c=k.bus.ctx,B=o.bol,f0=o.f0,fb=o.fb;
 const sine=(tt,f,vv,d,pan,f1,tc)=>{const x=c.createOscillator(),g=c.createGain();x.frequency.setValueAtTime(f1||f,tt);if(f1)x.frequency.exponentialRampToValueAtTime(f,tt+(tc||.08));
  g.gain.setValueAtTime(vv,tt);g.gain.exponentialRampToValueAtTime(.0001,tt+d);x.connect(g);k.bus.route(g,pan,.2,0);x.start(tt);x.stop(tt+d+.05)};
 const nz=(tt,f,Q,vv,d,pan,type)=>{const n=c.createBufferSource(),b=c.createBiquadFilter(),g=c.createGain();n.buffer=k.bus.noise();b.type=type||'bandpass';b.frequency.value=f;b.Q.value=Q;
  g.gain.setValueAtTime(vv,tt);g.gain.exponentialRampToValueAtTime(.0001,tt+d);n.connect(b);b.connect(g);k.bus.route(g,pan,.15,0);n.start(tt,Math.random()*.9);n.stop(tt+d+.05)};
 const tin=(tt,vv,len)=>{sine(tt,f0,vv*.9,.55*len,.25);sine(tt,f0*2,vv*.42,.32*len,.25);sine(tt,f0*3,vv*.2,.18*len,.25);nz(tt,2400,1.5,vv*.25,.02,.25)};
 const na=(tt,vv)=>{sine(tt,f0*2,vv*.55,.1,.25);sine(tt,f0*3,vv*.3,.06,.25);nz(tt,2600,1.2,vv*.4,.05,.25)};
 const ta=(tt,vv)=>{sine(tt,f0*3,vv*.45,.07,.25);nz(tt,4200,1.4,vv*.5,.045,.25)};
 const tu=(tt,vv)=>sine(tt,f0,vv*.5,.13,.25);
 const ge=(tt,vv,len)=>{if(o.khali)return;sine(tt,fb,vv*1.1,.34*len,-.25,fb*1.7,.1);nz(tt,260,.7,vv*.35,.04,-.25,'lowpass')};
 const ka=(tt,vv)=>{if(o.khali)return;nz(tt,1100,1.2,vv*.5,.05,-.25);sine(tt,fb*1.4,vv*.3,.05,-.25)};
 const vv=v*.95;
 switch(B){case'dha':na(t,vv);ge(t,vv,1);break;case'dhin':case'dhi':tin(t,vv,B=='dhi'?.6:1);ge(t,vv,B=='dhi'?.7:1.2);break;case'tin':tin(t,vv,1);break;
  case'na':na(t,vv);break;case'ta':ta(t,vv);break;case'ti':na(t,vv*.6);break;case'tu':tu(t,vv);break;case'ge':ge(t,vv,1);break;case'ka':ka(t,vv);break;
  case'dhage':ge(t,vv,.8);na(t+o.sd*1.5,vv*.8);break;
  case'trk':for(let i=0;i<4;i++)(i%2?ta:na)(t+i*o.sd*o.q,vv*(.55+.12*i));break}}

const VOICES={tanpura,sitar,sarod,santour,bansuri,shehnai,sarangi,voix,tabla};

// ---------------------------------------------------------------------------------
// Génération : phrases (badhat), bandish, tan, tihai
// ---------------------------------------------------------------------------------
function setRaga(st,R){st.R=R;st.L=mkPL(R);st.sa0=nearI(st.L,0);st.samI=nearI(st.L,R.samS);
 st.rests=[st.sa0,nearI(st.L,R.vadi),nearI(st.L,R.samv),nearI(st.L,R.samv>6?R.samv-12:R.samv)];
 st.pakI=R.pak.map(p=>p.map(s=>nearI(st.L,s)));if(st.cur==null||st.cur>=st.L.length)st.cur=st.sa0}
// un chemin qui monte vers `goalS`, redescend vers `restI` ; chaque pas respecte asc/desc du raga
function phrase(k,st,i0,goalS,restI,maxN){const L=st.L,out=[i0];let i=i0,guard=0;const goal=Math.max(restI,nearI(L,goalS));
 while(i<goal&&out.length<maxN*.62&&guard++<40){let j=upI(L,i);if(j==i)break;if(k.chance(.24)){const j2=upI(L,j);if(j2>j&&j2<=goal)j=j2}
  if(k.chance(.18)){const b=dnI(L,i);if(b!=i){out.push(b);i=b;continue}}out.push(j);i=j}
 guard=0;while(i>restI&&out.length<maxN&&guard++<40){let j=dnI(L,i);if(j==i)break;if(k.chance(.2)){const j2=dnI(L,j);if(j2>=restI&&j2<j)j=j2}if(j<restI)j=restI;out.push(j);i=j}
 guard=0;while(i<restI&&guard++<10){i=Math.min(restI,upI(L,i));out.push(i)}
 if(out[out.length-1]!==restI)out.push(restI);return out}
const pickRest=(k,st)=>k.chance(.5)?st.sa0:k.pick(st.rests);
const stepsOf=k=>k.sd;
function push(st,e){st.q.push(e)}
function sortQ(st){st.q.sort((a,b)=>a.st-b.st)}

function kindOf(n){n=n.toUpperCase();return n.startsWith('ALAP')?'ALAP':n.startsWith('JOR')?'JOR':n.startsWith('JHALA')?'JHALA':n.startsWith('DRUT')?'DRUT':n.startsWith('GAT')?'GAT':n.startsWith('CODA')?'CODA':'ALAP'}

function genAlap(k,st){const sec=k.sec,pos=sec.pos,coda=st.kind=='CODA',R=st.R,reach=coda?6:PP(4,13,pos*1.1);
 const rest=coda&&sec.pos>.7?st.samI:pickRest(k,st);
 let seq;if(k.chance(.2+.4*pos)){const p=k.pick(st.pakI);seq=[st.cur,...p]}else seq=phrase(k,st,st.cur,reach,rest,8);
 const orn=.12+.4*pos,inst=INS[st.inst.alap]||INS.bansuri;let at=Math.max(k.st,st.nextGen);
 seq.forEach((idx,j)=>{const last=j==seq.length-1,dur=Math.round((last?26:9)*(.7+k.rnd()*.9)),prev=j?seq[j-1]:null;
  push(st,{st:at,idx,dur:dur+2,v:(.5+.28*k.M.energy)*(last?1:.9),role:'alap',gl:prev!=null&&Math.abs(idx-prev)<=2&&k.chance(inst.gl*(.45+orn)),prev,orn,and:R.and.includes(((L0(st,idx))%12+12)%12)&&dur>10});at+=dur});
 st.cur=seq[seq.length-1];st.nextGen=at+k.pick([6,10,16])}
const L0=(st,i)=>st.L[i].s;

function genJor(k,st){const pos=k.sec.pos,ng=pos<.45?4:2,n=8+((k.rnd()*7)|0);let at=Math.max(k.st,st.nextGen);
 const seq=phrase(k,st,st.cur,PP(7,18,pos),pickRest(k,st),n),orn=.3+.2*pos,inst=INS[st.inst.gat]||INS.sitar;
 seq.forEach((idx,j)=>{const prev=j?seq[j-1]:null,acc=j%4==0?1:.78;
  push(st,{st:at,idx,dur:ng,v:.5*acc*(.7+.4*k.M.energy),role:'gat',gl:prev!=null&&Math.abs(idx-prev)<=2&&k.chance(inst.gl*orn),prev,orn,kan:k.chance(orn*.25)});
  if(inst.pl&&j%4==3)push(st,{st:at+ng/2|0,idx:nearI(st.L,12),dur:1,v:.2,role:'gat',chik:true,fixS:12});at+=ng});
 if(k.lay('l')&&k.chance(.4))push(st,{st:at,idx:st.rests[k.chance(.5)?1:0],dur:14,v:.42,role:'alap',orn:.2});
 st.cur=seq[seq.length-1];st.nextGen=at+(k.chance(.5)?8:3)}

function genJhala(k,st){const pos=k.sec.pos,rate=pos<.5?2:1;let at=Math.max(k.st,st.nextGen),i=st.cur,patt=[12,12,0];
 const inst=INS[st.inst.gat]||INS.sitar,melo=phrase(k,st,i,PP(8,14,pos),pickRest(k,st),6);let m=0;
 for(let j=0;j<16;j+=rate){const slot=at+j;if(j%4==0){const idx=melo[m++%melo.length];push(st,{st:slot,idx,dur:4,v:.52,role:'gat',gl:false,orn:.3});st.cur=idx}
  else if(inst.pl)push(st,{st:slot,idx:nearI(st.L,patt[(j/rate|0)%3]),dur:1,v:.2+(j%4==2?.06:0),role:'gat',chik:true,fixS:patt[(j/rate|0)%3]})}
 st.nextGen=at+16}

// bandish : une pièce composée, un cycle de long, qui revient à chaque sam
function compose(k,st){const slots=st.cyc/2,line=new Array(slots).fill(-1),L=st.L;line[0]=st.samI;let j=2,i=st.sa0;
 while(j<slots-4){const useP=k.chance(.42),seq=useP?k.pick(st.pakI):phrase(k,st,i,PP(7,15,k.rnd()),pickRest(k,st),6);
  for(let q=0;q<seq.length&&j<slots-4;q++){line[j++]=seq[q];if(k.chance(.18)&&j<slots-4)j++}
  if(k.chance(.35)&&j<slots-4)line[j++]=-2;i=seq[seq.length-1]}
 const top=nearI(L,R_vadiTop(st)),path=[];let p=top;for(let q=0;q<4&&p>st.samI;q++){path.push(p);p=dnI(L,p)}
 for(let q=0;q<4;q++)line[slots-4+q]=path[q]!=null?path[q]:-1;st.line=line}
const R_vadiTop=st=>st.R.vadi+(st.R.vadi<6?12:0)>14?st.R.vadi:st.R.vadi+(st.R.vadi<5?12:0);

function playLine(k,st,cycN){const sl=st.line,n=sl.length,drut=st.kind=='DRUT',tan=cycN%4==3&&k.chance(.8);const base=k.st,orn=drut?.7:.55,inst=INS[st.inst.gat]||INS.sitar;
 const pv=k.hold?0:cl(.06+.3*k.M.drift+.12*k.sec.pos,0,.5);
 if(tan){const need=st.cyc-6;let idxs=[];st.cur=st.samI;while(idxs.length<need){const p=phrase(k,st,st.cur,PP(9,18,k.rnd()),k.chance(.5)?st.sa0:st.rests[1],14);idxs=idxs.concat(p.slice(1));st.cur=idxs[idxs.length-1]}
  idxs=idxs.slice(0,need);push(st,{st:base,idx:st.samI,dur:3,v:.62,role:'gat',orn});idxs.forEach((idx,j)=>push(st,{st:base+3+j,idx,dur:1,v:.4,role:'gat',gl:false,orn}));return}
 let prev=null;
 for(let j=(k.st==st.tihEnd?1:0);j<n;j++){let idx=sl[j];if(idx<0)continue;let e=j+1;while(e<n&&sl[e]==-1)e++;const dur=(e-j)*2;
  if(j&&k.chance(pv)){const d=k.chance(.5)?upI(st.L,idx):dnI(st.L,idx);idx=d}
  push(st,{st:base+j*2,idx,dur,v:(j==0?.62:.5)*(.75+.35*k.M.energy),role:'gat',gl:prev!=null&&Math.abs(idx-prev)<=2&&dur>2&&k.chance(inst.gl*orn),prev,orn,kan:j&&k.chance(orn*.2),and:false});
  if(drut&&dur==2&&j>0){const nx=k.chance(.5)?upI(st.L,idx):dnI(st.L,idx);push(st,{st:base+j*2+1,idx:nx,dur:1,v:.34,role:'gat',orn})}
  prev=idx}
 st.cur=st.samI}

// tihai : phrase tirée du pakad, jouée trois fois, la dernière note tombe sur le sam
function planTihai(k,st){const p=k.pick(st.pakI).slice();const n=cl(p.length,3,5);let ph=p.slice(-n);while(ph.length<3)ph.unshift(upI(st.L,ph[0]));
 ph[ph.length-1]=st.samI;const g=2,X=2*(2*ph.length+g)+2*(ph.length-1);st.tih={ph,g,X}}
function fireTihai(k,st,samAt){const {ph,g,X}=st.tih,n=ph.length,start=samAt-X,steps=new Set();
 for(let r=0;r<3;r++)ph.forEach((idx,i)=>{const at=start+r*(2*n+g)+2*i;if(at<k.st)return;const last=r==2&&i==n-1;steps.add(at);
  push(st,{st:at,idx,dur:last?8:2,v:last?.78:.55,role:'gat',gl:false,orn:.5,tih:true,last})});
 st.tihSteps=steps;st.tihEnd=samAt;st.q=st.q.filter(e=>e.tih||e.st<start);sortQ(st);planTihai(k,st)}

// ---------------------------------------------------------------------------------
function playEv(k,st,e){const nm=st.inst[e.role],g=INS[nm]||INS.sitar;let s=e.fixS!=null?e.fixS:st.L[e.idx].s;
 while(s+g.off*0<g.lo&&e.fixS==null)s+=12;while(s>g.hi&&e.fixS==null)s-=12;
 const f=fq(st.sa,s+g.off),dur=Math.max(.12,e.dur*k.sd),o={f,d:dur,and:e.and,chik:e.chik,pan:e.role=='alap'?.05:-.1};
 if(e.gl&&e.prev!=null&&!e.chik){let ps=st.L[e.prev].s;while(ps<g.lo)ps+=12;while(ps>g.hi)ps-=12;o.gf=fq(st.sa,ps+g.off);o.gt=Math.min(.32,dur*.45)}
 let t=k.t;
 if(e.kan&&!e.chik){const gi=upI(st.L,e.idx);let gs=st.L[gi].s;while(gs>g.hi)gs-=12;k.note(e.role,t,Math.round(ftom(fq(st.sa,gs+g.off))),e.v*.45,{f:fq(st.sa,gs+g.off),d:.08,pan:o.pan,nr:1});t+=.075}
 k.note(e.role,t,Math.round(ftom(f)),e.v,o)}

function tablaStep(k,st){if(!st.useTab||!(st.kind=='GAT'||st.kind=='DRUT')||!k.lay('d'))return;const sp=4/st.mult,M=st.tal.b.length,cp=(k.st-st.c0)%(M*sp),win=st.tihSteps&&k.st<=st.tihEnd;
 const base={f0:st.f0,fb:st.fb,sd:k.sd,q:sp/4};
 if(win){if(st.tihSteps.has(k.st))k.note('tab',k.t,48,.4,{...base,bol:k.st==st.tihEnd?'dha':'ta',d:.4,nr:1});return}
 if(cp%sp==0){const bi=cp/sp,bol=st.tal.b[bi],sam=bi==0;const accent=sam?.62:(st.tal.kh.includes(bi)?.26:.4);
  k.note('tab',k.t,48,accent*(.7+.4*k.M.energy),{...base,bol,khali:st.tal.kh.includes(bi),d:.5,nr:!sam})}
 else if(sp==4&&cp%4==2&&k.chance(.1+.5*Math.max(k.M.dance,k.M.density-.45)))k.note('tab',k.t,48,.18,{...base,bol:k.pick(['ti','ka','na']),d:.2,nr:1})}

function tanStep(k,st){if(!k.lay('h'))return;if(k.t+1e-3<st.tanT)return;const i=st.tanI++%4,sem=[st.R.tan,0,0,-12][i];
 const bt=k.sd*k.div;k.note('tan',k.t,Math.round(ftom(fq(st.sa,sem))),.45*(.8+.3*k.M.space),{f:fq(st.sa,sem),d:6,pan:[-.3,.2,-.15,.3][i],nr:1});
 st.tanT=k.t+bt*([1.05,.95,1,1.4][i])*(k.sec&&st.kind=='ALAP'?1.2:1)*(1+(k.rnd()-.5)*.08)}

// ---------------------------------------------------------------------------------
const STY={
 id:'RAGA',fam:'SAVANT',bpm:60,div:4,swing:0,kit:'aucun',evolve:false,autoFx:false,waitForDancer:false,groove:'teental',
 mix:{rv:.5,fb:.2,trim:1.5,dl:.75},
 transition:{piece:'fondu',style:'fondu'},
 ens:{tan:['tanpura'],alap:['bansuri'],gat:['sitar'],tab:['tabla']},
 layers:{tab:'d',tan:'h',alap:'l',gat:'m'},
 prio:{tab:3,gat:3,alap:3,tan:1},
 voices:VOICES,
 lead:'alap',
 pieces:[
  Q('YAMAN SOIR',60,50,'lyd','ALAP 40 hl e2|JOR 24 hlm e4|JHALA 12 hm e6|GAT 16 dhml e6|DRUT 16 dhml e8|CODA 8 hl e1|@0','tan:tanpura alap:bansuri gat:sitar tab:tabla',
   {rg:'yaman',tala:'teental',dm:'ALAP 8 hl e2|JOR 6 hlm e4|JHALA 3 hm e6|GAT 8 dhml e6|DRUT 8 dhml e8|CODA 3 hl e1|@0'}),
  Q('BHAIRAV AUBE',54,48,'hij','ALAP 32 hl e2|JOR 20 hlm e4|GAT 20 dhml e6|DRUT 10 dhml e8|CODA 8 hl e1|@0','tan:tanpura alap:shehnai gat:sarod tab:tabla',
   {rg:'bhairav',tala:'jhaptal',dm:'ALAP 8 hl e2|JOR 5 hlm e4|GAT 10 dhml e6|DRUT 10 dhml e8|CODA 3 hl e1|@0'}),
  Q('BHUPALI PLUIE',72,52,'pmaj','ALAP 24 hl e2|JOR 18 hlm e4|GAT 18 dhml e6|DRUT 18 dhml e8|CODA 6 hl e1|@0','tan:tanpura alap:bansuri gat:santour tab:tabla',
   {rg:'bhupali',tala:'dadra',dm:'ALAP 6 hl e2|JOR 6 hlm e4|GAT 9 dhml e6|DRUT 9 dhml e8|CODA 3 hl e1|@0'}),
  Q('MALKAUNS NUIT',50,46,'pmin','ALAP 48 hl e1|JOR 28 hlm e3|JHALA 14 hm e5|GAT 28 dhml e7|CODA 8 hl e1|@0','tan:tanpura alap:sarangi gat:sarod tab:tabla',
   {rg:'malkauns',tala:'rupak',dm:'ALAP 8 hl e1|JOR 6 hlm e3|JHALA 3 hm e5|GAT 14 dhml e7|CODA 3 hl e1|@0'}),
  Q('DARBARI',44,45,'aeo','ALAP 48 hl e1|JOR 24 hlm e3|GAT 24 dhml e6|CODA 8 hl e1|@0','tan:tanpura alap:voix gat:sitar tab:tabla',
   {rg:'darbari',tala:'ektal',dm:'ALAP 10 hl e1|JOR 6 hlm e3|GAT 12 dhml e6|CODA 3 hl e1|@0'}),
  Q('TODI',66,49,'phr','ALAP 32 hl e2|JOR 20 hlm e4|JHALA 12 hm e6|GAT 16 dhml e6|DRUT 16 dhml e8|CODA 6 hl e1|@0','tan:tanpura alap:sitar gat:sitar tab:tabla',
   {rg:'todi',tala:'teental',dm:'ALAP 8 hl e2|JOR 5 hlm e4|JHALA 3 hm e6|GAT 8 dhml e6|DRUT 8 dhml e8|CODA 3 hl e1|@0'}),
  Q('DESH',84,51,'mix','ALAP 16 hl e2|JOR 12 hlm e4|GAT 24 dhml e7|DRUT 24 dhml e9|CODA 6 hl e1|@0','tan:tanpura alap:bansuri gat:bansuri tab:tabla',
   {rg:'desh',tala:'keherwa',dm:'ALAP 6 hl e2|JOR 4 hlm e4|GAT 10 dhml e7|DRUT 10 dhml e9|CODA 3 hl e1|@0'}),
  Q('BAGESHRI',56,47,'dor','ALAP 40 hl e2|JOR 24 hlm e4|GAT 16 dhml e6|DRUT 16 dhml e8|CODA 8 hl e1|@0','tan:tanpura alap:sarangi gat:sitar tab:tabla',
   {rg:'bageshri',tala:'teental',dm:'ALAP 8 hl e2|JOR 6 hlm e4|GAT 8 dhml e6|DRUT 8 dhml e8|CODA 3 hl e1|@0'}),
  Q('MARWA',58,48,'hij','ALAP 36 hl e2|JOR 20 hlm e4|JHALA 10 hm e6|GAT 20 dhml e7|DRUT 10 dhml e8|CODA 6 hl e1|@0','tan:tanpura alap:sarangi gat:sitar tab:tabla',
   {rg:'marwa',tala:'jhaptal',dm:'ALAP 8 hl e2|JOR 5 hlm e4|JHALA 3 hm e6|GAT 10 dhml e7|DRUT 5 dhml e8|CODA 3 hl e1|@0'}),
  Q('JOR SANS TABLA',56,50,'lyd','ALAP 40 hl e1|JOR 40 hlm e3|JHALA 16 hm e5|JOR 24 hlm e3|CODA 12 hl e1|@1','tan:tanpura alap:sarangi gat:sitar tab:tabla',
   {rg:'yaman',rs:['yaman','yaman','bhupali','yaman','yaman'],tala:'teental',notab:true,dm:'ALAP 10 hl e1|JOR 8 hlm e3|JHALA 5 hm e5|JOR 6 hlm e3|CODA 4 hl e1|@1'}),
 ],
 init(k,P){const R=RG[P.x.rg],st={q:[],cur:null,tanT:0,tanI:0,nextGen:0,c0:0,mult:1,cycN:0,kind:'ALAP',tihSteps:null,tihEnd:-1,line:null,
   inst:{alap:(P.ins.alap||['bansuri'])[0],gat:(P.ins.gat||['sitar'])[0]},tal:TL[P.x.tala],useTab:!P.x.notab};
  st.sa=mtof(P.key);setRaga(st,R);st.cyc=st.tal.b.length*4;st.f0=st.sa;while(st.f0<170)st.f0*=2;st.fb=st.f0/2;while(st.fb>118)st.fb/=2;
  planTihai(k,st);return st},
 section(k,st){const sec=k.sec;st.kind=kindOf(sec.n);st.c0=k.st;st.nextGen=k.st;st.cycN=0;st.sa=mtof(k.key);st.mult=st.kind=='DRUT'?2:1;
  if(k.P.x.rs){const nr=RG[k.P.x.rs[sec.i%k.P.x.rs.length]];if(nr!==st.R){const sem=st.L[st.cur??st.sa0].s;setRaga(st,nr);st.cur=nearI(st.L,sem);st.line=null;st.q=[]}}
  if(st.kind=='ALAP'||st.kind=='CODA'||st.kind=='JOR'||st.kind=='JHALA'){st.cur=st.kind=='ALAP'?st.sa0:st.cur}
  if((st.kind=='GAT'||st.kind=='DRUT')&&!st.line)compose(k,st);
  st.q=st.q.filter(e=>e.st>=k.st);st.tihFired=false;planTihai(k,st)},
 bar(k,st){},
 step(k,st){
  // 1. section en cours : génération des phrases, du bandish, de la tan, du tihai
  const kd=st.kind,sec=k.sec,stepIn=sec.bi*k.spb+k.s,total=sec.b*k.spb,remaining=total-stepIn;
  if(kd=='ALAP'||kd=='CODA'){if(k.st>=st.nextGen&&!st.q.length)genAlap(k,st)}
  else if(kd=='JOR'){if(k.st>=st.nextGen&&!st.q.length)genJor(k,st)}
  else if(kd=='JHALA'){if(k.st>=st.nextGen&&!st.q.length)genJhala(k,st)}
  else if(kd=='GAT'||kd=='DRUT'){const cp=(k.st-st.c0)%st.cyc;if(cp==0&&!(st.tihSteps&&k.st<=st.tihEnd&&st.q.length&&st.q.some(e=>e.tih&&e.st>k.st))){playLine(k,st,st.cycN++)}
   if(remaining==st.tih.X&&!st.tihFired&&k.lay('m')){st.tihFired=true;fireTihai(k,st,k.st+remaining)}}
  // 2. notes planifiées, 3. bourdon
  sortQ(st);
  while(st.q.length&&st.q[0].st<=k.st){const e=st.q.shift();if(e.role=='alap'&&!k.lay('l'))continue;if(e.role=='gat'&&!k.lay('m'))continue;playEv(k,st,e)}
  tanStep(k,st);
  // 4. tabla
  tablaStep(k,st)},
 vary(k,st,amt){if(st.line){const n=1+((amt*3)|0);for(let i=0;i<n;i++){const j=1+((k.rnd()*(st.line.length-5))|0);if(st.line[j]>=0)st.line[j]=k.chance(.5)?upI(st.L,st.line[j]):dnI(st.L,st.line[j])}}},
 fill(k,st){ // tape : tihai au prochain sam (gat), sinon une tan rapide
  if((st.kind=='GAT'||st.kind=='DRUT')&&k.lay('m')){const cp=(k.st-st.c0)%st.cyc;let toSam=st.cyc-cp;if(toSam<st.tih.X+4)toSam+=st.cyc;fireTihai(k,st,k.st+toSam)}
  else{const seq=phrase(k,st,st.cur,15,st.sa0,12);let at=k.st+1;for(const idx of seq){push(st,{st:at++,idx,dur:1,v:.4,role:st.kind=='ALAP'||st.kind=='CODA'?'alap':'gat',orn:.3})}sortQ(st)}},
 gesture(k,st,ev){if(ev.type=='stroke'&&k.t-(st.lastSym||-9)>4){st.lastSym=k.t;[0,7,st.R.vadi].forEach((s,i)=>sympathetic(k,k.t+i*.12,fq(st.sa,s+12),.12,3.5,(i-1)*.4));return true}return false},
 map:{bright:{light:.4,y:.4,stroke:.3,energy:.1}},
};
if(G)G.style(STY);else if(typeof window!=='undefined')window.GALET_RAGA=STY;
// Coût ESP32 : 1 voix par note (2 pour la caresse) + tanpura 4 cordes de 6 s ≈ 6 voix ; un solo + tabla tiennent dans 12 voix.
// Les cordes sympathiques et le bruit de souffle sont des sources de plus, à retirer si le budget le demande (o.sym=false).
})();
