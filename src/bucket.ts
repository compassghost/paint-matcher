/** The paints someone owns, kept in the browser's storage so they need ticking only once. */
export interface Saved{owned:string[];only:boolean;}
type Store=Pick<Storage,'getItem'|'setItem'>;
const key='paint-matcher.bucket';

/** Anything unreadable counts as an empty bucket. */
export function load(store:()=>Store):Saved{
 try{
  const value=JSON.parse(store().getItem(key)??'null');
  return {owned:Array.isArray(value?.owned)?value.owned.filter((c:unknown)=>typeof c==='string'):[],only:value?.only===true};
 }catch{return {owned:[],only:false};}
}
/** False when the browser will not keep it, as some private windows refuse. */
export function save(store:()=>Store,saved:Saved):boolean{
 try{store().setItem(key,JSON.stringify(saved));return true;}catch{return false;}
}
