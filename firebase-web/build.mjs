import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
const load=p=>readFile(p,'utf8');
const page=await load('panel.html');
const login=await load('firebase-web/login.html');
const styles=page.split('<style>')[1].split('</style>')[0]+'\n'+await load('firebase-web/login.css');
let fragment=page.split('<body>')[1].split('<script>')[0]
.replace(/<span class="badge">.*?<\/span>/,'<button type="button" id="exit">Cerrar sesión</button>')
.replaceAll('Diego','Emisor 1').replaceAll('Lucía','Emisor 2');
let js=page.split('<script>')[1].split('</script>')[0]
.replace('const D=__DATOS__, $','const $')
.replace("['Diego','Lucía','Total familiar']","[D.people[0][0],D.people[1][0],'Total familiar']")
.replaceAll('Diego','${names[0]}').replaceAll('Lucía','${names[1]}');
function actions(s){return s.replaceAll('onclick=','data-action=').replaceAll('onchange="calc()"','').replaceAll('oninput="calc()"','')}
fragment=actions(fragment);
js=actions(js);
const schema=(await load('worker.mjs')).split('const iso=')[1].split('export default')[0]
  .replace("name===['Diego','Lucía'][i]","typeof name==='string'&&/^[a-zA-ZáéíóúüñÁÉÍÓÚÜÑ ]{1,48}$/.test(name)");
const source='const iso='+schema+'\nexport function mount(D){\nif(!valid(D))throw Error("Datos inválidos");\n'+
  'const root=document.getElementById("dashboard");root.innerHTML='+JSON.stringify(fragment)+';\n'+js+
  `
  names.slice(0,2).forEach((n,i)=>$('who').options[i].text=n);
  $('amount').oninput=calc;
  $('who').onchange=calc;
  root.onclick=event=>{
    const target=event.target.closest('[data-action]');
    if(!target)return;
    const op=target.dataset.action;
    if(op==='simulate()')simulate();
    else if(op==='csv()')csv();
    else if(op==='location.reload()')location.reload();
    else if(op==="$('sim').close()")$('sim').close();
    else if(op==='page--;list()'){page--;list()}
    else if(op==='page++;list()'){page++;list()}
    else if(/^go\\([0-3]\\)$/.test(op))go(Number(op[3]));
    else if(/^drill\\('\\d{4}(-\\d{2})?'\\)$/.test(op))drill(op.slice(7,-2));
  };
}
`;
const html='<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Monotributo familiar</title><link rel="stylesheet" href="/panel.css"></head><body>'+login+'<div id="dashboard" hidden></div><script type="module" src="/auth.js"></script></body></html>';
if(/__DATOS__|Diego|Lucía| onclick=|sb_secret_|PRIVATE KEY|@giwa/i.test(html+source))throw Error('Revisar la compilación');
await mkdir('dist/firebase',{recursive:true});
for(const [name,value] of Object.entries({'index.html':html,'panel.css':styles,'dashboard.js':source}))
  await writeFile('dist/firebase/'+name,value);
await copyFile('firebase-web/auth.js','dist/firebase/auth.js');
await copyFile('firebase-web/emitir.js','dist/firebase/emitir.js');
