// Drives the built single-file site in a hidden window.
const {_electron:electron}=require('@playwright/test');const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const root=path.resolve(__dirname,'..'),out=path.join(root,'test-results');await fs.mkdir(out,{recursive:true});
 const env={...process.env,CUDA_VISIBLE_DEVICES:''};delete env.ELECTRON_RUN_AS_NODE;
 const app=await electron.launch({args:[path.join(__dirname,'test-main.cjs')],env});const page=await app.firstWindow();const errors=[],requests=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))requests.push(r.url());});
 const settled=()=>page.waitForFunction(()=>document.querySelector('#answers').getAttribute('aria-busy')==='false'&&document.querySelector('#answers').childElementCount>0,null,{timeout:90000,polling:100});
 const cards=()=>page.locator('.card').allInnerTexts();
 try{
  await page.goto(pathToFileURL(path.join(root,'docs','index.html')).href);
  // Start with an empty paint bucket, whatever an earlier run left behind.
  await page.evaluate(()=>localStorage.clear());await page.reload();
  assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(w=>w.isVisible())),false);
  assert.equal(await page.title(),'Paint Matcher');assert.equal(await page.locator('#unbuilt').count(),0);
  assert.equal(await page.locator('#verify').isVisible(),true);assert.match(await page.locator('#verify').innerText(),/swatches, not the actual paints[\s\S]*before finalizing/);
  // Four flat patches, pasted as the user would paste a picture. The real clipboard is not touched.
  await page.evaluate(()=>{const c=document.createElement('canvas');c.width=400;c.height=240;const x=c.getContext('2d');['#2f5fb0','#9678c8','#c23d2e','#8a6a2c'].forEach((fill,i)=>{x.fillStyle=fill;x.fillRect(i*100,0,100,240);});return new Promise(done=>c.toBlob(blob=>{const t=new DataTransfer();t.items.add(new File([blob],'image.png',{type:'image/png'}));dispatchEvent(new ClipboardEvent('paste',{clipboardData:t,cancelable:true}));done();},'image/png'));});
  await page.waitForFunction(()=>!document.querySelector('#picture').hidden&&document.querySelector('#picture').width===400);
  const clickPatch=async i=>{const p=await page.evaluate(i=>{const c=document.querySelector('#picture'),b=c.getBoundingClientRect(),s=Math.min(b.width/c.width,b.height/c.height);return {x:b.left+(b.width-c.width*s)/2+(i*100+50)*s,y:b.top+(b.height-c.height*s)/2+120*s};},i);await page.mouse.click(p.x,p.y);return p;};
  // Pointing is enough: no click needed.
  const patch=i=>page.evaluate(i=>{const c=document.querySelector('#picture'),b=c.getBoundingClientRect(),s=Math.min(b.width/c.width,b.height/c.height);return {x:b.left+(b.width-c.width*s)/2+(i*100+50)*s,y:b.top+(b.height-c.height*s)/2+120*s};},i);
  const shows=hex=>page.waitForFunction(h=>document.querySelector('#picked').innerText.includes(h),hex);
  const hover=async i=>{const p=await patch(i);await page.mouse.move(p.x,p.y,{steps:3});};
  await hover(0);await shows('#2F5FB0');await settled();assert.equal(await page.locator('.card').count(),6);assert.equal(await page.locator('#marker').isVisible(),false);
  await hover(3);await shows('#8A6A2C');await settled();
  // A click keeps a color: the panel returns to it when the pointer leaves the picture.
  await clickPatch(2);await shows('#C23D2E');await hover(0);await shows('#2F5FB0');await page.mouse.move(40,500);await shows('#C23D2E');await settled();
  let start=Date.now();const at=await clickPatch(1);await shows('#9678C8');await settled();console.log(`first match: ${((Date.now()-start)/1000).toFixed(1)} s`);
  assert.match(await page.locator('#picked').innerText(),/#9678C8/);
  const m=await page.locator('#marker').boundingBox();assert.ok(Math.abs(m.x+m.width/2-at.x)<2&&Math.abs(m.y+m.height/2-at.y)<2,'marker sits on the pick');
  // The tabs on the right choose how many paints; switching them needs no new search.
  const tab=n=>page.locator('#tab-'+n);
  assert.equal(await tab(1).getAttribute('aria-selected'),'true');assert.equal((await cards()).length,6);
  assert.equal(await page.locator('#tabs button.holds').count(),1);
  const box=await page.locator('#tabs').boundingBox();assert.ok(box.x>(await page.evaluate(()=>innerWidth))/2,'tabs are on the right');
  let suggestions=0;
  for(const [n,count,title] of [[2,4,'Mix of two'],[3,4,'Mix of three'],[1,6,'Single paint']]){
   await tab(n).click();assert.equal(await page.locator('#answers').getAttribute('aria-busy'),'false');
   const text=await cards();assert.equal(text.length,count);assert.ok(text.every(t=>t.includes(title)),text.join());suggestions+=await page.locator('.card.best').count();
   await page.screenshot({path:path.join(out,'tab-'+n+'.png')});
  }
  assert.equal(suggestions,1);
  await tab(1).focus();await page.keyboard.press('ArrowRight');assert.equal(await tab(2).getAttribute('aria-selected'),'true');
  // The chosen tab stays for the next pick.
  start=Date.now();await clickPatch(2);await page.waitForFunction(()=>document.querySelector('#picked').innerText.includes('#C23D2E'));await settled();console.log(`next match: ${((Date.now()-start)/1000).toFixed(1)} s`);
  // This patch is exactly one paint, so no mix is offered.
  assert.equal(await tab(2).getAttribute('aria-selected'),'true');assert.equal((await cards()).length,0);assert.match(await page.locator('#answers').innerText(),/No mix of two paints[\s\S]*Scarlet/);
  await tab(1).click();assert.match((await cards())[0],/Scarlet[\s\S]*70\.817/);
  // A single paint is named on its color, with no separate rows underneath.
  assert.match(await page.locator('.card .compare .named').first().innerText(),/Scarlet[\s\S]*70\.817 · Model Color/);assert.equal(await page.locator('.card li, .card p').count(),0);
  assert.match(await page.locator('.card .compare').first().getAttribute('title'),/difference 0\.0/);await page.screenshot({path:path.join(out,'single.png')});await tab(3).click();
  // The paint type limits the search; only normal paints are mixed.
  await clickPatch(3);await settled();assert.equal(await page.locator('#type').inputValue(),'normal');
  for(const [type,word] of [['metallic','metallic paint'],['clear','Clear paint']]){
   await page.locator('#type').selectOption(type);await page.waitForFunction(w=>document.querySelector('#answers').innerText.includes(w),word);await settled();
   assert.equal(await tab(1).getAttribute('aria-selected'),'true');assert.equal(await tab(2).isDisabled(),true);const shown=await cards();assert.equal(shown.length,6);assert.ok(!shown.some(t=>t.includes('Mix of')),shown.join());await page.screenshot({path:path.join(out,type+'.png')});
  }
  await page.locator('input[value="Model Color"]').uncheck();await page.waitForFunction(()=>document.querySelector('#answers').innerText.includes('no paints of this type'));
  await page.locator('input[value="Model Color"]').check();await page.locator('#type').selectOption('normal');await page.waitForFunction(()=>document.querySelector('#answers').innerText.includes('Mix of three'));await settled();
  assert.equal(await tab(3).getAttribute('aria-selected'),'true','the mix tab comes back with normal paints');
  for(const name of ['Model Color','Game Color'])await page.locator(`input[value="${name}"]`).uncheck();
  await page.waitForFunction(()=>[...document.querySelectorAll('.card small')].every(s=>s.textContent.includes('Mecha Color')));await settled();
  await page.locator('input[value="Mecha Color"]').uncheck();await page.waitForFunction(()=>document.querySelector('#answers').innerText.includes('Tick at least one range'));
  await page.locator('input[value="Mecha Color"]').check();await settled();
  for(const name of ['Model Color','Game Color'])await page.locator(`input[value="${name}"]`).check();
  await clickPatch(1);await page.waitForFunction(()=>document.querySelector('#picked').innerText.includes('#9678C8'));await settled();await tab(2).click();
  await page.locator('#one-range').check();await settled();assert.ok((await cards()).length>0);await page.screenshot({path:path.join(out,'one-range.png')});
  await page.locator('#picture').focus();const before=await page.locator('#marker').boundingBox();await page.keyboard.press('Shift+ArrowRight');assert.ok((await page.locator('#marker').boundingBox()).x>before.x);await settled();
  await page.evaluate(()=>{const t=new DataTransfer();t.setData('text/plain','hello');dispatchEvent(new ClipboardEvent('paste',{clipboardData:t,cancelable:true}));});
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('No picture on the clipboard'));
  await page.setViewportSize({width:390,height:780});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'narrow layout scrolls sideways');await page.screenshot({path:path.join(out,'narrow.png')});
  // The paint bucket: with nothing ticked it says so; tick some paints, match from them, and find them again after a reload.
  await page.setViewportSize({width:1280,height:860});await page.locator('#one-range').uncheck();
  await page.locator('#mine').click();await page.waitForFunction(()=>document.querySelectorAll('.paint').length>300);
  const search=async text=>page.locator('#find').fill(text);
  await search('imperial blue');assert.equal(await page.locator('.paint:visible').count(),1);assert.equal(await page.locator('.paint button').count(),0);
  await page.locator('#done').click();await page.locator('#owned-only').check();
  await page.waitForFunction(()=>document.querySelector('#answers').innerText.includes('no normal paints ticked'));
  assert.equal(await page.locator('#ranges').evaluate(e=>e.disabled),true);assert.equal(await page.locator('input[name=range]').first().isDisabled(),true);
  const mine=['70.951','70.950','70.925','70.965','72.022','70.947'];
  await page.locator('#mine').click();await search('');for(const code of mine)await page.locator(`#list input[value="${code}"]`).check();
  assert.equal(await page.locator('#count').innerText(),'6 owned');await page.locator('#mine-only').check();assert.equal(await page.locator('.paint:visible').count(),6);
  await page.screenshot({path:path.join(out,'bucket.png')});await page.locator('#done').click();await settled();
  await tab(2).click();const made=await page.locator('.card li small').allInnerTexts();assert.ok(made.length&&made.every(t=>mine.some(code=>t.startsWith(code))),made.join());
  await page.screenshot({path:path.join(out,'made.png')});
  await page.reload();await page.waitForFunction(()=>document.querySelectorAll('.paint').length>300);
  assert.equal(await page.locator('#mine').innerText(),'My paints (6)');assert.equal(await page.locator('#owned-only').isChecked(),true);assert.equal(await page.locator('#list input:checked').count(),6);
  await page.evaluate(()=>localStorage.clear());
  assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);console.log('PASS');
 }finally{await app.evaluate(({app})=>app.exit(0)).catch(()=>{});}
})().catch(e=>{console.error(e);process.exitCode=1;});
