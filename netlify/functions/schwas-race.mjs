import regular from "./nfl-scores.mjs";
import {validNumber,validScores,validField,conferences,tally,decode,sameField} from "../../src/race/bracket.mjs";

import {forecast,checkedResults} from "../../src/race/contest.mjs";
const season=2026;
const cutoff=Date.parse("2027-01-16T17:00:00Z");
const base="https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";
const norm=x=>({WSH:"WAS",JAC:"JAX",LA:"LAR",ARZ:"ARI",OAK:"LV"}[x]||x);
const teamId=t=>norm(t?.abbreviation);
const known=new Set(Object.values(conferences).flat());
function demand(ok,message,status=400){
 if(!ok)throw Object.assign(new Error(message),{status,show:true});
}
async function external(url){
 const r=await fetch(url,{signal:AbortSignal.timeout(8500)});
 if(!r.ok)throw Error("Scoreboard unavailable");
 return r.json();
}
async function standings(year=season){
 const data=await external("https://site.api.espn.com/apis/v2/sports/football/nfl/standings?season="+year+"&seasontype=2");
 const field={AFC:[],NFC:[]},eliminated=[];
 for(const part of data.children||[])for(const row of part.standings?.entries||[]){
   const id=teamId(row.team),c=Object.keys(conferences).find(k=>conferences[k].includes(id));
   if(!c)continue;
   const get=name=>row.stats?.find(s=>s.name===name);
   const seed=Number(get("playoffSeed")?.value);
   if(seed>=1&&seed<=7)field[c][seed-1]=id;
   if(/^(e|eliminated)$/i.test(get("clincher")?.displayValue||""))eliminated.push(id);
 }
 return {field,eliminated};
}
const ranges=["20270114-20270120","20270121-20270127","20270128-20270202","20270212-20270216"];
async function games(r){
 const json=await external(base+"?dates="+ranges[r]+"&limit=50");
 const events=[];
 for(const e of json.events||[]){
   if(Number(e.season?.year??season)!==season||Number(e.season?.type??3)!==3)continue;
   const t=Date.parse(e.date);
   const day=Number(e.date?.slice(0,10).replaceAll("-",""));
   const [start,end]=ranges[r].split("-").map(Number);
   if(!Number.isFinite(t)||day<start||day>end)continue;
   const sides=e.competitions?.[0]?.competitors||[],pair=sides.map(x=>teamId(x.team));
   if(pair.length!==2||pair[0]===pair[1]||!pair.every(x=>known.has(x)))continue;
   const finished=e.status?.type?.completed===true;
   const pts=sides.map(x=>{
     const raw=x.score?.value??x.score;
     return typeof raw==="number"||typeof raw==="string"&&/^\d+$/.test(raw.trim())?Number(raw):null;
   });
   const best=pts[0]>pts[1]?0:1;
   const valid=finished&&pts.every(validNumber)&&pts[0]!==pts[1]&&sides[best].winner!==false&&sides[1-best].winner!==true;
   events.push({r,t,pair,started:e.status?.type?.state==="in"||finished,badScore:finished&&!valid,
     win:valid?pair[best]:null,lose:valid?pair[1-best]:null,high:valid?pts[best]:null,low:valid?pts[1-best]:null});
 }
 if(events.length>[6,4,2,1][r]||new Set(events.flatMap(e=>e.pair)).size!==events.length*2)throw Error("Unexpected games");
 return events;
}
export async function playoffs(now=Date.now()){
 const empty={field:null,results:[],deadline:cutoff,missing:false};
 if(now<Date.parse("2027-01-10"))return empty;
 const [table,...weeks]=await Promise.allSettled([standings(),...ranges.map((_,r)=>games(r))]);
 const wc=weeks[0].value||[],events=weeks.flatMap(w=>w.value||[]);
 const deadline=Math.min(cutoff,...wc.map(g=>g.t));
 let field=table.value?.field;
 const manual=process.env.SCHWAS_SEEDS_2026;
 if(manual)field=JSON.parse(manual);
 const verified=validField(field)&&wc.length===6&&Object.values(field).every(f=>[1,2,3].every(i=>
   wc.some(e=>e.pair.includes(f[i])&&e.pair.includes(f[7-i]))));
 const missing=events.some(e=>e.badScore)||weeks.some((w,i)=>now>=Date.parse(["2027-01-16","2027-01-23","2027-01-31","2027-02-14"][i])&&
   (!w.value?.length||w.value.length!==[6,4,2,1][i]||w.value.some(e=>e.started&&!e.win&&now>e.t+8*3600000)));
 return {field:verified?field:null,deadline,started:events.some(e=>e.started),results:events.filter(e=>e.win),missing};
}
// Use the NFL's current season/week, independent of the user's selected week
// and of the frozen 2026 draft. Do not unlock if the feed is ambiguous.
export async function currentGuide(){
 const current=await external(base);
 const e=current.events?.[0];
 const year=Number(e?.season?.year??current.season?.year);
 const phase=Number(e?.season?.type??current.season?.type?.id??current.season?.type);
 const week=Number(e?.week?.number??current.week?.number);
 const now=new Date(), calendar=now.getUTCFullYear();
 if(phase!==2||year!==(now.getUTCMonth()===0?calendar-1:calendar)||!Number.isInteger(week)||week<11||week>18)
   return {season:year,week:0,locked:true,games:[],results:[]};
 const collect=async w=>{
   const json=await external(base+"?dates="+year+"&seasontype=2&week="+w+"&limit=100");
   const rows=[];
   for(const g of json.events||[]){
     if(+g.season?.year!==year||+g.season?.type!==2||+(g.week?.number??json.week?.number)!==w)continue;
     const both=g.competitions?.[0]?.competitors||[];
     const home=both.find(x=>x.homeAway==="home"),away=both.find(x=>x.homeAway==="away");
     const homeTeam=teamId(home?.team),awayTeam=teamId(away?.team);
     if(!known.has(homeTeam)||!known.has(awayTeam))continue;
     const type=g.status?.type;
     if(type?.state==="post"&&(!type.completed||/cancel|suspended|postponed/i.test(type.name)))throw Error("Invalid final");
     const score=x=>x.score==null||x.score===""?null:Number(x.score?.value??x.score);
     rows.push({week:w,id:w+"-"+awayTeam+"-"+homeTeam,homeTeam,awayTeam,kickoff:g.date,state:type?.state,homeScore:score(home),awayScore:score(away)});
   }
   return rows;
 };
 const [weeks,table]=await Promise.all([Promise.all(Array.from({length:18},(_,i)=>collect(i+1).catch(()=>[]))),standings(year).catch(()=>({}))]);
 const games=weeks.flat();
 if(games.length!==272||new Set(games.map(g=>g.id)).size!==272||![...known].every(id=>games.filter(g=>[g.homeTeam,g.awayTeam].includes(id)).length===17)){
   demand(year===season,"Incomplete NFL schedule.",503);
   // Use the installed 2026 schedule as a second source for future matchups.
   const res=await regular(new Request("https://local.invalid/?throughWeek="+week));
   const reg=await res.json();
   demand(res.ok&&!reg.weeksFailed?.length&&reg.games?.length,"Incomplete results.",503);
   return {week,season:year,locked:false,at:Date.now(),games:reg.games,eliminated:table.eliminated||[]};
 }
 const schedule=games.map(({id,week,awayTeam,homeTeam})=>({id,week,awayTeam,homeTeam}));
 return {week,season:year,locked:false,at:Date.now(),games:games.filter(g=>g.week<=week),schedule,eliminated:table.eliminated||[]};
}

export async function live(now=Date.now()){
 const date=new Date(now).toLocaleDateString("en-CA",{timeZone:"America/New_York"});
 const last=date>="2027-01-12";
 let week=18;
 if(!last){
   const current=await external(base);
   const evt=current.events?.[0];
   const year=Number(current.season?.year??evt?.season?.year);
   const type=Number(evt?.season?.type??current.season?.type?.id??current.season?.type??current.season?.typeId);
   week=Number(current.week?.number??evt?.week?.number);
   if(year===season&&type===3)week=18;
   else demand(year===season&&type===2&&Number.isInteger(week)&&week>=1&&week<=18,"Week unavailable.",503);
 }
 const [reg,extra]=await Promise.all([
   regular(new Request("https://local.invalid/?throughWeek="+week)).then(r=>r.json()),
   last?playoffs(now):standings().catch(()=>({eliminated:[]}))
 ]);
 demand(reg.games?.length&&reg.weeksFailed?.length===0,"Incomplete NFL results. Try again shortly.",503);
 return {week,season,locked:week<11||last,games:reg.games,at:now,results:extra.results||[],field:last?extra.field:null,missing:extra.missing,eliminated:extra.eliminated||[]};
}
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(x);
function clean(x,n){
 demand(typeof x==="string"&&x.trim()&&x.trim().length<=n&&!/[\x00-\x1f]/.test(x),"Check the group name and nickname.");
 return x.trim();
}
function database(url,key){
 return async (name,query,method="GET",row=null,ignore=false)=>{
   const res=await fetch(url+"/rest/v1/schwas_"+name+"_26?"+query,{
     method,headers:{apikey:key,"Content-Type":"application/json",Prefer:"return=representation"+(ignore?",resolution=ignore-duplicates":"")},
     body:row?JSON.stringify(row):undefined,signal:AbortSignal.timeout(8000)});
   demand(res.ok,"Pool storage is unavailable. Check the setup SQL and function settings.",503);
   return res.json();
 };
}
export async function privatePool(b,uid,db,load=playoffs){
 const mine="user_id=eq."+uid;
 if(b.action==="list"){
   const rows=await db("entries",mine+"&select=pool_id,nickname,schwas_pools_26(title)");
   return {groups:rows.map(r=>({id:r.pool_id,title:r.schwas_pools_26.title,nickname:r.nickname}))};
 }
 const id=b.id;
 const isLocked=s=>!!s.started||s.results.length>0||Date.now()>=s.deadline;
 if(["create","peek","join"].includes(b.action)){
   let group;
   if(b.action!=="create"){
     demand(typeof b.invite==="string"&&/^[a-f0-9]{32}$/.test(b.invite),"Check your invite link.");
     [group]=await db("pools","select=id,title&invite=eq."+b.invite);
     demand(group,"This invite is no longer valid. Ask the host for a new link.",404);
     const [row]=await db("entries","pool_id=eq."+group.id+"&"+mine+"&select=pool_id");
     if(row)return {title:group.title,id:group.id,joined:true};
   }
   const s=await load();
   demand(!isLocked(s),"Entries are closed for this postseason.",409);
   if(b.action==="peek")return {title:group.title,joined:false};
   const nickname=clean(b.nickname,32);
   if(b.action==="create"){
     [group]=await db("pools","select=id","POST",{title:clean(b.title,50),owner_id:uid});
   }
   await db("entries","on_conflict=pool_id,user_id","POST",{pool_id:group.id,user_id:uid,nickname},true);
   return {id:group.id};
 }
 demand(uuid(id)&&["read","save","rotate"].includes(b.action),"Choose a group.");
 const pool="pool_id=eq."+id;
 const [me]=await db("entries",pool+"&"+mine);
 demand(me,"This group is private.",403);
 let [group]=await db("pools","id=eq."+id);
 demand(group,"Group unavailable.",404);
 const owner=group.owner_id===uid;
 const state=await load();
 const locked=isLocked(state);
 if(b.action==="rotate"){
   demand(owner,"Only the host can replace a link.",403);
   demand(!locked,"Entries are closed.",409);
   [group]=await db("pools","id=eq."+id,"PATCH",{invite:crypto.randomUUID().replaceAll("-","")});
 }
 if(b.action==="save"){
   demand(!locked,"This bracket is locked.",409);
   demand(!state.missing&&sameField(state.field,b.field),"Refresh the confirmed playoff field.",409);
   const scores=b.scores===undefined?{}:b.scores;
   demand(validScores(state.field,b.picks,scores),"Pick all 13 winners. Enter both scores or leave both blank. Each winner must score more.");
   const saved=await db("entries",pool+"&"+mine,"PATCH",{picks:{winners:b.picks,scores},field:state.field});
   demand(saved.length===1,"Could not confirm this entry.",409);
 }
 const entries=await db("entries",pool+"&select=nickname,picks,field,user_id,saved_at&order=nickname.asc,user_id.asc");
 const self=entries.find(e=>e.user_id===uid);
 demand(self,"Group unavailable.",403);
 const own=decode(self),submitted=entries.map(row=>({row,entry:decode(row)})).filter(x=>x.entry);
 const field=state.field||(locked?own?.field:null);
 const missing=!!state.missing||!!(own&&(!checkedResults(field,state.results)||submitted.some(x=>!sameField(x.entry.field,field))));
 // Before entry, only a count is public to the invitee. Until lock no
 // participant receives another bracket, score guess, or derived win odds.
 const board=[];
 let trials=0;
 if(own){
   const reveal=locked&&!missing;
   if(reveal)trials=state.results.length===13||submitted.length===1?1:Math.max(200,Math.min(5000,Math.floor(150000/submitted.length)));
   const odds=reveal?forecast(field,state.results,submitted.map(x=>x.entry),trials):[];
   submitted.forEach(({row,entry},i)=>{
     const stats=tally(entry.field,entry.picks,missing?[]:state.results,entry.scores);
     const item={name:row.nickname,me:row.user_id===uid,...stats};
     if(locked)item.entry=entry;
     if(reveal)item.odds=odds[i];
     board.push(item);
   });
   board.sort((a,b)=>b.total-a.total);
 }
 return {title:group.title,invite:owner&&!locked?group.invite:null,board,locked,count:submitted.length,trials,
   nickname:self.nickname,picks:own?.picks||null,scores:own?.scores||{},saved:self.saved_at,
   deadline:state.deadline,results:state.results,field,missing};
}
export default async function handle(request){
 const reply=(body,status=200,cache=false)=>Response.json(body,{status,headers:{
   "Cache-Control":cache?"public, max-age=30":"private, no-store",
   "Netlify-CDN-Cache-Control":cache?"public, s-maxage=90":"no-store"}});
 try{
   if(request.method==="GET")return reply(new URL(request.url).searchParams.get("view")==="guide"?await currentGuide():await live(),200,true);
   demand(request.method==="POST","Unsupported method.",405);
   const auth=request.headers.get("authorization");
   demand(/^Bearer [A-Za-z0-9_.-]+$/.test(auth||""),"Please sign in.",401);
   const url=process.env.VITE_SUPABASE_URL?.replace(/\/$/,""),key=process.env.SUPABASE_SECRET_KEY;
   demand(url&&key?.startsWith("sb_secret_")&&process.env.VITE_SUPABASE_PUBLISHABLE_KEY,"Private pools need the Supabase function settings.",503);
   const user=await fetch(url+"/auth/v1/user",{headers:{apikey:process.env.VITE_SUPABASE_PUBLISHABLE_KEY,Authorization:auth},signal:AbortSignal.timeout(6000)});
   demand(user.ok,"Sign in again to use private pools.",401);
   const u=await user.json();
   demand(uuid(u.id)&&!u.is_anonymous,"Sign in with an account.",401);
   const body=await request.text();
   demand(body.length<4500,"Request too large.",413);
   return reply(await privatePool(JSON.parse(body),u.id,database(url,key)));
 }catch(e){return reply({error:e.show?e.message:"The service could not refresh. Please retry."},e.show?e.status:503);}
}
