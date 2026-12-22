import { simulation, certify } from "./engine.js";

const cache = new Map();
let pending = 0;
self.onmessage = ({data}) => {
  const {id,teams,schedule,before,after} = data;
  pending=id;
  // Keep identical sample sizes even if the baseline is already cached.
  const entries=[before,after].map(({scores,picks})=>{
    const key=JSON.stringify([teams,schedule,scores,picks]);
    let entry=cache.get(key);
    if(!entry) {
      entry={count:0,scores,picks,sim:simulation({teams,schedule,scores,picks})};
      cache.set(key,entry);
      if(cache.size>6) cache.delete(cache.keys().next().value);
    }
    return entry;
  });
  let target=entries.every(e=>e[10000]) ? 10000 : 500;
  function batch() {
    if(id!==pending) return;
    try {
      for(const e of entries) {
        const size=Math.min(500,target-e.count);
        if(size>0) {e.sim.advance(size);e.count+=size;}
        if(e.count===target && !e[target]) e[target]=e.sim.report().odds;
      }
      if(entries.every(e=>e[target])) {
        // Estimated 0/1 alone is never a lock. Compute a separate proof
        // for the active scenario once the full forecast is available.
        const current=entries[1];
        if(target===10000 && !current.certified) {
          current.certified=certify(teams,schedule,current.scores,current.picks,current[target]);
        }
        const odds=target===10000?current.certified:current[target];
        self.postMessage({id,base:entries[0][target],odds,runs:target});
        if(target===10000) return;
        target=10000;
      }
      setTimeout(batch,0);
    } catch(err) { self.postMessage({id,error:err.message}); }
  }
  batch();
};
