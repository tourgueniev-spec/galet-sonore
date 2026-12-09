(function(){
'use strict';
const Q=(typeof GALET!=='undefined'&&GALET.Q)||((n,bpm,key,mo,f,ins='',x={},air='')=>({n,bpm,key,mo,f,x,air,
 ins:Object.fromEntries(ins.split(' ').filter(Boolean).map(s=>{const[k,v]=s.split(':');return[k,v.split('/')]}))}));
const bzCl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const bzMtof=m=>440*Math.pow(2,(m-69)/12);

// ---------------------------------------------------------------------------------
// Nœuds partagés, créés une fois par bus de style : chœur d'ensemble (string machine),
// grondement du kick (réverbe sombre compressée, « rumble »), voix monophoniques du chant,
// ondes à impulsions, bruits. Rangés par bus pour ne rien laisser au niveau global de la page.
// ---------------------------------------------------------------------------------
const BZ_SH=new WeakMap();
function bzS(k){const b=k.bus;let S=BZ_SH.get(b.out);if(S)return S;const c=b.ctx,sr=c.sampleRate;S={mono:{}};BZ_SH.set(b.out,S);
 // ondes rectangulaires (largeurs d'impulsion) pour la voix PULSE
 S.pw=[.07,.14,.25,.36,.5].map(w=>{const n=64,re=new Float32Array(n),im=new Float32Array(n);for(let i=1;i<n;i++)re[i]=2/(i*Math.PI)*Math.sin(i*Math.PI*w);return c.createPeriodicWave(re,im)});
 // bruit blanc, et bruit métallique façon 808 (six carrés inharmoniques)
 const wn=c.createBuffer(1,sr*2,sr),w=wn.getChannelData(0);for(let i=0;i<w.length;i++)w[i]=Math.random()*2-1;S.wn=wn;
 const mt=c.createBuffer(1,sr*2,sr),md=mt.getChannelData(0),FR=[205.3,304.4,369.6,522.7,540,800].map(f=>f*1.73);
 for(let i=0;i<md.length;i++){let v=0;for(const f of FR)v+=((i*f/sr)%1<.5?1:-1);md[i]=v/6+(Math.random()*2-1)*.08}S.mt=mt;
 S.curve=dr=>{const n=1024,cv=new Float32Array(n);for(let i=0;i<n;i++){const x=i/(n-1)*2-1;cv[i]=Math.tanh(dr*x)/Math.tanh(dr)}return cv};
 // chœur d'ensemble : trois lignes à retard modulées (lent + rapide), étalées en stéréo
 S.pump=c.createGain();S.pump.gain.value=1;b.route(S.pump,0,0,0);
 S.ens=c.createGain();S.ens.gain.value=1;
 [[.0071,.63,.0021,-.75],[.0113,.91,.0018,.75],[.0152,5.7,.00035,0]].forEach(([d0,r,dep,pan])=>{
  const dl=c.createDelay(.05);dl.delayTime.value=d0;const l=c.createOscillator(),g=c.createGain();l.frequency.value=r;g.gain.value=dep;
  l.connect(g);g.connect(dl.delayTime);l.start();S.ens.connect(dl);const o=c.createGain();o.gain.value=.5;dl.connect(o);bzRouteS(c,S,b,o,pan,.55,.06)});
 // grondement : le kick part dans une réverbe sombre, passe-bas 140 Hz, saturée, et « pompée » par chaque kick
 S.rIn=c.createGain();const cv=c.createConvolver(),L=Math.floor(sr*1.7),ir=c.createBuffer(2,L,sr);
 for(let ch=0;ch<2;ch++){const d=ir.getChannelData(ch);let lp=0;for(let i=0;i<L;i++){const x=i/L;lp+=.08*((Math.random()*2-1)-lp);d[i]=lp*Math.pow(1-x,1.6)*Math.min(1,i/(sr*.01))*3}}
 {let e=0;for(let ch=0;ch<2;ch++){const d=ir.getChannelData(ch);for(let i=0;i<L;i++)e+=d[i]*d[i]}const nn=1/Math.sqrt(e/2);for(let ch=0;ch<2;ch++){const d=ir.getChannelData(ch);for(let i=0;i<L;i++)d[i]*=nn}}
 cv.buffer=ir;const rl=c.createBiquadFilter();rl.type='lowpass';rl.frequency.value=150;rl.Q.value=.9;const rh=c.createBiquadFilter();rh.type='highpass';rh.frequency.value=32;
 const rs=c.createWaveShaper();rs.curve=S.curve(1.6);S.rG=c.createGain();S.rG.gain.value=S.rLv=.3;
 S.rIn.connect(cv);cv.connect(rl);rl.connect(rh);rh.connect(rs);rs.connect(S.rG);b.route(S.rG,0,0,0);
 return S}
// route d'une voix mélodique : panoramique → pompe (sidechain du kick), envois réverbe/écho directs
function bzRouteS(c,S,b,n,pan,rv,dl){const p=c.createStereoPanner();p.pan.value=bzCl(pan,-1,1);n.connect(p);p.connect(S.pump);
 if(rv){const g=c.createGain();g.gain.value=rv;p.connect(g);g.connect(b.revIn)}if(dl){const g=c.createGain();g.gain.value=dl;p.connect(g);g.connect(b.dlyIn)}}
const bzR=(k,n,pan=0,rv=0,dl=0)=>bzRouteS(k.bus.ctx,bzS(k),k.bus,n,pan,rv,dl);
function bzNoise(k,t,buf,type,f,Q,v,a,d,pan=0,rv=0,dl=0,f2){const c=k.bus.ctx,S=bzS(k),s=c.createBufferSource(),fl=c.createBiquadFilter(),g=c.createGain();
 s.buffer=S[buf];fl.type=type;fl.frequency.setValueAtTime(f,t);if(f2)fl.frequency.exponentialRampToValueAtTime(f2,t+d);fl.Q.value=Q;
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d);
 s.connect(fl);fl.connect(g);k.bus.route(g,pan,rv,dl);s.start(t,Math.random()*1.2);s.stop(t+a+d+.05);return g}
function bzEnv(g,t,a,v,hold,r){g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+a);g.gain.setValueAtTime(v,t+Math.max(a,hold));g.gain.setTargetAtTime(0,t+Math.max(a,hold),r/3)}

// ---------------------------------------------------------------------------------
// Voix (appelées par k.note(rôle, t, midi, vel, o) ; o = {d, a, pan, rv, dl, cut, q, em, acc, gl…})
// ---------------------------------------------------------------------------------
// Séquenceur « MOOG » : deux dents de scie désaccordées + sous-octave carrée, filtre 24 dB (deux passe-bas), enveloppe de filtre
function bzMoog(k,t,m,v,o={}){const c=k.bus.ctx,f=bzMtof(m),d=o.d||.25,cut=o.cut||800,em=o.em||3,fd=o.fd||.11;
 const a=c.createOscillator(),b=c.createOscillator(),sb=c.createOscillator(),sg=c.createGain(),l1=c.createBiquadFilter(),l2=c.createBiquadFilter(),g=c.createGain();
 a.type=b.type='sawtooth';sb.type='square';a.frequency.value=b.frequency.value=f;sb.frequency.value=f/2;a.detune.value=-6;b.detune.value=7;sg.gain.value=f>70?(o.sub??.35):0;
 l1.type=l2.type='lowpass';l1.Q.value=o.q||6;l2.Q.value=.7;
 for(const l of[l1,l2]){l.frequency.setValueAtTime(Math.min(16000,cut*em),t);l.frequency.setTargetAtTime(Math.max(40,cut),t+.004,fd)}
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.003);g.gain.setTargetAtTime(v*.6,t+.01,d*.5);g.gain.setTargetAtTime(0,t+d,.03);
 a.connect(l1);b.connect(l1);sb.connect(sg);sg.connect(l1);l1.connect(l2);l2.connect(g);bzR(k,g,o.pan||0,o.rv||0,o.dl||0);
 const e=t+d+.2;for(const x of[a,b,sb]){x.start(t);x.stop(e)}}
// « PLUCK » : même voix, enveloppe de filtre très courte et résonante (corde synthétique)
const bzPluck=(k,t,m,v,o={})=>bzMoog(k,t,m,v*1.1,{...o,em:7,fd:.035,q:(o.q||6)+5,sub:0,d:Math.min(o.d||.2,.35)});
// « PULSE » : onde rectangulaire à largeur variable (o.pw 0..1), deux oscillateurs légèrement désaccordés
function bzPulse(k,t,m,v,o={}){const c=k.bus.ctx,S=bzS(k),f=bzMtof(m),d=o.d||.22,cut=o.cut||1200,wi=Math.round(bzCl(o.pw??.4)*4);
 const a=c.createOscillator(),b=c.createOscillator(),l=c.createBiquadFilter(),g=c.createGain();a.setPeriodicWave(S.pw[wi]);b.setPeriodicWave(S.pw[Math.max(0,wi-1)]);
 a.frequency.value=b.frequency.value=f;b.detune.value=9;l.type='lowpass';l.Q.value=o.q||4;
 l.frequency.setValueAtTime(Math.min(15000,cut*(o.em||3)),t);l.frequency.setTargetAtTime(Math.max(60,cut),t+.003,o.fd||.09);
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*.8,t+.003);g.gain.setTargetAtTime(v*.5,t+.01,d*.6);g.gain.setTargetAtTime(0,t+d,.035);
 a.connect(l);b.connect(l);l.connect(g);bzR(k,g,o.pan||0,o.rv??.1,o.dl||0);const e=t+d+.25;a.start(t);b.start(t);a.stop(e);b.stop(e)}
// « GLASS » : FM à deux opérateurs, indice qui retombe vite (verre, cloche douce)
function bzGlass(k,t,m,v,o={}){const c=k.bus.ctx,f=bzMtof(m),d=Math.max(.25,o.d||.6),br=bzCl((o.cut||2000)/5000);
 for(const[ff,vv]of[[f,v],[f*1.0035,v*.55]]){const cr=c.createOscillator(),md=c.createOscillator(),mg=c.createGain(),g=c.createGain();
  cr.frequency.value=ff;md.frequency.value=ff*(o.ratio||3.5);mg.gain.setValueAtTime(ff*(.6+2.8*br+(o.acc?1.5:0)),t);mg.gain.exponentialRampToValueAtTime(ff*.03,t+d*.4);
  md.connect(mg);mg.connect(cr.frequency);cr.connect(g);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vv*1.25,t+.002);g.gain.exponentialRampToValueAtTime(.0001,t+d);
  bzR(k,g,o.pan||0,o.rv??.3,o.dl||0);cr.start(t);md.start(t);cr.stop(t+d+.05);md.stop(t+d+.05)}}
// « SYNTHI » : dent de scie + modulation en anneau (rapport 1,41), filtre résonant : séquence métallique
function bzSynthi(k,t,m,v,o={}){const c=k.bus.ctx,f=bzMtof(m),d=o.d||.2,cut=o.cut||1500;
 const a=c.createOscillator(),r=c.createOscillator(),rg=c.createGain(),dry=c.createGain(),l=c.createBiquadFilter(),g=c.createGain();
 a.type='sawtooth';a.frequency.value=f;r.frequency.value=f*(o.ratio||1.414);rg.gain.value=0;r.connect(rg.gain);dry.gain.value=.55;
 l.type='lowpass';l.Q.value=(o.q||6)+3;l.frequency.setValueAtTime(Math.min(15000,cut*(o.em||4)),t);l.frequency.setTargetAtTime(Math.max(60,cut),t+.003,o.fd||.06);
 a.connect(rg);a.connect(dry);rg.connect(l);dry.connect(l);l.connect(g);
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.002);g.gain.setTargetAtTime(0,t+.01,d*.45);
 bzR(k,g,o.pan||0,o.rv??.12,o.dl||0);const e=t+d*2+.1;a.start(t);r.start(t);a.stop(e);r.stop(e)}
// « SOLINA » : string machine, trois dents de scie par note dans le chœur d'ensemble
function bzSolina(k,t,m,v,o={}){const c=k.bus.ctx,S=bzS(k),f=bzMtof(m),d=o.d||4,a=o.a??1.4;
 const l=c.createBiquadFilter(),h=c.createBiquadFilter(),g=c.createGain();l.type='lowpass';l.frequency.value=o.cut||2400;l.Q.value=.5;h.type='highpass';h.frequency.value=170;
 const os=[-11,0,9].map(dt=>{const x=c.createOscillator();x.type='sawtooth';x.frequency.value=f;x.detune.value=dt;x.connect(l);return x});
 l.connect(h);h.connect(g);bzEnv(g,t,a,v*.33,d,o.r||1.8);g.connect(S.ens);const e=t+d+(o.r||1.8)*2;os.forEach(x=>{x.start(t);x.stop(e)})}
// « CHOEUR » : façon bande de chœur, deux dents de scie dans trois formants (a / o selon o.vw)
const BZ_VOW={a:[[750,1],[1150,.55],[2800,.18]],o:[[460,1],[820,.5],[2700,.1]],u:[[330,1],[720,.35],[2600,.06]]};
function bzChoir(k,t,m,v,o={}){const c=k.bus.ctx,S=bzS(k),f=bzMtof(m),d=o.d||4,a=o.a??1.1,g=c.createGain();
 const os=[-7,8].map(dt=>{const x=c.createOscillator();x.type='sawtooth';x.frequency.value=f;x.detune.value=dt;return x});
 for(const[ff,gg]of BZ_VOW[o.vw||'a']){const bp=c.createBiquadFilter(),bg=c.createGain();bp.type='bandpass';bp.frequency.value=ff;bp.Q.value=ff/90;bg.gain.value=gg;os.forEach(x=>x.connect(bp));bp.connect(bg);bg.connect(g)}
 const out=c.createGain();bzEnv(out,t,a,v*2.4,d,o.r||1.6);g.connect(out);out.connect(S.ens);const e=t+d+(o.r||1.6)*2;os.forEach(x=>{x.start(t);x.stop(e)})}
// « ORGUE » : tirettes 16'-8'-5 1/3'-4', trémolo
function bzOrgan(k,t,m,v,o={}){const c=k.bus.ctx,S=bzS(k),f=bzMtof(m),d=o.d||4,g=c.createGain(),tr=c.createOscillator(),tg=c.createGain(),out=c.createGain();
 tr.frequency.value=5.8;tg.gain.value=.18;tr.connect(tg);tg.connect(g.gain);g.gain.value=.82;
 const os=[[.5,.5],[1,1],[1.5,.45],[2,.35],[4,.12]].map(([r,w])=>{const x=c.createOscillator(),xg=c.createGain();x.frequency.value=f*r;xg.gain.value=w*.32;x.connect(xg);xg.connect(g);return x});
 g.connect(out);bzEnv(out,t,o.a??.25,v*1.4,d,o.r||.5);out.connect(S.ens);const e=t+d+2;os.concat([tr]).forEach(x=>{x.start(t);x.stop(e)})}
// pédale grave : sinus + octave, très lente
function bzPedal(k,t,m,v,o={}){const c=k.bus.ctx,f=bzMtof(m),d=o.d||8,g=c.createGain(),l=c.createBiquadFilter();l.type='lowpass';l.frequency.value=320;
 const a=c.createOscillator(),b=c.createOscillator(),bg=c.createGain();b.type='triangle';a.frequency.value=f;b.frequency.value=f*2;bg.gain.value=.25;
 a.connect(l);b.connect(bg);bg.connect(l);l.connect(g);bzEnv(g,t,o.a??2.5,v,d,o.r||2.5);bzR(k,g,0,.25,0);const e=t+d+6;a.start(t);b.start(t);a.stop(e);b.stop(e)}
// flûte de bande (Mellotron) : sinus + harmonique, vibrato qui arrive, souffle
function bzFlute(k,t,m,v,o={}){const c=k.bus.ctx,f=bzMtof(m),d=o.d||.5,a=c.createOscillator(),b=c.createOscillator(),bg=c.createGain(),g=c.createGain(),lf=c.createOscillator(),lg=c.createGain();
 b.type='triangle';a.frequency.value=f;b.frequency.value=f*2;bg.gain.value=.12;lf.frequency.value=5.2;lg.gain.setValueAtTime(0,t);lg.gain.linearRampToValueAtTime(14,t+Math.min(.5,d*.6)+.01);
 lf.connect(lg);lg.connect(a.detune);lg.connect(b.detune);a.connect(g);b.connect(bg);bg.connect(g);bzEnv(g,t,.06,v,d,.18);
 bzR(k,g,o.pan??-.1,o.rv??.5,o.dl??.3);const e=t+d+.8;for(const x of[a,b,lf]){x.start(t);x.stop(e)}
 bzNoise(k,t,'wn','bandpass',Math.min(9000,f*2.5),2,v*.25,.02,.12,o.pan??-.1,.3)}
// chant monophonique à portamento : « ODYSSEY » (dent de scie + carré, filtre résonant) ou « ETHER » (presque sinus, large vibrato)
function bzMono(k,name){const S=bzS(k);if(S.mono[name])return S.mono[name];const c=k.bus.ctx;
 const M={o1:c.createOscillator(),o2:c.createOscillator(),mx:c.createGain(),lf:c.createOscillator(),lg:c.createGain(),fl:c.createBiquadFilter(),g:c.createGain(),end:0};
 const eth=name=='ether';M.o1.type=eth?'sine':'sawtooth';M.o2.type=eth?'triangle':'square';M.o2.detune.value=eth?1200:6;M.mx.gain.value=eth?.18:.45;
 M.lf.frequency.value=eth?5.9:5.3;M.lg.gain.value=0;M.lf.connect(M.lg);M.lg.connect(M.o1.detune);M.lg.connect(M.o2.detune);
 M.fl.type='lowpass';M.fl.Q.value=eth?.5:4.5;M.fl.frequency.value=2000;M.g.gain.value=0;
 M.o1.connect(M.fl);M.o2.connect(M.mx);M.mx.connect(M.fl);M.fl.connect(M.g);bzR(k,M.g,-.12,eth?.6:.45,eth?.35:.4);
 for(const x of[M.o1,M.o2,M.lf])x.start();M.eth=eth;S.mono[name]=M;return M}
function bzLead(name){return(k,t,m,v,o={})=>{const M=bzMono(k,name),f=bzMtof(m),d=o.d||.4,legato=o.gl&&t<M.end+.02;
 for(const p of[M.o1.frequency,M.o2.frequency,M.fl.frequency,M.g.gain,M.lg.gain])p.cancelScheduledValues(t);
 for(const p of[M.o1.frequency,M.o2.frequency]){if(legato)p.setTargetAtTime(f,t,M.eth?.09:.05);else p.setValueAtTime(f,t)}
 const cut=Math.min(9000,(o.cut||2400)*(M.eth?2:1));M.fl.frequency.setValueAtTime(legato?cut:cut*2.4,t);M.fl.frequency.setTargetAtTime(cut,t+.005,.18);
 if(!legato){M.g.gain.setValueAtTime(M.g.gain.value*.3,t);M.g.gain.setTargetAtTime(v,t,.012)}else M.g.gain.setTargetAtTime(v,t,.03);
 M.lg.gain.setValueAtTime(legato?M.lg.gain.value:0,t);if(d>.25)M.lg.gain.linearRampToValueAtTime(M.eth?26:11,t+Math.min(.9,d*.7));
 M.g.gain.setTargetAtTime(0,t+d,o.r||.12);M.end=t+d}}
// ---------- batterie berlinoise ----------
// kick : sinus à chute de hauteur, clic, saturation ; envoie une part dans le grondement, qu'il fait pomper
function bzKick(k,t,m,v,o={}){const c=k.bus.ctx,S=bzS(k),os=c.createOscillator(),g=c.createGain(),sh=c.createWaveShaper(),og=c.createGain();
 const f0=o.f0||160,f1=o.f1||46,d=o.d||.45;os.frequency.setValueAtTime(f0,t);os.frequency.exponentialRampToValueAtTime(f1*1.5,t+.028);os.frequency.exponentialRampToValueAtTime(f1,t+.12);
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+.0015);g.gain.setValueAtTime(1,t+d*.18);g.gain.exponentialRampToValueAtTime(.0001,t+d);
 sh.curve=S.curve(o.drv||1.3);og.gain.value=v*.55;os.connect(g);g.connect(sh);sh.connect(og);k.bus.route(og,0,0,0);os.start(t);os.stop(t+d+.05);
 bzNoise(k,t,'wn','highpass',3500,.7,v*.22,.0005,.006);
 if(o.rum){const sg=c.createGain();sg.gain.value=o.rum*.9;og.connect(sg);sg.connect(S.rIn);
  const r=S.rG.gain;r.cancelScheduledValues(t);r.setValueAtTime(S.rLv*.06,t);r.setTargetAtTime(S.rLv,t+.07,(o.sd||.12)*1.3)}
 if(o.pump){const p=S.pump.gain;p.cancelScheduledValues(t);p.setValueAtTime(p.value>0?Math.min(1,p.value):1,t);p.linearRampToValueAtTime(1-o.pump,t+.012);p.setTargetAtTime(1,t+.03,(o.sd||.12)*1.1)}}
const bzHat=(k,t,m,v,o={})=>bzNoise(k,t,'mt','highpass',o.f||7000,.8,v*2.2,.0008,o.d||.035,o.pan??.28,o.rv||0,o.dl||0);
const bzOhat=(k,t,m,v,o={})=>bzNoise(k,t,'mt','highpass',6500,.8,v*1.7,.002,o.d||.22,o.pan??.3,.05,o.dl||0);
function bzRide(k,t,m,v,o={}){bzNoise(k,t,'mt','bandpass',5200,.6,v*1.1,.001,o.d||1.1,o.pan??-.32,.12);const c=k.bus.ctx;
 for(const[f,w]of[[3170,1],[4790,.6]]){const x=c.createOscillator(),g=c.createGain();x.frequency.value=f;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*.06*w,t+.001);g.gain.exponentialRampToValueAtTime(.0001,t+.35);x.connect(g);k.bus.route(g,o.pan??-.32,.1,0);x.start(t);x.stop(t+.4)}}
function bzClap(k,t,m,v,o={}){for(let i=0;i<3;i++)bzNoise(k,t+i*.0105,'wn','bandpass',1150,1.6,v*1.6,.0005,.011,o.pan||0);bzNoise(k,t+.032,'wn','bandpass',1150,1.4,v*1.3,.001,o.d||.16,o.pan||0,o.rv??.3,o.dl||0)}
function bzSnare(k,t,m,v,o={}){bzNoise(k,t,'wn','bandpass',1900,.8,v*1.2,.001,o.d||.16,o.pan||0,o.rv??.15,o.dl||0);const c=k.bus.ctx,x=c.createOscillator(),g=c.createGain();
 x.frequency.setValueAtTime(200,t);x.frequency.exponentialRampToValueAtTime(165,t+.05);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*.8,t+.001);g.gain.exponentialRampToValueAtTime(.0001,t+.1);x.connect(g);k.bus.route(g,o.pan||0,0,0);x.start(t);x.stop(t+.12)}
function bzTom(k,t,m,v,o={}){const c=k.bus.ctx,f=bzMtof(m),x=c.createOscillator(),g=c.createGain();x.frequency.setValueAtTime(f*1.7,t);x.frequency.exponentialRampToValueAtTime(f,t+.06);
 g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*1.5,t+.002);g.gain.exponentialRampToValueAtTime(.0001,t+(o.d||.4));x.connect(g);k.bus.route(g,o.pan||0,o.rv??.25,o.dl||0);x.start(t);x.stop(t+(o.d||.4)+.05)}
// percussion « outil » de techno : petit FM sec et accordé, souvent envoyé dans l'écho
function bzPerc(k,t,m,v,o={}){const c=k.bus.ctx,f=bzMtof(m),cr=c.createOscillator(),md=c.createOscillator(),mg=c.createGain(),g=c.createGain();
 cr.frequency.value=f;md.frequency.value=f*(o.ratio||1.48);mg.gain.setValueAtTime(f*(o.ix||3),t);mg.gain.exponentialRampToValueAtTime(f*.05,t+.05);
 md.connect(mg);mg.connect(cr.frequency);cr.connect(g);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*1.3,t+.001);g.gain.exponentialRampToValueAtTime(.0001,t+(o.d||.09));
 k.bus.route(g,o.pan??.2,o.rv??.1,o.dl??.35);cr.start(t);md.start(t);cr.stop(t+.2);md.stop(t+.2)}
const bzShaker=(k,t,m,v,o={})=>bzNoise(k,t,'wn','highpass',6500,.7,v*.8,.012,o.d||.045,o.pan??-.4,.05);
const bzCrash=(k,t,m,v,o={})=>{bzNoise(k,t,'mt','highpass',4200,.6,v*.9,.002,2.4,.15,.35);bzNoise(k,t,'wn','highpass',6000,.6,v*.4,.002,1.6,-.15,.3)};
// atmosphères (couche t) : vent, bande, espace ; o.d = durée
function bzAtm(kind){return(k,t,m,v,o={})=>{const d=o.d||8,c=k.bus.ctx,S=bzS(k);
 if(kind=='wind'){for(const p of[-.6,.6]){const s=c.createBufferSource(),bp=c.createBiquadFilter(),g=c.createGain();s.buffer=S.wn;s.loop=true;bp.type='bandpass';bp.Q.value=4;
   bp.frequency.setValueAtTime(300+Math.random()*300,t);bp.frequency.exponentialRampToValueAtTime(900+Math.random()*1400,t+d*.55);bp.frequency.exponentialRampToValueAtTime(260,t+d);
   bzEnv(g,t,d*.35,v*1.4,d*.6,d*.25);s.connect(bp);bp.connect(g);k.bus.route(g,p,.7,0);s.start(t,Math.random());s.stop(t+d*1.6)}}
 else if(kind=='tape'){const s=c.createBufferSource(),h=c.createBiquadFilter(),g=c.createGain();s.buffer=S.wn;s.loop=true;h.type='bandpass';h.frequency.value=4500;h.Q.value=.5;
   bzEnv(g,t,1,v*.25,d,1);s.connect(h);h.connect(g);k.bus.route(g,0,0,0);s.start(t,Math.random());s.stop(t+d+3);
   for(let i=0;i<d*3;i++)bzNoise(k,t+Math.random()*d,'wn','highpass',2500,.7,v*(.3+Math.random()),.0005,.003,Math.random()-.5)}
 else{for(const[r,p]of[[1,-.5],[1.5,.5]]){const x=c.createOscillator(),g=c.createGain(),f=bzMtof(m)*r;x.frequency.setValueAtTime(f,t);x.frequency.linearRampToValueAtTime(f*1.012,t+d);
   bzEnv(g,t,d*.4,v*.18,d*.6,d*.3);x.connect(g);k.bus.route(g,p,.9,.3);x.start(t);x.stop(t+d*1.5)}
   bzNoise(k,t,'wn','bandpass',1200,6,v*.6,d*.4,d*.6,0,.9,0,2400)}}}

// ---------------------------------------------------------------------------------
// Générateurs de séquences. Les degrés sont ceux de la gamme de la pièce (0 = tonique, 4 = quinte, 7 = octave).
// Chaque pas : {d degré, o octave, g joué, a accent}. Graine fixe par pièce : la même pièce sonne toujours comme elle-même.
// ---------------------------------------------------------------------------------
const BZ_SHAPES=[[0,2,4,7],[0,4,7,9],[0,7,4,2],[0,2,4,7,4,2],[0,4,2,7,4,9],[0,7,2,9,4,11],[7,4,2,0],[0,2,0,4,0,7]];
function bzGen(k,kind,len){const R=()=>k.rnd(),P=a=>k.pick(a),w=(pairs)=>{let s=0;for(const p of pairs)s+=p[1];let r=R()*s;for(const p of pairs){if((r-=p[1])<=0)return p[0]}return pairs[0][0]};
 const A=[];
 if(kind=='roll'){for(let i=0;i<len;i++){const d=i%4==0?0:w([[0,36],[7,20],[4,14],[2,10],[6,7],[3,6],[-1,7]]);A.push({d,o:0,g:R()<.94||i%4==0,a:i%4==0||R()<.18})}}
 else if(kind=='arp'){const sh=P(BZ_SHAPES);let i=0;while(A.length<len){const dev=R()<.12;A.push({d:dev?P([1,3,5,8]):sh[i%sh.length],o:0,g:true,a:i%sh.length==0});i++}}
 else if(kind=='pedal'){let d=P([4,5,7]);for(let i=0;i<len;i++){if(i%2==0)A.push({d:0,o:0,g:true,a:i%4==0});else{d=bzCl(d+P([-2,-1,1,1,2,0]),2,10);A.push({d,o:0,g:true,a:false})}}}
 else if(kind=='gallop'){for(let i=0;i<len;i++){const q=i%4;A.push({d:q==0?0:q==3?w([[0,3],[4,2],[7,2],[-1,1]]):0,o:q==2&&R()<.3?1:0,g:q!=1,a:q==0})}}
 else if(kind=='rolling'){for(let i=0;i<len;i++){const q=i%4;A.push({d:q==3&&R()<.35?P([1,2,-1,4]):0,o:q==2&&R()<.25?1:0,g:q!=0&&(q!=1||R()<.75),a:q==2})}}
 else if(kind=='offbeat'){for(let i=0;i<len;i++){const q=i%4;A.push({d:R()<.2?P([2,4,-1]):0,o:0,g:q==2||(q==3&&R()<.2),a:q==2})}}
 else if(kind=='octave'){for(let i=0;i<len;i++)A.push({d:R()<.15?P([4,2,6]):0,o:i%2,g:R()<.92||i%2==0,a:i%4==0})}
 else if(kind=='echo'){for(let i=0;i<len;i++)A.push({d:P([0,2,4,7,9,4]),o:0,g:R()<.38,a:R()<.3})}
 else if(kind=='bell'){for(let i=0;i<len;i++)A.push({d:P([0,2,4,6,8,7,11]),o:0,g:i%2==0&&R()<.55,a:R()<.25})}
 else{/* stab : percussion mélodique techno, quelques notes sur une boucle courte */const hits=Math.max(2,Math.round(len*P([.3,.4,.45])));
  for(let i=0;i<len;i++)A.push({d:R()<.7?0:P([7,3,1,4]),o:0,g:(i*hits)%len<hits,a:R()<.4})}
 if(!A.some(s=>s.g))A[0].g=true;return A}
const bzEu=(i,h,n)=>((i*h)%n)<h;
function bzTheme(air){if(!air)return null;const n=[];let o=0;for(const tok of air.split(' ')){const[d,l]=tok.split(':');const L=+(l||2);if(d!='r')n.push({d:+d,o,l:L});o+=L}return n}
function bzMotif(k,ch){const n=[],cnt=3+Math.floor(k.rnd()*3);let o=0,d=ch+k.pick([2,4,4,7]);for(let i=0;i<cnt;i++){const L=k.pick([2,2,4,2,6,4,8]);n.push({d,o,l:L});o+=L+(k.rnd()<.2?2:0);d=bzCl(d+k.pick([-2,-1,1,2,-3,3,0]),-2,11)}
 n[n.length-1].d=ch+k.pick([0,2,4,7]);return n}

// ---------------------------------------------------------------------------------
// Batterie selon le « kit » de la pièce et l'énergie E (0..1)
//  kos : cosmique (tom pulsé, shaker, kick doux tard)   hyp : hypnotique (kick + grondement, charleston, ride)
//  ind : industriel (kick saturé, 16es métalliques, claps)   mel : techno mélodique (clap 2 et 4, charleston ouvert)
//  mot : « train » (kick, 8es régulières, caisse claire légère)   brk : électro cassé (kick syncopé, caisse claire)
// ---------------------------------------------------------------------------------
const BZ_KIT={kos:{f0:110,f1:42,d:.7,drv:1.1},hyp:{f0:150,f1:44,d:.52,drv:1.6},ind:{f0:210,f1:48,d:.38,drv:4.5},mel:{f0:160,f1:49,d:.42,drv:1.3},mot:{f0:140,f1:52,d:.32,drv:1.4},brk:{f0:175,f1:50,d:.34,drv:2.2}};
function bzDrums(k,st,E,kickOn){const s=k.s,t=k.t,x=k.P.x,kit=x.kit||'hyp',K=BZ_KIT[kit],sec=k.sec||{},bld=sec.bld,pr=bld?(sec.pos||0):0;
 const lastBld=bld&&(sec.bi==(sec.b||1)-1);const ko={f0:K.f0,f1:K.f1,d:K.d,drv:K.drv+(st.amb||0)*1.5,rum:x.rm||0,pump:x.dk||.25,sd:k.sd,prio:3,rk:2};
 const kick=v=>k.note('kick',t,36,v,ko);
 const hv=st.hm[s];
 if(kickOn&&!(lastBld&&kit!='kos')){
  if(kit=='kos'){if(E>.55&&(s==0||s==8||(E>.75&&s%4==0)))kick(.75)}
  else if(kit=='brk'){if(s==0||s==6||s==10||(E>.7&&s==3)||(E>.6&&s==13&&k.chance(.4)))kick(.9)}
  else if(kit=='mot'){if(s%4==0||(E>.6&&s==10&&k.chance(.5)))kick(.85)}
  else if(s%4==0)kick(.92);
  if(kit=='ind'&&E>.7&&s==14&&k.chance(.3))kick(.5)}
 if(!k.lay('d')&&!kickOn)return;
 const L=k.lay('d');
 if(kit=='kos'){
  if(E>.28&&(s==0||s==10||(E>.5&&s==6)))k.note('tom',t,k.key-12+(s==10?7:0),.5+.2*(s==0),{pan:s==10?.3:-.2,rv:.35,prio:1});
  if(E>.35&&s%2==1)k.note('shaker',t,0,.35+.3*hv,{nr:1,prio:1});
  if(E>.7&&s%4==2)k.note('hat',t,0,.45,{nr:1,prio:1});
 }else if(kit=='hyp'){
  if(E>.2&&s%4==2)k.note('hat',t,0,.6,{nr:1,prio:1});
  else if(E>.5&&L)k.note('hat',t,0,.15+.25*hv,{nr:1,d:.025,prio:1});
  if(E>.65&&s%4==2)k.note('ride',t,0,.5+.2*hv,{nr:1,prio:0});
  if(E>.4&&L&&bzEu((s+st.pr)%16,st.ph,16))k.note('perc',t,k.key+st.pp,.45,{dl:.42,pan:.3,prio:0});
  if(E>.85&&(s==4||s==12)&&k.chance(.6))k.note('clap',t,0,.4,{rv:.45,prio:1});
 }else if(kit=='ind'){
  if(E>.3)k.note('hat',t,0,(s%4==2?.55:.18)+.3*hv,{nr:1,d:s%4==2?.05:.025,prio:1});
  if(E>.55&&s%4==2)k.note('ohat',t,0,.4,{nr:1,prio:0});
  if(E>.5&&(s==4||s==12))k.note('clap',t,0,.65,{rv:.35,prio:2});
  if(E>.6&&st.n%3==0)k.note('perc',t,k.key+st.pp,.4,{ratio:2.71,ix:6,dl:.25,pan:-.35,prio:0});
  if(E>.85&&s==15){k.note('hat',t+k.sd/2,0,.4,{nr:1,prio:0})}
 }else if(kit=='mel'){
  if(E>.35&&(s==4||s==12))k.note('clap',t,0,.55,{rv:.3,prio:2});
  if(E>.45&&s%4==2)k.note('ohat',t,0,.5,{nr:1,prio:1});
  else if(E>.6&&s%2==1)k.note('hat',t,0,.2+.25*hv,{nr:1,prio:1});
  if(E>.75&&s%4==0&&s)k.note('ride',t,0,.35,{nr:1,prio:0});
  if(E>.3&&E<.62&&s%2==0&&s%4)k.note('shaker',t,0,.3,{nr:1,prio:1});
  if(E>.5&&bzEu((s+st.pr)%16,st.ph,16)&&s%4)k.note('perc',t,k.key+st.pp,.32,{dl:.5,pan:.35,ratio:2,ix:1.5,prio:0});
 }else if(kit=='mot'){
  if(E>.15&&s%2==0)k.note('hat',t,0,s%4==2?.55:.3,{nr:1,prio:1});
  if(E>.3&&(s==4||s==12))k.note('snare',t,0,.45,{prio:2});
  if(E>.6&&s==14&&k.chance(.3))k.note('tom',t,k.key-5,.55,{pan:.3,prio:0});
  if(E>.7&&s%4==3)k.note('shaker',t,0,.4,{nr:1,prio:0});
 }else if(kit=='brk'){
  if(E>.3&&(s==4||s==12))k.note('snare',t,0,.6,{prio:2});
  if(E>.4)k.note('hat',t,0,.12+.35*hv,{nr:1,prio:1});
  if(E>.6&&s==14)k.note('ohat',t,0,.45,{nr:1,prio:0});
  if(E>.45&&bzEu((s+st.pr)%16,5,16))k.note('perc',t,k.key+st.pp,.35,{ratio:1,ix:.6,d:.05,dl:.2,prio:0});
 }
 // montée : roulement de caisse claire qui accélère (noires → croches → doubles → triples)
 if(bld){const iv=pr<.5?4:pr<.75?2:1;if(s%iv==0){const v=.12+.45*pr;k.note('snare',t,0,v,{d:.1,rv:.2,prio:2});if(lastBld&&pr>.9)k.note('snare',t+k.sd/2,0,v,{d:.08,prio:1})}}}

// ---------------------------------------------------------------------------------
// Le style
// ---------------------------------------------------------------------------------
const BZ_V={moog:bzMoog,pluck:bzPluck,pulse:bzPulse,glass:bzGlass,synthi:bzSynthi,solina:bzSolina,choeur:bzChoir,orgue:bzOrgan,pedale:bzPedal,
 flute:bzFlute,odyssey:bzLead('odyssey'),ether:bzLead('ether'),
 bkick:bzKick,bhat:bzHat,bohat:bzOhat,bride:bzRide,bclap:bzClap,bsnare:bzSnare,btom:bzTom,bperc:bzPerc,bshaker:bzShaker,bcrash:bzCrash,
 vent:bzAtm('wind'),bande:bzAtm('tape'),espace:bzAtm('space')};

const BERLIN={
 id:'BERLIN',fam:'RYTHMES',bpm:124,div:4,swing:0,
 mix:{rv:.32,fb:.42,trim:3.2,dl:.75},
 kit:'909',
 transition:{piece:'filtre',style:'mix'},
 ens:{seqA:['moog','pulse','synthi'],seqB:['glass','pulse','pluck','synthi'],pad:['solina','choeur','orgue'],ped:['pedale'],lead:['odyssey','ether','flute'],atm:['vent','bande','espace'],
  kick:['bkick'],hat:['bhat'],ohat:['bohat'],ride:['bride'],clap:['bclap'],snare:['bsnare'],tom:['btom'],perc:['bperc'],shaker:['bshaker'],crash:['bcrash']},
 layers:{seqA:'b',seqB:'m',pad:'h',ped:'h',lead:'l',atm:'t'},   // batterie : réglée dans bzDrums sur k.lay('d'), pour que la danse puisse ramener le kick pendant un break
 prio:{kick:3,seqA:3,snare:2,clap:2,lead:2,seqB:2,pad:1,ped:1,hat:1,tom:1,ride:0,ohat:0,perc:0,shaker:0,atm:0,crash:1},
 voices:BZ_V,
 map:{bright:{light:.3,y:.7}},   // pencher le galet = ouvrir le filtre (le geste berlinois par excellence)

 // Q(nom, tempo, tonique MIDI, mode, forme, instruments, réglages, thème « degré:pas … »)
 // Réglages x : la/lb longueurs des deux séquences, ga/gb leurs générateurs, oa/ob octaves, kit batterie, rm grondement,
 // dk pompage, op mesures pour ouvrir le filtre, at atmosphère, ped pédale grave, pa/pb périodes des filtres (mesures), pw largeur PULSE
 pieces:[
  // 1. L'école de Berlin pure qui finit sur la piste : 16 contre 15, le filtre met 32 mesures à s'ouvrir, le kick n'arrive qu'à l'envol
  Q('ZEITRAFFER',116,45,'aeo','AUBE 8 ht e1|SEQUENCE 16 bht c0,0,5,5 e3|NAPPE 16 bmht c0,5,3,4 e4|VOL 16 dbmhl c0,0,5,5 e6|PONT 8 mht ! c5,3 e2|MONTEE 4 bmh ^ c4 e5|ENVOL 16 dbmhl c0,5,3,4 e8|@3',
   'seqA:moog seqB:glass pad:solina lead:odyssey atm:vent',{la:16,lb:15,ga:'roll',gb:'arp',ob:1,kit:'kos',rm:0,op:32,pa:8,pb:6,ped:1},'4:4 3:2 2:2 0:8 r:4 4:2 5:2 4:4 2:12'),
  // 2. Techno de bunker : kick qui gronde, basse roulante entre les kicks, boucle métallique de 7 pas, presque pas d'harmonie
  Q('BUNKER',132,41,'phr','KICK 8 d e3|GRONDEMENT 16 db e5|HYPNOSE 32 dbmt c0,0,0,1 e7|NOIR 8 ht ! e2|MONTEE 8 bt ^ e5|HYPNOSE 32 dbmlt c0,0,1,0 e9|@2',
   'seqA:moog seqB:synthi pad:orgue lead:ether atm:bande',{la:16,lb:7,ga:'rolling',gb:'stab',oa:0,ob:1,kit:'hyp',rm:.85,dk:.45,op:12,pa:4,pb:3},''),
  // 3. Techno mélodique sur la Spree : arpège PULSE 16 contre 12, cordes, clap sur 2 et 4, un thème qui chante
  Q('SPREE',124,50,'dor','INTRO 8 dt e2|PULS 16 dbm c0,0,3,3 e4|FLUSS 16 dbmh c0,3,5,4 e6|LICHT 8 mhl ! c5,3 e2|MONTEE 4 bmh ^ c4 e5|STROEMUNG 16 dbmhl c0,3,5,4 e8|@1',
   'seqA:pulse seqB:glass pad:solina lead:odyssey',{la:16,lb:12,ga:'arp',gb:'echo',ob:1,kit:'mel',rm:.25,dk:.35,op:24,pa:6,pb:8,pw:.25},'7:2 9:2 7:2 4:6 r:4 7:2 9:2 11:2 9:6 7:6'),
  // 4. Train de nuit : galop de basse, 8es régulières, la tonalité change à chaque gare
  Q('NACHTZUG',128,52,'aeo','ABFAHRT 8 db e3|FAHRT 16 dbm c0,0,-2,-2 e5|TUNNEL 4 b ! e2|FAHRT 16 dbmh t-2 c0,0,3,3 e6|NACHT 16 dbmhl t3 c0,5,3,4 e8|ANKUNFT 8 mht c0 e3|@1',
   'seqA:moog seqB:pulse pad:orgue lead:ether atm:bande',{la:16,lb:13,ga:'gallop',gb:'arp',ob:1,kit:'mot',rm:.15,op:16,pa:8,pb:5,pw:.4},''),
  // 5. Maison de verre : lydien lumineux, FM de verre 16 contre 11, chœur, flûte de bande
  Q('GLASHAUS',118,48,'lyd','GLAS 8 mt e2|PRISMA 16 dmh c0,1 e4|KRISTALL 16 dbmhl c0,1,4,3 e7|SPIEGEL 8 mhl ! c5 e2|MONTEE 4 bm ^ c1 e5|LICHTHOF 16 dbmhl c0,1,4,3 e8|@2',
   'seqA:pulse seqB:glass pad:choeur lead:flute atm:espace',{la:16,lb:11,ga:'arp',gb:'bell',ob:1,kit:'mel',rm:.12,op:16,pa:8,pb:6,pw:.5},'4:4 6:2 7:6 r:4 9:4 7:2 6:2 4:8'),
  // 6. Courant : industriel, kick saturé, boucle de 5 pas en anneau, claps dans la réverbe, montées sèches
  Q('STROM',136,43,'phr','STROM 8 d e4|FUNKEN 16 dbt e6|SPANNUNG 16 dbmt c0,0,1,0 e8|AUS 4 t ! e1|MONTEE 8 bmt ^ e6|STROMSCHLAG 32 dbmt c0,1,0,-2 e9|@1',
   'seqA:synthi seqB:pulse atm:bande',{la:16,lb:5,ga:'rolling',gb:'stab',oa:0,ob:1,kit:'ind',rm:1,dk:.6,op:8,pa:2,pb:3,pw:.07},''),
  // 7. Le mur : cosmique lent, pédale, orgue de chœur, chant éthéré ; le groove n'arrive qu'au milieu
  Q('MAUER',100,46,'dor','DUNKEL 8 ht e1|ORGEL 16 bht c0,0,3,3 e2|SCHWEBE 16 bmhl c0,3,-2,0 e4|PULS 16 dbmhl c0,3,-2,0 e7|STILLE 8 hl ! c0 e1|@2',
   'seqA:moog seqB:pluck pad:choeur lead:ether atm:espace',{la:16,lb:9,ga:'pedal',gb:'arp',ob:1,kit:'kos',op:48,pa:12,pb:7,ped:1},'0:6 2:2 4:8 3:4 2:4 -1:8'),
  // 8. Tempelhof : électro cassé en plein air, octaves qui sautent, 16 contre 9
  Q('TEMPELHOF',122,45,'mix','START 8 dm e3|PISTE 16 dbm c0,0,-3,-3 e5|HIMMEL 16 dbmhl c0,-3,4,0 e7|WOLKEN 8 mh ! c4 e2|MONTEE 4 bm ^ e5|HIMMEL 16 dbmhl c0,-3,4,0 e8|@1',
   'seqA:pulse seqB:synthi pad:solina lead:odyssey',{la:16,lb:9,ga:'octave',gb:'arp',ob:1,kit:'brk',rm:.1,op:16,pa:4,pb:6,pw:.36},'7:3 6:1 4:4 2:4 4:2 2:2 0:12'),
  // 9. Petit matin : fin de nuit, kick profond, cordes, flûte ; le filtre met 64 mesures à s'ouvrir
  Q('MORGENGRAUEN',120,42,'aeo','NACHT 8 dh e3|DAEMMERUNG 32 dbmh c0,0,-3,-3,-5,-5,-4,-4 e5|SONNE 32 dbmhl c0,-3,-5,-4 e7|STILLE 8 hl ! c-3 e2|MONTEE 4 bmh ^ c-4 e5|MORGEN 32 dbmhl c0,-3,-5,-4 e8|@1',
   'seqA:moog seqB:glass pad:solina lead:flute atm:vent',{la:16,lb:14,ga:'arp',gb:'echo',ob:1,kit:'hyp',rm:.4,dk:.3,op:64,pa:16,pb:6},'4:6 2:2 0:4 -1:4 0:8 r:8 4:4 7:4 6:8'),
  // 10. Cosmodrome : mineur harmonique, pédale sur 3 contre 4 (6 pas), compte à rebours puis orbite hypnotique
  Q('KOSMODROM',126,50,'hmin','COUNTDOWN 4 t e1|ZUENDUNG 8 bt ^ e3|ORBIT 16 dbm c0,0,5,5 e6|SCHWERELOS 16 mhl ! c5,4 e2|MONTEE 4 bm ^ c4 e6|WIEDEREINTRITT 32 dbmhl c0,5,4,4 e9|@2',
   'seqA:moog seqB:glass pad:orgue lead:ether atm:espace',{la:16,lb:6,ga:'pedal',gb:'arp',ob:1,kit:'hyp',rm:.55,dk:.35,op:16,pa:6,pb:4},'7:4 8:2 7:2 4:8 r:4 3:2 4:2 7:4 1:4 0:8')],

 init(k,P){const x=P.x,la=x.la||16,lb=x.lb||13;
  const st={n:0,ab:0,open:0,ride:0,crowd:0,pch:null,padLeft:0,bo:0,amb:0,lastSec:null,
   A:bzGen(k,x.ga||'roll',la),B:bzGen(k,x.gb||'arp',lb),
   hm:Array.from({length:16},(_,i)=>i%4==2?1:i%2?(k.rnd()<.6?.7:.3):(k.rnd()<.3?.5:.1)),
   ph:k.pick([3,5,5,7]),pr:Math.floor(k.rnd()*16),pp:k.pick([19,24,26,31,27]),
   theme:bzTheme(P.air),L:{mem:null,q:[],bars:0,ph:0}};
  st.L.mem=st.theme?st.theme.map(z=>({...z})):bzMotif(k,0);
  return st},

 section(k,st){const sec=k.sec;
  if(st.lastSec&&(st.lastSec.brk||st.lastSec.bld)&&k.lay('d'))k.note('crash',k.t,0,.55,{prio:1,nr:1});
    if(!k.hold&&k.lay('m')&&k.chance(.3))st.bo=k.pick([0,0,1,-1]);else if(sec.brk)st.bo=0;
  st.crowd=0;st.L.bars=0;st.lastSec={brk:!!sec.brk,bld:!!sec.bld}},

 bar(k,st){const sec=k.sec,x=k.P.x,M=k.M,barDur=k.sd*k.spb;st.ab++;
  // arche du filtre : s'ouvre sur x.op mesures, se referme au pont, remonte pendant la montée
  const nb=sec.b||1,bi=sec.bi||0,arc=bzCl(st.ab/(x.op||16)),f=sec.brk?.45:sec.bld?.45+.55*((bi+1)/nb):1;st.open+=(arc*f-st.open)*.3;
  st.amb=M.amb||0;
  // « le public ramène le kick » : pendant un break, si on danse avec le galet deux mesures de suite, le kick revient
  if(sec.brk&&(M.dance||0)>.55)st.crowd++;else if(!sec.brk)st.crowd=0;
  // nappe : un accord par changement d'harmonie, tenu tant que l'harmonie ne change pas (au plus 8 mesures)
  const chs=sec.ch||[0],pos=bi,ch=k.chord||0;st.padLeft--;
  if(k.lay('h')&&(ch!==st.pch||st.padLeft<=0||bi==0)){let run=1;while(run<8&&pos+run<nb&&chs[(pos+run)%chs.length]===ch)run++;
   const d=run*barDur+.2,b=Math.max(.15,M.bright),vw=b>.5?'a':'o';
   [ch,ch+2,ch+4,ch+6].forEach((dd,i)=>{if(i<3||M.tension>.4||x.ga=='pedal')k.note('pad',k.t+i*.03,k.deg(dd,1),(sec.brk?.15:.11)*(i==3?.7:1),{d,a:Math.min(1.6,barDur*.5),cut:900+b*2600,vw,pan:(i-1.5)*.3})});
   if(x.ped)k.note('ped',k.t,k.deg(0,-1),.1,{d:d+1,a:2});st.pch=ch;st.padLeft=run}
  else if(!k.lay('h'))st.pch=null;
  // atmosphère : une nappe de bruit toutes les 8 mesures
  if(k.lay('t')&&(pos%8==0))k.note('atm',k.t,k.deg(0,2),.09,{d:barDur*8});
  // chant : appel (mesure 0), réponse (mesure 2) ; retour au thème toutes les 4 phrases ; la mémoire dérive avec « drift »
  if(k.lay('l')){const lb=st.L.bars++,ph=lb%4;
   if(ph==0||ph==2){const L=st.L;if(ph==0){L.ph++;if(st.theme&&L.ph%4==1&&!L.user)L.mem=st.theme.map(z=>({...z}));
     else if(!k.hold&&k.chance(.25+.6*(M.drift||0))){const z=L.mem[Math.floor(k.rnd()*L.mem.length)];z.d=bzCl(z.d+k.pick([-2,-1,1,2]),-3,12)}}
    const tr=ph==2?k.pick([2,-1,3,0]):0,src=L.mem;
    src.forEach((z,i)=>{let d=z.d+tr;if(ph==2&&i==src.length-1)d=ch+k.pick([0,2,4]);L.q.push({at:st.n+z.o,d,l:z.l,gl:i>0&&Math.abs(d-(src[i-1].d+tr))<=2&&src[i-1].o+src[i-1].l>=z.o})})}}
  if(!k.lay('l'))st.L.q=[]},

 step(k,st){const s=k.s,t=k.t,M=k.M,x=k.P.x,sec=k.sec||{},E=bzCl(M.energy),ch=k.chord||0;   // ~0,9 au sommet d'une pièce quand on est assis, 1 dès qu'on danse
  const n=st.n,sd=k.sd;st.ride*=.985;
  // filtres : chaque séquence sur sa propre horloge (pa/pb mesures), plus l'arche, la lumière/inclinaison, la caresse
  const lfoA=.5+.5*Math.sin(n/(k.spb*(x.pa||8))*Math.PI*2),lfoB=.5+.5*Math.sin(n/(k.spb*(x.pb||6))*Math.PI*2+1.7);
  const fA=bzCl(.07+.5*st.open+.25*M.bright+.13*lfoA+.14*st.ride+.06*E),fB=bzCl(.15+.42*st.open+.25*M.bright+.16*lfoB+.12*st.ride);
  const cutA=70*Math.pow(2,fA*6.7),cutB=110*Math.pow(2,fB*6.2),q=4+9*(M.tension||0)+5*st.ride;
  // batterie (le kick suit la couche d, ou revient si l'on danse pendant le break)
  const kickOn=k.lay('d')||st.crowd>=2;bzDrums(k,st,E,kickOn);
  // séquence A (couche b) : la colonne vertébrale, jouée telle quelle (la répétition d'abord)
  if(k.lay('b')){const a=st.A[n%st.A.length];
   if(a.g){const m=k.deg(a.d+ch,x.oa??-1)+12*a.o,acc=a.a?1:0,dur=x.ga=='offbeat'?sd*1.6:x.ga=='rolling'?sd*.75:sd*1.05;
    const o={d:dur,cut:cutA*(1+.5*acc),q,em:2.4+2.5*acc+2*(M.tension||0),acc,pan:-.08,dl:x.kit=='kos'?.12:.04,rv:.06,pw:x.pw??.4,prio:3};
    k.note('seqA',t,m,.2*(1+.25*acc),o);
    // ratchets : à haute énergie (ou à la fin d'une montée) un accent se répète en triples croches
    if(acc&&!k.hold&&((E>.8&&k.chance(.3))||(sec.bld&&sec.bi==(sec.b||1)-1&&s>=8)))k.note('seqA',t+sd/2,m,.15,{...o,d:sd*.45})}}
  // séquence B (couche m) : plus courte, elle glisse contre A et revient en phase toutes les ppcm(la, lb) doubles croches
  if(k.lay('m')){const b=st.B[n%st.B.length],arp=x.gb=='arp';
   if(b.g&&(arp?k.chance(.55+.6*(M.density??E)):k.chance(.7+.3*(M.density??E)))){const m=k.deg(b.d+ch,(x.ob??1)+st.bo);
    k.note('seqB',t,m,.13*(b.a?1.25:1),{d:x.gb=='bell'?sd*6:x.gb=='echo'?sd*3:sd*1.4,cut:cutB*(b.a?1.4:1),q:q*.7,em:3,acc:b.a,pan:(n%2?.38:-.3),dl:x.gb=='echo'||x.gb=='bell'?.5:.28,rv:.22,pw:x.pw??.3,prio:2});}}
  // chant
  if(st.L.q.length){const L=st.L;for(let i=L.q.length-1;i>=0;i--){const z=L.q[i];if(z.at==n){k.note('lead',t,k.deg(z.d,x.ol??1),.13,{d:z.l*sd*.97,gl:z.gl,cut:600+2400*M.bright,prio:2});L.q.splice(i,1)}else if(z.at<n)L.q.splice(i,1)}}
  st.n++},

 vary(k,st,amt){const N=1+Math.floor(amt*3);for(let i=0;i<N;i++){
  const B=st.B,j=Math.floor(k.rnd()*B.length);if(k.chance(.5))B[j].g=!B[j].g;else B[j].d=bzCl(B[j].d+k.pick([-2,-1,1,2]),-2,11);
  if(k.chance(.25)){const A=st.A,a=A[1+Math.floor(k.rnd()*(A.length-1))];if(a.d!==0||k.chance(.5))a.d=k.pick([0,0,7,4,2,-1])}
  if(k.chance(.3))st.pr=(st.pr+k.pick([1,2,3]))%16;if(k.chance(.2))st.ph=k.pick([3,5,7])}
  if(!B_has(st.B))st.B[0].g=true},

 fill(k,st){const t=k.t,sd=k.sd,kit=k.P.x.kit||'hyp';
  if(kit=='kos'||kit=='mot')for(let i=0;i<6;i++)k.note('tom',t+i*sd*2,k.key-12+[12,9,7,5,2,0][i],.55,{pan:.4-i*.16,rv:.3,prio:1});
  else if(kit=='mel'){for(let i=0;i<8;i++)k.note('clap',t+i*sd,0,.15+.06*i,{rv:.25,prio:1});k.note('ohat',t+sd*8,0,.5,{nr:1,prio:0})}
  else if(kit=='brk'){[0,3,6,8,10,12,13,14,15].forEach((o,i)=>k.note(i%3?'snare':'kick',t+o*sd,36,.5+.04*i,{prio:2}))}
  else{for(let i=0;i<8;i++)k.note('snare',t+i*sd,0,.12+.07*i,{d:.08,rv:.2,prio:1});if(k.fx&&k.fx.throw)k.fx.throw(2)}
  if(!k.hold)BERLIN.vary(k,st,.5)},

 gesture(k,st,ev){
  if(ev.type=='stroke'){st.ride=Math.max(st.ride,bzCl(ev.speed??.6));return false}   // caresse : le filtre monte et résonne (on « chevauche » le filtre)
  if(ev.type=='tap3'&&ev.notes&&ev.notes.length>=3){st.L.mem=ev.notes.map((z,i,a)=>({d:z.d,o:z.o,l:Math.max(1,(a[i+1]?a[i+1].o:z.o+4)-z.o)}));st.L.user=true;return false}
  return false},

 free(k,st){const S=BZ_SH.get(k.bus.out);if(!S)return;const n=k.bus.ctx.currentTime;for(const M of Object.values(S.mono)){M.g.gain.cancelScheduledValues(n);M.g.gain.setTargetAtTime(0,n,.05)}}
};
function B_has(B){return B.some(s=>s.g)}
if(typeof GALET!=='undefined'&&GALET.style)GALET.style(BERLIN);
if(typeof window!=='undefined')window.GALET_BERLIN=BERLIN;
if(typeof module!=='undefined')module.exports=BERLIN;
})();
// ---------------------------------------------------------------------------------
// Coût sur ESP32 (budget « esp32 » de 12 voix) — pic typique d'une section pleine :
//  kick 1 (+ grondement = une réverbe courte en PSRAM, filtrée), séquence A 1 voix mono, séquence B 1-2 voix,
//  nappe 3 notes (4 si tension), chant 1 voix mono, charleston/ride/clap 2, perc 1 → 10 à 12 voix.
//  Portage : chaque voix devient un oscillateur PolyBLEP + filtre SVF (MOOG = 2 SVF en cascade, PULSE = PolyBLEP
//  rectangulaire, GLASS = FM 2 opérateurs, SYNTHI = produit de deux oscillateurs), SOLINA/CHOEUR/ORGUE = une
//  voix par note + un chœur d'ensemble partagé (3 lignes à retard), batterie = bruits précalculés en PSRAM.
// ---------------------------------------------------------------------------------
