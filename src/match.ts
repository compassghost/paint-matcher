import {deltaE,labFromLinear,labFromRgb,toSrgb,vividWeight,type Lab,type RGB} from './color';
import {absorption,mixInto} from './mix';
import type {Paint,PaintType} from './paints';

export interface Part{paint:Paint;parts:number;}
export interface Answer{parts:Part[];rgb:RGB;difference:number;}
/** The closest answers using one, two and three paints, best first. */
export interface Result{type:PaintType;single:Answer[];two:Answer[];three:Answer[];}
export interface Options{ranges:string[];type:PaintType;favourHue:boolean;}

interface Entry{paint:Paint;lab:Lab;absorption?:Float64Array;}
const gcd=(a:number,b:number):number=>b?gcd(b,a%b):a;
/** Whole-number recipes with no common factor, largest total `most`. */
function recipes(count:number,most:number){
 const out:number[][]=[];
 const grow=(done:number[],left:number)=>{
  if(done.length===count){if(done.reduce(gcd)===1)out.push(done);return;}
  for(let n=1;n<=left-(count-done.length-1);n++)grow([...done,n],left-n);
 };
 grow([],most);return out;
}
const pairRecipes=recipes(2,6),tripleRecipes=recipes(3,7);

/** Keeps the lowest-scoring items without sorting millions of them. */
function shortlist<T extends {score:number}>(size:number){
 let items:T[]=[],worst=Infinity;
 const trim=()=>{items.sort((a,b)=>a.score-b.score);if(items.length>size)items.length=size;if(items.length===size)worst=items[size-1].score;};
 return {get worst(){return worst;},add(item:T){items.push(item);if(items.length>=size*3)trim();},take(){trim();return items;}};
}
interface Candidate{score:number;index:number[];parts:number[];}

export function matcher(paints:Paint[]){
 const entries:Entry[]=paints.map(paint=>({paint,lab:labFromRgb(paint.rgb)}));
 return function match(target:RGB,options:Options):Result{
  const goal=labFromRgb(target),kL=options.favourHue?4:1,kC=vividWeight(goal);
  const differs=(lab:Lab)=>deltaE(goal,lab,kL,kC);
  const wanted=entries.filter(e=>e.paint.type===options.type&&options.ranges.includes(e.paint.range));
  const single=wanted.map(e=>({parts:[{paint:e.paint,parts:1}],rgb:e.paint.rgb,difference:differs(e.lab)})).sort((a,b)=>a.difference-b.difference).slice(0,6);
  const result:Result={type:options.type,single,two:[],three:[]};
  // A screen colour says too little about metallic or see-through paint to predict a mix of it.
  if(options.type!=='normal')return result;
  // Identical screen colours would only repeat the same mixes.
  const pool=[...new Map(wanted.map(e=>[e.paint.rgb.join(),e])).values()];
  for(const e of pool)e.absorption??=absorption(e.paint.rgb);
  const out=[0,0,0];
  /** A quick estimate used to find promising mixes among millions. */
  const rough=(lab:Lab)=>((lab[0]-goal[0])/kL)**2+(lab[1]-goal[1])**2+(lab[2]-goal[2])**2;
  const predict=(index:number[],parts:number[])=>{mixInto(out,index.map(i=>pool[i].absorption!),parts);return labFromLinear(Math.max(0,out[0]),Math.max(0,out[1]),Math.max(0,out[2]));};
  /** Measures the shortlisted mixes properly and keeps the best few, each with a different set of paints. */
  const finish=(list:Candidate[]):Answer[]=>{
   const best=new Map<string,Answer>();
   for(const c of list){
    const difference=differs(predict(c.index,c.parts)),key=[...c.index].sort((a,b)=>a-b).join(),held=best.get(key);
    if(!held||difference<held.difference)best.set(key,{difference,rgb:[toSrgb(out[0]),toSrgb(out[1]),toSrgb(out[2])],parts:c.index.map((i,n)=>({paint:pool[i].paint,parts:c.parts[n]})).sort((a,b)=>b.parts-a.parts)});
   }
   return [...best.values()].sort((a,b)=>a.difference-b.difference).slice(0,4);
  };
  const pairs=shortlist<Candidate>(400),index=[0,0];
  for(let a=0;a<pool.length;a++)for(let b=a+1;b<pool.length;b++){
   index[0]=a;index[1]=b;
   for(const parts of pairRecipes){const score=rough(predict(index,parts));if(score<pairs.worst)pairs.add({score,index:[a,b],parts});}
  }
  const found=pairs.take();result.two=finish(found);
  // A third paint is tried on top of the most promising pairs.
  const seeds=[...new Map(found.map(c=>[c.index.join(),c.index])).values()].slice(0,80);
  const triples=shortlist<Candidate>(300),trio=[0,0,0],tried=new Set<string>();
  for(const [a,b] of seeds)for(let c=0;c<pool.length;c++){
   if(c===a||c===b)continue;
   const key=[a,b,c].sort((x,y)=>x-y).join();if(tried.has(key))continue;tried.add(key);
   trio[0]=a;trio[1]=b;trio[2]=c;
   for(const parts of tripleRecipes){const score=rough(predict(trio,parts));if(score<triples.worst)triples.add({score,index:[a,b,c],parts});}
  }
  result.three=finish(triples.take());
  return result;
 };
}

/** The simplest answer that is nearly as close as the best one. */
export function suggested(result:Result):Answer|undefined{
 const list=[result.single[0],result.two[0],result.three[0]].filter((a):a is Answer=>!!a);
 const best=Math.min(...list.map(a=>a.difference));
 return list.find(a=>a.difference<=best+1.5);
}

export const closeness=(difference:number)=>difference<1.5?'Practically identical on screen':difference<4?'Very close':difference<8?'Close':difference<14?'Rough':'Nothing close';
