import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
test('Hosting solo entrega la interfaz sin datos de los emisores',async()=>{
 const root='dist/firebase/';
 const files=await readdir(root);
 assert.deepEqual(files.sort(),['auth.js','dashboard.js','emitir.js','index.html','panel.css']);
 for(const name of files){
   const text=await readFile(root+name,'utf8');
   assert.doesNotMatch(text,/Diego|Lucía|sb_secret_|BEGIN PRIVATE KEY|__DATOS__|MONO_FIREBASE_READER|[0-9]{5}-[0-9]{8}|@giwa/i);
 }
});
test('El acceso queda cerrado al abrir la página',async()=>{
 const page=await readFile('dist/firebase/index.html','utf8');
 assert.match(page,/id="dashboard" hidden/);
 assert.match(page,/Continuar con Google/);
 assert.doesNotMatch(page,/chatgpt|127\.0\.0\.1/i);
});
