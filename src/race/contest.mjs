import {compileEntry,scoreEntry,roundSize,validField,validNumber} from "./bracket.mjs";

const tag=(r,a,b)=>r+"-"+(a<b?a+"-"+b:b+"-"+a);
const code=e=>tag(e.r,e.win,e.lose);
export function checkedResults(field,events){
 if(!validField(field)||!Array.isArray(events)||events.length>13)return false;
 for(let r=0;r<4;r++){
   const cur=events.filter(e=>e.r===r);
   if(cur.length>roundSize[r]||new Set(cur.flatMap(e=>[e.win,e.lose])).size!==2*cur.length)return false;
   if(cur.length&&r>0&&events.filter(e=>e.r===r-1).length!==roundSize[r-1])return false;
 }
 if(events.some(e=>!Number.isInteger(e.r)||e.r<0||e.r>3||!validNumber(e.high)||!validNumber(e.low)||e.high<=e.low))return false;
 const sample=play(field,events,(r,a,b)=>({r,win:a,lose:b,high:23,low:17}));
 return events.every(e=>sample.includes(e));
}
// Always play the real survivors. Each round is reseeded within its conference.
export function play(field,finals,choose){
 const all=[];
 function game(r,a,b){
   const value=finals.find(e=>e.r===r&&((e.win===a&&e.lose===b)||(e.win===b&&e.lose===a)))||choose(r,a,b);
   all.push(value);return value.win;
 }
 const wc=f=>[game(0,f[1],f[6]),game(0,f[2],f[5]),game(0,f[3],f[4])].sort((a,b)=>f.indexOf(a)-f.indexOf(b));
 const {AFC,NFC}=field,aw=wc(AFC),nw=wc(NFC);
 const div=(f,w)=>[game(1,f[0],w[2]),game(1,w[0],w[1])].sort((a,b)=>f.indexOf(a)-f.indexOf(b));
 const ad=div(AFC,aw),nd=div(NFC,nw);
 game(3,game(2,...ad),game(2,...nd));
 return all;
}
function rng(){
 let v=172026;
 return ()=>{v^=v<<13;v^=v>>>17;v^=v<<5;return(v>>>0)/4294967296;};
}
// Transparent, illustrative model. Use seed difference and a modest home bump.
// A score draw uses football scoring increments and never ends in a tie.
export function forecast(field,finals,entries,trials=5000){
 const n=entries.length;if(!n)return [];
 if(n===1)return [{share:1,alone:1,tied:0}];
 const compiled=entries.map(compileEntry),rand=rng();
 const seeds={};
 for(const f of [field.AFC,field.NFC])f.forEach((t,i)=>{seeds[t]=i+1;});
 const rates={};
 const pair=(r,a,b)=>{
   const k=r+a+b;
   const rate=rates[k]??(rates[k]=1/(1+Math.exp(-(.12*(seeds[b]-seeds[a])+(r===3?0:.16)))));
   const first=rand()<rate;
   const pts=()=>{let p=0;for(let i=0;i<10;i++){
     const roll=rand();if(roll<.235)p+=rand()<.95?7:rand()<.5?6:8;
     else if(roll<.43)p+=3;else if(roll<.435)p+=2;
   }return p;};
   const x=pts(),y=pts();
   return {r,win:first?a:b,lose:first?b:a,high:Math.max(x,y)+(x===y?3:0),low:Math.min(x,y)};
 };
 const credits=compiled.map(()=>({share:0,alone:0,tied:0}));
 const count=finals.length===13?1:trials;
 const values=new Int32Array(n);
 for(let i=0;i<count;i++){
   const played=play(field,finals,pair);
   let high=-1,number=0;
   for(let j=0;j<n;j++){
     const s=values[j]=scoreEntry(compiled[j],played);
     if(s>high){high=s;number=1;}else if(s===high)number++;
   }
   for(let j=0;j<n;j++)if(values[j]===high){
     credits[j].share+=1/number;
     if(number===1)credits[j].alone++;else credits[j].tied++;
   }
 }
 return credits.map(z=>({share:z.share/count,alone:z.alone/count,tied:z.tied/count}));
}
export function margins(rows,events,me){
 const totals=rows.map(row=>scoreEntry(row,events));
 let rival=-1,index=-1;
 totals.forEach((value,i)=>{if(i!==me&&value>rival){index=i;rival=value;}});
 return {totals,index,own:totals[me],other:rival,margin:index===-1?null:totals[me]-rival};
}
// Illustrative score without awarding a score bonus to any entrant, if possible.
function neutral(rows,r,win,lose){
 const claimed=new Set();
 for(const entry of rows){
   const line=entry.lines[r][win];
   if(line&&line[lose]!=null)claimed.add(line[win]+line[lose]);
 }
 for(let step=0;step<2000;step++){
   const sum=(step+44)%1998;
   if(sum<1||sum>1997||claimed.has(sum))continue;
   const low=Math.max(0,sum-999,Math.floor((sum-6)/2));
   return {r,win,lose,high:sum-low,low};
 }
 return {r,win,lose,high:27,low:17};
}
function favorable(rows,me,e){
 const {r,win,lose}=e,line=rows[me].lines[r][win];
 if(!line||line[lose]==null)return e;
 if(line[win]>line[lose])return {...e,high:line[win],low:line[lose]};
 // A wrong winner can still earn a point for getting the total right.
 const sum=line[win]+line[lose];
 const avoid=new Set(rows.map(row=>row.lines[r][win]).filter(s=>s&&s[win]+s[lose]===sum).map(s=>s[win]));
 for(let high=Math.floor(sum/2)+1;high<=Math.min(999,sum);high++){
   if(!avoid.has(high))return {...e,high,low:sum-high};
 }
 return e;
}
// After WC, at most 128 distinct winner paths remain. Try each path both
// without score bonuses and with the viewer's useful bonus targets.
export function routes(field,finals,entries,me){
 if(me<0||entries.length<2||finals.length<6||finals.length>=13||!checkedResults(field,finals))return null;
 const rows=entries.map(compileEntry),count=1<<(13-finals.length);
 const neutralCache=new Map(),benefitCache=new Map(),hits=new Map();
 let best=null,winning=0,tying=0;
 for(let mask=0;mask<count;mask++){
   let bit=0;
   const base=play(field,finals,(r,a,b)=>{
     const [win,lose]=mask&(1<<bit++)?[a,b]:[b,a],key=r+win+"-"+lose;
     if(!neutralCache.has(key))neutralCache.set(key,neutral(rows,r,win,lose));
     return neutralCache.get(key);
   });
   const games=base.map(e=>{
     if(finals.includes(e))return e;
     const key=e.r+e.win+"-"+e.lose;
     if(!benefitCache.has(key))benefitCache.set(key,favorable(rows,me,e));
     return benefitCache.get(key);
   });
   let gap=margins(rows,games,me);
   if(gap.margin>0)winning++;
   if(gap.margin===0)tying++;
   if(gap.margin>=0)for(const g of games)if(!finals.includes(g)){
     const k=g.r+":"+g.win;hits.set(k,(hits.get(k)||0)+1);
   }
   const target=Math.sign(gap.margin);
   if(target>=0){
     for(let i=0;i<games.length;i++){
       if(games[i]===base[i])continue;
       const old=games[i];games[i]=base[i];
       const trial=margins(rows,games,me);
       if(Math.sign(trial.margin)<target)games[i]=old;else gap=trial;
     }
   }
   const bonuses=games.filter((e,i)=>e!==base[i]).length;
   if(!best||target>best.target||(target===best.target&&(bonuses<best.bonuses||bonuses===best.bonuses&&gap.margin>best.margin))){
     best={target,bonuses,...gap,games,keys:games.filter((e,i)=>e!==base[i]).map(code)};
   }
 }
 const common=Array.from(hits.entries()).filter(([,n])=>n===winning+tying).map(([k])=>k.split(":"));
 return {best,count,winning,tying,common};
}
export function scenario(field,finals,inputs){
 return play(field,finals,(r,a,b)=>{
   const e=inputs[tag(r,a,b)];
   return e||{r,win:a,lose:b,high:27,low:20};
 });
}
export const eventKey=code;
