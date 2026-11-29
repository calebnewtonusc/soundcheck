import { spawn } from "node:child_process";
import fs from "node:fs";
const C="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const N=parseInt(process.argv[2]||"22"); const OUT=process.cwd()+"/out"; fs.mkdirSync(OUT,{recursive:true});
const ch=spawn(C,["--headless=new","--remote-debugging-port=9333","--user-data-dir="+OUT+"/prof","--hide-scrollbars","--disable-gpu","about:blank"],{stdio:"ignore"});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let ws; for(let i=0;i<50;i++){ try{ const j=await (await fetch("http://127.0.0.1:9333/json")).json(); const t=j.find(x=>x.type==="page"); if(t){ws=new WebSocket(t.webSocketDebuggerUrl);break;} }catch{} await sleep(200);}
await new Promise(r=>ws.onopen=r);
let id=0; const pend={}; ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&pend[m.id]){pend[m.id](m);delete pend[m.id];}};
const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}));});
await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride",{width:1456,height:819,deviceScaleFactor:2,mobile:false});
const EXTRACT=`(()=>{ document.querySelectorAll('.map .dot span').forEach(e=>e.style.display='block');
 const slide=document.querySelector('.frame .slide'); const R=slide.getBoundingClientRect();
 const blockish=el=>{const d=getComputedStyle(el).display; return !(d==='inline'||d==='contents');};
 const out=[];
 const all=[...slide.querySelectorAll('*')];
 for(const el of all){
   if(['SCRIPT','STYLE','IMG','svg'].includes(el.tagName)||el.closest('svg')) continue;
   const txt=el.innerText; if(!txt||!txt.trim()) continue;
   if(!blockish(el)) continue;
   // container if no block descendants with text
   const kids=[...el.querySelectorAll('*')].filter(k=>blockish(k)&&k.innerText&&k.innerText.trim());
   if(kids.length){
     // inline runs sitting directly in this element between block children
     let seg=[]; const flush=()=>{ const txt=seg.map(n=>n.textContent).join(''); if(txt.trim()){ const rg=document.createRange(); rg.setStartBefore(seg[0]); rg.setEndAfter(seg[seg.length-1]); const rr=rg.getBoundingClientRect(); const runs=[]; const w2=(n)=>{ if(n.nodeType===3){ const ss=getComputedStyle(n.parentElement); runs.push({t:n.textContent.replace(/\\s+/g,' '),w:+ss.fontWeight,c:ss.color,f:ss.fontFamily,z:parseFloat(ss.fontSize),u:ss.textTransform}); } else if(n.nodeType===1){ for(const c of n.childNodes) w2(c);} }; seg.forEach(w2); const cs2=getComputedStyle(el); if(rr.width>2) out.push({x:rr.left-R.left,y:rr.top-R.top,w:rr.width,h:rr.height,align:cs2.textAlign,lh:parseFloat(cs2.lineHeight)||null,z:parseFloat(cs2.fontSize),rot:0,runs,pl:0,pt:0,pr:0,pb:0,va:''}); } seg=[]; };
     for(const c of el.childNodes){ if(c.nodeType===3 || (c.nodeType===1 && !blockish(c))) seg.push(c); else flush(); }
     flush(); continue;
   }
   const cs=getComputedStyle(el); if(cs.visibility==='hidden'||cs.opacity==='0') continue;
   const r=el.getBoundingClientRect(); if(r.width<2||r.height<2) continue;
   // runs
   const runs=[]; const walk=(n)=>{ for(const c of n.childNodes){ if(c.nodeType===3){ if(!c.textContent) continue; const s=getComputedStyle(c.parentElement); runs.push({t:c.textContent.replace(/\\s+/g,' '),w:+s.fontWeight,c:s.color,f:s.fontFamily,z:parseFloat(s.fontSize),u:s.textTransform}); } else if(c.nodeType===1){ if(c.tagName==='BR') runs.push({t:'\\n'}); else if(getComputedStyle(c).display!=='none') walk(c);} } }; walk(el);
   let rot=0; const tr=getComputedStyle(el).transform; if(tr&&tr!=='none'){const m=tr.match(/matrix\\(([^)]+)\\)/); if(m){const [a,b]=m[1].split(',').map(Number); rot=Math.round(Math.atan2(b,a)*180/Math.PI);}}
   let X=r.left-R.left,Y=r.top-R.top,WW=r.width,HH=r.height; if(rot){WW=el.offsetWidth;HH=el.offsetHeight;X=X+r.width/2-WW/2;Y=Y+r.height/2-HH/2;}
   const ctr=(cs.display.includes('grid')||cs.display.includes('flex'))&&(cs.justifyItems==='center'||cs.justifyContent==='center'||cs.placeItems==='center'); out.push({x:X,y:Y,w:WW,h:HH,align:ctr?'center':cs.textAlign,lh:parseFloat(cs.lineHeight)||null,z:parseFloat(cs.fontSize),ls:cs.letterSpacing,rot,runs,
     pl:parseFloat(cs.paddingLeft),pt:parseFloat(cs.paddingTop),pr:parseFloat(cs.paddingRight),pb:parseFloat(cs.paddingBottom),va:(cs.display.includes('grid')||cs.display.includes('flex'))&&cs.alignItems==='center'?'center':''});
 }
 return JSON.stringify(out);
})()`;
const HIDE=`(()=>{const s=document.createElement('style');s.textContent='.frame .slide *:not(.star):not(svg):not(svg *){color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;text-decoration-color:transparent!important}';document.head.appendChild(s);return 1})()`;
const all=[];
for(let n=1;n<=N;n++){
  await send("Page.navigate",{url:`http://localhost:4519/index.html?slide=${n}&v=${Date.now()}`}); await sleep(2200);
  const t=await send("Runtime.evaluate",{expression:EXTRACT,returnByValue:true}); all.push(JSON.parse(t.result.result.value));
  await send("Runtime.evaluate",{expression:HIDE}); await sleep(300);
  const shot=await send("Page.captureScreenshot",{format:"png",clip:{x:0,y:0,width:1456,height:819,scale:1}});
  fs.writeFileSync(`${OUT}/bg-${String(n).padStart(2,"0")}.png`,Buffer.from(shot.result.data,"base64"));
  process.stdout.write(n+" ");
}
fs.writeFileSync(OUT+"/text.json",JSON.stringify(all)); ws.close(); ch.kill(); console.log("done");
