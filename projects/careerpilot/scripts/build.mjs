import {extensionZip} from './zip-extension.mjs';
import {readFile,writeFile,mkdir,cp,readdir,rm} from 'node:fs/promises';
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.txt':'text/plain; charset=utf-8'};
const readerSource=(await readFile('worker/feeds.js','utf8')).split('async function discoverRoute(')[0]+'\nexport {readFeed,validateFeed};\n';
await writeFile('browser_extension/public-reader.js',readerSource);
const assets={'/public-feed-client.js':{type:types['.js'],body:readerSource}};for(const name of await readdir('ui')){const ext=name.slice(name.lastIndexOf('.'));assets['/'+name]={type:types[ext]||'text/plain',body:await readFile('ui/'+name,'utf8')}}
assets['/careerpilot-browser-assistant.zip']={type:'application/zip',encoding:'base64',body:(await extensionZip()).toString('base64')};
await rm('dist',{recursive:true,force:true});await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});await writeFile('dist/server/index.js','const ASSETS='+JSON.stringify(assets)+';\n'+await readFile('worker/feeds.js','utf8')+'\n'+(await readFile('ui/eligibility.js','utf8')).replace('export {eligibility,experienceRequirement};','')+'\n'+await readFile('worker/automation.js','utf8')+'\n'+await readFile('worker/oauth.js','utf8')+'\n'+await readFile('worker/index.js','utf8'));await cp('.openai/hosting.json','dist/.openai/hosting.json');await cp('drizzle','dist/drizzle',{recursive:true});
console.log('Worker and migration packaged.');
