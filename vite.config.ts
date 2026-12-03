import {fileURLToPath} from 'node:url';
import {copyFileSync,readFileSync} from 'node:fs';
import {defineConfig,type Plugin} from 'vite';

const here=fileURLToPath(new URL('.',import.meta.url));
/** Folds the script and stylesheet into the page, so the whole site is one file that cannot call out. */
function singleFile():Plugin{
 return {name:'single-file',enforce:'post',generateBundle(_,bundle){
  const page=Object.values(bundle).find(f=>f.fileName==='index.html');
  if(page?.type!=='asset')throw Error('index.html missing from the build');
  let html=String(page.source);
  for(const file of Object.values(bundle)){
   if(file===page)continue;
   const tag=file.type==='chunk'?/<script\b[^>]*\bsrc="[^"]*"[^>]*><\/script>/:/<link\b[^>]*\brel="stylesheet"[^>]*>/;
   if(!tag.test(html))throw Error('Cannot inline '+file.fileName);
   // A module script in the head must wait for the page, so it moves to the end of the body.
   if(file.type==='chunk'){html=html.replace(tag,'');html=html.replace('</body>',()=>`<script type="module">${file.code.replace(/<\/script/gi,'<\\/script')}</script>\n</body>`);}
   else html=html.replace(tag,()=>`<style>${String(file.source)}</style>`);
   delete bundle[file.fileName];
  }
  const policy="default-src 'none'; script-src 'unsafe-inline' blob: data:; worker-src blob: data:; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'";
  const notice=['LICENSE','data/LICENSE-miniature-paints.txt'].map((name,i)=>(i?'Paint data from github.com/Arcturus5404/miniature-paints:\n':'')+readFileSync(here+name,'utf8')).join('\n').replace(/--/g,'- -');
  page.source=html.replace('<meta charset="utf-8">',()=>`<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${policy}">\n<!--\n${notice}\n-->`);
 }};
}
/** GitHub Pages may serve the repository root or /docs, so the built page goes to both. */
function rootCopy():Plugin{return {name:'root-copy',apply:'build',closeBundle(){for(const page of ['index.html','how-it-works.html'])copyFileSync(here+'docs/'+page,here+page);}};}
export default defineConfig({root:here+'src',publicDir:here+'public',base:'./',plugins:[singleFile(),rootCopy()],build:{outDir:here+'docs',emptyOutDir:true,modulePreload:false,assetsInlineLimit:1e8,cssCodeSplit:false}});
