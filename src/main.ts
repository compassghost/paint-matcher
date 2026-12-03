/// <reference types="vite/client" />
import MatchWorker from './worker?worker&inline';
import type {Job,Reply} from './worker';
import {inkOn,toHex,type RGB} from './color';
import {closeness,mixesRanges,suggested,type Answer,type Result} from './match';
import type {PaintType} from './paints';
import {median} from './sample';
import {bucketView} from './bucket-view';
import {mostPaints} from './release';

const get=<T extends Element=HTMLInputElement>(s:string)=>document.querySelector<T>(s)!;
const stage=get<HTMLElement>('#stage'),canvas=get<HTMLCanvasElement>('#picture'),marker=get<HTMLElement>('#marker'),empty=get<HTMLElement>('#empty');
const status=get<HTMLElement>('#status'),file=get('#file'),size=get<HTMLSelectElement>('#size'),type=get<HTMLSelectElement>('#type'),favour=get('#favour'),oneRange=get('#one-range');
const tabs=[...document.querySelectorAll<HTMLButtonElement>('#tabs button')];
const loupe=get<HTMLCanvasElement>('#loupe'),picked=get<HTMLElement>('#picked'),answers=get<HTMLElement>('#answers');
const boxes=[...document.querySelectorAll<HTMLInputElement>('input[name=range]')];

get<HTMLElement>('#unbuilt').remove();
const mixing=mostPaints>1;
// The page starts with the mixing controls hidden.
if(mixing){get<HTMLElement>('#tabs').hidden=false;get<HTMLElement>('#one-range-label').hidden=false;answers.setAttribute('role','tabpanel');}
let point:{x:number;y:number}|undefined,revision=0,working=false,next:Job|undefined;
/** Text appears here only when something has gone wrong. */
const say=(message:string)=>{status.textContent=message;};
const context=()=>canvas.getContext('2d',{willReadFrequently:true})!;
const busy=(on:boolean)=>answers.setAttribute('aria-busy',String(on));

function element(tag:string,text='',className=''){const e=document.createElement(tag);e.textContent=text;if(className)e.className=className;return e;}
function swatch(rgb:RGB){const e=element('span','','swatch');e.style.background=toHex(rgb);e.title=toHex(rgb);return e;}

function card(title:string,answer:Answer,best:boolean){
 const box=element('article','','card'+(best?' best':''));
 const head=element('header');head.append(element('h3',title),element('span',best?'Suggested':'','badge'));
 const alone=answer.parts.length===1;
 const compare=element('div','','compare');const from=swatch(current!),to=swatch(answer.rgb);from.title='Your pick '+from.title;to.title=(alone?'Paint ':'Predicted mix ')+to.title;compare.append(from,to);
 // How close it is stays available on hover without taking a row.
 compare.title=`${closeness(answer.difference)} (difference ${answer.difference.toFixed(1)})`;
 box.append(head,compare);
 if(alone){
  // A single paint is named on its own color.
  const {paint}=answer.parts[0];to.classList.add('named');to.style.color=inkOn(paint.rgb);
  to.append(element('b',paint.name),element('small',`${paint.code} · ${paint.range}`));
 }else{
  const list=element('ul');
  for(const {paint,parts} of answer.parts){
   const item=element('li'),text=element('span');
   text.append(element('b',`${parts} ${parts===1?'part':'parts'} · ${paint.name}`),element('small',`${paint.code} · ${paint.range}`));
   item.append(swatch(paint.rgb),text);list.append(item);
  }
  box.append(list);
 }
 if(mixesRanges(answer))box.append(element('p','Mixes two ranges, which may need different thinning.','note ranges'));
 return box;
}

const unmixed=(what:string)=>mixing?` ${what} are not mixed here.`:'';
const warnings:Record<PaintType,string>={
 normal:'',
 metallic:'A screen color cannot show metallic paint, and some listed colors are far paler than the real thing. Check a real swatch.'+unmixed('Metallics'),
 clear:'Clear paint takes on the color underneath, so its look depends on your base coat and the number of coats.'+unmixed('Clears'),
};
const kinds:Record<PaintType,string>={normal:'normal',metallic:'metallic',clear:'clear'};
let current:RGB|undefined,shownTarget:RGB|undefined;
/** The chosen number of paints, and the last answers, so changing tabs needs no new search. */
let view=1,latest:Result|undefined;
const titles=['Single paint','Mix of two','Mix of three'];
function render(){
 const mixable=mixing&&type.value==='normal',shown=mixable?view:1;
 // Nothing is suggested when even the closest answer is far off.
 const nearest=latest&&suggested(latest),best=nearest&&nearest.difference<14?nearest:undefined;
 tabs.forEach((tab,i)=>{const chosen=i+1===shown;tab.disabled=!mixable&&i>0;tab.setAttribute('aria-selected',String(chosen));tab.tabIndex=chosen?0:-1;
  const holds=mixable&&!!best&&best.parts.length===i+1;tab.classList.toggle('holds',holds);tab.title=holds?'Holds the suggested answer':'';});
 if(mixing)answers.setAttribute('aria-labelledby','tab-'+shown);
 if(!latest)return;
 if(!latest.single.length){
  const why=bucket.only?`You have no ${kinds[latest.type]} paints ticked. Open My paints, or untick "Only use my paints".`:boxes.some(b=>b.checked)?'The ticked ranges have no paints of this type.':'No paints to search. Tick at least one range.';
  answers.replaceChildren(element('p',why,'note'));return;
 }
 const list=[latest.single,latest.two,latest.three][shown-1],cards:HTMLElement[]=[];
 const warning=warnings[latest.type];if(warning)cards.push(element('p',warning,'note'));
 list.forEach((a,i)=>cards.push(card(mixing?`${titles[shown-1]} · option ${i+1}`:`Option ${i+1}`,a,a===best)));
 if(!list.length){const one=latest.single[0];cards.push(element('p',`No mix of ${shown===2?'two':'three'} paints found that beats the closest single paint, ${one.parts[0].paint.name} (difference ${one.difference.toFixed(1)}). See the 1 paint tab.`,'note'));}
 answers.replaceChildren(...cards);
}
function choose(paints:number){view=paints;render();get<HTMLElement>('#results').scrollTop=0;}
tabs.forEach((tab,i)=>{
 tab.onclick=()=>choose(i+1);
 tab.onkeydown=e=>{const step={ArrowLeft:-1,ArrowRight:1}[e.key];if(!step||type.value!=='normal')return;e.preventDefault();const next=(i+step+tabs.length)%tabs.length;choose(next+1);tabs[next].focus();};
});

const worker=new MatchWorker();
function send(){
 if(working||!next)return;
 working=true;shownTarget=next.target;worker.postMessage(next);next=undefined;
}
worker.onerror=()=>{working=false;busy(false);say('Matching failed in this browser.');};
worker.onmessage=({data}:MessageEvent<Reply>)=>{
 if('paints' in data){bucket.fill(data.paints);return;}
 working=false;
 // A newer pick replaces this answer.
 if(data.id===revision){busy(false);if('error' in data)say(data.error);else{current=shownTarget;latest=data.result;render();}}
 send();
};

function ask(target:RGB){
 busy(true);say('');
 next={id:++revision,target,options:{ranges:boxes.filter(b=>b.checked).map(b=>b.value),type:type.value as PaintType,favourHue:favour.checked,preferOneRange:oneRange.checked,owned:bucket.only?bucket.owned():undefined,most:mostPaints}};send();
}

/** `colour` is what the panel shows; `kept` is the clicked color it returns to when the pointer leaves the picture. */
let colour:RGB|undefined,kept:RGB|undefined,resting:ReturnType<typeof setTimeout>|undefined;
function sample(x:number,y:number):RGB{
 const n=Number(size.value),half=n>>1,left=Math.max(0,x-half),top=Math.max(0,y-half),w=Math.min(canvas.width,x+half+1)-left,h=Math.min(canvas.height,y+half+1)-top;
 return median(context().getImageData(left,top,w,h).data,w,h);
}
/** Where the picture really sits inside its element, which letterboxes it. */
function placed(){
 const box=canvas.getBoundingClientRect(),scale=Math.min(box.width/canvas.width,box.height/canvas.height);
 return {scale,left:box.left+(box.width-canvas.width*scale)/2,top:box.top+(box.height-canvas.height*scale)/2};
}
function under(e:PointerEvent){
 const p=placed(),x=Math.floor((e.clientX-p.left)/p.scale),y=Math.floor((e.clientY-p.top)/p.scale);
 return x>=0&&y>=0&&x<canvas.width&&y<canvas.height?{x,y}:undefined;
}
function magnify(x:number,y:number){
 const view=loupe.getContext('2d')!,n=11;view.imageSmoothingEnabled=false;view.clearRect(0,0,loupe.width,loupe.height);
 view.drawImage(canvas,x-(n>>1),y-(n>>1),n,n,0,0,loupe.width,loupe.height);
 const cell=loupe.width/n,s=Number(size.value),from=((n-s)/2)*cell;view.lineWidth=1;view.strokeStyle='#000';view.strokeRect(from-.5,from-.5,s*cell+1,s*cell+1);view.strokeStyle='#fff';view.strokeRect(from+.5,from+.5,s*cell-1,s*cell-1);
}
function mark(){
 marker.hidden=!point;if(!point)return;
 const p=placed(),s=stage.getBoundingClientRect();
 marker.style.left=`${p.left-s.left-stage.clientLeft+(point.x+.5)*p.scale}px`;marker.style.top=`${p.top-s.top-stage.clientTop+(point.y+.5)*p.scale}px`;
}
/** Puts a color in the panel; one already there is not searched for again. */
function show(rgb:RGB){
 if(colour&&colour.join()===rgb.join())return;
 colour=rgb;picked.hidden=false;picked.replaceChildren(swatch(rgb),element('span',`${toHex(rgb)} · RGB ${rgb.join(', ')}`));
 ask(rgb);
}
function pick(x:number,y:number){
 clearTimeout(resting);point={x,y};kept=sample(x,y);mark();magnify(x,y);show(kept);
}
function leave(){
 clearTimeout(resting);if(point)magnify(point.x,point.y);if(kept)show(kept);
}

canvas.addEventListener('pointermove',e=>{
 const at=under(e);if(!at){leave();return;}
 magnify(at.x,at.y);if(e.pointerType==='touch')return;
 // Searching waits for the pointer to settle, so crossing the picture on the way elsewhere changes nothing.
 clearTimeout(resting);resting=setTimeout(()=>show(sample(at.x,at.y)),120);
});
canvas.addEventListener('pointerleave',leave);
canvas.addEventListener('pointerup',e=>{const at=under(e);if(at&&e.button===0){canvas.focus({preventScroll:true});pick(at.x,at.y);}});
canvas.addEventListener('keydown',e=>{
 const move={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!move)return;
 e.preventDefault();const step=e.shiftKey?10:1,from=point??{x:canvas.width>>1,y:canvas.height>>1};
 pick(Math.min(canvas.width-1,Math.max(0,from.x+move[0]*step)),Math.min(canvas.height-1,Math.max(0,from.y+move[1]*step)));
});
new ResizeObserver(mark).observe(stage);

async function open(blob:Blob){
 try{
  if(blob.size>40*1024*1024)throw Error('Choose a picture smaller than 40 MB.');
  const picture=await createImageBitmap(blob);
  if(picture.width*picture.height>64_000_000){picture.close();throw Error('Choose a picture under 64 megapixels.');}
  canvas.width=picture.width;canvas.height=picture.height;
  const c=context();c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.drawImage(picture,0,0);picture.close();
  clearTimeout(resting);canvas.hidden=false;empty.hidden=true;point=colour=kept=undefined;revision++;next=undefined;busy(false);say('');
  marker.hidden=true;picked.hidden=true;loupe.getContext('2d')!.clearRect(0,0,loupe.width,loupe.height);
  latest=undefined;render();answers.replaceChildren(element('p','Point at a color in the picture. Click to keep it.','note'));
 }catch(e){say(e instanceof DOMException?'That file could not be read as a picture.':(e as Error).message);}
}

get<HTMLButtonElement>('#choose').onclick=()=>file.click();
file.onchange=()=>{const f=file.files?.[0];if(f)void open(f);file.value='';};
const noPicture='No picture on the clipboard.';
const isPicture=(type:string)=>type.startsWith('image/');
addEventListener('paste',e=>{
 const data=e.clipboardData;if(!data||bucket.isOpen)return;
 // Some sources list a copied image only among the items, not the files.
 const found=[...data.files].find(f=>isPicture(f.type))??[...data.items].find(i=>i.kind==='file'&&isPicture(i.type))?.getAsFile();
 if(found){e.preventDefault();void open(found);}
 else say(noPicture);
});
get<HTMLButtonElement>('#paste').onclick=async()=>{
 if(!navigator.clipboard?.read){say('Press Ctrl+V to paste in this browser.');return;}
 try{
  for(const item of await navigator.clipboard.read()){const type=item.types.find(isPicture);if(type){await open(await item.getType(type));return;}}
  say(noPicture);
 }catch{say('The browser did not allow clipboard access. Press Ctrl+V.');}
};
addEventListener('dragover',e=>{e.preventDefault();stage.classList.add('over');});
addEventListener('dragleave',e=>{if(!e.relatedTarget)stage.classList.remove('over');});
addEventListener('drop',e=>{e.preventDefault();stage.classList.remove('over');const f=e.dataTransfer?.files[0];if(f)void open(f);else say('That drag carried a link, not a picture file.');});

size.onchange=()=>{if(point)pick(point.x,point.y);};
const again=()=>{if(colour)ask(colour);};
for(const input of [...boxes,favour,oneRange])input.onchange=again;
/** Only normal paints are mixed, so the mix tabs rest for the other types. */
type.onchange=()=>{latest=undefined;answers.replaceChildren();render();again();};

const rangeSet=get<HTMLFieldSetElement>('#ranges');
/** The paint ranges do not apply while only owned paints are used. */
const bucket=bucketView(()=>{rangeSet.disabled=bucket.only;again();});
rangeSet.disabled=bucket.only;
