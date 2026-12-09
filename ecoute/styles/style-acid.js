(()=>{
const AC_CACHE=new WeakMap();
const mtof=m=>440*Math.pow(2,(m-69)/12);
const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));

// ---------- branchements ----------
function acOut(b,node,pan=0,rv=0,dl=0,dest){const c=b.ctx,p=c.createStereoPanner();p.pan.value=cl(pan,-1,1);node.connect(p);p.connect(dest||AC_CACHE.get(b.out).main);
 if(rv){const g=c.createGain();g.gain.value=rv;p.connect(g);g.connect(b.revIn)}
 if(dl){const g=c.createGain();g.gain.value=dl;p.connect(g);g.connect(b.dlyIn)}}
function acCurve(k){const n=1024,c=new Float32Array(n);for(let i=0;i<n;i++){const x=i/(n-1)*2-1;c[i]=Math.tanh(k*x)/Math.tanh(k)}return c}

// voix et tampons propres à un bus (créés une fois, réutilisés d'une pièce à l'autre)
function acBus(b){let V=AC_CACHE.get(b.out);if(V)return V;const c=b.ctx,sr=c.sampleRate;
 V={};V.main=c.createGain();V.main.connect(b.out);
 // bruit blanc
 V.noise=c.createBuffer(1,sr,sr);{const d=V.noise.getChannelData(0);let s=22222;for(let i=0;i<d.length;i++){s=(s*1103515245+12345)&0x7fffffff;d[i]=s/0x3fffffff-1}}
 // métal 808 : six carrés désaccordés (rendus une fois ; sur ESP32 ce serait un échantillon de 0,5 s)
 V.metal=c.createBuffer(1,sr/2|0,sr);{const d=V.metal.getChannelData(0),fr=[205.3,304.4,369.6,522.7,540,800].map(f=>f*1.6);
  for(let i=0;i<d.length;i++){let v=0;for(const f of fr)v+=((i*f/sr)%1<.5?1:-1);d[i]=v/6}}
 // bus « pompé » par le kick (nappe, stabs, basse roulante)
 V.duck=c.createGain();V.duck.connect(V.main);
 AC_CACHE.set(b.out,V);V.l303=[0,1].map(()=>mk303(b));return V}

// ---------- la 303 ----------
// oscillateur → deux passe-bas en série (4 pôles, la résonance sur le premier) → VCA → disto → passe-haut → panoramique + envois
function mk303(b){const c=b.ctx,o=c.createOscillator(),f1=c.createBiquadFilter(),f2=c.createBiquadFilter(),vca=c.createGain(),pre=c.createGain(),sh=c.createWaveShaper(),post=c.createGain(),hp=c.createBiquadFilter(),pan=c.createStereoPanner(),sr=c.createGain(),sd=c.createGain();
 o.type='sawtooth';o.frequency.value=110;f1.type=f2.type='lowpass';f1.frequency.value=f2.frequency.value=300;f1.Q.value=8;f2.Q.value=.6;
 hp.type='highpass';hp.frequency.value=38;vca.gain.value=0;sh.curve=acCurve(3);sh.oversample='2x';sr.gain.value=.04;sd.gain.value=.1;
 o.connect(f1);f1.connect(f2);f2.connect(vca);vca.connect(pre);pre.connect(sh);sh.connect(post);post.connect(hp);hp.connect(pan);pan.connect(AC_CACHE.get(b.out).main);pan.connect(sr);sr.connect(b.revIn);pan.connect(sd);sd.connect(b.dlyIn);o.start();
 return {o,f1,f2,vca,pre,sh,post,pan,sr,sd,acc:0,lastF:110,w:'',ds:0}}
function set303(v,w,ds){if(v.w!==w){v.o.type=w;v.w=w}if(v.ds!==ds){v.sh.curve=acCurve(ds);v.pre.gain.value=1+ds*.12;v.post.gain.value=1/Math.sqrt(1+ds*.5);v.ds=ds}}
function rest303(v,t){v.vca.gain.cancelScheduledValues(t);v.vca.gain.setTargetAtTime(0,t,.006)}
// une note : slideIn = glissé depuis la note précédente (pas de réattaque, l'enveloppe continue), slideOut = la porte reste ouverte
function note303(v,t,sd,m,acc,slideIn,slideOut,q){const f=mtof(m),fo=v.o.frequency,g=v.vca.gain,cut=q.fc;
 fo.cancelScheduledValues(t);if(slideIn){fo.setValueAtTime(v.lastF,t);fo.setTargetAtTime(f,t,.022)}else fo.setValueAtTime(f,t);v.lastF=f;
 v.acc=acc?Math.min(1,v.acc*.6+.55):v.acc*.45;
 const Q=1+q.res*21+(acc?3:0);for(const fl of[v.f1,v.f2]){fl.frequency.cancelScheduledValues(t)}v.f1.Q.setValueAtTime(Q,t);
 if(!slideIn||acc){const pk=Math.min(11000,cut*(1+q.env*7)+(acc?q.acc*(900+2600*v.acc):0)),dec=acc?.16:q.dec;
  for(const fl of[v.f1,v.f2]){fl.frequency.setValueAtTime(pk,t);fl.frequency.setTargetAtTime(cut,t+.002,dec/3)}}
 g.cancelScheduledValues(t);const lv=q.vol*(acc?1.45:1);
 if(!slideIn){g.setTargetAtTime(lv,t,.0015);g.setTargetAtTime(lv*.55,t+.01,sd*2.5)}else if(acc)g.setTargetAtTime(lv,t,.01);
 if(!slideOut)g.setTargetAtTime(0,t+sd*q.gate,.007);else g.setTargetAtTime(0,t+sd*2.6,.02)}

// ---------- batterie synthétisée ----------
function kick(b,V,t,v,o={}){const c=b.ctx,os=c.createOscillator(),g=c.createGain(),tu=o.tune||50,top=o.top||(tu*5),dec=o.dec||.45;
 os.frequency.setValueAtTime(top,t);os.frequency.exponentialRampToValueAtTime(tu*1.25,t+.035);os.frequency.exponentialRampToValueAtTime(tu,t+.2);
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.002);g.gain.setTargetAtTime(v*.6,t+.01,.05);g.gain.setTargetAtTime(0,t+.06,dec/4);
 let n=g;if(o.drive){const sh=c.createWaveShaper(),pg=c.createGain();sh.curve=acCurve(1+o.drive*4);pg.gain.value=1/(1+o.drive*.4);g.connect(sh);sh.connect(pg);n=pg}
 os.connect(g);acOut(b,n,0,o.rv||0,0);os.start(t);os.stop(t+dec+.3);
 nzHit(b,V,t,'highpass',o.click||3200,v*.32,.008,0);
 // creux pompé : le reste du mix s'efface sous le kick
 const d=V.duck.gain;d.cancelScheduledValues(t);d.setTargetAtTime(.38,t,.004);d.setTargetAtTime(1,t+.03,.09)}
function nzHit(b,V,t,type,fq,v,d,pan=0,rv=0,dl=0,q){const c=b.ctx,s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=V.noise;f.type=type;f.frequency.value=fq;f.Q.value=q??(type=='bandpass'?1.5:.7);
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.001);g.gain.setTargetAtTime(0,t+.002,d/3.5);s.connect(f);f.connect(g);acOut(b,g,pan,rv,dl);s.start(t,(t*7.31)%.8);s.stop(t+d*1.6+.05)}
function metal(b,V,t,v,d,fq=9000,pan=.2,rv=0){const c=b.ctx,s=c.createBufferSource(),bp=c.createBiquadFilter(),hp=c.createBiquadFilter(),g=c.createGain();s.buffer=V.metal;s.loop=true;
 bp.type='bandpass';bp.frequency.value=fq;bp.Q.value=.9;hp.type='highpass';hp.frequency.value=fq*.72;
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.001);g.gain.setTargetAtTime(0,t+.003,d/3.5);s.connect(bp);bp.connect(hp);hp.connect(g);acOut(b,g,pan,rv,0);s.start(t,(t*3.7)%.4);s.stop(t+d*1.7+.05);return g}
function snare(b,V,t,v,o={}){const c=b.ctx;for(const[f,a]of[[o.f||185,1],[(o.f||185)*1.78,.55]]){const os=c.createOscillator(),g=c.createGain();os.type='triangle';os.frequency.setValueAtTime(f*1.4,t);os.frequency.exponentialRampToValueAtTime(f,t+.02);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*.5*a,t+.001);g.gain.setTargetAtTime(0,t+.002,.035);os.connect(g);acOut(b,g,0,.06,0);os.start(t);os.stop(t+.25)}
 nzHit(b,V,t,'highpass',1400,v*.55,o.d||.17,0,o.rv??.12,o.dl||0)}
function clap(b,V,t,v,rv=.18){for(let i=0;i<3;i++)nzHit(b,V,t+i*.0105,'bandpass',1150,v*.9,.011,0,0,0,2.2);nzHit(b,V,t+.031,'bandpass',1150,v*.75,.17,0,rv,0,2.2)}
function rim(b,V,t,v,pan=-.2,dl=0){const c=b.ctx,os=c.createOscillator(),g=c.createGain();os.type='triangle';os.frequency.value=1680;g.gain.setValueAtTime(v*.6,t);g.gain.setTargetAtTime(0,t+.001,.008);os.connect(g);acOut(b,g,pan,.05,dl);os.start(t);os.stop(t+.06);nzHit(b,V,t,'bandpass',3200,v*.45,.012,pan,0,dl)}
function cow(b,V,t,v,pan=.3){const c=b.ctx,bp=c.createBiquadFilter(),g=c.createGain();bp.type='bandpass';bp.frequency.value=2400;bp.Q.value=1.2;
 for(const f of[540,800]){const os=c.createOscillator();os.type='square';os.frequency.value=f;os.connect(bp);os.start(t);os.stop(t+.35)}
 g.gain.setValueAtTime(v*.5,t);g.gain.setTargetAtTime(v*.18,t+.002,.01);g.gain.setTargetAtTime(0,t+.03,.08);bp.connect(g);acOut(b,g,pan,.08,.15)}
function tom(b,V,t,v,f=140,pan=-.3){const c=b.ctx,os=c.createOscillator(),g=c.createGain();os.frequency.setValueAtTime(f*1.6,t);os.frequency.exponentialRampToValueAtTime(f,t+.06);
 g.gain.setValueAtTime(v*.7,t);g.gain.setTargetAtTime(0,t+.005,.09);os.connect(g);acOut(b,g,pan,.15,0);os.start(t);os.stop(t+.5)}
function zap(b,V,t,v,pan){const c=b.ctx,os=c.createOscillator(),g=c.createGain();os.type='sine';os.frequency.setValueAtTime(2400,t);os.frequency.exponentialRampToValueAtTime(90,t+.12);
 g.gain.setValueAtTime(v*.4,t);g.gain.setTargetAtTime(0,t+.01,.04);os.connect(g);acOut(b,g,pan,.1,.35);os.start(t);os.stop(t+.25)}
function shaker(b,V,t,v,pan=.35){const c=b.ctx,s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=V.noise;f.type='bandpass';f.frequency.value=7800;f.Q.value=1.4;
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.012);g.gain.setTargetAtTime(0,t+.014,.018);s.connect(f);f.connect(g);acOut(b,g,pan,0,0);s.start(t,(t*5.1)%.8);s.stop(t+.12)}
function crash(b,V,t,v){metal(b,V,t,v*.7,1.8,6500,-.15,.25);nzHit(b,V,t,'highpass',5200,v*.5,1.5,.15,.2)}

// ---------- autour de la 303 ----------
// stab d'accord : deux scies désaccordées par note, filtre qui se referme, souvent dans l'écho
function stab(b,V,t,ms,v,o){const c=b.ctx,f=c.createBiquadFilter(),g=c.createGain(),d=o.d||.22;f.type='lowpass';f.Q.value=o.q||2;
 f.frequency.setValueAtTime(o.cut*2.4,t);f.frequency.setTargetAtTime(o.cut*.6,t+.002,d/3);
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+(o.a||.003));g.gain.setTargetAtTime(0,t+(o.a||.003),d/2.6);
 for(const m of ms)for(const det of o.det||[-9,9]){const os=c.createOscillator();os.type=o.w||'sawtooth';os.frequency.value=mtof(m);os.detune.value=det;os.connect(f);os.start(t);os.stop(t+d*2.2+.1)}
 f.connect(g);acOut(b,g,o.pan||0,o.rv||.15,o.dl||0,V.duck)}
// « piano » de house : partiels sinus qui s'éteignent vite, attaque frappée
function piano(b,V,t,ms,v,pan=0){const c=b.ctx;for(const m of ms){const f0=mtof(m);for(const[r,a,d]of[[1,1,.9],[2,.45,.5],[3,.2,.3],[4.02,.12,.18]]){const os=c.createOscillator(),g=c.createGain();os.frequency.value=f0*r;
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*a/ms.length*1.6,t+.002);g.gain.setTargetAtTime(0,t+.003,d/3);os.connect(g);acOut(b,g,pan,.22,.12,V.duck);os.start(t);os.stop(t+d*1.6+.05)}}}
// nappe supersaw (5 scies par note), lente, pompée
function pad(b,V,t,ms,dur,v,cut){const c=b.ctx,f=c.createBiquadFilter(),g=c.createGain();f.type='lowpass';f.frequency.value=cut;f.Q.value=.8;
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+dur*.3);g.gain.setValueAtTime(v,t+dur*.75);g.gain.linearRampToValueAtTime(0,t+dur);
 for(const m of ms)for(const det of[-21,-8,0,8,21]){const os=c.createOscillator();os.type='sawtooth';os.frequency.value=mtof(m);os.detune.value=det;os.connect(f);os.start(t);os.stop(t+dur+.05)}
 f.connect(g);acOut(b,g,0,.5,0,V.duck)}
// basse roulante (trance) : scie filtrée très courte
function sub(b,V,t,m,v){const c=b.ctx,os=c.createOscillator(),f=c.createBiquadFilter(),g=c.createGain();os.type='sawtooth';os.frequency.value=mtof(m);f.type='lowpass';f.Q.value=2;
 f.frequency.setValueAtTime(900,t);f.frequency.setTargetAtTime(220,t+.002,.03);g.gain.setValueAtTime(v,t);g.gain.setTargetAtTime(0,t+.05,.03);os.connect(f);f.connect(g);acOut(b,g,0,0,0,V.duck);os.start(t);os.stop(t+.3)}
// montée de bruit sur une durée
function riser(b,V,t,dur,v){const c=b.ctx,s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=V.noise;s.loop=true;f.type='bandpass';f.Q.value=2.5;
 f.frequency.setValueAtTime(350,t);f.frequency.exponentialRampToValueAtTime(9000,t+dur);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+dur*.97);g.gain.linearRampToValueAtTime(0,t+dur+.02);
 s.connect(f);f.connect(g);acOut(b,g,0,.3,.2);s.start(t);s.stop(t+dur+.05)}

// ---------- la ligne : générateur à graine (densité, accents, glissés, octaves, accroche A A') ----------
function gen(k,o,L){const p=[],half=o.cell?Math.max(2,L>>1):L;
 for(let i=0;i<half;i++){const on=i%4==0?1.25:i%2?.85:1;const g=i==0||k.rnd()<o.dens*on;
  p.push({g,d:k.rnd()<o.rb?0:k.pick(o.dg),o:k.rnd()<o.up?1:k.rnd()<o.dn?-1:0,a:k.rnd()<o.acc*(i%4>=2?1.35:.75),sl:false})}
 // accroche : la seconde moitié reprend la première, avec une fin qui répond
 for(let i=half;i<L;i++){const q={...p[i-half]};if(i>=L-o.ans){q.g=k.rnd()<o.dens+.1;q.d=k.pick(o.dg);q.o=k.rnd()<o.up*1.5?1:0;q.a=k.rnd()<o.acc}p.push(q)}
 for(let i=0;i<L;i++)if(p[i].g&&p[(i+1)%L].g&&k.rnd()<o.sl)p[i].sl=true;
 // pas plus de 3 silences d'affilée
 let r=0;for(let i=0;i<L;i++){if(p[i].g)r=0;else if(++r>3){p[i].g=true;r=0}}
 return p}
function mut(k,p,n,o){for(let j=0;j<n;j++){const i=(k.rnd()*p.length)|0,c=p[i],w=k.rnd();
  if(w<.35)c.d=k.pick(o.dg);else if(w<.55)c.a=!c.a;else if(w<.72)c.o=c.o?0:(k.rnd()<.7?1:-1);else if(w<.86){if(i)c.g=!c.g}else c.sl=!c.sl&&p[(i+1)%p.length].g}}
const cp=p=>p.map(c=>({...c}));

// ---------- kits : couloirs de batterie (motif 16 pas : x fort, o moyen, . rien ; e = énergie minimale) ----------
const L16=s=>s.replace(/\s/g,'');
const KIT={
 '909':[['kick','x...x...x...x...',0],['clap','....x.......x...',.22],['ohat','..x...x...x...x.',.34],['hat','xoxoxoxoxoxoxoxo',.5],['ride','x.o.x.o.x.o.x.o.',.72]],
 hard:[['kick','x...x...x...x...',0],['rumble','..o...o...o...o.',.3],['ohat','..x...x...x...x.',.25],['clap','....x.......x...',.4],['hat','oxoooxoooxoooxoo',.55],['ride','x.x.x.x.x.x.x.x.',.75]],
 dub:[['kick','x...x...x...x...',0],['rim','....x..o....x...',.15],['shaker','oxoooxoooxoooxoo',.4],['ohat','..x.......x.....',.55],['tom','..........o..o..',.75]],
 trance:[['kick','x...x...x...x...',0],['ohat','..x...x...x...x.',.25],['clap','....x.......x...',.38],['hat','oxooooxooxooooxo',.5],['ride','x.x.x.x.x.x.x.x.',.78]],
 brk:[['kick','x.....x...x.....',0],['snare','....x..o.o..x..o',.15],['hat','x.x.x.x.x.x.x.ox',.3],['ohat','..............x.',.45],['shaker','oxoxoxoxoxoxoxox',.62],['ride','x...x...x...x...',.78]],
 '808':[['kick8','x......x..x.....',0],['clap','....x.......x...',.2],['hat','x.xxx.x.x.xxx.x.',.35],['cow','x..x..x...x..x..',.55],['zap','.......x.......o',.7],['tom','.............ooo',.82]],
 min:[['kick','x...x...x...x...',0],['rim','..x..o....x..o.x',.2],['hat','..o...o...o...o.',.32],['shaker','xoxoxoxoxoxoxoxo',.52],['clap','....x.......x...',.7]],
 house:[['kick','x...x...x...x...',0],['clap','....x.......x...',.2],['ohat','..x...x...x...x.',.3],['shaker','oxoooxoooxoooxoo',.42],['hat','xoxoxoxoxoxoxoxo',.6]]};

// ---------- utilitaires de pièce ----------
const nt=(k,d,oct)=>{const sc=k.scale,n=sc.length;return k.key+12*(oct+Math.floor(d/n))+sc[((d%n)+n)%n]};
const chord=(k,deg,ivs,oct)=>ivs.map(i=>nt(k,deg+i,oct));
const prog=k=>k.sec?cl(k.sec.pos||0):0;
// budget de voix du moteur (ESP32 : 12 voix) ; sans k.voice tout joue
const room=(k,prio,d,t)=>!k.voice||k.voice(prio,d,t);
const DPRIO={kick:3,kick8:3,clap:3,snare:3,rumble:2,hat:2,ohat:2,ride:1,rim:2,cow:1,tom:1,zap:1,shaker:1};

// paramètres par défaut d'une pièce (surchargés par P.x)
const DEF={lvl:1,w:'sawtooth',ds:3,cut:.3,res:.55,env:.5,dec:.35,acc:.7,gate:.55,vol:.2,dl:.08,oct:-1,kit:'909',sw:0,ride:'up',
 g:{dens:.7,acc:.3,sl:.22,up:.15,dn:.06,rb:.3,dg:[0,0,2,3,4,6,-1],cell:true,ans:3},L:16,lens:null,
 b2:null,ch:null,chR:'..x...x...x...x.',pad:false,sub:false,kick:{tune:50,dec:.45,drive:0}};

const ACID={
 id:'ACID',fam:'RYTHMES',bpm:126,div:4,swing:0,
 mix:{rv:.12,fb:.3,trim:.5,dl:.75},autoFx:false,
 kit:'aucun',transition:{piece:'filtre',style:'mix'},
 layers:{acid:'m',acid2:'t',chords:'h',pad:'h',bass:'b',drums:'d'},
 prio:{drums:3,acid:3,bass:3,acid2:2,chords:1,pad:1},
 voices:{acOut,mk303,note303,kick,snare,clap,metal,rim,cow,tom,zap,shaker,crash,stab,piano,pad,sub,riser},
 pieces:[],

 init(k,P){const x={...DEF,...(P.x||{}),g:{...DEF.g,...((P.x||{}).g||{})},kick:{...DEF.kick,...((P.x||{}).kick||{})}};
  const A=gen(k,x.g,x.L);let B=null,gb=null;
  if(x.b2){gb={...x.g,...x.b2.g};B=gen(k,gb,x.b2.L||16)}
  const loop=+(/@(\d+)/.exec(P.f)||[0,0])[1];acBus(k.bus).main.gain.value=x.lvl;
  return {x,A,A0:cp(A),B,B0:B&&cp(B),gb,loop,lastI:-1,cycle:0,burst:0,prevA:false,prevB:false,len:x.L,kitL:KIT[x.kit]||KIT['909'],ohG:null,lastSec:-1}},

 section(k,st){const s=k.sec,x=st.x;
  if(s.i<=st.lastI){st.cycle++;// retour de la forme : la pièce revient à son thème (ou garde ce qu'elle a appris)
   if(!k.hold&&k.rnd()<.6){st.A=cp(st.A0);if(st.B0)st.B=cp(st.B0)}}
  st.lastI=s.i;
  if(x.lens){st.len=x.lens[(s.i+st.cycle)%x.lens.length]}
  if(!k.hold&&s.i>0&&!s.brk)mut(k,st.A,1+(k.rnd()<.4?1:0),x.g);
  const b=k.bus,V=acBus(b);
  if(s.bld)riser(b,V,k.t,s.b*k.spb*k.sd,.05+.03*k.M.energy);
  if(s.brk&&k.fx&&k.fx.throw)k.fx.throw(3);
  // crash sur le 1 en sortant d'une montée ou d'un break
  if(!s.brk&&s.i>0&&k.lay('d')&&(st.wasBld||st.wasBrk||k.M.energy>.6))crash(b,V,k.t,.16);
  st.wasBld=s.bld;st.wasBrk=s.brk},

 bar(k,st){const x=st.x,s=k.sec;
  // en cours de section longue, la ligne bouge doucement toutes les 8 mesures (vitesse = drift)
  if(!k.hold&&s&&!s.brk&&s.bi>0&&s.bi%8==0&&k.rnd()<.35+.5*k.M.drift)mut(k,st.A,1,x.g);
  if(!k.hold&&st.B&&k.bar%4==0&&k.rnd()<.3*k.M.drift+.1)mut(k,st.B,1,st.gb)},

 step(k,st){const x=st.x,b=k.bus,V=acBus(b),M=k.M,s=k.s,sd=k.sd,sec=k.sec||{l:'dbmhlt',brk:false,bld:false};
  // niveau : la section seule monte jusqu'à ~0,9 (e9), la danse emmène au bout
  const t=k.t+(s%2?x.sw*sd:0),E=cl(M.energy),pr=prog(k);
  // ----- batterie -----
  if(k.lay('d')){const lastBeatOfBuild=sec.bld&&sec.bi==sec.b-1&&s>=12,W=!!k.waiting;
   for(const[ty,pat,e]of st.kitL){const ch=pat[s];if(ch=='.')continue;
    if(sec.brk&&ty!='rim'&&ty!='shaker')continue;
    if(E<e)continue;if(lastBeatOfBuild&&ty!='snare')continue;
    // on a arrêté de danser : le rythme attend (le moteur met k.waiting)
    if(W&&/kick|clap|snare|rumble/.test(ty))continue;
    if(!room(k,DPRIO[ty]||1,.2,t))continue;
    const v=(ch=='x'?1:.55)*(.85+.15*k.rnd());dr(k,st,b,V,ty,t,v,x,E)}
   // montée : roulement de caisse claire qui se resserre
   if(sec.bld){const every=pr<.5?4:pr<.75?2:1;if(s%every==0)snare(b,V,t,.18+.4*pr,{d:.1,rv:.15})}}
  // ----- basse roulante -----
  if(x.sub&&k.lay('b')&&!sec.brk&&s%4&&!k.waiting&&room(k,3,.12,t)){sub(b,V,t,nt(k,k.chord||0,-2),.16*(s%4==1?.8:1))}
  // ----- accords -----
  if(x.ch&&k.lay('h')&&E>.2){const deg=k.chord||0;
   if((x.chR[s]=='x'||(x.chR[s]=='o'&&E>.6))&&room(k,1,.4,t))chords(k,b,V,t,x,deg,M)}
  if(x.pad&&k.lay('h')&&s==0&&(k.bar%2==0)&&room(k,1,sd*k.spb*2,t)){const deg=k.chord||0;pad(b,V,t,chord(k,deg,[0,2,4,7],0),sd*k.spb*2,.028,700+2400*M.bright)}
  // ----- la 303 -----
  const q=knobs(k,st,x,M,pr,sec);
  play303(k,st,V.l303[0],st.A,st.len,t,sd,q,x.oct,'A',k.lay('m'));
  if(st.B){const on=k.lay('t')||(E>.85&&k.lay('m'));const q2={...q,vol:q.vol*.62,fc:q.fc*1.25,dec:q.dec*.8};
   play303(k,st,V.l303[1],st.B,x.b2.L||16,t,sd,q2,x.b2.oct??0,'B',on)}
 },

 vary(k,st,amt){mut(k,st.A,1+Math.round(amt*3),st.x.g);if(st.B&&amt>.4)mut(k,st.B,1,st.gb)},

 // tape / claquement : roulement + rafale d'accents à l'octave, la ligne bouge un peu
 fill(k,st){const b=k.bus,V=acBus(b),sd=k.sd;for(let i=0;i<8;i++)snare(b,V,k.t+i*sd/2,.12+.05*i,{d:.08,rv:.1});tom(b,V,k.t+sd*4,.4,180,.3);
  st.burst=6;if(!k.hold)mut(k,st.A,2,st.x.g);if(k.fx&&k.fx.throw)k.fx.throw(2)},

 // sortie de pièce ou de style : on ferme les portes, on arrête les deux 303 (elles seront recréées par la pièce suivante)
 free(k,st,why){const V=AC_CACHE.get(k.bus.out);if(!V)return;const n=k.bus.ctx.currentTime;for(const v of V.l303){rest303(v,n);v.o.stop(n+.3)}AC_CACHE.delete(k.bus.out)}
};

// les boutons de la 303, tournés par les capteurs
function knobs(k,st,x,M,pr,sec){const ride=x.ride=='up'?pr:x.ride=='wave'?.5-.5*Math.cos(2*Math.PI*((k.bar%32)+k.s/k.spb)/32):x.ride=='hill'?Math.sin(Math.PI*pr):.5;
 const c=cl(x.cut+.42*(M.bright-.6)+.38*ride+.22*M.tension+(sec.brk?.08:0),0,1);
 return {fc:55*Math.pow(2,c*6.6),res:cl(x.res+.35*M.motion+.2*M.tension+(sec.brk?.12:0)),env:cl(x.env+.3*M.motion+.15*M.energy),
  dec:x.dec*(1+1.6*(M.stroke||0)),acc:x.acc,gate:x.gate,vol:x.vol,dl:cl(x.dl+.45*Math.abs(M.x-.5)*2+(sec.brk?.18:0))}}

function play303(k,st,v,pat,L,t,sd,q,oct,id,on){const x=st.x;set303(v,id=='A'?x.w:(x.b2.w||'square'),id=='A'?x.ds:(x.b2.ds??x.ds*.7));
 v.sd.gain.setTargetAtTime(id=='A'?q.dl:cl(q.dl+.2),t,.05);v.pan.pan.setTargetAtTime(id=='A'?(k.M.x-.5)*.5:-.35+(k.M.x-.5)*.3,t,.05);
 const key=id=='A'?'prevA':'prevB';
 if(!on){if(st[key])rest303(v,t);st[key]=false;return}
 const i=(k.st%L+L)%L,c=pat[i],prev=pat[(i-1+L)%L];
 // densité vivante : à basse énergie la 303 laisse quelques pas, l'accent et le 1 restent
 const keep=c.g&&(c.a||i==0||k.rnd()<.55+.6*k.M.density)&&room(k,id=='A'?3:2,sd,t);
 if(!keep){if(st[key])rest303(v,t);st[key]=false;return}
 let acc=c.a,o=c.o;if(id=='A'&&st.burst>0){st.burst--;acc=true;o=Math.max(o,st.burst%2?1:0)}
 const slideIn=st[key]&&prev.sl&&prev.g,slideOut=c.sl&&pat[(i+1)%L].g;
 const m=nt(k,c.d+(k.chord||0),oct+o);
 note303(v,t,sd,m,acc,slideIn,slideOut,q);st[key]=slideOut;
 if(!slideIn)k.ring(m+12,id=='A'?(c.d%3-1)*.4:-.4,acc?1:0,t)}

function chords(k,b,V,t,x,deg,M){const ty=x.ch,br=M.bright;
 if(ty=='house')stab(b,V,t,chord(k,deg,[0,2,4],0),.045,{cut:900+2600*br,d:.14,w:'square',det:[-6,6],rv:.12,dl:.1});
 else if(ty=='detroit')stab(b,V,t,chord(k,deg,[0,2,4,6,8],0),.03,{cut:700+2200*br,d:.5,a:.006,rv:.35,dl:.3,pan:-.1});
 else if(ty=='dub')stab(b,V,t,chord(k,deg,[0,2,4,6],0),.04,{cut:600+1800*br,d:.12,q:3,rv:.2,dl:.75,pan:.2});
 else if(ty=='rave')piano(b,V,t,chord(k,deg,[0,2,4,7],1),.06,.1)}

function dr(k,st,b,V,ty,t,v,x,E){const kk=x.kick;
 switch(ty){
  case'kick':kick(b,V,t,.85*v,{tune:kk.tune,dec:kk.dec,drive:kk.drive+(x.kit=='hard'?E*.8:0)});break;
  case'kick8':kick(b,V,t,.9*v,{tune:kk.tune||44,top:110,dec:kk.dec||1.1,drive:kk.drive});break;
  case'rumble':{const c=b.ctx,os=c.createOscillator(),f=c.createBiquadFilter(),g=c.createGain();os.frequency.value=kk.tune||50;f.type='lowpass';f.frequency.value=180;
   g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.22*v,t+.02);g.gain.setTargetAtTime(0,t+.04,.06);os.connect(f);f.connect(g);acOut(b,g,0,.35,0,V.duck);os.start(t);os.stop(t+.35);break}
  case'clap':clap(b,V,t,.32*v,x.kit=='808'?.3:.18);break;
  case'snare':snare(b,V,t,.4*v,{f:200,d:v<.7?.08:.18});break;
  case'hat':{if(st.ohG){st.ohG.gain.cancelScheduledValues(t);st.ohG.gain.setTargetAtTime(0,t,.004);st.ohG=null}metal(b,V,t,.1*v*(.7+.5*E),.045+.03*E,9500,.22);break}
  case'ohat':st.ohG=metal(b,V,t,.11*v,.28,8500,-.18);break;
  case'ride':metal(b,V,t,.045*v,1.1,5600,.35,.12);break;
  case'rim':rim(b,V,t,.32*v,-.2,x.kit=='dub'?.35:0);break;
  case'cow':cow(b,V,t,.3*v,.3);break;
  case'tom':tom(b,V,t,.45*v,x.kit=='808'?110:150,-.3);break;
  case'zap':zap(b,V,t,.5*v,k.rnd()-.5);break;
  case'shaker':shaker(b,V,t,.09*v*(.6+.6*E),.35);break}}

// ---------- les 10 pièces ----------
// Q(nom, tempo, tonique MIDI, mode, forme, instruments, réglages, thème)
// Couches : d batterie, m 303, t seconde 303, h accords / nappe, b basse roulante. eN = énergie prévue de la section (0-9).
const Qx=(n,bpm,key,mo,f,x)=>({n,bpm,key,mo,f,x,air:'',ins:{}});
ACID.pieces=[
 // la maison de Chicago : 909 nu et une 303 en scie qui ne lâche pas, filtre qui monte à chaque section
 Qx('LYSERGIQUE',126,45,'phr','INTRO 8 d e3|LIGNE 8 dm e4|SQUELCH 16 dm e6|BREAK 8 m ! e2|MONTEE 4 dm ^|ACIDE 16 dm e8|SQUELCH 8 dm e5|@2',
  {w:'sawtooth',ds:2.5,cut:.28,res:.6,env:.55,dec:.4,sw:.08,kit:'909',g:{dens:.72,acc:.3,sl:.22,dg:[0,0,0,3,5,7,-2,1],rb:.25}}),
 // hangar : 303 carrée saturée, deux lignes de 16 et 12 pas qui se décalent, kick qui gronde
 Qx('ENTREPOT',136,43,'aeo','KICK 4 d e4|LIGNE 8 dm e5|USINE 16 dm e7|DOUBLE 16 dmt e8|TROU 4 m ! e2|MONTEE 4 dmt ^|DOUBLE 16 dmt e9|@2',
  {lvl:0.47,w:'square',ds:8,cut:.22,res:.72,env:.6,dec:.25,kit:'hard',kick:{tune:48,dec:.5,drive:.6},lens:[16,16,12,16],
   g:{dens:.82,acc:.45,sl:.3,up:.25,dg:[0,0,3,5,7,10,-2],rb:.35,cell:false},b2:{L:12,oct:1,w:'square',ds:4,g:{dens:.55,acc:.5,sl:.35,up:.1}}}),
 // lagune : acid dub, rimshot, accords mineurs jetés dans l'écho, 303 qui part loin à chaque inclinaison
 Qx('LAGUNE',116,48,'dor','INTRO 8 dh e3|COURANT 16 dmh e5 c0,0,3,3|ECHO 8 mh ! e2|COURANT 16 dmh e6 c0,0,4,3|LARGUE 8 dmht e7 c0,4|@1',
  {w:'sawtooth',ds:1.8,cut:.32,res:.5,env:.4,dec:.5,dl:.3,sw:.1,kit:'dub',ch:'dub',chR:'..x...x...x...o.',ride:'wave',
   g:{dens:.55,acc:.25,sl:.35,dg:[0,0,2,4,6,7,-3],rb:.35},b2:{L:7,oct:1,w:'sawtooth',ds:1,g:{dens:.5,acc:.2,sl:.4}}}),
 // transe : la 303 en doubles croches continues dans un mode oriental, basse qui galope, nappe au break, grande montée
 Qx('TRANSE',142,40,'hij','INTRO 8 db e4|ROULEAU 16 dbm e6|ENVOL 16 dbmt e8|NUAGE 8 mh ! e2|MONTEE 8 dbm ^|ENVOL 16 dbmth e9|@1',
  {lvl:0.75,w:'sawtooth',ds:3,cut:.35,res:.55,env:.45,dec:.22,oct:0,kit:'trance',sub:true,pad:true,kick:{tune:52,dec:.35},
   g:{dens:1,acc:.25,sl:.1,up:.25,dn:0,dg:[0,1,2,3,4,5,7],rb:.2,cell:true,ans:4},b2:{L:16,oct:2,w:'square',ds:1,g:{dens:.4,acc:.3,sl:.2,up:0}}}),
 // cassure : breakbeat qui swingue, 303 funky avec beaucoup de glissés, seconde ligne courte (6 pas)
 Qx('CASSURE',132,50,'dor','BREAK 4 d e4|CASSE 16 dm e6|ROUE 8 dmt e7|VIDE 4 m ! e2|MONTEE 4 dm ^|CASSE 16 dmt e8|@1',
  {lvl:0.75,w:'sawtooth',ds:4,cut:.3,res:.6,env:.55,dec:.3,sw:.14,kit:'brk',
   g:{dens:.58,acc:.35,sl:.38,up:.2,dg:[0,0,2,3,4,6,-1],rb:.25},b2:{L:6,oct:1,w:'square',ds:2,g:{dens:.6,acc:.4,sl:.2}}}),
 // circuit : électro, 808 qui tient, cloche, lasers, 303 carrée syncopée
 Qx('CIRCUIT',122,41,'aeo','INTRO 4 d e3|CIRCUIT 16 dm e6|LASER 8 dmt e7|PANNE 4 d ! e2|CIRCUIT 16 dmt e8|@1',
  {lvl:0.55,w:'square',ds:4,cut:.26,res:.65,env:.5,dec:.28,sw:.06,kit:'808',kick:{tune:44,dec:1.1,drive:.2},
   g:{dens:.6,acc:.35,sl:.18,up:.3,dg:[0,0,3,5,7,-2],rb:.3},b2:{L:16,oct:1,w:'square',ds:2,g:{dens:.3,acc:.5,sl:0,up:.3}}}),
 // néon : acid de Detroit, accords de neuvième qui tournent, 303 ronde et peu résonante, ride
 Qx('NEON',128,45,'dor','INTRO 8 dh e3|NEON 16 dmh e5 c0,0,5,3|LIGNE 16 dmht e7 c0,5,3,4|NUIT 8 h ! e2|NEON 16 dmh e7 c0,0,5,3|@1',
  {w:'sawtooth',ds:1.5,cut:.36,res:.38,env:.35,dec:.45,sw:.06,kit:'909',ch:'detroit',chR:'x.....x.....x...',ride:'wave',
   g:{dens:.62,acc:.22,sl:.25,dg:[0,0,2,4,6,7],rb:.3},b2:{L:16,oct:1,w:'sawtooth',ds:1,g:{dens:.45,acc:.2,sl:.3}}}),
 // folie : acid de rave à 148, disto au maximum, accents qui s'empilent, coupures brèves
 Qx('FOLIE',148,44,'phr','KICK 4 d e5|FOLIE 16 dm e8|CRISE 8 dmt e9|ARRET 2 m ! e3|MONTEE 4 dmt ^|FOLIE 16 dmt e9|@1',
  {lvl:0.48,w:'sawtooth',ds:11,cut:.25,res:.8,env:.7,dec:.2,kit:'hard',kick:{tune:50,dec:.4,drive:1},
   g:{dens:.85,acc:.55,sl:.35,up:.3,dg:[0,0,1,3,5,7,-2],rb:.3},b2:{L:15,oct:1,w:'square',ds:6,g:{dens:.6,acc:.6,sl:.3}}}),
 // fil : minimal, presque rien, une ligne de longueur impaire (7, 9, 5, 11 pas) qui tourne contre la mesure
 Qx('FIL',122,46,'aeo','INTRO 8 d e3|FIL 16 dm e5|FIL 16 dm e6|CREUX 8 m ! e3|FIL 16 dm e7|FIL 16 dm e6|@1',
  {w:'sawtooth',ds:2,cut:.24,res:.62,env:.5,dec:.32,sw:.05,kit:'min',lens:[7,7,9,5,11,9],ride:'hill',
   g:{dens:.5,acc:.3,sl:.25,up:.12,dg:[0,0,0,7,3,-2],rb:.45,cell:false}}),
 // aurore : acid solaire en mixolydien, piano de house, tambourin, la 303 chante
 Qx('AURORE',120,50,'mix','INTRO 8 dh e3|SOLEIL 16 dmh e6 c0,3,4,0|CIEL 8 mh ! e2|MONTEE 4 dmh ^|SOLEIL 16 dmht e8 c0,3,4,0|@1',
  {w:'sawtooth',ds:2,cut:.34,res:.5,env:.45,dec:.4,sw:.1,kit:'house',ch:'rave',chR:'..x..x..x.x..x..',
   g:{dens:.6,acc:.3,sl:.3,up:.2,dg:[0,2,4,0,7,9,-1],rb:.3},b2:{L:16,oct:1,w:'square',ds:1,g:{dens:.35,acc:.3,sl:.3,up:.1}}})];

if(typeof GALET!=='undefined'&&GALET.style)GALET.style(ACID);
if(typeof window!=='undefined')window.ACID_STYLE=ACID;
})();
