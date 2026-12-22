// NFL regular-season postseason seeding. One winner per pass, then restart.
// https://www.nfl.com/standings/tie-breaking-procedures
export function finalResult(game, score) {
  if (score?.state !== "post" || !Number.isFinite(score.homeScore) ||
      !Number.isFinite(score.awayScore)) return null;
  if (score.homeScore === score.awayScore) return "TIE";
  return score.homeScore > score.awayScore ? game.homeTeam : game.awayTeam;
}

const pct = (n, d) => d ? n / (2 * d) : null;
const byName = (a,b) => a.team.name.localeCompare(b.team.name);
function teamRow(team, i) {
  const row = { team, bit: 1 << i, div: team.conference + "/" + team.division,
    games: Array.from({length:18}, () => ({})) };
  clear(row);
  return row;
}

function clear(a) {
  a.n = a.w = a.t = a.units = a.divN = a.divW = a.confN = a.confW = 0;
  a.opponents = a.pf = a.pa = a.confNet = a.netTD = 0;
  a.fullScores = a.fullTD = true;
  a.record = 0;
  a.lot = 0;
}

// Units are half-wins. Keep every meeting, including return fixtures.
function record(a,b,u,pf,pa,td,againstTD) {
  const match = a.games[a.n++];
  match.opp = b;
  match.units = u;
  match.net = pf - pa;
  a.opponents |= b.bit;
  a.units += u;
  a.w += +(u === 2);
  a.t += +(u === 1);
  if (a.div === b.div) { a.divN++; a.divW += u; }
  if (a.team.conference === b.team.conference) {
    a.confN++; a.confW += u;
    if (Number.isFinite(match.net)) a.confNet += match.net;
  }
  if (Number.isFinite(pf) && Number.isFinite(pa)) { a.pf += pf; a.pa += pa; }
  else a.fullScores = false;
  if (Number.isInteger(td) && Number.isInteger(againstTD)) a.netTD += td - againstTD;
  else a.fullTD = false;
}

function against(a,mask,min=1,net=false) {
  let n=0, u=0, margin=0;
  for (let j=0; j<a.n; j++) {
    const m=a.games[j];
    if (!(mask & m.opp.bit)) continue;
    n++; u+=m.units; margin+=m.net;
  }
  if (n < min) return null;
  return net ? margin : pct(u,n);
}
function strength(a, winsOnly) {
  let n=0, u=0;
  for(let j=0; j<a.n; j++) {
    const m=a.games[j];
    if(winsOnly && m.units !== 2) continue;
    n+=m.opp.n; u+=m.opp.units;
  }
  return pct(u,n);
}
function quality(a,field) {
  // Negate the combined ranking so that higher is always better.
  let rank=2;
  for(const b of field) {
    if (b.pf > a.pf) rank++;
    if (b.pa < a.pa) rank++;
  }
  return -rank;
}
function best(group,metric) {
  let high=-Infinity, kept=[];
  for(const a of group) {
    const value=metric(a);
    if (!Number.isFinite(value)) return group;
    if (value>high) { high=value; kept=[a]; }
    else if(value===high) kept.push(a);
  }
  return kept;
}
function sweep(group) {
  const losers=[];
  for(const a of group) {
    let won=true, lost=true;
    for(const b of group) {
      if (a===b) continue;
      const result=against(a,b.bit);
      if (result!==1) won=false;
      if (result!==0) lost=false;
    }
    if (won) return [a];
    if (lost) losers.push(a);
  }
  return losers.length ? group.filter(a=>!losers.includes(a)) : group;
}

export function league(teams,schedule) {
  if (teams.length>32) throw Error("Expected at most 32 clubs.");
  const all=teams.map(teamRow);
  const index=new Map(all.map(a=>[a.team.id,a]));
  const games=schedule.map(g=>({g,home:index.get(g.homeTeam),away:index.get(g.awayTeam)}));
  if(games.some(m=>!m.home || !m.away)) throw Error("A schedule entry has an unknown team.");
  const conferences=[...new Set(teams.map(t=>t.conference))].map(name=>{
    const field=all.filter(a=>a.team.conference===name);
    const groups=[...new Set(field.map(a=>a.div))].map(div=>field.filter(a=>a.div===div));
    return {name,field,groups};
  });
  let log=null;
  function winner(group,division,field,proof=null) {
    if (group.length===1) return group[0];
    const members=group.reduce((m,a)=>m|a.bit,0);
    const common=group.reduce((m,a)=>m&a.opponents,~members);
    const multi=!division && group.length>2;
    const checks=[
      [multi?"Head-to-head sweep":"Head-to-head",a=>against(a,members)],
      ...(division ? [
        ["Division record",a=>pct(a.divW,a.divN)],
        ["Common games",a=>against(a,common)],
        ["Conference record",a=>pct(a.confW,a.confN)]
      ] : [
        ["Conference record",a=>pct(a.confW,a.confN)],
        ["Common games",a=>against(a,common,4)]
      ]),
      ["Strength of victory",a=>strength(a,true)],
      ["Strength of schedule",a=>strength(a,false)],
      ["Conference points ranks",a=>field.every(b=>b.fullScores)?quality(a,field):null],
      ["League points ranks",a=>all.every(b=>b.fullScores)?quality(a,all):null],
      [division?"Common net points":"Conference net points",a=>division?against(a,common,1,true):a.fullScores?a.confNet:null],
      ["Net points",a=>a.fullScores?a.pf-a.pa:null],
      ["Net touchdowns",a=>a.fullTD?a.netTD:null]
    ];
    for (let k=0; k<checks.length; k++) {
      const [why,metric]=checks[k];
      // A proof must stop at a missing input. Skipping to a later criterion,
      // guessing a score or using the display sort cannot prove a berth.
      let kept;
      if (proof && (why==="Strength of victory" || why==="Strength of schedule")) {
        kept=proof(group,why==="Strength of victory");
        if (!kept) return null;
      } else {
        if (proof && why==="Conference points ranks" &&
            field.some(a=>a.n!==17 || !a.fullScores)) return null;
        if (proof && why==="League points ranks" &&
            all.some(a=>a.n!==17 || !a.fullScores)) return null;
        if (proof && why==="Net touchdowns" && group.some(a=>!a.fullTD)) return null;
        kept=k===0 && multi ? sweep(group) : best(group,metric);
      }
      if (kept.length===group.length) continue;
      if (log) log.push({from:group.map(a=>a.team.id),to:kept.map(a=>a.team.id),why});
      // Recompute both the head-to-head group and common opponents after a cut.
      return winner(kept,division,field,proof);
    }
    if (proof) return null;
    const choice=log ? [...group].sort(byName)[0] : best(group,a=>a.lot)[0];
    if (log) log.push({from:group.map(a=>a.team.id),to:[choice.team.id],why:"Unresolved · display order only"});
    return choice;
  }

  // Each queue holds a division in its original order. Only its first
  // remaining club can compete for this slot. Reopen all queues each pass.
  function take(queues,field) {
    const candidates=[];
    let high=-Infinity;
    for (const queue of queues) {
      const a=queue[0];
      if (!a) continue;
      if(a.record>high) { high=a.record; candidates.length=0; }
      if(a.record===high) candidates.push(a);
    }
    const win=winner(candidates,false,field);
    for(const q of queues) if(q[0]===win) {q.shift();break;}
    return win;
  }
  function orderDivision(group,field) {
    const rest=group.slice(), sorted=[];
    while(rest.length) {
      const top=best(rest,a=>a.record);
      const win=winner(top,true,field);
      sorted.push(win);
      rest.splice(rest.indexOf(win),1);
    }
    return sorted;
  }

  function rank(details=false) {
    log=details?[]:null;
    for(const a of all) a.record=pct(a.units,a.n)??0;
    const standings={divisions:[],conference:{},seeds:{},trace:log};
    for(const {name,field,groups} of conferences) {
      const queues=groups.map(g=>orderDivision(g,field));
      if (details) {
        for(const q of queues) standings.divisions.push({division:q[0].team.division,teams:q.map(a=>a.team)});
        const copy=queues.map(q=>q.slice());
        standings.conference[name]=field.map(()=>take(copy,field).team);
      }
      const champs=queues.map(q=>[q.shift()]);
      const seeds=champs.map(()=>take(champs,field));
      const count=details?field.length:Math.min(field.length,groups.length+3);
      while (seeds.length<count) seeds.push(take(queues,field));
      standings.seeds[name]=details?seeds.map(a=>a.team):seeds;
    }
    return standings;
  }
  function add(m,result,h,a,ht,at) {
    const u=result==="TIE"?1:result===m.g.homeTeam?2:0;
    record(m.home,m.away,u,h,a,ht,at);
    record(m.away,m.home,2-u,a,h,at,ht);
  }
  function reset() { for (const a of all) clear(a); }
  return {games,all,rank,add,reset,winner};
}

export function snapshot(teams,schedule,scores,picks) {
  const l=league(teams,schedule);
  for(const m of l.games) {
    const s=scores[m.g.id];
    const result=finalResult(m.g,s);
    if (result) l.add(m,result,s.homeScore,s.awayScore,s.homeTD,s.awayTD);
    else if (validPick(m.g,picks[m.g.id])) l.add(m,picks[m.g.id]);
  }
  return l.rank(true);
}

export function validPick(g,p) {
  return p===g.homeTeam || p===g.awayTeam || p==="TIE";
}

export function choices(schedule,scores,picks,week) {
  const before={}, after={};
  for(const g of schedule) {
    const p=picks[g.id];
    if (!validPick(g,p) || finalResult(g,scores[g.id]) || g.week>week) continue;
    after[g.id]=p;
    if(g.week<week) before[g.id]=p;
  }
  return {before,after};
}

// Ratings start level. Only actual completed games update them.
export function probabilities(teams,schedule,scores) {
  const rating=Object.fromEntries(teams.map(t=>[t.id,1500]));
  const chance=g=>1/(1+10**((rating[g.awayTeam]-rating[g.homeTeam]-(g.neutralSite?0:48))/400));
  for (const g of [...schedule].sort((a,b)=>a.week-b.week)) {
    const result=finalResult(g,scores[g.id]);
    if (!result) continue;
    const diff=25*((result==="TIE"?0.5:Number(result===g.homeTeam))-chance(g));
    rating[g.homeTeam]+=diff; rating[g.awayTeam]-=diff;
  }
  return Object.fromEntries(schedule.map(g=>[g.id,0.995*chance(g)]));
}

// Stable random streams ensure a changed pick doesn't redraw unrelated games.
function randomSource() {
  let x=202601;
  return () => {
    x^=x<<13; x^=x>>>17; x^=x<<5;
    return (x>>>0)/4294967296;
  };
}

// Generate scorelines for projected games only. This is a simple discrete
// scoring model, conditional on the outcome, for late points tiebreaks.
function synthetic(l,m,result,rand) {
  const td=Math.floor(rand()*3.7);
  const fg=Math.floor(rand()*4);
  const low=td*7+fg*3;
  const marginTD=Math.floor(rand()*3);
  const high=low+7*marginTD+3*Math.max(Number(marginTD===0),Math.floor(rand()*2));
  if (result==="TIE") l.add(m,result,low,low,td,td);
  else if(result===m.g.homeTeam) l.add(m,result,high,low,td+marginTD,td);
  else l.add(m,result,low,high,td,td+marginTD);
}

export function simulation({teams,schedule,scores,picks}) {
  const l=league(teams,schedule);
  const probs=probabilities(teams,schedule,scores);
  const rand=randomSource();
  const totals=l.all.map(()=>({in:0,div:0,one:0,records:new Uint32Array(324)}));
  for(const [i,a] of l.all.entries()) a.total=totals[i];
  for(const m of l.games) {
    const s=scores[m.g.id], actual=finalResult(m.g,s);
    if(actual) {m.actual=actual; m.score=s;}
    else {
      m.forced=validPick(m.g,picks[m.g.id])?picks[m.g.id]:null;
      m.prob=probs[m.g.id];

    }
  }
  let runs=0;
  function advance(n) {
    for(let i=0;i<n;i++) {
      l.reset();
      for(const a of l.all) a.lot=rand();
      // Reserve identical draws per scheduled game across both forecasts.
      for(const m of l.games) {
        if (m.actual) {
          const s=m.score;
          l.add(m,m.actual,s.homeScore,s.awayScore,s.homeTD,s.awayTD);
          rand();rand();rand();rand();rand();
          continue;
        }
        const roll=rand();
        const result=m.forced || (roll<m.prob?m.g.homeTeam:roll<0.995?m.g.awayTeam:"TIE");
        synthetic(l,m,result,rand);
      }
      const {seeds}=l.rank();
      for(const group of Object.values(seeds)) {
        for(let k=0;k<group.length;k++) {
          const t=group[k].total;
          t.in++; if(k<4)t.div++; if(k===0)t.one++;
        }
      }
      for(const a of l.all) a.total.records[a.w*18+a.t]++;
    }
    runs+=n;
  }
  function report() {
    const odds={};
    for(const a of l.all) {
      const t=a.total;
      const mode=t.records.indexOf(Math.max(...t.records));
      const w=Math.floor(mode/18), ties=mode%18;
      odds[a.team.id]={playoff:t.in/runs,division:t.div/runs,first:t.one/runs,
        record:[w,a.n-w-ties,ties].join("-")};
    }
    return {odds,runs};
  }
  return {advance,report};
}

// Historical views are snapshots. Do not leak later outcomes or later picks.
export function inputs(schedule,scores,picks,week,compare=false) {
  const base={}, current={};
  for(const g of schedule) {
    const s=scores[g.id];
    if (!finalResult(g,s)) continue;
    const score={state:"post",homeScore:s.homeScore,awayScore:s.awayScore,homeTD:s.homeTD,awayTD:s.awayTD};
    if(compare || g.week<week) base[g.id]=score;
    if(compare || g.week<=week) current[g.id]=score;
  }
  const {before,after}=choices(schedule,scores,picks,compare?Infinity:week);
  return {before:{scores:base,picks:compare?{}:before},after:{scores:current,picks:after}};
}

// ---- Mathematical playoff checks for a 32-team, 17-game season ----
// Use half-win units throughout, including the extrema. A result is 1 (in),
// 0 (out), or null (unproven). A simulation can suggest what to check but
// never supplies evidence for a guarantee.
function guaranteedBest(group, winsOnly, remaining) {
  // Each opponent finishes with 17 games. For SOV/SOS, compare weighted
  // sums of final win units. An unassigned matchup has exactly two units
  // to distribute, even if both teams are in the sums.
  const values=group.map(a=>{
    let sum=0, count=0;
    const weights=new Map();
    for (let i=0;i<a.n;i++) {
      const {opp,units}=a.games[i];
      if (winsOnly && units!==2) continue;
      sum+=opp.units;
      count++;
      weights.set(opp,(weights.get(opp)||0)+1);
    }
    return {a,sum,count,weights};
  });
  if (values.some(v=>!v.count)) return group;
  const possible=[];
  function bounds(x,y) {
    const diff=t=>(x.weights.get(t)||0)*y.count-(y.weights.get(t)||0)*x.count;
    let lo=x.sum*y.count-y.sum*x.count, hi=lo;
    for (const m of remaining) {
      const h=diff(m.home),a=diff(m.away);
      lo+=2*Math.min(h,a); hi+=2*Math.max(h,a);
    }
    return [lo,hi];
  }
  for (const x of values) {
    if (!values.some(y=>x!==y && bounds(x,y)[1]<0)) possible.push(x);
  }
  // Only restart the procedure if the survivors are guaranteed tied.
  if (possible.some(x=>bounds(x,possible[0]).some(v=>v!==0))) return null;
  return possible.map(x=>x.a);
}

function playoffProof(teams,schedule,scores,picks,estimates) {
  const L=league(teams,schedule);
  const rows=L.all;
  const empty=()=>({playoff:null,division:null,first:null});
  const result=Object.fromEntries(teams.map(t=>[t.id,empty()]));
  const open=[];
  for (const t of rows) {
    t.low=0; t.left=0; t.scheduled=0;
  }
  for (const m of L.games) {
    const {home,away,g}=m;
    const s=scores[g.id], final=finalResult(g,s);
    const pick=validPick(g,picks[g.id])?picks[g.id]:null;
    home.scheduled++;away.scheduled++;
    m.outcome=final||pick;
    m.finalScore=final?s:null;
    if (m.outcome) {
      const u=m.outcome==="TIE"?1:m.outcome===g.homeTeam?2:0;
      home.low+=u;away.low+=2-u;
    } else {
      home.left++;away.left++;open.push(m);
    }
  }
  // Never interpret a missing game as a loss or a short schedule as complete.
  if (rows.length!==32 || new Set(schedule.map(g=>g.id)).size!==272 ||
      rows.some(t=>t.scheduled!==17)) return result;

  function assign(m,h) {
    m.outcome=h===2?m.g.homeTeam:h===0?m.g.awayTeam:"TIE";
    m.home.low+=h; m.away.low+=2-h; m.home.left--; m.away.left--;
  }
  function undo(m,h) {
    m.outcome=null;
    m.home.low-=h; m.away.low-=2-h; m.home.left++; m.away.left++;
  }
  const ceiling=t=>t.low+2*t.left;
  for (const conference of new Set(teams.map(t=>t.conference))) {
    const field=rows.filter(t=>t.team.conference===conference);
    const divs=[...new Set(field.map(t=>t.div))].map(d=>field.filter(t=>t.div===d));
    if (divs.length!==4 || divs.some(d=>d.length!==4)) continue;
    for (const t of field) {
      const id=t.team.id;
      const facts=result[id];
      const own=divs.find(d=>d.includes(t));
      const others=own.filter(a=>a!==t);
      const rivals=field.filter(a=>a!==t);
      const estimatesForTeam=estimates?.[id];
      const wildCards=n=>Math.max(0,n-1);

      // Every division removes its winner before three wild cards are taken.
      // This also handles division winners with a weaker overall record.
      function byRecord(goal) {
        const low=t.low, high=ceiling(t);
        if (goal==="first" || goal==="division") {
          const pool=goal==="first"?rivals:others;
          if (pool.every(a=>ceiling(a)<low)) return 1;
          if (pool.some(a=>a.low>high)) return 0;
          return null;
        }
        if (others.every(a=>ceiling(a)<low)) return 1;
        let possible=0,certain=0;
        for(const d of divs) {
          possible+=wildCards(d.filter(a=>a!==t && ceiling(a)>=low).length);
          certain+=wildCards(d.filter(a=>a!==t && a.low>high).length);
        }
        if (possible<3) return 1;
        if (certain>=3 && others.some(a=>a.low>high)) return 0;
        return null;
      }

      // All clubs able to tie the target in this comparison have finished.
      // Strictly better or worse clubs may still have unassigned games.
      function tiedFinish(goal) {
        const score=t.low;
        const remaining=open.filter(m=>!m.outcome);
        L.reset();
        for(const m of L.games) {
          if(!m.outcome) continue;
          const s=m.finalScore;
          L.add(m,m.outcome,s?.homeScore,s?.awayScore,s?.homeTD,s?.awayTD);
        }
        const proof=(group,won)=>guaranteedBest(group,won,remaining);
        const choose=(group,division)=>L.winner(group,division,field,proof);
        const peers=d=>d.filter(a=>a.low===score);
        const above=d=>d.filter(a=>a.low>score).length;
        const ownWin=above(own)?false:choose(peers(own),true);
        if(ownWin===null) return null;
        if(goal==="division") return +(ownWin===t);
        if(goal==="first") {
          if(ownWin!==t || divs.some(d=>above(d))) return 0;
          const leaders=[];
          for(const d of divs) {
            const tied=peers(d);
            if (!tied.length) continue;
            const champ=choose(tied,true);
            if(!champ) return null;
            leaders.push(champ);
          }
          const top=choose(leaders,false);
          return top?+(top===t):null;
        }
        if(ownWin===t) return 1;
        let spots=3-divs.reduce((n,d)=>n+wildCards(above(d)),0);
        if(spots<=0) return 0;
        const queues=[];
        for(const d of divs) {
          const q=peers(d);
          if(!above(d) && q.length) {
            const champ=d===own?ownWin:choose(q,true);
            if(!champ) return null;
            q.splice(q.indexOf(champ),1);
          }
          if(q.length) queues.push(q);
        }
        while(spots>0) {
          if(queues.reduce((n,q)=>n+q.length,0)<=spots) return 1;
          // Retain each division's order. Only the top remaining team enters
          // each successive cross-division comparison.
          const leaders=queues.filter(q=>q.length).map(q=>choose(q,true));
          if(leaders.includes(null)) return null;
          const win=choose(leaders,false);
          if(!win) return null;
          if(win===t) return 1;
          const q=queues.find(group=>group.includes(win));
          q.splice(q.indexOf(win),1);
          spots--;
        }
        return 0;
      }
      function prove(goal,want) {
        // A better result for the target adds strictly to its record while
        // no rival gains. Its worst case is losing out, its best is winning
        // out. A loss of a berth after improving would imply enough rivals
        // were already strictly ahead before that improvement.
        const forced=[];
        for(const m of open) if(m.home===t || m.away===t) {
          const h=(m.home===t)===Boolean(want)?0:2;
          assign(m,h); forced.push([m,h]);
        }
        const pool=goal==="division"?others:rivals;
        const close=a=>pool.includes(a) && a.left>0 && a.low<=t.low && ceiling(a)>=t.low;
        // Bound work on phones. Only a complete proof can change a label.
        let budget=3500;
        function visit() {
          if(--budget<0) return false;
          const known=byRecord(goal);
          if(known!==null) return known===want;
          let next=null,priority=-1,homeFavored=false;
          for(const m of open) {
            if(m.outcome) continue;
            const h=close(m.home),a=close(m.away);
            if(!h&&!a) continue;
            const weight=Number(h)+Number(a)+(h&&m.home.div===t.div||a&&m.away.div===t.div?2:0);
            if(weight>priority) { next=m; priority=weight; homeFavored=h; }
          }
          if(!next) return tiedFinish(goal)===want;
          const first=homeFavored===Boolean(want)?2:0;
          for(const h of [first,2-first,1]) {
            assign(next,h);
            const ok=visit();
            undo(next,h);
            if(!ok) return false;
          }
          return true;
        }
        const ok=visit();
        for(const [m,h] of forced) undo(m,h);
        return ok;
      }
      for(const goal of ["division","playoff","first"]) {
        if(goal==="playoff" && facts.division===1) {facts.playoff=1;continue;}
        if(goal==="first" && facts.division===0) {facts.first=0;continue;}
        const direct=byRecord(goal);
        if(direct!==null) {facts[goal]=direct;continue;}
        const hint=estimatesForTeam?.[goal];
        // Seeing both outcomes already disproves a guarantee. If every
        // simulation agrees, independently verify that verdict.
        if(hint===1 || hint===0) {
          if(prove(goal,hint)) facts[goal]=hint;
        } else if(!estimatesForTeam) {
          if(prove(goal,1)) facts[goal]=1;
          else if(prove(goal,0)) facts[goal]=0;
        }
      }
      if(facts.playoff===0) facts.division=facts.first=0;
      if(facts.first===1) facts.playoff=facts.division=1;
    }
  }
  return result;
}

// Keep a separate result-only proof for the badge provenance. Projections
// never turn a user's choices into confirmed NFL results.
export function certify(teams,schedule,scores,picks,odds) {
  const forecast=playoffProof(teams,schedule,scores,picks,odds);
  const actual=Object.keys(picks).length?playoffProof(teams,schedule,scores,{},odds):forecast;
  const enriched={};
  for(const t of teams) {
    const id=t.id;
    const locks={...forecast[id]};
    const officialInput=actual[id];
    const entry={...odds[id],locks,finals:officialInput};
    for (const metric of ["playoff","division","first"]) {
      if(officialInput[metric]!==null) locks[metric]=officialInput[metric];
      if(locks[metric]!==null) entry[metric]=locks[metric];
    }
    enriched[id]=entry;
  }
  return enriched;
}
