/// <reference types="vite/client" />
import {describe,it,expect} from 'vitest';
import table from '../data/Vallejo.md?raw';
import {deltaE,fromHex,labFromLinear,labFromRgb,toLinear,toSrgb,type RGB} from '../src/color';
import {absorption,mixInto,reflectance} from '../src/mix';
import {excluded,metallics,parsePaints,ranges} from '../src/paints';
import {matcher,suggested} from '../src/match';
import {median} from '../src/sample';

const paints=parsePaints(table),byCode=(code:string)=>paints.find(p=>p.code===code);
const mix=(colours:RGB[],parts:number[])=>mixInto([0,0,0],colours.map(absorption),parts).map(toSrgb) as RGB;
const all={ranges:[...ranges],metallics:false,favourHue:false};

describe('colour difference',()=>{
 it('matches a published CIEDE2000 example',()=>{expect(deltaE([50,2.6772,-79.7751],[50,0,-82.7485])).toBeCloseTo(2.0425,3);});
 it('is zero for the same colour and smaller for lightness when hue is favoured',()=>{
  const red=labFromRgb([200,30,30]),dark=labFromRgb([130,15,15]);
  expect(deltaE(red,red)).toBe(0);expect(deltaE(red,dark,4)).toBeLessThan(deltaE(red,dark)/1.8);
 });
});
describe('paint list',()=>{
 it('holds only the three ranges, with unique codes',()=>{
  expect(new Set(paints.map(p=>p.range))).toEqual(new Set(ranges));expect(new Set(paints.map(p=>p.code)).size).toBe(paints.length);expect(paints.length).toBeGreaterThan(300);
 });
 it('names only codes that are in the table',()=>{
  for(const set of [metallics,...excluded.map(e=>e[1])])for(const code of set)expect(table,code).toContain(`|${code}|`);
 });
 it('leaves out inks, washes, clear, transparent, fluorescent and effect paints, named or not',()=>{
  for(const code of ['72.085','72.094','72.082','70.956','70.934','72.103','70.730','69.055','69.518','73.208','70.831','72.132','69.813','69.701','70.640'])expect(byCode(code),code).toBeUndefined();
  expect(paints.filter(p=>/\b(wash|ink|glaze|transparent|clear|fluorescent|varnish)\b/i.test(p.name))).toEqual([]);
 });
 it('marks metallics, including ones whose name does not say so',()=>{
  for(const code of ['72.058','72.060','72.053','70.801','70.800','69.066','69.068'])expect(byCode(code)?.metallic,code).toBe(true);
 });
 it('keeps solid colours whose names only sound metallic',()=>{
  const sounding=paints.filter(p=>!p.metallic&&/metal|gold|silver|brass|bronze|copper|steel|chrome|\btin|iron|chain/i.test(p.name)).map(p=>`${p.code} ${p.name}`).sort();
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
  expect(result.single[0].difference).toBeLessThan(.01);expect(suggested(result)).toBe(result.single[0]);expect(result.metallic).toEqual([]);
 });
 it('gets closer with a mix when no single paint fits',()=>{
  const result=match([150,120,200],all);
  expect(result.two!.difference).toBeLessThan(result.single[0].difference);expect(result.three!.difference).toBeLessThan(result.single[0].difference);
  expect(result.two!.parts).toHaveLength(2);expect(result.three!.parts).toHaveLength(3);
 });
 it('never mixes metallics and lists them only on request',()=>{
  const brass=byCode('70.801')!,result=match(brass.rgb,{...all,metallics:true});
  expect(result.metallic[0].parts[0].paint.code).toBe('70.801');
  for(const answer of [...result.single,result.two!,result.three!])for(const {paint} of answer.parts)expect(paint.metallic).toBe(false);
 });
 it('searches only the chosen ranges',()=>{
  const result=match([90,140,60],{...all,ranges:['Mecha Color']});
  for(const answer of [...result.single,result.two!,result.three!])for(const {paint} of answer.parts)expect(paint.range).toBe('Mecha Color');
  expect(match([1,2,3],{...all,ranges:[]})).toMatchObject({single:[],two:undefined,three:undefined});
 });
});
describe('sampling',()=>{
 it('ignores a stray pixel',()=>{
  const data=new Uint8ClampedArray([200,10,10,255, 200,10,10,255, 0,0,0,255]);expect(median(data,3,1)).toEqual([200,10,10]);
 });
});
