const path=require("path");let tot=0,bad=0;
for(const file of process.argv.slice(2)){
 const r=require(path.resolve(file));let fails=[];
 for(const x of r){const s=x.steps;const e=(c,m)=>{tot++;if(!c){bad++;fails.push(x.label.replace("htmx ","")+" :: "+m)}};
  const j=JSON.stringify, o12=x.label.includes("open row 12, then");
  e(s.regAfterBack.historyRestore===s.regAfterLoad.historyRestore&&s.regAfterBack.docClick===s.regAfterLoad.docClick,"lib scripts re-ran: document listeners "+j(s.regAfterLoad)+" -> "+j(s.regAfterBack));
  e(s.afterBack.vis.length===0,"row still shown open after Back: "+j(s.afterBack.vis));
  e(j(s.afterClickRow11.vis)===j(o12?["t-detail-row-11"]:["t-detail-row-11"])&&s.afterClickRow11.expandEvents===1,"click row 11: "+j(s.afterClickRow11.vis)+" events="+s.afterClickRow11.expandEvents);
  e(j(s.afterOpenRow12.vis)===j(["t-detail-row-12"]),"open row 12 -> open rows "+j(s.afterOpenRow12.vis));
  e(Math.max(s.afterBack.answers,s.afterClickRow11.answers,s.afterOpenRow12.answers)<=1,"duplicate answers-section: "+[s.afterBack.answers,s.afterClickRow11.answers,s.afterOpenRow12.answers]);
  e(j(s.afterOpenRow13.vis)===j(["t-detail-row-13"])&&s.afterOpenRow13.expandEvents===1,"row 13 single toggle: "+j(s.afterOpenRow13));
  e(s.hoverCardOpen===true,"hover card did not open");
  e(x.errors.length===0,"page errors");}
 console.log(file+": "+r.length+" scenarios, "+(fails.length)+" failed checks");fails.forEach(f=>console.log("   FAIL "+f));}
console.log("total checks",tot,"failed",bad);
process.exitCode = bad ? 1 : 0;
