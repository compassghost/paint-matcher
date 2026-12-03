import {deltaE,labFromLinear,labFromRgb,toSrgb,vividWeight,type Lab,type RGB} from './color';
import {absorption,mixInto} from './mix';
import type {Paint,PaintType} from './paints';

export interface Part{paint:Paint;parts:number;}
export interface Answer{parts:Part[];rgb:RGB;difference:number;}
/** The closest answers using one, two and three paints, best first. */
export interface Result{type:PaintType;single:Answer[];two:Answer[];three:Answer[];}
/** `owned`, when given, is the codes of the paints that may be used, whatever their range. */
export interface Options{ranges:string[];type:PaintType;favourHue:boolean;preferOneRange:boolean;owned?:string[];most?:number;}

/** How much closer a mix across ranges must be to rank above one that stays within a range, when asked to prefer that. */
export const rangePenalty=2;
export const mixesRanges=(answer:Answer)=>new Set(answer.parts.map(p=>p.paint.range)).size>1;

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
const usual=[recipes(2,6),recipes(3,7)];
// With few paints to choose from, finer proportions are affordable and matter more.
const fine=[recipes(2,12),recipes(3,10)],fewPaints=80;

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
  const owned=options.owned&&new Set(options.owned);
  const wanted=entries.filter(e=>e.paint.type===options.type&&(owned?owned.has(e.paint.code):options.ranges.includes(e.paint.range)));
  const single=wanted.map(e=>({parts:[{paint:e.paint,parts:1}],rgb:e.paint.rgb,difference:differs(e.lab)})).sort((a,b)=>a.difference-b.difference).slice(0,6);
  const result:Result={type:options.type,single,two:[],three:[]};
  // A screen colour says too little about metallic or see-through paint to predict a mix of it.
  if(options.type!=='normal'||options.most===1)return result;
  const prefer=options.preferOneRange;
  // Identical screen colours would only repeat the same mixes, unless the range they come from matters.
  const pool=[...new Map(wanted.map(e=>[e.paint.rgb.join()+(prefer?e.paint.range:''),e])).values()];
  for(const e of pool)e.absorption??=absorption(e.paint.rgb);
  const out=[0,0,0];
  /** A quick estimate used to find promising mixes among millions. */
  const rough=(lab:Lab)=>((lab[0]-goal[0])/kL)**2+(lab[1]-goal[1])**2+(lab[2]-goal[2])**2;
  const predict=(index:number[],parts:number[])=>{mixInto(out,index.map(i=>pool[i].absorption!),parts);return labFromLinear(Math.max(0,out[0]),Math.max(0,out[1]),Math.max(0,out[2]));};
  const rank=(answer:Answer)=>answer.difference+(prefer&&mixesRanges(answer)?rangePenalty:0);
  /** A mix is only worth listing if it comes closer than the best single paint, by enough to show. */
  const worthIt=(answer:Answer)=>answer.difference<single[0].difference-.05;
  /** Measures the shortlisted mixes properly and keeps the best few, each with a different set of paints. */
  const finish=(list:Candidate[]):Answer[]=>{
   const best=new Map<string,Answer>();
   for(const c of list){
    const difference=differs(predict(c.index,c.parts)),key=[...c.index].sort((a,b)=>a-b).join(),held=best.get(key);
    if(!held||difference<held.difference)best.set(key,{difference,rgb:[toSrgb(out[0]),toSrgb(out[1]),toSrgb(out[2])],parts:c.index.map((i,n)=>({paint:pool[i].paint,parts:c.parts[n]})).sort((a,b)=>b.parts-a.parts)});
   }
   return [...best.values()].filter(worthIt).sort((a,b)=>rank(a)-rank(b)).slice(0,4);
  };
  const oneRange=(index:number[])=>index.every(i=>pool[i].paint.range===pool[index[0]].paint.range);
  /** Promising mixes overall and, when one range is preferred, promising ones within a range, so they are not crowded out. */
  const search=(size:number)=>{
   const any=shortlist<Candidate>(size),same=shortlist<Candidate>(size);
   return {
    try(index:number[]){
     const within=prefer&&oneRange(index);
     for(const parts of (pool.length<=fewPaints?fine:usual)[index.length-2]){
      const score=rough(predict(index,parts));
      if(score<any.worst)any.add({score,index:[...index],parts});
      if(within&&score<same.worst)same.add({score,index:[...index],parts});
     }
    },
    take:()=>({any:any.take(),same:same.take()}),
   };
  };
  const pairs=search(400),index=[0,0];
  for(let a=0;a<pool.length;a++)for(let b=a+1;b<pool.length;b++){index[0]=a;index[1]=b;pairs.try(index);}
  const found=pairs.take();result.two=finish([...found.any,...found.same]);
  // A third paint is tried on top of the most promising pairs.
  const seeds=new Map([found.any,found.same].flatMap(list=>[...new Map(list.map(c=>[c.index.join(),c.index])).values()].slice(0,80)).map(i=>[i.join(),i]));
  const triples=search(300),trio=[0,0,0],tried=new Set<string>();
  for(const [a,b] of seeds.values())for(let c=0;c<pool.length;c++){
   if(c===a||c===b)continue;
   const key=[a,b,c].sort((x,y)=>x-y).join();if(tried.has(key))continue;tried.add(key);
   trio[0]=a;trio[1]=b;trio[2]=c;triples.try(trio);
  }
  const third=triples.take();result.three=finish([...third.any,...third.same]);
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
