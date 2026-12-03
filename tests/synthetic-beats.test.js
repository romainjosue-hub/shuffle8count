const A = require('../src/analysis.js');
function synth(bpm, start, dur, sr, seed){
  let s=seed; const rnd=()=>{s=(s*1103515245+12345)%2147483648; return s/2147483648*2-1;};
  const x=new Float32Array(Math.floor(dur*sr)); const T=60/bpm; const truth=[];
  for(let i=0;i<x.length;i++) x[i]=0.02*rnd();
  for(let k=0;;k++){ const t=start+k*T; if(t>dur-0.3) break; truth.push(t);
    const i0=Math.round(t*sr); const amp=(k%4===0)?1:0.7;
    for(let i=0;i<0.2*sr&&i0+i<x.length;i++){ const tt=i/sr; const f=50+80*Math.exp(-tt*30);
      x[i0+i]+=amp*Math.sin(2*Math.PI*f*tt)*Math.exp(-tt*12); }
    const j0=Math.round((t+T/2)*sr); // hi-hat offbeat
    for(let i=0;i<0.05*sr&&j0+i<x.length;i++) x[j0+i]+=0.3*rnd()*Math.exp(-i/sr*60);
  }
  return {x,truth};
}
for (const [bpm,start] of [[128,2.37],[124,0.81],[140,1.13],[118,3.05]]){
  const sr=22050, dur=45; const {x,truth}=synth(bpm,start,dur,sr,7);
  const r=A.analyseSignal(x,sr,dur); const beats=A.makeBeats(r.t0,r.T,dur);
  // error vs truth
  let errs=truth.map(t=>{const k=A.nearestIndex(beats,t); return (beats[k]-t)*1000;});
  const mean=errs.reduce((a,b)=>a+b,0)/errs.length; const mx=Math.max(...errs.map(Math.abs));
  const k1=A.guessOne(beats,r);
  console.log(`bpm ${bpm} -> ${(60/r.T).toFixed(2)} | mean err ${mean.toFixed(1)}ms max ${mx.toFixed(1)}ms | 1 at ${beats[k1].toFixed(2)}s (music start ${start})`);
}
