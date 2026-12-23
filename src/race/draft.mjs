// Original slot -> holder, reconciled Dec 23 2026. Conditional routes below.
// https://www.prosportstransactions.com/football/DraftTrades/Years/2027.htm
// https://www.nfl.com/news/2027-nfl-draft-order-biggest-needs-for-every-team
// https://nfldraftmock.com/2027/pick-trades/
import {league,finalResult} from "../playoff/engine.js";
const routes=[{},
 {IND:"NYJ",LAR:"CLE",JAX:"PHI",CHI:"TEN"},
 {HOU:"ARI",JAX:"ATL",BUF:"TEN"},
 {PHI:"MIN",DAL:"PIT",LAR:"KC",SEA:"IND",MIN:"LV"},
 {BAL:"ARI",DAL:"GB",NYG:"CLE",PIT:"DAL",SEA:"CLE",KC:"IND",MIN:"CAR",CHI:"TEN",SF:"IND"},
 {TEN:"BUF",ATL:"CHI",ARI:"BAL",BAL:"PHI",HOU:"CLE",DAL:"PIT",CAR:"MIN",PIT:"MIA",NYG:"MIN",KC:"IND"},
 {LAC:"NO",IND:"BUF",NO:"NE",ARI:"HOU",ATL:"KC",BAL:"IND",HOU:"NE",DAL:"PIT",NYJ:"MIN",CLE:"HOU",SEA:"LAC",KC:"LV",JAX:"NYG",SF:"NYJ"},
 {MIA:"PIT",NO:"DEN",PHI:"NE",LV:"BUF",LAR:"LAC",NE:"HOU",NYG:"MIA",BUF:"KC",SF:"ARI"}
];
const conditional={1:["DAL","GB","NYJ","DAL"],5:["NE","CHI","PHI","NE"],6:["PHI","GB","NYJ","GB"]};
const unresolved={6:{KC:"LV / KC · Nnadi condition"},7:{LAC:"DET / LAC · Deculus condition",HOU:"CLE / DET · linked trades",ATL:"SEA / ATL · conditional",BAL:"PHI / CAR / BAL",NYJ:"PHI / CAR / BAL",DAL:"PHI / BAL",MIN:"NYJ / ATL / KC",KC:"SF / ATL"}};
export function ownership(ids,round){
 const dest={...routes[round]},swap=conditional[round];
 if(swap){
   const [a,b,early,late]=swap;
   [dest[a],dest[b]]=ids.indexOf(a)<ids.indexOf(b)?[early,late]:[late,early];
 }
 return ids.map(id=>({id,owner:unresolved[round]?.[id]?null:dest[id]||id,
   note:unresolved[round]?.[id]||(swap?.slice(0,2).includes(id)?(dest[id]===swap[2]?"Earlier":"Later")+" of "+swap.slice(0,2).join(" / "):"")}));
}
export function liveLeague(teams,schedule,scores){
 const l=league(teams,schedule);
 for(const m of l.games){
   const s=scores[m.g.id],v=finalResult(m.g,s);
   if(v)l.add(m,v,s.homeScore,s.awayScore,s.homeTD,s.awayTD);
 }
 const standings=l.rank(true);
 const rows=Object.fromEntries(l.all.map(a=>[a.team.id,a]));
 for(const a of l.all){
   const opp=l.games.flatMap(m=>m.home===a?[m.away]:m.away===a?[m.home]:[]);
   a.sos=opp.reduce((n,b)=>n+b.units,0)/(2*opp.reduce((n,b)=>n+b.n,0)||1);
   a.line=[a.w,a.n-a.w-a.t,a.t].join("-");
 }
 return {l,standings,rows};
}
function cross(a,b,all){
 const matches=(a,mask)=>a.games.slice(0,a.n).filter(g=>g.opp.bit&mask);
 const pct=(gs,min=1)=>gs.length>=min?gs.reduce((s,g)=>s+g.units,0)/gs.length:null;
 const common=a.opponents&b.opponents;
 const val=t=>{
   const wins=matches(t,-1).filter(g=>g.units===2);
   const n=wins.reduce((s,g)=>s+g.opp.n,0);
   return [pct(matches(t,t===a?b.bit:a.bit)),pct(matches(t,common),4),
     n?wins.reduce((s,g)=>s+g.opp.units,0)/n:null,
     -all.filter(g=>g.pf>t.pf).length-all.filter(g=>g.pa<t.pa).length,t.pf-t.pa,t.fullTD?t.netTD:null];
 };
 const x=val(a),y=val(b);
 for(let i=0;i<x.length;i++)if(x[i]!=null&&y[i]!=null&&x[i]!==y[i])return x[i]<y[i]?a:b;
 return null;
}
export function draftBoard(state,round,post=[],field=null){
 const {l,standings}=state;
 const entrants=new Set(field?Object.values(field).flat():Object.values(standings.seeds).flatMap(g=>g.slice(0,7).map(t=>t.id)));
 const tier=id=>{
   if(!entrants.has(id))return 0;
   const loss=post.find(g=>g.lose===id);
   if(loss)return loss.r+1;
   return post.some(g=>g.r===3&&g.win===id)?6:5;
 };
 const pending=new Set();
 function weakest(group){
   if(group.length===1)return group[0];
   const split=fn=>[...new Set(group.map(fn))].map(k=>group.filter(a=>fn(a)===k));
   const conf=split(a=>a.team.conference);
   if(conf.length>1){
     const [a,b]=conf.map(weakest),x=cross(a,b,l.all);
     if(!x)group.forEach(t=>pending.add(t));
     return x||a;
   }
   const div=split(a=>a.div),pool=div.length>1?div.map(weakest):group.slice();
   const area=l.all.filter(t=>t.team.conference===group[0].team.conference);
   while(pool.length>1){
     const top=l.winner(pool,div.length===1,area);
     if(standings.trace.at(-1)?.why?.startsWith("Unresolved"))pool.forEach(t=>pending.add(t));
     pool.splice(pool.indexOf(top),1);
   }
   return pool[0];
 }
 const base=l.all.slice().sort((a,b)=>tier(a.team.id)-tier(b.team.id)||a.record-b.record||a.sos-b.sos||a.team.id.localeCompare(b.team.id));
 const ordered=[];
 while(base.length){
   const first=base[0],block=[];
   while(base.length&&tier(base[0].team.id)===tier(first.team.id)&&base[0].record===first.record){
     const tied=[],sos=base[0].sos;
     while(base.length&&base[0].sos===sos&&base[0].record===first.record&&tier(base[0].team.id)===tier(first.team.id))tied.push(base.shift());
     while(tied.length){const low=weakest(tied);block.push(low);tied.splice(tied.indexOf(low),1);}
   }
   for(let i=1;i<round;i++)block.push(block.shift());
   ordered.push(...block);
 }
 return ownership(ordered.map(a=>a.team.id),round).map((p,i)=>({...p,slot:i+1,group:tier(p.id),line:ordered[i].line,sos:ordered[i].sos,pending:pending.has(ordered[i])}));
}
