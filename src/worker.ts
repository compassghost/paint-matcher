import table from '../data/Vallejo.md?raw';
import type {RGB} from './color';
import {matcher,type Options,type Result} from './match';
import {parsePaints,type Paint} from './paints';

export interface Job{id:number;target:RGB;options:Options;}
export type Reply={paints:Paint[]}|{id:number;result:Result}|{id:number;error:string};

const paints=parsePaints(table),match=matcher(paints);
const scope=self as unknown as {onmessage:(e:MessageEvent<Job>)=>void;postMessage:(r:Reply)=>void};
// The page needs the list for the paint bucket; sending it keeps one copy of the table in the build.
scope.postMessage({paints});
scope.onmessage=({data})=>{
 try{scope.postMessage({id:data.id,result:match(data.target,data.options)});}
 catch(e){scope.postMessage({id:data.id,error:(e as Error).message});}
};
