import table from '../data/Vallejo.md?raw';
import type {RGB} from './color';
import {matcher,type Options,type Result} from './match';
import {parsePaints} from './paints';

export interface Job{id:number;target:RGB;options:Options;}
export type Reply={id:number;result:Result}|{id:number;error:string};

const match=matcher(parsePaints(table));
const scope=self as unknown as {onmessage:(e:MessageEvent<Job>)=>void;postMessage:(r:Reply)=>void};
scope.onmessage=({data})=>{
 try{scope.postMessage({id:data.id,result:match(data.target,data.options)});}
 catch(e){scope.postMessage({id:data.id,error:(e as Error).message});}
};
