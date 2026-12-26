// Web defaults. The separate iOS workspace supplies its own native adapter.
export const origin=()=>window.location.origin;
export const appRequest=(...args)=>fetch(...args);
export const feedback=()=>{};
export const canShare=()=>typeof navigator.share==="function";
export async function shareGroup(url,title){
  return navigator.share({url,title:"Schwas Pick’em",text:"Join "+title+" and make your playoff picks."});
}
export const native=false;
