'use strict';
// Stimmgeraet: Tonhoehe erkennen und gehaltene Toene bewerten. Hier lassen sich alle Grenzen aendern.
const STIMM={
  gruen:5, gelb:15, skala:25,            // Cent Abweichung: bis gruen, bis gelb, darueber rot
  von:438, bis:444, normal:442, // Stimmton in Hz
  halten:.5,                   // Sekunden, ab denen ein Ton zaehlt
  tief:160, hoch:2100,         // Hz klingend. Unter 160 (notiert F# unter dem System) = Pedaltoene, zaehlen nicht
  leise:.004,                  // Mindestpegel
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
if(typeof module!=='undefined') module.exports={STIMM,tonhoehe,Stimmung,tonname};
