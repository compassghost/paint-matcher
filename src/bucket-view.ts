/** The "My paints" window: tick what you own, or ask how to make any paint in the list. */
import {toHex} from './color';
import {load,save} from './bucket';
import {ranges,type Paint,type PaintType} from './paints';

const typeName:Record<PaintType,string>={normal:'',metallic:'metallic',clear:'clear'};

export function bucketView(changed:()=>void,make:(paint:Paint)=>void){
 const get=<T extends Element=HTMLInputElement>(s:string)=>document.querySelector<T>(s)!;
 const dialog=get<HTMLDialogElement>('#bucket'),list=get<HTMLElement>('#list'),find=get('#find'),only=get('#owned-only'),open=get<HTMLButtonElement>('#mine'),problem=get<HTMLElement>('#unsaved');
 const store=()=>window.localStorage,saved=load(store),owned=new Set(saved.owned);
 const rows:{row:HTMLElement;text:string;box:HTMLInputElement}[]=[];
 only.checked=saved.only;
 function count(){open.textContent=`My paints (${owned.size})`;get<HTMLElement>('#count').textContent=`${owned.size} owned`;}
 function keep(){count();problem.hidden=save(store,{owned:[...owned],only:only.checked});}
 function filter(){
  const words=find.value.toLowerCase().split(/\s+/).filter(Boolean),mine=get('#mine-only').checked;
  for(const {row,text,box} of rows)row.hidden=!words.every(w=>text.includes(w))||(mine&&!box.checked);
  for(const group of list.querySelectorAll<HTMLElement>('section'))group.hidden=!group.querySelector('.paint:not([hidden])');
 }
 function fill(paints:Paint[]){
  list.replaceChildren(...ranges.map(range=>{
   const group=document.createElement('section'),title=document.createElement('h3');title.textContent=range;group.append(title);
   for(const paint of paints.filter(p=>p.range===range).sort((a,b)=>a.name.localeCompare(b.name))){
    const row=document.createElement('div'),label=document.createElement('label'),box=document.createElement('input'),chip=document.createElement('span'),name=document.createElement('span'),button=document.createElement('button');
    row.className='paint';box.type='checkbox';box.value=paint.code;box.checked=owned.has(paint.code);
    chip.className='swatch';chip.style.background=toHex(paint.rgb);
    name.textContent=[paint.name,paint.code,typeName[paint.type]].filter(Boolean).join(' · ');
    box.onchange=()=>{if(box.checked)owned.add(paint.code);else owned.delete(paint.code);keep();changed();};
    button.type='button';button.textContent='Make it';button.title=`Find how to make ${paint.name} from your paints`;
    button.onclick=()=>{dialog.close();only.checked=true;keep();make(paint);};
    label.append(box,chip,name);row.append(label,button);group.append(row);
    rows.push({row,text:`${paint.name} ${paint.code} ${range} ${typeName[paint.type]}`.toLowerCase(),box});
   }
   return group;
  }));
  count();
 }
 open.onclick=()=>{filter();dialog.showModal();find.focus();};
 get<HTMLButtonElement>('#done').onclick=()=>dialog.close();
 get<HTMLButtonElement>('#clear').onclick=()=>{
  if(!owned.size||!confirm(`Untick all ${owned.size} paints?`))return;
  owned.clear();for(const {box} of rows)box.checked=false;keep();filter();changed();
 };
 find.oninput=filter;get('#mine-only').onchange=filter;
 only.onchange=()=>{keep();changed();};
 count();
 return {fill,get isOpen(){return dialog.open;},get only(){return only.checked;},owned:()=>[...owned]};
}
