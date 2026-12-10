// Read-only DOM audit: GET each page, measure, never click.
const fs=require('fs');const {chromium,devices}=require('../../../../tests/screens/node_modules/@playwright/test');
const paths=fs.readFileSync(process.argv[2],'utf8').split(/\s+/).filter(Boolean);
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});
for(const w of [1440,390]){
 const o=w<768?{...devices['iPhone 13'],viewport:{width:w,height:844}}:{viewport:{width:w,height:900}}; delete o.defaultBrowserType;
 const c=await b.newContext({...o,storageState:require('path').resolve(__dirname,'../../../../tests/screens/auth/localhost-8082.json')});
 const p=await c.newPage();
 for(const path of paths){
  try{await p.goto('http://localhost:8082'+path,{waitUntil:'networkidle',timeout:45000});await p.waitForTimeout(2500);
  const r=await p.evaluate(()=>{const q=s=>document.querySelectorAll(s).length;
   const h1=document.querySelector('main h1, h1');const fs=e=>e?parseFloat(getComputedStyle(e).fontSize):null;
   const rows=[...document.querySelectorAll('main tbody tr')].slice(0,40).map(t=>t.getBoundingClientRect().height).filter(h=>h>0);
   const vw=innerWidth;
   const wide=[...document.querySelectorAll('main *')].filter(e=>{const r=e.getBoundingClientRect();return r.right>vw+1&&r.width>0}).length;
   const small=[...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea')].filter(e=>e.offsetParent&&parseFloat(getComputedStyle(e).fontSize)<16).length;
   const tap=[...document.querySelectorAll('a,button')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&(r.height<24||r.width<24)}).length;
   return {h1:fs(h1),scrollOverflow:document.documentElement.scrollWidth-vw,wideEls:wide,tables:q('main table'),skeleton:q('[class*=skeleton],.animate-pulse,.shimmer'),
    title_attr:q('[title]'),selects:q('main select'),buttons:q('main button, main a.btn'),rowMin:rows.length?Math.min(...rows):null,rowMed:rows.length?rows.sort((a,b)=>a-b)[rows.length>>1]:null,
    smallInputs:small,tinyTargets:tap,chatFab:!!document.querySelector('[id*=chat-fab],[class*=chat-fab],#chat-bubble'),footer:q('footer')>0}});
  console.log(JSON.stringify({w,path,...r}))}catch(e){console.log(JSON.stringify({w,path,err:e.message.slice(0,80)}))}}
 await c.close()}
await b.close()})();
