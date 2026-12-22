import {useEffect, useMemo, useRef, useState} from "react";
import {finalResult, inputs, probabilities, snapshot} from "./engine.js";
import "./playoffs.css";

const changes = (v,b) => (Math.round(1000*v)-Math.round(1000*b))/10;
function percent(p,proof) {
  if (proof===1) return "100%";
  if (proof===0) return "0%";
  if (!Number.isFinite(p)) return "—";
  if(p<.001) return "<0.1%";
  if(p>.999) return ">99.9%";
  return (100*p).toFixed(1)+"%";
}
function Change({value,base}) {
  const d=changes(value,base);
  return <span className={"po-shift "+(d>0?"po-up":d<0?"po-down":"")}
    title="Change in percentage points">{d>0?"+":""}{Number.isFinite(d)?d.toFixed(1):"—"} pp</span>;
}
function Mark({team}) {
  return team.logoImage ? <img className="po-logo" alt="" src={team.logoImage}/> :
    <span className={"po-mark po-"+team.id}>{team.id}</span>;
}
const gameKey=g=>[g.week,g.awayTeam,g.homeTeam].join(":");
const involved=(g,id)=>[g.homeTeam,g.awayTeam].includes(id);
const onBoard=(g,ids)=>ids.some(id=>involved(g,id));

export function usePostseason({teams,schedule,cache,picks,tab,week,locked,ready=true}) {
  const [ids,setIds]=useState(["DET","CHI"]);
  const [draft,setDraft]=useState({});
  const [answer,setAnswer]=useState(null);
  const serial=useRef(0), worker=useRef(null);
  const compare=tab==="simulator";
  const cutoff=tab==="picks"?week:18;
  const scores=useMemo(()=>Object.fromEntries(schedule.map(g=>[g.id,cache[gameKey(g)]])),[schedule,cache]);
  const standings=useMemo(()=>snapshot(teams,schedule,scores,picks),[teams,schedule,scores,picks]);
  const canPick=g=>!finalResult(g,scores[g.id]) && !locked(g);
  const active=schedule.filter(g=>draft[g.id] && onBoard(g,ids) && canPick(g));
  const selected=Object.fromEntries(active.map(g=>[g.id,draft[g.id]]));
  function changeTeams(next) {
    setDraft(Object.fromEntries(active.filter(g=>onBoard(g,next)).map(g=>[g.id,draft[g.id]])));
    setIds(next);
  }
  function toggle(g,value) {
    if(!canPick(g)) return;
    setDraft(old=>({...old,[g.id]:old[g.id]===value?undefined:value}));
  }
  const enabled=compare || (ready && ["picks","team","standings","playoffs"].includes(tab));
  const missing=schedule.filter(g=>g.week<=cutoff && !finalResult(g,scores[g.id]) &&
    (scores[g.id]?.state==="post" || (!scores[g.id] && locked(g)))).length;
  const query=enabled && !missing ? JSON.stringify(inputs(schedule,scores,compare?selected:picks,cutoff,compare)):null;
  useEffect(()=>{
    if(!query) return;
    const id=++serial.current;
    let stopped=false;
    const fail=()=>{if(!stopped) setAnswer({query,error:"Forecast unavailable. Reload this page to retry."});};
    try {
      if(!worker.current) worker.current=new Worker(new URL("./worker.js",import.meta.url),{type:"module"});
      const w=worker.current;
      w.onerror=fail;
      w.onmessage=({data})=>{if(!stopped && data.id===id) setAnswer({...data,query});};
      w.postMessage({id,teams:teams.map(({id,name,conference,division})=>({id,name,conference,division})),
        schedule: schedule.map(({id,week,homeTeam,awayTeam,neutralSite})=>({id,week,homeTeam,awayTeam,neutralSite})),
        ...JSON.parse(query)});
    } catch { fail(); }
    return ()=>{stopped=true;};
  },[query,schedule,teams]);
  useEffect(()=>()=>{worker.current?.terminate();worker.current=null;},[]);
  const report=answer?.query===query?answer:null;
  const status=missing?"Waiting for "+missing+" missing game result"+(missing===1?"":"s")+". Try Refresh Scores.":
    !enabled?"Loading picks…":report?.error || (!report?.runs?"Calculating…":
      report.runs<10000?"Preliminary · refining…":"10,000 simulations");
  const probs=useMemo(()=>probabilities(teams,schedule,scores),[teams,schedule,scores]);
  return {teams,schedule,scores,standings,report,status,week,ids,selected,changeTeams,canPick,toggle,probs,
    reset:()=>setDraft({})};
}

function shown(entry,key="playoff") {
  return percent(entry?.[key],entry?.locks?.[key]);
}
function clinch(entry) {
  const f=entry?.locks;
  if(!f) return null;
  const key=f.first===1?"first":f.division===1?"division":f.playoff===1?"playoff":null;
  if(!key) return null;
  const letter=key==="first"?"z":"x";
  const text={first:"No. 1 seed",division:"Division title",playoff:"Playoff berth"}[key];
  const conditional=entry.finals?.[key]!==1;
  const explanation=text+(conditional?" secured in this scenario":" secured by final results");
  return {key,letter,text,conditional,explanation};
}

function Badge({entry,detail=false}) {
  const info=clinch(entry);
  if(!info) return null;
  return <span className={"po-lock po-lock-"+info.key} aria-label={info.explanation} title={info.explanation}>
    <b>{info.letter}{info.conditional?"*":""}</b>{detail?" "+info.text:""}
  </span>;
}

export function ClinchKey({compact=false}) {
  return <div className={"po-key"+(compact?" po-key-short":"")} aria-label="Playoff symbols">
    <span><b>x</b> Playoff berth or division title</span>
    <span><b>z</b> No. 1 seed</span>
    <span><b>*</b> Depends on your picks</span>
  </div>;
}

// Keep all status marks with the team, outside the numeric column.
export function TeamClinch({post,id}) {
  const entry=post.report?.odds?.[id];
  if(entry?.locks?.playoff===0 && entry?.finals?.playoff!==0) {
    return <span className="po-out-star" title="Eliminated in your scenario" aria-label="Eliminated in your scenario">*</span>;
  }
  return <Badge entry={entry}/>;
}

export function OddsCell({post,id}) {
  const entry=post.report?.odds?.[id];
  const p=entry?.playoff;
  const lock=entry?.locks?.playoff;
  const proof=lock===1 || lock===0;
  // Keep 0 and 100 exclusive to proven outcomes. The tooltip preserves
  // the original interval for values beyond the displayed precision.
  const number=proof?String(100*lock):Number.isFinite(p)?
    String(Math.max(0.1,Math.min(99.9,Math.round(p*1000)/10))):"—";
  const exact=shown(entry);
  const note=proof?(entry.finals?.playoff===lock?"Final results":"Based on your picks"):"Estimate";
  const description=Number.isFinite(p)?id+" playoff chance "+exact+" · "+note:post.status;
  return <span className="po-pct" title={description} aria-label={description}>{number}</span>;
}

export function Chance({post,id}) {
  const o=post.report?.odds?.[id];
  const info=clinch(o);
  const out=o?.locks?.playoff===0;
  const outByPicks=out && o.finals?.playoff!==0;
  const tip=info?.explanation || (out ? (outByPicks?"Eliminated in this scenario":"Eliminated by final results"):"Estimated playoff probability");
  return <span className={"po-chance"+(info?" po-in":out?" po-out":"")} title={tip}>
    <Badge entry={o}/><span>{shown(o)} playoffs{outByPicks?"*":""}</span>
    {info && info.key!=="playoff" && <small>{info.key==="first"?"No. 1 seed":"Division"}</small>}
  </span>;
}
function Method() {
  return <details className="po-method"><summary>How the estimates work</summary>
    <p>Estimated percentages show the share of simulations where the outcome happened. Only a mathematical check can produce 100% or 0%. The projected record is the most frequent final record. Changes are in percentage points (pp).</p>
    <p>All teams start level. Completed games update Elo ratings with a factor of 25. Home teams get 48 rating points outside neutral sites. An undecided game has a 0.5% tie chance. An in-progress game uses its pregame estimate until final unless a saved pick applies.</p>
    <p>The model applies division and wild-card tiebreakers, simulates scorelines for unfinished games and uses a random draw if a tie remains. The feed lacks touchdown totals, so that step requires complete touchdown data. If a needed tiebreaker is unknown or there are too many possibilities to verify, the display keeps the estimate.</p>
  </details>;
}

export function LeagueOdds({post}) {
  const {teams,report:r,status,week}=post;
  const [view,setView]=useState("NFL");
  const [sort,setSort]=useState("movement");
  const [open,setOpen]=useState(false);
  const entry=t=>r?.odds?.[t.id];
  const odds=t=>entry(t)?.playoff;
  const delta=t=>changes(odds(t),r?.base?.[t.id]?.playoff);
  const list=teams.filter(t=>view==="NFL" || view===t.conference).sort((a,b)=>
    (sort==="movement" && Math.abs(delta(b))-Math.abs(delta(a))) || odds(b)-odds(a) || a.name.localeCompare(b.name));
  const leader=list[0];
  return <aside className={"po-board po-panel "+(open?"po-open":"")} aria-label="Playoff chances">
    <div className="po-boardtop">
      <div><div className="po-cap">WEEK {week} · {view}</div><h3>Playoff chances</h3></div>
      <button type="button" className="po-expand" aria-expanded={open} onClick={()=>setOpen(!open)}>
        {open?"Close":view==="NFL"?"All 32 teams":view+" teams"} {open?"−":"+"}</button>
    </div>
    <div className="po-mobilelead">{r?.odds && leader && <><b>{leader.id} <Badge entry={entry(leader)}/> {shown(entry(leader))}</b>
      <Change value={odds(leader)} base={r.base[leader.id].playoff}/></>}<span>{status}</span></div>
    <div className="po-body">
      <p>Finals and your picks through Week {week}. Change vs. {week===1?"preseason":"Week "+(week-1)} in percentage points.</p>
      <ClinchKey compact/>
      <div className="po-controls">
        <div className="po-filter">{["NFL","AFC","NFC"].map(v=>
          <button type="button" key={v} aria-pressed={view===v} onClick={()=>setView(v)}>{v}</button>)}</div>
        <select aria-label="Sort playoff chances" value={sort} onChange={e=>setSort(e.target.value)}>
          <option value="movement">Biggest moves</option><option value="odds">Best chances</option>
        </select>
      </div>
      <div className="po-status" role="status">{status}</div>
      <div className="po-scroll" tabIndex={0} aria-label="Playoff chances by team">
        {list.map(t=><div key={t.id} className="po-line" title={t.name}>
          <Mark team={t}/><b className="po-abbr">{t.id}<Badge entry={entry(t)}/></b><span className="po-track"><i style={{width:(odds(t)||0)*100+"%"}}/></span>
          <strong>{shown(entry(t))}</strong><Change value={odds(t)} base={r?.base?.[t.id]?.playoff}/>
        </div>)}
      </div>
      <Method/>
    </div>
  </aside>;
}

function TeamPanel({post,team,slot,weeks}) {
  const {teams,ids,changeTeams,report,probs,selected,scores,schedule,canPick,toggle}=post;
  const id=team.id;
  const o=report?.odds?.[id], b=report?.base?.[id];
  const games=schedule.filter(g=>involved(g,id));
  return <article className="po-panel po-card">
    <div className="po-team">
      <Mark team={team}/>
      <div><span className="po-cap">{team.division}</span> <Badge entry={o} detail/>
        <select aria-label={"Team "+(slot+1)} value={id}
          onChange={e=>changeTeams(ids.map((value,i)=>i===slot?e.target.value:value))}>
          {[...teams].sort((a,b)=>a.name.localeCompare(b.name)).map(t=>
            <option key={t.id} value={t.id} disabled={t.id!==id&&ids.includes(t.id)}>{t.name}</option>)}
        </select>
      </div>
      {ids.length>1&&<button type="button" aria-label={"Remove "+team.name} className="po-remove"
        onClick={()=>changeTeams(ids.filter(t=>t!==id))}>×</button>}
    </div>
    <div className="po-metrics">
      <div className="po-main">
        <span>Make playoffs</span><strong>{shown(o)}</strong>
        <Change value={o?.playoff} base={b?.playoff}/>
        <div className="po-track"><i style={{width:100*(o?.playoff||0)+"%"}}/></div>
      </div>
      <div className="po-other">
        <span>Projected <b>{o?.record||"—"}</b></span>
        <span>Win division <b>{shown(o,"division")}</b></span>
        <span>No. 1 seed <b>{shown(o,"first")}</b></span>
      </div>
    </div>
    <div className="po-row po-labels"><span>WK</span><span>OPPONENT</span><span>WIN %</span><span>W</span><span>L</span><span>T</span></div>
    {weeks.map(n=>{
      const g=games.find(m=>m.week===n);
      if(!g) return <div key={n} className="po-row"><b>{n}</b><span>Bye</span></div>;
      const away=g.awayTeam===id;
      const opp=away?g.homeTeam:g.awayTeam;
      const opponent=teams.find(t=>t.id===opp);
      const s=scores[g.id], actual=finalResult(g,s);
      const gamePct=away ? 0.995-probs[g.id] : probs[g.id];
      const score=away?[s?.awayScore,s?.homeScore]:[s?.homeScore,s?.awayScore];
      const result=actual==="TIE"?"T":actual===id?"W":"L";
      return <div className={"po-row "+(selected[g.id]?"po-chosen":"")} key={g.id}>
        <b>{n}</b><span className="po-opp" title={opponent.name}><small>{g.neutralSite?"N":away?"@":"vs"}</small>
          <Mark team={opponent}/>{opp}</span>
        {actual?<span className={"po-final po-"+result}>Final · {result} {score.join("–")}</span>:
          !canPick(g)?<span className="po-final">{s?.state==="in"?"Live":"Locked"} · {score.every(Number.isFinite)?score.join("–"):"Pending"}</span>:
          <><span className="po-gamepct">{Math.round(100*gamePct)}%</span>
            {[["W",id,"win"],["L",opp,"loss"],["T","TIE","tie"]].map(([key,value,name])=>
              <button key={key} type="button" className={"po-outcome po-"+key}
                aria-label={id+" Week "+n+" "+name+" against "+opp}
                aria-pressed={selected[g.id]===value} onClick={()=>toggle(g,value)}>{key}</button>)}</>}
      </div>;
    })}
  </article>;
}

export function Simulator({post}) {
  const {teams,ids,changeTeams,schedule,scores,selected,reset,status}=post;
  const [all,setAll]=useState(false);
  const games=schedule.filter(g=>onBoard(g,ids));
  const remaining=games.filter(g=>!finalResult(g,scores[g.id]));
  const start=remaining.length?Math.max(1,Math.min(...remaining.map(g=>g.week))-1):18;
  const weeks=Array.from({length:18},(_,i)=>i+1).filter(n=>all||n>=start);
  const count=Object.keys(selected).length;
  const spare=["GB","MIN",...teams.map(t=>t.id)].find(id=>!ids.includes(id));
  return <section className="po-sim">
    <div className="po-heading">
      <div><span className="po-cap">2026 SEASON · {ids.length} OF 3 TEAMS</span>
        <h2>Playoff simulator</h2></div>
      <div className="po-tools">
        {ids.length<3 && <button type="button" className="po-add" onClick={()=>changeTeams([...ids,spare])}>+ Add team</button>}
        <button type="button" disabled={!count} onClick={reset}>Reset scenario{count?" ("+count+")":""}</button>
      </div>
    </div>
    <p>Choose a win, loss or tie. Tap again to undo. Shared games update both teams. Your saved picks stay separate.</p>
    <ClinchKey/>
    <div className="po-summary">
      <span role="status">{status} · Change vs. finals only</span>
      <label><input type="checkbox" checked={all} onChange={e=>setAll(e.target.checked)}/> Show all weeks</label>
    </div>
    <div className={"po-grid po-cols"+ids.length}>
      {ids.map((id,i)=><TeamPanel post={post} slot={i} key={i} team={teams.find(t=>t.id===id)} weeks={weeks}/>)}
    </div>
    <p className="po-note">Win % is the pregame estimate. Changes are in percentage points. Removing a team clears choices that no remaining team shares.</p>
    <Method/>
  </section>;
}

export function TieNotes({post}) {
  const list=[...new Set(post.standings.trace.map(t=>t.from.join(" / ")+" → "+t.to.join(" / ")+" · "+t.why))];
  return <><ClinchKey/><details className="po-method">
    <summary>How standings ties were resolved</summary>
    <p>Standings use all finals and your picks. Ties count as half a win. Missing scores and touchdowns limit the last few steps. Teams still tied appear alphabetically for display only. Only proven results show 100 or 0. Unproven extreme estimates retain their probability range. If data or the search limit prevents a proof, the app keeps an estimate.</p>
    {list.length?<ul>{list.map(line=><li key={line}>{line}</li>)}</ul>:<p>No tied records to resolve.</p>}
  </details></>;
}


export function DivisionChance({post,id}) {
  const entry=post.report?.odds?.[id];
  const lock=entry?.locks?.division;
  const won=lock===1;
  const projected=(won || lock===0) && entry.finals?.division!==lock;
  const note=won?"Division clinched":lock===0?"Out of division race":"Chance to win the division";
  const description=note+(projected?" based on your picks":"");
  return <span className={"po-chance po-division-odds"+(won?" po-in":lock===0?" po-out":"")}
    title={description} style={{display:"inline-flex",marginInlineStart:5,verticalAlign:"middle"}}>
    {won && <b aria-label={description}>{projected?"x*":"x"}</b>}
    <span>{shown(entry,"division")} division{!won && projected?"*":""}</span>
  </span>;
}
