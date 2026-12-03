import {fromHex,type RGB} from './color';

/** Each search is limited to one type. */
export type PaintType='normal'|'metallic'|'clear';
export interface Paint{name:string;code:string;range:string;rgb:RGB;type:PaintType;}
export const ranges=['Mecha Color','Model Color','Game Color'] as const;

/** "70.730 70.733-70.737" becomes the set of codes it names. */
function codes(list:string){
 const out=new Set<string>();
 for(const part of list.split(/\s+/)){
  const [from,to=from]=part.split('-'),[series,first]=from.split('.'),last=Number(to.split('.')[1]);
  for(let n=Number(first);n<=last;n++)out.add(`${series}.${String(n).padStart(3,'0')}`);
 }
 return out;
}

// The source table does not say what kind of paint each entry is, and many names do not either
// ("Brassy Brass" is metallic, 72.085 "Yellow" is an ink), so every special paint is listed here by code.

/** Transparent and clear paints. */
export const clears=codes('70.934-70.938 70.956');
/** Metallic paints. */
export const metallics=codes([
 '70.800-70.801 70.863-70.865 70.878 70.996-70.999', // Model Color
 '72.052-72.060',                                    // Game Color
 '69.058-69.068',                                    // Mecha Color
].join(' '));

/** Never offered: a screen colour cannot describe them. */
export const excluded:[string,Set<string>][]=[
 ['fluorescent',codes('70.730 70.733 70.735-70.737 72.103-72.104 72.156-72.161 69.054-69.057')],
 ['ink',codes('70.828 70.939 72.068 72.082-72.094')],
 ['glaze',codes('70.831-70.832 70.853-70.855')],
 ['wash',codes('73.208-73.209 69.505 69.507 69.515 69.518 69.521-69.522')],
 ['effect',codes('70.834 72.130-72.136 69.813-69.814 69.817-69.818 69.821')],
 ['varnish',codes('69.701-69.703')],
 ['primer',codes('70.640-70.644')],
];

/** Screen colours that replace the table's where a real bottle showed it to be off. Estimates, not measurements. */
export const corrections:Record<string,string>={
 // Royal Blue: the table has #1A427D, much duller than paint from the bottle (judged from a photo of a dab, 2026-12-03).
 '70.809':'#19408D',
};

/** Reads the Markdown table of the miniature-paints project, keeping the normal, metallic and clear paints of the three ranges. */
export function parsePaints(table:string):Paint[]{
 const out:Paint[]=[];
 for(const line of table.split('\n')){
  const cells=line.split('|').map(c=>c.trim()),code=cells[2];
  const hex=/`(#[0-9a-f]{6})`/i.exec(cells[7]??'')?.[1];
  if(!hex||!(ranges as readonly string[]).includes(cells[3])||excluded.some(([,set])=>set.has(code)))continue;
  out.push({name:cells[1],code,range:cells[3],rgb:fromHex(corrections[code]??hex),type:metallics.has(code)?'metallic':clears.has(code)?'clear':'normal'});
 }
 return out;
}
