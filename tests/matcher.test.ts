/// <reference types="vite/client" />
import {describe,it,expect} from 'vitest';
import table from '../data/Vallejo.md?raw';
import {deltaE,fromHex,labFromLinear,labFromRgb,toLinear,toSrgb,vividWeight,type RGB} from '../src/color';
import {absorption,mixInto,reflectance} from '../src/mix';
import {clears,corrections,excluded,metallics,parsePaints,ranges,type PaintType} from '../src/paints';
import {matcher,mixesRanges,rangePenalty,suggested} from '../src/match';
import {median} from '../src/sample';
import {load,save} from '../src/bucket';

const paints=parsePaints(table),byCode=(code:string)=>paints.find(p=>p.code===code);
const mix=(colours:RGB[],parts:number[])=>mixInto([0,0,0],colours.map(absorption),parts).map(toSrgb) as RGB;
const all={ranges:[...ranges] as string[],type:'normal' as PaintType,favourHue:false,preferOneRange:false};

describe('colour difference',()=>{
 it('matches a published CIEDE2000 example',()=>{expect(deltaE([50,2.6772,-79.7751],[50,0,-82.7485])).toBeCloseTo(2.0425,3);});
 it('is zero for the same colour and smaller for lightness when hue is favoured',()=>{
  const red=labFromRgb([200,30,30]),dark=labFromRgb([130,15,15]);
  expect(deltaE(red,red)).toBe(0);expect(deltaE(red,dark,4)).toBeLessThan(deltaE(red,dark)/1.8);
 });
});
describe('vividness',()=>{
 it('counts double for strong colours and not at all differently for grey',()=>{
  expect(vividWeight(labFromRgb([128,128,128]))).toBeCloseTo(1,2);expect(vividWeight(labFromRgb([255,181,6]))).toBe(.5);
 });
 it('no longer ranks a duller yellow first for a vivid yellow pick',()=>{
  const {single}=matcher(paints)([255,181,6],all),codes=single.map(a=>a.parts[0].paint.code);
  expect(codes[0]).not.toBe('70.953');expect(['72.005','69.004','72.006']).toContain(codes[0]);
 });
});
describe('paint list',()=>{
 it('holds only the three ranges, with unique codes',()=>{
  expect(new Set(paints.map(p=>p.range))).toEqual(new Set(ranges));expect(new Set(paints.map(p=>p.code)).size).toBe(paints.length);expect(paints.length).toBeGreaterThan(300);
 });
 it('names only codes that are in the table',()=>{
  for(const set of [metallics,clears,...excluded.map(e=>e[1])])for(const code of set)expect(table,code).toContain(`|${code}|`);
 });
 it('applies colours corrected against real bottles',()=>{
  for(const [code,hex] of Object.entries(corrections))expect(byCode(code)?.rgb,code).toEqual(fromHex(hex));
  const {single}=matcher(paints)(fromHex('#1B439A'),all);
  expect(single[0].parts[0].paint.code).toBe('70.809');expect(single[0].difference).toBeLessThan(4);
 });
 it('leaves out inks, washes, fluorescent and effect paints, named or not',()=>{
  for(const code of ['72.085','72.094','72.082','72.103','70.730','69.055','69.518','73.208','70.831','72.132','69.813','69.701','70.640'])expect(byCode(code),code).toBeUndefined();
  expect(paints.filter(p=>/\b(wash|ink|glaze|fluorescent|varnish)\b/i.test(p.name))).toEqual([]);
 });
 it('types transparent and clear paints as clear, and nothing else',()=>{
  expect(paints.filter(p=>p.type==='clear').map(p=>p.code).sort()).toEqual(['70.934','70.935','70.936','70.937','70.938','70.956']);
  expect(paints.filter(p=>p.type!=='clear'&&/\b(transparent|clear)\b/i.test(p.name))).toEqual([]);
 });
 it('marks metallics, including ones whose name does not say so',()=>{
  for(const code of ['72.058','72.060','72.053','70.801','70.800','69.066','69.068'])expect(byCode(code)?.type,code).toBe('metallic');
 });
 it('keeps solid colours whose names only sound metallic',()=>{
  const sounding=paints.filter(p=>p.type!=='metallic'&&/metal|gold|silver|brass|bronze|copper|steel|chrome|\btin|iron|chain/i.test(p.name)).map(p=>`${p.code} ${p.name}`).sort();
  expect(sounding).toEqual(['70.857 Golden Olive','70.877 Gold Brown','70.883 Silver Grey','70.897 Bronze Green','70.948 Golden Yellow','72.007 Gold Yellow','72.036 Bronze Brown','72.102 Steel Grey','72.151 Heavy Gold Brown']);
 });
});
describe('mixing',()=>{
 it('finds a spectrum that shows as the colour asked for',()=>{
  const spectrum=reflectance([.5,.2,.1]);expect(spectrum.every(v=>v>0&&v<1)).toBe(true);
 });
 it('gives every paint back unchanged when it is alone',()=>{
  for(const p of paints){const out=mix([p.rgb],[1]);out.forEach((v,i)=>expect(Math.abs(v-p.rgb[i]),p.code).toBeLessThanOrEqual(1));}
 });
 it('makes green from blue and yellow, as paint does',()=>{
  const [r,g,b]=mix([fromHex('#1F4FA8'),fromHex('#F6D21A')],[1,1]);expect(g).toBeGreaterThan(r+20);expect(g).toBeGreaterThan(b);
 });
 it('makes a dark but not black grey from equal black and white',()=>{
  const out=mix([[0,0,0],[255,255,255]],[1,1]),L=labFromLinear(toLinear(out[0]),toLinear(out[1]),toLinear(out[2]))[0];expect(L).toBeGreaterThan(18);expect(L).toBeLessThan(55);
 });
});
describe('matching',()=>{
 const match=matcher(paints);
 it('finds a paint by its own colour and suggests it alone',()=>{
  const red=byCode('70.817')!,result=match(red.rgb,all);
  expect(result.single[0].difference).toBeLessThan(.01);expect(suggested(result)).toBe(result.single[0]);
 });
 it('gets closer with a mix when no single paint fits',()=>{
  const result=match([150,120,200],all);
  expect(result.two[0].difference).toBeLessThan(result.single[0].difference);expect(result.three[0].difference).toBeLessThan(result.single[0].difference);
 });
 it('lists several answers for each number of paints, best first and none repeated',()=>{
  const result=match([150,120,200],all);
  ([[result.single,6,1],[result.two,4,2],[result.three,4,3]] as const).forEach(([list,count,size])=>{
   expect(list).toHaveLength(count);expect(list.every(a=>a.parts.length===size)).toBe(true);
   expect(list.map(a=>a.difference)).toEqual(list.map(a=>a.difference).sort((a,b)=>a-b));
   expect(new Set(list.map(a=>a.parts.map(p=>p.paint.code).sort().join())).size).toBe(count);
  });
 });
 it('offers no mix that is not closer than the best single paint',()=>{
  const exact=match(byCode('70.817')!.rgb,all);expect([...exact.two,...exact.three]).toEqual([]);
  for(const pick of [[255,171,11],[255,181,6],[150,120,200],[40,40,45],[240,240,238],[193,60,47]] as RGB[]){
   const result=match(pick,all);
   for(const answer of [...result.two,...result.three])expect(answer.difference,pick.join()).toBeLessThan(result.single[0].difference);
  }
 });
 it('ranks a mix across ranges first only when it is clearly closer, if one range is preferred',()=>{
  for(const pick of [[255,181,6],[150,120,200],[90,140,60],[138,106,44]] as RGB[]){
   const plain=match(pick,all),preferred=match(pick,{...all,preferOneRange:true});
   for(const list of [preferred.two,preferred.three]){
    const ranks=list.map(a=>a.difference+(mixesRanges(a)?rangePenalty:0));expect(ranks,pick.join()).toEqual([...ranks].sort((a,b)=>a-b));
   }
   expect(preferred.two[0].difference).toBeGreaterThanOrEqual(plain.two[0].difference-1e-9);
   expect(preferred.two[0].difference).toBeLessThanOrEqual(plain.two[0].difference+rangePenalty);
  }
  const yellow=match([255,181,6],{...all,preferOneRange:true});
  expect(mixesRanges(match([255,181,6],all).two[0])).toBe(true);expect(yellow.two.some(a=>!mixesRanges(a))).toBe(true);
 });
 it('skips the mix search when only single paints are wanted',()=>{
  const result=match([150,120,200],{...all,most:1});
  expect(result.single).toHaveLength(6);expect([...result.two,...result.three]).toEqual([]);
  expect(result.single).toEqual(match([150,120,200],all).single);
 });
 it('keeps each search to one paint type',()=>{
  const normal=match(byCode('70.801')!.rgb,all);
  for(const answer of [...normal.single,...normal.two,...normal.three])for(const {paint} of answer.parts)expect(paint.type).toBe('normal');
  for(const [type,code] of [['metallic','70.801'],['clear','70.934']] as const){
   const result=match(byCode(code)!.rgb,{...all,type});
   expect(result.single[0].parts[0].paint.code).toBe(code);expect(result.single).toHaveLength(6);expect([...result.two,...result.three]).toEqual([]);
   for(const {parts} of result.single)expect(parts[0].paint.type).toBe(type);
  }
  expect(match([200,0,0],{...all,type:'clear',ranges:['Mecha Color']}).single).toEqual([]);
 });
 it('searches only the chosen ranges',()=>{
  const result=match([90,140,60],{...all,ranges:['Mecha Color']});
  for(const answer of [...result.single,...result.two,...result.three])for(const {paint} of answer.parts)expect(paint.range).toBe('Mecha Color');
  expect(match([1,2,3],{...all,ranges:[]})).toMatchObject({single:[],two:[],three:[]});
 });
});
describe('paint bucket',()=>{
 const match=matcher(paints);
 it('uses only owned paints, whatever the ticked ranges, to make one that is missing',()=>{
  const wanted=byCode('72.020')!,owned=['70.951','70.950','70.925','70.965','72.022','70.947'];
  const result=match(wanted.rgb,{...all,ranges:[],owned});
  for(const answer of [...result.single,...result.two,...result.three])for(const {paint} of answer.parts)expect(owned).toContain(paint.code);
  expect(result.two[0].difference).toBeLessThan(result.single[0].difference);
 });
 it('copes with an empty bucket and with a single paint',()=>{
  expect(match([10,20,30],{...all,owned:[]})).toMatchObject({single:[],two:[],three:[]});
  const one=match([10,20,30],{...all,owned:['70.951']});expect(one.single).toHaveLength(1);expect([...one.two,...one.three]).toEqual([]);
 });
 it('keeps the list between visits and shrugs off bad or refused storage',()=>{
  const held=new Map<string,string>(),store=()=>({getItem:(k:string)=>held.get(k)??null,setItem:(k:string,v:string)=>{held.set(k,v);}});
  expect(load(store)).toEqual({owned:[],only:false});
  expect(save(store,{owned:['70.951'],only:true})).toBe(true);expect(load(store)).toEqual({owned:['70.951'],only:true});
  for(const key of held.keys())held.set(key,'{not json');expect(load(store)).toEqual({owned:[],only:false});
  const refused=()=>{throw Error('denied');};expect(load(refused)).toEqual({owned:[],only:false});expect(save(refused,{owned:[],only:false})).toBe(false);
 });
});
describe('sampling',()=>{
 it('ignores a stray pixel',()=>{
  const data=new Uint8ClampedArray([200,10,10,255, 200,10,10,255, 0,0,0,255]);expect(median(data,3,1)).toEqual([200,10,10]);
 });
});
