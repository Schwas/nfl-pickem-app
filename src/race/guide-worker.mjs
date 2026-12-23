import {guide, outcomeReports} from "./guide.mjs";

self.onmessage=({data})=>{
 let current;
 try{
   current=guide(data);
   self.postMessage(current);
   if(!current.list?.length)return;
   for(const update of outcomeReports(data,current))self.postMessage(update);
 }catch{
   if(current)self.postMessage({...current,estimateError:true});
   else self.postMessage({error:"The current field could not be verified. Refresh scores to retry."});
 }
};
