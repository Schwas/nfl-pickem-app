import {certify,finalResult,simulation} from "../playoff/engine.js";
import {liveLeague,draftBoard} from "./draft.mjs";
const ids=game=>[game.homeTeam,game.awayTeam];
export function guide({teams,schedule,scores,week,id,eliminated=[]}){
 if(week<11||week>18)return {locked:true};
 const actual=liveLeague(teams,schedule,scores);
 const team=actual.rows[id].team,c=team.conference;
 // No simulation hints, user picks, or imputed scores. Conservative proof only.
 const facts=certify(teams,schedule,scores,{},{} )[id].finals;
 if(facts.playoff===0||eliminated.includes(id)){
   const board=draftBoard(actual,1);
   return {out:true,owned:board.filter(p=>p.owner===id).map(p=>p.id),owner:board.find(p=>p.id===id)?.owner};
 }
 if(facts.first===1)return {first:true};
 // Keep the secured milestone on screen when only seeding is left.
 const seedingOnly=facts.playoff===1&&(facts.division===0||(facts.division===1&&facts.first===0));
 const goal=seedingOnly?(facts.division===1?"division":"playoff"):
   facts.playoff!==1?"playoff":facts.division!==1?"division":"first";
 const label={playoff:"Playoff berth",division:"Division title",first:"No. 1 seed"}[goal];
 function measure(state){
   const order=state.standings.seeds[c].map(t=>t.id);
   const div=state.standings.divisions.find(d=>d.teams.some(t=>t.id===id)).teams.map(t=>t.id);
   const seed=order.indexOf(id)+1;
   const own=state.rows[id];
   const gap=other=>own.units-state.rows[other].units-(own.n-state.rows[other].n);
   const dg=gap(div.find(x=>x!==id));
   const wg=gap(order[seed<=7?7:6]);
   const fg=gap(order[seed===1?1:0]);
   const lead=goal==="playoff"?Math.max(dg,wg):goal==="division"?dg:fg;
   const meets=goal==="playoff"?seed<=7:goal==="division"?seed<=4:seed===1;
   return {seed,lead,meets,dg,wg,fg,div:div.indexOf(id)+1};
 }
 const now=measure(actual);
 const games=schedule.filter(g=>g.week===week&&!finalResult(g,scores[g.id]));
 const list=[];
 for(const g of games){
   const options=[...ids(g),"TIE"].map(result=>{
     // Apply only the outcome being compared, never invent a scoreline.
     const s=liveLeague(teams,schedule,scores);
     s.l.add(s.l.games.find(m=>m.g.id===g.id),result);
     s.standings=s.l.rank(true);
     const v=measure(s);
     const rival=ids(g).find(x=>x!==result&&x!==id);
     return {...v,result,rival};
   });
   const self=ids(g).includes(id);
   const rivals=ids(g).filter(x=>x!==id&&actual.rows[x].team.conference===c);
   if(!self&&!rivals.length)continue;
   // Compare the immediate cutoff, games ahead, seed, then the nearest
   // live challengers. Only teams whose record ranges overlap can threaten.
   function pressure(o){
     let score=0;
     for(const x of rivals){
       const a=actual.rows[x],t=actual.rows[id];
       if(a.units>t.units+2*(17-t.n)||a.units+2*(17-a.n)<t.units)continue;
       const same=a.div===t.div;
       if(goal==="division"&&!same)continue;
       if(goal==="playoff"&&!same&&actual.standings.seeds[c].slice(0,4).some(z=>z.id===x))continue;
       const proximity=1/(1+Math.abs((a.units-a.n)-(t.units-t.n)));
       score+=(o.result==="TIE"?0:o.result===x?-1:1)*proximity*(same&&facts.division!==0?1.5:1);
     }
     return score;
   }
   for(const o of options)o.weight=seedingOnly?-o.seed:Number(o.meets)*10000+o.lead*200-o.seed*5+pressure(o);
   options.sort((a,b)=>b.weight-a.weight);
   const [best,,worst]=options;
   if(!self&&best.weight-worst.weight<0.0001)continue;
   const targets=options.filter(o=>Math.abs(best.weight-o.weight)<0.0001).map(o=>o.result);
   const reason=seedingOnly?(best.seed!==worst.seed?"Improves your current conference seed.":"Your current seed stays the same."):self?"A win improves your own record.":best.meets!==worst.meets?"This result puts you on the right side of the current cutoff.":
     best.lead!==worst.lead?"Better position against the current cutoff by "+((best.lead-worst.lead)/2)+" game(s).":
     best.seed!==worst.seed?"Improves your current conference seed.":best.result==="TIE"?"Both rivals give up half a win.":
     "Keeps "+best.rival+" ("+actual.rows[best.rival].line+") from gaining a win in the "+(actual.rows[best.rival].div===actual.rows[id].div?"division":"conference")+" race.";
   list.push({g,targets,reason,options,priority:(self?1e6:0)+best.weight-worst.weight});
 }
 return {goal,seedingOnly,list:list.sort((a,b)=>b.priority-a.priority),label,seed:now.seed,line:actual.rows[id].line,done:!games.length};
}

// The recommendations above use current standings exclusively. These optional
// comparisons answer a different question about finishing the whole season.
// Each branch uses the same random stream and fixes exactly one result,
// including the tie branch. A rare tie need not occur by chance in the sample.
export function* outcomeReports({teams,schedule,scores,id},current,stages=[500,2500,10000]){
 if(!current.list?.length)return;
 if(current.seedingOnly){
   const secured={p:1,lock:1,runs:0};
   yield {...current,base:secured,calculating:false,list:current.list.map(row=>({...row,options:row.options.map(o=>({...o,odds:secured}))}))};
   return;
 }
 const {goal}=current;
 const make=picks=>({picks,model:simulation({teams,schedule,scores,picks}),runs:0});
 const baseline=make({});
 const cases=current.list.map(({g,options})=>options.map(o=>make({[g.id]:o.result})));
 function estimate(job,runs){
   job.model.advance(runs-job.runs);
   job.runs=runs;
   const odds=job.model.report().odds;
   const p=odds[id][goal];
   // Keep exact endpoints exclusive to a separate, successful proof.
   const lock=(p===0||p===1)&&runs===stages.at(-1)?
     certify(teams,schedule,scores,job.picks,odds)[id].locks[goal]:null;
   return {p:lock??p,lock,runs};
 }
 for(const runs of stages){
   const base=estimate(baseline,runs);
   const list=[];
   for(let i=0;i<cases.length;i++){
     const row=current.list[i];
     const options=row.options.map((o,k)=>({...o,odds:estimate(cases[i][k],runs)}));
     list.push({...row,options});
     if(runs===stages[0]&&list.length<cases.length)
       yield {...current,list:[...list,...current.list.slice(list.length)],base,calculating:true};
   }
   yield {...current,list,base,calculating:runs!==stages.at(-1)};
 }
}
