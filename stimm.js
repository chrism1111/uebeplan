'use strict';
// Stimmgeraet: Tonhoehe erkennen und gehaltene Toene bewerten. Hier lassen sich alle Grenzen aendern.
const STIMM={
  gruen:5, gelb:15, skala:25,            // Cent Abweichung: bis gruen, bis gelb, darueber rot
  von:438, bis:444, normal:442, // Stimmton in Hz
  halten:.5,                   // Sekunden, ab denen ein Ton zaehlt
  tief:160, hoch:2100,         // Hz klingend. Unter 160 (notiert F# unter dem System) = Pedaltoene, zaehlen nicht
  bleibt:.9,                   // Nachleuchten nach dem Ton in Sekunden
  ruhig:.6, flink:.12, tot:3,  // Zeiger (1-Euro-Filter): kleiner = ruhiger bei gehaltenem Ton | groesser = schneller bei Korrektur | Cent Abstand, die noch als ruhig gelten
  leise:.004,                  // Mindestpegel
  eins:5600,                   // hoeherer Klick auf der Eins des Einzaehlers
  klick:4000, filter:2300,     // Der Metronomklick liegt bei 4000 Hz, der Tiefpass vor der Messung schneidet ihn weg
};
/** Tonname englisch, wie fuer Bb-Trompete notiert (klingendes Bb = C). note = klingende MIDI-Nummer */
const tonname=note=>['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'][(note+2)%12];
/** Grundfrequenz in Hz oder null (YIN, Feinmessung ueber mehrere Perioden) */
function tonhoehe(x,sr){
  const n=x.length, max=Math.min(Math.ceil(sr/(STIMM.tief*.8)),n>>1), w=n-max; let e=0; for(let i=0;i<n;i++) e+=x[i]*x[i]; if(Math.sqrt(e/n)<STIMM.leise) return null;
  const d=new Float32Array(max+2), c=new Float32Array(max+2); let sum=0; c[0]=1;
  for(let l=1;l<=max;l++){ let s=0; for(let i=0;i<w;i++){const q=x[i]-x[i+l];s+=q*q;} d[l]=s; sum+=s; c[l]=sum?s*l/sum:1; }
  let T=0; for(let l=Math.max(2,Math.floor(sr/(STIMM.hoch*1.15)));l<max;l++) if(c[l]<.15){ while(l+1<max&&c[l+1]<c[l]) l++; T=l; break; }
  if(!T) return null;
  const spitze=l=>{const a=d[l-1],b=d[l],k=d[l+1],q=a-2*b+k;return q>0?l+(a-k)/(2*q):l;}; let p=spitze(T);
  for(let k=2;(k+.5)*p<max;k++){ let m=Math.round(k*p); if(d[m-1]<d[m])m--; else if(d[m+1]<d[m])m++; const v=spitze(m)/k; if(Math.abs(v/p-1)>.01) break; p=v; }
  const f=sr/p; return f>=STIMM.tief*.85&&f<=STIMM.hoch?f:null;
}
/** Bewertet eine Folge von Messungen. mess(t in s, Hz oder null, Stimmton) -> {cent, plus:[gruen,gelb,rot] in s} */
class Stimmung{
  constructor(){this.weg();}
  weg(){this.seg=null;this.alt=[];this.t=null;this.bogen=false;}
  mess(t,f,ref){
    const dt=this.t===null?0:Math.min(t-this.t,.12); this.t=t; const letzter=this.alt[this.alt.length-1];
    if(f===null){ if(!letzter||t-letzter.t>.13) {this.seg=null;this.alt=[];this.bogen=false;} return {cent:null,plus:null}; }
    const m=69+12*Math.log2(f/ref); this.alt.push({t,m,dt}); while(this.alt[0].t<t-1) this.alt.shift();
    const mittel=a=>a.reduce((s,x)=>s+x.m,0)/a.length; let s=this.seg;
    if(!s||Math.abs(m-mittel(s.f.slice(-6)))>.4) s=this.seg={start:t,f:[],anker:null};
    s.f.push({t,m,dt}); const glatt=mittel(s.f.slice(-4));
    if(f<STIMM.tief) return {cent:(glatt-Math.round(glatt))*100,note:Math.round(glatt),plus:null};
    const wert=(g,x)=>{const c=Math.abs(g-s.note)*100; x[c<=STIMM.gruen?0:c<=STIMM.gelb?1:2]+=1;};
    let plus=null; const add=(g,d)=>{const x=[0,0,0];wert(g,x);plus??=[0,0,0];x.forEach((v,i)=>plus[i]+=v*d);};
    if(s.anker===null){ if(t-s.start>=STIMM.halten){
        const vor=this.alt.filter(a=>a.t<=s.start-.16).pop(); s.anker=mittel(s.f.slice(2)); s.note=Math.round(s.anker);
        if(!this.alt.some(a=>a.t<s.start)) this.bogen=false;            // neu angestossen
        else if(vor) this.bogen=Math.abs(vor.m-s.anker)<.7||(this.gleit(s.start)); // langsam hineingezogen = gebogen
        if(!this.bogen) for(let i=2;i<s.f.length;i++) add(mittel(s.f.slice(Math.max(2,i-3),i+1)),s.f[i].dt); }
    } else { if(Math.abs(glatt-s.anker)>.35) this.bogen=true; if(!this.bogen) add(glatt,dt); }
    if(s.f.length>12) s.f.splice(0,s.f.length-12);
    return {cent:(glatt-(s.note??Math.round(glatt)))*100,note:s.note??Math.round(glatt),plus,gebogen:this.bogen};
  }
  gleit(start){ // kam der Wechsel ohne schnellen Sprung zustande?
    const a=this.alt.filter(x=>x.t>=start-.45&&x.t<=start+.05); for(let i=0;i<a.length;i++) for(let j=i+1;j<a.length&&a[j].t-a[i].t<=.16;j++) if(Math.abs(a[j].m-a[i].m)>=.7) return false; return a.length>2;
  }
}
/** Beruhigt nur die Anzeige, nicht die Wertung. mess(t, cent|null, note) -> {cent,note,farbe 0-2} oder null */
class Anzeige{
  constructor(){this.weg();}
  weg(){this.z=null;this.neu=null;this.alt=[];this.tempo=0;}
  mess(t,cent,note){
    if(cent===null){ this.neu=null; if(this.z&&t-this.z.t>STIMM.bleibt) this.weg(); return this.z; }
    if(!this.z||note!==this.z.note){ // neuer Ton: erst zeigen, wenn er kurz steht, der Anstoss zaehlt nicht mit
      if(this.neu?.note!==note) this.neu={note,seit:t,w:[]}; this.neu.w.push({t,c:cent});
      if(t-this.neu.seit<.2){ if(this.z&&t-this.z.t>STIMM.bleibt) this.z=null; return this.z; }
      this.alt=this.neu.w.slice(2); const c=this.mitte(); this.alt=[]; this.tempo=0; this.z={note,cent:c,t,farbe:this.stufe(c),wechsel:t}; this.neu=null; return this.z; }
    this.neu=null; const z=this.z; this.alt.push({t,c:cent}); if(this.alt.length>3) this.alt.shift();
    const m=this.alt.map(x=>x.c).sort((p,q)=>p-q)[this.alt.length>>1], dt=Math.max(.01,Math.min(t-z.t,.2)), teil=f=>1/(1+1/(2*Math.PI*f*dt)), weg=m-z.cent; // Median gegen einzelne Ausreisser
    this.tempo+=(weg-this.tempo)*teil(2); z.cent+=weg*teil(STIMM.ruhig+STIMM.flink*Math.max(0,Math.abs(this.tempo)-STIMM.tot)); z.t=t; // je weiter weg, desto schneller
    const f=this.stufe(z.cent); // Farbe erst wechseln, wenn die Grenze klar ueberschritten ist
    if(f!==z.farbe&&t-z.wechsel>.4&&this.stufe(Math.max(0,Math.abs(z.cent)+(f>z.farbe?-1:1)))===f){z.farbe=f;z.wechsel=t;}
    return z;
  }
  stufe(c){c=Math.abs(c);return c<=STIMM.gruen?0:c<=STIMM.gelb?1:2;}
  mitte(){const a=this.alt.map(x=>x.c).sort((p,q)=>p-q),k=a.length>>2,b=a.slice(k,a.length-k);return b.reduce((s,x)=>s+x,0)/b.length;} // Mittel ohne Ausreisser
}
if(typeof module!=='undefined') module.exports={Anzeige,STIMM,tonhoehe,Stimmung,tonname};
