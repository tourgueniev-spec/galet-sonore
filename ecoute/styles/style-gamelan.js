(function(){
'use strict';
const G=(typeof window!='undefined'?window:globalThis).GALET;
const Q=(G&&G.Q)||((n,bpm,key,mo,f,ins='',x={},air='')=>({n,bpm,key,mo,f,x,air,ins:{}}));
const gmCl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const gmMtof=m=>440*Math.pow(2,(m-69)/12);
const gmMidi=f=>69+12*Math.log2(f/440);

// ---------------------------------------------------------------------------------
// Accords (en cents au-dessus de la tonique). Moyennes de relevés de gamelans réels : aucun jeu n'est accordé comme un autre,
// donc chaque pièce ajoute SON décalage (fixe, semé sur son nom) à chaque degré, et chaque famille d'instruments le sien.
// ---------------------------------------------------------------------------------
const SLENDRO=[0,231,474,717,948];
const PELOG=[0,120,270,540,670,785,950];
// pathet : g = ton du gong (degré 0..4 des cinq notes jouées), kg = buts des gatra (groupes de 4 notes), pe = quelles cinq notes du pelog
const PATHET={
 n:{g:4,kg:[2,0,3],pe:[0,1,2,4,5]},   // nem
 s:{g:1,kg:[3,0,4],pe:[0,1,3,4,5]},   // sanga
 m:{g:0,kg:[4,2,3],pe:[1,2,4,5,6]},   // manyura (pelog : barang)
 u:{g:2,kg:[0,4,1],pe:[0,1,2,4,5]}};
// formes : G = longueur du gongan en notes de balungan ; ken/kem = positions (1..G) du kenong et du kempul ; ktk = kethuk
const FORMS={
 lanc:{G:16,ken:[4,8,12,16],kem:[6,10,14],ktk:1},
 ket:{G:16,ken:[8,16],kem:[4,12],ktk:2},
 lad:{G:32,ken:[8,16,24,32],kem:[4,12,20,28],ktk:2},
 ka11:{G:11,ken:[4,8,11],kem:[6],ktk:1,gl:[4,4,3]},   // cycle de 11 : rien de traditionnel, tout de gamelan
 prime:{G:16,prime:1,ktk:1},                          // gong 16, kenong 7, kempul 5 : cycles de longueurs premières
 keb:{G:16,ken:[8,16],kem:[4,12],ktk:1}};              // kebyar : rapide, brusque, arrêts nets
// motifs des trois notes qui mènent au but d'un gatra (écarts en degrés des cinq notes)
const MOT=[[-1,1,-1],[2,1,-1],[-1,-2,-1],[1,2,1],[0,1,-1],[-2,0,-1],[1,0,-1],[2,0,1],[-2,-1,1],[1,-1,2]];
// kendang sur 16 pas : D dung grave, d dung doux, T tak sec, t tak doux, o tong, K claquement
const KEN={
 lancar:['D.t.t.o.D.t.o.t.','D...t...o...t.o.','D.......t...o...'],
 ageng:['D...t...o...t...','D.......o.......','D...............'],
 pasar:['D.tTD.tTD.t.D.TT','D.tT..tTD.tT.oTt','D...T...o..tD...'],
 keb:['DTtTDtTtDTtTDtTK','DTtTDtTtDTtTDtTK','D.TtD.TtD.TtD.TT'],
 nuit:['D.......t.......','D...............','D...............']};

// ---------------------------------------------------------------------------------
// Voix. Une lame ou un pot de bronze = plusieurs partiels inharmoniques, chacun en PAIRE de deux oscillateurs légèrement
// désaccordés (pengumbang / pengisep) : c'est l'ombak. Le battement croît avec la fréquence, comme dans un vrai jeu.
// ---------------------------------------------------------------------------------
// Allègement temps réel (tablette) : sortie MUTUALISÉE (un panoramique + envois par bus, pas par note), un seul oscillateur par
// partiel (l'ombak = une paire seulement sur le fondamental), clic de maillet = tampon partagé (aucun filtre créé), partiels
// inaudibles (durée < 80 ms) supprimés, LFO de vibrato partagé pour suling et rebab.
const GM_SH=new WeakMap();
function gmShared(k){const b=k.bus;let S=GM_SH.get(b.out);if(S)return S;const c=b.ctx,sr=c.sampleRate;S={out:{}};GM_SH.set(b.out,S);
 const n=Math.floor(sr*.03),cb=c.createBuffer(1,n,sr),d=cb.getChannelData(0);let p=0;for(let i=0;i<n;i++){const x=Math.random()*2-1;d[i]=(x-p*.6)*Math.pow(1-i/n,2);p=x}S.click=cb;
 S.lfo=c.createOscillator();S.lfo.frequency.value=5.1;S.lg=c.createGain();S.lg.gain.value=13;S.lfo.connect(S.lg);S.lfo.start();return S}
function gmOut(k,pan,rv,dl){const S=gmShared(k),key=Math.round(gmCl(pan||0,-1,1)*8)+'|'+Math.round(rv*20)+'|'+Math.round(dl*20);let g=S.out[key];
 if(!g){g=k.bus.ctx.createGain();g.gain.value=1;k.route(g,Math.round(gmCl(pan||0,-1,1)*8)/8,rv,dl);S.out[key]=g}return g}
function gmMal(k,t,f,v,o,S){
 const c=k.bus.ctx,H=gmShared(k),out=gmOut(k,o.pan||0,o.rv!=null?o.rv:S.rv,o.dl!=null?o.dl:S.dl);
 const bt=o.bt!=null?o.bt:S.ob?gmCl((o.omb||5)*f/(o.fr||600),.4,18):0;
 const sc=(o.dk||1)*(S.sc||1);let mx=0;
 for(let j=0;j<S.r.length;j++){
  const fj=f*S.r[j],dk=S.dk[j]*sc;if(fj>15000||(j>0&&(dk<.08||v*S.a[j]<.012)))break;
  const gj=c.createGain(),pair=bt&&j==0;
  gj.gain.setValueAtTime(.0001,t);gj.gain.linearRampToValueAtTime(v*S.a[j]*(pair?.62:1),t+(S.at||.002));gj.gain.exponentialRampToValueAtTime(.0001,t+dk);
  const a=c.createOscillator();a.frequency.value=fj;a.connect(gj);a.start(t);a.stop(t+dk+.03);
  if(pair){const b=c.createOscillator();b.frequency.value=fj+bt;b.connect(gj);b.start(t);b.stop(t+dk+.03)}
  gj.connect(out);if(dk>mx)mx=dk}
 if(S.nz&&v*S.nz>.012){const n=c.createBufferSource(),ng=c.createGain();n.buffer=H.click;n.playbackRate.value=gmCl(f*S.nzf/2000,.3,4);
  ng.gain.value=v*S.nz*2;n.connect(ng);ng.connect(out);n.start(t);}
 return mx}
// spécifications : r = rapports de partiels, a = amplitudes, dk = durées (s), ob = ombak, nz = clic de maillet, at = attaque
const SPEC={
 slenthem:{sc:1.7,r:[1,2.76,5.4],a:[1,.32,.1],dk:[3.4,1.5,.45],ob:1,nz:.25,nzf:3,at:.003,rv:.4,dl:0},
 saron:{sc:1.5,r:[1,2.76,5.4],a:[1,.38,.16],dk:[1.5,.75,.28],ob:1,nz:.3,nzf:4,rv:.3,dl:0},
 peking:{sc:1.3,r:[1,2.76,5.4],a:[1,.34,.12],dk:[.95,.4,.15],ob:1,nz:.5,nzf:3,rv:.25,dl:.05},
 gender:{sc:1.7,r:[1,2.76,5.4],a:[1,.3,.1],dk:[2.6,1.1,.35],ob:1,nz:.18,nzf:3,at:.006,rv:.45,dl:.08},
 bonang:{sc:1.6,r:[1,1.52,2.43,3.2],a:[1,.45,.24,.12],dk:[1.9,1.1,.6,.3],ob:1,nz:.35,nzf:3,rv:.4,dl:.06},
 gangsa:{r:[1,2.76,5.4],a:[1,.45,.2],dk:[.55,.3,.12],ob:1,nz:.4,nzf:4,rv:.25,dl:.1},
 gambang:{r:[1,3.9,9.8],a:[1,.4,.15],dk:[.4,.14,.06],ob:0,nz:.9,nzf:2.5,rv:.3,dl:.1},
 gong:{sc:1.4,r:[1,1.99,2.62,3.9],a:[1,.7,.34,.18],dk:[9,5.5,3.2,2],ob:0,nz:0,at:.04,rv:.5,dl:0},
 kenong:{sc:1.5,r:[1,1.38,2.2],a:[1,.5,.25],dk:[2,1.1,.5],ob:0,nz:.3,nzf:3,at:.004,rv:.4,dl:0},
 kempul:{sc:1.5,r:[1,1.49,2.1],a:[1,.55,.25],dk:[3,1.6,.8],ob:0,nz:.2,nzf:3,at:.006,rv:.45,dl:0},
 kethuk:{r:[1,1.6,2.4],a:[1,.6,.3],dk:[.2,.11,.06],ob:0,nz:.8,nzf:3,rv:.2,dl:0}};
const gmV=n=>(k,t,m,v,o={})=>{const f=o.f||gmMtof(m);return gmMal(k,t,f,v,o,SPEC[n])};

// suling : flûte de bambou, souffle (seulement sur les notes longues), vibrato par LFO partagé
function gmSuling(k,t,m,v,o={}){const c=k.bus.ctx,f=o.f||gmMtof(m),d=Math.max(.3,o.d||1.2),H=gmShared(k),out=gmOut(k,o.pan||.3,.5,.15);
 const a=c.createOscillator(),g=c.createGain();a.type='sine';a.frequency.value=f;H.lg.connect(a.detune);a.connect(g);
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*1.2,t+.08);g.gain.setValueAtTime(v,t+d*.7);g.gain.linearRampToValueAtTime(0,t+d);
 a.start(t);a.stop(t+d+.05);a.onended=()=>{try{H.lg.disconnect(a.detune)}catch(e){}};
 if(d>.9){const n=c.createBufferSource(),ng=c.createGain();n.buffer=H.click;n.loop=true;n.playbackRate.value=.9;ng.gain.setValueAtTime(0,t);ng.gain.linearRampToValueAtTime(v*.5,t+.1);ng.gain.linearRampToValueAtTime(0,t+d);n.connect(ng);ng.connect(out);n.start(t);n.stop(t+d+.05)}
 g.connect(out)}
// rebab : archet nasal, une dent de scie, glissé d'attaque, un seul filtre statique
function gmRebab(k,t,m,v,o={}){const c=k.bus.ctx,f=o.f||gmMtof(m),d=Math.max(.4,o.d||1.5),H=gmShared(k),out=gmOut(k,o.pan||-.3,.45,.1);
 const a=c.createOscillator(),bp=c.createBiquadFilter(),g=c.createGain();a.type='sawtooth';a.frequency.setValueAtTime(f*.982,t);a.frequency.setTargetAtTime(f,t,.05);
 H.lg.connect(a.detune);bp.type='bandpass';bp.frequency.value=1500;bp.Q.value=.9;
 a.connect(bp);bp.connect(g);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*.85,t+.14);g.gain.setValueAtTime(v*.85,t+d*.75);g.gain.linearRampToValueAtTime(0,t+d);
 a.start(t);a.stop(t+d+.05);a.onended=()=>{try{H.lg.disconnect(a.detune)}catch(e){}};g.connect(out)}
// kendang : tambour à deux peaux (dung grave, tak sec, tong) ; claquements = tampon partagé
function gmKendang(k,t,m,v,o={}){const c=k.bus.ctx,ty=o.typ||'D',H=gmShared(k),out=gmOut(k,o.pan||.1,.18,0);
 const tone=(f0,f1,dk,vv)=>{const s=c.createOscillator(),e=c.createGain();s.frequency.setValueAtTime(f0,t);s.frequency.exponentialRampToValueAtTime(f1,t+dk*.5);e.gain.setValueAtTime(vv,t);e.gain.exponentialRampToValueAtTime(.0001,t+dk);s.connect(e);e.connect(out);s.start(t);s.stop(t+dk+.02)};
 const tk=(rate,vv)=>{const n=c.createBufferSource(),e=c.createGain();n.buffer=H.click;n.playbackRate.value=rate;e.gain.value=vv*.55;n.connect(e);e.connect(out);n.start(t)};
 if(ty=='D'||ty=='d'){const a=ty=='D'?1:.5;tone(150,92,.3,v*a);tk(.35,v*.4*a)}
 else if(ty=='T'||ty=='t'){const a=ty=='T'?1:.5;tk(1.5,v*.9*a);tone(900,640,.04,v*.35*a)}
 else if(ty=='o'){tone(330,250,.14,v*.8);tk(.8,v*.3)}
 else tk(3,v)}
// registre des voix propres : chaque nom peut figurer dans ens (rôle → instrument)
const GM=1.7,gw=fn=>(k,t,m,v,o)=>fn(k,t,m,v*GM,o);
const VOICES0={slenthem:gmV('slenthem'),saron:gmV('saron'),peking:gmV('peking'),gender:gmV('gender'),bonang:gmV('bonang'),gangsa:gmV('gangsa'),gambang:gmV('gambang'),
 gong:gmV('gong'),kenong:gmV('kenong'),kempul:gmV('kempul'),kethuk:gmV('kethuk'),suling:gmSuling,rebab:gmRebab,kendang:gmKendang};
const VOICES={};for(const n in VOICES0)VOICES[n]=gw(VOICES0[n]);

// ---------------------------------------------------------------------------------
// Pitch : q entier = degré des cinq notes jouées (5 par octave), fam = famille (petit décalage d'accord propre à chacune)
// ---------------------------------------------------------------------------------
function gmF(st,q,oct,fam){const dg=((q%5)+5)%5,o=Math.floor(q/5)+oct;return st.f0*Math.pow(2,(st.ct[dg]+o*st.oc+(st.fj[fam]||0))/1200)}
function gmOmb(st,t){return st.x.omb*(1+.32*Math.sin(6.2832*t/st.omT+st.omP))}
function gmSetPathet(st,ch){const p=PATHET[ch]||PATHET.n;st.pa=p;st.ch=ch;const sub=st.x.sl?[0,1,2,3,4]:p.pe,base=st.x.sl?SLENDRO:PELOG;st.ct=sub.map(i=>base[i]+st.jit[i])}
function gmPlay(k,st,role,t,q,oct,fam,v,o){const f=gmF(st,q,oct,fam);return k.note(role,t,gmMidi(f),v,Object.assign({f,omb:gmOmb(st,t),fr:st.f0*4},o))}
function gmKeep(k,p){return p>=1||k.chance(p)}

// balungan : buts de gatra (le dernier gatra finit sur le ton du gong), motifs qui se répètent d'abord et mutent ensuite
function gmNewPat(k){return MOT[(k.rnd()*MOT.length)|0].slice()}
function gmGenBal(k,st){const F=st.F,gl=F.gl||Array(F.G/4).fill(4),kg=st.pa.kg,out=[];
 for(let j=0;j<gl.length;j++){const L=gl[j],last=j==gl.length-1,goal=last?st.pa.g:kg[(j+st.shift)%3],pat=st.pats[j];
  for(let i=0;i<L-1;i++)out.push(gmCl(goal+pat[i+(3-(L-1))],0,5));out.push(goal)}
 return out}
function gmStartGongan(k,st){const x=st.x,pl=st.plan,ra=pl[st.g%pl.length];
 st.r=gmCl(ra+(st.bonus||0),0,x.rmax==null?2:x.rmax);st.B=4<<st.r;
 const ch=st.pth[Math.floor(st.g/x.pl)%st.pth.length];if(ch!=st.ch)gmSetPathet(st,ch);
 if(st.g>0){for(let j=1;j<st.pats.length;j++)if(k.chance(x.mut))st.pats[j]=gmNewPat(k);if(k.chance(.2))st.shift=(st.shift+1)%3}
 st.bal=gmGenBal(k,st)}
// un seul pas de colotomie : coup de gong, kenong, kempul
function gmGong(k,st,t,v,suw){const q=st.bal[st.F.G-1];gmPlay(k,st,'gon',t,q,-1,'gon',v,{d:7,pan:0,nr:1,bt:.55});k.ring(gmMidi(gmF(st,q,-1,'gon')),0,3,t)}

function gmPulse(k,st,t,gi){const x=st.x,F=st.F,G=F.G,B=st.B,r=st.r,sd=k.sd,n=st.bal[gi],nn=st.bal[(gi+1)%G],p=gi+1;
 let gong,kn,kp;const nb=st.nb++;
 if(F.prime){gong=gi==G-1;kn=nb%7==6;kp=nb%5==4}else{gong=p==G;kn=F.ken.includes(p);kp=F.kem.includes(p)}
 const big=F.prime&&gong&&kn,hush=(F.prime&&nb%112>=109&&nb%112<111)||(x.keb&&gi==G-1)||(x.hush&&gi==G-1);
 st.hu=hush;
 if(gong)gmGong(k,st,t,big?.3:.22);
 if(kn)gmPlay(k,st,'kng',t,n,1,'kng',big?.3:.2,{d:1.8,pan:.15,nr:1});
 if(kp)gmPlay(k,st,'kpl',t,n,0,'kpl',.2,{d:2.8,pan:-.2,nr:1});
 if(F.ktk==1||(F.ktk==2&&gi%2==1))if(gmKeep(k,1-x.sp*.5))gmPlay(k,st,'ktk',t+B/2*sd,n,2,'ktk',.06,{d:.3,pan:.3,nr:1});
 if(st.tapK){st.tapK=0;gmPlay(k,st,'kng',t,n,1,'kng',.28,{d:1.8,pan:.15,nr:1})}
 if(hush)return;
 const sp=x.sp,dur=B*sd;
 // saron et slenthem : le balungan ; peking : le même, au double
 if(gmKeep(k,1-sp*.25)){gmPlay(k,st,'sar',t,n,2,'sar',.17,{d:.8,pan:-.25,nr:1});k.ring(gmMidi(gmF(st,n,2,'sar')),-.25,0,t)}
 gmPlay(k,st,'sle',t,n,0,'sle',.2,{d:1.4,pan:0,nr:1});
 const po=r==0?[B/2]:r==1?[B/4,B/2,3*B/4]:[B/4,B/2,3*B/4,B/8*5];
 for(const off of po)if(gmKeep(k,.85-sp*.5))gmPlay(k,st,'pek',t+off*sd,n,3,'pek',.075,{d:.4,pan:.4,nr:1});
 // gender : élaboration qui approche la note suivante
 const m=[2,4,8][r];
 for(let i=0;i<m;i++){if(i>0&&!gmKeep(k,1-sp*.7))continue;
  let q=i==0?n:Math.round(n+(nn-n)*i/m);
  if(i==m-1)q=nn+(nn>n?-1:nn<n?1:(k.chance(.5)?1:-1));else if(i>0&&k.chance(.3))q+=k.chance(.5)?1:-1;
  q=gmCl(q,-1,6);const ti=t+(i*B/m)*sd;
  gmPlay(k,st,'gen',ti,q,1,'gen',.12*(i?.82:1),{d:1.0,pan:-.35,nr:i>0});
  if(r>=1&&i%2==0&&k.chance(.6))gmPlay(k,st,'gen',ti+.004,q+5,1,'gen',.065,{d:.7,pan:-.2,nr:1})}
 // bonang : entre les coups du gender, par paires d'octaves
 if(x.bon){const mb=[1,2,4][r];for(let i=0;i<mb;i++){if(!gmKeep(k,1-sp*.7))continue;
   const q=(i%2==0)?n:n+(nn!=n?Math.sign(nn-n):(i&2?1:-1)),ti=t+((i+.5)/mb)*B*sd;
   gmPlay(k,st,'bon',ti,gmCl(q,0,6),2,'bon',.09,{d:1.0,pan:i%2?.5:-.5,nr:1});
   if(i%2==0)gmPlay(k,st,'bon',ti+.005,gmCl(q,0,6)+5,2,'bon',.05,{d:.7,pan:i%2?.5:-.5,nr:1})}}
 // gambang : bois qui égrène la note, plus dense quand l'irama s'étire
 if(x.gam){const mg=[2,4,8][r];for(let i=0;i<mg;i++){if(!gmKeep(k,1-sp*.6))continue;
   let q=Math.round(n+(nn-n)*i/mg)+(k.chance(.4)?(k.chance(.5)?1:-1):0);
   gmPlay(k,st,'gam',t+(i*B/mg)*sd,gmCl(q,0,6),2,'gam',.075,{d:.3,pan:.45,nr:1})}}
 // suling et rebab : une ligne lente qui suit le balungan à distance
 if(x.sul&&(r>=1||gi%2==0)&&gmKeep(k,1-sp*.6)){const q=gi%4==3?nn:n;gmPlay(k,st,'sul',t,gmCl(q,0,5),2,'sul',.12,{d:dur*1.6,pan:.3,nr:1})}
 if(x.reb&&(r>=1||gi%2==0)&&gmKeep(k,1-sp*.5)){gmPlay(k,st,'reb',t,gmCl(n+(k.chance(.3)?1:0),0,5),1,'reb',.12,{d:dur*1.9,pan:-.3,nr:1})}}

// kotekan : deux joueurs qui s'imbriquent (polos sur les pas pairs, sangsih entre eux)
function gmKot(k,st,t,gi,s4){const x=st.x,G=st.F.G,n=st.bal[gi],last=gi>=G-4,nq=last?st.bal[(gi+1)%G]:n;
 const acc=s4==0?1.35:1,up=nq>n?1:-1;
 if(s4%2==0)gmPlay(k,st,'pol',t,n,2,'pol',.07*acc,{d:.3,pan:-.5,omb:gmOmb(st,t)*1.3,nr:s4>0});
 else{const q=gmCl(n+(s4==1?up:-up),0,6);gmPlay(k,st,'san',t,q,2,'san',.06,{d:.3,pan:.5,omb:gmOmb(st,t)*1.3,nr:1})}
 if(x.kot==2&&s4==0&&gi%2==0)gmPlay(k,st,'pol',t+.002,n+5,2,'pol',.04,{d:.3,pan:-.3,nr:1})}

GALET.style({
 id:'GAMELAN',fam:'MONDE',bpm:92,div:4,swing:0,kit:'aucun',autoFx:false,evolve:false,
 mix:{rv:.34,fb:.14,trim:6,dl:.75},
 transition:{piece:'fondu',style:'fondu'},
 ens:{sle:['slenthem'],sar:['saron'],pek:['peking'],gen:['gender'],bon:['bonang'],gam:['gambang'],pol:['gangsa'],san:['gangsa'],
  sul:['suling'],reb:['rebab'],ken:['kendang'],gon:['gong'],kng:['kenong'],kpl:['kempul'],ktk:['kethuk']},
 layers:{sle:'b',gon:'b',kng:'b',kpl:'b',ktk:'b',ken:'d',sar:'m',pek:'m',gen:'h',bon:'t',gam:'t',pol:'t',san:'t',sul:'l',reb:'l'},
 prio:{gon:3,kng:3,sle:3,sar:2,gen:2,kpl:2,ken:2,sul:2,reb:2,pek:1,ktk:1,bon:1,pol:1,san:1,gam:0},
 voices:VOICES,
 lead:'gen',
 pieces:[
  // x : form, sl (1 = slendro, sinon pelog), pth = pathet successifs, pl = gongans par pathet, plan = irama par gongan (0 vif, 1 dadi, 2 large),
  //     omb = battement en Hz (à la tonique ×4), omT = période de dérive (s), mut = mutation du balungan, sp = silence (0 plein, 1 très rare),
  //     bon/gam/kot/sul/reb = instruments facultatifs, ken = style du tambour, rmax = irama maximal, keb/hush = arrêts nets avant le gong
  Q('GUNUNG',92,50,'aeo','BUKA 4 h|LANCARAN 16 bmh e5|IRAMA 24 bmhd e6|PUNCAK 16 bmhdt e8|SUWUK 4 bmh !|@1','',{form:'lanc',sl:1,pth:'n n s n',pl:3,plan:'0 0 1 1 2 1 1 0',omb:6.2,omT:170,mut:.3,sp:.1,ken:'lancar',bon:1}),
  Q('HUJAN',104,53,'aeo','INTRO 4 h|IRAMA 16 bmh|RAME 24 bmht e7|PLUIE 16 bmhtd e8|@1','',{form:'lad',sl:0,pth:'n s n m',pl:2,plan:'0 1 1 2 2 1 1 0',omb:5.5,omT:200,mut:.35,sp:.2,ken:'lancar',bon:1,gam:1}),
  Q('SEGARA',80,52,'aeo','LAUT 8 bh|GELOMBANG 16 bmh e5|OMBAK 16 bmhl e6|MAREE 16 bmhl e7|@1','',{form:'ket',sl:1,pth:'n s n u',pl:3,plan:'1 1 2 2 2 1 1',omb:4.2,omT:240,mut:.25,sp:.25,ken:'ageng',sul:1,rmax:2}),
  Q('BAYANGAN',70,48,'aeo','MALAM 8 bh|BAYANG 16 bhl e3|BINTANG 16 bhl e4|@1','',{form:'ket',sl:0,pth:'n n s m',pl:3,plan:'2 2 1 2 2 2',omb:3.8,omT:260,mut:.2,sp:.5,ken:'nuit',reb:1,rmax:2}),
  Q('KEMBANG',112,43,'aeo','BUKA 2 md|CEPAT 16 bmhtd e7|CEPAT 16 bmhtd e8|REDA 8 bmh !|@1','',{form:'keb',sl:1,pth:'n s m s',pl:4,plan:'0 0 0 1 0 0',omb:8.5,omT:140,mut:.45,sp:0,ken:'keb',kot:2,keb:1,rmax:1}),
  Q('KAWAH',96,46,'aeo','ASAP 8 bm|KAWAH 16 bmhd e5|LETUSAN 16 bmhtd e9|@1','',{form:'ka11',sl:0,pth:'m n m u',pl:3,plan:'0 0 1 0 2 1',omb:5,omT:180,mut:.4,sp:.1,ken:'lancar',bon:1}),
  Q('SUNYI',60,45,'aeo','SUNYI 8 bh|NAFAS 16 bhm e3|BINTIK 16 bht e4|@1','',{form:'ket',sl:1,pth:'n n s n u',pl:4,plan:'2 2 2 2 2',omb:3.5,omT:300,mut:.2,sp:.72,ken:'nuit',gam:1,rmax:2}),
  Q('PASAR',120,50,'aeo','BUKA 2 md|RAMAI 16 bmhtd e7|RAMAI 16 bmhtd e8|@1','',{form:'prime',sl:0,pth:'n s n m',pl:3,plan:'0 0 0 0 1 0',omb:7,omT:150,mut:.5,sp:0,ken:'pasar',kot:1,rmax:1,hush:1}),
  Q('KABUT',84,52,'aeo','KABUT 8 hm|EMBUN 16 bmh e5|SINAR 16 bmhtl e6|@1','',{form:'ket',sl:0,pth:'n s m s n',pl:2,plan:'1 1 2 2 1',omb:5,omT:210,mut:.5,sp:.3,ken:'ageng',sul:1,gam:1}),
  Q('SURYA',100,53,'aeo','FAJAR 4 h|SURYA 16 bmh e5|TERIK 16 bmhdt e8|SENJA 8 bh !|@1','',{form:'lad',sl:1,pth:'n n s m s n',pl:2,plan:'0 0 1 1 2 2 1 0',omb:6,omT:190,mut:.3,sp:.12,ken:'lancar',bon:1,rmax:2})],

 init(k,P){const x=Object.assign({sl:0,pth:'n',pl:2,plan:'0',omb:5,omT:180,mut:.3,sp:.2,ken:'lancar',rmax:2},P.x),F=FORMS[x.form]||FORMS.lanc;
  const jit=[];for(let i=0;i<7;i++)jit.push((k.rnd()*2-1)*11);
  const fj={};for(const f of['sle','sar','pek','gen','bon','gam','pol','san','kng','kpl','ktk','gon'])fj[f]=(k.rnd()*2-1)*5;
  const st={x,F,f0:gmMtof(P.key),oc:1200+6+k.rnd()*10,jit,fj,omT:x.omT*(.85+k.rnd()*.3),omP:k.rnd()*6.28,
   plan:String(x.plan).split(' ').map(Number),pth:String(x.pth).split(' '),shift:0,g:0,cs:0,nb:0,bonus:0,pats:[],buka:1,gs:true,sil:0,tapK:0,dance:0};
  gmSetPathet(st,st.pth[0]);
  const ng=(F.gl||Array(F.G/4).fill(4)).length;let prev=gmNewPat(k);for(let j=0;j<ng;j++){const p=k.chance(.45)?prev.slice():gmNewPat(k);st.pats.push(p);prev=p}
  gmStartGongan(k,st);st.Bb=4<<Math.min(st.r,1);return st},
 section(k,st){},
 bar(k,st){},
 step(k,st){const x=st.x,F=st.F,G=F.G,sd=k.sd,t=k.t;
  if(st.sil>0){st.sil--;return}
  // buka : le gender ouvre seul (les quatre dernières notes du balungan), le gong tombe sur la quatrième, puis le gongan commence
  if(st.buka){const Bb=st.Bb,cs=st.cs;
   if(cs%Bb==0){const bi=cs/Bb,n=st.bal[G-4+bi],nn=st.bal[(G-3+bi)%G],m=2;
    for(let i=0;i<m;i++){const q=i==0?n:gmCl(bi==3?st.bal[0]:nn,0,6);gmPlay(k,st,'gen',t+(i*Bb/m)*sd,q,1,'gen',.14,{d:1.0,pan:-.3,nr:i>0})}
    if(bi==3){gmGong(k,st,t+Bb*sd*.9,.22);}}
   st.cs++;if(st.cs>=4*Bb){st.buka=0;st.cs=0;st.gs=true}return}
  if(!st.gs){gmStartGongan(k,st);st.gs=true}
  const B=st.B,cs=st.cs,gi=Math.floor(cs/B),sub=cs%B;
  if(sub==0)gmPulse(k,st,t,gi);
  // kotekan : sur chaque pas, deux joueurs qui s'imbriquent
  if(x.kot&&!(x.keb&&gi==G-1)&&!st.hu&&k.lay('t'))gmKot(k,st,t,gi,cs%4);
  // kendang : motif de 16 pas selon l'irama, puis roulement avant le gong
  if(k.lay('d')){const pats=KEN[x.ken]||KEN.lancar,L=G*B,rl=Math.min(8,B),ch=cs>=L-rl?'TtTtTtTT'[cs-(L-rl)]:pats[st.r][cs%16];
   if(cs==L-1)k.note('ken',t,0,.3,{typ:'D',nr:1});
   else if(ch&&ch!='.')k.note('ken',t,0,ch=='D'?.34:ch=='K'?.14:.22,{typ:ch,nr:1,pan:.1})}
  st.cs++;
  if(st.cs>=G*B){st.cs=0;st.g++;st.gs=false;
   if(st.g%st.plan.length==0){ // suwuk : le dernier gong, un silence, puis un nouveau buka
    st.sil=Math.round(B*2.5);st.buka=1;st.bonus=0;st.pats[0]=gmNewPat(k);st.Bb=4<<Math.min(st.r,1);gmStartGongan(k,st);st.gs=true}}},
 vary(k,st,amt){const j=1+((k.rnd()*Math.max(1,st.pats.length-1))|0);if(j<st.pats.length)st.pats[j]=gmNewPat(k);if(amt>.4)st.omP+=.6},
 fill(k,st){for(let j=0;j<4;j++)k.note('ken',k.t+(12+j)*k.sd,0,.22+j*.03,{typ:j==3?'D':'T',nr:1,pan:.1})},
 gesture(k,st,ev){
  if(ev.type=='hit')st.tapK=1;                       // un coup de kenong de plus, calé sur le prochain temps du cycle
  else if(ev.type=='bounce')st.bonus=st.x.rmax>0?1:0; // danse : un irama plus serré au prochain gongan
  else if(ev.type=='still')st.bonus=0;
  return false},
 free(k,st,why){}
});
// ------------------------------------------------------------------------------------------------
// Coût ESP32 : une lame = 3 partiels × 2 oscillateurs sinus (ombak) = 6 tables d'ondes, enveloppes exponentielles ; au plus
// 12 voix ensemble (budget esp32). Le gong (4 partiels, 9 s) est prioritaire. Pour tenir sans PSRAM : 2 partiels pour saron/peking/
// gangsa, l'ombak sur gender/slenthem/bonang seulement (modulation d'amplitude pour les autres), kethuk et gambang en 1 partiel.
// ------------------------------------------------------------------------------------------------
})();
