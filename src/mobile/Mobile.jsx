import {useEffect,useState,useRef} from "react";
import {LeagueOdds,Chance} from "../playoff/PlayoffOdds.jsx";
import {feedback} from "./platform.js";

const phoneQuery="(max-width: 860px)";
export const phoneSize=()=>Boolean(window.matchMedia?.(phoneQuery)?.matches);
export function usePhone(){
 const [phone,set]=useState(phoneSize);
 useEffect(()=>{
  const q=window.matchMedia?.(phoneQuery);
  const changed=()=>set(phoneSize());
  q?.addEventListener?.("change",changed);
  return ()=>q?.removeEventListener?.("change",changed);
 },[]);
 return phone;
}
const paths={
 dashboard:"M3 10 12 3l9 7v10h-6v-7H9v7H3Z",
 picks:"M5 4h14v16H5z M8 11l3 3 5-6",
 simulator:"M3 6h4m4 0h10M3 12h11m4 0h3M3 18h6m4 0h8M7 4h4v4H7zM14 10h4v4h-4zM9 16h4v4H9z",
 bracket:"M3 3h5v7H3m0 4h5v7H3m5-14h6v10H8m6-5h7",
 more:"M3 4h7v6H3zM14 4h7v6h-7zM3 14h7v6H3zM14 14h7v6h-7z",
 account:"M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-1a8 6 0 0 1 16 0v1Z",
 right:"m9 5 7 7-7 7", left:"m15 5-7 7 7 7", close:"m6 6 12 12M6 18 18 6",
 standings:"M4 19v-7h4v7zm6 0V5h4v14zm6 0V9h4v10z",
 playoffs:"M7 4h10v5a5 5 0 0 1-10 0ZM7 6H3q0 6 5 6m9-6h4q0 6-5 6m-4 2v6m-4 0h8",
 team:"M8 3l-6 4 3 5 2-1v10h10V11l2 1 3-5-6-4q-4 5-8 0Z",
 myPicks:"M4 5h3m3 0h10M4 12h3m3 0h10M4 19h3m3 0h10",
 teams:"M3 5h7v6H3zm11 0h7v6h-7zm-5 9h6v6H9z",
 draft:"M4 20l2-6L17 3l4 4-11 11zM14 6l4 4",
 guide:"m3 8 18-5-6 18-3-10-9-3zm9 3 9-8",
 refresh:"M20 10a8 8 0 1 0-.5 6M20 4v6h-6"
};
function Icon({name,size=21}){
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>;
}
const nav=[["dashboard","Home"],["picks","Picks"],["simulator","Simulator"],["bracket","Bracket"],["more","More"]];
const more=[["myPicks","My picks"],["team","Team view"],["standings","Standings"],["playoffs","Playoffs"],["guide","Rooting guide"],["draft","2027 draft"],["teams","All teams"],["account","My account"]];
export function MobileShell({tab,go,signed,cloud}){
 const sheet=useRef(null);
 function closeSheet(){
  if(sheet.current?.close)sheet.current.close();
  else sheet.current?.removeAttribute("open");
 }
 useEffect(()=>{closeSheet();window.scrollTo?.(0,0);},[tab]);
 function visit(id){
  feedback();
  if(id==="more"){if(sheet.current?.showModal)sheet.current.showModal();else sheet.current?.setAttribute("open","");return;}
  closeSheet();go(id);window.scrollTo?.(0,0);
 }
 return <>
  <header className="sp-top">
   <button type="button" className="sp-brand" onClick={()=>visit("dashboard")}><img src="/schwas-icon-192.png" alt=""/>Schwas <span>Pick’em</span></button>
   <button type="button" className="sp-user" onClick={()=>visit("account")}><span>{signed?cloud:"Sign in"}</span><Icon name="account" size={18}/></button>
  </header>
  <nav className="sp-dock" aria-label="Main navigation">
   {nav.map(([id,label])=><button type="button" key={id} onClick={()=>visit(id)} aria-haspopup={id==="more"?"dialog":undefined}
    aria-current={(id==="more"?more.some(([v])=>v===tab):id===tab)?"page":undefined}><Icon name={id}/>{label}</button>)}
  </nav>
  <dialog ref={sheet} className="sp-sheet" aria-label="More pages" onClick={e=>{if(e.target===sheet.current)closeSheet();}}>
   <section><div className="sp-line"><h2>More</h2><button type="button" aria-label="Close menu" onClick={()=>closeSheet()}><Icon name="close"/></button></div>
    {more.map(([id,label])=><button key={id} type="button" onClick={()=>visit(id)} aria-current={tab===id?"page":undefined}>
     <Icon name={id}/>{id==="account"&&!signed?"Sign in":label}<Icon name="right" size={16}/>
    </button>)}
   </section>
  </dialog>
 </>;
}
function Logo({team}){
 return team?.logoImage?<img alt="" className="sp-logo" src={team.logoImage}/>:<b className="sp-logo">{team?.id}</b>;
}
const teamsById=ts=>Object.fromEntries(ts.map(t=>[t.id,t]));
function gameTime(g,s){
 if(s?.state==="post")return /OT/i.test(s.detail||"")?"Final · OT":"Final";
 if(s?.state==="in")return "Live · "+(s.detail||"In progress");
 if(s?.kickoff&&Number.isFinite(Date.parse(s.kickoff)))return new Date(s.kickoff).toLocaleString("en-US",{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"});
 const day=/^\d{4}-\d\d-\d\d$/.test(g.date)?new Date(g.date+"T12:00:00").toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"}):"Date TBD";
 return day+" · "+(g.time&&!/TBD/i.test(g.time)?g.time.replace(/(\d)([ap])$/i,(_,n,a)=>n+" "+a.toUpperCase()+"M")+" ET":"Time TBD");
}
function score(g,s,id){
 if(!["post","in"].includes(s?.state))return "";
 const n=id===g.homeTeam?s.homeScore:s.awayScore;
 return Number.isFinite(n)?n:"–";
}
const getWeek=(schedule,week)=>schedule.filter(g=>g.week===Number(week));
const category=(s)=>s?.state==="in"?0:s?.state==="post"?2:1;
export function MobileHome({teams,schedule,week,setWeek,go,picks,live,actual,locked,favorite,teamId,selectTeam,refresh,loading,error,evaluate,updated}){
 const list=teamsById(teams);
 const team=list[favorite]||list[teamId]||teams[0];
 const games=getWeek(schedule,week).sort((a,b)=>category(live(a))-category(live(b)));
 const open=games.filter(g=>!locked(g)), left=open.filter(g=>!picks[g.id]).length;
 const finals=games.filter(actual);
 const own=schedule.filter(g=>team.id===g.homeTeam||team.id===g.awayTeam);
 const wlt=[0,0,0];
 for(const g of own){const w=actual(g);if(w)wlt[w==="TIE"?2:w===team.id?0:1]++;}
 const next=own.find(g=>!actual(g));
 const record=schedule.map(evaluate);
 const correct=record.filter(r=>r==="correct").length;
 const graded=correct+record.filter(r=>r==="wrong").length;
 const current=games.filter(g=>live(g)?.state==="in").length;
 function jump(g){
  setWeek(g.week);go("picks");
  requestAnimationFrame(()=>requestAnimationFrame(()=>document.getElementById("pick-"+g.id)?.scrollIntoView?.({block:"center"})));
 }
 return <main className="sp-home">
  <div className="sp-line"><label className="sp-week-select">Week {week}<select aria-label="Choose dashboard week" value={week} onChange={e=>setWeek(+e.target.value)}>{Array.from({length:18},(_,i)=><option value={i+1} key={i}>Week {i+1}</option>)}</select></label>
   <button type="button" className="sp-update" onClick={refresh} disabled={loading}>{loading?"Updating…":current?current+" live":updated?"Updated "+new Date(updated).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"}):"Refresh scores"}<Icon name="refresh" size={16}/></button>
  </div>
  {error&&<p role="alert" className="sp-error">{error}</p>}
  <div className="sp-strip" aria-label="Week scores">
   {games.map(g=><button type="button" key={g.id} onClick={()=>jump(g)}>
    <small className={live(g)?.state==="in"?"is-live":""}>{gameTime(g,live(g))}</small>
    {[g.awayTeam,g.homeTeam].map(id=><span key={id} className={actual(g)===id?"is-win":""}><Logo team={list[id]}/>{id}<b>{score(g,live(g),id)}</b></span>)}
   </button>)}
  </div>
  <section className="sp-hero">
   <div className="sp-eyebrow">WEEK {week} &nbsp; / &nbsp; {finals.length} OF {games.length} FINAL</div>
   <h2>{!open.length?(finals.length===games.length?"Week complete":"Picks locked"):left?left+" pick"+(left===1?"":"s")+" left":"You’re all set"}</h2>
   <div className="sp-ticks" aria-label={games.length-left+" of "+games.length+" picked or locked"}>
    {games.map(g=><i key={g.id} className={locked(g)?"done":picks[g.id]?"picked":""}/>)}
   </div>
   <button type="button" onClick={()=>go("picks")}>{left?"Make picks":"Review picks"}<Icon name="right" size={18}/></button>
  </section>
  <div className="sp-line sp-sub"><h2>Season</h2><button type="button" onClick={()=>go("myPicks")}>My picks <Icon name="right" size={15}/></button></div>
  <div className="sp-numbers">{[["Picks",schedule.filter(g=>picks[g.id]).length],["Correct",correct],["Accuracy",graded?Math.round(100*correct/graded)+"%":"—"]].map(([k,v])=><div key={k}><strong>{v}</strong><span>{k}</span></div>)}</div>
  <button type="button" className="sp-favorite" onClick={()=>{selectTeam(team.id);go("team");}}>
   <Logo team={team}/><span><small>{favorite?"FAVORITE":"TEAM VIEW"} · {wlt.join("–")}</small><strong>{team.name}</strong>
    <span>{next?"Week "+next.week+(next.homeTeam===team.id?" vs. "+next.awayTeam:" at "+next.homeTeam):"Regular season complete"}</span></span><Icon name="right"/>
  </button>
  <div className="sp-sub"><h2>Playoff race</h2></div>
  <div className="sp-quick">{[["standings","Standings"],["playoffs","Playoff seeds"],["guide","Rooting guide"],["draft","Draft order"]].map(([id,label])=><button type="button" key={id} onClick={()=>go(id)}><Icon name={id}/>{label}</button>)}</div>
 </main>;
}
export function MobilePicks({week,setWeek,teams,schedule,picks,live,actual,locked,evaluate,choose,editable,simulate,clearWeek,clearSeason,post,scoreControls}){
 const list=teamsById(teams);
 const games=getWeek(schedule,week);
 const [filter,show]=useState("All");
 const remaining=g=>!locked(g)&&!picks[g.id];
 const left=games.filter(remaining).length;
 const visible=games.filter(g=>filter==="All"||(filter==="Open"?remaining(g):actual(g)));
 function change(n){show("All");setWeek(n);window.scrollTo?.(0,0);}
 return <main className="sp-picks">
  <div className="sp-line"><h2>Weekly picks</h2><span className="sp-eyebrow" role="status">{left} OPEN</span></div>
  <div className={"sp-week"+(games.length&&games.every(actual)?" sp-done":"")}>
   <button type="button" aria-label="Previous week" disabled={week<=1} onClick={()=>change(week-1)}><Icon name="left"/></button>
   <select aria-label="Pick week" value={week} onChange={e=>change(+e.target.value)}>
    {Array.from({length:18},(_,i)=>{
     const all=getWeek(schedule,i+1);
     return <option key={i} value={i+1}>Week {i+1}{all.length&&all.every(actual)?" · Final":all.every(g=>locked(g)||picks[g.id])?" · Complete":""}</option>;
    })}
   </select>
   <button type="button" aria-label="Next week" disabled={week>=18} onClick={()=>change(week+1)}><Icon name="right"/></button>
  </div>
  <details className="sp-tools"><summary>Simulate, clear or refresh</summary>
   <div>
    <button type="button" disabled={!editable} onClick={()=>simulate("week")}>Sim this week</button>
    <button type="button" disabled={!editable} onClick={()=>simulate("season")}>Sim rest of season</button>
    <button type="button" disabled={!editable} onClick={clearWeek}>Clear week</button>
    <button type="button" disabled={!editable} onClick={clearSeason}>Clear unlocked</button>
   </div>{scoreControls}
  </details>
  <LeagueOdds post={post}/>
  <div className="sp-switch" role="group" aria-label="Filter matchups">{["All","Open","Final"].map(f=><button key={f} type="button" aria-pressed={f===filter} onClick={()=>show(f)}>{f}</button>)}</div>
  {!visible.length&&<p>{filter==="Open"?"No open picks left this week.":"No final scores yet."} <button type="button" onClick={()=>show("All")}>Show all games</button></p>}
  {visible.map(g=>{
   const s=live(g),w=actual(g),pick=picks[g.id],closed=locked(g),disabled=closed||!editable;
   return <article className="sp-game" id={"pick-"+g.id} key={g.id}>
    <div className="sp-line"><span className={s?.state==="in"?"is-live":""}>{gameTime(g,s)}</span><b>{closed?"Locked":g.neutralSite?"Neutral":"Away / Home"}</b></div>
    {[g.awayTeam,g.homeTeam].map(id=><button type="button" className={"sp-side"+(w===id?" is-win":"")} key={id} disabled={disabled} aria-pressed={pick===id} onClick={()=>choose(g.id,id)}>
     <Logo team={list[id]}/><span><strong>{list[id]?.name}</strong><Chance id={id} post={post}/></span>
     {pick===id&&<span aria-label="Your pick" className="sp-check">✓</span>}<strong>{score(g,s,id)}</strong>
    </button>)}
    <div className="sp-line sp-foot"><span>{pick?"Picked "+(pick==="TIE"?"tie":pick):closed?"No pick":"Pick a winner"}{w&&pick?" · "+({correct:"Correct",wrong:"Miss",push:"Push"}[evaluate(g)]||""):""}</span>
     {!closed?<button type="button" aria-pressed={pick==="TIE"} disabled={disabled} onClick={()=>choose(g.id,"TIE")}>Tie</button>:<b>{w==="TIE"?"Tied game":w?w+" won":""}</b>}
    </div>
   </article>;
  })}
 </main>;
}
