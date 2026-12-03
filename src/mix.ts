/**
 * Predicts what mixed paint looks like. Averaging screen colours gets this wrong (blue and yellow come out grey), so
 * each colour is turned into a smooth reflectance spectrum and the spectra are mixed with Kubelka-Munk theory.
 */
import {toLinear,type RGB} from './color';

export const bands=18;
const wavelength=(i:number)=>385+20*i;
// Analytic fit of the CIE 1931 colour matching functions (Wyman, Sloan and Shirley, 2013).
const lobe=(l:number,mean:number,low:number,high:number)=>Math.exp(-.5*((l-mean)/(l<mean?low:high))**2);
const cmf=(l:number)=>[
 1.056*lobe(l,599.8,37.9,31)+.362*lobe(l,442,16,26.7)-.065*lobe(l,501.1,20.4,26.2),
 .821*lobe(l,568.8,46.9,40.5)+.286*lobe(l,530.9,16.3,31.1),
 1.217*lobe(l,437,11.8,36)+.681*lobe(l,459,26,13.8),
];
/** Rows turn a spectrum into linear sRGB. Each row is scaled so a flat spectrum of 1 is exactly white. */
const toRgb:Float64Array[]=(()=>{
 const xyz=[0,1,2].map(k=>Array.from({length:bands},(_,i)=>cmf(wavelength(i))[k]));
 const white=[.95047,1,1.08883];
 xyz.forEach((row,k)=>{const sum=row.reduce((a,b)=>a+b);row.forEach((v,i)=>row[i]=v*white[k]/sum);});
 const matrix=[[3.2404542,-1.5371385,-.4985314],[-.969266,1.8760108,.041556],[.0556434,-.2040259,1.0572252]];
 return matrix.map(m=>{const row=Float64Array.from({length:bands},(_,i)=>m[0]*xyz[0][i]+m[1]*xyz[1][i]+m[2]*xyz[2][i]);const sum=row.reduce((a,b)=>a+b);return row.map(v=>v/sum);});
})();

// Real paint never reflects nothing or everything. Without this, a touch of black would swallow any mix.
const low=.04,high=.97;

function solve(a:Float64Array[],b:Float64Array){
 const n=b.length;
 for(let c=0;c<n;c++){
  let p=c;for(let r=c+1;r<n;r++)if(Math.abs(a[r][c])>Math.abs(a[p][c]))p=r;
  [a[c],a[p]]=[a[p],a[c]];[b[c],b[p]]=[b[p],b[c]];
  if(Math.abs(a[c][c])<1e-14)throw Error('Singular system');
  for(let r=c+1;r<n;r++){const k=a[r][c]/a[c][c];if(!k)continue;for(let j=c;j<n;j++)a[r][j]-=k*a[c][j];b[r]-=k*b[c];}
 }
 for(let c=n-1;c>=0;c--){let v=b[c];for(let j=c+1;j<n;j++)v-=a[c][j]*b[j];b[c]=v/a[c][c];}
 return b;
}

/**
 * The smoothest spectrum, between 0 and 1 at every wavelength, that shows as this linear colour
 * (S. A. Burns, "least hyperbolic tangent slope squared").
 */
export function reflectance(linear:number[]):Float64Array{
 const z=new Float64Array(bands),multiplier=[0,0,0],size=bands+3;
 const stiffness=(i:number,j:number)=>i===j?(i===0||i===bands-1?2:4):Math.abs(i-j)===1?-2:0;
 for(let step=0;step<200;step++){
  const value=new Float64Array(bands),slope=new Float64Array(bands),curve=new Float64Array(bands),pull=new Float64Array(bands);
  for(let i=0;i<bands;i++){const t=Math.tanh(z[i]),s=(1-t*t)/2;value[i]=(t+1)/2;slope[i]=s;curve[i]=-2*s*t;pull[i]=toRgb[0][i]*multiplier[0]+toRgb[1][i]*multiplier[1]+toRgb[2][i]*multiplier[2];}
  const residual=new Float64Array(size),jacobian=Array.from({length:size},()=>new Float64Array(size));
  for(let i=0;i<bands;i++){
   for(let j=Math.max(0,i-1);j<=Math.min(bands-1,i+1);j++){residual[i]+=stiffness(i,j)*z[j];jacobian[i][j]=stiffness(i,j);}
   residual[i]+=slope[i]*pull[i];jacobian[i][i]+=curve[i]*pull[i];
   for(let k=0;k<3;k++){jacobian[i][bands+k]=jacobian[bands+k][i]=slope[i]*toRgb[k][i];residual[bands+k]+=toRgb[k][i]*value[i];}
  }
  for(let k=0;k<3;k++)residual[bands+k]-=linear[k];
  if(residual.every(v=>Math.abs(v)<1e-8))return value;
  const move=solve(jacobian,residual.map(v=>-v));
  // Long steps can overshoot where tanh flattens out.
  let longest=0;for(let i=0;i<bands;i++)longest=Math.max(longest,Math.abs(move[i]));
  const scale=longest>.5?.5/longest:1;
  for(let i=0;i<bands;i++)z[i]+=scale*move[i];
  for(let k=0;k<3;k++)multiplier[k]+=scale*move[bands+k];
 }
 throw Error('No spectrum found for '+linear.join(','));
}

/** A paint's absorption over scattering (K/S) at each wavelength: the quantity that adds up when paints are mixed. */
export function absorption(rgb:RGB):Float64Array{
 return reflectance(rgb.map(v=>low+(high-low)*toLinear(v))).map(r=>(1-r)**2/(2*r));
}

/** The linear sRGB colour of paints mixed in the given parts, written into `out`. */
export function mixInto(out:number[],paints:Float64Array[],parts:number[]){
 let total=0;for(const p of parts)total+=p;
 let r=0,g=0,b=0;
 for(let i=0;i<bands;i++){
  let k=0;for(let n=0;n<paints.length;n++)k+=parts[n]*paints[n][i];k/=total;
  const value=1+k-Math.sqrt(k*k+2*k);
  r+=toRgb[0][i]*value;g+=toRgb[1][i]*value;b+=toRgb[2][i]*value;
 }
 out[0]=(r-low)/(high-low);out[1]=(g-low)/(high-low);out[2]=(b-low)/(high-low);
 return out;
}
