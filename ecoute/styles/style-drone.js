(function(){
'use strict';
const Q=(typeof GALET!=='undefined'&&GALET.Q)||((n,bpm,key,mo,f,ins='',x={},air='')=>({n,bpm,key,mo,f,x,air,
 ins:Object.fromEntries(ins.split(' ').filter(Boolean).map(s=>{const[k,v]=s.split(':');return[k,v.split('/')]}))}));
const dzCl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const dzF=m=>440*Math.pow(2,(m-69)/12);
const dzSm=x=>{x=dzCl(x);return x*x*(3-2*x)};
const dzS=(t,p,ph=0)=>Math.sin(2*Math.PI*t/p+ph);
const dzBt=(hz,f)=>1200*Math.log2(1+hz/Math.max(30,f)); // battement en Hz -> écart en cents à la fréquence f
const dzLerp=(a,b,x)=>a+(b-a)*x;
const STEP=1.5; // pas d'échantillonnage des automations (s)

// ---------------------------------------------------------------------------------
// Arche : courbe d'énergie lissée tirée de la forme de la pièce (en mesures depuis le début)
// ---------------------------------------------------------------------------------
function dzCurve(P){const F=GALET.parseForm(P.f),S=F.secs;let tot=0;const sc=S.map(s=>{const o={b0:tot,b:s.b,e:s.e};tot+=s.b;return o});
 const loopB=sc[F.loop].b0,span=Math.max(1,tot-loopB);
 const wb=b=>b>=tot?loopB+((b-loopB)%span):b;
 const cv=b=>{b=wb(b);let i=0;while(i+1<sc.length&&b>=sc[i+1].b0)i++;const s=sc[i],nx=sc[i+1]||sc[F.loop];return s.e+(nx.e-s.e)*dzSm(((b-s.b0)/s.b-.6)/.4)};
 return{cv,wb,tot}}

// ---------------------------------------------------------------------------------
// Coeur d'une voix longue : un segment de 15 à 35 s, fondu entrant et sortant, automations échantillonnées
// toutes les 1,5 s sur l'enveloppe o.env(t) = {lev, cut, bt, g[], ...}. o.rat (nombre ou fonction du temps) = rapport de fréquence.
// ---------------------------------------------------------------------------------
function dzCore(k,t,m,v,o,build){const c=k.bus.ctx,d=o.d,F=Math.min(o.fade??8,d*.42),out=c.createGain(),f00=dzF(m);
 const rat=tt=>typeof o.rat=='function'?o.rat(tt):(o.rat||1),glide=typeof o.rat=='function';
 const X={c,k,o,t,os:[],tick:[],f0:f00*rat(t),fq:tt=>f00*rat(tt),
  osc(type,mult,det){const x=c.createOscillator();x.type=type;x.frequency.value=f00*rat(t)*mult;x.detune.value=det||0;x._m=mult;X.os.push(x);return x},
  nz(){const s=c.createBufferSource();s.buffer=k.bus.noise();s.loop=true;s.start(t,k.rnd()*.9);s.stop(t+d+.2);return s}};
 build(X,out);
 for(let tt=t,first=true;;first=false){
  const E=o.env?o.env(tt):{},fd=Math.max(0,Math.min(1,(tt-t)/F,(t+d-tt)/F)),A=(p,val)=>first?p.setValueAtTime(val,tt):p.linearRampToValueAtTime(val,tt);
  A(out.gain,v*fd*(E.lev??1));
  if(glide){const r=f00*rat(tt);for(const x of X.os)if(x._m!=null)A(x.frequency,r*x._m)}
  for(const fn of X.tick)fn(tt,E,A);
  if(tt>=t+d)break;tt=Math.min(tt+STEP,t+d)}
 k.bus.route(out,o.pan||0,o.rv??.55,o.dl||0);
 for(const x of X.os){x.start(t);x.stop(t+d+.25)}
 if(o.st){o.st.segs.push({g:out,end:t+d});o.st.segs=o.st.segs.filter(s=>s.end>t-1)}}

// ---------------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------------
const VW={a:[800,1150,2900],o:[450,800,2830],u:[325,700,2700],e:[400,1700,2600],i:[270,2140,2950]};
const SOLO={
 duduk:{type:'sawtooth',lp:3200,fm:[[900,6,1],[2300,7,.5]],dry:.35,vib:[5.3,9],vd:1.2,sc:30,br:.05,brQ:2},
 ney:{type:'triangle',lp:4500,fm:[],dry:1,vib:[4.6,6],vd:1.5,sc:60,br:.2,brQ:3},
 cello:{type:'sawtooth',lp:1900,fm:[[300,2,.7],[1500,3,.4]],dry:.5,vib:[5.6,10],vd:.8,sc:20,br:.02,brQ:1},
 orgflute:{type:'sine',lp:4000,fm:[],dry:1,vib:[0,0],vd:.1,sc:0,br:.05,brQ:3,h2:.35},
 sarangi:{type:'sawtooth',lp:2800,fm:[[700,5,1],[1800,6,.8],[3000,6,.4]],dry:.25,vib:[5,14],vd:.6,sc:90,br:.08,brQ:2}};
const BUILD={
 // cordes frottées : trois dents de scie qui battent, filtre passe-bas, vibrato, bruit d'archet
 cordes(X,out){const{c,o,k}=X,fl=c.createBiquadFilter();fl.type='lowpass';fl.Q.value=o.q||1.4;fl.connect(out);
  const lf=c.createOscillator(),lg=c.createGain();lf.frequency.value=4.4+k.rnd()*1.2;lg.gain.value=o.vib??4;lf.connect(lg);X.os.push(lf);
  const xs=[-1,0,1].map(s=>{const x=X.osc('sawtooth',1,0);x.connect(fl);lg.connect(x.detune);return[x,s]});
  const nb=c.createBiquadFilter(),ng=c.createGain();nb.type='bandpass';nb.frequency.value=Math.min(4000,X.f0*3);nb.Q.value=1.2;ng.gain.value=o.bow??.03;X.nz().connect(nb);nb.connect(ng);ng.connect(fl);
  X.tick.push((tt,E,A)=>{A(fl.frequency,E.cut??1200);const w=dzBt(E.bt??.4,X.f0);for(const[x,s]of xs)A(x.detune,s*w)})},
 // additif : partiels [rapport, amplitude, groupe, type]. Chaque partiel = deux oscillateurs qui battent ; le groupe a son gain d'arche ;
 // E.sp (cents) écarte le second oscillateur (la brisure d'un bol en deux sons)
 add(X,out){const{c,o}=X,fl=c.createBiquadFilter();fl.type='lowpass';fl.Q.value=.5;fl.connect(out);
  const G=[],gn=j=>G[j]||(G[j]=(()=>{const g=c.createGain();g.connect(fl);return g})()),ps=[];
  for(const[r,a,j,tp]of o.parts){const pg=c.createGain();pg.gain.value=a*.5;pg.connect(gn(j||0));for(const s of[-1,1]){const x=X.osc(tp||o.type||'sine',r,0);x.connect(pg);ps.push([x,s])}}
  if(o.wind){const nb=c.createBiquadFilter(),ng=c.createGain();nb.type='bandpass';nb.frequency.value=X.f0*o.wind.r;nb.Q.value=o.wind.q||1.5;ng.gain.value=o.wind.a;X.nz().connect(nb);nb.connect(ng);ng.connect(out)}
  X.tick.push((tt,E,A)=>{A(fl.frequency,E.cut??6000);G.forEach((g,j)=>A(g.gain,E.g&&E.g[j]!=null?E.g[j]:1));
   const w=dzBt(E.bt??.4,X.f0),sp=E.sp||0;for(const[x,s]of ps)A(x.detune,s*w+(s>0?sp:0))})},
 // chœur : trois dents de scie dans trois formants de voyelle (E.vw = [voyelleA, voyelleB, mélange])
 choeur(X,out){const{c,o,k}=X,fl=c.createBiquadFilter();fl.type='lowpass';fl.Q.value=.7;fl.connect(out);
  const pre=c.createGain();pre.gain.value=.5;const fb=[0,1,2].map(j=>{const b=c.createBiquadFilter(),g=c.createGain();b.type='bandpass';b.Q.value=[8,9,10][j];g.gain.value=[1,.7,.35][j]*1.4;pre.connect(b);b.connect(g);g.connect(fl);return b});
  const lf=c.createOscillator(),lg=c.createGain();lf.frequency.value=4.8+k.rnd()*.8;lg.gain.value=o.vib??5;lf.connect(lg);X.os.push(lf);
  const xs=[-1,0,1].map(s=>{const x=X.osc('sawtooth',1,0);x.connect(pre);lg.connect(x.detune);return[x,s]});
  X.tick.push((tt,E,A)=>{A(fl.frequency,E.cut??2400);const w=dzBt(E.bt??.4,X.f0),v=E.vw||o.vw||['o','o',0];
   for(let j=0;j<3;j++)A(fb[j].frequency,dzLerp(VW[v[0]][j],VW[v[1]][j],v[2]));for(const[x,s]of xs)A(x.detune,s*w)})},
 // souffle : bruit blanc dans des bandes étroites calées sur des partiels du bourdon ; elles suivent la fréquence (glissement)
 souffle(X,out){const{c,o}=X,n=X.nz(),bs=o.bands.map(b=>{const f=c.createBiquadFilter(),g=c.createGain();f.type='bandpass';f.Q.value=b.q;g.gain.value=b.a*Math.sqrt(b.q)*1.6;n.connect(f);f.connect(g);g.connect(out);return[f,b]});
  X.tick.push((tt,E,A)=>{const base=X.fq(tt);for(const[f,b]of bs)A(f.frequency,Math.min(9000,base*b.r*(1+(b.dr||0)*(E.s2||0))))})},
 // soliste long : un seul souffle, entrée lente, vibrato qui s'installe, légère montée de hauteur à l'attaque
 solo(X,out){const{c,o,k,t}=X,S=SOLO[o.kind||'duduk'],lp=c.createBiquadFilter(),pre=c.createGain(),dry=c.createGain();lp.type='lowpass';lp.frequency.value=S.lp;lp.Q.value=.6;pre.gain.value=.5;pre.connect(lp);dry.gain.value=S.dry;lp.connect(dry);dry.connect(out);
  for(const[f,q,g]of S.fm){const b=c.createBiquadFilter(),bg=c.createGain();b.type='bandpass';b.frequency.value=f;b.Q.value=q;bg.gain.value=g*Math.sqrt(q)*.5;lp.connect(b);b.connect(bg);bg.connect(out)}
  const lf=c.createOscillator(),lg=c.createGain();lf.frequency.value=S.vib[0]*(.95+k.rnd()*.1);lg.gain.setValueAtTime(0,t);lg.gain.linearRampToValueAtTime(S.vib[1],t+S.vd);lf.connect(lg);X.os.push(lf);
  for(const s of[-3,3]){const x=X.osc(S.type,1,s);x.connect(pre);lg.connect(x.detune);if(S.sc){x.detune.setValueAtTime(s-S.sc,t);x.detune.linearRampToValueAtTime(s,t+.2)}}
  if(S.h2){const x=X.osc('sine',2,2);const hg=c.createGain();hg.gain.value=S.h2;x.connect(hg);hg.connect(pre)}
  if(S.br){const nb=c.createBiquadFilter(),ng=c.createGain();nb.type='bandpass';nb.frequency.value=Math.min(6000,X.f0*2);nb.Q.value=S.brQ;ng.gain.value=S.br*2;X.nz().connect(nb);nb.connect(ng);ng.connect(out)}}};
// voix directes (notes courtes à décroissance)
const DIRECT={
 // coup de bol / cloche : partiels inharmoniques qui s'éteignent à des vitesses différentes
 frappe(k,t,m,v,o){const c=k.bus.ctx,f=dzF(m)*(o.rat||1),d=o.d||10,pr=o.pr||[1,2.71,5.15,8.46],pa=o.pa||[1,.5,.28,.14],g=c.createGain(),os=[];
  pr.forEach((r,i)=>{for(const s of[-1,1]){const x=c.createOscillator(),h=c.createGain();x.type='sine';x.frequency.value=f*r;x.detune.value=s*(o.bt??1.2)*(1+i*.4);h.gain.value=pa[i]*.5;x.connect(h);h.connect(g);os.push(x);
    h.gain.setValueAtTime(pa[i]*.5,t);h.gain.setTargetAtTime(0,t+.01,d/(4+i*1.5))}});
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+(o.a||.012));k.bus.route(g,o.pan||0,o.rv??.7,o.dl||0);for(const x of os){x.start(t);x.stop(t+d*1.3+.3)}},
 // goutte d'eau : sinus dont la hauteur tombe de 6 % en 40 ms, longue réverbération
 drop(k,t,m,v,o){const c=k.bus.ctx,f=dzF(m)*(o.rat||1),x=c.createOscillator(),g=c.createGain(),d=o.d||2.5;x.frequency.setValueAtTime(f*1.06,t);x.frequency.exponentialRampToValueAtTime(f,t+.04);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.004);g.gain.setTargetAtTime(0,t+.004,d/6);x.connect(g);k.bus.route(g,o.pan||0,o.rv??.9,o.dl??.45);x.start(t);x.stop(t+d+.2)},
 // corde de tanpura : le fil (jawari) fait monter les harmoniques aigus après l'attaque : le partiel n culmine à n x 45 ms
 pluck(k,t,m,v,o){const c=k.bus.ctx,f=dzF(m)*(o.rat||1),d=o.d||6.5,g=c.createGain(),os=[],N=9;
  for(let n=1;n<=N;n++){const x=c.createOscillator(),h=c.createGain(),a=(n==1?1:.9/Math.pow(n,.6))*(n>=4&&n<=7?1.25:1);x.type='sine';x.frequency.value=f*n*(1+(n*n)*1e-5);h.gain.setValueAtTime(.0001,t);
   h.gain.exponentialRampToValueAtTime(a*.35,t+.02+n*.045*(o.jw||1));h.gain.setTargetAtTime(0,t+.02+n*.045*(o.jw||1),d*.35/(1+n*.14));x.connect(h);h.connect(g);os.push(x)}
  g.gain.value=v;k.bus.route(g,o.pan||0,o.rv??.55,o.dl||0);for(const x of os){x.start(t);x.stop(t+d*1.2+.4)}}};
function dzVoice(k,t,m,v,o){const s=o.src||'cordes';if(DIRECT[s])return DIRECT[s](k,t,m,v,o);dzCore(k,t,m,v,o,BUILD[s])}

// ---------------------------------------------------------------------------------
// Enveloppe standard d'une couche : lev (niveau), cut (filtre), bt (battements en Hz), g[j] (groupes de partiels)
// ---------------------------------------------------------------------------------
function dzEnv(st,L,tt){const b=(tt-st.t0)/st.bd,e=st.cv(b),p=L.ph||0,s1=dzS(tt,47,p),s2=dzS(tt,71,p+1.3),s3=dzS(tt,113,p+2.1),s4=dzS(tt,191,p+.7),lo=L.lo??.3,gt=L.gt||[0,.25,.45,.65,.8,.9,.95,1];
 const E={e,b,s1,s2,s3,s4,lev:(lo+(1-lo)*dzSm(e*(L.ek??1.15)))*(1+.14*s1),cut:L.c0*Math.pow(L.c1/L.c0,dzCl(.1+e*.8+.12*s2))*st.bm,bt:(L.b0+(L.b1-L.b0)*(.5+.5*s3))*st.dm,g:[]};
 for(let j=0;j<(L.ng||4);j++)E.g[j]=dzSm((e-gt[j])*3.5)*(1+.25*s4*(j?1:0));
 if(L.fx)L.fx(E,st,tt,b);return E}
const ly=(role,lay,o)=>Object.assign({role,lay,ov:2,bars:6,k:1,vel:.1,pan:0,rv:.55,c0:200,c1:1600,b0:.3,b1:.8,lo:.3,ph:0,src:'cordes'},o);
// la fondamentale de pièce R(b) et la secousse
const dzShf=(st,tt)=>{const s=st.sh;return s?s.from*Math.pow(s.to/s.from,dzSm((tt-s.t0)/10)):1};
const dzRoot=(st,tt)=>(st.c.R?st.c.R((tt-st.t0)/st.bd,st):1)*dzShf(st,tt);

// ---------------------------------------------------------------------------------
// Soliste : phrases de longues notes dans l'échelle (en rapports) de la pièce ; marche aléatoire, pause longue entre phrases
// ---------------------------------------------------------------------------------
function dzLead(k,st,C){const D=C.ld;if(!D||k.hold||!k.lay('l')||k.t<(st.nextLd||0))return;
 const sc=typeof D.sc=='function'?D.sc(st,k):D.sc,n=sc.length;
 if(st.li==null)st.li=(n/2)|0;if(!st.pl)st.pl=D.n[0]+((k.rnd()*(D.n[1]-D.n[0]+1))|0);
 st.li=dzCl(st.li+k.pick([-2,-1,-1,0,1,1,2]),0,n-1);
 const d=D.d[0]+k.rnd()*(D.d[1]-D.d[0]),e=st.cv((k.t-st.t0)/st.bd);
 k.note('ld',k.t,k.key+(D.oct||0),D.vel*(.7+.5*e),{src:D.src||'solo',kind:D.kind,vw:D.vw,d,fade:Math.min(d*.38,D.fade??3),rat:sc[st.li]*dzRoot(st,k.t),pan:(k.rnd()-.5)*.6,rv:.6,dl:D.dl||0,cut:D.cut,env:D.src=='choeur'?tt=>({lev:1,cut:2600,bt:.5,vw:D.vw}):undefined,prio:2});
 st.pl--;st.nextLd=k.t+d*.82+(st.pl<=0?D.pg[0]+k.rnd()*(D.pg[1]-D.pg[0]):.5+k.rnd()*2.5);if(st.pl<=0)st.pl=0}

// ---------------------------------------------------------------------------------
// Les 10 pièces. Chaque configuration : R (fondamentale en fonction de la mesure), L (couches), ld (soliste), step (événements rythmés au pas)
// ---------------------------------------------------------------------------------
const PC={};
// niveau de chaque pièce (mesuré en rendu hors ligne : toutes visent ≈ −25 dB RMS)
const DZ_GN={ABYSSE:.85,'ORGUE NOIR':1.5,SOUFFLE:1.9,TANPURA:1.5,GLACE:1.75,MONASTERE:3.2,VENT:1.3,BOL:1.3,CAVERNE:1.05,ARMENIE:1.1};
const P32=[1,9/8,81/64,4/3,3/2,27/16,243/128,2];       // pythagoricien
const PHR=[1,16/15,6/5,4/3,3/2,8/5,9/5,2];             // phrygien juste
const smw=(b,a,z)=>dzSm((b-a)/(z-a));

// 1. ABYSSE : cordes frottées très graves en accord pythagoricien ; la fondamentale monte d'une quinte pure, tient, puis redescend
PC.ABYSSE={
 R(b,st){b=st.wb(b);const w=b<44?0:b<76?smw(b,44,76):b<100?1:b<124?1-smw(b,100,124):0;return Math.pow(1.5,w)},
 L:[ly('dr','d',{k:1,vel:.2,c0:130,c1:760,b0:.12,b1:.5,q:1.5,vib:3}),
  ly('pa','m',{k:1.5,vel:.15,c0:180,c1:1300,b0:.25,b1:.9,pan:-.35,ph:1}),
  ly('pb','m',{k:2,vel:.1,c0:240,c1:1800,b0:.3,b1:1,pan:.35,ph:2}),
  ly('hh','h',{src:'add',k:1,vel:.09,c0:3000,c1:7000,b0:.5,b1:1.4,ng:4,gt:[.55,.6,.68,.78],lo:0,pan:.15,ph:3,
   parts:[[6,.5,0],[8,.6,1],[9,.4,1],[12,.5,2],[16,.35,3]]}),
  ly('tx','t',{src:'souffle',k:1.5,vel:.1,c0:300,c1:900,lo:.5,rv:.4,bands:[{r:1,q:.9,a:1},{r:2,q:1.3,a:.5}]})],
 ld:{kind:'cello',src:'solo',sc:P32.map(r=>r),oct:24,vel:.16,d:[9,14],n:[3,5],pg:[25,45],fade:3.5,dl:.15},
 sec:null};

// 2. ORGUE NOIR : un orgue phrygien en intonation juste 5-limite ; les tuyaux entrent un à un jusqu'au plein jeu, puis se retirent
PC['ORGUE NOIR']={
 L:[ly('dr','d',{src:'add',k:1,vel:.18,c0:500,c1:3000,b0:.1,b1:.45,ng:8,gt:[0,.12,.3,.45,.62,.7,.78,.85],lo:.35,
   parts:[[1,1,0,'sine'],[2,.8,1,'sine'],[3,.55,2,'triangle'],[4,.5,3,'triangle'],[6,.35,4,'triangle'],[2.4,.3,5,'sine'],[3.6,.2,6,'sine'],[8,.2,7,'sine']],
   wind:{r:2,q:1.2,a:.01}}),
  ly('pa','m',{src:'add',k:1.5,vel:.1,c0:700,c1:2800,b0:.15,b1:.5,ng:3,gt:[.3,.5,.7],pan:-.4,ph:1,parts:[[1,1,0,'triangle'],[2,.5,1,'sine'],[4,.3,2,'sine']]}),
  ly('hh','h',{src:'add',k:1,vel:.06,c0:3000,c1:6000,b0:.4,b1:1,ng:4,gt:[.7,.75,.82,.9],lo:0,pan:.3,ph:2,parts:[[8,.5,0],[10,.35,1],[12,.4,2],[16,.2,3]]})],
 ld:{kind:'orgflute',src:'solo',sc:PHR,oct:12,vel:.12,d:[5,8],n:[4,6],pg:[18,32],fade:1.2,dl:.2}};

// 3. SOUFFLE : du bruit blanc rassemblé en bandes étroites ; ténor monte, soprano descend, elles se croisent ; une voix de gorge naît du croisement
PC.SOUFFLE={
 L:[ly('dr','d',{src:'souffle',k:b=>1+.55*smw(b,12,72)*(1-smw(b,96,110)),vel:.34,lo:.4,rv:.6,pan:-.2,bands:[{r:2,q:22,a:1,dr:.01},{r:3,q:25,a:.8,dr:-.012},{r:4,q:28,a:.6,dr:.015}]}),
  ly('pa','m',{src:'souffle',k:b=>1-.35*smw(b,12,72)*(1-smw(b,96,110)),vel:.28,lo:.3,rv:.6,pan:.25,ph:1,bands:[{r:5,q:30,a:.7,dr:-.012},{r:6,q:32,a:.6,dr:.01},{r:8,q:34,a:.5,dr:.014}]}),
  ly('hh','h',{src:'choeur',k:2,vel:.1,c0:900,c1:2400,b0:.2,b1:.7,lo:0,pan:0,ph:2,vw:['a','o',0],fx(E){E.vw=['a','u',.5+.5*E.s3]}}),
  ly('tx','t',{src:'souffle',k:1,vel:.1,lo:.3,rv:.5,pan:.4,ph:3,bands:[{r:12,q:40,a:1,dr:.02},{r:16,q:44,a:.8,dr:-.02},{r:20,q:48,a:.6,dr:.025}]})]};

// 4. TANPURA : quatre cordes en cycle Pa-Sa-Sa-Sa avec jawari ; la corde grave se déplace (Pa, Ma, Ni) section après section, sarangi au-dessus
const DZ_STR=[.75,2/3,15/16,.75,.75,.75];
const DZ_SC=[[1,9/8,5/4,3/2,5/3,2],[1,9/8,6/5,4/3,3/2,2],[1,16/15,5/4,45/32,5/3,15/8,2],[1,9/8,5/4,3/2,5/3,2],[1,9/8,6/5,4/3,3/2,2],[1,9/8,5/4,3/2,5/3,2]];
PC.TANPURA={
 L:[ly('dr','d',{k:1,vel:.1,c0:300,c1:900,b0:.15,b1:.4,vib:2,lo:.5}),
  ly('pa','m',{k:(b,st)=>DZ_STR[st.sidx||0]*2,vel:.07,c0:300,c1:1100,b0:.2,b1:.6,pan:-.3,ph:1,lo:.4}),
  ly('hh','h',{src:'add',k:1,vel:.05,c0:3500,c1:7000,b0:.5,b1:1.2,ng:3,gt:[.5,.6,.7],lo:0,pan:.3,ph:2,parts:[[5,.5,0],[6,.4,1],[9,.35,2]]})],
 ld:{kind:'sarangi',src:'solo',sc:(st)=>DZ_SC[st.sidx||0],oct:12,vel:.13,d:[7,12],n:[4,6],pg:[25,40],fade:2.5,dl:.2},
 sec(k,st){st.sidx=k.sec.i},
 step(k,st){if(!k.lay('t')||k.hold)return;const e=st.cv((k.t-st.t0)/st.bd);if(st.nextPl==null||st.nextPl<k.t-3)st.nextPl=k.t;
  while(st.nextPl<k.t+k.sd){const i=st.pi++%4,r=[DZ_STR[st.sidx||0],1,1,.5][i],tt=st.nextPl;
   k.note('tx',tt,k.key,.07,{src:'pluck',rat:r*dzShf(st,tt),d:6.5,jw:.7+.6*e,pan:[-.25,.15,.1,.3][i],rv:.5,prio:1});
   st.nextPl+=(1.7-.55*e)*(i==3?1.25:1)}}};

// 5. GLACE : bols de verre inharmoniques ; les battements ralentissent jusqu'à presque s'arrêter, puis le bol se brise en deux sons (tierce mineure) et se recompose
const BOWL=[[1,1,0],[2.71,.5,1],[5.15,.28,2],[8.46,.15,3]];
PC.GLACE={
 L:[ly('dr','d',{src:'add',k:1,vel:.16,c0:2000,c1:6000,b0:2.2,b1:.05,ng:4,gt:[0,.2,.4,.55],lo:.4,parts:BOWL,
   fx(E,st,tt,b){const w=st.wb(b);E.bt=(w<48?2.2*(1-dzSm(w/48))+.06:w<100?.06+.5*smw(w,80,100):.5-.44*smw(w,100,128))*st.dm;
    const sp=w<52?0:w<80?smw(w,52,72):1-smw(w,80,100);E.sp=sp*316}}),
  ly('pa','m',{src:'add',k:1.5,vel:.1,c0:2500,c1:6500,b0:2,b1:.1,ng:4,gt:[.1,.3,.5,.65],pan:-.4,ph:1,parts:BOWL,
   fx(E,st,tt,b){const w=st.wb(b);E.bt=(w<48?2*(1-dzSm(w/48))+.08:.08)*st.dm;E.sp=w<56?0:w<84?smw(w,56,76)*386:(1-smw(w,84,104))*386}}),
  ly('hh','h',{src:'add',k:1,vel:.06,c0:4000,c1:9000,b0:.4,b1:1.2,ng:3,gt:[.55,.65,.75],lo:0,pan:.35,ph:2,parts:[[9,.6,0],[12,.5,1],[15,.4,2]]})],
 step(k,st){if(!k.lay('t')||k.hold)return;const e=st.cv((k.t-st.t0)/st.bd);if(k.chance((.02+.4*dzCl((e-.45)/.4))*k.sd))
   k.note('tx',k.t,k.key,.05,{src:'frappe',rat:k.pick([4,5,6,8])*dzShf(st,k.t),pr:[1,2.32,4.25,6.63],pa:[1,.4,.2,.1],d:6,pan:(k.rnd()-.5)*1.4,rv:.8,dl:.35,prio:0})}};

// 6. MONASTERE : chœur d'octaves et de quintes à vide ; à l'apogée entre une septième naturelle (7/4) comme une teinte bleue
PC.MONASTERE={
 L:[ly('dr','d',{src:'choeur',k:2,vel:.16,c0:900,c1:2600,b0:.2,b1:.6,lo:.4,vw:['o','u',.5],fx(E){E.vw=['o','u',.5+.4*E.s3]}}),
  ly('pa','m',{src:'choeur',k:3,vel:.11,c0:1100,c1:2800,b0:.3,b1:.7,pan:-.3,ph:1,vw:['a','o',.5],fx(E){E.vw=['a','o',.5+.4*E.s2]}}),
  ly('pb','m',{src:'choeur',k:4,vel:.08,c0:1300,c1:3000,b0:.3,b1:.8,pan:.3,ph:2,vw:['o','a',.4],fx(E){E.vw=['o','e',.5+.4*E.s4]}}),
  ly('hh','h',{src:'add',k:1,vel:.1,c0:3500,c1:6000,b0:.6,b1:1,ng:2,gt:[.7,.8],lo:0,pan:0,ph:3,parts:[[7,1,0],[14,.4,1]]})],
 ld:{src:'choeur',vw:['a','o',.4],sc:[2,3,3.5,4,4.5,6],oct:0,vel:.1,d:[10,16],n:[2,3],pg:[22,36],fade:4,dl:.25}};

// 7. VENT : un bourdon d'accord dorien et une flûte qui ne joue que des harmoniques naturels (8 à 16) : aucune fausse note possible
PC.VENT={
 L:[ly('dr','d',{k:1,vel:.12,c0:140,c1:700,b0:.15,b1:.45,q:1,lo:.5}),
  ly('pa','m',{src:'add',k:1.5,vel:.07,c0:700,c1:2200,b0:.2,b1:.6,ng:2,gt:[.2,.5],pan:-.3,ph:1,parts:[[1,1,0,'triangle'],[2,.4,1,'triangle']]}),
  ly('tx','t',{src:'souffle',k:b=>1+.2*Math.sin(b/9),vel:.12,lo:.4,rv:.7,pan:.2,ph:2,bands:[{r:5,q:1.4,a:1,dr:.05},{r:9,q:1.8,a:.6,dr:-.05}]})],
 ld:{kind:'ney',src:'solo',sc:[8,9,10,12,13,15,16].map(n=>n/4),oct:12,vel:.15,d:[5,9],n:[4,6],pg:[14,26],fade:1.8,dl:.3}};

// 8. BOL : deux bols, un dans chaque oreille, écartés d'un battement binaural ; le frottement du bord tourne d'une oreille à l'autre (60 s qui s'allongent)
const dzPhase=tt=>2*Math.PI*Math.log((60+.05*tt)/60)/.05;
PC.BOL={
 L:[ly('dr','d',{src:'add',k:1,vel:.2,c0:2200,c1:5500,b0:.05,b1:.1,ng:4,gt:[0,.2,.4,.55],lo:.15,pan:-.9,parts:BOWL,
   fx(E,st,tt){E.lev*=.6+.4*Math.sin(dzPhase(tt)+.4*E.s1)*.5+.2}}),
  ly('pa','m',{src:'add',k:(b,st)=>1+(4-2.5*dzSm(b/60))/st.f0,vel:.2,c0:2200,c1:5500,b0:.05,b1:.1,ng:4,gt:[.1,.25,.45,.6],lo:.15,pan:.9,ph:1,parts:BOWL,
   fx(E,st,tt){E.lev*=.6+.4*Math.sin(dzPhase(tt)+Math.PI+.4*E.s1)*.5+.2}}),
  ly('hh','h',{src:'add',k:2,vel:.05,c0:4000,c1:9000,b0:.8,b1:1.6,ng:3,gt:[.5,.6,.7],lo:0,pan:0,ph:2,parts:[[3,.6,0],[4,.5,1],[5,.4,2]]})],
 sec(k,st){if(k.sec.i>0||st.t0!=null&&k.bar>0)k.note('tx',k.t,k.key,.14,{src:'frappe',rat:1,d:14,pan:-.2,rv:.8,bt:.8,prio:2})}};

// 9. CAVERNE : un bourdon très grave dans une réverbération immense ; des gouttes tombent sur les degrés de l'accord, de plus en plus rares
const DZ_FIELD=[[1,16/15,3/2,8/5],[1,6/5,3/2,16/9],[1,16/15,4/3,3/2],[1,6/5,3/2,8/5],[1,16/15,3/2,16/9]];
PC.CAVERNE={
 L:[ly('dr','d',{k:1,vel:.2,c0:90,c1:420,b0:.1,b1:.35,q:1,rv:.9,lo:.5}),
  ly('pa','m',{src:'add',k:1.5,vel:.08,c0:500,c1:1500,b0:.15,b1:.4,ng:2,gt:[.2,.5],pan:.4,ph:1,rv:.9,parts:[[1,1,0,'triangle'],[2,.3,1,'sine']]}),
  ly('hh','h',{src:'souffle',k:1,vel:.1,lo:.3,rv:.9,pan:-.3,ph:2,bands:[{r:6,q:9,a:1,dr:.02},{r:9,q:10,a:.6,dr:-.02}]})],
 step(k,st){if(!k.lay('t')||k.hold)return;const lam=[.01,.08,.4,.15,.05][dzCl(k.sec.i,0,4)],F=DZ_FIELD[k.sec.i%DZ_FIELD.length];
  if(k.chance(lam*k.sd*(.5+k.M.drift)))k.note('tx',k.t,k.key,.07*(.6+.8*k.rnd()),{src:'drop',rat:k.pick(F)*k.pick([8,12,16]),pan:(k.rnd()-.5)*1.6,dl:.3+.2*k.rnd(),d:2.5,prio:0})}};

// 10. ARMENIE : un « dom » (bourdon) tenu et un duduk ; deux fois par pièce le mode change (mineur naturel, puis double harmonique)
const ARM_A=[1,9/8,6/5,4/3,3/2,8/5,9/5],ARM_B=[1,16/15,5/4,4/3,3/2,8/5,15/8];
PC.ARMENIE={
 L:[ly('dr','d',{k:1,vel:.18,c0:160,c1:650,b0:.2,b1:.5,vib:3,lo:.5}),
  ly('pa','m',{src:'add',k:2,vel:.06,c0:600,c1:2000,b0:.25,b1:.6,ng:3,gt:[.2,.4,.6],pan:-.3,ph:1,parts:[[1,1,0,'triangle'],[2,.3,1,'sine'],[3,.2,2,'sine']]}),
  ly('hh','h',{src:'add',k:1,vel:.05,c0:3000,c1:6000,b0:.5,b1:1.1,ng:3,gt:[.55,.65,.75],lo:0,pan:.3,ph:2,parts:[[4,.5,0],[6,.4,1],[8,.3,2]]})],
 ld:{kind:'duduk',src:'solo',sc:st=>st.tab,oct:12,vel:.2,d:[5,9],n:[5,7],pg:[28,48],fade:1.6,dl:.25},
 sec(k,st){st.tab=k.sec.n=='MODE'?ARM_B:ARM_A}};

// ---------------------------------------------------------------------------------
// Style
// ---------------------------------------------------------------------------------
function dzFree(k,st,why){const t=k.t;for(const s of st.segs){try{if(s.g.gain.cancelAndHoldAtTime)s.g.gain.cancelAndHoldAtTime(t);else s.g.gain.cancelScheduledValues(t);s.g.gain.setTargetAtTime(0,t,why=='piece'?.7:.5)}catch(e){}}st.segs=[]}
const DRONE={
 id:'DRONE',fam:'AMBIANT',bpm:60,div:4,swing:0,evolve:false,autoFx:false,waitForDancer:false,
 mix:{rv:.7,fb:.25,trim:1.6,dl:.75},kit:'aucun',transition:{piece:'fondu',style:'fondu'},
 ens:{dr:['dv'],pa:['dv'],pb:['dv'],hh:['dv'],ld:['dv'],tx:['dv'],ht:['dv']},
 layers:{dr:'d',pa:'m',pb:'m',hh:'h',ld:'l',tx:'t'},prio:{dr:3,pa:2,pb:2,hh:1,ld:2,tx:0,ht:1},
 lead:'ld',voices:{dv:dzVoice},
 pieces:[
  Q('ABYSSE',56,36,'phr','NAISSANCE 16 d e1|PROFONDEUR 28 dmt e3|ASCENSION 32 dmt e5|APOGEE 24 dmhlt e8|DISSOLUTION 24 dm e3|SILENCE 8 d e1|@0','',{}),
  Q('ORGUE NOIR',60,38,'phr','SOUFFLET 12 d e1|REGISTRES 36 dm e4|PLEIN JEU 28 dmh e8|FUGUE 20 dmhl e6|REFLUX 28 dm e3|@0','',{}),
  Q('SOUFFLE',60,40,'dor','VIDE 12 t e1|BANDES 32 dt e3|CROISEMENT 28 dmt e6|VOIX 24 dmht e8|SOUPIR 24 dt e3|@0','',{}),
  Q('TANPURA',60,49,'dor','ALAP 24 dt e2|JOR 32 dmt e4|MARWA 32 dmhlt e6|SHRUTI 28 dmhlt e7|SA 16 dt e2|@0','',{}),
  Q('GLACE',60,57,'lyd','GIVRE 16 d e1|CRISTAUX 32 dmt e4|BRISURE 32 dmht e7|DEBACLE 20 dmt e5|FONTE 28 dt e2|@0','',{}),
  Q('MONASTERE',52,36,'dor','CLOITRE 16 d e1|OCTAVES 32 dm e4|CHOEUR 32 dmh e7|SEPTIEME 24 dmhl e9|SILENCE 24 dm e3|@0','',{}),
  Q('VENT',60,38,'dor','CALME 16 d e1|SOUFFLE 28 dt e3|FLUTE 36 dmlt e6|HAUTEURS 28 dmlt e7|RETOUR 24 dt e3|@0','',{}),
  Q('BOL',60,55,'dor','AMORCE 12 dt e1|CERCLE 32 dmt e4|CHANT 36 dmht e7|ROTATION 24 dmht e8|REPOS 28 dt e2|@0','',{}),
  Q('CAVERNE',48,41,'phr','GOUFFRE 16 d e1|ECHOS 36 dt e3|GOUTTES 36 dmht e5|PROFONDEUR 24 dmht e6|ECHO 28 dt e2|@0','',{}),
  Q('ARMENIE',60,43,'dor','DOM 16 d e1|PREMIERE 32 dl e4|PHRASE 32 dml e6|MODE 28 dmhl e7|RETOUR 24 dl e4|SILENCE 12 d e1|@0','',{}),
 ],
 init(k,P){const C=PC[P.n]||PC.ABYSSE,cu=dzCurve(P);
  k._gn=DZ_GN[P.n]||1;if(!k._dz){k._dz=1;const n0=k.note;k.note=(r,t,m,v,o)=>n0(r,t,m,v*k._gn,o)}
  return{c:C,cv:cu.cv,wb:cu.wb,t0:null,b0:null,bd:240/P.bpm,bm:1,dm:1,f0:dzF(k.key),until:{},segs:[],sh:null,sidx:0,tab:ARM_A,nextLd:0,li:null,pl:0,pi:0,nextPl:null,ph:0,L:C.L.map(L=>Object.assign({},L))}},
 section(k,st){if(st.c.sec)st.c.sec(k,st)},
 bar(k,st){if(st.t0==null){st.t0=k.t;st.b0=k.bar}
  st.bm=.65+.8*k.M.bright;st.dm=.75+.7*k.M.drift;
  for(const L of st.L){if(!k.lay(L.lay))continue;const bd=st.bd,d=L.bars*bd;if((st.until[L.role]||0)>k.t+L.ov*bd+.01)continue;
   const o={src:L.src,d,fade:Math.min(8,d*.4),pan:L.pan,rv:L.rv,st,env:tt=>dzEnv(st,L,tt),parts:L.parts,bands:L.bands,vw:L.vw,vib:L.vib,q:L.q,rat:tt=>dzRoot(st,tt)*(typeof L.k=='function'?L.k(st.wb((tt-st.t0)/bd),st):L.k)};
   if(typeof L.k!='function'&&!st.c.R&&!st.sh)o.rat=L.k;
   if(k.note(L.role,k.t,k.key,L.vel,o))st.until[L.role]=k.t+d}
  dzLead(k,st,st.c)},
 step(k,st){if(st.c.step&&st.t0!=null)st.c.step(k,st)},
 vary(k,st,amt){for(const L of st.L)L.ph=(L.ph||0)+k.rnd()*.8;st.li=null},
 gesture(k,st,ev){
  if(ev.type=='shake'){const sc=st.c.shift||[9/8,4/3,3/2,16/15,6/5,5/4],cur=dzShf(st,k.t),to=k.pick(sc.concat([1])),from=cur;
   st.sh={t0:k.t,from,to};dzFree(k,st,'piece');st.until={};return true}
  if(ev.type=='hit'){const hs=[3,4,5,6,8];k.note('ht',k.t,k.key,.12,{src:'frappe',rat:k.pick(hs)*dzRoot(st,k.t),d:9,pan:(k.rnd()-.5)*.8,rv:.8,dl:.3,prio:2});return false}
  return false},
 free:dzFree,
};
if(typeof GALET!=='undefined'&&GALET.style)GALET.style(DRONE);else window.GALET_DRONE=DRONE;
})();
