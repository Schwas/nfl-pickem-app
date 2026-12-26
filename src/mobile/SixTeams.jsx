// Independent simulator view. The app retains its installed usePostseason state and worker.
import {useState} from "react";
import {finalResult} from "../playoff/engine.js";
import {feedback} from "./platform.js";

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
const involved=(g,id)=>[g.homeTeam,g.awayTeam].includes(id);
const onBoard=(g,ids)=>ids.some(id=>involved(g,id));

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

function ClinchKey({compact=false}) {
  return <div className={"po-key"+(compact?" po-key-short":"")} aria-label="Playoff symbols">
    <span><b>x</b> Playoff berth or division title</span>
    <span><b>z</b> No. 1 seed</span>
    <span><b>*</b> Depends on your picks</span>
  </div>;
}


function Method() {
  return <details className="po-method"><summary>How the estimates work</summary>
    <p>Estimated percentages show the share of simulations where the outcome happened. Only a mathematical check can produce 100% or 0%. The projected record is the most frequent final record. Changes are in percentage points (pp).</p>
    <p>All teams start level. Completed games update Elo ratings with a factor of 25. Home teams get 48 rating points outside neutral sites. An undecided game has a 0.5% tie chance. An in-progress game uses its pregame estimate until final unless a saved pick applies.</p>
    <p>The model applies division and wild-card tiebreakers, simulates scorelines for unfinished games and uses a random draw if a tie remains. The feed lacks touchdown totals, so that step requires complete touchdown data. If a needed tiebreaker is unknown or there are too many possibilities to verify, the display keeps the estimate.</p>
  </details>;
}

function TeamPanel({post,team,slot,weeks,focus}) {
  const {teams,ids,changeTeams,report,probs,selected,scores,schedule,canPick,toggle}=post;
  const id=team.id;
  const o=report?.odds?.[id], b=report?.base?.[id];
  const games=schedule.filter(g=>involved(g,id));
  return <article id={"sim-"+id} className={"po-panel po-card"+(focus?" sp-focused":"")}>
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
                aria-pressed={selected[g.id]===value} onClick={()=>{if(canPick(g)){feedback();toggle(g,value);}}}>{key}</button>)}</>}
      </div>;
    })}
  </article>;
}

export function SixTeamSimulator({post}) {
  const {teams,ids,schedule,scores,selected,reset,status,report}=post;
  function changeTeams(next){
    if (!Array.isArray(next) || !next.length || next.length>6 || new Set(next).size!==next.length ||
        !next.every(id=>teams.some(t=>t.id===id))) return false;
    post.changeTeams(next);
    return true;
  }
  const [all,setAll]=useState(false);
  const [focus,pin]=useState(ids[0]);
  const [metric,choose]=useState("playoff");
  const active=ids.includes(focus)?focus:ids[0];
  const games=schedule.filter(g=>onBoard(g,ids));
  const remaining=games.filter(g=>!finalResult(g,scores[g.id]));
  const start=remaining.length?Math.max(1,Math.min(...remaining.map(g=>g.week))-1):18;
  const weeks=Array.from({length:18},(_,i)=>i+1).filter(n=>all||n>=start);
  const count=Object.keys(selected).length;
  const available=teams.filter(t=>!ids.includes(t.id)).sort((a,b)=>a.name.localeCompare(b.name));
  function add(id){
    if(!available.some(t=>t.id===id)||ids.length>=6)return;
    changeTeams([...ids,id]);pin(id);feedback();
  }
  function select(id){
    pin(id);
    if(window.matchMedia?.("(min-width: 861px)").matches)document.getElementById("sim-"+id)?.scrollIntoView?.({block:"start"});
  }
  function update(next){
    const idx=ids.indexOf(active);
    if(!changeTeams(next))return;
    if(!next.includes(active))pin(next[Math.min(Math.max(0,idx),next.length-1)]);
  }
  const lookup=Object.fromEntries(teams.map(t=>[t.id,t]));
  return <section className="po-sim" aria-label="Playoff simulator">
    <div className="po-heading">
      <div><span className="po-cap">2026 SEASON · {ids.length} OF 6 TEAMS</span><h2>Playoff simulator</h2></div>
      <div className="po-tools">
        {ids.length<6&&<label className="sp-add">+ Add team
         <select aria-label="Add team" value="" onChange={e=>add(e.target.value)}>
           <option value="" disabled>Choose a team</option>
           {available.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
         </select></label>}
        <button type="button" disabled={!count} onClick={reset}>Reset{count?" ("+count+")":""}</button>
      </div>
    </div>
    <div className="sp-switch" role="group" aria-label="Compare chances">
      {[["playoff","Playoffs"],["division","Division"],["first","No. 1 seed"]].map(([key,label])=>
        <button type="button" key={key} aria-pressed={metric===key} onClick={()=>choose(key)}>{label}</button>)}
    </div>
    <div className="sp-compare" style={{"--amount":ids.length}} aria-label="Compare teams">
      {ids.map(id=>{
        const t=lookup[id],o=report?.odds?.[id];
        return <button key={id} type="button" className="sp-compare-item" aria-pressed={id===active}
           onClick={()=>select(id)} aria-label={"View "+t.name+" schedule, "+shown(o,metric)}>
          <span><Mark team={t}/>{id}</span>
          <strong>{shown(o,metric)}</strong>
          <Change value={o?.[metric]} base={report?.base?.[id]?.[metric]}/>
        </button>;
      })}
    </div>
    <p className="sp-sim-tip">Tap a team to see its games. Pick W, L or T. Tap again to undo. Shared games count once and update both teams.</p>
    <div className="po-summary">
      <span role="status">{status}</span>
      <label><input type="checkbox" checked={all} onChange={e=>setAll(e.target.checked)}/> All weeks</label>
    </div>
    <div className={"po-grid po-cols"+ids.length}>
      {ids.map((id,i)=><TeamPanel post={{...post,changeTeams:update}} slot={i} key={id} team={lookup[id]} weeks={weeks} focus={id===active}/>)}
    </div>
    <p className="po-note">Your regular picks stay separate. Changes in percentage points compare this scenario with final results alone. Removing a team clears any games it doesn’t share. Win % is the pregame estimate.</p>
    <ClinchKey/><Method/>
  </section>;
}

