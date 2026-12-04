import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const base=new URL(process.env.SMOKE_BASE_URL||'http://127.0.0.1:8080');
if(!['http:','https:'].includes(base.protocol))throw Error('SMOKE_BASE_URL debe ser HTTP(S)');
const local=['localhost','127.0.0.1','[::1]'].includes(base.hostname);
if(!local&&process.env.SMOKE_ALLOW_REMOTE!=='true')throw Error('Para verificar un despliegue remoto definir SMOKE_ALLOW_REMOTE=true');
if(!local&&(!process.env.SMOKE_EMAIL||!process.env.SMOKE_PASSWORD))throw Error('Configurar credenciales propias para el despliegue remoto');
const email=process.env.SMOKE_EMAIL||'admin@cityfix.local',password=process.env.SMOKE_PASSWORD||'Admin1234!';
const checks=[];let token,refresh;
async function request(route,options={}){return fetch(new URL(route,base),{...options,signal:AbortSignal.timeout(10000)});}
async function check(name,fn){const start=performance.now();try{await fn();checks.push({name,ok:true,durationMs:Math.round(performance.now()-start)});console.log('OK '+name);}catch(e){checks.push({name,ok:false,error:e.name==='AssertionError'?e.message:'Error de petición; revisar servicios y configuración'});console.error('FAIL '+name);}}
await check('API y PostgreSQL responden a través del proxy',async()=>{const r=await request('/api/health');assert.equal(r.status,200);assert.equal((await r.json()).status,'ok');});
await check('Web y archivo JavaScript desplegado',async()=>{const r=await request('/');assert.equal(r.status,200);const html=await r.text();assert(html.includes('id="root"'),'Falta raíz React');const src=html.match(/<script[^>]+src="([^"]+)"/);assert(src,'Falta asset de entrada');const asset=await request(src[1]);assert.equal(asset.status,200);assert(/javascript/.test(asset.headers.get('content-type')||''),'Tipo de asset incorrecto');});
await check('Navegación SPA y cabeceras del proxy',async()=>{const r=await request('/mapa');assert.equal(r.status,200);assert((await r.text()).includes('id="root"'));assert((r.headers.get('content-security-policy')||'').includes("frame-ancestors 'none'"));assert.equal(r.headers.get('x-content-type-options'),'nosniff');});
await check('Ruta protegida rechaza petición sin sesión',async()=>{const r=await request('/api/reports');assert.equal(r.status,401);assert.equal((await r.json()).error.code,'UNAUTHORIZED');});
try{
 await check('Login y contrato de identidad',async()=>{const r=await request('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});assert.equal(r.status,200,'Login: HTTP inesperado');const j=await r.json();assert(j.accessToken&&j.refreshToken);token=j.accessToken;refresh=j.refreshToken;assert(j.user.id&&j.user.email===email);assert(!('passwordHash' in j.user));});
 for(const [route,label,validate] of [
 ['/api/categories','Categorías',j=>Array.isArray(j)&&j.length>0],
 ['/api/reports?limit=1','Listado paginado',j=>Array.isArray(j.data)&&Number.isInteger(j.meta?.total)],
 ['/api/reports/map','Mapa',j=>Array.isArray(j)],
 ['/api/auth/me','Sesión autenticada',j=>j.id&&j.email===email&&!('passwordHash' in j)],
 ])await check(label,async()=>{assert(token,'Login requerido');const r=await request(route,{headers:{Authorization:`Bearer ${token}`}});assert.equal(r.status,200);assert(validate(await r.json()),'Contrato incorrecto');});
}finally{if(refresh)await check('Cerrar sesión de la comprobación',async()=>{const r=await request('/api/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({refreshToken:refresh})});assert.equal(r.status,204);});}
const result={at:new Date().toISOString(),base:base.origin,passed:checks.filter(c=>c.ok).length,total:checks.length,ok:checks.every(c=>c.ok),checks};
if(process.env.SMOKE_REPORT){fs.mkdirSync(path.dirname(path.resolve(process.env.SMOKE_REPORT)),{recursive:true});fs.writeFileSync(process.env.SMOKE_REPORT,JSON.stringify(result,null,2));}
console.log(`Smoke: ${result.passed}/${result.total}`);if(!result.ok)process.exitCode=1;
