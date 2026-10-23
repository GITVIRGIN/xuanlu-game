import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url);
export async function verifyRelease(){
 const manifest=JSON.parse(await readFile(new URL('release-runtime.json',root),'utf8'));
 const seen=new Set();
 for(const f of manifest.files){
  if(seen.has(f.file)||f.file.includes('..')||f.file.startsWith('/')||f.file.includes('\\'))throw Error('Invalid manifest path: '+f.file);
  seen.add(f.file);
  const bytes=await readFile(new URL(f.file,root));
  if(bytes.length!==f.bytes||createHash('sha256').update(bytes).digest('hex')!==f.sha256)throw Error('Frozen runtime differs: '+f.file);
 }
 console.log(`Verified ${manifest.files.length} frozen runtime files (${manifest.version}).`);
 return manifest;
}
await verifyRelease();
