import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const runtime=path.join(root,'devops/.runtime');fs.mkdirSync(runtime,{recursive:true});
const file=path.join(runtime,'stack.env');
if(!fs.existsSync(file))fs.writeFileSync(file,`JWT_ACCESS_SECRET=${crypto.randomBytes(32).toString('hex')}\nPOSTGRES_PASSWORD=${crypto.randomBytes(24).toString('hex')}\nWEB_PORT=8081\nIMAGE_PREFIX=cityfix-devops-check\n`);
const config=Object.fromEntries(fs.readFileSync(file,'utf8').split(/\r?\n/).filter(l=>l&&!l.startsWith('#')).map(l=>{const i=l.indexOf('=');return[l.slice(0,i),l.slice(i+1)];}));
const port=Number(config.WEB_PORT);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('WEB_PORT inválido en configuración local');
const docker=process.env.DOCKER_BIN||(process.platform==='win32'?'C:/Program Files/Docker/Docker/resources/bin/docker.exe':'docker');
if(process.platform==='win32')process.env.PATH=path.dirname(docker)+path.delimiter+process.env.PATH;
function command(executable,args,env=process.env){const r=spawnSync(executable,args,{cwd:root,env,stdio:'inherit',windowsHide:true});if(r.error)throw r.error;if(r.status!==0)throw Error(`La operación terminó con salida ${r.status}`);}
const compose=['compose','-p','cityfix-devops-check','--env-file',file];
const action=process.argv[2]||'status';
if(action==='up'){command(docker,[...compose,'up','-d','--build','--wait','--wait-timeout','180']);console.log(`CityFix local: http://localhost:${port}`);}
else if(action==='seed')command(docker,[...compose,'exec','-T','-e','ALLOW_DEMO_SEED=true','backend','npm','run','db:seed:demo']);
else if(action==='smoke')command(process.execPath,['devops/smoke.mjs'],{...process.env,SMOKE_BASE_URL:`http://127.0.0.1:${port}`,SMOKE_REPORT:path.join(runtime,'smoke.json')});
else if(action==='status')command(docker,[...compose,'ps']);
else if(action==='logs')command(docker,[...compose,'logs','--tail','60']);
else if(action==='stop')command(docker,[...compose,'stop']);
else throw Error('Usar: node devops/demo.mjs up|seed|smoke|status|logs|stop');
