// Shared by the browser and the authenticated scoring endpoint.
export const conferences={AFC:"BUF MIA NE NYJ BAL CIN CLE PIT HOU IND JAX TEN DEN KC LV LAC".split(" "),NFC:"DAL NYG PHI WAS CHI DET GB MIN ATL CAR NO TB ARI LAR SF SEA".split(" ")};
export const rounds=["Wild Card","Divisional","Conference","Super Bowl"];
export const points=[1,2,4,8];
export function validField(field){
 return Object.entries(conferences).every(([c,ids])=>{
   const a=field?.[c];
   return Array.isArray(a)&&a.length===7&&new Set(a).size===7&&Array.from(a).every(x=>ids.includes(x))&&
     new Set(a.slice(0,4).map(x=>Math.floor(ids.indexOf(x)/4))).size===4;
 });
}
export function bracket(field,picks={}){
 const games=[];
 function game(key,r,conf,a,b){
   const win=a&&b&&[a,b].includes(picks[key])?picks[key]:null;
   games.push({key,r,conf,a,b,win});return win;
 }
 const champs=["AFC","NFC"].map(c=>{
   const f=field[c], sort=(a,b)=>f.indexOf(a)-f.indexOf(b);
   const wc=[1,2,3].map(i=>game(c+i,0,c,f[i],f[7-i])).sort(sort);
   const ready=wc.every(Boolean);
   const d1=game(c+4,1,c,f[0],ready?wc[2]:null);
   const d2=game(c+5,1,c,ready?wc[0]:null,ready?wc[1]:null);
   return game(c+6,2,c,...[d1,d2].sort(sort));
 });
 game("SB",3,"NFL",...champs);
 return games;
}
export function revise(field,picks,game,id){
 const next={...picks,[game.key]:game.win===id?null:id};
 const keep={};
 for(const g of bracket(field,next)){
   if(!g.win)continue;
   const prev=bracket(field,picks).find(x=>x.key===g.key);
   if(g.key===game.key||(prev.a===g.a&&prev.b===g.b))keep[g.key]=g.win;
 }
 return Object.fromEntries(bracket(field,keep).filter(x=>x.win).map(x=>[x.key,x.win]));
}
export function validEntry(field,picks){
 return validField(field)&&picks&&typeof picks==="object"&&!Array.isArray(picks)&&Object.keys(picks).length===13&&bracket(field,picks).every(x=>x.win);
}

export const perfect=[8,4,1,0];
export const roundSize=[6,4,2,1];
export const validNumber=n=>Number.isInteger(n)&&n>=0&&n<=999;
export function sameField(x,y){
 return validField(x)&&validField(y)&&["AFC","NFC"].every(c=>x[c].every((id,i)=>id===y[c][i]));
}
export function validScores(field,picks,scores){
 if(!scores||typeof scores!=="object"||Array.isArray(scores)||!validEntry(field,picks))return false;
 const games=bracket(field,picks);
 return Object.entries(scores).every(([key,line])=>{
   const g=games.find(x=>x.key===key);
   return g&&line&&typeof line==="object"&&!Array.isArray(line)&&Object.keys(line).length===2&&
     validNumber(line[g.a])&&validNumber(line[g.b])&&line[g.win]>line[g.win===g.a?g.b:g.a];
 });
}
// Keep the original JSON column. Entries saved by the previous build contain winners only.
export function decode(row){
 const picks=row?.picks?.winners??row?.picks;
 const scores=row?.picks?.scores??{};
 if(!row||!validScores(row.field,picks,scores))return null;
 return {picks,scores,field:row.field};
}
export function lineBonus(line,event){
 if(!line||!validNumber(event.high)||!validNumber(event.low)||
    !validNumber(line[event.win])||!validNumber(line[event.lose]))return 0;
 if(line[event.win]===event.high&&line[event.lose]===event.low)return 5;
 return line[event.win]+line[event.lose]===event.high+event.low?1:0;
}
// Compiled once per member. Winner and bonus checks are deliberately independent.
export function compileEntry({field,picks,scores={}}){
 const winners=[{},{},{},{}],lines=[{},{},{},{}];
 for(const g of bracket(field,picks)){
   if(!g.win)continue;
   winners[g.r][g.win]=true;
   const line=scores[g.key];
   if(line)lines[g.r][g.a]=lines[g.r][g.b]=line;
 }
 return {winners,lines};
}
export function scoreEntry(entry,results,details=false){
 let total=0,hit0=0,hit1=0,hit2=0;
 const info=details?{byRound:[0,0,0,0],winnerPoints:0,exact:0,totals:0,sweeps:[0,0,0,0]}:null;
 for(const e of results){
   const r=e.r,correct=!!entry.winners[r][e.win],base=correct?points[r]:0;
   const bonus=lineBonus(entry.lines[r][e.win],e);
   if(correct){
     if(r===0)hit0++;
     if(r===1)hit1++;
     if(r===2)hit2++;
   }
   if(details){
     info.byRound[r]+=base+bonus;
     info.winnerPoints+=base;
     if(bonus===5)info.exact++;
     if(bonus===1)info.totals++;
   }
   total+=base+bonus;
 }
 const a=hit0===6?8:0,b=hit1===4?4:0,c=hit2===2?1:0;
 total+=a+b+c;
 if(!details)return total;
 info.sweeps=[a,b,c,0];
 info.byRound=info.byRound.map((x,i)=>x+info.sweeps[i]);
 return {...info,total};
}
export function tally(field,picks,results,scores={}){
 if(!validScores(field,picks,scores))return {total:0,byRound:[0,0,0,0]};
 const unique=results.filter((e,i,a)=>i===a.findIndex(g=>g.r===e.r&&g.win===e.win));
 return scoreEntry(compileEntry({field,picks,scores}),unique,true);
}
