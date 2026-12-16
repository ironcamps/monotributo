import {readFile,writeFile,mkdir} from 'node:fs/promises';
const source=await readFile('worker.mjs','utf8');
const html=await readFile('panel.html','utf8');
if(html.split('__DATOS__').length!==2 || /sb_(secret|publishable)_|PRIVATE KEY|BEGIN CERTIFICATE/.test(html+source))throw Error('Verificar plantilla');
await mkdir('dist/server',{recursive:true});
await writeFile('dist/server/index.js',source.replace('/*PANEL_HTML*/null',()=>JSON.stringify(html)));
