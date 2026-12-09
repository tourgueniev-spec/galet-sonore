(function(){
'use strict';
const G=(typeof window!='undefined'?window:globalThis).GALET;
const Q=G.Q;
const bzCl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const bzMtof=m=>440*Math.pow(2,(m-69)/12);
const bzClone=o=>JSON.parse(JSON.stringify(o));
const NV0=16384; // échantillons virtuels par mesure : 4 temps de 4096, comme t>>12

// ---------------------------------------------------------------------------------------------
// Formules brutes : des classiques de la scène (variantes à paramètres a et b).
// ---------------------------------------------------------------------------------------------
const FM={
 sier:(t,a)=>t&t>>a,                                              // le triangle de Sierpinski
 sier2:(t,a,b)=>(t&t>>a)|(t>>b&t>>(b+3)),
 modulo:(t,a,b)=>(t*(t>>a|t>>b))>>(t>>16&3),
 et:(t,a)=>t*((t>>11&t>>8)&a&t>>3),
 deca:(t,a,b)=>(t>>6|t|t>>(t>>16))*b+(t>>11&7),
 porte:(t,a)=>(t*a&t>>7)|(t*3&t>>10),
 cristal:(t,a)=>t*((t>>9|t>>13)&a&t>>6),
 fib:(t,a)=>t*((t>>12|t>>8)&a&t>>4),
 m42:(t,a)=>t*(a&t>>10),                                          // « 42 melody »
 modem:(t,a,b)=>((t*a)&(t>>4))|((t*b)&(t>>6)),
 chaos:(t,a,b)=>(t*(t>>8|t>>9)&a&t>>8)^(t&t>>b|t>>6),
};
// ondes d'entiers : la phase p est un entier, on garde les 8 bits bas
const WV={
 saw:p=>p&255, sq:p=>(p&128)?255:0, pul:p=>(p&255)<64?255:0,
 tri:p=>{p&=255;return p<128?p<<1:(255-p)<<1}, gray:p=>(p^(p>>1))&255,
};
// décalages d'accord (degrés de gamme) pour la basse : 0 tonique, 1 quinte, 2 octave, 3 tierce
const BOFF=[0,4,7,2];

// ---------------------------------------------------------------------------------------------
// Batterie 8 bits : tout est rendu une fois par contexte audio (LFSR 15 bits, triangle et carré, amplitude sur 3 à 5 bits,
// échantillons tenus). Quelques lignes par son sur l'ESP32.
// ---------------------------------------------------------------------------------------------
const BZ_DR=new WeakMap();
function bzDrums(c){
 let D=BZ_DR.get(c); if(D) return D; D={}; BZ_DR.set(c,D); const sr=c.sampleRate;
 let lf=0x4A5B; const nz=()=>{const b=(lf^(lf>>1))&1;lf=(lf>>1)|(b<<14);return(lf&1)*2-1};
 const mk=(dur,fn)=>{const n=(dur*sr)|0,b=c.createBuffer(1,n,sr),d=b.getChannelData(0);fn(d,n);return b};
 const q=(x,b)=>{const l=(1<<b)-1;return Math.round((x*.5+.5)*l)/l*2-1};
 const hold=(d,r)=>{for(let i=0;i<d.length;i++)if(i%r)d[i]=d[i-i%r]};
 D.kick=mk(.24,(d,n)=>{let ph=0;for(let i=0;i<n;i++){const t=i/sr,f=40+160*Math.exp(-t*30);ph+=f/sr;d[i]=q((4*Math.abs(ph%1-.5)-1)*Math.exp(-t*9),5)}hold(d,2)});
 D.snare=mk(.2,(d,n)=>{let ph=0,z=0;for(let i=0;i<n;i++){const t=i/sr;ph+=(190-60*t)/sr;if(i%3==0)z=nz();d[i]=q(((4*Math.abs(ph%1-.5)-1)*.45*Math.exp(-t*28)+z*.7*Math.exp(-t*17)),4)}});
 D.clap=mk(.25,(d,n)=>{let z=0;for(let i=0;i<n;i++){const t=i/sr;if(i%2==0)z=nz();const e=t<.09?Math.exp(-((t%.03))*90):Math.exp(-(t-.09)*22);d[i]=q(z*e,3)}});
 D.hat=mk(.05,(d,n)=>{let z=0;for(let i=0;i<n;i++){if(i%2==0)z=nz();d[i]=q(z*Math.exp(-i/sr*90),2)}});
 D.ohat=mk(.3,(d,n)=>{let z=0;for(let i=0;i<n;i++){if(i%2==0)z=nz();d[i]=q(z*Math.exp(-i/sr*13)*.8,2)}});
 D.shaker=mk(.09,(d,n)=>{let z=0;for(let i=0;i<n;i++){z=nz();d[i]=q(z*Math.exp(-i/sr*50),2)}});
 D.rim=mk(.04,(d,n)=>{for(let i=0;i<n;i++){const t=i/sr;d[i]=q(((t*1600)%1<.5?1:-1)*Math.exp(-t*110),3)}});
 D.tom=mk(.26,(d,n)=>{let ph=0;for(let i=0;i<n;i++){const t=i/sr;ph+=(130*Math.exp(-t*6)+60)/sr;d[i]=q((ph%1<.5?1:-1)*Math.exp(-t*10)*.9,4)}});
 D.perc=mk(.07,(d,n)=>{for(let i=0;i<n;i++){const t=i/sr;d[i]=q(((t*900)%1<.25?1:-1)*Math.exp(-t*45),3)}});
 D.crash=mk(1,(d,n)=>{let z=0;for(let i=0;i<n;i++){if(i%2==0)z=nz();d[i]=q(z*Math.exp(-i/sr*4.5)*.8,3)}});
 return D;
}
const bzPl=(name,g,rate=1)=>(k,t,v,o={})=>{
 const c=k.bus.ctx,D=bzDrums(c),s=c.createBufferSource(),gn=c.createGain(); s.buffer=D[name];
 s.playbackRate.value=o.f?(o.f/130):rate*(o.rate||1); gn.gain.value=v*g; s.connect(gn); k.route(gn,o.pan||0,o.rv??.03,o.dl??0); s.start(t)};
G.DRUMS.bit8={kick:bzPl('kick',1.1),snare:bzPl('snare',.9),clap:bzPl('clap',.8),hat:bzPl('hat',.7),ohat:bzPl('ohat',.6),shaker:bzPl('shaker',.6),
 rim:bzPl('rim',.7),tom:bzPl('tom',.9),perc:bzPl('perc',.7),crash:bzPl('crash',.6)};

// ---------------------------------------------------------------------------------------------
// Voix rendues par mesure. v = Float32Array(NV) (échantillons virtuels), joué tenu m fois, lissé par un passe-bas.
// ---------------------------------------------------------------------------------------------
// événements : [{at (en pas, flottant), n (midi), len (en pas), v}] ; at < len(v)/sl pas.
function vEv(v,ev,o,Rv,sl){
 const g=o.gate??.9,lv=o.lv||15,dec=o.dec??.8;
 for(let e=0;e<ev.length;e++){
  const E=ev[e]; if(E.n<0) continue;
  const i0=Math.round(E.at*sl); if(i0>=v.length) continue;
  let n=Math.round(E.len*sl*g); const nx=ev[e+1];
  if(nx&&!o.poly&&nx.at>E.at) n=Math.min(n,Math.round(nx.at*sl)-i0);
  const w=WV[E.w||o.w]||WV.sq,base=bzMtof(E.n)*256/Rv,vd=o.vib||0,ev1=E.v??1; let acc=0;
  for(let j=0;j<n&&i0+j<v.length;j++){
   acc+=vd?base*(1+vd*Math.sin(j*.0028)*Math.min(1,j/(sl*1.5))):base;
   let a=1-(j/n)*dec; a=Math.round(a*lv)/lv; if(n-j<20) a*=(n-j)/20;
   v[i0+j]+=((w(acc|0)-128)/128)*a*ev1;
  }
 }
}
// sinus et FM à phase sur l'heure réelle (continuité d'une mesure à l'autre) : pièce FLOATBEAT
function vFloat(v,ev,o,k,dps,sl){
 for(const E of ev){
  if(E.n<0) continue; const f=bzMtof(E.n), i0=Math.round(E.at*sl), n=Math.min(Math.round(E.len*sl),v.length-i0), tl=sl*E.len;
  for(let j=0;j<n;j++){
   const tAbs=k.t+(i0+j)*dps, th=2*Math.PI*f*tAbs; let s;
   if(o.fm){ s=Math.sin(th+o.fm*Math.exp(-j/(tl*.35))*Math.sin(th*2)) } else s=Math.sin(th)+.3*Math.sin(th*2.003)+.12*Math.sin(th*3.01);
   const a=o.env=='win'?Math.pow(Math.sin(Math.PI*(i0+j)/v.length),2):o.env=='bell'?Math.exp(-j/(tl*.45))*Math.min(1,j/40):Math.min(1,j/60)*Math.min(1,(n-j)/400);
   v[i0+j]+=s*a*(E.v??1);
  }
 }
}
function vRaw(v,T0,fn,a,b,sc){ for(let i=0;i<v.length;i++){ const t=(T0+i*sc)|0; v[i]=((fn(t,a,b)&255)-128)/128 } }
function bzCrush(v,bits){ const l=Math.pow(2,bits-1); for(let i=0;i<v.length;i++) v[i]=Math.round(v[i]*l)/l }
function bzEmit(k,v,o){
 if(!k.voice(o.prio??1,(v.length/o.NV)*k.spb*k.sd,k.t)) return;
 const c=k.bus.ctx,D=k.spb*k.sd*v.length/o.NV,m=o.m||(o.NV>NV0?2:4),n=v.length,b=c.createBuffer(1,n*m,n*m/D),d=b.getChannelData(0);
 for(let i=0;i<n;i++){const x=v[i];for(let j=0;j<m;j++)d[i*m+j]=x}
 const s=c.createBufferSource(),g=c.createGain(),f=c.createBiquadFilter(); s.buffer=b; f.type='lowpass'; f.frequency.value=o.cut||7000; f.Q.value=o.q||.5;
 g.gain.value=o.g; s.connect(f); f.connect(g); k.route(g,o.pan||0,o.rv??.08,o.dl??0); s.start(k.t); s.stop(k.t+D+.05);
}

// ---------------------------------------------------------------------------------------------
// Mélodies : un pas de la mélodie = une valeur de degré (ou rien).
// ---------------------------------------------------------------------------------------------
function melDeg(k,st,mel,A){
 if(mel.mode=='tab'){ const L=mel.len||mel.tab.length,d=mel.tab[A%L]; return d==null?null:d }
 if(mel.mode=='expr'){
  const h=((A*mel.c)^(A>>2))&7; if(h>=mel.dn) return null;
  const vv=mel.fn=='gate'?((A&mel.a)|(A>>mel.b))&mel.m:mel.fn=='add'?((A*mel.a)+(A>>mel.b))&mel.m:((A*mel.a)^(A>>mel.b))&mel.m;
  return mel.map[vv%mel.map.length]+((vv>>3)&1&&mel.oct2?7:0);
 }
 if(mel.mode=='arp'){ const L=mel.pat.length,d=mel.pat[A%L]; return d==null?null:d }
 return null;
}
function melEvents(k,st,mel,steps,oct,v){
 const ev=[],half=16/steps,A0=st.n*steps;
 for(let i=0;i<steps;i++){
  const d=melDeg(k,st,mel,A0+i); if(d==null) continue;
  ev.push({at:i*half,n:k.deg(d+(mel.follow?k.chord:0),oct),len:half*(mel.len2||1),v});
 }
 return ev;
}

function bzMutate(k,st){
 const x=st.x,kind=k.pick(x.mut),m=st.mel;
 const melMut=(me)=>{
  if(me.mode=='tab'||me.mode=='arp'){ const t=me.tab||me.pat,i=(k.rnd()*t.length)|0;
   t[i]=t[i]==null?k.pick([0,2,4,5]):k.chance(.2)?null:bzCl(t[i]+k.pick([-2,-1,1,2]),-3,11); if(!t.some(z=>z!=null)) t[0]=0 }
  else { const o=x.mel.opts,pk=k.pick(Object.keys(o)); me[pk]=k.pick(o[pk]) }
 };
 switch(kind){
  case 'mel': melMut(m); break;
  case 'mel2': if(st.mel2) melMut(st.mel2); else melMut(m); break;
  case 'bass': { const p=st.bass.pat,i=(k.rnd()*16)|0; if(i>0) p[i]=p[i]<0?k.pick([0,1,3]):k.chance(.35)?-1:k.pick([0,1,2,3]) } break;
  case 'raw': st.rv=(st.rv+1+((k.rnd()*Math.max(1,x.rawVars.length-1))|0))%x.rawVars.length; break;
  case 'wave': m.w=k.pick(x.waves); break;
  case 'crush': st.cr=bzCl(st.cr+k.pick([-1,1]),x.cr0,x.cr1); break;
  case 'rot': { const t=m.tab||m.pat; if(t) t.push(t.shift()) } break;
  case 'len': if(st.mel2&&st.mel2.mode=='tab'){ st.mel2.len=bzCl((st.mel2.len||10)+k.pick([-1,1]),8,13) } break;
  case 'dr': { const i=(k.rnd()*16)|0; if(i%4) st.dr.h[i]=st.dr.h[i]?0:1 } break;
  case 'theme': { const i=(k.rnd()*st.th.length)|0; st.th[i].d=bzCl(st.th[i].d+k.pick([-1,1,2]),-2,9) } break;
 }
 st.log.push(kind);
}
const bzBase=st=>({mel:bzClone(st.mel),mel2:st.mel2?bzClone(st.mel2):null,bass:bzClone(st.bass),th:bzClone(st.th),dr:bzClone(st.dr),rv:st.rv,cr:st.cr});
function bzHome(st){ const h=st.home; st.mel=bzClone(h.mel); st.mel2=h.mel2?bzClone(h.mel2):null; st.bass=bzClone(h.bass); st.th=bzClone(h.th); st.dr=bzClone(h.dr); st.rv=h.rv; st.cr=h.cr; st.log.push('retour') }
const bzPat=s=>Array.from(s.replace(/\s/g,'')).map(c=>c=='x'?1:c=='X'?2:0);

// ---------------------------------------------------------------------------------------------
// Les dix pièces. Q(nom, tempo, tonique MIDI, mode, forme, instruments, réglages x, thème)
// x : raw (formule), ra/rb (bornes de a et b), rawVars (variantes sûres), mel/mel2 (mélodies), bass, harm, dr (batterie),
//     waves, cr (profondeur de bits), mut (briques qui peuvent bouger), mutEvery, kind (récit particulier)
// ---------------------------------------------------------------------------------------------
const PIECES=[
 // 1. Le triangle de Sierpinski en rythme et en mélodie : t&t>>a, et un arpège dont les notes sont celles où les bits s'annulent.
 Q('SIERPINSKI',120,45,'aeo','BOOT 4 tm e2|TRIANGLE 16 dbm c0,0,5,3 e6|FRACTALE 16 dbmht c0,5,3,4 e8|GLITCH 4 dm ! e3|FRACTALE 16 dbmhlt c0,5,3,4 e9|@1','',
  {raw:'sier',ra:[7,10],rb:[0,0],rawVars:[[8,0],[7,0],[9,0],[10,0]],rawg:.16,cut0:900,
   mel:{mode:'expr',fn:'add',a:1,b:3,m:15,c:5,dn:6,map:[0,2,4,5,7,5,4,2],oct2:0,follow:1,w:'sq',opts:{a:[1,3,5],b:[2,3,4],c:[3,5,7],dn:[5,6,7]}},
   bass:{pat:[0,-1,0,-1,0,-1,2,-1,0,-1,0,-1,1,-1,3,-1],w:'tri'},harm:{pat:'x.......x.......',w:'pul',len:2},
   dr:{k:'x...x...x...x...',s:'....x.......x...',h:'sier',o:'..............x.'},waves:['sq','pul','gray'],cr0:4,cr1:6,cr:5,mut:['mel','mel','bass','raw','wave','dr','crush'],mutEvery:8},
  '0:2 2:2 4:4 2:2 3:2 0:4 r:16'),
 // 2. Phasage : trois séquences de longueurs 16, 12 et 10 se décalent puis se retrouvent ; une note bouge de temps en temps.
 Q('MODULO',132,50,'dor','ENTREE 4 bm e3|PHASAGE 16 dbm c0,0,3,4 e6|DECALE 16 dbmh c0,3,4,0 e8|RETOUR 8 dbm ! e4|PHASAGE 16 dbmhl c0,0,3,4 e9|@1','',
  {raw:'modulo',ra:[3,7],rb:[6,11],rawVars:[[5,8],[4,9],[6,8],[3,10]],rawg:.13,cut0:800,
   mel:{mode:'tab',len:12,tab:[0,2,4,2,5,4,7,5,4,2,0,null],w:'pul',opts:{}},
   mel2:{mode:'tab',len:10,tab:[7,null,5,4,null,2,4,null,0,2],w:'sq',opts:{}},
   bass:{pat:[0,-1,-1,0,-1,0,-1,-1,1,-1,-1,0,-1,0,-1,3],w:'tri'},harm:{pat:'x...x...x...x...',w:'sq',len:1},
   dr:{k:'x...x...x...x...',s:'....x.......x...',h:'x.x.x.x.x.x.x.x.',o:'......x.......x.'},waves:['pul','sq','gray'],cr0:4,cr1:6,cr:5,mut:['mel','mel2','rot','len','raw','bass'],mutEvery:8},
  '4:2 2:2 0:4 2:2 4:2 5:4 r:16'),
 // 3. Portes logiques : la mélodie sort de (A&a)|(A>>b) sur une gamme pentatonique ; calme, nappes qui s'ouvrent et se ferment.
 Q('PORTE',104,52,'pmin','PORTE 8 hm e3|OUVERTE 16 dbmh c0,3,2,4 e6|FERMEE 4 hm ! e2|OUVERTE 16 dbmhlt c0,3,2,4 e8|ECHO 8 hmt e4|@1','',
  {raw:'porte',ra:[3,9],rb:[0,0],rawVars:[[5,0],[7,0],[4,0],[9,0]],rawg:.11,cut0:700,
   mel:{mode:'expr',fn:'gate',a:11,b:2,m:7,c:3,dn:5,map:[0,2,1,3,4,2,3,5],oct2:0,follow:0,w:'tri',len2:2,opts:{a:[7,11,13],b:[2,3],m:[7,15],c:[3,5],dn:[4,5,6]}},
   bass:{pat:[0,-1,-1,-1,-1,-1,0,-1,-1,-1,1,-1,-1,-1,-1,-1],w:'tri'},harm:{pat:'x.......x...x...',w:'tri',len:4},
   dr:{k:'x.......x.......',s:'........x.......',h:'..x...x...x...x.',o:'.......x.......x'},waves:['tri','pul','sq'],cr0:5,cr1:7,cr:6,mut:['mel','mel','raw','bass','wave','crush','theme'],mutEvery:8},
  '2:4 4:4 3:2 2:2 0:4 r:16'),
 // 4. La plus rythmique : kick et charleston carrés, basse qui roule, la formule fib porte tout. On peut danser dessus.
 Q('DECALAGE',140,43,'dor','PRISE 2 d e3|DECALE 16 dbm c0,0,3,-1 e7|ROULE 4 dbm ^ e8 c0|DECALE 16 dbmht c0,0,3,-1 e8|PLEIN 16 dbmhlt c0,0,3,-1 e9|@1','',
  {raw:'fib',ra:[31,95],rb:[0,0],rawVars:[[63,0],[47,0],[95,0],[31,0]],rawg:.16,cut0:1100,
   mel:{mode:'arp',pat:[0,2,4,7,4,2,0,2,4,7,9,7,4,2,4,7],follow:1,w:'pul',opts:{}},
   bass:{pat:[0,-1,0,0,-1,0,0,-1,0,-1,0,0,-1,0,1,-1],w:'sq'},harm:{pat:'..x...x...x...x.',w:'sq',len:1},
   dr:{k:'x...x...x...x...',s:'....x.......x...',h:'xxxxxxxxxxxxxxxx',o:'..x...x...x...x.'},waves:['pul','sq','gray','saw'],cr0:4,cr1:6,cr:5,mut:['mel','bass','raw','wave','dr','crush'],mutEvery:8},
  '4:2 4:2 7:4 4:2 2:2 0:4 r:16'),
 // 5. Chiptune mélodique : un thème de seize pas A A' B A'' sur des accords I V vi IV ; la plus « jolie ».
 Q('CRISTAL8',126,48,'ion','INTRO 4 dm e3|CRISTAL 16 dbmh c0,4,5,3 e6|ECLAT 4 dbmh ^ c3,4 e8|CRISTAL 16 dbmhl c0,4,5,3 e9|PONT 8 mh ! c5,3,1,4 e4|@1','',
  {raw:'cristal',ra:[15,47],rb:[0,0],rawVars:[[31,0],[15,0],[47,0],[23,0]],rawg:.08,cut0:800,
   mel:{mode:'arp',pat:[0,2,4,2,0,2,4,7,4,2,4,7,9,7,4,2],follow:1,w:'pul',opts:{}},
   bass:{pat:[0,-1,0,-1,1,-1,0,-1,0,-1,0,-1,1,-1,3,-1],w:'tri'},harm:{pat:'x.......x...x...',w:'sq',len:3},
   dr:{k:'x...x...x...x...',s:'....x.......x...',h:'..x...x...x...x.',o:'.......x.......x'},waves:['pul','sq','tri'],cr0:5,cr1:7,cr:6,mut:['mel','bass','wave','theme','theme','crush'],mutEvery:8,vib:.012,leadW:'pul'},
  '4:2 5:2 7:4 5:2 4:2 2:4 0:2 2:2 4:4 r:8'),
 // 6. Récit en quatre temps : l'appel (tonalités doubles), la négociation (gazouillis qui montent), la poignée de main, la ligne.
 Q('MODEM',96,54,'phr','APPEL 4 m e2|NEGO 8 mt e5|HAND 8 bmt e6|LIGNE 16 dbh c0,0,3,5 e5|APPEL 4 m e2|NEGO 8 mt e6|HAND 8 bmt e7|LIGNE 16 dbmh c0,3,0,5 e6|@0','',
  {kind:'modem',raw:'modem',ra:[5,13],rb:[7,19],rawVars:[[7,9],[5,11],[9,13],[6,17]],rawg:.1,cut0:1500,
   mel:{mode:'tab',tab:[0,null,4,null,2,null,5,null],w:'sq',opts:{}},bass:{pat:[0,-1,-1,-1,0,-1,-1,-1,1,-1,-1,-1,0,-1,3,-1],w:'tri'},harm:{pat:'x.......x.......',w:'tri',len:4},
   dr:{k:'x.......x.......',s:'........x.......',h:'..x...x...x...x.',o:'..............x.'},waves:['sq','gray'],cr0:4,cr1:6,cr:5,mut:['mel','bass','raw','crush','dr'],mutEvery:8},
  '0:4 3:4 2:2 4:2 5:4 r:16'),
 // 7. Arcade : chaque niveau monte d'un ton et ajoute une voix ; le boss double la vitesse ; game over redescend.
 Q('ARCADE',136,48,'ion','INSERT 4 m e2|NIVEAU1 16 dbm c0,4,5,3 e6|NIVEAU2 16 dbmh t2 c0,4,5,3 e7|NIVEAU3 16 dbmht t4 c0,4,5,3 e8|BOSS 8 dbmhl t4 c5,5,3,4 e9|GAMEOVER 4 mh ! e2|@1','',
  {kind:'arcade',raw:'chaos',ra:[24,63],rb:[5,13],rawVars:[[46,13],[31,11],[63,13],[24,9]],rawg:.07,cut0:900,
   mel:{mode:'arp',pat:[0,4,2,4,0,4,2,4,0,5,4,5,0,2,4,7],follow:1,w:'pul',opts:{}},
   bass:{pat:[0,-1,0,-1,0,-1,0,-1,1,-1,1,-1,2,-1,1,-1],w:'sq'},harm:{pat:'..x...x...x...x.',w:'pul',len:1},
   dr:{k:'x...x...x...x...',s:'....x.......x...',h:'x.x.x.x.x.x.x.x.',o:'..x.........x...'},waves:['pul','sq','tri'],cr0:4,cr1:6,cr:5,mut:['mel','bass','wave','dr','crush','theme'],mutEvery:8,vib:.01},
  '4:2 4:1 5:1 7:4 5:2 4:2 2:4 r:16'),
 // 8. Démoscène 4k : un seul morceau qui se construit par couches (formule, basse, batterie, arpège, nappe, chute).
 Q('DEMOSCENE',150,52,'aeo','CHARGE 8 t e2|BASSE 8 bt e4|RYTHME 16 dbt c0,0,5,3 e6|ARPEGE 16 dbmt c0,0,5,3 e7|NAPPE 16 dbmht c0,5,3,4 e8|CHUTE 16 dbmhlt c0,5,3,4 e9|SORTIE 8 mht ! c0 e3|@1','',
  {raw:'m42',ra:[30,50],rb:[0,0],rawVars:[[42,0],[38,0],[46,0],[34,0]],rawg:.14,cut0:1000,
   mel:{mode:'arp',pat:[0,2,4,2,5,4,2,4,7,5,4,2,4,2,0,2],follow:1,w:'saw',opts:{}},mel2:{mode:'arp',pat:[null,4,null,7,null,9,null,7,null,4,null,2,null,4,null,0],follow:1,w:'pul',opts:{}},
   bass:{pat:[0,-1,0,0,-1,0,-1,0,0,-1,0,0,-1,3,-1,1],w:'sq'},harm:{pat:'x.......x...x...',w:'saw',len:3},
   dr:{k:'x..xx..xx..xx.x.',s:'....x.......x..x',h:'xxxxxxxxxxxxxxxx',o:'..x...x...x...x.'},waves:['saw','pul','sq','gray'],cr0:4,cr1:6,cr:5,mut:['mel','mel2','bass','raw','wave','dr','crush'],mutEvery:6},
  '4:2 5:2 7:4 4:2 2:2 0:4 r:16'),
 // 9. Plantage : la session roule, puis le compteur se fige en boucle courte, la machine se tait, et redémarre.
 Q('PLANTAGE',116,47,'phr','BOOT 4 dm e3|SESSION 16 dbm c0,0,3,5 e6|SESSION2 16 dbmht c0,3,5,0 e8|PLANTAGE 8 dbmt ! e7|REDEMARRE 4 dm e4|@1','',
  {kind:'crash',raw:'deca',ra:[0,0],rb:[5,13],rawVars:[[0,7],[0,9],[0,11],[0,13]],rawg:.14,cut0:900,
   mel:{mode:'tab',len:16,tab:[0,null,2,null,4,null,2,null,0,null,5,null,4,2,null,null],w:'pul',opts:{}},
   bass:{pat:[0,-1,0,-1,-1,0,-1,-1,0,-1,0,-1,-1,0,1,-1],w:'sq'},harm:{pat:'x.......x...x...',w:'tri',len:2},
   dr:{k:'x...x...x...x...',s:'....x.......x...',h:'..x...x...x...x.',o:'......x.......x.'},waves:['pul','sq','gray'],cr0:3,cr1:6,cr:5,mut:['mel','bass','raw','crush','dr'],mutEvery:8},
  '4:2 2:2 0:2 2:2 4:4 r:16'),
 // 10. Floatbeat : sinus et FM en virgule flottante, accords de neuvième qui respirent, dérive lente ; la pièce belle.
 Q('FLOATBEAT',72,50,'lyd','AUBE 16 hb e3 c0|EAU 24 hbm c0,4,5,3 e5|LUMIERE 24 hbml c0,3,4,5 e7|OMBRE 16 hbm c5,3,1,0 e4|@1','',
  {kind:'float',res:2,raw:'sier',ra:[8,8],rb:[0,0],rawVars:[[8,0]],rawg:0,cut0:800,
   mel:{mode:'tab',len:32,tab:[0,null,null,null,2,null,null,null,4,null,null,null,null,null,2,null,null,null,null,null,5,null,null,null,4,null,null,null,2,null,null,null],w:'sin',opts:{}},
   bass:{pat:[0,-1,-1,-1,-1,-1,-1,-1,1,-1,-1,-1,-1,-1,-1,-1],w:'sin'},harm:{pat:'x...............',w:'sin',len:16},
   dr:{k:'................',s:'................',h:'................',o:'................'},waves:['sin'],cr0:12,cr1:12,cr:12,mut:['mel','bass','theme'],mutEvery:8,home:48},
  '4:6 2:4 0:6 2:4 4:4 5:8 r:0'),
];

// ---------------------------------------------------------------------------------------------
G.style({
 id:'BYTE',fam:'SAVANT',bpm:120,div:4,swing:0,groove:'droit',kit:'bit8',
 mix:{rv:.1,fb:.22,trim:1.5,dl:.75},
 transition:{piece:'filtre',style:'mix'},
 ens:{},layers:{},prio:{},voices:{},
 evolve:false,autoFx:false,
 lead:'formule',
 pieces:PIECES,
 map:{bright:{light:.35,yInv:.3,stroke:.3,energy:.2}},

 init(k,P){
  const x=P.x,st={x,n:-1,log:[],mel:bzClone(x.mel),mel2:x.mel2?bzClone(x.mel2):null,bass:bzClone(x.bass),rv:0,cr:x.cr,
   t0:((k.rnd()*64)|0)*NV0,th:[],mute:false,stut:null,freeze:0,res:x.res||1,home:null};
  st.dr={k:bzPat(x.dr.k),s:bzPat(x.dr.s),h:x.dr.h=='sier'?Array.from({length:16},(_,i)=>(i&(i>>1))==0&&i%2==0?1:0):bzPat(x.dr.h),o:bzPat(x.dr.o)};
  for(let i=0;i<16;i++) if(x.dr.h=='sier'&&(i&(i>>1))==0) st.dr.h[i]=1; // triangle de Sierpinski : un pas sur deux apparaît
  let o=0; for(const tk of (P.air||'').split(' ')){ if(!tk) continue; const [d,l]=tk.split(':'); const len=+(l||2); if(d!='r') st.th.push({d:+d,at:o,len}); o+=len }
  st.home=bzBase(st); st.homeEvery=x.home||32; return st;
 },
 section(k,st){ st.secBar=0 },
 bar(k,st){
  const x=st.x,M=k.M,sec=k.sec,name=sec.n,kind=x.kind||'std';
  st.n++; st.mute=false;
  if(!k.hold){ if(st.n>0&&st.n%x.mutEvery==x.mutEvery-1) bzMutate(k,st); if(st.n>0&&st.n%st.homeEvery==0) bzHome(st) }
  const NV=NV0*st.res,sl=NV/16,D=k.spb*k.sd,Rv=NV/D,sc=NV0/NV,e=M.energy,bld=sec.bld?sec.pos:0;
  const bits=bzCl(st.cr-Math.round(M.stroke*2),3,12),gE=.7+.3*e;
  const o0={NV,m:st.res>1?2:4};
  const stutter=st.stutNow||(kind=='crash'&&name=='SESSION2'&&k.chance(.12)); st.stutNow=false;
  let frz=0; // 0 : rien ; sinon largeur (échantillons) de la boucle figée
  // --- récit de PLANTAGE : glitch, figé, silence, redémarrage
  if(kind=='crash'&&name=='PLANTAGE'){ const bi=sec.bi; if(bi<=1) st.stut={r0:NV*.5,W:sl*2}; else if(bi<=4){frz=sl*2;st.mute=true} else if(bi==5){frz=-1;st.mute=true} else {st.stut={r0:NV*.25,W:sl}} }
  else st.stut=stutter?{r0:NV*.75,W:sl*2}:null;
  const post=v=>{ if(frz>0){ for(let i=frz;i<v.length;i++) v[i]=v[i%frz] } else if(st.stut){ const r0=st.stut.r0|0,W=st.stut.W|0; for(let i=r0+W;i<v.length;i++) v[i]=v[r0+((i-r0)%W)] } };
  const mix=(ev,o)=>{ const v=new Float32Array(NV); vEv(v,ev,o,Rv,sl); return v };

  if(kind=='float'){ floatBar(k,st,NV,D,e,name); return }
  if(frz<0){ // la machine se fige : un seul sifflement aigu
   const v=new Float32Array(NV); vEv(v,[{at:0,n:k.key+48,len:16,v:.5}],{w:'sq',dec:0,gate:1,lv:3},Rv,sl); bzEmit(k,v,Object.assign({},o0,{g:.05,prio:2,cut:3500})); return }

  // --- événements de la mesure
  const A0=st.n*16;
  let evB=[],evM=[],evM2=[],evH=[],evL=[],evX=[];
  // basse
  if(k.lay('b')){ const p=st.bass.pat; for(let s=0;s<16;s++){ if(p[s]>=0){ let len=1; while(s+len<16&&p[s+len]<0&&len<2&&x.bassHold!==false) len++; evB.push({at:s,n:k.deg(k.chord+BOFF[p[s]],-1),len,v:1}) } } }
  // mélodie(s)
  const fast=(sec.bld&&bld>.5)||(kind=='arcade'&&name=='BOSS')||(kind=='crash'&&name=='REDEMARRE');
  const steps=fast?32:16, mo=x.mel.mode;
  if(k.lay('m')){
   if(kind=='modem'){ evM=modemEvents(k,st,name,sec,Rv) }
   else {
    evM=melEvents(k,st,st.mel,steps,1,.9);
    if(mo=='arp'&&e<.55) evM=evM.filter((q,i)=>i%2==0||k.chance(.35+e)); // énergie basse : arpège plus clairsemé
    if(st.mel2&&(k.lay('h')||k.lay('t'))) evM2=melEvents(k,st,st.mel2,16,2,.6);
    if(kind=='arcade'&&name=='GAMEOVER'){ evM=[]; for(let i=0;i<8;i++) evM.push({at:i*2,n:k.deg(7-i,2),len:2,v:.9}) }
    if(kind=='crash'&&name=='REDEMARRE'){ evM=[]; for(let i=0;i<8;i++) evM.push({at:i*2,n:k.deg(i*2%7+Math.floor(i/4)*0,1+Math.floor(i/4)),len:1.5,v:.8}) }
   }
  }
  // accords (couche h)
  if(k.lay('h')&&kind!='modem'||(kind=='modem'&&k.lay('h')&&name=='LIGNE')){
   const hp=bzPat(x.harm.pat),notes=k.triad(k.chord,3,1);
   for(let s=0;s<16;s++) if(hp[s]) notes.forEach(n=>evH.push({at:s,n,len:x.harm.len,v:.45}));
  }
  // thème (couche l ou section a)
  if((k.lay('l')||sec.air)&&st.th.length){ const base=(st.n%2)*16; for(const th of st.th) if(th.at>=base&&th.at<base+16) evL.push({at:th.at-base,n:k.deg(th.d,2),len:Math.min(th.len,16-(th.at-base)),v:1}) }

  const bl=(.35+.65*e)*gE, cutM=2500+M.bright*4500;
  if(evB.length){ const v=mix(evB,{w:st.bass.w,dec:.55,gate:.95}); bzCrush(v,bits+1); post(v); bzEmit(k,v,Object.assign({},o0,{g:.20*bl,pan:0,prio:3,cut:900+M.bright*1500,rv:.02})) }
  if(evM.length){ const v=mix(evM,{w:st.mel.w||x.waves[0],dec:.75,gate:.8,vib:x.vib}); bzCrush(v,bits); post(v); bzEmit(k,v,Object.assign({},o0,{g:.13*bl,pan:-.2,prio:2,cut:cutM,dl:.18,rv:.1})) }
  if(evM2.length){ const v=mix(evM2,{w:st.mel2?st.mel2.w:'pul',dec:.7,gate:.8}); bzCrush(v,bits); post(v); bzEmit(k,v,Object.assign({},o0,{g:.09*bl,pan:.35,prio:1,cut:cutM,dl:.2,rv:.12})) }
  if(evH.length){ const v=mix(evH,{w:x.harm.w,dec:.9,gate:.95,poly:true}); bzCrush(v,bits); post(v); bzEmit(k,v,Object.assign({},o0,{g:.07*bl,pan:.1,prio:1,cut:2200+M.bright*2500,rv:.14})) }
  if(evL.length){ const v=mix(evL,{w:x.leadW||'sq',dec:.35,gate:1,vib:x.vib||.008}); bzCrush(v,bits); post(v); bzEmit(k,v,Object.assign({},o0,{g:.11*bl,pan:0,prio:2,cut:3800+M.bright*2500,dl:.3,rv:.2})) }
  // formule brute
  const alone=!k.lay('m')&&!k.lay('l')&&!(kind=='modem');
  if(k.lay('t')||(kind=='modem'&&(name=='NEGO'||name=='HAND'))){
   const rv=x.rawVars[st.rv],per=x.per||24,u1=bzCl(.5+.4*Math.sin(2*Math.PI*st.n/per)+(M.x-.5)*.8),u2=bzCl(.5+.4*Math.cos(2*Math.PI*st.n/(per*1.5))+(M.y-.5)*.8);
   let a=Math.round(x.ra[0]+(x.ra[1]-x.ra[0])*u1),b=Math.round(x.rb[0]+(x.rb[1]-x.rb[0])*u2);
   if(x.ra[0]==x.ra[1]) a=x.ra[0]; if(x.rb[0]==x.rb[1]) b=x.rb[0];
   if(st.rv>0){ if(x.ra[0]!=x.ra[1]) a=rv[0]; if(x.rb[0]!=x.rb[1]) b=rv[1] }
   const v=new Float32Array(NV); vRaw(v,st.t0+st.n*NV0,FM[x.raw],a,b,sc); bzCrush(v,Math.max(3,bits)); post(v);
   bzEmit(k,v,Object.assign({},o0,{g:x.rawg*(alone?2.4:1)*(.6+.8*e),pan:(M.x-.5)*.8,prio:0,cut:(x.cut0||900)*(1+bld*2)+M.bright*4500*(alone?1:.6),q:1,rv:.06,dl:.08}));
  }
 },

 step(k,st){
  if(st.mute||!k.lay('d')) return;
  const {s,t,M}=k,D=st.dr,e=M.energy,ac=k.acc(s),dn=M.dance||0,kind=st.x.kind||'std';
  if(kind=='arcade'&&k.sec.n=='GAMEOVER') return;
  if(kind=='crash'&&k.sec.n=='REDEMARRE'&&k.sec.bi==0&&s<8) return;
  if(D.k[s]) k.drum('kick',t,D.k[s]==2?.9:.75);
  if(D.s[s]&&e>.35) k.drum('snare',t,.45);
  if(D.h[s]&&M.density>.25) k.drum('hat',t,.1+.12*ac+(D.h[s]==2?.08:0));
  if(D.o[s]&&e>.55) k.drum('ohat',t,.12);
  if(dn>.4&&s%2==1&&k.chance(.4*dn)) k.drum('shaker',t,.07);          // en dansant : des shakers en plus
  if(st.stut&&s>=12) k.drum('hat',t,.1);                              // le bégaiement, côté batterie
 },
 vary(k,st,amt){ if(!k.hold&&k.chance(.5)) bzMutate(k,st) },
 fill(k,st){ for(let j=0;j<4;j++) k.drum('snare',k.t+(12+j)*k.sd,.25+.07*j); st.stutNow=true },
 gesture(k,st,ev){
  if(ev.type=='tap3'){ st.stutNow=true; return true }   // un motif tapé = un bégaiement à la mesure suivante
  return false;
 },
 free(k,st,why){ },
});

// ---------------------------------------------------------------------------------------------
// MODEM : un récit court, section par section
// ---------------------------------------------------------------------------------------------
function modemEvents(k,st,name,sec,Rv){
 const ev=[];
 if(name=='APPEL'){ // tonalités doubles façon numérotation : deux degrés en même temps, sur des pas semés
  const slots=[0,2,3,6,8,11,13]; for(const s of slots) if(k.chance(.6)){ const d1=k.pick([0,2,4,5]),d2=k.pick([7,9,11]); ev.push({at:s,n:k.deg(d1,2),len:1,v:.6},{at:s,n:k.deg(d2,2),len:1,v:.6}) }
  return ev }
 if(name=='NEGO'){ // gazouillis : 32 notes qui montent par degrés, une mesure sur deux à l'envers
  const up=st.n%2==0; for(let i=0;i<32;i++){ const d=up?i%14:13-(i%14); ev.push({at:i*.5,n:k.deg(d,2)-(i%3==2?12:0),len:.5,v:.7}) } return ev }
 if(name=='HAND'){ // deux porteuses qui se parlent : longues, avec vibrato, une qui bascule d'un degré
  const h=k.sec.bi%2; ev.push({at:0,n:k.deg(4,2),len:8,v:.7},{at:8,n:k.deg(h?5:4,3),len:8,v:.7}); return ev }
 // LIGNE : la mélodie du style, clairsemée
 return melEvents(k,st,st.mel,16,2,.7);
}

// ---------------------------------------------------------------------------------------------
// FLOATBEAT : sinus et FM, fenêtres qui se recouvrent (phase sur l'heure réelle), aucune batterie
// ---------------------------------------------------------------------------------------------
function floatBar(k,st,NV,D,e,name){
 const x=st.x,M=k.M,sl=NV/16,o0={NV,m:2},nb=Math.max(.6,.55+.45*e);
 // nappe : accord de neuvième (0 2 4 6 8), fenêtre de deux mesures (recouvrement)
 if(k.lay('h')){
  const ev=[]; k.triad(k.chord,5,0).forEach(n=>ev.push({at:0,n:n+12,len:32,v:.5}));
  const L=NV*2,dps=D/NV,v=new Float32Array(L),o={env:'win'}; vFloat(v,ev,o,k,dps,sl);
  // détune doux : même accord, autre onde
  const v2=new Float32Array(L); vFloat(v2,ev.map(E=>({at:0,n:E.n+.07,len:32,v:E.v*.8})),o,k,dps,sl); for(let i=0;i<L;i++) v[i]=(v[i]+v2[i])*.5;
  bzEmit(k,v,Object.assign({},o0,{g:.09*nb,pan:0,prio:1,cut:2600+M.bright*2200,rv:.4,dl:.15,NV})) }
 // basse : sinus doux sur la tonique de l'accord, une note par mesure et une quinte
 if(k.lay('b')){ const p=st.bass.pat,ev=[]; for(let s=0;s<16;s++) if(p[s]>=0) ev.push({at:s,n:k.deg(k.chord+BOFF[p[s]],-2),len:8,v:1});
  const v=new Float32Array(NV); vFloat(v,ev,{env:'bell'},k,D/NV,sl); // décroissance douce
  bzEmit(k,v,Object.assign({},o0,{g:.15*nb,prio:3,cut:500,rv:.05})) }
 // mélodie : cloches FM clairsemées sur 2 mesures ; thème dans la couche l
 const mel=[]; if(k.lay('m')){ const base=(st.n%2)*16; for(let s=0;s<16;s++){ const d=melDeg(k,st,st.mel,base+s); if(d!=null) mel.push({at:s,n:k.deg(d+k.chord,2),len:6,v:.7}) } }
 if((k.lay('l')||k.sec.air)&&st.th.length){ const base=(st.n%2)*16; for(const th of st.th) if(th.at>=base&&th.at<base+16) mel.push({at:th.at-base,n:k.deg(th.d,3),len:Math.min(th.len,16-(th.at-base))+2,v:.55}) }
 if(mel.length){ const v=new Float32Array(NV); vFloat(v,mel,{fm:1.6,env:'bell'},k,D/NV,sl);
  bzEmit(k,v,Object.assign({},o0,{g:.09*nb,pan:.25,prio:2,cut:4500,rv:.5,dl:.35})) }
}
// Coût ESP32 : chaque voix = une boucle d'entiers (une table de 256 valeurs pour les ondes, un sinus table pour FLOATBEAT).
// Une mesure à 8 kHz = 16384 échantillons par voix et par mesure : 5 voix ≈ 82 000 évaluations de formule toutes les 2 s,
// quelques % d'un cœur à 240 MHz. Les buffers sont calculés une mesure à l'avance (32 Ko par voix en 16 bits).
// La batterie 8 bits est précalculée au démarrage (une dizaine de petits buffers de 40 Ko au plus, ou LFSR en direct).
})();
