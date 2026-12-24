// Build from a pinned source package. Export existing provider validation and
// trial helpers without launching the legacy HTML console.
import {readFileSync,writeFileSync} from 'node:fs';
import {backupCodecSource} from './backup-codec.js';
const source=readFileSync('preview.js','utf8');
const end=source.indexOf('import {robotSpaces}');
if(end<0||!source.slice(0,end).includes('async function preferences('))throw Error('Unexpected console source');
writeFileSync('native-setup.mjs',source.slice(0,end)+'\nexport {provider,settings,connect,preferences};\n');
writeFileSync('native-codec.mjs','export '+backupCodecSource);
const page=readFileSync('preview.html','utf8');
for(const name of ['wechat','qq']){
  const raw=page.split('<button id="'+name+'"')[1]?.match(/data:image\/png;base64,([\w+/=]+)/)?.[1];
  if(!raw)throw Error('Platform asset missing');
  writeFileSync('../'+name+'.png',Buffer.from(raw,'base64'));
}
