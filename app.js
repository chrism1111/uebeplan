'use strict';
{
// ---------- Speicher ----------
const KEY='reinhardt-uebeplan-1', $=s=>document.querySelector(s), m=$('#m'), dlg=$('#dlg');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const NEU=()=>({v:1,folge:PLAN.map(t=>t.n),log:{},dienst:[],ton:true,gesichert:null,hz:STIMM.normal,stimmAus:false});
let geht=true, S=laden(), sicht='heute', offen=null, tick=null, lock=null, ac=null;
function pruef(o){ // nimmt nur gueltige Sicherungen an, neue Plantage kommen dazu
  if(!o||o.v!==1||typeof o.log!=='object'||!o.log||Array.isArray(o.log)||!Array.isArray(o.folge)) return null;
  const alle=PLAN.map(t=>t.n), r=Object.assign(NEU(),o); r.folge=[...new Set(o.folge)].filter(n=>alle.includes(n)); r.folge.push(...alle.filter(n=>!r.folge.includes(n)));
  if(!Array.isArray(r.dienst)) r.dienst=[]; r.hz=Math.max(STIMM.von,Math.min(STIMM.bis,+r.hz||STIMM.normal)); return r;
}
function laden(){ try{const t=localStorage.getItem(KEY); return t&&pruef(JSON.parse(t))||NEU();}catch(e){return NEU();} }
function sp(){ try{localStorage.setItem(KEY,JSON.stringify(S)); geht=true;}catch(e){geht=false;} }
const heute=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const dt=s=>s?s.split('-').reverse().join('.'):'';
const alt=s=>Math.round((new Date(heute()+'T12:00')-new Date(s+'T12:00'))/864e5);
// ---------- Plan ----------
const T=n=>PLAN.find(t=>t.n===n);
const naechster=()=>S.folge.find(n=>!S.log[n]?.fertig);
const L=n=>S.log[n]??={begonnen:heute(),kurz:false,ok:[],zeit:{},tempo:{},hilft:[],extra:[],pos:null};
const G=n=>S.log[n]||{ok:[],zeit:{},tempo:{},hilft:[],extra:[]};
const ue=n=>T(n).ue.filter(u=>!G(n).kurz||u.k);
const mi=(n,u)=>G(n).kurz?u.k:u.min;
const EXTRA=['Buzzing','Kiefer','Bleistift','35 Punkte'];
const NW={'2':'Halbe','4':'Viertel','4.':'Punktierte Viertel','8':'Achtel'};
const bpm=u=>u.bpm.map(b=>`${NW[b[0]]||b[0]} = ${b[1]}`).join(' · ');
const TOENE=[]; for(const [o,z] of [[2,"''"],[3,"'''"],[4,"''''"]]) for(const k of ['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B']) TOENE.push(k+z);
const HT=TOENE.slice(4,33); // E'' bis Ab''''
const fs=(n,seite)=>`forscore://open?path=${encodeURIComponent(T(n).pdf+'.pdf')}${seite?'&page='+seite:''}`;
// ---------- Uhr: rechnet mit der echten Zeit, laeuft also auch weiter, wenn forScore vorn ist ----------
let lauf=null, halt=null; // lauf {n,id,seit,art:'spiel'|'ruhe',vor,ziel}; halt = angehaltene Phase
const sek=(n,id)=>(G(n).zeit[id]||0)+(lauf&&lauf.n===n&&lauf.id===id?(Date.now()-lauf.seit)/1000:0);
const phase=()=>lauf?(lauf.vor||0)+(Date.now()-lauf.seit)/1000:halt?.vor||0;
function ton(){ try{ac??=new (window.AudioContext||webkitAudioContext)();ac.resume();}catch(e){} }
function start(n,id,art,vor,ziel){ stopp(); halt=null; L(n); lauf={n,id,seit:Date.now(),art,vor:vor||0,ziel}; S.lauf={n,id,seit:lauf.seit}; sp(); ton(); navigator.wakeLock?.request('screen').then(l=>{if(lauf)lock=l;else l.release();}).catch(()=>{}); }
function stopp(){ stimmMerk(); if(!lauf) return; const l=lauf; halt={art:l.art,vor:phase(),ziel:l.ziel}; L(l.n).zeit[l.id]=Math.round(Math.min(sek(l.n,l.id),(G(l.n).zeit[l.id]||0)+5400)); lauf=null; delete S.lauf; sp(); lock?.release?.().catch(()=>{}); lock=null; }
// ---------- Metronom ----------
let metro=null; // laeuft von selbst in den Spielphasen, der Knopf schaltet es je Uebung ab
const metroSoll=()=>{const {n,id}=offen,x=G(n).still?.[id];return x===undefined?!!(T(n).ue.find(u=>u.id===id).bpm.length||G(n).tempo[id]):!x;};
function metroAn(){ ton(); if(!ac||metro) return; let t=ac.currentTime+.08; const takt=()=>{const v=Math.max(20,Math.min(300,+($('#tp')?.value||0)||vorgabe())); if(t<ac.currentTime)t=ac.currentTime+.05; while(t<ac.currentTime+.2){const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=STIMM.klick;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.8,t+.002);g.gain.exponentialRampToValueAtTime(.0001,t+.05);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+.06);t+=60/v;}}; takt(); metro=setInterval(takt,50); }
function metroAus(){ clearInterval(metro); metro=null; }
function metroFolgt(){ const an=sicht==='ueben'&&lauf?.art==='spiel'&&metroSoll(); if(an&&!metro) metroAn(); else if(!an&&metro) metroAus(); }
// ---------- Stimmgeraet: hoert nur zu, waehrend geuebt wird. Nichts wird aufgenommen. ----------
let mik=null, mikStand='aus', stumm=0; // mik {strom,quelle,an,uhr,wert}
async function mikAn(){
  if(mik||mikStand==='wartet'||S.stimmAus||sicht!=='ueben') return; ton();
  if(!ac||!navigator.mediaDevices?.getUserMedia){mikStand='fehlt';stimmZeig(null);return;}
  mikStand='wartet'; stimmZeig(null);
  try{ const strom=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
    if(S.stimmAus||sicht!=='ueben'||document.hidden){strom.getTracks().forEach(t=>t.stop());mikStand='aus';return;}
    const quelle=ac.createMediaStreamSource(strom), an=ac.createAnalyser(); an.fftSize=4096; let k=quelle;
    for(const q of [.51,.6,.9,2.56]){const f=ac.createBiquadFilter();f.type='lowpass';f.frequency.value=STIMM.filter;f.Q.value=20*Math.log10(q);k.connect(f);k=f;} k.connect(an);
    const x=new Float32Array(4096), wert=new Stimmung(), zeiger=new Anzeige(); mik={strom,quelle,an,wert}; mikStand='an'; strom.getTracks()[0].onended=()=>{mikAus();stimmZeig(null);};
    mik.uhr=setInterval(()=>{ if(!offen||sicht!=='ueben') return; an.getFloatTimeDomainData(x); const t=performance.now()/1000, e=wert.mess(t,tonhoehe(x,ac.sampleRate),S.hz); stimmZeig(zeiger.mess(t,e.cent,e.note));
      if(e.plus&&lauf?.art==='spiel'&&t>stumm){const g=L(offen.n),z=(g.stimm??={})[offen.id]??=[0,0,0];e.plus.forEach((v,i)=>z[i]=Math.round((z[i]+v)*100)/100);g.neuStimm=1;} },50);
  }catch(e){ mikStand=e.name==='NotAllowedError'?'verboten':'fehlt'; }
  stimmZeig(null);
}
function mikAus(){ if(mik){clearInterval(mik.uhr);mik.quelle.disconnect();mik.strom.getTracks().forEach(t=>t.stop());mik=null;stimmMerk();} if(mikStand==='an')mikStand='aus'; }
function stimmMerk(){ for(const g of Object.values(S.log)) if(g.neuStimm){delete g.neuStimm;sp();} }
const sgPos=c=>61+c*37/STIMM.skala; // links davon steht der Tonname
const sgSkala=()=>[-STIMM.gelb,-STIMM.gruen,0,STIMM.gruen,STIMM.gelb].map(c=>`<i class="m${c?'':' o'}" style="left:${sgPos(c)}%"></i><em style="left:${sgPos(c)}%">${Math.abs(c)}</em>`).join('');
function stimmZeig(z){ const f=$('#sg'); if(!f) return;
  if(!z){f.className='';$('#sn').hidden=true;$('#sgn').textContent='';} else {const c=z.cent,nm=tonname(z.note);if($('#sgn').textContent!==nm)$('#sgn').textContent=nm;f.className=['gruen','gelb','rot'][z.farbe];$('#sn').hidden=false;$('#sn').style.left=sgPos(Math.max(-STIMM.skala,Math.min(STIMM.skala,c)))+'%';}
  const tx=mikStand==='an'?'':{aus:'Stimmgerät',wartet:'Mikrofon …',verboten:'Mikrofon gesperrt',fehlt:'kein Mikrofon'}[mikStand]; if($('#sx').textContent!==tx) $('#sx').textContent=tx; }
const anteile=g=>{const z=[0,0,0];for(const x of Object.values(g.stimm||{}))x.forEach((v,i)=>z[i]+=v);const s=z[0]+z[1]+z[2];if(s<1)return null;const p=z.map(v=>v/s*100),o=p.map(Math.floor);[0,1,2].sort((a,b)=>(p[b]-o[b])-(p[a]-o[a])).slice(0,100-o[0]-o[1]-o[2]).forEach(i=>o[i]++);return {p:o,s};};
const stimmBalken=g=>{const a=anteile(g);return a?`<div class="sb" role="img" aria-label="Grün ${a.p[0]}, gelb ${a.p[1]}, rot ${a.p[2]} Prozent">${['gruen','gelb','rot'].map((k,i)=>a.p[i]?`<i class="${k}" style="flex:${a.p[i]} 1 0"></i>`:'').join('')}</div><div class="sp"><span><b>${a.p[0]} %</b> grün</span><span><b>${a.p[1]} %</b> gelb</span><span><b>${a.p[2]} %</b> rot</span></div>`:'';};
const hzWahl=()=>`<div class="z"><button class="l" data-a="hz" data-d="-1" aria-label="1 Hz tiefer" ${S.hz<=STIMM.von?'disabled':''}>−</button><b style="min-width:74px;text-align:center">${S.hz} Hz</b><button class="l" data-a="hz" data-d="1" aria-label="1 Hz höher" ${S.hz>=STIMM.bis?'disabled':''}>+</button><button class="l" data-a="stimmweg">${S.stimmAus?'Einblenden':'Ausblenden'}</button></div>`;
const vorgabe=()=>{const u=offen&&T(offen.n)?.ue.find(x=>x.id===offen.id);return parseInt((u?.bpm[0]?.[1]||'60').replace(/^\D+/,''))||60;};
// ---------- Noten: PDFs liegen nur auf dem Geraet (IndexedDB) ----------
const DB=new Promise((ok,nein)=>{try{const q=indexedDB.open('reinhardt-noten',1);q.onupgradeneeded=()=>q.result.createObjectStore('pdf');q.onsuccess=()=>ok(q.result);q.onerror=()=>nein(q.error);}catch(e){nein(e);}}); DB.catch(()=>{});
const db=async(art,fn)=>{const d=await DB;return new Promise((ok,nein)=>{const t=d.transaction('pdf',art),q=fn(t.objectStore('pdf'));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>nein(t.error);});};
let da=new Set(), blatt={k:null,doc:null,s:1,von:1,bis:1,auftrag:0};
const holDa=()=>db('readonly',o=>o.getAllKeys()).then(k=>{da=new Set(k);}).catch(()=>{});
const pdfName=n=>{const k=n.normalize('NFC'),z=/^(\d{3})-Reinhardt Tag (\d+)_/.exec(k);return z&&+z[1]===+z[2]&&+z[1]>0?+z[1]:/^000-Reinhardt Täglich/.test(k)?'taeglich':null;};
async function einlesen(files){
  let gut=0,weg=0,fehl=0; const alle=[...files];
  for(const f of alle){ const k=pdfName(f.name); if(k===null){weg++;continue;} sm(`${gut+1} von ${alle.length} …`);
    try{const b=await f.arrayBuffer(); if(new TextDecoder().decode(b.slice(0,5))!=='%PDF-') throw 0; await db('readwrite',o=>o.put(b,k)); gut++;}catch(e){fehl++;} }
  await holDa(); blatt.k=null; mal(); sm(`${gut} PDFs eingelesen.${weg?` ${weg} andere Dateien übersprungen.`:''}${fehl?` ${fehl} konnten nicht gespeichert werden.`:''}`);
}
const bilder=new Map(); // fertig gezeichnete Seiten, hoechstens 5
function doku(k){ if(blatt.k!==k){ blatt.doc?.then(d=>d.destroy()).catch(()=>{}); bilder.clear(); blatt.k=k; pdfjsLib.GlobalWorkerOptions.workerSrc='pdfjs/pdf.worker.min.js'; blatt.doc=db('readonly',o=>o.get(k)).then(b=>pdfjsLib.getDocument({data:b,isEvalSupported:false}).promise); } return blatt.doc; }
function bild(k,s,bw,bh){ // Leinwand der Seite, passend fuer bw x bh
  const id=[k,s,bw,bh].join(); if(bilder.has(id)){const b=bilder.get(id);bilder.delete(id);bilder.set(id,b);return b;}
  const b=doku(k).then(async d=>{ const p=await d.getPage(s), v=p.getViewport({scale:1}), w=Math.floor(bh?Math.min(bw,bh*v.width/v.height):Math.min(bw,1100)), vp=p.getViewport({scale:w/v.width*Math.min(3,devicePixelRatio||1)}), c=document.createElement('canvas');
    c.width=vp.width; c.height=vp.height; await p.render({canvasContext:c.getContext('2d'),viewport:vp}).promise; c.id='blatt'; c.style.width=w+'px'; c.setAttribute('role','img'); c.setAttribute('aria-label','Noten, Seite '+s); c.dataset.s=s; return c; });
  b.catch(()=>bilder.delete(id)); bilder.set(id,b); while(bilder.size>5) bilder.delete(bilder.keys().next().value); return b;
}
function hebeHervor(b,s){ // stehen mehrere Uebungen auf der Seite, werden die anderen blass
  const f=b.parentNode; f.querySelectorAll('.blass').forEach(x=>x.remove()); if(sicht!=='ueben') return;
  const h=b.offsetHeight/100, decke=(a,e,k)=>{const i=document.createElement('i');i.className=k;i.style.cssText=`left:${b.offsetLeft}px;width:${b.offsetWidth}px;top:${b.offsetTop+a*h}px;height:${(e-a)*h}px`;f.append(i);};
  decke(96.7,100,'blass zu2'); // die Minuten am Seitenfuss gelten nicht mehr, in der App stehen die neuen
  const l=T(offen.n).ue, y=l.find(u=>u.id===offen.id).y?.[s]; if(!y) return;
  for(const u of l) if(u.id!==offen.id&&u.y?.[s])decke(...u.y[s],'blass');
  const ub=$('#ub').offsetHeight, wo=f.offsetTop+b.offsetTop+y[1]*h; if(!offen.da&&wo>innerHeight) scrollTo(0,f.offsetTop+b.offsetTop+y[0]*h-ub-4); offen.da=1;
}
async function zeichne(k,s){
  const nr=++blatt.auftrag, c=$('#blatt'); if(!c) return;
  const bw=c.parentNode.clientWidth, bh=innerHeight>innerWidth?innerHeight-c.parentNode.offsetTop-6:0;
  try{ const b=await bild(k,s,bw,bh); if(nr!==blatt.auftrag||!$('#blatt')) return; $('#blatt').replaceWith(b); hebeHervor(b,s);
    const d=await doku(k); for(const x of [s+1,s-1]) if(nr===blatt.auftrag&&x>1&&x<=d.numPages) await bild(k,x,bw,bh);
  }catch(e){ if(nr===blatt.auftrag&&$('#bm')){ $('#bm').textContent='Diese Seite lässt sich nicht anzeigen. Lies das PDF unter „Noten“ noch einmal ein.'; blatt.k=null; } }
}
function seite(k,von,bis,s){ Object.assign(blatt,{von,bis,s:Math.max(von,Math.min(bis,s))}); const t=$('#sz'); if(t) t.textContent=bis>von?`Seite ${blatt.s-von+1} von ${bis-von+1}`:''; for(const [i,x] of [['#bz',von],['#bv',bis]]) if($(i)) $(i).disabled=blatt.s===x; zeichne(k,blatt.s); }
const blaettern=d=>{const k=sicht==='ueben'?offen.n:sicht==='lesen'?'taeglich':null; if(k===null||!da.has(k)) return false; const z=blatt.s+d; if(z<blatt.von||z>blatt.bis) return true; seite(k,blatt.von,blatt.bis,z); scrollTo(0,0); return true;};
const notenfeld=()=>`<div class="bf"><div id="blatt" class="leer"></div><p class="g" id="bm"></p></div>`;
function pling(z){ stumm=performance.now()/1000+z*.35+.5; if(!S.ton||!ac) return; try{[0,.35,.7].slice(0,z).forEach(t=>{const o=ac.createOscillator(),g=ac.createGain(),a=ac.currentTime+t;o.frequency.value=660;g.gain.setValueAtTime(.0001,a);g.gain.exponentialRampToValueAtTime(.25,a+.02);g.gain.exponentialRampToValueAtTime(.0001,a+.3);o.connect(g).connect(ac.destination);o.start(a);o.stop(a+.32);});}catch(e){} }
const mmss=s=>{const v=s<0?'+':'';s=Math.abs(v?Math.floor(s):Math.ceil(s));return v+Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
// ---------- Ansichten ----------
function zeig(s,o){ if(s!=='ueben'){metroAus();mikAus();} sicht=s; offen=o??null; mal(); scrollTo(0,0); }
function mal(){
  clearInterval(tick); tick=null; $('#nav').hidden=['ueben','lesen'].includes(sicht); $('#nav').style.display=$('#nav').hidden?'none':''; m.className=sicht;
  for(const b of $('#nav').children) b.setAttribute('aria-current',b.dataset.s===sicht);
  m.innerHTML=(geht?'':'<p class="hin">Speichern klappt in diesem Fenster nicht. Einträge gehen beim Schließen verloren.</p>')+({heute:vHeute,ueben:vUeben,eintrag:vEintrag,plan:vPlan,verlauf:vVerlauf,sichern:vSichern,noten:vNoten,lesen:vLesen})[sicht]();
  if(sicht==='ueben'){ stimmZeig(null); uhr(); tick=setInterval(uhr,250); if(da.has(offen.n)){const u=T(offen.n).ue.find(x=>x.id===offen.id);seite(offen.n,u.s,u.e,offen.seite||u.s);} }
  if(sicht==='lesen'&&da.has('taeglich')) seite('taeglich',1,3,offen.s);
}
function kopf(n){const t=T(n);return `<div class="kopf"><h1>Tag ${n}</h1><div>${t.art} · ${esc(t.buch)}${t.start?`<br>Startton ${esc(t.start)}`:''}</div></div>`;}
function leiste(n,akt){return `<div class="leiste" aria-hidden="true">${ue(n).map(u=>`<i class="${G(n).ok.includes(u.id)?'f':u.id===akt?'a':''}" style="flex:${mi(n,u)} 1 0"></i>`).join('')}</div>`;}
const weiter=n=>{const l=ue(n),p=l.find(u=>u.id===G(n).pos);return p&&!G(n).ok.includes(p.id)?p:l.find(u=>!G(n).ok.includes(u.id));};
function vHeute(){
  const n=naechster();
  if(!n) return `<div class="kopf"><h1>Geschafft</h1><div>${PLAN.length} von ${PLAN.length} Tagen</div></div><p>Du hast alle Tage abgeschlossen. Unter „Verlauf“ findest du deine Einträge.</p>`;
  const g=G(n), l=ue(n), w=weiter(n), rest=l.filter(u=>!g.ok.includes(u.id)).reduce((a,u)=>a+mi(n,u),0), angef=l.some(u=>g.ok.includes(u.id)||g.zeit[u.id]);
  const dh=S.dienst.find(d=>d.d===heute()), hart=S.dienst.some(d=>d.art==='schweres Konzert'&&alt(d.d)>=0&&alt(d.d)<=1), i=S.folge.indexOf(n), lt=hart&&T(n).art==='schwer'&&!angef?S.folge.slice(i+1).find(x=>T(x).art==='leicht'&&!S.log[x]?.fertig):0;
  const nw=[...Object.values(S.log)].filter(x=>x.fertig).length, sich=nw&&(!S.gesichert||alt(S.gesichert)>=7);
  return kopf(n)+
  (da.has(n)?'':`<div class="hin"><p>Die Noten für Tag ${n} sind noch nicht in der App.</p><button data-a="s" data-s="noten">Noten einlesen</button></div>`)+
  (dh?`<div class="hin"><p><b>Heute: ${esc(dh.art)}.</b> Nur locker warmspielen. Tag ${n} wartet, bis du wieder übst.</p><button class="l" data-a="dienstweg">Eintrag löschen</button></div>`:'')+
  (lt?`<div class="hin"><p>Nach einem schweren Konzert ist ein leichter Tag besser. Du kannst Tag ${lt} vorziehen, Tag ${n} kommt danach. Nimm als Startton G'.</p><button data-a="tausch" data-n="${n}" data-x="${lt}">Tag ${lt} vorziehen</button></div>`:'')+
  `<div class="z" role="group" aria-label="Länge"><button class="l" data-a="lang" data-k="0" aria-pressed="${!g.kurz}">Ganz, ${T(n).ges} min</button><button class="l" data-a="lang" data-k="1" aria-pressed="${!!g.kurz}">Kurz, ${T(n).kges} min</button><span class="g w">${angef?`Noch ${rest} von ${l.reduce((a,u)=>a+mi(n,u),0)} Minuten`:'Pausen sind eingerechnet'}</span></div>`+
  leiste(n,w?.id)+
  `<div class="z" style="margin:14px 0 20px">${w?`<button class="v" data-a="ueben" data-id="${esc(w.id)}">${angef?'Weiter':'Anfangen'}: ${esc(w.t)}</button>`:`<button class="v" data-a="eintrag" data-n="${n}">Tag ${n} abschließen</button>`}<a class="k" href="${fs(n)}">Noten in forScore</a>${S.log[n]?`<button class="l" data-a="neutag" data-n="${n}">Tag neu anfangen</button>`:''}</div>`+
  `<ul>${l.map(u=>zeile(n,u,w)).join('')}</ul>`+
  `<h2>Außerdem, ohne Trompete</h2><div class="z">${EXTRA.map(x=>`<button class="l" role="checkbox" data-a="extra" data-x="${x}" aria-checked="${g.extra.includes(x)}">${x}</button>`).join('')}</div>`+
  `<p class="g" style="margin-top:10px">Schwerpunkt heute: Punkt ${T(n).sp[0]}, ${esc(T(n).sp[1])}. ${da.has('taeglich')?'':'Anleitungen stehen im PDF „Täglich“.'}</p>`+
  (da.has('taeglich')?'<div class="z"><button class="l" data-a="lesen" data-n="2">Anleitung ohne Trompete</button><button class="l" data-a="lesen" data-n="3">35 Punkte lesen</button></div>':'')+
  `<h2>Heute Dienst?</h2><div class="z">${['Probe','Konzert','schweres Konzert'].map(x=>`<button class="l" data-a="dienst" data-x="${x}" aria-pressed="${dh?.art===x}">${x[0].toUpperCase()+x.slice(1)}</button>`).join('')}</div>`+
  (w&&angef?`<h2>Früher aufhören</h2><p class="g">Der Stand bleibt gespeichert, du machst beim nächsten Mal hier weiter. Oder du schließt den Tag trotzdem ab:</p><button class="l" data-a="eintrag" data-n="${n}">Tag ${n} abschließen</button>`:'')+
  (sich?`<div class="hin"><p>${S.gesichert?`Letzte Sicherung am ${dt(S.gesichert)}.`:'Deine Einträge sind noch nicht gesichert.'}</p><button data-a="s" data-s="sichern">Jetzt sichern</button></div>`:'');
}
function zeile(n,u,w){const ok=G(n).ok.includes(u.id);return `<li class="u ${ok?'f':''} ${u===w?'j':''}"><button class="h" role="checkbox" aria-checked="${ok}" aria-label="${esc(u.t)} erledigt" data-a="haken" data-id="${esc(u.id)}"><span>${ok?'✓':''}</span></button><button class="n" data-a="ueben" data-id="${esc(u.id)}"><span><b>${esc(u.t)}</b>${G(n).kurz&&u.zus?`<small>${esc(u.zus)}</small>`:''}</span><span>${mi(n,u)?mi(n,u)+' min':'lesen'}</span></button></li>`;}
function vUeben(){
  const {n,id}=offen, l=ue(n), i=l.findIndex(u=>u.id===id), u=l[i], g=G(n), z=letztes(n,u.t), hat=da.has(n);
  return `<div id="ub" class="${S.stimmAus?'':'sg'}"><div class="kz"><button class="l" data-a="s" data-s="heute" aria-label="Zur Übersicht">Übersicht</button>
   <div class="w ti"><b>${esc(u.t)}</b><small>${[u.tempo,bpm(u)].filter(Boolean).map(esc).join(' · ')}${g.kurz&&u.zus?` · <b>${esc(u.zus)}</b>`:''}</small></div><span class="nr"><b>${i+1}</b> von ${l.length}</span></div>
   <div class="z">
   ${S.stimmAus?'':`<button id="sg" data-a="stimm" aria-label="Stimmgerät, ${S.hz} Hz"><b id="sgn"></b>${sgSkala()}<i class="n" id="sn" hidden></i><span id="sx"></span><small>${S.hz}</small></button>`}
   <div class="uz"><b id="uhr" role="timer"></b><small id="ut"></small></div>
   <button id="ss" class="v" data-a="ss"><span id="st"></span><small id="sk"></small></button><button id="ha" class="l" data-a="halt">Pause</button><button id="me" class="l" data-a="metro" aria-pressed="${metroSoll()}">Metronom</button><button class="l" data-a="fertig">Erledigt</button></div><div class="um"><i id="um"></i></div></div>
  ${z?`<p class="zu">Letztes Mal: ${z}</p>`:''}
  ${hat?notenfeld()+(u.e>u.s?`<div class="z bl"><button class="l" id="bz" data-a="bl" data-d="-1">Zurück blättern</button><span id="sz"></span><button class="l" id="bv" data-a="bl" data-d="1">Weiter blättern</button></div>`:''):`<div class="hin"><p>Die Noten für Tag ${n} sind noch nicht in der App. ${esc(u.buch)}, im Tages-PDF Seite ${u.s}.</p><div class="z"><button data-a="s" data-s="noten">Noten einlesen</button><a class="k" href="${fs(n,u.s)}">In forScore öffnen</a></div></div>`}
  <div class="unten"><div class="feld"><label for="tp">Dein Tempo heute, auch für das Metronom</label><div class="z"><button class="l" data-a="tm" data-d="-2" aria-label="2 langsamer">−2</button><input id="tp" inputmode="numeric" maxlength="3" style="width:96px;text-align:center" value="${esc(g.tempo[id]||'')}" placeholder="${vorgabe()}"><button class="l" data-a="tm" data-d="2" aria-label="2 schneller">+2</button></div></div>
  <div class="feld"><label for="merk">Bis hierher ohne Kraft</label><input id="merk" maxlength="80" placeholder="zum Beispiel: Zeile 5, E'''" value="${esc(g.merk?.[id]||'')}"></div>
  <div class="feld" id="hz"><span>Stimmgerät</span>${hzWahl()}</div>
  <div class="feld"><div class="z"><button class="l" data-a="hilft" aria-pressed="${g.hilft.includes(id)}">Hilft mir</button>${hat?`<a class="k" href="${fs(n,u.s)}" style="border-color:var(--li)">In forScore öffnen</a>`:''}<span class="g">${esc(u.buch)}</span></div></div>
  <div class="z" style="justify-content:space-between"><button class="l" data-a="geh" data-d="-1" ${i?'':'disabled'}>Vorige Übung</button><span class="g">Übung ${i+1} von ${l.length}</span><button class="l" data-a="geh" data-d="1" ${i<l.length-1?'':'disabled'}>Nächste Übung</button></div></div>`;
}
function letztes(n,t){ // letzter Eintrag zu derselben Uebung an einem anderen Tag
  const v=Object.entries(S.log).filter(([k])=>+k!==n&&T(+k)).flatMap(([k,x])=>T(+k).ue.filter(u=>u.t===t&&(x.tempo?.[u.id]||x.merk?.[u.id])).map(u=>[x.fertig||x.begonnen,x.merk?.[u.id],x.tempo?.[u.id]])).sort((a,b)=>a[0]<b[0]?1:-1)[0];
  return v?[v[1]&&'bis '+esc(v[1]),v[2]&&'Tempo '+esc(v[2])].filter(Boolean).join(' · '):'';
}
function uhr(){
  if(sicht!=='ueben') return; const {n,id}=offen,u=ue(n).find(x=>x.id===id),z=mi(n,u)*60,s=sek(n,id),r=z-s,ph=phase(),art=lauf?.art||halt?.art;
  $('#uhr').textContent=z?mmss(r):'lesen'; $('#um').style.width=(z?Math.min(100,s/z*100):0)+'%';
  const ruhe=art==='ruhe', rest=ruhe?((lauf||halt).ziel||0)-ph:0;
  const an=ruhe&&!!lauf, tx=!lauf?(s?'Weiter':'Start'):an?'Ausruhen '+mmss(Math.max(0,rest)):'Ausruhen';
  if($('#st').textContent!==tx) $('#st').textContent=tx; $('#sk').textContent=an?'antippen: gleich spielen':''; $('#ss').classList.toggle('r',an); $('#ss').style.setProperty('--w',an&&lauf.ziel?Math.max(0,rest/lauf.ziel*100)+'%':'0%'); $('#ha').disabled=!lauf;
  $('#ut').textContent=!art?(s?'angehalten':(z?'mit Pausen':'in den Pausen')):ruhe?(lauf?'Ansatz ruht':'angehalten'):`gespielt ${mmss(Math.floor(ph))}`;
  metroFolgt(); $('#ub').classList.toggle('ruht',ruhe&&!!lauf&&rest>0);
  if(lauf&&ruhe&&rest<=0){if(rest>-3)pling(1);start(n,id,'spiel',-rest);uhr();return;} // nach der Ruhezeit von selbst weiter
  if(lauf&&z&&r<=0&&!lauf.p){lauf.p=1;if(r>-3)pling(3);}
}
function vEintrag(){
  const n=offen.n,g=L(n),fehlt=ue(n).filter(u=>!g.ok.includes(u.id)).length;
  return `<div class="kopf"><h1>Tag ${n}</h1><div>${g.fertig?'Eintrag vom '+dt(g.fertig):'Abschluss'}</div></div>
  ${fehlt&&!g.fertig?`<p>${fehlt} ${fehlt===1?'Übung ist':'Übungen sind'} noch offen. Du kannst den Tag trotzdem abschließen.</p>`:''}
  <div class="feld"><label for="hoch">Höchster lockerer Ton</label><select id="hoch"><option value="">nicht notiert</option>${HT.map(t=>`<option ${g.hoch===t?'selected':''}>${t}</option>`).join('')}</select><small>Notiert für Bb-Trompete. C''' ist das hohe C.</small></div>
  <div class="feld"><span>Ansatz heute (1 = müde, 5 = sehr gut)</span><div class="z stufen">${[1,2,3,4,5].map(x=>`<button class="l" data-a="ansatz" data-x="${x}" aria-pressed="${g.ansatz===x}">${x}</button>`).join('')}</div></div>
  ${anteile(g)?`<div class="feld"><span>So hast du gestimmt</span>${stimmBalken(g)}<small>Gemessen an ${mmss(Math.round(anteile(g).s))} Minuten gehaltener Töne. Grün bis ${STIMM.gruen} Cent, gelb bis ${STIMM.gelb} Cent, darüber rot.</small></div>`:''}
  <div class="feld"><label for="notiz">Notiz</label><textarea id="notiz">${esc(g.notiz)}</textarea></div>
  <div class="z"><button class="v" data-a="zu">${g.fertig?'Fertig':`Tag ${n} abschließen`}</button><button class="l" data-a="s" data-s="${g.fertig?'verlauf':'heute'}">Zurück</button>${g.fertig?`<button class="l" data-a="wieder">Tag wieder öffnen</button><button class="l" data-a="neutag" data-n="${n}">Tag neu anfangen</button>`:''}</div>`;
}
function vPlan(){
  const j=naechster();
  return `<div class="kopf"><h1>Plan</h1><div>Tag 1–${PLAN.length}</div></div><ul>${S.folge.map(n=>{const t=T(n),g=S.log[n];return `<li class="u ${g?.fertig?'f':''} ${n===j?'j':''}"><button class="n" data-a="${g?.fertig?'eintrag':'wahl'}" data-n="${n}"><span><b>Tag ${n} · ${t.art}</b><small>${t.kern.map(esc).join(', ')}</small></span><span>${g?.fertig?'✓ '+dt(g.fertig).slice(0,6):n===j?'als Nächstes':t.ges+' min'}</span></button></li>`;}).join('')}</ul>`;
}
function zeitTabelle(){ // geplant gegen gebraucht, nur abgehakte Uebungen mit Timer
  const z={}; for(const [n,g] of Object.entries(S.log)) if(T(+n)) for(const u of T(+n).ue){const s=g.zeit?.[u.id],p=mi(+n,u); if(s>=30&&p&&g.ok?.includes(u.id)){const x=z[u.t]??={p:0,s:0,z:0};x.p+=p*60;x.s+=s;x.z++;}}
  const l=Object.entries(z).map(([t,x])=>({t,p:x.p/x.z,s:x.s/x.z,z:x.z})).sort((a,b)=>(b.s-b.p)-(a.s-a.p)); if(!l.length) return '';
  return `<h2>Zeiten</h2><p class="g">So lange hast du gebraucht, mit Ausruhen. Fett heißt: länger als geplant.</p><table class="zt"><tr><th>Übung</th><th>geplant</th><th>gebraucht</th></tr>${l.slice(0,40).map(x=>`<tr><td>${esc(x.t)}${x.z>1?` <small>${x.z}×</small>`:''}</td><td>${mmss(x.p)}</td><td>${x.s>x.p+20?`<b>${mmss(x.s)}</b>`:mmss(x.s)}</td></tr>`).join('')}</table>`;
}
function vVerlauf(){
  const f=Object.entries(S.log).filter(([n,g])=>g.fertig&&T(+n)).map(([n,g])=>({n:+n,g})).sort((a,b)=>a.g.fertig<b.g.fertig?-1:a.g.fertig>b.g.fertig?1:a.n-b.n);
  if(!f.length) return `<div class="kopf"><h1>Verlauf</h1><div></div></div><p>Noch keine Einträge. Sobald du Tag ${naechster()} abschließt, siehst du hier Höhe, Ansatz und deine Notizen.</p>`+zeitTabelle();
  const hz={}; for(const x of Object.entries(S.log)) if(T(+x[0])) for(const id of x[1].hilft||[]){const u=T(+x[0]).ue.find(u=>u.id===id);if(u)hz[u.t]=(hz[u.t]||0)+1;}
  const min=Math.round(Object.values(S.log).reduce((a,g)=>a+Object.values(g.zeit||{}).reduce((b,s)=>b+s,0),0)/60), ho=f.filter(x=>HT.includes(x.g.hoch)), best=ho.reduce((a,x)=>HT.indexOf(x.g.hoch)>HT.indexOf(a)?x.g.hoch:a,'');
  return `<div class="kopf"><h1>Verlauf</h1><div>${f.length} von ${PLAN.length} Tagen</div></div><div class="wo"><div><strong>${esc(best||'–')}</strong>höchster lockerer Ton</div><div><strong>${min}</strong>Minuten mit Timer</div><div><strong>${S.dienst.length}</strong>${S.dienst.length===1?'Diensttag':'Diensttage'}</div></div>`+
  (ho.length>1?`<h2>Höchster lockerer Ton</h2>${kurve(ho.map(x=>[x.n,HT.indexOf(x.g.hoch)]),i=>HT[i])}`:'')+
  (f.filter(x=>x.g.ansatz).length>1?`<h2>Ansatz</h2>${kurve(f.filter(x=>x.g.ansatz).map(x=>[x.n,x.g.ansatz]),i=>i,1,5)}`:'')+
  ((st=>st.length?`<h2>Stimmung</h2>${st.length>1?`<p class="g">Anteil der gehaltenen Töne im grünen Bereich, in Prozent</p>${kurve(st.map(x=>[x.n,anteile(x.g).p[0]]),i=>i,0,100)}`:stimmBalken(st[0].g)}`:'')(f.filter(x=>anteile(x.g))))+
  (Object.keys(hz).length?`<h2>Hilft mir</h2><ul>${Object.entries(hz).sort((a,b)=>b[1]-a[1]).slice(0,12).map(([t,z])=>`<li class="u" style="justify-content:space-between;padding:10px 0"><b>${esc(t)}</b><span>${z}×</span></li>`).join('')}</ul>`:'')+
  zeitTabelle()+
  `<h2>Einträge</h2><ul>${f.slice().reverse().map(({n,g})=>`<li class="u"><button class="n" data-a="eintrag" data-n="${n}"><span><b>Tag ${n} · ${dt(g.fertig)}${g.kurz?' · kurz':''}</b><small>${[g.hoch&&'Höhe '+g.hoch,g.ansatz&&'Ansatz '+g.ansatz,anteile(g)&&'Stimmung '+anteile(g).p.join(' / ')+' %',g.notiz].filter(Boolean).map(esc).join(' · ')||'ohne Angaben'}</small></span><span>Ändern</span></button></li>`).join('')}</ul>`;
}
function kurve(p,name,lo,hi){ // Punkte (Tag, Wert) in Uebereihenfolge
  const W=760,H=190,y0=lo??Math.min(...p.map(a=>a[1]))-1,y1=hi??Math.max(...p.map(a=>a[1]))+1,x=i=>58+(W-84)*(p.length>1?i/(p.length-1):.5),y=v=>H-34-(H-54)*(v-y0)/(y1-y0),st=Math.max(1,Math.ceil(p.length/12)),ys=[];
  const s=Math.max(1,Math.ceil((y1-y0)/4)); for(let v=y0;v<=y1;v+=s) if(name(v)!==undefined) ys.push(v);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Verlauf">${ys.map(v=>`<line x1="50" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--li)"/><text x="42" y="${y(v)+5}" text-anchor="end">${esc(name(v))}</text>`).join('')}<polyline points="${p.map((a,i)=>x(i)+','+y(a[1])).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="2.5"/>${p.map((a,i)=>`<circle cx="${x(i)}" cy="${y(a[1])}" r="5" fill="var(--ink)"/>${i%st?'':`<text x="${x(i)}" y="${H-8}" text-anchor="middle">Tag ${a[0]}</text>`}`).join('')}</svg>`;
}
const fehlN=()=>PLAN.filter(t=>!da.has(t.n)).map(t=>t.n);
function vNoten(){const f=fehlN(),d=PLAN.length-f.length;return `<div class="kopf"><h1>Noten</h1><div>${d} von ${PLAN.length} Tagen</div></div>
  <p>Wähle deine Tages-PDFs und „000-Reinhardt Täglich.pdf“ aus. Sie liegen in iCloud Drive unter 09-Noten, 07-Uebungsbuecher, 00-Eigene Uebungshefte, Reinhardt Übeplan. Du kannst alle auf einmal markieren.</p>
  <p>Die Noten werden nur auf diesem Gerät gespeichert. Danach brauchst du dafür kein Internet mehr.</p>
  <div class="z"><label class="k" for="pdfs">PDFs auswählen</label><input id="pdfs" class="un" type="file" multiple accept="application/pdf,.pdf"></div><p class="g" id="sm" role="status" style="margin-top:10px"></p>
  <ul style="margin-top:20px"><li class="u" style="justify-content:space-between;padding:12px 0"><b>Tages-PDFs</b><span>${f.length?(d?'es fehlen Tag '+f.slice(0,8).join(', ')+(f.length>8?' …':''):'noch keine'):'✓ vollständig'}</span></li><li class="u" style="justify-content:space-between;padding:12px 0"><b>Täglich</b><span>${da.has('taeglich')?'✓':'fehlt'}</span></li></ul>
  ${da.size?'<p class="g" style="margin-top:16px">Hast du ein geändertes PDF bekommen, wähle nur dieses aus. Es ersetzt das alte.</p><button class="l" data-a="pdfweg">Noten vom Gerät löschen</button>':''}`;}
function vLesen(){return `<div class="z" style="padding:10px 0"><button class="l" data-a="s" data-s="heute">Übersicht</button><span class="w g" id="sz"></span><button class="l" id="bz" data-a="bl" data-d="-1">Zurück</button><button class="l" id="bv" data-a="bl" data-d="1">Weiter</button></div>${notenfeld()}`;}
function vSichern(){return `<div class="kopf"><h1>Sichern</h1><div>${S.gesichert?'zuletzt '+dt(S.gesichert):'noch nie gesichert'}</div></div>
  <p>Deine Einträge liegen nur auf diesem Gerät. Sichere sie einmal pro Woche als Datei in iCloud Drive. Wenn du die App oder die Safari-Daten löschst, holst du damit alle Einträge zurück. Die Noten liest du dann neu ein.</p>
  <div class="z"><button class="v" data-a="raus">Sicherung erstellen</button><button data-a="kopie">Als Text kopieren</button></div><p class="g" id="sm" role="status" style="margin-top:10px"></p>
  <h2>Zurückholen</h2><p class="g">Ersetzt alles, was gerade in der App steht.</p><div class="z"><label class="k" for="dat">Datei wählen</label><input id="dat" type="file" accept=".json,application/json,text/plain" class="un"></div>
  <div class="feld" style="margin-top:14px"><label for="txt">Oder Text einfügen</label><textarea id="txt"></textarea><button style="margin-top:8px" data-a="rein">Text übernehmen</button></div>
  <h2>Einstellung</h2><button class="l" data-a="ton" aria-pressed="${S.ton}">Ton, wenn die Zeit um ist</button>
  <h2>Von vorn anfangen</h2><p class="g">Löscht alle Einträge und beginnt wieder bei Tag 1. Die eingelesenen Noten bleiben.</p><button class="l" data-a="null">Alles zurücksetzen</button>`;}
// ---------- Sichern ----------
const inhalt=()=>JSON.stringify({...S,lauf:undefined,exportiert:heute()},null,1);
const sm=t=>{const e=$('#sm');if(e)e.textContent=t;};
const gemerkt=t=>{S.gesichert=heute();sp();mal();sm(t);};
async function raus(){
  const name=`Reinhardt-Uebedaten_${heute()}.json`, f=new File([inhalt()],name,{type:'application/json'});
  if(navigator.canShare?.({files:[f]})){ try{await navigator.share({files:[f]});gemerkt('Datei übergeben. Wähle „In Dateien sichern“, falls du das noch nicht getan hast.');return;}catch(e){if(e.name==='AbortError'){sm('Abgebrochen, nichts gesichert.');return;}} }
  if(window.self!==window.top){sm('Im Muster geht das Speichern als Datei nicht. Nimm hier „Als Text kopieren“.');return;}
  const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5e3);gemerkt('Datei heruntergeladen.');
}
async function kopie(){ try{await navigator.clipboard.writeText(inhalt());gemerkt('Kopiert. Füge den Text zum Beispiel in eine Notiz ein.');}catch(e){$('#txt').value=inhalt();$('#txt').select();sm('Kopieren ging nicht. Der Text steht unten im Feld und ist markiert.');} }
function rein(t){ let o=null; try{o=pruef(JSON.parse(t));}catch(e){} if(!o){sm('Das ist keine gültige Sicherung. Es wurde nichts geändert.');return;}
  const z=x=>Object.values(x.log).filter(g=>g.fertig).length;
  frage('Sicherung übernehmen?',`Die Sicherung enthält ${z(o)} abgeschlossene Tage. In der App sind es gerade ${z(S)}, sie werden ersetzt.`,'Übernehmen',()=>{lauf=null;S=o;delete S.lauf;sp();zeig('heute');}); }
function hzNeu(){ if($('#hz')) $('#hz').innerHTML='<span>Stimmgerät</span>'+hzWahl(); if($('#hd')) $('#hd').innerHTML=hzWahl(); const k=$('#sg small'); if(k) k.textContent=S.hz; }
function frageHz(){ dlg.innerHTML=`<h2>Stimmgerät</h2><p>Grün bis ${STIMM.gruen} Cent, gelb bis ${STIMM.gelb} Cent, darüber rot.</p><div id="hd">${hzWahl()}</div><div class="z" style="margin-top:18px"><button class="v" id="nein">Fertig</button></div>`; $('#nein').onclick=()=>dlg.close(); dlg.showModal(); }
function frage(t,p,ja,fn){ dlg.innerHTML=`<h2>${esc(t)}</h2><p>${esc(p)}</p><div class="z"><button class="v" id="ja">${esc(ja)}</button><button class="l" id="nein">Abbrechen</button></div>`; $('#ja').onclick=()=>{dlg.close();fn();}; $('#nein').onclick=()=>dlg.close(); dlg.showModal(); }
// ---------- Bedienung ----------
const um=(a,x)=>{const i=a.indexOf(x);i<0?a.push(x):a.splice(i,1);};
function auf(n,id){ stopp(); halt=null; metroAus(); L(n).pos=id; sp(); zeig('ueben',{n,id}); }
const A={
  s:d=>{stopp();zeig(d.s);}, ueben:d=>auf(naechster(),d.id), eintrag:d=>{stopp();zeig('eintrag',{n:+d.n});},
  haken:d=>{um(L(naechster()).ok,d.id);sp();mal();}, extra:d=>{um(L(naechster()).extra,d.x);sp();mal();},
  lang:d=>{const g=L(naechster());g.kurz=d.k==='1';sp();mal();},
  dienst:d=>{const h=S.dienst.find(x=>x.d===heute());if(h)h.art=d.x;else S.dienst.push({d:heute(),art:d.x});sp();mal();scrollTo(0,0);},
  dienstweg:()=>{S.dienst=S.dienst.filter(x=>x.d!==heute());sp();mal();},
  tausch:d=>vorziehen(+d.x), wahl:d=>{const n=+d.n;if(n===naechster()){zeig('heute');return;}frage(`Tag ${n} als Nächstes?`,`Tag ${n} rückt vor Tag ${naechster()}. Es fällt nichts weg.`,'Vorziehen',()=>vorziehen(n));},
  ss:()=>{const {n,id}=offen;if(!lauf){start(n,id,halt?.art||'spiel',halt?.vor,halt?.ziel);mikAn();}else if(lauf.art==='spiel'){const d=phase();stimmMerk();start(n,id,'ruhe',0,d);}else start(n,id,'spiel');uhr();},
  fertig:()=>{const {n,id}=offen;stopp();const g=L(n);if(!g.ok.includes(id))g.ok.push(id);const l=ue(n),i=l.findIndex(u=>u.id===id),x=l.slice(i+1).concat(l.slice(0,i)).find(u=>!g.ok.includes(u.id));sp();x?auf(n,x.id):zeig('eintrag',{n});},
  geh:d=>{const {n,id}=offen,l=ue(n);auf(n,l[l.findIndex(u=>u.id===id)+ +d.d].id);},
  tm:d=>{const e=$('#tp'),v=parseInt(e.value)||vorgabe();e.value=Math.max(20,Math.min(300,v+ +d.d));tempo();},
  halt:()=>{stopp();uhr();}, metro:()=>{const {n,id}=offen,an=!metroSoll();(L(n).still??={})[id]=!an;sp();$('#me').setAttribute('aria-pressed',an);metroFolgt();},
  stimm:()=>{if(mikStand!=='an'){mikAn();return;}frageHz();}, hz:d=>{S.hz=Math.max(STIMM.von,Math.min(STIMM.bis,S.hz+ +d.d));sp();hzNeu();},
  stimmweg:()=>{S.stimmAus=!S.stimmAus;if(S.stimmAus)mikAus();sp();if(dlg.open)dlg.close();if(sicht==='ueben'){const y=scrollY;mal();scrollTo(0,y);if(!S.stimmAus&&lauf)mikAn();}},
  bl:d=>blaettern(+d.d), lesen:d=>zeig('lesen',{s:+d.n}),
  pdfweg:()=>frage('Noten löschen?','Die PDFs werden nur aus der App entfernt. In iCloud bleiben sie, deine Einträge auch.','Löschen',async()=>{await db('readwrite',o=>o.clear()).catch(()=>{});await holDa();blatt.k=null;mal();}),
  hilft:()=>{um(L(offen.n).hilft,offen.id);sp();document.querySelector('[data-a=hilft]').setAttribute('aria-pressed',L(offen.n).hilft.includes(offen.id));},
  ansatz:d=>{const g=L(offen.n);g.ansatz=g.ansatz===+d.x?null:+d.x;sp();mal();},
  zu:()=>{const g=L(offen.n),neu=!g.fertig;g.fertig??=heute();g.pos=null;sp();zeig(neu?'heute':'verlauf');},
  wieder:()=>{const n=offen.n;delete L(n).fertig;vorziehen(n);},
  neutag:d=>{const n=+d.n;frage(`Tag ${n} neu anfangen?`,`Haken, Zeiten, Tempo und Notizen von Tag ${n} werden gelöscht. Alle anderen Tage bleiben.`,'Neu anfangen',()=>{stopp();halt=null;delete S.log[n];vorziehen(n);});},
  null:()=>{const z=Object.values(S.log).filter(g=>g.fertig).length;frage('Alles zurücksetzen?',`${z===1?'1 abgeschlossener Tag':z+' abgeschlossene Tage'} und alle übrigen Einträge werden gelöscht. Das geht nur mit einer Sicherung rückgängig. Die Noten bleiben.`,'Zurücksetzen',()=>{stopp();halt=null;const {ton,hz,stimmAus}=S;S=Object.assign(NEU(),{ton,hz,stimmAus});sp();zeig('heute');});},
  raus, kopie, rein:()=>rein($('#txt').value), ton:()=>{S.ton=!S.ton;sp();mal();}
};
function vorziehen(n){const j=naechster();if(j!==n){S.folge=S.folge.filter(x=>x!==n);S.folge.splice(S.folge.indexOf(j),0,n);}sp();zeig('heute');}
function tempo(){const v=$('#tp').value.replace(/\D/g,''),g=L(offen.n);if(v)g.tempo[offen.id]=v;else delete g.tempo[offen.id];sp();}
document.addEventListener('click',e=>{if(e.target.id==='blatt'){const q=e.target.getBoundingClientRect(),x=(e.clientX-q.left)/q.width;if(x<.25)blaettern(-1);else if(x>.75)blaettern(1);return;}const b=e.target.closest('button');if(!b)return;if(b.parentNode.id==='nav'){A.s(b.dataset);return;}const f=A[b.dataset.a];if(f)f(b.dataset);});
document.addEventListener('input',e=>{const i=e.target.id;if(i==='tp')tempo();else if(i==='merk'){const g=L(offen.n);g.merk??={};if(e.target.value.trim())g.merk[offen.id]=e.target.value;else delete g.merk[offen.id];sp();}else if(i==='notiz'||i==='hoch'){L(offen.n)[i]=e.target.value;sp();}});
document.addEventListener('change',e=>{if(e.target.id==='pdfs'&&e.target.files.length)einlesen(e.target.files);if(e.target.id==='dat'&&e.target.files[0])e.target.files[0].text().then(rein);});
document.addEventListener('keydown',e=>{if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||dlg.open)return;const d={ArrowRight:1,PageDown:1,ArrowDown:1,ArrowLeft:-1,PageUp:-1,ArrowUp:-1}[e.key];if(d&&/Left|Right|Page/.test(e.key)&&blaettern(d))e.preventDefault();else if(d&&blatt.bis>blatt.von&&innerHeight>innerWidth&&blaettern(d))e.preventDefault();});
let rz=null; addEventListener('resize',()=>{clearTimeout(rz);rz=setTimeout(()=>{const k=sicht==='ueben'?offen.n:sicht==='lesen'?'taeglich':null;if(k!==null&&da.has(k))zeichne(k,blatt.s);},200);});
document.addEventListener('visibilitychange',()=>{if(document.hidden)mikAus();else{if(sicht==='ueben'){stimmZeig(null);if(lauf)mikAn();}if(sicht==='heute')mal();if(lauf&&!lock)navigator.wakeLock?.request('screen').then(l=>lock=l).catch(()=>{});}});
// Neustart mitten in einer Uebung: Zeit bis zum Schliessen zaehlt hoechstens bis zum Uebungsende, dann Pause
if(S.lauf&&T(S.lauf.n)){const {n,id,seit}=S.lauf,u=T(n).ue.find(x=>x.id===id);delete S.lauf;if(u&&!S.log[n]?.fertig){const g=L(n),alt0=g.zeit[id]||0;g.zeit[id]=Math.round(Math.max(alt0,Math.min(mi(n,u)*60||0,alt0+(Date.now()-seit)/1000)));g.pos=id;}sp();}
holDa().then(()=>mal());
navigator.storage?.persist?.().catch(()=>{});
if(window.self===window.top&&'serviceWorker' in navigator&&location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(()=>{});
}
