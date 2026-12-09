(function(){
'use strict';
const Q=(typeof GALET!=='undefined'&&GALET.Q)||((n,bpm,key,mo,f,ins='',x={},air='')=>({n,bpm,key,mo,f,x,air,
 ins:Object.fromEntries(ins.split(' ').filter(Boolean).map(s=>{const[k,v]=s.split(':');return[k,v.split('/')]}))}));
const onCl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const onF=m=>440*Math.pow(2,(m-69)/12);
const onL2=Math.log2;
const onLerp=(a,b,x)=>a+(b-a)*onCl(x);
const onXp=(a,b,x)=>a*Math.pow(b/a,onCl(x));

// ---------------------------------------------------------------------------------
// Voix : (k, t, midi, vel, o) ; o = {d durée, a attaque, pan, rv, dl, …}. midi peut être fractionnaire (partiels justes).
// ---------------------------------------------------------------------------------
function onOsc(c,type,f,det=0){const o=c.createOscillator();o.type=type;o.frequency.value=f;o.detune.value=det;return o}
function onNz(k,t,d,loop){const c=k.bus.ctx,s=c.createBufferSource();s.buffer=k.bus.noise();s.loop=!!loop;s.start(t,k.rnd()*.9);s.stop(t+d+.05);return s}
const onV={
 // sinus pur, attaque douce, longue chute : le « signal » de base
 pure(k,t,m,v,o){const c=k.bus.ctx,f=onF(m),d=o.d||2.5,a=.006+(o.a||0),x=onOsc(c,'sine',f),x2=onOsc(c,'sine',f*2,3),h=c.createGain(),g=c.createGain();
  h.gain.value=o.br??.06;x.connect(g);x2.connect(h);h.connect(g);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+a);g.gain.setTargetAtTime(0,t+a,d/4.5);
  k.bus.route(g,o.pan||0,o.rv??.5,o.dl||0);const e=t+a+d*1.1;x.start(t);x2.start(t);x.stop(e);x2.stop(e)},
 // verre : sinus + deux harmoniques faibles, deux oscillateurs qui battent lentement
 verre(k,t,m,v,o){const c=k.bus.ctx,f=onF(m),d=o.d||4,a=.04+(o.a||0),g=c.createGain(),r=[[1,0,1],[1,2.2,.9],[2,0,.12],[3,0,.04]],os=[];
  r.forEach(([p,det,w])=>{const x=onOsc(c,'sine',f*p,det),h=c.createGain();h.gain.value=w;x.connect(h);h.connect(g);os.push(x)});
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*.6,t+a);g.gain.setTargetAtTime(0,t+a,d/4.5);
  k.bus.route(g,o.pan||0,o.rv??.6,o.dl||0);const e=t+a+d*1.1;os.forEach(x=>{x.start(t);x.stop(e)})},
 // cloche FM : rapport non entier, indice qui retombe plus vite que l'amplitude
 cloche(k,t,m,v,o){const c=k.bus.ctx,f=onF(m),d=o.d||3.5,car=onOsc(c,'sine',f),mod=onOsc(c,'sine',f*(o.ratio||2.756)),mg=c.createGain(),g=c.createGain();
  mg.gain.setValueAtTime(f*(o.idx||1.5),t);mg.gain.setTargetAtTime(0,t,d/10);mod.connect(mg);mg.connect(car.frequency);car.connect(g);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*.8,t+.003);g.gain.setTargetAtTime(0,t+.003,d/5);
  k.bus.route(g,o.pan||0,o.rv??.5,o.dl||0);const e=t+d*1.1;car.start(t);mod.start(t);car.stop(e);mod.stop(e)},
 // ping de sonar : un léger creux de hauteur à l'attaque, très longue queue
 ping(k,t,m,v,o){const c=k.bus.ctx,f=onF(m),d=o.d||6,x=onOsc(c,'sine',f*1.014),g=c.createGain();
  x.frequency.setTargetAtTime(f,t,.025);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.004);g.gain.setTargetAtTime(0,t+.004,d/5);
  k.bus.route(g,o.pan||0,o.rv??.8,o.dl??.3);const e=t+d*1.1;x.start(t);x.stop(e)},
 // bip court (Bluetooth, radar) : triangle filtré
 bip(k,t,m,v,o){const c=k.bus.ctx,f=onF(m),d=o.d||.16,x=onOsc(c,'triangle',f),fl=c.createBiquadFilter(),g=c.createGain();
  fl.type='lowpass';fl.frequency.value=Math.min(6000,f*5);x.connect(fl);fl.connect(g);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.003);g.gain.setTargetAtTime(0,t+.003,d/4);
  k.bus.route(g,o.pan||0,o.rv??.4,o.dl??.35);x.start(t);x.stop(t+d*1.6+.02)},
 // télégraphe : sinus + une pointe de carré, enveloppe nette de la durée du signe
 morse(k,t,m,v,o){const c=k.bus.ctx,f=onF(m),d=o.d||.15,x=onOsc(c,'sine',f),y=onOsc(c,'square',f),fl=c.createBiquadFilter(),h=c.createGain(),g=c.createGain();
  fl.type='lowpass';fl.frequency.value=Math.min(4000,f*3);h.gain.value=.12;y.connect(fl);fl.connect(h);h.connect(g);x.connect(g);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.006);g.gain.setValueAtTime(v,t+Math.max(.006,d-.02));g.gain.linearRampToValueAtTime(0,t+d+.02);
  k.bus.route(g,o.pan||0,o.rv??.3,o.dl??.2);x.start(t);y.start(t);x.stop(t+d+.05);y.stop(t+d+.05)},
 // nappe : trois sinus légèrement désaccordés, passe-bas doux, entrée et sortie lentes
 nappe(k,t,m,v,o){const c=k.bus.ctx,f=onF(m),d=o.d||10,a=o.a??d*.35,r=o.r??d*.35,fl=c.createBiquadFilter(),g=c.createGain(),os=[0,6,-5].map(det=>{const x=onOsc(c,'sine',f,det);x.connect(fl);return x});
  fl.type='lowpass';fl.frequency.value=Math.min(3200,f*5);fl.connect(g);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+a);g.gain.setValueAtTime(v,t+Math.max(a,d-r));g.gain.setTargetAtTime(0,t+Math.max(a,d-r),r/4);
  k.bus.route(g,o.pan||0,o.rv??.55,o.dl||0);const e=t+d+r*.5;os.forEach(x=>{x.start(t);x.stop(e)})},
 // bourdon : fondamentale et quelques partiels (o.parts), la fondamentale bat très lentement avec sa jumelle
 bourd(k,t,m,v,o){const c=k.bus.ctx,f=onF(m),d=o.d||16,a=o.a??d*.3,r=o.r??d*.3,pts=o.parts||[1,2,3],g=c.createGain(),os=[];
  pts.forEach((p,i)=>{const w=1/Math.pow(p,1.15),x=onOsc(c,'sine',f*p,i==0?-1.3:(k.rnd()-.5)*3),h=c.createGain();h.gain.value=w;x.connect(h);h.connect(g);os.push(x);
   if(i==0){const y=onOsc(c,'sine',f,1.3),h2=c.createGain();h2.gain.value=w;y.connect(h2);h2.connect(g);os.push(y)}});
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+a);g.gain.setValueAtTime(v,t+Math.max(a,d-r));g.gain.setTargetAtTime(0,t+Math.max(a,d-r),r/4);
  k.bus.route(g,o.pan||0,o.rv??.4,0);const e=t+d+r*.5;os.forEach(x=>{x.start(t);x.stop(e)})},
 // grain de statique : une pointe de bruit passe-bande à la hauteur donnée
 grain(k,t,m,v,o){const c=k.bus.ctx,f=onF(m),s=onNz(k,t,.2,false),fl=c.createBiquadFilter(),g=c.createGain(),d=o.d||.07;
  fl.type='bandpass';fl.frequency.value=f;fl.Q.value=o.q||14;s.connect(fl);fl.connect(g);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.003);g.gain.setTargetAtTime(0,t+.003,d/3);
  k.bus.route(g,o.pan||0,o.rv??.3,0)},
 // cristal : du bruit qui se resserre en notes. Q monte de q0 à q1 sur la durée, le fond large (leak) s'efface.
 cristal(k,t,m,v,o){const c=k.bus.ctx,d=o.d||4,a=o.a??d*.4,r=o.r??d*.4,ms=o.ms||[m],s=onNz(k,t,d+r,true),g=c.createGain(),q0=o.q0||1,q1=o.q1||q0,bs=c.createGain();
  ms.forEach(mm=>{const fl=c.createBiquadFilter(),h=c.createGain();fl.type='bandpass';fl.frequency.value=onF(mm);fl.Q.setValueAtTime(q0,t);fl.Q.linearRampToValueAtTime(q1,t+d);
   const c0=Math.sqrt(q0),c1=Math.sqrt(q1);h.gain.setValueAtTime(.25*c0/ms.length*2,t);h.gain.linearRampToValueAtTime(.25*c1/ms.length*2,t+d);s.connect(fl);fl.connect(h);h.connect(bs)});
  const lk=c.createBiquadFilter(),lg=c.createGain();lk.type='lowpass';lk.frequency.value=o.lf||2400;lg.gain.setValueAtTime(o.l0??.5,t);lg.gain.linearRampToValueAtTime(o.l1??0,t+d);s.connect(lk);lk.connect(lg);lg.connect(bs);
  bs.connect(g);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+a);g.gain.setValueAtTime(v,t+Math.max(a,d-r));g.gain.linearRampToValueAtTime(0,t+d+r*.9);
  k.bus.route(g,o.pan||0,o.rv??.4,0);},
 // souffle : bruit passe-bande qui glisse lentement et gonfle
 souffle(k,t,m,v,o){const c=k.bus.ctx,d=o.d||8,f0=o.f0||500,f1=o.f1||900,s=onNz(k,t,d+2,true),fl=c.createBiquadFilter(),g=c.createGain();
  fl.type='bandpass';fl.Q.value=o.q||1.1;fl.frequency.setValueAtTime(f0,t);fl.frequency.exponentialRampToValueAtTime(f1,t+d);s.connect(fl);fl.connect(g);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+d*.5);g.gain.linearRampToValueAtTime(0,t+d);k.bus.route(g,o.pan||0,o.rv??.5,0)},
};

// ---------------------------------------------------------------------------------
// Moteur de boucles : chaque voix a une période L (en mesures) et quelques événements {at, ix, oc} ;
// ix = indice dans le champ de partiels courant, donc changer de champ change tout le réseau d'un coup.
// ---------------------------------------------------------------------------------
const ON_PL={
 h7:[4,5,6,7,8,9,10,12],h5:[4,5,6,8,9,10,12,15,16],odd:[3,5,7,9,11,13,15],lo:[2,3,4,5,6,7,8],hi:[8,9,10,11,12,13,14,16],
 wifi:[[6,7,8,9,10,12],[5,6,8,10,12,15],[7,9,11,12,13,14],[8,9,10,11,13,15]],
 duo:[5,6,7,8,9,10,11,12,13,14,15,16],
};
function onVoice(k,st,s,i){const L=s.L*16,q=s.q||1,ev=[],used={};
 for(let j=0;j<s.n;j++){let at,n=0;do{at=((k.rnd()*L/q)|0)*q}while(used[at]&&n++<20);used[at]=1;
  ev.push({at,ix:(k.rnd()*8)|0,oc:s.oct[0]+(s.oct[1]>s.oct[0]&&k.chance(.5)?1:0),fr:k.rnd(),v:.7+.3*k.rnd()})}
 return{s,i,L,ev}}
function onMidi(k,st,n,oc){return k.key+12*onL2(n*st.fm)+12*oc}
function onPool(st,s){return st.pool[s.pool||'a']}
function onNote(k,st,role,t,n,oc,v,o){const m=onMidi(k,st,n,oc);st.hist.push([n,oc]);if(st.hist.length>9)st.hist.shift();return k.note(role,t,m,v,o)}
function onPlay(k,st,v,e){const s=v.s,pool=onPool(st,s),n=pool[e.ix%pool.length],hi=k.M.bright>.66&&e.oc<s.oct[1]+1?1:0;
 onNote(k,st,s.role,k.t+(s.free?e.fr*k.sd*.8:0),n,e.oc+hi,s.vel*(.7+.3*e.v),{d:s.d*(.8+.4*e.fr),pan:s.pan,rv:s.rv,dl:s.dl,a:s.a,prio:s.prio})}
function onMutate(k,st,amt){const vs=st.v.filter(v=>v.ev.length);if(!vs.length)return;const v=k.pick(vs),e=k.pick(v.ev),x=k.rnd();
 if(x<.55)e.ix=Math.max(0,e.ix+k.pick([-3,-2,-1,1,2,3]));else if(x<.85)e.at=(e.at+k.pick([-1,1])*(v.s.q||1)*(1+((k.rnd()*3)|0))+v.L)%v.L;else e.oc=onCl(e.oc+k.pick([-1,1]),v.s.oct[0]-1,v.s.oct[1]+1)}
// souffle de fond / fond large : une note de lit par appel
function onBed(k,st,role,bars,v,o){return k.note(role,k.t,k.key+12,v,Object.assign({d:bars*k.spb*k.sd,prio:0},o))}
function onGate(k,st,g){return onCl(g*(st.par.dens??1)*(.15+1.1*k.M.energy))}

// ---------------------------------------------------------------------------------
// Les 10 pièces : chaque configuration donne voix, champ de partiels, bourdon et règle d'évolution
// ---------------------------------------------------------------------------------
const ONC={};
const sp=(role,lay,L,n,oc,vel,d,pan,o={})=>Object.assign({role,lay,L,n,oct:oc,vel,d,pan,rv:.5,dl:0,g:.8,free:1},o);

// WIFI : un réseau de points qui s'épaissit, sature, puis se vide d'un coup ; chaque cycle, d'autres partiels
ONC.WIFI={lv:1.9,pool:'wifi',drone:{bars:8,parts:[1,2,3],vel:.05},
 vo:[sp('p1','m',5,5,[0,0],.07,3,-.5),sp('p2','m',7,4,[1,1],.07,4.5,.45,{rv:.6}),sp('p3','h',11,3,[-1,0],.06,6,-.15,{rv:.65}),sp('p4','h',13,3,[0,1],.06,3,.7,{dl:.2})],
 sec(k,st){if(k.sec.n=='SCAN'){st.pi=(st.pi+1)%4;st.pool.a=ON_PL.wifi[st.pi]}},
 bar(k,st){if(k.bar%4==0&&k.lay('t'))onBed(k,st,'bd',4,.018,{f0:700,f1:1300})},
 step(k,st){if(k.lay('t')&&k.s%2==0&&k.chance(.16*k.M.energy)){const n=k.pick(onPool(st,st.v[0].s));onNote(k,st,'gr',k.t,n,2,.03,{d:.05,q:30})}}};

// BLUETOOTH : deux voix qui s'apparient, un partiel à la fois ; l'écart se referme jusqu'à l'unisson puis se rouvre
ONC.BLUETOOTH={lv:1.6,pool:'duo',drone:{bars:6,parts:[1,2],vel:.05},
 init(k,st){st.duo=[];const used={};for(let j=0;j<5;j++){let at,n=0;do{at=((k.rnd()*16)|0)*3}while(used[at]&&n++<30);used[at]=1;st.duo.push({at,ix:(k.rnd()*6)|0,v:.75+.25*k.rnd()})}st.gap=6},
 par(k,st){const n=k.sec.n,x=k.sec.pos;st.gap=n=='DISTANTS'?6:n=='APPROCHE'?Math.round(6*(1-x)):n=='UNISSON'?0:-Math.round(5*x);return{dens:1}},
 step(k,st){const pos=k.st%48,pool=st.pool.a,E=k.M.energy;if(!k.lay('m'))return;
  for(const e of st.duo)if(e.at==pos&&k.chance(onCl(.35+.9*E))){const iA=e.ix,iB=onCl(iA+st.gap,0,pool.length-1),nA=pool[iA],nB=pool[iB],v=.07*e.v;
   onNote(k,st,'p1',k.t,nA,0,v,{d:3.2,pan:-.55,dl:.2});
   const mB=onMidi(k,st,nB,0)+(st.gap==0?.06:0);k.note('p2',k.t+k.sd*.4,mB,v*.9,{d:3.8,pan:.55,dl:.25,rv:.6})}},
 bar(k,st){if(k.bar%3==0&&k.lay('t'))onBed(k,st,'bd',3,.012,{f0:900,f1:600})}};

// ANTENNES : des parasites qui se résolvent en accord puis se re-brouillent (bruit → bandes étroites → bruit)
const ON_CH=[[4,5,6,7,9],[4,6,7,8,10],[3,4,5,6,8],[5,6,7,9,11],[4,5,7,9,10]];
function onChordMs(k,st,ch,fm){const r=[];ch.forEach((n,i)=>{r.push(k.key+12*onL2(n*fm));if(i<3)r.push(k.key+12*onL2(n*fm)+12)});return r}
ONC.ANTENNES={lv:1.55,pool:'h7',drone:{bars:8,parts:[1,2,3,4],vel:.05,sh:0},
 vo:[sp('p1','m',6,3,[0,1],.06,4,-.4,{rv:.6}),sp('p2','m',9,3,[0,0],.055,5,.5,{rv:.65})],
 init(k,st){st.ci=0;st.ch=ON_CH[0]},
 sec(k,st){if(k.sec.n=='PARASITES'){st.ci=(st.ci+1)%ON_CH.length;st.ch=ON_CH[st.ci];st.pool.a=st.ch.concat(st.ch.map(n=>n*2))}},
 par(k,st){const n=k.sec.n,x=k.sec.pos;let q0,q1,l0,l1;
  if(n=='PARASITES'){q0=.8+2*x;q1=.8+2*x+.5;l0=l1=.9-.3*x}else if(n=='RESOLUTION'){q0=onXp(3,60,x);q1=onXp(3,60,Math.min(1,x+.07));l0=.6*(1-x);l1=.6*(1-Math.min(1,x+.07))}
  else if(n=='ACCORD'){q0=q1=60;l0=l1=0}else{q0=onXp(60,1,x);q1=onXp(60,1,Math.min(1,x+.1));l0=.6*x;l1=.6*Math.min(1,x+.1)}
  st.q={q0,q1,l0,l1};st.noise=n=='PARASITES'||n=='BROUILLAGE'?1-(n=='PARASITES'?.5*x:x*.2):0;return{dens:n=='ACCORD'?1:.2}},
 bar(k,st){if(k.lay('t')){const bd=k.spb*k.sd,q=st.q||{q0:1,q1:1,l0:.5,l1:.5};
   k.note('bd',k.t,k.key,.2,{d:bd*1.6,a:bd*.6,r:bd*.6,ms:onChordMs(k,st,st.ch,1),q0:q.q0,q1:q.q1,l0:q.l0,l1:q.l1,lf:1800,prio:1})}},
 step(k,st){if(k.lay('t')&&st.noise&&k.chance(.2*st.noise*(.4+.8*k.M.energy)))k.note('gr',k.t+k.rnd()*k.sd,k.key+24+k.rnd()*30,.03+.03*k.rnd(),{d:.04,q:8+k.rnd()*20,pan:(k.rnd()-.5)*1.4,prio:0})}};

// SATELLITE : un balayage lent des harmoniques en montant, de plus en plus espacé ; la tonique descend par paliers (d'un octave en tout)
ONC.SATELLITE={lv:1,pool:'h5',drone:{bars:8,parts:[1,2,3],vel:.05},
 init(k,st){st.run=-1;st.ri=0},
 par(k,st){return{dens:1,sp:2+(k.sec.i||0)}},
 bar(k,st){const n=k.sec.n;if(k.lay('h')&&k.sec.bi%4==0&&k.sec.b>4)k.note('pa',k.t,k.key+12*onL2(2),.04,{d:k.spb*k.sd*5,a:k.spb*k.sd*2,r:k.spb*k.sd*2,rv:.7});
  if(k.lay('m')&&k.bar%st.par.sp==0&&n!='ORBITE'){st.run=0}},
 step(k,st){if(st.run>=0&&k.lay('m')){const sp=st.par.sp;if(k.s%sp==0&&st.run<st.pool.a.length){const n=st.pool.a[st.run];
   onNote(k,st,'p1',k.t,n,0,.065*(.6+.5*k.M.energy),{d:3,pan:onLerp(-.8,.8,st.run/st.pool.a.length),dl:.55,rv:.6});st.run++}if(st.run>=st.pool.a.length)st.run=-1}
  if(k.lay('l')&&k.s==8&&k.bar%5==0)onNote(k,st,'p5',k.t,st.pool.a[(k.rnd()*4)|0],2,.03,{d:5,pan:k.rnd()*1.6-.8,dl:.6,rv:.8})}};

// RADAR : un tour par mesure ; chaque appareil allumé est entendu à chaque passage, de plus en plus faible ; les échos s'accumulent puis le radar se vide
ONC.RADAR={lv:2.2,pool:'h5',drone:{bars:8,parts:[1,2],vel:.04,sh:0},
 init(k,st){st.dev=[]},
 sec(k,st){if(k.sec.n=='VEILLE'){st.dev=[];st.pi=((st.pi||0)+1)}},
 par(k,st){const n=k.sec.n;st.sp=n=='BALAYAGE'?.2:n=='ECHO'?.5:0;st.dc=n=='FANTOME'?.84:.96;return{dens:1}},
 bar(k,st){const pool=st.pool.a;for(const d of st.dev)d.v*=st.dc;st.dev=st.dev.filter(d=>d.v>.12);
  if(k.chance(st.sp)&&st.dev.length<9)st.dev.push({a:(k.rnd()*16)|0,ix:(k.rnd()*pool.length)|0,oc:k.pick([0,0,1]),v:.9+.1*k.rnd()});
  st.dir=(k.bar%2)?-1:1},
 step(k,st){if(!k.lay('m'))return;const pos=st.dir>0?k.s:15-k.s,pool=st.pool.a;
  for(const d of st.dev)if(d.a==pos){const n=pool[d.ix%pool.length],pan=onLerp(-.9,.9,d.a/15),v=.07*d.v*(.6+.6*k.M.energy);
   onNote(k,st,'p1',k.t,n,d.oc,v,{d:.2,pan,dl:.5,rv:.45});
   onNote(k,st,'p2',k.t+3*k.sd,n,d.oc,v*.35,{d:.2,pan:-pan*.6,rv:.5,nr:1,prio:0});
   onNote(k,st,'p2',k.t+6*k.sd,n,d.oc,v*.14,{d:.2,pan:pan*.4,rv:.6,nr:1,prio:0})}},
};

// SONAR : des pings graves, de plus en plus espacés et profonds ; la remontée referme l'écart
ONC.SONAR={lv:2.3,pool:'lo',drone:{bars:8,parts:[1,2,3,5],vel:.055,sh:0},
 par(k,st){const n=k.sec.n,x=k.sec.pos;st.gapB=n=='SURFACE'?1:n=='DESCENTE'?Math.round(1+3*x):n=='ABYSSE'?5:Math.max(1,Math.round(4-3*x));return{dens:1}},
 bar(k,st){if(!k.lay('m'))return;const pool=st.pool.a;if(k.bar%st.gapB==0){const n=pool[(k.rnd()*pool.length)|0],deep=k.sec.n=='ABYSSE'?0:1;
   onNote(k,st,'p1',k.t,n,deep,.085*(.7+.5*k.M.energy),{d:8,pan:(k.rnd()-.5)*.6,rv:.85,dl:.35});
   if(k.sec.n!='SURFACE')onNote(k,st,'p2',k.t+(5+((k.rnd()*4)|0))*k.sd,pool[(k.rnd()*pool.length)|0]*2,deep,.03,{d:4,pan:(k.rnd()-.5)*1.4,rv:.9,dl:.5,nr:1,prio:0})}
  if(k.lay('t')&&k.bar%6==0)onBed(k,st,'bd',6,.02,{f0:260,f1:150,q:.9})}};

// TELEGRAPHE : un morse composé (motif, variation, retournement, dialogue, silence)
const ON_MORSE={A:'.-',B:'-...',C:'-.-.',D:'-..',E:'.',F:'..-.',G:'--.',H:'....',I:'..',J:'.---',K:'-.-',L:'.-..',M:'--',N:'-.',O:'---',P:'.--.',Q:'--.-',R:'.-.',S:'...',T:'-',U:'..-',V:'...-',W:'.--',X:'-..-',Y:'-.--',Z:'--..'};
const ON_WORDS=['ONDE','SIGNAL','ECHO','ANTENNE','RELAIS','LIGNE','PORTEE','NUIT','CANAL','FREQUENCE','BALISE','ORBITE'];
function onMsg(k,st,pool){const toks=[];let p=0;const ws=[k.pick(ON_WORDS),k.pick(ON_WORDS),k.pick(ON_WORDS)];
 for(const w of ws){for(const ch of w){for(const sy of ON_MORSE[ch]){const len=sy=='.'?1:3;toks.push({p,len,ix:ch.charCodeAt(0)%pool.length});p+=len+1}p+=2}p+=4}
 st.cyc=Math.max(48,Math.ceil(p/16)*16);return toks.filter(t=>t.p+t.len<st.cyc)}
ONC.TELEGRAPHE={lv:1.35,pool:'h5',drone:{bars:8,parts:[1,2],vel:.04},
 init(k,st){st.msg=onMsg(k,st,ON_PL.h5);st.cur=st.msg;st.mode='MOTIF'},
 sec(k,st){const n=k.sec.n,pl=st.pool.a,L=pl.length;st.mode=n;
  if(n=='MOTIF'){st.msg=onMsg(k,st,pl);st.cur=st.msg}
  else if(n=='VARIATION')st.cur=st.msg.map(t=>({p:t.p,len:t.len,ix:L-1-t.ix}));
  else if(n=='RETOURNEMENT')st.cur=st.msg.map(t=>({p:st.cyc-1-(t.p+t.len-1),len:t.len,ix:t.ix}));
  else if(n=='DIALOGUE'){st.cur=st.msg;st.cur2=st.msg.map(t=>({p:(t.p+Math.floor(st.cyc/2))%st.cyc,len:t.len,ix:L-1-t.ix}))}
  else st.cur=[]},
 step(k,st){if(!k.lay('m')||!st.cur.length)return;const pos=k.st%st.cyc,pool=st.pool.a,E=k.M.energy,v=.065*(.6+.5*E);
  for(const t of st.cur)if(t.p==pos)onNote(k,st,'p1',k.t,pool[t.ix%pool.length],0,v,{d:t.len*k.sd*.92,pan:-.25,rv:.35});
  if(st.mode=='DIALOGUE'&&st.cur2)for(const t of st.cur2)if(t.p==pos)onNote(k,st,'p2',k.t,pool[t.ix%pool.length],1,v*.7,{d:t.len*k.sd*.92,pan:.4,rv:.45,dl:.2})},
 bar(k,st){if(k.bar%4==0&&k.lay('t'))onBed(k,st,'bd',4,.014,{f0:2200,f1:1400,q:2})}};

// AURORE : un bourdon seul, puis les partiels 2, 3, 4, 5, 6 et 8 s'ajoutent un à un en 30 minutes de lumière, puis retour lent à la nuit
ONC.AURORE={lv:0.78,pool:'h7',drone:{bars:8,parts:[1,2],vel:.055,sh:0},
 bar(k,st){const E=onCl(k.M.energy/.9),cnt=Math.round(6*E),pl=[2,3,4,5,6,8];
  for(let i=0;i<6;i++){const per=5+i,ph=(i*3)%per;if(i<cnt&&k.bar%per==ph){const d=(per+1)*k.spb*k.sd;k.note('q'+i,k.t,k.key+12*onL2(pl[i]*st.fm),.034*(1-.04*i),{d,a:d*.4,r:d*.4,pan:(i%2?1:-1)*(.15+.09*i),rv:.55,prio:i<3?2:1})}}
  if(k.lay('t')&&k.bar%5==0)onBed(k,st,'bd',5,.012,{f0:1500,f1:2600})},
 step(k,st){if(k.lay('t')&&k.s%4==2&&k.chance(.09*k.M.energy)){const n=k.pick([12,14,15,16,18,20]);onNote(k,st,'sp',k.t+k.rnd()*k.sd,n,0,.03,{d:2.2,pan:k.rnd()*1.6-.8,rv:.7,dl:.4,prio:0})}}};

// CHAMPS : trois champs d'accords tenus (4:5:6:7 sur des centres qui changent), des balises lointaines au-dessus
const ON_FIELDS=[{fm:1,ch:[4,5,6,7]},{fm:9/8,ch:[4,5,6,9]},{fm:3/2,ch:[4,6,7,9]},{fm:4/3,ch:[6,7,8,10]}];
ONC.CHAMPS={lv:0.6,pool:'hi',
 par(k,st){const f=ON_FIELDS[k.chord%ON_FIELDS.length];st.fm=f.fm;st.fch=f.ch;return{dens:1}},
 bar(k,st){const bd=k.spb*k.sd,E=k.M.energy;
  for(let i=0;i<4;i++){const per=8,ph=(i*2+(i>1?1:0))%per;if(k.bar%per==ph){const d=(per+3)*bd;k.note('q'+i,k.t,k.key-12+12*onL2(st.fch[i]*st.fm),.045*(.7+.4*E),{d,a:d*.35,r:d*.4,pan:(i-1.5)*.35,rv:.6,prio:2})}}
  if(k.lay('t')&&k.bar%4==0)onBed(k,st,'bd',4,.012,{f0:500,f1:800})},
 step(k,st){if(k.lay('l')&&k.s%4==0&&k.chance(.07*(.3+k.M.energy))){const n=k.pick([16,18,20,21,24,28]);onNote(k,st,'p5',k.t+k.rnd()*k.sd,n,-1,.03,{d:5,pan:k.rnd()*1.7-.85,rv:.85,dl:.55,prio:0})}}};

// FREQUENCE : du bruit accordé qui se cristallise en accord, tient, puis se redissout ; un autre accord à chaque cycle
const ON_CH2=[[4,5,6,7,8,10],[3,4,5,6,8,9],[6,7,8,9,10,12],[4,6,7,9,11,12]];
ONC.FREQUENCE={lv:1.85,pool:'h5',
 init(k,st){st.ci=-1},
 sec(k,st){if(k.sec.n=='BRUIT'){st.ci=(st.ci+1)%ON_CH2.length;st.ch=ON_CH2[st.ci];st.pool.a=st.ch.concat(st.ch.map(n=>n*2))}},
 par(k,st){const n=k.sec.n,x=k.sec.pos;let q0,q1,l0,l1;
  if(n=='BRUIT'){q0=.7;q1=.9;l0=l1=1}else if(n=='CRISTALLISATION'){q0=onXp(1,90,x);q1=onXp(1,90,Math.min(1,x+.05));l0=1-x;l1=1-Math.min(1,x+.05)}
  else if(n=='ACCORD'){q0=q1=90;l0=l1=0}else{q0=onXp(90,1,x);q1=onXp(90,1,Math.min(1,x+.07));l0=x;l1=Math.min(1,x+.07)}
  st.q={q0,q1,l0,l1};return{dens:n=='ACCORD'?1:0}},
 bar(k,st){if(k.lay('t')){const bd=k.spb*k.sd,q=st.q||{q0:1,q1:1,l0:1,l1:1},ms=[];st.ch.forEach((n,i)=>{ms.push(k.key+12*onL2(n)+12);if(i%2==0)ms.push(k.key+12*onL2(n)+24)});
   k.note('bd',k.t,k.key,.22,{d:bd*1.6,a:bd*.6,r:bd*.6,ms,q0:q.q0,q1:q.q1,l0:q.l0,l1:q.l1,lf:2600,prio:1})}
  if(k.sec.n=='ACCORD'&&k.lay('m')&&k.sec.bi%2==0){const d=k.spb*k.sd*3;st.ch.forEach((n,i)=>{if(k.chance(.6))k.note('p1',k.t+i*.4,k.key+12*onL2(n)+12,.03,{d,a:.8,pan:(i-2.5)*.28,rv:.65,prio:1})})}}};

// ---------------------------------------------------------------------------------
// Style
const ON_GAIN=4.5;
// ---------------------------------------------------------------------------------
const ON_ENS={dr:['bourd'],bd:['souffle'],gr:['grain'],sp:['pure'],p1:['pure'],p2:['cloche'],p3:['verre'],p4:['pure'],p5:['pure']};
for(let i=0;i<8;i++)ON_ENS['q'+i]=['nappe'];
const ONDES={
 id:'ONDES',fam:'AMBIANT',bpm:96,div:4,swing:0,evolve:false,autoFx:false,waitForDancer:false,
 mix:{rv:.62,fb:.3,trim:1.4,dl:.75},kit:'aucun',
 transition:{piece:'fondu',style:'fondu'},
 ens:ON_ENS,layers:{dr:'b',bd:'t',gr:'t',sp:'t',p1:'m',p2:'m',p3:'h',p4:'h',p5:'l'},
 prio:{dr:2,sp:0,p1:1,p2:1,p3:1,p4:1,p5:0,bd:0,gr:0},
 lead:'p1',
 voices:Object.fromEntries(Object.entries(onV).map(([n,f])=>[n,(k,t,m,v,o)=>f(k,t,m,v*ON_GAIN*((ONC[k.P&&k.P.n]||{}).lv||1),o)])),
 pieces:[
  Q('WIFI',96,45,'aeo','SCAN 10 b e2|RESEAU 16 bm e5|DENSE 20 bmh e8|SATURE 8 bmht e9|VIDE 8 bt e1|@0','p1:pure p2:cloche p3:verre p4:pure'),
  Q('BLUETOOTH',104,50,'dor','DISTANTS 12 bm e3|APPROCHE 12 bm e5|UNISSON 10 bmt e7|SEPARATION 12 bm e4|@0','p1:verre p2:cloche'),
  Q('ANTENNES',88,38,'lyd','PARASITES 12 bt e3|RESOLUTION 16 bt e5|ACCORD 12 bmt e7|BROUILLAGE 14 bt e3|@0','p1:pure p2:verre'),
  Q('SATELLITE',80,43,'lyd','ORBITE 12 b t0 e2|BALAYAGE 14 bm t0 e5|BALAYAGE 14 bmh t-3 e6|BALAYAGE 14 bmh t-5 e7|BALAYAGE 14 bmhl t-7 e8|PROFONDEUR 12 bmhl t-12 e6|RETOUR 8 bh t0 e2|@0','p1:pure p5:cloche pa:nappe'),
  Q('RADAR',112,40,'phr','VEILLE 6 b e2|BALAYAGE 16 bm e5|ECHO 20 bmt e7|FANTOME 12 bm e3|@0','p1:bip p2:pure'),
  Q('SONAR',72,33,'aeo','SURFACE 8 bt e2|DESCENTE 16 bmt e4|ABYSSE 16 bmt e5|REMONTEE 12 bm e3|@0','p1:ping p2:pure'),
  Q('TELEGRAPHE',100,48,'dor','MOTIF 8 bm e4|VARIATION 8 bm e5|RETOURNEMENT 8 bmt e6|DIALOGUE 8 bmt e7|SILENCE 4 b e1|@0','p1:morse p2:bip'),
  Q('AURORE',66,38,'lyd','NUIT 8 b e1|AUBE 16 bt e3|LEVER 20 bt e6|JOUR 12 bt e9|CREPUSCULE 14 bt e3|@0','p1:pure'),
  Q('CHAMPS',100,45,'dor','CHAMP 16 bmt c0 e4|CHAMP 16 bmt c1 e5|CHAMP 16 bmtl c2 e6|PLAINE 12 bmtl c3 e5|@0','p5:pure'),
  Q('FREQUENCE',92,40,'aeo','BRUIT 10 t e2|CRISTALLISATION 20 bt e5|ACCORD 14 bmt e7|DISSOLUTION 14 bt e3|@0','p1:verre'),
 ],
 init(k,P){const c=ONC[P.n]||ONC.WIFI,st={c,fm:1,hist:[],pool:{a:(c.pool=='wifi'?ON_PL.wifi[0]:ON_PL[c.pool]).slice()},pi:0,par:{dens:1},v:[]};
  if(c.vo)st.v=c.vo.map((s,i)=>onVoice(k,st,s,i));if(c.init)c.init(k,st);return st},
 section(k,st){if(st.c.sec)st.c.sec(k,st)},
 bar(k,st){const c=st.c;if(c.par)st.par=c.par(k,st)||st.par;
  if(!k.hold&&st.v.length&&k.chance(.05+.45*k.M.drift))onMutate(k,st);
  if(c.drone&&k.lay('b')&&k.bar%c.drone.bars==0){const bd=k.spb*k.sd,d=2*c.drone.bars*bd;k.note('dr',k.t,k.key+(c.drone.sh??-12),c.drone.vel*.45,{d,a:d*.49,r:d*.49,parts:c.drone.parts,prio:2})}
  if(c.bar)c.bar(k,st)},
 step(k,st){for(const v of st.v){if(!k.lay(v.s.lay))continue;const pos=k.st%v.L;for(const e of v.ev)if(e.at==pos&&k.chance(onGate(k,st,v.s.g)))onPlay(k,st,v,e)}
  if(st.c.step)st.c.step(k,st)},
 vary(k,st,amt){if(st.v.length)onMutate(k,st,amt);else if(st.pool.a.length>2){const i=(k.rnd()*st.pool.a.length)|0;st.pool.a[i]=Math.max(2,st.pool.a[i]+k.pick([-1,1]))}},
 // bonus : tape = un ping dans le champ courant ; trois tapes = le galet répète les trois derniers partiels entendus
 gesture(k,st,ev){const pl=st.pool.a;
  if(ev.type=='hit'){const n=pl[(k.rnd()*pl.length)|0];k.note('p1',k.t,onMidi(k,st,n,0),.08,{d:3,pan:k.rnd()-.5,dl:.5,rv:.6,prio:2});return false}
  if(ev.type=='tap3'&&st.hist.length){st.hist.slice(-3).forEach(([n,oc],i)=>k.note('p1',k.t+i*k.sd*3,onMidi(k,st,n,oc),.07,{d:2.5,pan:(i-1)*.4,dl:.4,prio:2}));return false}
  return false},
};
if(typeof GALET!=='undefined'&&GALET.style)GALET.style(ONDES);else window.GALET_ONDES=ONDES;
})();
