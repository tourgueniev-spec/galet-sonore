(function(){
'use strict';
const G=(typeof window!='undefined'?window:globalThis).GALET;
const Q=(G&&G.Q)||((n,bpm,key,mo,f,ins='',x={},air='')=>({n,bpm,key,mo,f,x,air,ins:{}}));
const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mtof=m=>440*Math.pow(2,(m-69)/12);

// ---------------------------------------------------------------------------------
// Voix (signature du moteur : (k, t, midi, vel, o)). o.d durée, o.a attaque, o.pan, o.rv, o.dl.
// ---------------------------------------------------------------------------------
const imOsc=(ctx,type,f,det=0)=>{const o=ctx.createOscillator();o.type=type;o.frequency.value=f;o.detune.value=det;return o};
const imGn=(ctx,v=0)=>{const g=ctx.createGain();g.gain.value=v;return g};
// attaque linéaire a, tenue jusqu'à d, descente r
const imEnv=(g,t,a,v,d,r)=>{const p=g.gain,e=t+Math.max(a,d);p.setValueAtTime(0,t);p.linearRampToValueAtTime(v,t+a);p.setValueAtTime(v,e);p.linearRampToValueAtTime(0,e+r)};
// attaque rapide, chute exponentielle (instruments pincés ou frappés)
const imPerc=(g,t,v,tc,a=.003)=>{const p=g.gain;p.setValueAtTime(0,t);p.linearRampToValueAtTime(v,t+a);p.setTargetAtTime(0,t+a,tc)};
const imVib=(ctx,t,end,rate,depth,delay,list)=>{const l=imOsc(ctx,'sine',rate),g=imGn(ctx);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(depth,t+delay+.6);l.connect(g);list.forEach(x=>g.connect(x.detune));l.start(t);l.stop(end)};
const imNoise=(k,t,end,type,fq,q,v,rv=.3,pan=0)=>{const ctx=k.bus.ctx,s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=imGn(ctx);s.buffer=k.bus.noise();s.loop=true;f.type=type;f.frequency.value=fq;f.Q.value=q;
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.01);g.gain.setTargetAtTime(0,t+.01,Math.max(.02,(end-t)*.3));s.connect(f);f.connect(g);k.route(g,pan,rv,0);s.start(t,Math.random()*.4);s.stop(end)};

// archet frotté (cordes, violoncelle, contrebasse) : dents de scie désaccordées, passe-bas qui s'ouvre avec l'archet, vibrato tardif.
// o.mute = sourdine (sombre), o.pont = sul ponticello (cristallin, nasal).
function imBow(k,t,m,v,o,P){
 const ctx=k.bus.ctx,d=o.d||2,a=o.a??P.a,f=mtof(m),lp=ctx.createBiquadFilter(),g=imGn(ctx),end=t+Math.max(a,d)+P.r+.1;
 const cut=Math.min(13000,P.cut*(o.pont?3:o.mute?.4:1)*(.55+.9*k.M.bright));
 lp.type='lowpass';lp.Q.value=o.pont?4:.6;lp.frequency.setValueAtTime(cut*.45,t);lp.frequency.linearRampToValueAtTime(cut,t+Math.min(a+.2,1.5));
 const xs=P.det.map(dt=>{const x=imOsc(ctx,'sawtooth',f,dt);x.connect(lp);return x});
 lp.connect(g);imEnv(g,t,a,v*P.gain/Math.sqrt(P.det.length),d,P.r);
 imVib(ctx,t,end,P.vib,o.pont?6:10,a*.6,xs);k.route(g,o.pan||0,o.rv??.7,o.dl??0);xs.forEach(x=>{x.start(t);x.stop(end)})}
// anches et bois : source + formant
function imReed(k,t,m,v,o,P){
 const ctx=k.bus.ctx,d=o.d||1,a=o.a??P.a,f=mtof(m),g=imGn(ctx),end=t+Math.max(a,d)+.5;
 const x=imOsc(ctx,P.type,f),bp=ctx.createBiquadFilter(),lp=ctx.createBiquadFilter();
 bp.type='bandpass';bp.frequency.value=P.f1*(.8+.5*k.M.bright);bp.Q.value=P.q;lp.type='lowpass';lp.frequency.value=P.cut*(.7+.6*k.M.bright);lp.Q.value=.5;
 const mix=imGn(ctx,1);x.connect(bp);bp.connect(mix);x.connect(lp);lp.connect(mix);
 if(o.f0)x.frequency.setValueAtTime(mtof(o.f0),t),x.frequency.exponentialRampToValueAtTime(f,t+.09);
 mix.connect(g);imEnv(g,t,a,v*P.gain,d,.35);imVib(ctx,t,end,5,8,.35,[x]);k.route(g,o.pan||.15,o.rv??.65,o.dl??.1);x.start(t);x.stop(end)}
const FORM={a:[800,1150,2900],o:[450,800,2830],u:[325,700,2700],e:[400,1700,2600]};
function imPart(k,t,f,v,o,list,tc,pan=0,rv=.6,dl=0){ // somme de partiels sinus qui s'éteignent : [rapport, gain, durée relative]
 const ctx=k.bus.ctx,g=imGn(ctx),d=o.d||2.5,end=t+tc*d*7;let n=0;
 for(const [r,gn,dr] of list){const x=imOsc(ctx,'sine',f*r,r>1?((n++)%2?3:-3):0),h=imGn(ctx);imPerc(h,t,gn,tc*d*dr);x.connect(h);h.connect(g);x.start(t);x.stop(end)}
 g.gain.value=v;k.route(g,pan,rv,dl)}

const IMV={
 cordes:(k,t,m,v,o)=>imBow(k,t,m,v,o,{cut:1700,det:[-9,0,8],a:.9,r:1.3,vib:5.2,gain:.9}),
 violoncelle:(k,t,m,v,o)=>imBow(k,t,m,v,o,{cut:1200,det:[-5,6],a:.35,r:.8,vib:5,gain:1}),
 cbarco:(k,t,m,v,o)=>imBow(k,t,m,v,o,{cut:480,det:[-4,4],a:.6,r:.9,vib:4.5,gain:1.1}),
 choeur:(k,t,m,v,o)=>{const ctx=k.bus.ctx,d=o.d||2,a=o.a??.9,f=mtof(m),vow=FORM[o.vow||(k.M.bright>.55?'a':k.M.bright<.3?'u':'o')],g=imGn(ctx),end=t+Math.max(a,d)+1.2;
  const xs=[-7,7].map(dt=>imOsc(ctx,'sawtooth',f,dt)),mix=imGn(ctx,1);
  vow.forEach((fq,i)=>{const b=ctx.createBiquadFilter();b.type='bandpass';b.frequency.value=fq;b.Q.value=7;const h=imGn(ctx,[1,.55,.2][i]);xs.forEach(x=>x.connect(b));b.connect(h);h.connect(mix)});
  mix.connect(g);imEnv(g,t,a,v*.8,d,1.1);imVib(ctx,t,end,5.4,12,a*.7,xs);k.route(g,o.pan||0,o.rv??.75,o.dl??0);xs.forEach(x=>{x.start(t);x.stop(end)})},
 flute:(k,t,m,v,o)=>{const ctx=k.bus.ctx,d=o.d||1,a=o.a??.07,f=mtof(m),g=imGn(ctx),end=t+Math.max(a,d)+.5,x=imOsc(ctx,'sine',f),y=imOsc(ctx,'triangle',f*2),yg=imGn(ctx,.12+.2*k.M.bright);
  if(o.f0)x.frequency.setValueAtTime(mtof(o.f0),t),x.frequency.exponentialRampToValueAtTime(f,t+.09);
  x.connect(g);y.connect(yg);yg.connect(g);imEnv(g,t,a,v*.95,d,.3);imVib(ctx,t,end,5,9,.3,[x,y]);imNoise(k,t,Math.min(end,t+d+.2),'bandpass',f*2,2.5,v*.28,.5,.1);
  k.route(g,o.pan||.15,o.rv??.65,o.dl??.12);x.start(t);y.start(t);x.stop(end);y.stop(end)},
 hautbois:(k,t,m,v,o)=>imReed(k,t,m,v,o,{type:'sawtooth',f1:1350,q:2.2,cut:3200,a:.06,gain:.55}),
 coranglais:(k,t,m,v,o)=>imReed(k,t,m,v,o,{type:'sawtooth',f1:850,q:2,cut:2000,a:.09,gain:.65}),
 clarinette:(k,t,m,v,o)=>imReed(k,t,m,v,o,{type:'square',f1:1100,q:.8,cut:1800,a:.07,gain:.45}),
 cor:(k,t,m,v,o)=>{const ctx=k.bus.ctx,d=o.d||2,a=o.a??.5,f=mtof(m),g=imGn(ctx),lp=ctx.createBiquadFilter(),end=t+Math.max(a,d)+1,cut=(700+k.M.bright*900)*(.6+.5*(v/.06));
  lp.type='lowpass';lp.Q.value=1.2;lp.frequency.setValueAtTime(cut*.35,t);lp.frequency.linearRampToValueAtTime(cut,t+a);lp.frequency.linearRampToValueAtTime(cut*.6,t+Math.max(a,d));
  const xs=[-5,5].map(dt=>imOsc(ctx,'sawtooth',f,dt));xs.forEach(x=>x.connect(lp));lp.connect(g);imEnv(g,t,a,v*.85,d,.9);k.route(g,o.pan||-.2,o.rv??.7,0);xs.forEach(x=>{x.start(t);x.stop(end)})},
 harpe:(k,t,m,v,o)=>{const f=mtof(m),d=o.d||2.4;
  if(o.harm)return imPart(k,t,f*2,v*.7,{d:d*.8},[[1,1,.5],[2,.25,.15],[3,.08,.08]],.35,o.pan||0,o.rv??.75,o.dl??.15);
  const tc=d*(.42-Math.min(.2,(m-40)*.003));imPart(k,t,f,v,{d:1},[[1,1,tc],[2,.45,tc*.55],[3,.2,tc*.3],[4,.1,tc*.2]],1,o.pan||0,o.rv??.55,o.dl??.1);
  imNoise(k,t,t+.03,'bandpass',2600,1.2,v*.25,.2,o.pan||0)},
 celesta:(k,t,m,v,o)=>imPart(k,t,mtof(m),v,{d:o.d||2},[[1,1,.35],[4,.22,.12],[6.3,.06,.06]],1,o.pan||0,o.rv??.7,o.dl??.15),
 crotales:(k,t,m,v,o)=>imPart(k,t,mtof(m),v*.7,{d:o.d||3},[[1,1,.55],[2.76,.5,.3],[5.4,.28,.16],[8.93,.12,.08]],1,o.pan||0,o.rv??.8,o.dl??.2),
 cloches:(k,t,m,v,o)=>imPart(k,t,mtof(m),v*.8,{d:o.d||5},[[.5,.8,.8],[1,1,.6],[1.2,.7,.45],[2,.45,.3],[2.5,.3,.2]],1,o.pan||0,o.rv??.8,0),
 gong:(k,t,m,v,o)=>imPart(k,t,mtof(m),v,{d:o.d||5},[[1,1,.9],[1.47,.5,.6],[2.09,.35,.4],[2.56,.22,.3]],1,o.pan||0,o.rv??.85,0),
 orgue:(k,t,m,v,o)=>{const ctx=k.bus.ctx,d=o.d||2,a=o.a??.35,f=mtof(m),g=imGn(ctx),end=t+Math.max(a,d)+.6,mix=imGn(ctx,1);
  [[1,1],[2,.5],[3,.28],[4,.16],[.5,.4]].forEach(([r,gn])=>{const x=imOsc(ctx,'sine',f*r),h=imGn(ctx,gn*(r>2?.6+k.M.bright*.6:1));x.connect(h);h.connect(mix);x.start(t);x.stop(end)});
  mix.connect(g);imEnv(g,t,a,v*.45,d,.5);k.route(g,o.pan||0,o.rv??.75,0)},
 ondes:(k,t,m,v,o)=>{const ctx=k.bus.ctx,d=o.d||2,a=o.a??.4,f=mtof(m),g=imGn(ctx),end=t+Math.max(a,d)+.8,x=imOsc(ctx,'sine',f),y=imOsc(ctx,'triangle',f,6),yg=imGn(ctx,.25);
  if(o.f0)x.frequency.setValueAtTime(mtof(o.f0),t),x.frequency.exponentialRampToValueAtTime(f,t+.35),y.frequency.setValueAtTime(mtof(o.f0),t),y.frequency.exponentialRampToValueAtTime(f,t+.35);
  x.connect(g);y.connect(yg);yg.connect(g);imEnv(g,t,a,v*.8,d,.7);imVib(ctx,t,end,5.8,14,.4,[x,y]);k.route(g,o.pan||.2,o.rv??.85,o.dl??.2);x.start(t);y.start(t);x.stop(end);y.stop(end)},
 piano:(k,t,m,v,o)=>{const f=mtof(m),tc=Math.max(.3,1.4-(m-40)*.016)*(o.d?Math.min(1.2,o.d/2):1);
  imPart(k,t,f,v,{d:1},[[1,1,tc],[2,.4,tc*.6],[3,.18,tc*.35],[4,.08,tc*.2]],1,o.pan||0,o.rv??.55,o.dl??.1);imNoise(k,t,t+.025,'lowpass',1800,.7,v*.15,.3,o.pan||0)},
};
IMV.alto=IMV.cordes;IMV.clarsach=IMV.harpe;IMV.pianoF=IMV.piano;IMV.glock=IMV.celesta;IMV.ondes_=IMV.ondes;
IMV.basson=(k,t,m,v,o)=>imReed(k,t,m,v,o,{type:'sawtooth',f1:520,q:1.5,cut:900,a:.09,gain:.7});
IMV.flalto=IMV.flute;
IMV.boite=(k,t,m,v,o)=>imPart(k,t,mtof(m),v,{d:o.d||1.4},[[1,1,.2],[3,.28,.07],[5.2,.07,.04]],1,o.pan||0,o.rv??.6,o.dl??.2);
IMV.vibra=(k,t,m,v,o)=>imPart(k,t,mtof(m),v,{d:o.d||2.5},[[1,1,.5],[4,.25,.1],[10,.05,.05]],1,o.pan||0,o.rv??.65,o.dl??.15);
IMV.bol=(k,t,m,v,o)=>imPart(k,t,mtof(m),v*.9,{d:o.d||6},[[1,1,1],[2.71,.45,.65],[5.4,.2,.35],[1.003,.7,1]],1,o.pan||0,o.rv??.8,0);
IMV.gender=(k,t,m,v,o)=>imPart(k,t,mtof(m),v,{d:o.d||3},[[1,1,.55],[1.006,.8,.55],[2.76,.28,.25],[5.4,.1,.12]],1,o.pan||0,o.rv??.6,o.dl??.12);
IMV.verre=(k,t,m,v,o)=>{const ctx=k.bus.ctx,d=o.d||3,a=o.a??1.2,f=mtof(m),g=imGn(ctx),end=t+Math.max(a,d)+1.5,mix=imGn(ctx,1);
 [[1,1],[2,.35],[3,.12]].forEach(([r,gn],i)=>{const x=imOsc(ctx,'sine',f*r,i?4:0),h=imGn(ctx,gn);x.connect(h);h.connect(mix);x.start(t);x.stop(end)});
 mix.connect(g);imEnv(g,t,a,v*.7,d,1.3);k.route(g,o.pan||0,o.rv??.85,0)};

// ---------------------------------------------------------------------------------
// Matériau : gammes, registres, transformations du motif
// ---------------------------------------------------------------------------------
const MD=(G&&G.MODEN)||{wt:[0,2,4,6,8,10],pmaj:[0,2,4,7,9],pmin:[0,3,5,7,10],lyd:[0,2,4,6,7,9,11],ion:[0,2,4,5,7,9,11],dor:[0,2,3,5,7,9,10],mix:[0,2,4,5,7,9,10],aeo:[0,2,3,5,7,8,10],hexA:[0,2,4,5,7,9],hexB:[0,2,3,5,7,10]};
const BASE={str:12,cor:0,cb:-24,harp:12,fl:24,cel:36,gong:-12};          // décalage d'octave de chaque rôle (en demi-tons, autour de la tonique)
const RNG={str:[46,86],cor:[38,70],cb:[26,50],harp:[48,100],fl:[65,98],cel:[72,108],gong:[30,60]};
const fold=r=>{while(r>6)r-=12;while(r<-5)r+=12;return r};
const lerp=(a,b,t)=>a+(b-a)*t;
const dgm=(sc,key,d)=>{const n=sc.length;return key+12*Math.floor(d/n)+sc[((d%n)+n)%n]};
const parseMot=s=>s.split(' ').map(t=>{const [d,l]=t.split(':');return {d:d=='r'?null:+d,l:+(l||1)}});
const cp=n=>({d:n.d,l:n.l});
const XF={
 orig:m=>m.map(cp),
 transp:(m,k)=>{const s=k.pick([2,-2,3,-1,4,1]);return m.map(n=>({d:n.d==null?null:n.d+s,l:n.l}))},
 inv:m=>{const f=m.find(n=>n.d!=null);if(!f)return m.map(cp);return m.map(n=>({d:n.d==null?null:2*f.d-n.d,l:n.l}))},
 aug:m=>m.map(n=>({d:n.d,l:n.l*1.8})),
 frag:(m,k)=>{const h=Math.max(2,Math.ceil(m.length/2));return (k.chance(.5)?m.slice(0,h):m.slice(-h)).map(cp)},
 retro:m=>m.map(cp).reverse(),
 orn:(m,k,st)=>{const lv=Math.min(3,1+st.ret),o=[];            // plus il y a eu de retours, plus le thème est orné
  for(const n of m){if(n.d!=null&&n.l>=1.5&&k.chance(.3+.2*lv)){o.push({d:n.d+1,l:.25},{d:n.d,l:.25},{d:n.d-1,l:.25},{d:n.d,l:n.l-.75});
    if(lv>1&&k.chance(.4))o.splice(o.length-4,0,{d:n.d+2,l:.25})}else o.push(cp(n))}return o}};
const XK=['transp','inv','aug','frag','orn','retro','orn','transp'];

// ---------------------------------------------------------------------------------
// Lois d'accords : chaque pièce a la sienne. Une loi rend les notes de l'accord en demi-tons au-dessus de la tonique.
// ---------------------------------------------------------------------------------
const TN={P:{0:(r)=>[r,1],1:(r)=>[r,0]},                                   // Tonnetz : [racine, mineur?]
         L:{0:(r)=>[(r+4)%12,1],1:(r)=>[(r+8)%12,0]},
         R:{0:(r)=>[(r+9)%12,1],1:(r)=>[(r+3)%12,0]}};
const LAW={
 plane(k,st,x){st.r=fold(st.r+k.pick(x.mv));return k.pick(x.sh).map(i=>st.r+i)},                      // même forme, déplacée en bloc
 pool(k,st,x){let r;do{r=k.pick(x.pool)}while(r===st.r&&x.pool.length>1);st.r=r;return k.pick(x.sh).map(i=>r+i)},
 tonn(k,st,x){const T=st.tn||(st.tn={r:0,m:0});const ops=x.tw||['P','L','R'];
  for(let j=k.chance(.25)?2:1;j>0;j--){const [r,m]=TN[k.pick(ops)][T.m](T.r);T.r=r;T.m=m}
  st.r=fold(T.r);return (T.m?[0,3,7]:[0,4,7]).concat(k.pick(x.add)).map(i=>st.r+i)},
 modal(k,st,x){const sc=MD[x.mode],n=sc.length;st.d=Math.max(-4,Math.min(6,st.d+k.pick(x.mv)));
  const off=dd=>12*Math.floor(dd/n)+sc[((dd%n)+n)%n];st.r=off(st.d);return x.th.map(j=>off(st.d+j))}};
const uniq=a=>[...new Set(a)].sort((p,q)=>p-q);

// ---------------------------------------------------------------------------------
// Les 10 pièces. Q(nom, tempo, tonique, mode, forme, palette, réglages propres)
// Réglages : law (loi d'accords), hr (longueurs de phrase en temps), cols (modes de sombre à clair), mot (motif degré:temps),
// rel (relais d'orchestre : [rôle, temps, geste, vélocité, {imin: seuil d'intensité…}]), loops (cycles de longueurs inégales).
// ---------------------------------------------------------------------------------
const PIECES=[
 Q('NUAGES',58,50,'wt','BRUME 8 hb e2|NUAGES 24 hbml e5|ECLAIRCIE 16 hbmlt e8 t2|DISSOLUTION 12 hb e3|@1','str:cordes/choeur cor:cor/basson cb:cbarco/violoncelle harp:harpe/celesta fl:flute/clarinette cel:celesta/crotales',
  {law:'plane',mv:[2,-2,4,-4,1,-1,6],sh:[[0,4,8,14,18],[0,2,6,10,14],[0,4,10,14],[0,6,8,14,16]],dis:3,hr:[7,9,11,8,13],ferm:.2,rub:.3,wave:26,cols:['wt','wt','hexA'],
   mot:'0:2 2:1.5 1:1 -1:3.5',pm:.5,mi:.25,mb:3,ret:5,
   rel:[['str',0,'chord',.08,{mute:1,a:2.4,sp:.5,tail:2}],['cb',.5,'bass',.06,{a:2,tail:1.5,p:.55}],['cor',2,'top',.05,{imin:.45,a:1.4}],
        ['harp',-3.5,'harm',.07,{imin:.3,p:.7}],['cel',-2,'bell',.05,{imin:.55}],['str',-3,'chord',.05,{imin:.7,pont:1,a:.3,sp:.1,d:2.5}]]}),
 Q('LA MER',66,52,'lyd','AUBE 8 hb e2|VAGUES 24 hbmlt e6|MIDI 16 dhbmlt e9|REFLUX 16 hbml e4|NUIT 8 hb e2|@1','str:cordes cb:violoncelle/cbarco harp:harpe fl:flute/hautbois cor:cor cel:celesta/crotales gong:gong',
  {law:'plane',mv:[2,-2,3,-3,5,-5,1,-1],sh:[[0,4,7,11,14],[0,4,7,14,16],[0,7,11,14,18]],hr:[8,10,6,12],wave:38,rub:.25,cols:['pmaj','lyd','ion'],
   mot:'0:1 2:1 4:1.5 2:2.5',pm:.7,mi:.2,mb:1.5,ret:4,dbl:1,
   rel:[['str',0,'chord',.08,{a:1.2,sp:.2,tail:1.5}],['cb',0,'bass',.07,{a:.8}],['harp',1,'arp',.06,{imin:.35,r:.5,dir:'wave'}],['harp',2,'rain',.05,{imin:.6}],
        ['cor',2,'chord',.045,{imin:.65,a:1.5,sp:.4,d:6}],['gong',0,'gong',.05,{imin:.85,p:.6}],['cel',3,'bell',.04,{imin:.7}],['harp',-1.5,'gliss',.05,{imin:.8,p:.35,dir:'down'}]]}),
 Q('PAVANE',54,53,'lyd','PAVANE 16 hbl e4|DANSE 16 hbml e6|SOUVENIR 16 hbmlt e8 t-2|PAVANE 8 hb e3|@0','str:cordes cb:cbarco/violoncelle cor:cor/basson harp:harpe/clarsach fl:coranglais/hautbois cel:celesta',
  {law:'modal',mode:'lyd',th:[0,2,4,6,8],mv:[1,-1,2,-2,3,-3,4,-4],hr:[6,6,12,6,6],ferm:.1,rub:.15,wave:32,cols:['dor','lyd','lyd'],
   mot:'0:2 2:1 1:1 3:2 2:2 0:4',pm:.9,mi:0,mb:0,ret:3,
   rel:[['str',0,'chord',.07,{a:.8,sp:.25,tail:1}],['cb',0,'bass',.06,{a:.6}],['cor',0,'top',.05,{imin:.3,a:1}],['harp',3,'arp',.05,{imin:.4,r:1,rf:.7,dir:'up'}],['cel',-2,'bell',.04,{imin:.6}]]}),
 Q('FAUNE',60,50,'wt','FLUTE 8 l e3|SIESTE 24 hbml e6|REVE 16 hbmlt e8 t-1|MIDI 8 hl e4|@1','str:cordes cb:cbarco cor:cor harp:harpe fl:flute cel:crotales/celesta',
  {law:'plane',mv:[1,-1,2,-2,3,-3,5],sh:[[0,4,10,14],[0,4,8,14],[0,6,10,16]],hr:[9,12,8,14],free:1,fr:.6,rub:.35,ferm:.25,wave:30,cols:['wt','hexA','wt','hexB'],
   mot:'0:2.5 1:.5 2:.5 3:3.5 1:2 -1:1.5',pm:1,mi:0,mb:0,ret:4,
   rel:[['str',-5,'chord',.06,{a:1.2,sp:.3,tail:2}],['cb',-5,'bass',.05,{a:1}],['cor',-3,'top',.045,{imin:.4,a:1}],['harp',-2.5,'harm',.06,{p:.8}],['cel',-2,'bell',.04,{imin:.55}]]}),
 Q('JARDINS',70,55,'pmaj','PLUIE 8 m e2|JARDIN 24 hbml e5|SOLEIL 16 hbmlt e8 t5|FONTAINE 16 hmt e5|@1','str:choeur/cordes cb:violoncelle cor:clarinette/basson harp:piano/harpe fl:flute/clarinette cel:celesta/boite',
  {law:'pool',pool:[0,2,4,7,9,-3,-5],sh:[[0,5,10,14],[0,7,14,19],[0,2,7,14],[0,5,9,14]],hr:[8,10,12,9],wave:30,cols:['pmaj','pmaj','lyd'],
   loops:[['harp',23,[0,2,4,null,3,1,null],.045,0,0],['harp',29,[4,null,2,5,null],.04,1,.25],['cel',31,[7,5,null,4,9,null,6,null],.035,0,.4],['cel',37,[null,2,null,7],.03,1,.55]],
   mot:'4:1 2:1 0:2 1:1 2:3',pm:.5,mi:.3,mb:2,ret:5,
   rel:[['str',0,'chord',.05,{imin:.2,a:1.5,sp:.3,tail:1}],['cor',1,'chord',.045,{imin:.35,a:1,sp:.3}],['cb',0,'bass',.05,{p:.5}],['fl',3,'top',.04,{imin:.6}]]}),
 Q('ONDINE',76,52,'lyd','EAU 8 mt e3|ONDINE 24 hbmlt e6|PROFOND 16 hbl e4 t-3|CASCADE 16 hbmlt e9|@1','str:cordes/choeur cb:violoncelle/cbarco cor:clarinette harp:harpe/celesta fl:ondes/flute cel:boite/celesta',
  {law:'tonn',tw:['P','L','R','L','R'],add:[[14],[14,21],[9,14],[11,14]],hr:[8,12,10,6],wave:20,cols:['lyd','pmaj','lyd'],
   mot:'4:.5 5:.5 4:1 2:1 0:3',pm:.5,mi:.3,mb:3,ret:5,
   rel:[['str',0,'chord',.05,{a:1.8,sp:.3,tail:1}],['cb',0,'bass',.05],['harp',.5,'arp',.055,{imin:.15,r:.55,rf:.7,dir:'wave',nd:1.4}],['cel',2,'arp',.035,{imin:.5,r:.4,rf:.7,oct:1,dir:'down',nd:1.2}],
        ['harp',3,'rain',.05,{imin:.65}],['harp',-1,'gliss',.05,{imin:.5,p:.4}]]}),
 Q('CATHEDRALE',52,48,'ion','CLOCHES 8 bt e4|NEF 16 hbt e6|ORGUE 24 hbmlt e8|VOUTES 16 hbltm e9 t2|SILENCE 8 bt e2|@1','str:orgue/choeur cb:orgue/cbarco cor:basson/cor harp:piano cel:cloches fl:hautbois/cor gong:gong',
  {law:'plane',mv:[7,-7,5,-5,2,-2,4,-4],sh:[[0,7,14,19],[0,7,12,19,24],[0,7,14,16,21]],pedal:0,regs:1,hr:[8,12,16],ferm:.3,rub:.2,wave:34,cols:['ion','pmaj'],
   mot:'0:3 4:1 3:1 2:3 4:4',pm:.5,mi:.25,mb:1,ret:4,
   rel:[['str',0,'chord',.06,{reg:1,a:.6,sp:0,tail:2}],['cb',0,'bass',.07],['cel',0,'bell',.05,{p:.85,n:1,nI:1}],['cor',2,'chord',.05,{imin:.3,a:1,sp:.3}],
        ['gong',0,'gong',.05,{imin:.75,p:.5}],['harp',3,'arp',.04,{imin:.6,r:1.5,dir:'up'}]]}),
 Q('PAYSAGE',64,52,'lyd','MATIN 8 hl e3|CHAMPS 24 hbmlt e6|RIVIERE 16 hbml e5 t2|COLLINE 16 hbmlt e8|@1','str:cordes/choeur cb:violoncelle cor:cor/basson harp:harpe/piano fl:hautbois/flute cel:celesta/glock',
  {law:'tonn',add:[[14],[11,14],[9],[14,21]],hr:[8,6,10,12],pl:4,wave:36,cols:['lyd','ion','pmaj'],mot:'0:1.5 2:.5 4:2 3:1 2:3',pm:.7,mi:.15,mb:1,ret:4,
   rels:[
    [['str',0,'chord',.07,{a:1,sp:.2,tail:1.5}],['cb',0,'bass',.06],['cor',2,'top',.05,{imin:.3,a:1}],['harp',3,'arp',.04,{imin:.5,r:.75,dir:'up'}]],
    [['cor',0,'chord',.05,{a:.8,sp:.3,tail:1}],['harp',.5,'arp',.055,{imin:.1,r:.5,dir:'wave'}],['str',2,'chord',.05,{imin:.4,pont:1,a:1}],['cel',-2,'bell',.04,{imin:.5}]],
    [['harp',0,'chord',.06,{sp:.12,d:6}],['str',1,'chord',.04,{mute:1,a:2,sp:.4,imin:.2}],['cel',2,'rain',.04,{imin:.3}],['cb',0,'bass',.05,{p:.6}]]]}),
 Q('NEIGE',50,48,'wt','FLOCONS 8 th e3|SILENCE 16 hbt e3|GIVRE 16 hbmt e5|DANSE 16 hbmlt e7 t3|SILENCE 8 t e1|@1','str:cordes/verre cb:cbarco harp:harpe/celesta cel:celesta/crotales/boite fl:flute',
  {law:'plane',mv:[2,-2,4,-4,6],sh:[[0,4,8,14],[0,2,6,10],[0,6,10]],hr:[10,13,17,11],hush:.2,rub:.4,ferm:.3,wave:28,cols:['wt','hexA'],
   mot:'4:1 2:2 3:1 0:5',pm:.35,mi:.2,mb:4,ret:6,
   rel:[['cel',0,'bell',.05,{n:2,nI:5,tail:4,nd:4}],['str',2,'chord',.035,{mute:1,a:3,sp:.8,imin:.08,p:.85}],['harp',-4,'harm',.05,{p:.45}],['cel',-3,'rain',.04,{imin:.6,n:1,nI:3}]]}),
 Q('ESTAMPES',68,50,'pmaj','PAGODES 8 mt e3|ESTAMPE 24 hbmlt e6|GONGS 16 dbmt e7|RIZIERE 16 hbmlt e8 t2|@1','str:cordes cb:cbarco harp:harpe cel:crotales/gender/bol fl:flute gong:gong',
  {law:'pool',pool:[0,2,4,7,9,5,-3],sh:[[0,5,10],[0,7,14],[0,2,7,9]],hr:[8,10,12,7],wave:30,cols:['pmaj','pmaj','hexA'],
   loops:[['cel',11,[0,2,4,2,5,null,3],.04,1,.1],['cel',13,[4,null,2,7,null],.035,1,.2],['harp',17,[0,null,null,3,null],.04,0,0],['gong',32,[0,null,null,null,-3,null],.05,-1,0]],
   mot:'4:1 5:1 4:.5 2:.5 0:3',pm:.5,mi:.25,mb:2,ret:5,
   rel:[['str',0,'chord',.05,{imin:.25,a:.6,sp:.2,tail:1}],['cb',0,'bass',.05,{p:.5}],['gong',0,'gong',.05,{imin:.3,p:.6}],['harp',1,'rain',.045,{imin:.5,n:2}]]}),
];

// ---------------------------------------------------------------------------------
// Ordonnancement : tout est planifié par phrase (5 à 17 temps, jamais calée sur la mesure), dans une file d'événements.
// ---------------------------------------------------------------------------------
function at(k,st,b,Lb,fn){const x=k.P.x,s=b*k.div,si=Math.round(s),rub=(x.rub??.2)*st.beat*Math.pow(Math.max(0,b)/Lb,3); // ritenuto : l'écart croît vers la fin de phrase
 st.q.push({n:st.n+si,dt:(s-si)*k.sd+rub+(k.rnd()-.5)*.014,f:fn})}
const intens=(k,st)=>{const M=k.M,W=.5+.5*Math.sin(st.phz+k.bar/st.per*6.2832);st.W=W;
 return cl((M.energy+.2*M.dance)*(.38+.75*W)+st.bump,0,1)};
function dyn(I){return .55+.6*I}

function entry(k,st,e,Lb,I){
 const [role,b0,kind,v,o={}]=e,x=k.P.x;
 if(I<(o.imin??0)||I>(o.imax??9)||(o.p!=null&&!k.chance(o.p)))return;
 const bt=st.beat,b=b0<0?Math.max(0,Lb+b0):b0,d=(o.d??Math.max(1,Lb-b+(o.tail??1)))*bt,oct=12*(o.oct||0)+(o.reg?st.reg:0);
 const rg=RNG[role],base=k.key+BASE[role]+oct,ch=st.ch,vv=v*dyn(I),a=o.a!=null?o.a*bt:undefined;
 const fit=arr=>{let lo=Math.min(...arr),hi=Math.max(...arr);while(lo<rg[0]){arr=arr.map(y=>y+12);lo+=12;hi+=12}while(hi>rg[1]&&lo-12>=rg[0]){arr=arr.map(y=>y-12);lo-=12;hi-=12}return arr};
 const one=m=>{while(m<rg[0])m+=12;while(m>rg[1])m-=12;return m};
 const P=(bb,m,vel,oo)=>at(k,st,bb,Lb,(kk,t)=>kk.note(role,t,m,vel,oo));
 switch(kind){
 case 'chord':{const nt=fit(ch.map(c=>base+c)),sp=o.sp??.15;
  nt.forEach((m,i)=>P(b+i*sp,m,vv*(i?.85:1),{d:Math.max(.5,d-i*sp*bt),a,pan:(i/Math.max(1,nt.length-1)-.5)*.6,mute:o.mute,pont:o.pont,vow:o.vow,nr:i>0}));break}
 case 'top':{const nt=fit(ch.map(c=>base+c));P(b,nt[nt.length-1],vv,{d,a,mute:o.mute,pan:o.pan});break}
 case 'bass':{const m=one(k.key+BASE.cb+oct+(x.pedal!=null?x.pedal:ch[0]));P(b,m,vv,{d,a,pan:-.1});break}
 case 'gong':{P(b,one(k.key+BASE.gong+oct+ch[0]),vv,{d:Math.max(d,4*bt)});break}
 case 'arp':{const set=fit(ch.map(c=>base+c)),pool=set.concat(set.map(m=>m+12)),r0=o.r??.5,r=lerp(r0,r0*(o.rf??.5),I),end=b+(o.dd??(Lb-b)),L=pool.length*2-2;
  let i=0,bb=b;while(bb<end&&i<48){let j=o.dir=='wave'?(i%L<pool.length?i%L:L-i%L):o.dir=='down'?pool.length-1-(i%pool.length):i%pool.length;
   P(bb,pool[j],vv*(.75+.25*k.rnd()),{d:(o.nd??2)*bt,pan:(k.rnd()-.5)*.8});bb+=r*(.9+.2*k.rnd());i++}break}
 case 'rain':{const n=(o.n??3)+Math.floor(I*(o.nI??4)),set=fit(ch.map(c=>base+c));
  for(let i=0;i<n;i++){const bb=b+k.rnd()*Math.max(.5,Lb-b-.3),m=k.chance(.5)?one(k.pick(set)+12*k.pick([0,1])):one(dgm(st.sc,base,(k.rnd()*st.sc.length*2)|0));
   P(bb,m,vv*(.6+.5*k.rnd()),{d:(o.nd??2.2)*bt,pan:(k.rnd()-.5)*1.2})}break}
 case 'harm':{const set=fit(ch.map(c=>base+c)),n=2+(I>.5?1:0);for(let i=0;i<n;i++)P(b+i*(o.sp??.7),k.pick(set),vv,{d:3*bt,harm:true,pan:(k.rnd()-.5)*.8});break}
 case 'bell':{const n=(o.n??1)+Math.floor(I*(o.nI??1.5)),set=fit(ch.map(c=>base+c));
  for(let i=0;i<n;i++)P(b+k.rnd()*Math.max(.5,Lb-b-.5),one(k.pick(set)+12*k.pick([0,1])),vv*(.7+.4*k.rnd()),{d:(o.nd??3)*bt,pan:(k.rnd()-.5)*1.2});break}
 case 'gliss':{const dir=o.dir=='down'?-1:1,m0=base+ch[0],N=o.n??13;
  for(let i=0;i<N;i++){const dd=dir>0?i:N-1-i;P(b+i*.09,one(dgm(st.sc,m0,dd)),vv*(.5+.4*i/N),{d:2*bt,pan:-.5+i/N})}break}
 }}

function motif(k,st,x,Lb,I){
 const retDue=st.mc%(x.ret||5)==0;let seq;
 if(k.hold&&st.last)seq=st.last.map(cp);
 else{ if(retDue||!st.mot.length)seq=XF.orig(st.mot);
  else{const f=k.pick(XK);seq=XF[f](st.mot,k,st);if(k.chance(.25)){const g=k.pick(XK);if(g!=f)seq=XF[g](seq,k,st)}}
  if(retDue&&st.mc>0)st.ret++;st.last=seq.map(cp)}
 st.mc++;
 const lim=x.free?Lb*(x.fr||.6):Lb+1.5,v=(.07+.035*I)*(retDue?1.15:1),bt=st.beat;let b=x.mb||0,pm=null,ld=0;
 const play=(dd,l,bb)=>{let m=dgm(st.sc,k.key+BASE.fl,dd);while(m<RNG.fl[0])m+=12;while(m>RNG.fl[1])m-=12;const f0=pm!=null&&Math.abs(m-pm)<=3&&k.chance(.25)?pm:0,dur=Math.max(.3,Math.min(l,lim+2-bb))*bt*.96;
  at(k,st,bb,Lb,(kk,t)=>kk.note('fl',t,m,v,{d:dur,f0,pan:.15}));
  if(retDue&&x.dbl&&k.chance(.7))at(k,st,bb,Lb,(kk,t)=>kk.note('cel',t,m+12,v*.55,{d:dur,pan:-.2}));pm=m;ld=dd};
 for(const n of seq){if(b>=lim)break;if(n.d!=null)play(n.d,n.l,b);b+=n.l}
 if(x.free){let dd=seq.length?ld:4;while(b<lim){dd=cl(dd+k.pick([-1,-1,1,1,2,-2,0,3]),-3,9);const l=k.pick([.5,.5,1,1.5,.75,2]);if(k.chance(.12)){b+=l;continue}play(dd,l,b);b+=l}}
 return retDue}

function phrase(k,st){
 const x=k.P.x,bt=k.sd*k.div,I=intens(k,st);st.I=I;st.beat=bt;st.bump*=.5;
 let Lb=k.pick(x.hr);if(k.chance(x.ferm??.15))Lb*=1.4;Lb=Math.round(Lb*2)/2;
 st.next=st.n+Math.round(Lb*k.div);
 // couleur : un fil qui dérive (sombre → clair), poussé par la lumière
 if(!k.hold){st.cd=cl(st.cd+k.pick([-1,0,0,1])*(x.cs??.6),0,x.cols.length-1);
  if(x.pl&&st.pc>0&&st.pc%x.pl==0){st.place++;if(st.tn)st.tn.r=(st.tn.r+k.pick([5,-5,2,-2,7]))%12}}
 const ci=Math.round(cl(st.cd+(k.M.bright-.5)*(x.cols.length-1)*.8,0,x.cols.length-1));st.sc=MD[x.cols[ci]]||MD.lyd;
 // accord
 if(!(k.hold&&st.ch)){
  if(x.dis&&st.base&&st.cnt<x.dis-1){st.cnt++;st.ch=st.base.slice(0,Math.max(2,st.base.length-st.cnt))}
  else{st.cnt=0;st.base=uniq(LAW[x.law](k,st,x));st.ch=st.base.slice()}}
 st.reg=x.regs?(I>.85?24:I>.6?12:0):0;
 st.pc++;
 if(k.chance(x.hush||0)&&!k.hold){return}                          // phrase de silence : l'accord est passé, rien ne sonne
 const rels=x.rels?x.rels[st.place%x.rels.length]:x.rel;
 for(const e of rels)entry(k,st,e,Lb,I);
 if(x.pm>0&&I>=(x.mi||0)&&(st.mc==0||k.chance(x.pm)||x.free))motif(k,st,x,Lb,I)}

function loops(k,st){const x=k.P.x;if(!x.loops)return;const I=st.I;
 x.loops.forEach((L,j)=>{const [role,len,pat,v,oct,imin]=L;if(I<(imin||0))return;
  if((st.n+st.off[j])%len)return;const i=st.li[j]++,d=pat[i%pat.length];if(d==null)return;
  const rg=RNG[role];let m=dgm(st.sc,k.key+BASE[role]+12*(oct||0),d);while(m<rg[0])m+=12;while(m>rg[1])m-=12;
  k.note(role,k.t+(k.rnd()-.5)*.02,m,v*dyn(I),{d:2.4*st.beat,pan:((j*.37)%1)-.5})})}

G.style({
 id:'IMPRESSION',fam:'AMBIANT',bpm:62,div:4,swing:0,kit:'aucun',lead:'fl',autoFx:false,
 mix:{rv:.78,fb:.15,trim:3,dl:.75},
 transition:{piece:'fondu',style:'fondu'},
 ens:{str:['cordes','choeur'],cor:['cor','basson'],cb:['cbarco','violoncelle'],harp:['harpe','piano','celesta'],fl:['flute','hautbois'],cel:['celesta','crotales'],gong:['gong']},
 layers:{str:'h',cor:'h',cb:'b',harp:'m',fl:'l',cel:'t',gong:'d'},
 prio:{cb:2,fl:2,str:1,cor:1,harp:1,cel:0,gong:0},
 voices:IMV,
 pieces:PIECES,
 init(k,P){const x=P.x,r=k.rnd;
  return {n:0,next:0,q:[],r:0,d:0,cnt:0,base:null,ch:null,tn:null,cd:(x.cols.length-1)/2,place:0,pc:0,mc:0,ret:0,mot:parseMot(x.mot||''),last:null,
   per:(x.wave||26)*(.8+.4*r()),phz:r()*6.28,bump:0,I:.5,W:.5,beat:1,reg:0,sc:MD[x.cols[0]]||MD.lyd,
   off:(x.loops||[]).map(L=>(r()*L[1])|0),li:(x.loops||[]).map(()=>0)}},
 section(k,st){if(k.P.x.loops&&!k.hold)st.off=k.P.x.loops.map((L,j)=>k.chance(.5)?(k.rnd()*L[1])|0:st.off[j])},   // les cycles se décalent
 bar(k,st){st.I=intens(k,st)},
 step(k,st){const n=++st.n;if(n>=st.next)phrase(k,st);
  if(st.q.length){const due=[];let w=0;for(const e of st.q){if(e.n<=n)due.push(e);else st.q[w++]=e}st.q.length=w;for(const e of due)e.f(k,k.t+Math.max(0,e.dt))}
  loops(k,st)},
 vary(k,st,amt){if(st.mot.length&&k.chance(.6)){const i=(k.rnd()*st.mot.length)|0;if(st.mot[i].d!=null)st.mot[i].d+=k.pick([-1,1])}},
 fill(k,st){const I=st.I,pat=k.pick(['up','down']);
  const m0=k.key+BASE.harp+(st.ch?st.ch[0]:0),rg=RNG.harp;
  for(let i=0;i<13;i++){const dd=pat=='up'?i:12-i;let m=dgm(st.sc,m0,dd);while(m>rg[1])m-=12;k.note('harp',k.t+i*.09*st.beat,m,.05*dyn(I)*(.5+.5*i/13),{d:2*st.beat,pan:-.5+i/13})}
  k.note('cel',k.t+1.3*st.beat,k.key+BASE.cel+(st.ch?st.ch[st.ch.length-1]:0),.04,{d:3*st.beat})},
 gesture(k,st,ev){if(ev.type=='stroke'){st.bump=Math.min(.3,st.bump+.15);return true}return false},
});
})();
