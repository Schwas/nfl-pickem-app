import {appRequest,origin,feedback,native,canShare,shareGroup} from "../mobile/platform.js";
import {routes,margins,scenario,eventKey} from "./contest.mjs";
import {useEffect,useState,useRef,useMemo} from "react";
import {bracket,points,rounds,revise,validField,validNumber,validScores,perfect,compileEntry,lineBonus} from "./bracket.mjs";
import {draftBoard,liveLeague} from "./draft.mjs";
import "./race.css";

const api="/.netlify/functions/schwas-race";
const when=t=>new Date(t).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"});
const index=teams=>Object.fromEntries(teams.map(t=>[t.id,t]));
function Team({map,id,short=false}){
 const t=map[id];
 return <span className="sr-team">{t?.logoImage&&<img src={t.logoImage} alt=""/>}{short?id:t?.name||id||"To be decided"}</span>;
}
function Selector({teams,value,onChange,all=false}){
 return <select aria-label="Team" value={value} onChange={e=>onChange(e.target.value)}>
   {all&&<option value="">All teams</option>}
   {teams.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
 </select>;
}
function percent(odds){
 if(!odds)return "—";
 if(odds.lock===1)return "100%";
 if(odds.lock===0)return "0%";
 if(odds.p<.001)return "<0.1%";
 if(odds.p>.999)return ">99.9%";
 return (odds.p*100).toFixed(1)+"%";
}
function Outcome({o,base,id,conference,goal}){
 const diff=o.odds?Math.round(1000*(o.odds.p-base.p))/10:null;
 const result=o.result==="TIE"?"Tie":o.result+" wins";
 return <div className="sr-outcome">
   <div><b>{result}</b><span>#{o.seed} {conference} · #{o.div} division</span></div>
   <strong aria-label={id+" "+goal+" if "+result+" "+(o.odds?percent(o.odds):"pending")}>{percent(o.odds)}</strong>
   <span className={diff>0?"sr-gain":diff<0?"sr-loss":""}>{diff===null?"—":(diff>0?"+":diff<0?"−":"")+Math.abs(diff).toFixed(1)+" pp"}</span>
 </div>;
}
function Guide({teams,data,initial,tick}){
 const [id,set]=useState(initial||"DET"),[report,update]=useState(null);
 const map=index(teams);
 // A time stamp, polling refresh or in-game score change alone shouldn't
 // redraw the odds. Only completed scores enter the comparison.
 const request=useMemo(()=>data.locked?null:JSON.stringify({
   id,week:data.week,season:data.season,eliminated:data.eliminated||[],
   teams:teams.map(({id,name,division,conference})=>({id,name,division,conference})),
   schedule:data.schedule.map(({id,homeTeam,awayTeam,week,neutralSite,kickoff})=>({id,homeTeam,awayTeam,week,neutralSite,kickoff})),
   scores:Object.fromEntries(Object.entries(data.scores).filter(([,s])=>s?.state==="post").map(([key,s])=>[key,{
    state:"post",homeScore:s.homeScore,awayScore:s.awayScore,homeTD:s.homeTD,awayTD:s.awayTD
   }]))
 }),[data,teams,id]);
 useEffect(()=>{
   if(!request)return;
   const w=new Worker(new URL("./guide-worker.mjs",import.meta.url),{type:"module"});
   let active=true;
   w.onmessage=e=>{if(active)update({...e.data,request});};
   w.onerror=()=>{if(active)update({request,error:"Could not read this week. Refresh to retry."});};
   w.postMessage(JSON.parse(request));
   return ()=>{active=false;w.terminate();};
 },[request,tick]);
 if(data.locked)return <div className="sr-card"><h3>Rooting guide locked</h3>Available during Weeks 11–18 of each regular season.</div>;
 const r=report?.request===request?report:null;
 const goal={playoff:"playoff chance",division:"division title chance",first:"No. 1 seed chance"}[r?.goal];
 return <>
  <div className="sr-row"><Selector {...{teams,value:id,onChange:set}}/>
   {r?.line&&<b>{r.line} · #{r.seed} {map[id].conference} · {r.label}</b>}
  </div>
  {!r?<p role="status">Checking the standings…</p>:r.error?<p>{r.error}</p>:r.out?<div className="sr-card">
   <h3>Root for a better draft pick</h3><p>{map[id].name} are mathematically out of the playoffs.</p>
   {data.season===2026&&<p>{r.owner!==id?"The "+map[r.owner]?.name+" currently hold this team’s first-round pick. ":""}{r.owned.length?"First-round slots to watch · "+r.owned.join(", "):"No first-round pick currently held. Check later rounds on the draft board."}</p>}
  </div>:r.first?<div className="sr-card">No. 1 seed clinched. No remaining game can improve your seed.</div>:<>
  {r.list.length>0&&<div className="sr-odds-intro">
    <div><small>{id} {goal} now</small><strong>{percent(r.base)}</strong></div>
    <div>
     {r.seedingOnly?<p>{r.label} clinched. Only seeding is still in play. Compare each result’s immediate effect on {id}’s position below.</p>:
       <p>Rooting advice uses current standings. The percentages estimate {id}’s chances at season’s end after each possible result. Saved picks are excluded.</p>}
     {r.seedingOnly?null:r.estimateError?<p role="alert">Odds unavailable. Refresh to retry.</p>:
       <small role="status">{!r.base?"Calculating odds…":r.base.runs.toLocaleString("en-US")+" simulations per outcome"+(r.calculating?" · refining…":"")} · pp = percentage points</small>}
    </div>
  </div>}
  {r.done?<h3>Week {data.week} is complete.</h3>:!r.list.length?<h3>No remaining games with a clear benefit this week.</h3>:null}
  <div className="sr-guides">{r.list.map(({g,targets,reason,options},i)=><article className="sr-card sr-game" key={g.id}>
   <div className="sr-row"><small>#{i+1} · {g.awayTeam} at {g.homeTeam}</small><small>{data.scores[g.id]?.state==="in"?"In progress":g.kickoff?when(g.kickoff):""}</small></div>
   <h3>Root for {targets.map(x=>x==="TIE"?"a tie":map[x].name).join(" or ")}</h3>
   <p>{reason}</p>
   <div className="sr-compare">
    <small>{id} {goal} by outcome</small>
    {options.map(o=><Outcome key={o.result} {...{o,id,goal}} conference={map[id].conference} base={r.base}/>)}
   </div>
  </article>)}</div>
  {!!r.list.length&&!r.seedingOnly&&<details className="sr-explain"><summary>How to read the percentages</summary>
    <p>Each row fixes that single result and simulates the rest of the season using completed scores, team ratings, home field and NFL tiebreakers. A game in progress stays undecided until final. The three percentages describe separate scenarios and do not add up to 100%.</p>
    <p>Changes are measured against your team’s chance now. The seed and division rank show the immediate standings after just that result. The best outcome for today’s standings can differ from the highest estimated chance at season’s end. Small differences can come from sampling. Exact 0% and 100% require a mathematical check.</p>
  </details>}
  </>}
 </>;
}
function Draft({teams,data}){
 const [round,set]=useState(1),[filter,choose]=useState("");
 const map=index(teams);
 const rows=useMemo(()=>draftBoard(liveLeague(teams,data.schedule,data.scores),round,data.results,data.field),[data,teams,round]);
 const picks=rows.filter(x=>!filter||x.owner===filter||x.id===filter||(!x.owner&&x.note.includes(filter)));
 return <>
  <div className="sr-row"><div className="sr-rounds">{[1,2,3,4,5,6,7].map(n=><button key={n} aria-pressed={round===n} onClick={()=>set(n)}>{n}</button>)}</div>
  <Selector teams={teams} value={filter} onChange={choose} all/></div>
  <p>Round {round} · Current order by completed results. Each slot follows its original team’s record and opponents’ win percentage (SOS). {filter&&"Showing acquired, retained, outgoing and possible picks."}</p>
  <div className="sr-card sr-board"><div className="sr-pick sr-head"><span>Slot</span><span>Pick holder</span><span>Origin</span><span>Record</span><span>SOS</span></div>
  {picks.map(p=><div className="sr-pick" key={p.id}>
    <b>{round}.{String(p.slot).padStart(2,"0")}{p.pending?"†":""}</b>
    <div>{p.owner?<Team map={map} id={p.owner}/>:<strong>Pending</strong>}
    {p.note&&<small>{p.note}</small>}{p.group>0&&<small>{["","Wild Card exit","Divisional exit","Conference exit","Runner-up","Playoff field","Champion"][p.group]}</small>}</div>
    <span className={p.owner!==p.id?"sr-accent":""}>{p.id}</span><span>{p.line}</span><span>{p.sos.toFixed(3).replace(/^0/,"")}</span>
  </div>)}
  {!picks.length&&<p>No associated slots this round.</p>}</div>
  <p>Provisional slots within each round. Playoff positions move with postseason results. † Further tiebreak required. Compensatory and forfeited selections are not included. {data.missing&&"Postseason feed incomplete."}</p>
  <p>Trade snapshot · Dec 23, 2026. Pending means conditions or the exact source pick are unresolved. <a target="_blank" rel="noreferrer" href="https://www.prosportstransactions.com/football/DraftTrades/Years/2027.htm">Trade tracker</a> · <a target="_blank" rel="noreferrer" href="https://www.nfl.com/news/2027-nfl-draft-order-biggest-needs-for-every-team">NFL draft order</a></p>
 </>;
}
function Current({tab,teams,initial,schedule}){
 const [data,set]=useState(null),[error,fail]=useState(""),[tick,retry]=useState(0);
 const draft=tab==="draft";
 useEffect(()=>{
   const ac=new AbortController();
   let timer;
   async function fetchData(){
    try{
     const res=await appRequest(api+(draft?"?view=draft":"?view=guide"),{signal:ac.signal,cache:"no-store"});
     const d=await res.json();
     if(!res.ok||(!d.locked&&!d.week)||(draft&&!d.week))throw Error(d.error);
     const list=d.schedule||schedule;
     const scores={};
     const key=g=>[g.week,g.awayTeam,g.homeTeam].join(":");
     const neutral=new Set(d.season===2026?schedule.filter(g=>g.neutralSite).map(key):[]);
     const byKey=new Map(d.games.map(g=>[key(g),g]));
     const full=list.map(g=>{
       const s=byKey.get(key(g));
       if((!d.locked||draft)&&g.week<=d.week&&(!s||!["pre","in","post"].includes(s.state)||(g.week<d.week&&s.state!=="post")||(s.state==="post"&&(!Number.isFinite(s.awayScore)||!Number.isFinite(s.homeScore)))))throw Error("Waiting for complete NFL results. Refresh shortly.");
       if(s)scores[g.id]=s;
       return {...g,neutralSite:g.neutralSite??neutral.has(key(g)),kickoff:s?.kickoff};
     });
     if(!ac.signal.aborted){set({...d,scores,schedule:full});fail("");}
    }catch(e){if(!ac.signal.aborted){set(null);fail(e.message?.startsWith("Waiting")?e.message:"NFL results unavailable. No projections substituted.");}}
    if(!ac.signal.aborted)timer=setTimeout(fetchData,120000);
   }
   fetchData();return ()=>{clearTimeout(timer);ac.abort();};
 },[draft,tick,schedule]);
 return <>
  <div className="sr-row"><div><small>{data?.week?"Week "+data.week+" · ":""}{data?.at?"Updated "+when(data.at):"NFL results"}</small>
  <h2>{draft?"2027 draft order":"Rooting guide"}</h2></div><button onClick={()=>{fail("");retry(n=>n+1);}}>Refresh</button></div>
  {error?<p role="alert">{error}</p>:!data?<p role="status">Checking NFL results…</p>:draft?<Draft {...{teams,data}}/>:<Guide {...{teams,data,initial,tick}}/>}
 </>;
}
const inviteKey="schwas-26-invite";
const hashToken=()=>/^#join=([a-f0-9]{32})$/i.exec(window.location.hash||"")?.[1]?.toLowerCase();
function remembered(){
 try{
   const item=JSON.parse(window.sessionStorage.getItem(inviteKey));
   return item?.until>Date.now()&&/^[a-f0-9]{32}$/.test(item.code)?item.code:"";
 }catch{return "";}
}
export function useGroupInvite(session,setTab){
 const [invite,setInvite]=useState(()=>hashToken()||remembered());
 useEffect(()=>{
   function receive(){
     const code=hashToken();
     if(!code)return;
     try{window.sessionStorage.setItem(inviteKey,JSON.stringify({code,until:Date.now()+3600000}));}catch{/* The URL still works. */}
     setInvite(code);setTab("bracket");
   }
   receive();
   window.addEventListener("hashchange",receive);
   return ()=>window.removeEventListener("hashchange",receive);
 },[setTab]);
 useEffect(()=>{if(invite)setTab("bracket");},[invite,session?.user?.id,setTab]);
 function clear(){
   setInvite("");
   try{window.sessionStorage.removeItem(inviteKey);}catch{/* storage disabled */}
   if(hashToken()===invite)window.history.replaceState(window.history.state,"",window.location.pathname+window.location.search);
 }
 return [invite,clear];
}
const validLine=(g,line)=>!line||validNumber(line[g.a])&&validNumber(line[g.b])&&line[g.win]>line[g.win===g.a?g.b:g.a];
const numeric=raw=>/^\d{1,3}$/.test(raw)?Number(raw):"";
function Tree({teams,field,picks,scores,change,score,busy,locked,results=[],name}){
 const map=index(teams),games=bracket(field,picks);
 function matchup(g){
   const seed=x=>field[map[x]?.conference]?.indexOf(x)+1;
   const line=scores[g.key],bad=!validLine(g,line);
   const actual=results.find(x=>x.r===g.r&&[g.a,g.b].includes(x.win)&&[g.a,g.b].includes(x.lose));
   const bonus=actual?lineBonus(line,actual):0;
   return <div key={g.key} className="sr-match">{[g.a,g.b].map((id,i)=>{
     const success=id&&results.find(x=>x.r===g.r&&x.win===id);
     const lost=id&&results.find(x=>x.r<=g.r&&x.lose===id);
     return <div key={i} className="sr-side">
      <button type="button" disabled={busy||locked||!g.a||!g.b} aria-pressed={!!id&&id===g.win}
        onClick={()=>{feedback();change(revise(field,picks,g,id));}}>
        <span>{id?seed(id):"–"}</span>{id?<Team {...{map,id}}/>:"Awaiting winner"}<b>{success?"✓":lost?"×":id&&g.win===id?"●":""}</b>
      </button>
      {locked?<span className="sr-guess">{line?.[id]??"–"}</span>:
       <input aria-label={rounds[g.r]+" "+(id||g.key+" team "+(i+1))+" predicted score"} aria-invalid={bad}
         disabled={busy||!g.win} placeholder="–" inputMode="numeric" maxLength={3} value={line?.[id]??""}
         onChange={e=>{const raw=e.target.value;if(/^\d{0,3}$/.test(raw))score(g,id,numeric(raw));}}/>}
     </div>;
   })}
   {bad&&<span role="alert">Enter both scores with the winner ahead, or clear both.</span>}
   {actual&&<span className="sr-result">Final · {actual.win} {actual.high}–{actual.low} {actual.lose}
    {bonus>0&&<strong> +{bonus} {bonus===5?"exact":"total"}</strong>}</span>}
   </div>;
 }
 const champ=games.at(-1).win;
 return <>
   <div className="sr-row"><b>{name?name+" · ":""}{games.filter(g=>g.win).length} / 13 picks</b><span>First-round byes · {field.AFC[0]} &amp; {field.NFC[0]}</span></div>
   <p>{locked?"Highlighted teams are the submitted picks. Numbers beside them are score guesses. A check marks a win and × marks an eliminated team.":"Pick each winner, then add both final scores for a shot at bonus points. Scores are optional. Changing a pick clears any predictions that no longer match."}</p>
   {["AFC","NFC"].map(c=><section key={c} className="sr-card">
    <h3>{c}</h3><div className="sr-tree">{rounds.slice(0,3).map((r,i)=><div key={r}><small>{r} · {points[i]} pt{points[i]>1?"s":""}</small><div className="sr-stack">{games.filter(g=>g.conf===c&&g.r===i).map(matchup)}</div></div>)}</div>
   </section>)}
   <div className="sr-card sr-final"><div><small>Super Bowl LXI · 8 pts</small>{matchup(games.at(-1))}</div>
   <div><small>{name?"Champion pick":"Your champion"}</small><h3>{champ?<Team map={map} id={champ}/>:"Pick the winner"}</h3></div></div>
 </>;
}
function chance(m,pool){
 if(!m.odds)return "—";
 if(pool.results.length===13)return m.total===pool.board[0].total?(pool.board[1]?.total===m.total?"Tied":"Won"):"—";
 if(pool.board.length===1)return "100%";
 const pct=m.odds.share*100;
 return pct<0.1?"<0.1%":pct>99.9?">99.9%":pct.toFixed(1)+"%";
}
function Board({pool,view,setView}){
 return <div className="sr-group-board">
   <div className="sr-row"><h3>{pool.title} · Leaderboard</h3><small>{pool.count} {pool.count===1?"entry":"entries"}</small></div>
   {pool.missing&&<p role="alert">Results are incomplete. Scoring and win chances are paused. Refresh shortly.</p>}
   {!pool.picks?<p>{pool.locked?"Entries have closed. Only players with submitted brackets can view this group’s standings.":"Submit your bracket to see the other players’ nicknames. Your spot is reserved as "+pool.nickname+"."}</p>:<>
    <div className="sr-board">
     <div className="sr-standing sr-head">{["#","Player","WC","DIV","CONF","SB","Pts",pool.results.length===13?"Finish":"Win %"].map(x=><span key={x}>{x}</span>)}</div>
     {pool.board.map((m,i)=><div key={i} className={"sr-standing"+(m.me?" sr-me":"")}>
      <b>{pool.missing?"–":pool.board.findIndex(x=>x.total===m.total)+1}</b>
      <span>{pool.locked?<button className="sr-view" type="button" aria-pressed={i===view} onClick={()=>setView(i)}>{m.name}{m.me?" (you)":""}</button>:m.name+(m.me?" (you)":"")}
       <small>{pool.locked?"View bracket":"Entered"}</small></span>
      {m.byRound.map((x,j)=><span key={j}>{pool.missing?"–":x}</span>)}<b>{pool.missing?"–":m.total}</b><strong>{chance(m,pool)}</strong>
     </div>)}
    </div>
    <p>{pool.locked?"Select a nickname to view that player’s bracket below.":"Other brackets and win estimates unlock together at the deadline."}</p>
    {pool.locked&&!pool.missing&&pool.results.length<13&&<p>{pool.count===1?"You’re the only entrant.":pool.trials.toLocaleString()+" simulated finishes based on seeds, home field and sampled scores. Ties split win credit equally. Estimates update with final scores."}</p>}
   </>}
   <p>{pool.locked?"Locked":"Deadline"} · {when(pool.deadline)} · {pool.results.length}/13 final</p>
   <details><summary>Scoring and privacy</summary>
     <p>Each winning team earns the points for that round, even if the opponent changes. Pick all winners across both conferences in a round to earn its sweep bonus.</p>
     <div className="sr-rules">{rounds.map((r,i)=><div key={r}><b>{r}</b><span>{points[i]} per win</span><strong>{perfect[i]?"+"+perfect[i]+" for "+[6,4,2][i]+" of "+[6,4,2][i]:"No sweep bonus"}</strong></div>)}</div>
     <p>Same teams, same round. Earn +5 for both team scores exactly right, or +1 for the combined total even with the wrong winner. Only the higher bonus applies. The maximum is 108 points.</p>
     <p>One entry per account in this group. Edit until the deadline or first kickoff, whichever comes first. Only entrants can see nicknames after submitting and brackets after lock. Tied leaders share first place.</p>
   </details>
 </div>;
}
function Paths({pool}){
 const {field,results,board}=pool;
 const me=board.findIndex(x=>x.me);
 const entries=useMemo(()=>board.map(x=>x.entry),[board]);
 const rows=useMemo(()=>entries.map(compileEntry),[entries]);
 const report=useMemo(()=>routes(field,results,entries,me),[field,results,entries,me]);
 if(!report)return null;
 const {best,count,winning,tying,common}=report;
 const remaining=best.games.filter(e=>!results.includes(e));
 return <section className="sr-card sr-paths">
   <small>Your path · {pool.title}</small>
   <h3>{best.target>0?"One way to win":best.target===0?"One way to tie for first":"Closest finish found"}</h3>
   {best.target>=0?<p>With the results below you finish {best.margin>0?<b className="sr-accent">{best.margin} {best.margin===1?"point":"points"} ahead</b>:<b className="sr-accent">tied for first</b>} at {best.own} points. {best.bonuses?"Aim for the marked bonuses. Try the example below to see the exact scores used.":"In this example, nobody earns another score bonus."}</p>:
     <p>No winning example found. You finish {Math.abs(best.margin)} points behind in this example. Other scores can change the result.</p>}
   <div className="sr-route">{rounds.map((label,r)=>{
    const set=remaining.filter(e=>e.r===r);
    return set.length?<div key={label}><small>{label}</small>{set.map(e=>{
     const target=best.keys.includes(eventKey(e))?lineBonus(rows[me].lines[r][e.win],e):0;
     return <div key={eventKey(e)}><b>{e.win}</b> over {e.lose} {target===5?<strong> · {e.high}–{e.low} exact +5</strong>:target===1?<strong> · {e.high+e.low} total +1</strong>:null}</div>;
    })}</div>:null;
   })}</div>
   {common.length>0&&<p>In every first-place or tied example found, these teams win the indicated round. <b>{common.map(([r,id])=>id+" ("+rounds[r]+")").join(" · ")}</b></p>}
   <p>Checked {count} possible winner combinations with sample scores. {winning} had a winning example and {tying} had a tie for first as the best finish found. These counts aren’t odds. Score bonuses can change who wins.</p>
   <WhatIf {...{field,results,rows,me,board}} start={remaining}/>
 </section>;
}
function WhatIf({field,results,rows,me,board,start}){
 const [overrides,adjust]=useState({});
 const guess=Object.fromEntries(start.map(e=>[eventKey(e),e]));
 const inputs={...guess,...overrides};
 const games=scenario(field,results,inputs);
 const future=games.filter(e=>!results.includes(e));
 const [partial,setPartial]=useState({});
 const raw=(e,id)=>partial[eventKey(e)]?.[id]??(e.win===id?e.high:e.low);
 const bad=e=>raw(e,e.win)===""||raw(e,e.lose)===""||raw(e,e.win)===raw(e,e.lose);
 const ready=!future.some(bad);
 const gap=margins(rows,games,me);
 function change(e,id,value){
   if(!/^\d{0,3}$/.test(value))return;
   const key=eventKey(e);
   const pair={[e.win]:raw(e,e.win),[e.lose]:raw(e,e.lose),[id]:numeric(value)};
   setPartial({...partial,[key]:pair});
   if(pair[e.win]===""||pair[e.lose]===""||pair[e.win]===pair[e.lose])return;
   const [win,lose]=pair[e.win]>pair[e.lose]?[e.win,e.lose]:[e.lose,e.win];
   adjust({...overrides,[key]:{r:e.r,win,lose,high:pair[win],low:pair[lose]}});
 }
 return <details><summary>Try different scores</summary>
  <p>Change a score or flip a winner to see your finish. New matchups start at 27–20. Picks and official results stay unchanged.</p>
  <div className="sr-scenarios">{future.map(e=>{
    const key=eventKey(e),side=(guess[key]||e).win;
    const teams=[side,e.win===side?e.lose:e.win];
    if(!guess[key])teams.sort();
    return <div key={key}><small>{rounds[e.r]}</small>
      {teams.map(id=><label key={id}>{id}<input aria-label={rounds[e.r]+" what if "+id} inputMode="numeric" maxLength={3}
        value={raw(e,id)} aria-invalid={bad(e)} onChange={ev=>change(e,id,ev.target.value)}/></label>)}
      <button type="button" disabled={bad(e)} onClick={()=>{
        adjust({...overrides,[key]:{...e,win:e.lose,lose:e.win}});
        setPartial({...partial,[key]:null});
      }}>Flip winner</button></div>;
  })}</div>
  <div className="sr-row"><b role="status">{ready?"You "+gap.own+" · "+board[gap.index].name+" "+gap.other+" · "+(gap.margin>0?"You win by "+gap.margin:gap.margin===0?"Tied for first":"Behind by "+(-gap.margin)):"Fill in both scores. Playoff games can’t end in a tie."}</b>
    <button type="button" onClick={()=>{adjust({});setPartial({});}}>Reset example</button></div>
 </details>;
}
function Pool({teams,seeds,session,initialName,groupInvite,clearGroupInvite}){
 const [groups,setGroups]=useState([]),[id,select]=useState(""),[pool,setPool]=useState(null);
 const [form,mode]=useState(""),[nickname,nick]=useState(initialName||""),[value,input]=useState("");
 const [busy,working]=useState(false),[error,fail]=useState(""),[local,edit]=useState({}),[notice,say]=useState("");
 const [lines,setLines]=useState({}),[invited,showInvite]=useState(null),[fallback,manual]=useState(false);
 const [view,setView]=useState(-1);
 const [paste,setPaste]=useState("");

 const ref=useRef(0);
 const practice=!pool?.field&&!pool?.locked;
 const field=practice?seeds:pool?.field;
 const finished=validScores(field,local,lines);
 const dirty=!pool?.locked&&(JSON.stringify(local)!==JSON.stringify(pool?.picks||{})||JSON.stringify(lines)!==JSON.stringify(pool?.scores||{}));
 const discard=()=>!dirty||window.confirm("Discard unsaved playoff picks?");
 const link=pool?.invite?origin()+"/#join="+pool.invite:"";
 async function copy(){
   try{await navigator.clipboard.writeText(link);manual(false);say("Group link copied. Send it to your friends.");}
   catch{manual(true);say("Select and copy the link below.");}
 }
 async function call(action,extra={}){
   const res=await appRequest(api,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({action,id,...extra})});
   const obj=await res.json();
   if(!res.ok)throw Error(obj.error?.replace(/pools?/gi,x=>x.toLowerCase()==="pools"?"groups":"group")||"Could not refresh your group.");
   return obj;
 }
 async function load(action,target=id){
   const stamp=++ref.current;
   working(true);fail("");say("");manual(false);
   try{
     if(action==="peek"){
       const info=await call(action,{invite:groupInvite});
       if(stamp!==ref.current)return;
       if(!info.joined){showInvite(info);mode("join");nick("");return;}
       target=info.id;
     }
     if(action==="create"||action==="join"){
       target=(await call(action,{nickname,title:value,invite:groupInvite})).id;
       if(stamp!==ref.current)return;
     }
     if(["list","create","join","peek"].includes(action)){
       const {groups:g}=await call("list");
       if(stamp!==ref.current)return;
       const unique=Array.from(new Map(g.map(group=>[group.id,group])).values());
       setGroups(unique);
       if(!unique.length){select("");setPool(null);return;}
       if(!unique.some(x=>x.id===target)){
         if(action!=="list")throw Error("Refresh to load your new group.");
         target=unique[0].id;
       }
     }
     if(!target)return;
     const p=await call(["save","rotate"].includes(action)?action:"read",{id:target,...(action==="save"?{picks:local,scores:lines,field:pool.field}:{})});
     if(stamp!==ref.current)return;
     if(action==="peek"||action==="join"){clearGroupInvite();showInvite(null);}
     if(action!=="auto"){setView(-1);mode("");input("");}
     else if(view>=0&&pool?.board[view]){
       const who=pool.board[view];
       setView(p.board.findIndex(x=>x.name===who.name&&x.me===who.me&&JSON.stringify(x.entry)===JSON.stringify(who.entry)));
     }
     select(target);setPool(p);
     if(action!=="rotate"||p.locked){edit(p.picks||{});setLines(p.scores||{});}
     if(action==="save")say("Entry submitted. You can edit until lock.");
     if(action==="rotate")say("New link ready. The old link has expired.");
     if(action==="join")say("You joined "+p.title+(p.field?". Pick all 13 winners to enter.":". Submit your bracket when the official field opens."));
   }catch(e){if(stamp===ref.current)fail(e.message||"Try again.");}
   finally{if(stamp===ref.current)working(false);}
 }
 useEffect(()=>{
   if(!groupInvite)load("list");
   return ()=>{ref.current++;};
 },[session.user.id]);
 useEffect(()=>{
   if(groupInvite){showInvite(null);mode("");load("peek");}
 },[groupInvite]);
 useEffect(()=>{
   if(!pool||busy||groupInvite||form)return;
   const due=pool.deadline-Date.now();
   if(!pool.locked&&due>2147482000)return;
   const delay=pool.locked?120000:due<=0?20000:due+1000;
   const timer=setTimeout(()=>{if(!document.hidden)load("auto",id);},delay);
   function visible(){if(!document.hidden&&(pool.locked||Date.now()>=pool.deadline))load("auto",id);}
   document.addEventListener("visibilitychange",visible);
   return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",visible);};
 },[pool,id,busy,session.access_token,view,groupInvite,form]);
 function change(next){
   const keep={};
   for(const g of bracket(field,next)){
     if(g.win&&local[g.key]===g.win&&lines[g.key]&&Object.hasOwn(lines[g.key],g.a)&&Object.hasOwn(lines[g.key],g.b))keep[g.key]=lines[g.key];
   }
   setLines(keep);edit(next);say("");fail("");
 }
 function score(g,t,val){
   const next={...lines},line={[g.a]:"",[g.b]:"",...next[g.key],[t]:val};
   if(line[g.a]===""&&line[g.b]==="")delete next[g.key];else next[g.key]=line;
   setLines(next);say("");fail("");
 }
 const viewer=pool?.locked?pool.board[view]:null;
 const show=viewer?.entry||{field,picks:local,scores:lines};
 const stats=viewer||pool?.board.find(x=>x.me);
 const resetInvite=()=>{clearGroupInvite();showInvite(null);mode("");fail("");if(!pool)load("list");};
 const pending=!!groupInvite;
 return <>
  <div className="sr-row"><div><small>Invite only · 2026 season</small><h2>Playoff bracket</h2></div></div>
  <section aria-labelledby="sr-groups-title" className="sr-card sr-groups">
   <div className="sr-group-head">
    <div><h3 id="sr-groups-title">{pending?invited?"Join "+invited.title:"Private invitation":"Groups"}</h3>
     <p>{pending?"Choose a nickname for this group. Your bracket stays private until lock.":"Create a private group or open a friend’s invitation."}</p></div>
    {!pending&&<div className="sr-commands">
     {native&&!pool?.locked&&<button type="button" disabled={busy} onClick={()=>{mode(form==="paste"?"":"paste");setPaste("");fail("");}}>Join with link</button>}
     {!pool?.locked&&<button type="button" className={link?"":"sr-action"} aria-expanded={form==="create"} disabled={busy} onClick={()=>{mode(form==="create"?"":"create");input("");nick(initialName||"");fail("");say("");}}>Create Group</button>}
    </div>}
   </div>
   {notice&&<p role="status">{notice}</p>}
   {fallback&&link&&<label>Private group link<input readOnly onFocus={e=>e.target.select()} value={link}/></label>}
   {form==="paste"&&<form onSubmit={e=>{
     e.preventDefault();
     try{
       const url=new URL(paste.trim());
       if(url.origin!==origin()||!/^#join=[a-f0-9]{32}$/i.test(url.hash))throw Error();
       if(discard()){window.location.hash=url.hash;setPaste("");}
     }catch{fail("Paste a complete group invite from Schwas Pick’em.");}
   }}>
    <label>Invitation link<input type="url" autoComplete="off" required value={paste} onChange={e=>setPaste(e.target.value)}/></label>
    <button type="submit">Open invite</button></form>}
   {form&&form!=="paste"&&(!pending||invited)&&<form className="sr-group-form" onSubmit={e=>{
     e.preventDefault();
     if(busy||!nickname.trim()||(form==="create"&&!value.trim()))return;
     if(discard())load(form);
   }}>
    {form==="create"&&<label>Group name<input required maxLength={50} value={value} onChange={e=>input(e.target.value)}/></label>}
    <label>Your nickname<input autoComplete="off" required maxLength={32} value={nickname} onChange={e=>nick(e.target.value)}/></label>
    <div className="sr-commands">
     <button className="sr-action" type="submit" disabled={busy||!nickname.trim()||form==="create"&&!value.trim()}>{pending?"Join group":"Create"}</button>
     <button type="button" disabled={busy} onClick={()=>pending?resetInvite():mode("")}>Cancel</button>
    </div>
   </form>}
   {error&&<p role="alert">{error} <button type="button" disabled={busy} onClick={()=>{if(discard())load(pending?"peek":"list");}}>Retry</button></p>}
   {pending&&!invited&&!busy&&<button type="button" onClick={resetInvite}>Back to my groups</button>}
   {busy&&<p role="status">Updating group…</p>}
   {!pending&&groups.length>0&&<div className="sr-group-picker">
    <label>My Groups
     <select aria-label="My Groups" disabled={busy} value={id} onChange={e=>{if(discard())load("read",e.target.value);}}>
       {!id&&<option disabled value="">Choose a group</option>}
       {groups.map((g,i)=><option key={g.id} value={g.id}>{g.title}{groups.some(x=>x.id!==g.id&&x.title===g.title)?" · "+(i+1):""}</option>)}
     </select>
    </label>
     {link&&<button type="button" className="sr-action" disabled={busy} onClick={copy}>Copy group link</button>}
     {link&&canShare()&&<button type="button" disabled={busy} onClick={async()=>{try{await shareGroup(link,pool.title);}catch(e){if(e?.name!=="AbortError")say("Use Copy group link to share manually.");}}}>Share invite</button>}
    {pool&&<button type="button" disabled={busy} onClick={()=>{if(discard())load("read");}}>Refresh scores</button>}
   </div>}
   {!pending&&pool&&<>
     <Board {...{pool,view,setView}}/>
     {link&&<details><summary>Manage invite</summary><p>Anyone with the link can sign in and join until lock. Replacing it keeps existing players.</p>
      <button type="button" disabled={busy} onClick={()=>window.confirm("Replace this group’s invite link?")&&load("rotate")}>Replace link</button></details>}
   </>}
  </section>
  {!pending&&<>
   {pool?.locked&&!pool.missing&&pool.board.length>1&&pool.results.length>=6&&pool.results.length<13&&<Paths key={id+JSON.stringify(pool.results)} pool={pool}/>}
   {practice?<p className="sr-card"><b>Practice bracket</b> · Practice uses your regular-season picks and earns no points. Submit a new entry after the six Wild Card matchups and seeds are confirmed.</p>:
    pool?.locked&&!pool.picks?null:<p>{pool?.saved?"Last submitted "+when(pool.saved):"Official field · Complete your bracket to enter."} {dirty?"Unsaved edits.":""}</p>}
   {pool?.locked&&stats&&<div className="sr-card sr-row">
    <div><small>Viewing bracket</small><h3>{stats.name}{stats.me?" (you)":""}</h3>
     {!pool.missing&&<p>{stats.winnerPoints} winner points · {stats.exact*5} exact · {stats.totals} total bonus · {stats.sweeps.reduce((a,b)=>a+b,0)} sweeps · <b>{stats.total} pts</b><br/>{stats.byRound.map((x,i)=>rounds[i]+" "+x).join(" · ")}</p>}</div>
    {!stats.me&&<button onClick={()=>setView(-1)}>My bracket</button>}
   </div>}
   {validField(show.field)&&(!pool?.locked||pool.picks)&&<Tree {...show} teams={teams} change={change} score={score} busy={busy} locked={!!pool?.locked} results={pool?.results} name={viewer?.name}/>}
   {field&&!pool?.locked&&<div className="sr-row sr-controls"><button disabled={busy} onClick={()=>{if(discard()){edit({});setLines({});say("");}}}>Clear playoff picks</button>
    {!practice&&<button className="sr-action" disabled={busy||!finished||pool.missing} onClick={()=>load("save")}>{pool.picks?"Update entry":"Submit entry"}</button>}
    <span>{busy?"Working…":error||notice||(practice?"Practice only":!finished?Object.keys(local).length===13?"Check your scores":"Pick all 13 winners":dirty?"Unsaved changes":pool?.saved?"Saved":"Ready to submit")}</span></div>}
  </>}
 </>;
}
export default function Race({tab,teams,post,session,signIn,initial,initialName,schedule,groupInvite,clearGroupInvite}){
 const seeds=Object.fromEntries(["AFC","NFC"].map(c=>[c,post.standings.seeds[c].slice(0,7).map(x=>x.id)]));
 return <section className="sr" key={tab}>
 {tab==="bracket"?session?<Pool key={session.user.id} {...{teams,seeds,session,initialName,groupInvite,clearGroupInvite}}/>:
   <div className="sr-card"><small>Private groups</small><h2>{groupInvite?"You’re invited":"Playoff bracket"}</h2>
   <p>{groupInvite?"Sign in, then choose a nickname to join your friend’s group.":"Sign in to create a private group or open your friend’s group link."}</p>
   <button className="sr-action" onClick={signIn}>Sign in or create account</button>
   {groupInvite&&<button type="button" onClick={clearGroupInvite}>Dismiss invite</button>}</div>:
 <Current {...{tab,teams,initial,schedule}}/>}
 </section>;
}
