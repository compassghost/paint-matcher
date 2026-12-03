/** Screen colour arithmetic: sRGB, CIELAB and the CIEDE2000 colour difference. */
export type RGB=[number,number,number];
export type Lab=[number,number,number];

export const toLinear=(v:number)=>{const c=v/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;};
export const toSrgb=(v:number)=>{const c=Math.min(1,Math.max(0,v));return Math.round(255*(c<=.0031308?c*12.92:1.055*c**(1/2.4)-.055));};
export const toHex=(rgb:RGB)=>'#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
export function fromHex(hex:string):RGB{const m=/^#([0-9a-f]{6})$/i.exec(hex);if(!m)throw Error('Not a colour: '+hex);const n=parseInt(m[1],16);return [n>>16,n>>8&255,n&255];}

/** Black or white, whichever reads better as text on this color. */
export const inkOn=([r,g,b]:RGB)=>.2126*toLinear(r)+.7152*toLinear(g)+.0722*toLinear(b)>.179?'#000':'#fff';

const f=(t:number)=>t>216/24389?Math.cbrt(t):(24389/27*t+16)/116;
export function labFromLinear(r:number,g:number,b:number):Lab{
 const x=f((.4124564*r+.3575761*g+.1804375*b)/.95047),y=f(.2126729*r+.7151522*g+.072175*b),z=f((.0193339*r+.119192*g+.9503041*b)/1.08883);
 return [116*y-16,500*(x-y),200*(y-z)];
}
export const labFromRgb=(rgb:RGB)=>labFromLinear(toLinear(rgb[0]),toLinear(rgb[1]),toLinear(rgb[2]));

/**
 * CIEDE2000 forgives a lot of lost vividness in strong colours, so a duller paint can rank first. For matching, a
 * difference in vividness counts for more the stronger the picked colour is: unchanged for grey, double from 60 up.
 */
export const vividWeight=(target:Lab)=>1/(1+Math.min(1,Math.hypot(target[1],target[2])/60));

/** CIEDE2000. A larger kL makes differences in lightness count for less; a smaller kC makes vividness count for more. */
export function deltaE(a:Lab,b:Lab,kL=1,kC=1):number{
 const rad=Math.PI/180,pow7=(v:number)=>v**7/(v**7+25**7);
 const cMean=(Math.hypot(a[1],a[2])+Math.hypot(b[1],b[2]))/2,g=.5*(1-Math.sqrt(pow7(cMean)));
 const a1=(1+g)*a[1],a2=(1+g)*b[1],c1=Math.hypot(a1,a[2]),c2=Math.hypot(a2,b[2]);
 const hue=(x:number,y:number)=>x===0&&y===0?0:(Math.atan2(y,x)/rad+360)%360;
 const h1=hue(a1,a[2]),h2=hue(a2,b[2]);
 let dh=0,hMean=h1+h2;
 if(c1*c2!==0){
  dh=h2-h1;if(dh>180)dh-=360;else if(dh<-180)dh+=360;
  if(Math.abs(h1-h2)<=180)hMean/=2;else hMean=(hMean+(hMean<360?360:-360))/2;
 }
 const dL=b[0]-a[0],dC=c2-c1,dH=2*Math.sqrt(c1*c2)*Math.sin(dh*rad/2),lMean=(a[0]+b[0])/2,cp=(c1+c2)/2;
 const t=1-.17*Math.cos((hMean-30)*rad)+.24*Math.cos(2*hMean*rad)+.32*Math.cos((3*hMean+6)*rad)-.2*Math.cos((4*hMean-63)*rad);
 const sL=1+.015*(lMean-50)**2/Math.sqrt(20+(lMean-50)**2),sC=1+.045*cp,sH=1+.015*cp*t;
 const rT=-2*Math.sqrt(pow7(cp))*Math.sin(60*Math.exp(-(((hMean-275)/25)**2))*rad);
 const chroma=dC/(kC*sC);
 return Math.sqrt((dL/(kL*sL))**2+chroma**2+(dH/sH)**2+rT*chroma*(dH/sH));
}
