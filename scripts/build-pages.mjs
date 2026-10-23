import {mkdir,copyFile,readFile,writeFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import './verify-release.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),output=path.join(root,'.pages');
try{await stat(output);throw Error('.pages already exists. Inspect and remove the prior generated output before rebuilding.');}catch(e){if(e.code!=='ENOENT')throw e;}
const manifest=JSON.parse(await readFile(path.join(root,'release-runtime.json'),'utf8'));
const files=[...manifest.files.map(f=>f.file),'README.md','VERSION.md','RELEASE_NOTES.md','release-runtime.json','docs/PLAYER-GUIDE.md','docs/RELEASE-VALIDATION.md'];
for(const file of files){
 const destinations=[file];
 if(file.startsWith('public/assets/'))destinations.push(file.slice('public/'.length));
 for(const destination of destinations){
  const target=path.join(output,destination);
  await mkdir(path.dirname(target),{recursive:true});await copyFile(path.join(root,file),target);
 }
}
await writeFile(path.join(output,'.nojekyll'),'');
console.log(`Prepared ${files.length} whitelisted source files and public asset aliases in .pages.`);
