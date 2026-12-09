(function(){
'use strict';
const Q=(typeof GALET!=='undefined'&&GALET.Q)||((n,bpm,key,mo,f,ins='',x={},air='')=>({n,bpm,key,mo,f,x,air,
 ins:Object.fromEntries(ins.split(' ').filter(Boolean).map(s=>{const[k,v]=s.split(':');return[k,v.split('/')]}))}));
const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mtof=m=>440*Math.pow(2,(m-69)/12);
const osc=(c,type,f,det=0)=>{const o=c.createOscillator();o.type=type;o.frequency.value=f;o.detune.value=det;return o};
// enveloppe tenue : attaque a, plateau jusqu'à hold, relâchement r
function env(g,t,a,v,hold,r){g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+a);g.gain.setValueAtTime(v,t+Math.max(a,hold));g.gain.setTargetAtTime(0,t+Math.max(a,hold),r/3)}
// enveloppe frappée : attaque brève puis décroissance exponentielle
function hit(g,t,v,tau){g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.003);g.gain.setTargetAtTime(0,t+.003,tau)}
function noise(k,t,type,f,Q,v,d,pan=0,rv=0){const c=k.bus.ctx,s=c.createBufferSource(),fl=c.createBiquadFilter(),g=c.createGain();
 s.buffer=k.bus.noise();fl.type=type;fl.frequency.value=f;fl.Q.value=Q;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.002);g.gain.setTargetAtTime(0,t+.003,d/4);
 s.connect(fl);fl.connect(g);k.route(g,pan,rv,0);s.start(t,Math.random()*.5);s.stop(t+d+.05)}

// ---------------------------------------------------------------------------------
// Voix (appelées par k.note(rôle, t, midi, vel, o) ; o = {d, a, pan, rv, dl, vow, reg, vib…})
// ---------------------------------------------------------------------------------
// Cordes frottées : deux dents de scie désaccordées, vibrato qui s'installe, passe-bas qui suit la lumière,
// deux résonances de caisse, un souffle d'archet.
function bow(k,t,m,v,o,P){
 const c=k.bus.ctx,f=mtof(m),d=Math.max(.2,o.d||1),a=Math.min(o.a??P.a,d*.8),r=P.r,end=t+d+r*1.6;
 const g=c.createGain(),lp=c.createBiquadFilter();lp.type='lowpass';lp.frequency.value=Math.min(9000,f*P.cut*(.55+.9*k.M.bright));lp.Q.value=.6;
 const b1=c.createBiquadFilter();b1.type='peaking';b1.frequency.value=P.b[0];b1.gain.value=P.bg;b1.Q.value=1.2;
 const b2=c.createBiquadFilter();b2.type='peaking';b2.frequency.value=P.b[1];b2.gain.value=P.bg*.7;b2.Q.value=1.6;
 lp.connect(b1);b1.connect(b2);b2.connect(g);
 const sg=c.createGain();sg.connect(lp);
 let lg=null;if(P.vd){const lfo=c.createOscillator();lfo.frequency.value=P.vr*(.92+Math.random()*.16);lg=c.createGain();
  lg.gain.setValueAtTime(0,t);lg.gain.linearRampToValueAtTime(P.vd*(o.vib??1),t+Math.max(.4,a*2.2));lfo.connect(lg);lfo.start(t);lfo.stop(end)}
 [-P.det,P.det,0].forEach((dt,i)=>{const x=osc(c,'sawtooth',f,dt),xg=c.createGain();xg.gain.value=i==2?.5:1;if(lg)lg.connect(x.detune);x.connect(xg);xg.connect(sg);x.start(t);x.stop(end)});
 if(P.n){const s=c.createBufferSource(),bp=c.createBiquadFilter(),ng=c.createGain();s.buffer=k.bus.noise();s.loop=true;bp.type='bandpass';bp.frequency.value=Math.min(6000,f*3);bp.Q.value=.8;
  ng.gain.setValueAtTime(0,t);ng.gain.linearRampToValueAtTime(P.n,t+a);ng.gain.setValueAtTime(P.n,t+d);ng.gain.setTargetAtTime(0,t+d,r/3);s.connect(bp);bp.connect(ng);ng.connect(g);s.start(t,Math.random()*.5);s.stop(end)}
 env(g,t,a,v*P.g,d,r);k.route(g,o.pan||0,o.rv??P.rv,o.dl||0);
}
const BOW={
 violon:{a:.22,r:.28,det:5,cut:6,b:[520,1250],bg:6,vr:5.7,vd:9,n:.012,g:.55,rv:.6},
 alto:  {a:.28,r:.32,det:5,cut:5,b:[340,900],bg:6,vr:5.2,vd:10,n:.016,g:.65,rv:.6},
 vcelle:{a:.34,r:.38,det:4,cut:4.4,b:[230,620],bg:5,vr:4.8,vd:9,n:.018,g:.8,rv:.55},
 bourdon:{a:1.5,r:1.8,det:3,cut:2.6,b:[210,520],bg:3,vr:0,vd:0,n:0,g:.8,rv:.5}};

// Piano : partiels légèrement inharmoniques, plus brillants quand on joue fort, plus longs dans le grave, bruit de marteau.
function piano(k,t,m,v,o){
 const c=k.bus.ctx,f=mtof(m),vel=cl(v/.1),nP=m<52?10:m<72?8:6,d=Math.max(.5,o.d||2),g=c.createGain();
 const T0=(2.4*Math.pow(2,-(m-48)/22)+.5)*(o.sus||1),B=.00008*Math.pow(2,(m-48)/14);
 for(let n=1;n<=nP;n++){const fr=f*n*Math.sqrt(1+B*n*n);if(fr>12000)break;
  const x=osc(c,'sine',fr,n==1?0:(Math.random()-.5)*3),xg=c.createGain();
  const amp=(n==1?1:Math.pow(n,-.85))*Math.pow(1-(n-1)/(nP+2),1.6-vel*1.1)*(n==2?1.1:1);
  hit(xg,t,amp,T0/(1+.7*(n-1))/3*2);x.connect(xg);xg.connect(g);x.start(t);x.stop(t+T0*2.4+d)}
 noise(k,t,'bandpass',Math.min(5000,f*5),1.2,v*.5,.02,o.pan||0,0);
 g.gain.setValueAtTime(v*1.1,t);g.gain.setTargetAtTime(0,t+d,.3);k.route(g,o.pan||0,o.rv??.4,o.dl||0);
}
// Piano préparé (Tabula rasa) : sourd, court, un peu faux.
function pianoP(k,t,m,v,o){
 const c=k.bus.ctx,f=mtof(m),g=c.createGain(),R=[1,2.32,3.91,5.7,7.4],A=[1,.6,.4,.25,.15],D=[.5,.3,.2,.14,.1];
 R.forEach((r,i)=>{const x=osc(c,'sine',f*r*(1+(Math.random()-.5)*.01)),xg=c.createGain();hit(xg,t,A[i],D[i]);x.connect(xg);xg.connect(g);x.start(t);x.stop(t+D[i]*8)});
 noise(k,t,'lowpass',600,.7,v*1.2,.06,o.pan||0,0);g.gain.value=v*1.3;k.route(g,o.pan||0,o.rv??.3,0);
}
// Chœur : trois dents de scie, trois formants par voyelle (a o u e i), vibrato lent, souffle.
const VOW={a:[[800,1],[1150,.55],[2800,.25]],o:[[450,1],[800,.45],[2830,.12]],u:[[325,1],[700,.3],[2700,.08]],e:[[400,1],[2000,.5],[2800,.3]],i:[[270,1],[2300,.5],[3000,.4]]};
function vox(k,t,m,v,o){
 const c=k.bus.ctx,f=mtof(m),d=Math.max(.3,o.d||1),a=Math.min(o.a??.28,d*.7),r=.45,end=t+d+r*1.6,V=VOW[o.vow||'a'],sh=m<57?.9:m>72?1.12:1;
 const g=c.createGain(),src=c.createGain(),lfo=c.createOscillator(),lg=c.createGain();
 lfo.frequency.value=4.8+Math.random()*.6;lg.gain.setValueAtTime(0,t);lg.gain.linearRampToValueAtTime(8,t+Math.max(.5,a*2));lfo.connect(lg);lfo.start(t);lfo.stop(end);
 [-10,0,9].forEach(dt=>{const x=osc(c,'sawtooth',f,dt);lg.connect(x.detune);x.connect(src);x.start(t);x.stop(end)});
 V.forEach(([fq,gn],i)=>{const bp=c.createBiquadFilter();bp.type='bandpass';bp.frequency.value=fq*sh;bp.Q.value=i?9:6;const bg=c.createGain();bg.gain.value=gn*(i?1.3:1);src.connect(bp);bp.connect(bg);bg.connect(g)});
 const lo=c.createBiquadFilter();lo.type='lowpass';lo.frequency.value=900;const lg2=c.createGain();lg2.gain.value=.22;src.connect(lo);lo.connect(lg2);lg2.connect(g);
 const s=c.createBufferSource(),bp2=c.createBiquadFilter(),ng=c.createGain();s.buffer=k.bus.noise();s.loop=true;bp2.type='bandpass';bp2.frequency.value=2400;bp2.Q.value=.7;ng.gain.value=.012;s.connect(bp2);bp2.connect(ng);ng.connect(g);s.start(t);s.stop(end);
 env(g,t,a,v*1.5,d,r);k.route(g,o.pan||0,o.rv??.65,o.dl||0);
}
// Cloche d'église : partiels inharmoniques (bourdon, prime, tierce mineure, quinte, nominale…), durée longue.
const BELLP=[[.5,.5,1],[1,1,.8],[1.183,.65,.6],[1.506,.45,.5],[2,.4,.4],[2.514,.25,.3],[3.011,.18,.25],[4.166,.1,.18]];
function bell(k,t,m,v,o,P=BELLP,D0=5,rv=.6){
 const c=k.bus.ctx,f=mtof(m),D=o.d||D0,g=c.createGain();
 for(const [r,a,dc] of P){if(f*r>13000)continue;const x=osc(c,'sine',f*r,(Math.random()-.5)*2),xg=c.createGain();hit(xg,t,a,D*dc/3);x.connect(xg);xg.connect(g);x.start(t);x.stop(t+D*dc*1.4)}
 noise(k,t,'bandpass',Math.min(6000,f*4),1,v*.35,.03,o.pan||0,0);g.gain.value=v*.9;k.route(g,o.pan||0,o.rv??rv,o.dl||0);
}
const CROT=[[1,1,1],[2.76,.5,.6],[5.4,.3,.35],[8.93,.15,.2]];
// Célesta : modulation de fréquence douce et brève.
function celesta(k,t,m,v,o){
 const c=k.bus.ctx,f=mtof(m),D=o.d||1.6,x=osc(c,'sine',f),mo=osc(c,'sine',f*4),mg=c.createGain(),g=c.createGain(),x2=osc(c,'sine',f*2),g2=c.createGain();
 mg.gain.setValueAtTime(f*1.4,t);mg.gain.setTargetAtTime(0,t,.05);mo.connect(mg);mg.connect(x.frequency);x.connect(g);hit(g,t,v*1.1,D/3);
 g2.gain.value=.25;x2.connect(g2);g2.connect(g);for(const n of [x,mo,x2]){n.start(t);n.stop(t+D*1.4)}
 k.route(g,o.pan||0,o.rv??.55,o.dl||0);
}
// Orgue à tuyaux : tirettes de sinus (o.reg 0..1 = registration), léger souffle d'attaque.
function orgue(k,t,m,v,o){
 const c=k.bus.ctx,f=mtof(m),d=Math.max(.3,o.d||1),reg=o.reg??.5,end=t+d+.7,g=c.createGain();
 const PR=[[.5,.35],[1,1],[2,.75],[3,.3+.4*reg],[4,.3],[6,.15+.3*reg],[8,.08+.2*reg]];
 for(const [r,a] of PR){if(f*r>9000)continue;const x=osc(c,'sine',f*r,(Math.random()-.5)*2.5),xg=c.createGain();xg.gain.value=a;x.connect(xg);xg.connect(g);x.start(t);x.stop(end)}
 noise(k,t,'bandpass',f*3,3,v*.25,.06,o.pan||0,0);env(g,t,o.a??.09,v*.5,d,.4);k.route(g,o.pan||0,o.rv??.55,o.dl||0);
}
// Claves (Fratres) : bois sec.
function claves(k,t,m,v,o){
 const c=k.bus.ctx,g=c.createGain();[[2050,.03],[1230,.05]].forEach(([fr,tau])=>{const x=osc(c,'sine',fr),xg=c.createGain();hit(xg,t,1,tau);x.connect(xg);xg.connect(g);x.start(t);x.stop(t+tau*10)});
 noise(k,t,'bandpass',2600,6,v*.6,.02,o.pan||0,.1);g.gain.value=v*1.5;k.route(g,o.pan||.15,o.rv??.25,0);
}
const VOICES={
 violon:(k,t,m,v,o)=>bow(k,t,m,v,o,BOW.violon),alto:(k,t,m,v,o)=>bow(k,t,m,v,o,BOW.alto),vcelle:(k,t,m,v,o)=>bow(k,t,m,v,o,BOW.vcelle),bourdon:(k,t,m,v,o)=>bow(k,t,m,v,o,BOW.bourdon),
 piano,pianoP,choeur:vox,cloche:(k,t,m,v,o)=>bell(k,t,m,v,o),crotale:(k,t,m,v,o)=>bell(k,t,m,v,o,CROT,1.8,.6),celesta,orgue,claves};

// ---------------------------------------------------------------------------------
// Règle de composition : degrés de gamme, voix T
// ---------------------------------------------------------------------------------
const MODEN=(typeof GALET!=='undefined'&&GALET.MODEN)||{aeo:[0,2,3,5,7,8,10],dor:[0,2,3,5,7,9,10],phr:[0,1,3,5,7,8,10],lyd:[0,2,4,6,7,9,11],mix:[0,2,4,5,7,9,10],ion:[0,2,4,5,7,9,11]};
// degré d (entier, négatif accepté) → note MIDI ; st.sc remplace la gamme (Vêpres change de mode à chaque section)
const D=(k,st,d,o=0)=>{const sc=st.sc||k.scale,n=sc.length,q=Math.floor(d/n);return k.key+12*(o+q)+sc[((d%n)+n)%n]};
// d est-il une note de l'accord de tonique (degrés 0, 2, 4) pour un accord de racine r ?
const isT=(d,r=0)=>{const x=(((d-r)%7)+7)%7;return x==0||x==2||x==4};
// voix T : pos=+1 la note d'accord juste au-dessus de d, -1 juste en dessous, ±2 la deuxième
const near=(d,pos,r=0)=>{const dir=pos>0?1:-1;let n=Math.abs(pos)||1,x=d;while(n>0){x+=dir;if(isT(x,r))n--}return x};
// position de T : par défaut celle de la pièce ; l'inclinaison avant/arrière du galet la fait passer au-dessus ou en dessous
const posOf=(k,dflt)=>k.M.y>.7?1:k.M.y<.3?-1:dflt;
// file d'événements en pas absolus (st.n) : une phrase peut déborder sur plusieurs mesures
const put=(st,off,role,m,dur,vel,o)=>st.q.push({at:st.n+off,role,m,dur,vel,o:o||{}});
const play=(k,st,e)=>{const E=k.M.energy;k.note(e.role,k.t,e.m,e.vel*(.62+.5*E)*(st.vf==null?1:st.vf),Object.assign({d:e.dur*k.sd},e.o))};
const sub=(st,sec)=>sec.n; // lisibilité

// ---------------------------------------------------------------------------------
// Les 10 pièces : chacune a son propre compositeur (init / section / bar / vary)
// ---------------------------------------------------------------------------------
const PC={};

// 1. SPIEGEL : la voix M marche vers un centre par phrases de plus en plus longues (haut puis bas),
//    le piano arpège l'accord en triolets en commençant par la note T. Aucun autre événement.
PC.SPIEGEL={
 init(k,st){Object.assign(st,{ph:0,up:false,seq:[],j:0,rest:0,on:false,lo:0,hi:3,flip:1,pass:0,tD:4,vf:1})},
 section(k,st){const n=k.sec.n;
  if(n=='ENTREE'){st.on=false}else if(n=='PHRASES'){st.on=true;st.lo=0;st.hi=3+st.pass}else if(n=='ESSOR'){st.on=true;st.lo=2;st.hi=Math.min(7,5+st.pass)}
  else if(n=='SOMMET'){st.on=true;st.lo=4;st.hi=Math.min(8,6+st.pass)}else if(n=='RETOUR'){st.on=true;st.lo=0;st.hi=3}else{st.on=false;if(n=='SILENCE')st.pass++}
  st.ph=cl(st.ph,st.lo,st.hi)},
 bar(k,st){const n=k.sec.n,pos=posOf(k,-st.flip);
  st.vf=n=='SILENCE'?1-k.sec.pos*.92:n=='ENTREE'?.45+.55*k.sec.pos:1;
  let dM=null;
  if(st.on&&k.lay('m')){
   if(st.rest>0)st.rest--;
   else{if(st.j>=st.seq.length){st.up=!st.up;if(st.up){st.ph++;if(st.ph>st.hi)st.ph=st.lo}st.ph=cl(st.ph,st.lo,st.hi);st.seq=[];for(let i=st.ph;i>=0;i--)st.seq.push(st.up?-i:i);st.j=0}
    dM=7+st.seq[st.j++];if(st.j>=st.seq.length)st.rest=1+(st.calm?1:0)}}
  if(dM!=null){st.tD=near(dM,pos);put(st,0,'mel',D(k,st,dM),11,.1,{a:.4});if(st.j==1)put(st,0,'bell',D(k,st,0),20,.07)}
  const b=st.tD-7,c1=near(b,1),c2=near(c1,1);
  for(let s=0;s<12;s++)put(st,s,'tin',D(k,st,[b,c1,c2][s%3]),4,.055*(s%3==0?1.18:1));
  put(st,0,'tin',D(k,st,b-7),12,.04);
  if(k.lay('b')&&k.sec.bi%4==0)put(st,0,'drone',D(k,st,-7),46,.06,{a:1.2});
 },
 vary(k,st,amt){st.flip=-st.flip}};

// 2. FRATRES : un bourdon à la quinte, sept variations sur la même suite d'accords (six mesures + les claves),
//    la voix M descend par degrés sur chaque accord, T joue en dessous la note de l'accord la plus proche.
PC.FRATRES={
 init(k,st){st.R=[0,-1,-2,-1,-3,-2];st.nTab=[2,3,4,5,4,3,2];st.off=[0,1,2,3,2,1,0]},
 bar(k,st){const n=k.sec.n,bi=k.sec.bi,vi=n[0]=='V'?+n.slice(1)-1:-1;
  if(vi<0){if(bi==0){put(st,0,'drone',D(k,st,-7),32,.06,{a:1.4});put(st,0,'drone',D(k,st,-3),32,.045,{a:1.8});if(n=='FIN'){put(st,0,'bell',D(k,st,0),30,.08);put(st,10,'claves',60,1,.09);put(st,13,'claves',60,1,.09)}}return}
  if(bi==0){put(st,0,'drone',D(k,st,-7),56,.06,{a:1.4});put(st,0,'drone',D(k,st,-3),56,.045,{a:1.8})}
  if(bi==6){[0,3,4,6].forEach((s,i)=>put(st,s,'claves',60,1,.1-.01*i));put(st,0,'bell',D(k,st,0,1),20,.06);return}
  const r=st.R[bi],nn=st.nTab[vi],off=st.off[vi],pos=posOf(k,-1);
  for(let i=0;i<nn;i++){const at=Math.floor(i*8/nn),len=Math.floor((i+1)*8/nn)-at,dM=r+11+off-i,dT=near(dM,pos,r);
   put(st,at,'mel',D(k,st,dM),len,.075,{a:.12});put(st,at,'tin',D(k,st,dT),len,.065,{a:.14,vow:'o'})}
  if(k.lay('l'))put(st,0,'bell',D(k,st,r+7),12,.05);
  if(k.lay('h'))[r,r+2,r+4].forEach((d,j)=>put(st,0,'pad',D(k,st,d,1),8,.04,{a:.5,vow:'o',pan:(j-1)*.3}));
 }};

// 3. PRIERE : un psaume à une voix sur une note de récitation (la seconde au-dessus de la tonique, contre la tonique de T) ;
//    intonation, récitation, cadence ; la tessiture monte puis redescend de verset en verset.
PC.PRIERE={
 init(k,st){st.verse=0;st.R=8},
 bar(k,st){const n=k.sec.n,vb=k.sec.bi%4;
  if(n=='OUVERTURE'||n=='SILENCE'){if(vb==0)put(st,0,'drone',D(k,st,-7),32,.06,{a:1.4});return}
  if(vb==0){st.verse++;st.R=8+[0,0,1,1,2,2,1,1,0][(st.verse-1)%9];put(st,0,'drone',D(k,st,-7),32,.06,{a:1.4})}
  const R=st.R,vow=['a','o','u','e'][st.verse%4],pos=posOf(k,-1),tT=near(R,pos);
  const M=(at,d,len)=>put(st,at,'mel',D(k,st,d),len,.08,{vow,a:.1,vib:.7});
  if(vb==0){M(0,R-2,3);M(3,R-1,1.6);for(let s=4;s<8;s++)M(s,R,1.9);put(st,0,'tin',D(k,st,tT),24,.06,{vow:'o',a:.8})}
  else if(vb<3)for(let s=0;s<8;s++)M(s,R,1.9);
  else{for(let s=0;s<3;s++)M(s,R,1.9);let at=3;for(let d=R-1;d>7;d--)M(at++,d,1.4);M(at,7,8-at);put(st,3,'tin',D(k,st,near(7,pos)),22,.06,{vow:'u',a:.6});put(st,at,'bell',D(k,st,7),14,.07)}},
 vary(k,st){st.verse+=1}};

// 4. ALINA : piano seul, deux voix, beaucoup de silence. Processus additif : une cellule gagne une note à chaque passage
//    (jusqu'à sept), puis se dissout par l'avant. À chaque tour, une nouvelle ligne est tirée.
const ALINA_N=56;
function alinaSched(k,st){
 const line=[];let d=7+k.pick([-1,0,1]);for(let i=0;i<7;i++){line.push(d);d=cl(d+k.pick([-1,1,1,-2,2,-1]),4,10)}
 const s=new Array(ALINA_N).fill(null);let b=2;
 for(let n=1;n<=7;n++){for(let i=0;i<n;i++)s[b++]=line[i];b+=1+Math.floor(n/3)}
 for(let n=3;n>=1;n--){for(let i=7-n;i<7;i++)s[b++]=line[i];b+=2}
 st.sch=s}
PC.ALINA={
 init(k,st){st.pass=0;alinaSched(k,st)},
 bar(k,st){const i=k.bar%ALINA_N;if(i==0&&k.bar>0&&!k.hold){st.pass++;alinaSched(k,st)}
  const d=st.sch[i];if(d==null)return;
  put(st,0,'mel',D(k,st,d),7,.12,{sus:1.2});
  const pos=posOf(k,-1);put(st,3,'tin',D(k,st,near(d,pos)-7),5,.09,{sus:1.4})}};

// 5. CANTUS : canon de proportion. La même gamme descendante (A mineur) est jouée par trois voix à 1×, 2× et 4× plus lent ;
//    la plus lente la joue une fois, les autres la répètent, et toutes retombent ensemble sur la. Une cloche bat chaque mesure.
const CANTUS_N=40;
PC.CANTUS={
 init(k,st){st.pass=0;st.sc=null},
 bar(k,st){const b=k.bar%CANTUS_N;
  if(b==0&&k.bar>0&&!k.hold){st.pass++;st.sc=MODEN[['aeo','dor','phr'][st.pass%3]]}
  if(b<32)put(st,0,'bell',D(k,st,7),30,.065+.02*(b%2==0));
  const P=[2,4,8],E0=[4,8,16],SH=[0,-7,-14],RL=['mel','tin','drone'],V=[.055,.065,.095];
  for(let v=0;v<3;v++){if(b<E0[v]||b>=32)continue;
   for(let s=0;s<8;s++){const gs=(b-E0[v])*8+s;if(gs%P[v])continue;const i=(gs/P[v])%16,d=(i<15?14-i:0)+SH[v];put(st,s,RL[v],D(k,st,d),P[v],V[v],{a:.14+.04*v})}}
  if(b==32){put(st,0,'mel',D(k,st,0),44,.06,{a:.8});put(st,0,'tin',D(k,st,-7),46,.07,{a:.9});put(st,0,'drone',D(k,st,-14),48,.1,{a:1});put(st,0,'bell',D(k,st,7),50,.09);put(st,0,'bell',D(k,st,0),50,.08)}}};

// 6. MAGNIFICAT : chœur à quatre voix, homophonique. La voix M (alto) marche autour d'un centre sur un rythme syllabique ;
//    soprano (T au-dessus), ténor (T en dessous) et basse suivent. L'écart de M au centre s'élargit de section en section.
PC.MAGNIFICAT={
 init(k,st){st.sp=0;st.vowSeq=['a','o','a','e','o','a','u','a','e']},
 section(k,st){st.sp=[0,1,2,3,1][k.sec.i]??1},
 bar(k,st){if(k.sec.bi%2)return;
  const nS=6+((k.rnd()*3)|0),durs=[];let rem=16;
  for(let i=0;i<nS-1;i++){const d=Math.min(k.pick([1,2,2,2,3]),rem-(nS-1-i));durs.push(Math.max(1,d));rem-=durs[i]}durs.push(Math.max(2,rem));
  let d=7+(((k.rnd()*3)|0)-1)*(st.sp?1:0),off=0;const pos=posOf(k,1);
  durs.forEach((len,i)=>{const last=i==durs.length-1;if(last)d=7;else d=cl(d+k.pick([-1,0,1,1,-1]),7-st.sp,7+st.sp);
   const vow=st.vowSeq[(i+k.bar)%st.vowSeq.length],o={vow,a:.12,vib:.6};
   put(st,off,'mel',D(k,st,d),len,.08,o);put(st,off,'tin',D(k,st,near(d,pos)),len,.065,Object.assign({pan:.3},o));put(st,off,'tin2',D(k,st,near(d,-pos)-7),len,.06,Object.assign({pan:-.3},o));off+=len});
  put(st,0,'drone',D(k,st,-7),30,.06,{a:1.2});if(k.lay('l'))put(st,0,'bell',D(k,st,0,1),20,.05)},
 vary(k,st){st.vowSeq.push(st.vowSeq.shift())}};

// 7. SUMMA : le rythme vient d'un texte (« Credo in unum Deum » : 2-1-1-2-1-1). Trois cordes en canon décalé d'une mesure :
//    A chante la ligne, B joue la voix T de A une mesure plus tard, C la reprend une octave plus bas, deux mesures plus tard.
PC.SUMMA={
 init(k,st){st.bc=0;st.phn=0;st.cell=[2,1,1,2,1,1];st.mel=[]},
 bar(k,st){const pb=st.bc++%5,pos=posOf(k,-1);
  if(pb==0){const peak=3+Math.min(st.phn,4),m=[];for(let i=0;i<24;i++){let a=Math.round(peak*Math.sin(Math.PI*i/23));if(i&&i<23&&k.chance(.25)&&!k.hold)a+=k.pick([-1,1]);m.push(7+a)}m[23]=7;st.mel=m;st.phn++;if(st.phn%4==0)st.cell=st.cell[0]==2?[1,1,2,1,1,2]:[2,1,1,2,1,1]}
  const cellAt=b=>{const r=[];let o=0;for(let i=0;i<6;i++){r.push([o,st.mel[b*6+i],st.cell[i]]);o+=st.cell[i]}return r};
  if(pb<4)for(const [o,d,len] of cellAt(pb))put(st,o,'mel',D(k,st,d),len,.08,{a:.08});
  else put(st,0,'mel',D(k,st,7),8,.07,{a:.3});
  const bb=pb-1;if(bb>=0&&bb<4)for(const [o,d,len] of cellAt(bb))put(st,o,'tin',D(k,st,near(d,pos)),len,.065,{a:.1});
  const cb=pb-2;if(cb>=0&&cb<4)for(const [o,d,len] of cellAt(cb))put(st,o,'pad',D(k,st,d-7),len,.08,{a:.12});
  if(pb==4&&k.lay('l'))put(st,0,'bell',D(k,st,0,1),16,.05)}};

// 8. TABULA : deux mouvements. LUDUS : le violon court sur la gamme (doubles croches) et se pose, le second violon tient la note T,
//    un piano préparé martèle la tonique. SILENTIUM : tout est augmenté, une note par quatre mesures, le violoncelle descend à la tonique.
PC.TABULA={
 init(k,st){st.c=7;st.pass=0;st.dir=1},
 section(k,st){if(k.sec.n=='LUDUS'&&k.sec.bi==0&&k.bar>0)st.pass++},
 bar(k,st){const n=k.sec.n,bi=k.sec.bi,pos=posOf(k,st.pass%2?1:-1);
  if(n=='LUDUS'){const up=st.dir>0,len=8;const t0=st.c-(up?0:7);let target=up?t0+len-1:t0;
   for(let i=0;i<len;i++){const d=up?t0+i:t0+len-1-i;put(st,i,'mel',D(k,st,d),1.2,.07,{a:.02,vib:0})}
   put(st,len,'mel',D(k,st,target),8,.08,{a:.05});
   put(st,0,'tin',D(k,st,near(target,pos)-7),15,.06,{a:.2});
   st.c=cl(target+(k.hold?0:k.pick([-1,0,0,1])),5,10);st.dir=-st.dir;
   [0,3,6,8,11,14].forEach(s=>put(st,s,'perc',D(k,st,s%6?-3:-7),1,.05+(s==0?.02:0)));
   if(k.lay('l')&&bi%4==0)put(st,0,'bell',D(k,st,14),12,.045)}
  else if(n=='SILENTIUM'){const idx=Math.floor(bi/4),seq=[4,3,2,1,0];
   if(bi%4==0)put(st,0,'drone',D(k,st,seq[idx]-7),62,.1,{a:1.6});
   if(bi%4==1)put(st,0,'tin',D(k,st,near(seq[idx],1)),44,.06,{a:1.4,vow:'u'});
   if(bi%4==0&&k.lay('l'))put(st,0,'bell',D(k,st,seq[idx]+7),30,.04)}}};

// 9. VESPRES : un office antiphonal. Une chorale chante l'appel sur une note de récitation, la seconde lui répond
//    avec la voix T de l'appel (chaque note remplacée par la note d'accord voisine). Le mode change à chaque section (dorien, phrygien, éolien, lydien) ;
//    une cloche sonne la tonique au changement.
PC.VESPRES={
 init(k,st){st.modes=['dor','phr','aeo','lyd'];st.mi=-1},
 section(k,st){if(k.sec.n=='OFFICE'){st.mi=(st.mi+1)%4;st.sc=MODEN[st.modes[st.mi]]}},
 bar(k,st){const n=k.sec.n,bi=k.sec.bi,vb=bi%4;
  if(n!='OFFICE'){if(bi==0){put(st,0,'bell',D(k,st,0,1),30,.09);put(st,0,'drone',D(k,st,-7),16,.05,{a:1})}return}
  if(bi==0)put(st,0,'bell',D(k,st,0,1),30,.09);
  if(vb==0){const R=8+[0,1,0,2][st.mi],call=[R-2,R-1,R,R,R,R,R-1,7],pos=posOf(k,1);
   call.forEach((d,i)=>{put(st,i*2,'mel',D(k,st,d),i==7?4:2,.08,{vow:'o',a:.1,vib:.6});put(st,16+i*2,'tin',D(k,st,near(d,pos)),i==7?4:2,.07,{vow:'a',a:.1,vib:.6,pan:.3})});
   put(st,0,'drone',D(k,st,-7),32,.055,{a:1.4});if(k.lay('l'))put(st,28,'bell',D(k,st,0),14,.045)}}};

// 10. PARI INTER : « pari intervallo ». À l'orgue, deux voix en intervalle fixe montent et redescendent la gamme degré par degré ;
//     à chaque tour de neuf mesures l'intervalle change (tierce, sixte, quarte, quinte) et le sommet monte puis redescend.
const PARI_N=60;
PC['PARI INTER']={
 init(k,st){st.iv=[2,5,3,4,2,5];st.pk=[3,4,5,5,4,3]},
 bar(k,st){const n=k.sec.n,b=k.bar%PARI_N;
  if(n=='SOUFFLE'||n=='FIN'){if(k.sec.bi==0)put(st,0,'drone',D(k,st,-7),24,.07,{a:.5,reg:.2});return}
  const cb=(b-2)%9,c=Math.floor((b-2)/9);
  if(cb==0){put(st,0,'drone',D(k,st,-7),70,.07,{a:.6,reg:.2});if(k.lay('h'))put(st,0,'pad',D(k,st,-3),70,.04,{a:1,reg:.1})}
  if(cb<8){const p=st.pk[c%6],j=cb,w=Math.max(0,j<=p?j:2*p-j),d=7+w,iv=st.iv[c%6],E=k.M.energy,reg=.25+.6*E;
   put(st,0,'mel',D(k,st,d),7.6,.085,{reg,a:.07});put(st,0,'tin',D(k,st,d+iv),7.6,.075,{reg,a:.07,pan:.2})}
  else if(k.lay('l'))put(st,0,'bell',D(k,st,0,1),14,.05)},
 vary(k,st){st.iv.push(st.iv.shift())}};

// ---------------------------------------------------------------------------------
// Définition du style
// ---------------------------------------------------------------------------------
const P=(q,div,x)=>Object.assign(q,{div});
const TINTIN={
 id:'TINTIN',fam:'SAVANT',bpm:56,div:2,swing:0,kit:'aucun',
 mix:{rv:.8,fb:.1,trim:2.7,dl:.5},
 transition:{piece:'fondu',style:'fondu'},
 ens:{mel:['violon'],tin:['piano'],tin2:['choeur'],drone:['bourdon'],bell:['cloche'],pad:['vcelle'],carillon:['cloche'],perc:['pianoP'],claves:['claves']},
 layers:{mel:'m',tin:'t',tin2:'h',drone:'b',bell:'l',pad:'h',perc:'h'},
 prio:{drone:3,mel:2,tin:2,tin2:1,pad:1,bell:1,perc:1},
 voices:VOICES,
 evolve:false,autoFx:false,waitForDancer:false,lead:'mel',
 map:{bright:{yInv:0,light:.5,stroke:.3,energy:.18}},
 pieces:[
  P(Q('SPIEGEL',54,57,'aeo','ENTREE 4 t e2|PHRASES 16 mt e4|ESSOR 16 mtb e6|SOMMET 8 mtbl e8|RETOUR 12 mt e4|SILENCE 4 t e1|@1','mel:violon tin:piano drone:vcelle bell:crotale carillon:crotale'),3),
  P(Q('FRATRES',84,52,'aeo','BOURDON 4 b e1|V1 7 bmt e3|V2 7 bmt e4|V3 7 bmt e5|V4 7 bmtl e7|V5 7 bmtl e8|V6 7 bmth e6|V7 7 bmt e4|FIN 4 b e2|@1','mel:violon tin:alto drone:bourdon bell:crotale pad:choeur'),2),
  P(Q('PRIERE',56,50,'dor','OUVERTURE 4 b e1|PSAUME 16 mb e3|PSAUME 16 mtb e5|PSAUME 16 mtbl e7|SILENCE 4 b e1|@1','mel:choeur tin:choeur drone:bourdon bell:cloche'),2),
  P(Q('ALINA',60,60,'ion','SEUIL 2 m e1|PROCESSUS 42 mt e3|DISSOLUTION 12 mt e2|@0','mel:piano tin:piano'),2),
  P(Q('CANTUS',52,57,'aeo','CLOCHE 4 l e1|UN 4 lm e3|DEUX 8 lmt e5|TROIS 16 lmtb e8|FIN 8 lmtb e3|@0','mel:violon tin:alto drone:vcelle bell:cloche'),2),
  P(Q('MAGNIFICAT',58,53,'lyd','INTONATION 4 m e2|PHRASE 16 mt e4|PHRASE 16 mth e6|PLEIN 16 mthbl e8|REPOS 8 mt e3|@1','mel:choeur tin:choeur tin2:choeur drone:bourdon bell:celesta'),2),
  P(Q('SUMMA',66,55,'aeo','CREDO 8 m e3|CASCADE 20 mt e5|CASCADE 20 mth e7|RETOUR 12 mt e4|@0','mel:violon tin:alto pad:vcelle bell:celesta'),2),
  P(Q('TABULA',96,62,'aeo','LUDUS 16 mt e6|LUDUS 16 mth e8|SILENTIUM 20 btl e2|@0','mel:violon tin:alto drone:vcelle perc:pianoP bell:crotale'),4),
  P(Q('VESPRES',54,55,'dor','CLOCHE 2 l e1|OFFICE 12 mt e3|OFFICE 12 mtb e4|OFFICE 12 mtb e5|OFFICE 12 mtbl e6|COMPLIES 2 l e2|@1','mel:choeur tin:choeur drone:bourdon bell:cloche'),2),
  P(Q('PARI INTER',60,57,'aeo','SOUFFLE 2 b e1|CYCLES 18 mt e4|CYCLES 18 mth e6|CYCLES 18 mtl e8|FIN 4 b e2|@1','mel:orgue tin:orgue drone:orgue pad:orgue bell:crotale'),2)],
 init(k,P_){const st={q:[],n:0,vf:1,calm:false};const f=PC[P_.n];if(f&&f.init)f.init(k,st);return st},
 section(k,st){const f=PC[k.P.n];if(f&&f.section)f.section(k,st)},
 bar(k,st){const f=PC[k.P.n];if(f&&f.bar)f.bar(k,st);if(k.M.motion>.3)st.calm=false},
 step(k,st){const q=st.q;for(let i=q.length-1;i>=0;i--){const e=q[i];if(e.at===st.n){play(k,st,e);q.splice(i,1)}else if(e.at<st.n)q.splice(i,1)}st.n++},
 vary(k,st,amt){const f=PC[k.P.n];if(f&&f.vary)f.vary(k,st,amt)},
 // tape (claquement) : trois cloches qui descendent l'accord
 fill(k,st){[4,2,0].forEach((d,i)=>k.note('carillon',k.t+i*k.sd*3,D(k,st,d+7),.07,{d:2.2,pan:(i-1)*.4}))},
 gesture(k,st,ev){
  if(ev.type=='stroke'){if(k.t-(st.ls??-9)>.9){st.ls=k.t;const sp=cl(ev.speed??.5),d=7+[0,2,4,7][(k.rnd()*4)|0];k.note('carillon',k.t,D(k,st,d),.05+.05*sp,{d:2.8,pan:(k.rnd()-.5)*.6})}return true}
  if(ev.type=='still'){st.calm=true;return false}
  if(ev.type=='bounce'||ev.type=='shake')st.calm=false;
  return false}
};
if(typeof GALET!=='undefined')GALET.style(TINTIN);else if(typeof window!=='undefined')window.GALET_TINTIN=TINTIN;
if(typeof window!=='undefined')window.TINTIN_DEF=TINTIN;
})();
