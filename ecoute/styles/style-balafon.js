(function(){
'use strict';
const Q=(typeof GALET!=='undefined'&&GALET.Q)||((n,bpm,key,mo,f,ins='',x={},air='')=>({n,bpm,key,mo,f,x,air,
 ins:Object.fromEntries(ins.split(' ').filter(Boolean).map(s=>{const[k,v]=s.split(':');return[k,v.split('/')]}))}));
const cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),mtof=m=>440*Math.pow(2,(m-69)/12);

// ---------------------------------------------------------------------------------
// Nœuds partagés par bus de style
// ---------------------------------------------------------------------------------
const SH=new WeakMap();
function sh(k){const b=k.bus;let s=SH.get(b.out);if(s)return s;const c=b.ctx,sr=c.sampleRate;s={};
 const wn=c.createBuffer(1,sr*2,sr),w=wn.getChannelData(0);for(let i=0;i<w.length;i++)w[i]=Math.random()*2-1;s.wn=wn;SH.set(b.out,s);return s}
// bruit filtré avec enveloppe (a attaque, d chute)
function noi(k,t,type,f,q,v,a,d,pan=0,rv=0,dl=0,f2){const c=k.bus.ctx,s=c.createBufferSource(),fl=c.createBiquadFilter(),g=c.createGain();
 s.buffer=sh(k).wn;fl.type=type;fl.frequency.setValueAtTime(f,t);if(f2)fl.frequency.exponentialRampToValueAtTime(f2,t+a+d);fl.Q.value=q;
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d);
 s.connect(fl);fl.connect(g);k.bus.route(g,pan,rv,dl);s.start(t,Math.random()*1.5);s.stop(t+a+d+.05)}
// oscillateur avec glissando de hauteur et chute
function tone(k,t,type,f0,f1,v,a,d,pan=0,rv=0,dl=0){const c=k.bus.ctx,o=c.createOscillator(),g=c.createGain();o.type=type;o.frequency.setValueAtTime(f0,t);
 if(f1!==f0)o.frequency.exponentialRampToValueAtTime(f1,t+Math.min(d,.12));
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d);
 o.connect(g);k.bus.route(g,pan,rv,dl);o.start(t);o.stop(t+a+d+.05)}

// ---------------------------------------------------------------------------------
// Les lames : partiels [rapport, gain, durée relative], bourdonnement du mirliton (buz), durée de base (dec)
// Chaque lame est frappée sur sa calebasse ; le tremolo = frappes alternées des deux mains (o.trem)
// ---------------------------------------------------------------------------------
const LAME={
 balafon:{p:[[1,1,1],[3.05,.32,.4],[6.2,.08,.2]],buz:.6,dec:1,bz:2600},
 gyil:{p:[[1,1,1],[3,.3,.35],[5.8,.1,.2]],buz:1,dec:.8,bz:3100},
 marimba:{p:[[1,1,1],[4,.35,.3],[9.2,.06,.12]],buz:.04,dec:1.3,bz:2200},
 kalimba:{p:[[1,1,1],[5.4,.25,.15],[8.9,.1,.07]],buz:0,dec:1.7,bz:0},
 xylo:{p:[[1,1,1],[2.76,.5,.25],[5.4,.3,.12]],buz:.12,dec:.5,bz:3500}};
function lame(name){const P=LAME[name];return(k,t,m,v,o={})=>{
 const c=k.bus.ctx,f=mtof(m)*Math.pow(2,(o.cents||0)/1200),d=o.d||.3,pan=o.pan||0,rv=o.rv??.12,dl=o.dl||0;
 const base=cl(P.dec*Math.pow(220/f,.45)*(o.ring||1),.14,1.6),gap=.072,n=o.trem?Math.max(2,Math.min(14,Math.round(d/gap))):1,nb=P.p.length-(n>3?1:0);
 for(let i=0;i<n;i++){const ti=t+i*gap,vi=v*(i?(i%2?.62:.78):1),dec=i?base*.45:base,pn=cl(pan+(i%2?.05:-.05),-1,1),g=c.createGain();g.gain.value=1;
  for(let j=0;j<nb;j++){const[r,ga,dc]=P.p[j],o2=c.createOscillator(),g2=c.createGain();o2.frequency.value=f*r;
   g2.gain.setValueAtTime(0,ti);g2.gain.linearRampToValueAtTime(vi*ga,ti+.002);g2.gain.exponentialRampToValueAtTime(.0001,ti+.002+dec*dc);
   o2.connect(g2);g2.connect(g);o2.start(ti);o2.stop(ti+.002+dec*dc+.05)}
  k.bus.route(g,pn,rv,dl);
  if(i%2==0)noi(k,ti,'bandpass',Math.min(7000,f*2.5+1200),1.5,vi*.1,.001,.012,pn,rv*.3)}
 const bz=(o.buz??P.buz);
 if(bz>.02){const src=c.createBufferSource(),bp=c.createBiquadFilter(),am=c.createGain(),lf=c.createOscillator(),lg=c.createGain(),g=c.createGain();
  src.buffer=sh(k).wn;src.loop=true;bp.type='bandpass';bp.frequency.value=P.bz*(.8+Math.min(f,800)/2000);bp.Q.value=1.8;
  am.gain.value=.5;lf.frequency.value=70+f*.35;lg.gain.value=.5;lf.connect(lg);lg.connect(am.gain);   // l'AM fait le bourdonnement de la membrane
  g.gain.setValueAtTime(0,t);
  for(let i=0;i<n;i++){const ti=t+i*gap;g.gain.setTargetAtTime(v*bz*.5*(i?.7:1),ti,.004);g.gain.setTargetAtTime(0,ti+.012,base*(n>1?.22:.38))}
  src.connect(bp);bp.connect(am);am.connect(g);k.bus.route(g,pan,rv,dl);
  const e=t+(n-1)*gap+base*1.9+.1;src.start(t,Math.random()*1.5);lf.start(t);src.stop(e);lf.stop(e)}}}

// Kora : modes d'une corde pincée (fondamentale, 2e et 3e partiels) + clic du pouce
function kora(k,t,m,v,o={}){const c=k.bus.ctx,f=mtof(m),pan=o.pan||0,rv=o.rv??.22,dl=o.dl||0,dec=cl(.95*Math.pow(220/f,.4)*(o.ring||1),.2,1.6),g=c.createGain();g.gain.value=1;
 [[1,1,1],[2,.34,.55],[3.02,.14,.3],[4.05,.05,.2]].forEach(([r,ga,dc],j)=>{const o2=c.createOscillator(),g2=c.createGain();o2.frequency.value=f*r*(j?1+(j*.0007):1);o2.type='sine';
  g2.gain.setValueAtTime(0,t);g2.gain.linearRampToValueAtTime(v*ga,t+.002);g2.gain.exponentialRampToValueAtTime(.0001,t+.002+dec*dc);o2.connect(g2);g2.connect(g);o2.start(t);o2.stop(t+dec*dc+.05)});
 k.bus.route(g,pan,rv,dl);noi(k,t,'bandpass',Math.min(6500,f*5),1.2,v*.16,.001,.016,pan,rv*.4)}

// Djembé à trois sons : B basse, T tonique (t fantôme), S claque ; F = claque avec appogiature
function djembe(k,t,m,v,o={}){const ty=o.ty||'T',pan=o.pan||0,tu=o.tu||1,rv=o.rv??.1;
 if(ty=='F'){djembe(k,t-.028,m,v*.45,Object.assign({},o,{ty:'T'}));return djembe(k,t,m,v,Object.assign({},o,{ty:'S'}))}
 if(ty=='B'){tone(k,t,'sine',150*tu,66*tu,v*1.1,.002,.3,pan,rv*.5);noi(k,t,'lowpass',260,.7,v*.5,.001,.08,pan,rv*.3)}
 else if(ty=='T'||ty=='t'){const q=ty=='t'?.45:1;tone(k,t,'sine',330*tu,235*tu,v*.55*q,.001,.13,pan,rv);noi(k,t,'bandpass',950*tu,1.1,v*.55*q,.001,.07,pan,rv)}
 else{noi(k,t,'bandpass',2900,.8,v*.9,.001,.075,pan,rv);noi(k,t,'highpass',6500,.5,v*.35,.001,.035,pan,rv);tone(k,t,'sine',620*tu,380*tu,v*.22,.001,.05,pan,rv)}}

// Dunun : w = 0 kenkeni (aigu), 1 sangban, 2 dunun ba (grave) ; clang = coup de baguette sur la cloche tenue à la main
function dunun(k,t,m,v,o={}){const w=o.w||0,f=[150,102,66][w],pan=o.pan||0,d=[.22,.3,.42][w];
 tone(k,t,'sine',f*1.45,f,v,.002,d,pan,.08);noi(k,t,'lowpass',[700,420,260][w],.8,v*.35,.001,.06,pan);
 if(o.clang){const bf=[1250,980,760][w];tone(k,t,'sine',bf,bf*.99,v*.16,.001,.08,pan);tone(k,t,'sine',bf*2.76,bf*2.7,v*.07,.001,.04,pan)}}

// Cloche de fer (gankogui) : hi = tonalité aiguë, sinon grave
function cloche(k,t,m,v,o={}){const hi=o.hi!==0,f=hi?1180:840,pan=o.pan??.4;
 tone(k,t,'sine',f,f*.99,v*.42,.002,.11,pan,.1);tone(k,t,'sine',f*2.76,f*2.7,v*.18,.002,.05,pan,.1);noi(k,t,'highpass',4200,.5,v*.1,.002,.012,pan,.05)}

// Shékéré (calebasse à filet de perles)
function shaker(k,t,m,v,o={}){const pan=o.pan??-.4;noi(k,t,'highpass',5200,.6,v*.55,.004,.05,pan,.15);noi(k,t,'bandpass',8200,1,v*.25,.003,.035,pan,.1)}

// Ambiances lentes : vent, eau, grillons (couche t)
function amb(k,t,m,v,o={}){const c=k.bus.ctx,d=o.d||4,ty=o.ty||'vent',src=c.createBufferSource(),fl=c.createBiquadFilter(),g=c.createGain();
 src.buffer=sh(k).wn;src.loop=true;fl.type='bandpass';g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+d*.4);g.gain.linearRampToValueAtTime(0,t+d);
 let L=null;
 if(ty=='vent'){fl.frequency.setValueAtTime(380,t);fl.frequency.linearRampToValueAtTime(900,t+d*.5);fl.frequency.linearRampToValueAtTime(450,t+d);fl.Q.value=1.1}
 else if(ty=='eau'){fl.type='highpass';fl.frequency.value=2200;fl.Q.value=.5;
  L=c.createOscillator();const lg=c.createGain();L.frequency.value=7.3;lg.gain.value=v*.3;L.connect(lg);lg.connect(g.gain)}
 else{fl.frequency.value=4400;fl.Q.value=7;L=c.createOscillator();L.type='square';L.frequency.value=26;const lg=c.createGain();lg.gain.value=v*.45;L.connect(lg);lg.connect(g.gain)}
 src.connect(fl);fl.connect(g);k.bus.route(g,o.pan||0,.3,0);const e=t+d+.1;src.start(t,Math.random()*1.5);src.stop(e);if(L){L.start(t);L.stop(e)}}

const VOICES={balafon:lame('balafon'),gyil:lame('gyil'),marimba:lame('marimba'),kalimba:lame('kalimba'),xylo:lame('xylo'),
 kora,djembe,dunun,cloche,shaker,amb};

// ---------------------------------------------------------------------------------
// Tables de cellules : tout est écrit sur 12 pas (4 pulsations de 3)
// ---------------------------------------------------------------------------------
const SC={pent:[0,2,4,7,9],minp:[0,3,5,7,10],hex:[0,2,4,5,7,9],hep:[0,2,4,5,7,9,10],sah:[0,2,3,5,7,10]};
// cloches : [pas, 1 = aigu / 0 = grave]
const BELLS={
 std:[[0,1],[2,1],[4,0],[5,1],[7,0],[9,1],[11,0]],
 soli:[[0,1],[2,0],[4,1],[7,0],[9,1]],
 pulse:[[0,1],[3,0],[6,1],[9,0]],
 six:[[0,1],[2,0],[4,1],[6,0],[8,1],[10,0]],
 fume:[[0,1],[2,0],[3,1],[5,0],[6,1],[8,0],[10,1]],
 sparse:[[0,0],[6,0]]};
// djembé d'accompagnement : B basse, T tonique, S claque, t fantôme
const DJ={
 dj1:'B.TT.SB.TT.S',dj2:'B..T.TS.T.S.',dj3:'S.TB.TS.TB.T',dj4:'B...T.S..T..',dj5:'BtTBtSBtTStS',dj6:'T.S.TS.STSSB'};
const SA={sa1:[0,3,7,9],sa2:[0,4,8],sa3:[0,2,6,9]};
const DU={du1:[0,6],du2:[0,7],du3:[0,3,6,10]};
// kora : kumbengo sur 24 pas ; o = basse, t = médium, u = aigu
const KR={k1:'o.tt.u',k2:'o.t.t.o.t.u.',k3:'o..t..',k4:'ot.tut'};
// phrases du soliste (djembé)
const LICKS=['T.STT.SBT.SS','BTTS.TS.BSSS','S.S.TTBTT.BS','TTSBTTSBTTSS','B..SBT.TSSTS','STSTBTTSTSBS','F.TFT.SBF.TS','B.SSTT.FB.SS'];
// rythmes du solo de balafon
const RHS=['x.xxx.xxx.xx','xx.xx.xx.xxx','x.x.xxx.xxxx','xxx.xxx.x.xx'];
// refrains (degrés:longueur en pas, r = silence) ; NUIT reprend celui de BAMAKO deux fois plus lent
const TH_BAMAKO='4:3 2:3 0:3 2:3 4:6 2:3 r:3 7:3 5:3 4:3 2:3 4:3 2:3 0:6';
const TH_MANDING='0:3 2:3 4:6 7:3 5:3 4:3 2:3 0:6 r:6';
const TH_SLOW=TH_BAMAKO.replace(/:(\d+)/g,(m,n)=>':'+(n*2));

// ---------------------------------------------------------------------------------
// Aides musicales
// ---------------------------------------------------------------------------------
const dg=(st,k,d,oct=0)=>{const n=st.sc.length,q=Math.floor(d/n),r=((d%n)+n)%n;return{m:k.key+st.sc[r]+12*(q+oct),c:st.ct[r]}};
function bn(k,st,role,d,oct,t,v,o){const g=dg(st,k,d,oct);return k.note(role,t,g.m,v,Object.assign({cents:g.c},o))}
function parseAir(a){if(!a)return{th:[],tot:0};let o=0;const th=[];for(const tok of a.split(' ')){const[d,l]=tok.split(':'),len=+(l||2);if(d!='r')th.push({d:+d,at:o,len});o+=len}return{th,tot:o}}
function genCell(k,tpl,d0,lo,hi){const c=Array(12).fill(null);let d=d0;for(let i=0;i<12;i++)if(tpl[i]=='x'){c[i]=d;const r=k.rnd();d=cl(d+(r<.32?-1:r<.52?-2:r<.72?1:r<.82?2:0),lo,hi)}return c}
function mutCell(k,c,lo,hi){const on=[],off=[];c.forEach((v,i)=>(v==null?off:on).push(i));const r=k.rnd();
 if(r<.65||on.length<=4&&r<.85){const i=on[(k.rnd()*on.length)|0];c[i]=cl(c[i]+k.pick([-2,-1,1,1,2]),lo,hi)}
 else if(on.length>4&&r<.85){c[on[(k.rnd()*on.length)|0]]=null}
 else if(off.length){c[off[(k.rnd()*off.length)|0]]=cl(k.pick([0,2,4,5])+((k.rnd()*3)|0),lo,hi)}}
const nextOn=(c,j)=>{for(let i=1;i<12;i++)if(c[(j+i)%12]!=null)return i;return 12};
const invert=(c,ax)=>c.map(v=>v==null?null:2*ax-v);
function parseKr(k,tpl){const s=tpl.repeat(8).slice(0,24),B=[-5,-3,-1,-4,-2],M=[0,2,3,4],T=[4,5,7,9],o=Array(24).fill(null);
 let bi=0;for(let i=0;i<24;i++){const ch=s[i];if(ch=='o')o[i]=bi++%4==0?-5:k.pick(B);else if(ch=='t')o[i]=k.pick(M);else if(ch=='u')o[i]=k.pick(T)}return o}
const pulseKen=rd=>rd==4?[0,3,6,9]:[0,2,4,6,8,10];

// ---------------------------------------------------------------------------------
// Style
// ---------------------------------------------------------------------------------
const BALAFON={
 id:'BALAFON',fam:'MONDE',bpm:112,div:3,swing:0,
 mix:{rv:.2,fb:.1,trim:3.2,dl:.6},
 kit:'aucun',evolve:false,autoFx:false,waitForDancer:false,
 transition:{piece:'fondu',style:'mix'},
 ens:{bell:['cloche'],shak:['shaker'],dj:['djembe'],djs:['djembe'],dun:['dunun'],b1:['balafon'],b2:['balafon'],sol:['balafon'],kora:['kora'],tex:['amb']},
 layers:{bell:'d',shak:'d',dj:'d',dun:'b',b1:'m',b2:'m',kora:'h',djs:'l',sol:'l',tex:'t'},
 prio:{dun:3,bell:3,dj:2,djs:2,b1:2,b2:2,sol:2,kora:2,shak:1,tex:0},
 lead:'sol',
 voices:VOICES,
 map:{bright:{light:.3,y:.7}},
 // Réglages x : sc gamme ; cell/cellB cellule des balafons (12 pas) ; d0 degré de départ ; md mode (drift|canon|dial|swap|attr) ;
 // dr vitesse de dérive (pas par mesure) ; bell/br cloche et rotation ; dj djembé ; sa/du dunun ; kr kora ; so soliste (dj|bal|kora) ;
 // tr tremolo (1 notes longues, 'all' partout) ; six sections lues en 6 ; bk breaks (1 fin de section, 2 aussi toutes les 8 mesures) ;
 // ut désaccord des lames en cents ; tu hauteur du djembé ; nob sections sans le 2e balafon ; djFrom section d'où le djembé joue ;
 // brth mesures jouées (1) / silencieuses (0) des lames ; ap attrition tous les n mesures ; tex ambiance ; tl pas du tutti
 pieces:[
  // 1. Fête de Bamako : cloche standard, deux balafons qui dérivent, retour exact à l'unisson, refrain, break
  Q('BAMAKO',112,50,'ion','CLOCHE 2 d e2|KORA 4 dh e3|BALAFONS 6 dmh e4|TAMBOURS 8 dbmh e6|DERIVE 16 dbmh e6|RETOUR 8 dbmh e6|REFRAIN 8 dbmhl a e8|FETE 12 dbmhl e9|CALME 4 dmh e3|@3',
   'b1:balafon b2:balafon sol:balafon kora:kora',
   {sc:'pent',cell:'x.xx.xx.xx.x',d0:4,md:'drift',dr:.5,bell:'std',dj:'dj1',sa:'sa1',du:'du1',kr:'k1',so:'dj',tr:1,six:['FETE'],bk:1,ut:8,tu:1},TH_BAMAKO),
  // 2. Ségou : cour royale, balafon d'abord seul en tremolo, puis canon d'une mesure entre les deux lames
  Q('SEGOU',104,47,'ion','BALAFON 8 m e3|CLOCHE 4 dm e3|TAMBOURS 12 dbm e5|CANON 16 dbmh e6|SOLISTE 16 dbmhl e8|COUR 8 dbmh e6|SILENCE 4 m e2|@2',
   'b1:balafon b2:gyil sol:balafon kora:kora',
   {sc:'hex',cell:'x..x.xx..x.x',d0:5,md:'canon',lag:1,nob:['BALAFON','CLOCHE'],bell:'soli',dj:'dj4',sa:'sa3',du:'du2',kr:'k3',so:'bal',tr:1,six:[],bk:1,ut:12,tu:.95,djv:.8},''),
  // 3. Niger : le fleuve, lent, tendre ; la lecture glisse de 6 vers 4, dérive très douce
  Q('NIGER',96,45,'ion','SOURCE 6 ht e1|COURS 8 dmh e3|FLEUVE 16 dbmh e4|DERIVE 16 dbmh e5|RETOUR 8 dmh e4|DELTA 12 dbmhl e6|BRUME 6 ht e1|@1',
   'b1:marimba b2:kalimba kora:kora',
   {sc:'pent',cell:'x.x...x.x...',d0:4,md:'drift',dr:.25,bell:'pulse',bellv:.6,dj:'dj4',djv:.55,du:'du1',sa:'sa1',kr:'k3',so:'kora',tr:1,six:['SOURCE','COURS'],bk:0,ut:14,tex:'eau',tu:1.05},''),
  // 4. Manding : le griot ; le djembé appelle, les deux lames répondent (inversion), refrain de 3 mesures
  Q('MANDING',120,52,'ion','INTRO 4 d e2|GRIOT 12 dbmh a e5|DIALOGUE 16 dbmhl e7|GRIOT 12 dbmhl a e8|DIALOGUE 16 dbmhl e9|CALME 4 dmh e3|@1',
   'b1:balafon b2:balafon sol:balafon kora:kora',
   {sc:'hep',cell:'xx.xx.x.xx.x',d0:6,md:'dial',bell:'std',dj:'dj2',sa:'sa2',du:'du3',kr:'k4',so:'dj',tr:1,six:[],bk:1,ut:9,tu:1},TH_MANDING),
  // 5. Kankan : fête de village ; les voix entrent une à une, montée, dérive, retour, grand break
  Q('KANKAN',116,46,'ion','CLOCHE 4 d e2|DUNUN 4 db e3|BALAFON 8 dbm e5|KORA 8 dbmh e6|SOLO 8 dbmhl e7|DERIVE 8 dbmhl e8|RETOUR 4 dbmhl e8|TUTTI 8 dbmhl e9|CALME 4 dh e3|@2',
   'b1:xylo b2:balafon sol:balafon kora:kora',
   {sc:'pent',cell:'x.x.xx.x.xx.',d0:3,md:'drift',dr:.5,bell:'std',br:7,dj:'dj5',djFrom:1,sa:'sa2',du:'du3',kr:'k2',so:'dj',tr:1,six:['TUTTI'],bk:1,ut:10,tu:.98},''),
  // 6. Sahel : désert ; peu de voix, du vide entre les phrases, une voix de plus à chaque cycle puis le retour au vide
  Q('SAHEL',92,43,'ion','VIDE 4 t e1|KORA 8 th e2|BALAFON 8 dmht e3|DERIVE 16 dmht e4|RETOUR 8 dmht e3|PLEIN 8 dbmhlt e6|DESERT 8 ht e1|@1',
   'b1:balafon b2:marimba sol:balafon kora:kora',
   {sc:'sah',cell:'x.....x.x...',d0:5,md:'drift',dr:.15,bell:'soli',bellv:.8,dj:'dj4',djv:.7,du:'du2',sa:'sa1',kr:'k3',so:'bal',tr:1,six:['VIDE'],bk:0,ut:16,tex:'vent',tu:1.1,brth:[1,1,0,0]},''),
  // 7. Casamance : rizières ; les deux lames échangent leurs phrases toutes les 4 mesures
  Q('CASAMANCE',108,52,'ion','INTRO 4 dm e3|RIZIERE 16 dbmh e5|ECHANGE 16 dbmh e6|RIZIERE 8 dbmhl e7|ECHANGE 16 dbmhl e8|CALME 4 dh e3|@1',
   'b1:gyil b2:marimba sol:balafon kora:kora',
   {sc:'hex',cell:'x.xx.x.xx.x.',cellB:'x.x.xx.x.x.x',d0:4,md:'swap',bell:'fume',dj:'dj3',sa:'sa2',du:'du1',kr:'k1',so:'bal',tr:1,six:['RIZIERE'],bk:1,ut:11,tu:1.02},''),
  // 8. Mopti : le marché ; tout le monde parle en même temps, puis l'usure ôte une note à la fois jusqu'à la clarté
  Q('MOPTI',100,48,'ion','PORT 4 d e2|FOULE 8 dbmh e6|MARCHE 24 dbmhl e7|CLARTE 8 dmh e4|@1',
   'b1:balafon b2:xylo sol:balafon kora:kora',
   {sc:'pent',cell:'xxx.xxx.xx.x',cellB:'x.xxx.xx.xxx',d0:5,md:'attr',ap:4,bell:'fume',dj:'dj5',sa:'sa3',du:'du3',kr:'k4',so:'dj',tr:1,six:[],bk:1,ut:10,tu:1},''),
  // 9. Koutiala : la grande transe ; tremolo constant, breaks de plus en plus forts
  Q('KOUTIALA',124,50,'ion','INTRO 2 d e2|COTON 12 dbmh e6|DERIVE 16 dbmhl e8|RETOUR 8 dbmhl e8|TRANSE 16 dbmhl e9|CALME 4 dmh e4|@1',
   'b1:balafon b2:balafon sol:balafon kora:kora',
   {sc:'pent',cell:'x.xxxxx.xxxx',d0:4,md:'drift',dr:.4,bell:'std',dj:'dj6',sa:'sa1',du:'du3',kr:'k2',so:'dj',tr:'all',six:['COTON'],bk:2,ut:7,tu:1.05},''),
  // 10. Nuit de Kayes : veillée ; kora et kalimba, grillons, souvenir du refrain de Bamako deux fois plus lent
  Q('NUIT DE KAYES',88,45,'ion','NUIT 8 ht e1|KORA 8 dht e2|VEILLEE 12 dmht e3|DERIVE 16 dmht e4|RETOUR 8 dmht e3|SOUVENIR 12 dmhlt a e5|AUBE 8 dht e2|@2',
   'b1:kalimba b2:marimba sol:kora kora:kora',
   {sc:'minp',cell:'x.....x.....',d0:4,md:'drift',dr:.1,bell:'sparse',bellv:.5,dj:'dj4',djv:.35,du:'du1',sa:'sa1',kr:'k3',so:'kora',tr:1,six:['NUIT'],bk:0,ut:15,tex:'grillons',tu:1.1},TH_SLOW)],

 init(k,P){const x=P.x,sc=SC[x.sc||'pent'],n=sc.length,lo=-3,hi=n+4,air=parseAir(P.air);
  const st={sc,n,ct:sc.map(()=>(k.rnd()-.5)*2*(x.ut||9)),lo,hi,bars:0,phi:0,p0:0,rate:0,read:4,brk:false,brkN:0,callReq:false,hot:0,nm:0,swp:0,
   th:air.th,thTot:air.tot,tu:x.tu||1,hist:[],sol:null,callLick:null,lastBrk:false,noB:false,drumsOn:true};
  st.base=genCell(k,x.cell||'x.xx.xx.xx.x',x.d0||4,lo,hi);st.A=st.base.slice();
  st.baseB=x.cellB?genCell(k,x.cellB,(x.d0||4)+1,lo,hi):st.base.slice();st.B=st.baseB.slice();
  st.bell=Array(12).fill(null);const br=x.br||0;for(const[s,h]of BELLS[x.bell||'std'])st.bell[(s+br)%12]=[s,h];
  st.dj=DJ[x.dj||'dj1'].split('').map(c=>c=='.'?null:c);st.sa=SA[x.sa||'sa1'];st.du=DU[x.du||'du1'];
  st.kor=parseKr(k,KR[x.kr||'k1']);
  st.sk=Array.from({length:12},(_,i)=>i%3==0?1:k.rnd()<.55?.55:0);
  return st},

 section(k,st){const sec=k.sec,x=k.P.x,nm=sec.n||'',nb=sec.b||4,M=k.M;
  st.read=(x.six&&x.six.includes(nm))?6:4;
  st.noB=!!(x.nob&&x.nob.includes(nm));
  if(nm.startsWith('DERIVE')){st.rate=(x.dr||.4)*(1+2.5*Math.abs((M.x??.5)-.5)*2)}   // main x = vitesse de dérive
  else if(nm.startsWith('RETOUR')){const tgt=Math.round(st.phi/12)*12;st.rate=(tgt-st.phi)/nb}
  else{st.rate=0;if(Math.abs(st.phi/12-Math.round(st.phi/12))<.01)st.phi=0}
  if(nm.startsWith('FOULE')){st.A=st.base.slice();st.B=st.baseB.slice()}
  st.drumsOn=(x.djFrom==null)||sec.i>=x.djFrom},

 bar(k,st){const sec=k.sec,x=k.P.x,M=k.M,bi=sec.bi||0,nb=sec.b||4,e9=(sec.e||0)*9,nm=sec.n||'';st.bars++;
  st.p0=st.phi;st.phi+=st.rate;                      // la dérive avance d'une mesure
  if(M.dance>.45)st.hot=4;else st.hot=Math.max(0,st.hot-1);
  st.hist.unshift(st.A.slice());if(st.hist.length>4)st.hist.pop();
  // mutations : une chose change toutes les 8 mesures, retour au thème toutes les 4 mutations
  if(!k.hold&&st.bars%8==0){st.nm++;if(st.nm%4==0){st.A=st.base.slice();st.B=st.baseB.slice()}else{mutCell(k,st.A,st.lo,st.hi);if(k.chance(.5))mutCell(k,st.B,st.lo,st.hi);if(k.chance(.4)){const i=(k.rnd()*24)|0;if(st.kor[i]!=null)st.kor[i]=cl(st.kor[i]+k.pick([-1,1,2]),-5,9)}}}
  // attrition : une note de moins par cellule, jusqu'à la clarté
  if(x.md=='attr'&&!k.hold&&(bi+1)%(x.ap||4)==0&&!nm.startsWith('FOULE')&&!nm.startsWith('PORT')){for(const c of[st.A,st.B]){const on=[];c.forEach((v,i)=>{if(v!=null)on.push(i)});if(on.length>3)c[on[(k.rnd()*on.length)|0]]=null}}
  if(x.md=='swap'&&bi%4==0)st.swp^=1;                // échange des rôles des deux lames
  // appel + break collectif : fin de section, toutes les 8 mesures (bk 2), ou sur demande (tape)
  st.brk=false;
  const brkOk=k.lay('d')&&!k.hold&&e9>=5&&nb>=4;
  if(brkOk&&(st.callReq||(x.bk&&bi==nb-1)||(x.bk==2&&bi%8==7))){st.brk=true;st.brkN++;st.callLick=k.pick(LICKS)}
  st.callReq=false;
  // plan du soliste : phrase de 4 mesures (appel, réponse, développement, relance)
  const pb=bi%4,so=x.so||'dj';st.sol=null;
  if(k.lay('l')&&!st.brk){const live=pb==0||pb==2||M.energy>.6||st.hot>0||k.chance(.45);
   if(so=='dj'){if(pb==0){st.m1=k.pick(LICKS);st.m2=k.pick(LICKS)}
    if(live){let m=pb==2?st.m2:st.m1;if(pb==1)m=m.split('').map((c,i)=>i%4==3?(c=='T'?'S':c=='S'?'T':c):c).join('');if(pb==3)m=m.slice(0,6)+'STSTSB';st.sol=m.split('').map(c=>c=='.'?null:c)}}
   else if(so=='bal'){if(pb==0){st.m1=genCell(k,k.pick(RHS),st.n+1,0,st.n*2);st.m2=genCell(k,k.pick(RHS),st.n+2,0,st.n*2)}
    if(live){let m=(pb==2?st.m2:st.m1).slice();if(pb==1)m=m.map(v=>v==null?null:v+1);if(pb==3)m=m.map((v,i)=>i<6?v:(i%2?null:Math.max(0,(v==null?3:v)-((i-5)>>1))));st.sol=m}}}
  if(k.lay('t')&&bi%2==0&&x.tex)k.note('tex',k.t,0,x.tex=='grillons'?.05:.045,{ty:x.tex,d:k.sd*12*2.1,nr:1,prio:0})},

 step(k,st){const s=k.s,t=k.t,sd=k.sd,M=k.M,x=k.P.x,sec=k.sec,E=M.energy,bi=sec.bi||0,rd=st.read,hot=st.hot>0||M.dance>.45,
  vg=.55+.45*E,brk=st.brk&&s>=6,pulse=rd==4?s%3==0:s%2==0,md=x.md||'drift',
  rv=.08+.2*M.space,ring=.7+.6*M.bright,lay=c=>k.lay(c),
  on=!x.brth||x.brth[st.bars%x.brth.length],trAll=x.tr=='all';

  // --- cloche et shékéré (couche d) : la référence
  if(lay('d')&&!brk){const b=st.bell[s];if(b)k.note('bell',t,0,.05*vg*(s==0?1.25:1)*(x.bellv||1),{hi:b[1],nr:1,d:.12});
   if(E>.3&&(st.sk[s]>=1||(st.sk[s]>0&&(hot||M.density>.5))))k.note('shak',t,0,(pulse?.03:.016)*vg,{nr:1,d:.08});
   // djembé d'accompagnement
   if(st.drumsOn&&E>.26){const dj=st.dj[s];if(dj){const ac=(dj=='B'?1.1:pulse?1:.8)*(x.djv||1);k.note('dj',t,0,.11*vg*ac,{ty:dj,pan:-.25,tu:st.tu,nr:1,d:.2})}
    else if(hot&&k.chance(.22*M.density))k.note('dj',t,0,.05*vg,{ty:'t',pan:-.2,tu:st.tu,nr:1,d:.1})}}

  // --- dunun (couche b) : kenkeni sur la lecture, sangban, dunun ba
  if(lay('b')&&!brk){
   if(pulseKen(rd).includes(s))k.note('dun',t,0,.09*vg,{w:0,clang:1,pan:.3,nr:1,d:.15});
   if(E>.45&&st.sa.includes(s))k.note('dun',t,0,.1*vg,{w:1,clang:s%2==0?1:0,pan:-.3,nr:1,d:.2});
   if(st.du.includes(s))k.note('dun',t,0,.12*vg,{w:2,pan:0,nr:1,d:.35})}

  // --- balafons (couche m)
  if(lay('m')&&!brk&&on){
   const vb=.12*vg*(M.bright>.5?1.08:1),tr=(c,j)=>trAll?(nextOn(c,j)>=2&&E>.3):(x.tr&&nextOn(c,j)>=3&&E>=.35);
   const a=st.swp?st.B:st.A,b=st.swp?st.A:st.B,air=sec.air&&st.th.length&&lay('l');
   const playA=(c,j,tm,vv,role,oct,pn)=>{const dd=c[j];if(dd==null)return;const dur=Math.min(nextOn(c,j),4)*sd*.95;bn(k,st,role,dd,oct,tm,vv,{pan:pn,d:dur,trem:tr(c,j)?1:0,ring,rv})};
   if(md=='dial'){if(st.bars%2==0)playA(a,s,t,vb*(air?.6:1),'b1',1,-.35);else playA(invert(st.hist[1]||st.A,st.n),s,t,vb*(air?.6:1),'b2',1,.35)}
   else{
    playA(a,s,t,vb*(air?.6:1),'b1',1,-.35);
    if(!st.noB){const vv=vb*.9*(air?.6:1);
     if(md=='canon')playA(st.hist[x.lag||1]||b,s,t,vv,'b2',1,.35);
     else{const ph=st.p0+st.rate*(s/12),fl=Math.floor(ph),off=(ph-fl)*sd,j=(((s-fl)%12)+12)%12;playA(b,j,t+off,vv,'b2',1,.35)}}}
   // refrain du griot (sections a)
   if(air){const pos=(bi*12+s)%st.thTot;for(const n of st.th)if(n.at==pos)bn(k,st,'sol',n.d,x.tho??1,t,.15*vg,{pan:0,d:n.len*sd*.95,trem:n.len>=4?1:0,ring,rv,prio:2})}}

  // --- kora (couche h) : kumbengo, ripples de birimintingo
  if(lay('h')&&!brk&&on){const kd=st.kor[(bi*12+s)%24],ch=k.chord||0;
   if(kd!=null)bn(k,st,'kora',kd+ch,0,t,(kd<=-1?.13:.1)*vg,{pan:kd<=-1?-.15:.2,ring,rv:rv+.08,d:sd*3});
   const kraSolo=x.so=='kora'&&lay('l');
   if(s%3==2&&(hot||M.motion>.45||kraSolo)&&k.chance((kraSolo?.4:.25)+.4*M.density)){const d0=k.pick([5,6,7,8,9]);for(let i=0;i<3;i++)bn(k,st,'kora',d0-i,0,t+i*sd/3,.075*vg,{pan:.25-i*.08,ring:.7,rv,nr:i?1:0,d:sd*2,prio:1})}}

  // --- soliste (couche l)
  if(lay('l')&&!brk&&st.sol){
   if(x.so=='dj'||x.so==null){const ch=st.sol[s];if(ch)k.note('djs',t,0,.14*vg,{ty:ch,pan:.18,tu:st.tu*1.08,nr:1,d:.2})}
   else if(x.so=='bal'){const d=st.sol[s];if(d!=null)bn(k,st,'sol',d,1,t,.13*vg,{pan:.1,d:Math.min(nextOn(st.sol,s),4)*sd*.95,trem:nextOn(st.sol,s)>=3?1:0,ring,rv})}}

  // --- break : appel du djembé (pas 0-5, rôle dj pour passer même sans couche l), puis tutti, silence au pas 11
  if(st.brk){const ch=st.callLick[s];if(s<6&&ch&&ch!='.')k.note('dj',t,0,.17*vg,{ty:ch,pan:.15,tu:st.tu*1.08,nr:1,d:.2,prio:3});
   const tl=x.tl||[6,8,9,10];if(s>=6&&tl.includes(s)){const up=1+.1*Math.min(st.brkN,6),last=s==tl[tl.length-1];
    k.note('dj',t,0,.17*vg*up,{ty:last?'B':'S',pan:0,tu:st.tu,nr:1,d:.25,prio:3});
    k.note('dun',t,0,.14*vg*up,{w:last?2:1,clang:1,nr:1,d:.3,prio:3});
    bn(k,st,'b1',last?0:2,1,t,.12*vg*up,{pan:-.3,d:sd*.9,ring:.8,rv});bn(k,st,'b2',last?0:2,1,t,.12*vg*up,{pan:.3,d:sd*.9,ring:.8,rv})}}},

 vary(k,st,amt){if(k.hold)return;mutCell(k,st.A,st.lo,st.hi);if(amt>.4)mutCell(k,st.B,st.lo,st.hi)},

 fill(k,st){const ty='STSTSB';for(let j=0;j<6;j++)k.note('dj',k.t+(6+j)*k.sd,0,.13,{ty:ty[j],pan:j%2?.3:-.3,tu:st.tu,nr:1,d:.2,prio:3})},

 gesture(k,st,ev){
  if(ev.type=='hit'){st.callReq=true;return true}        // tape = appel du break à la mesure suivante
  if(ev.type=='bounce'){st.hot=4;return false}
  return false}
};
GALET.style(BALAFON);
if(typeof module!=='undefined')module.exports=BALAFON;
// Coût ESP32 (estimation) : 12 voix suffisent (cloche, shékéré, djembé, 2 dunun, 2 lames avec tremolo compté une fois, kora, ambiance) ;
// la dérive ne coûte qu'un décalage de temps sur le second balafon ; le mirliton = un bruit filtré modulé par note ;
// tout le reste est de la table (cellules de 12 pas) et des mutations de quelques entiers par mesure.
})();
