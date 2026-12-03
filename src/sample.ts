import type {RGB} from './color';

/** The middle value of each channel over a square of pixels, so grain and a stray line pixel do not sway the pick. */
export function median(data:Uint8ClampedArray,width:number,height:number):RGB{
 const out:number[]=[];
 for(let c=0;c<3;c++){
  const values=new Array<number>(width*height);for(let i=0;i<values.length;i++)values[i]=data[i*4+c];
  values.sort((a,b)=>a-b);const half=values.length>>1;
  out.push(values.length%2?values[half]:Math.round((values[half-1]+values[half])/2));
 }
 return out as RGB;
}
