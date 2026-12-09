import assert from 'node:assert/strict';
import { createHandler, decrypt, encrypt, hash } from '../supabase/functions/automotivo-instagram/handler.js';
const company='11111111-1111-4111-8111-111111111111',user='22222222-2222-4222-8222-222222222222',car='33333333-3333-4333-8333-333333333333';
const env={SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-secret',SUPABASE_ANON_KEY:'public-key',IG_APP_ID:'123',IG_APP_SECRET:'app-secret',IG_TOKEN_KEY:'k'.repeat(40),IG_PUBLICATION_ENABLED:'true'};
let connection=null,states=[],jobs=new Map(),publishCalls=0,exchangeCalls=0,eligible=true,loseConfirmation=false,published=false;
const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
async function fetcher(input,options={}){
 const url=new URL(String(input)),path=url.pathname,body=options.body?JSON.parse(typeof options.body==='string'&&options.body.startsWith('{')?options.body:'null'):null;
 if(path==='/auth/v1/user')return options.headers.Authorization==='Bearer user-token'?reply({id:user}):reply({error:'bad token'},401);
 if(url.hostname==='api.instagram.com'){exchangeCalls++;return reply({access_token:'private-short-token',user_id:'123456',permissions:'instagram_business_basic,instagram_business_content_publish'});}
 if(path==='/access_token')return reply({access_token:'private-long-token',expires_in:5000000});
 if(url.hostname==='graph.instagram.com'){
  if(path.endsWith('/me'))return reply({user_id:'123456',username:'loja_teste'});
  if(path.endsWith('/media'))return reply({id:'100'});
  if(path.endsWith('/media_publish')){publishCalls++;published=true;if(loseConfirmation)throw new Error('network lost');return reply({id:'200'});}
  if(url.searchParams.get('fields')==='permalink')return reply({permalink:'https://www.instagram.com/p/TEST_ONLY/'});
  if(url.searchParams.get('fields')==='status_code')return reply({status_code:published?'PUBLISHED':'FINISHED'});
  throw new Error('Unexpected Graph path '+path);
 }
 assert.equal(options.headers.Authorization,'Bearer server-secret','Internal REST uses server credentials only');
 if(path.endsWith('/empresas'))return reply(url.searchParams.get('id')==='eq.'+company&&url.searchParams.get('proprietario_id')==='eq.'+user?[{id:company}]:[]);
 if(path.endsWith('/auto_assinaturas'))return reply([{ativa:true,plano:eligible?'profissional':'essencial',vence_em:'2100-01-01'}]);
 if(path.endsWith('/auto_instagram_estados')){
  if(options.method==='POST'){states.push(body);return reply([body]);}
  if(options.method==='DELETE'){
   const id=url.searchParams.get('id')?.slice(3);if(!id)return reply([]);
   const found=states.find(s=>s.id===id&&Date.parse(s.expira_em)>Date.now());states=states.filter(s=>s!==found);return reply(found?[found]:[]);
  }
 }
 if(path.endsWith('/auto_instagram_conexoes')){if(options.method==='POST'){connection=body;return reply([body]);}if(options.method==='DELETE'){connection=null;return reply([]);}return reply(connection?[connection]:[]);}
 if(path.endsWith('/auto_veiculos'))return reply([{id:car,empresa_id:company}]);
 if(path.endsWith('/rpc/auto_ig_validar_fotos'))return reply(true);
 if(path.endsWith('/rpc/auto_ig_reservar')){
  const existing=jobs.get(body.p_id);if(existing)return reply({executar:false,publicacao:existing});
  const job={id:body.p_id,empresa_id:body.p_empresa,status:'preparando',container_id:null};jobs.set(job.id,job);return reply({executar:true,publicacao:job});
 }
 if(path.endsWith('/auto_instagram_publicacoes')){
  const id=url.searchParams.get('id').slice(3),job=jobs.get(id);
  if(options.method==='PATCH'){Object.assign(job,body);return reply([job]);}
  return reply(job?[job]:[]);
 }
 throw new Error('Unexpected path '+path);
}
const handler=createHandler(env,fetcher);
const req=(action,more={},token='user-token',origin='https://tiagohmoreira.github.io')=>new Request('https://test.supabase.co/functions/v1/automotivo-instagram',{method:'POST',headers:{Authorization:'Bearer '+token,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({action,empresa:company,...more})});
assert.equal((await handler(req('status',{},'invalid'))).status,401);
assert.equal((await handler(req('status',{},'user-token','https://evil.invalid'))).status,403);
assert.equal((await handler(req('status',{empresa:car}))).status,403);
const unconfigured=createHandler({...env,IG_APP_ID:''},fetcher);
assert.equal((await unconfigured(req('status')).then(r=>r.json())).configurado,false);
assert.equal((await unconfigured(req('connect'))).status,503);assert.equal(exchangeCalls,0);
const start=await handler(req('connect')).then(r=>r.json()),authorize=new URL(start.url),state=authorize.searchParams.get('state');
assert.equal(authorize.hostname,'www.instagram.com');assert.equal(state.length,64);assert.equal(states[0].id,await hash(state));assert.notEqual(states[0].id,state);
const callbackURL='https://test.supabase.co/functions/v1/automotivo-instagram?action=callback&state='+state+'&code=test-code';
assert.equal((await handler(new Request(callbackURL))).status,302);
assert.equal(connection.username,'loja_teste');assert(!connection.token_enc.includes('private-long-token'));
assert.equal(await decrypt(connection.token_enc,env.IG_TOKEN_KEY),'private-long-token');
assert.equal((await handler(new Request(callbackURL))).status,400);assert.equal(exchangeCalls,1);
const status=await handler(req('status')).then(r=>r.json());assert(status.conectado);assert(!JSON.stringify(status).includes('token'));
const start2=await handler(req('connect')).then(r=>r.json()),state2=new URL(start2.url).searchParams.get('state');
const denied=await handler(new Request('https://test.supabase.co/functions/v1/automotivo-instagram?action=callback&state='+state2+'&error=access_denied'));
assert.equal(denied.status,302);assert(denied.headers.get('location').includes('cancelado'));
const jobID='44444444-4444-4444-8444-444444444444',photos=[company+'/'+car];
let result=await handler(req('publish',{id:jobID,veiculo:car,fotos:photos,legenda:'Fox disponível.'}));assert.equal(result.status,200);assert.equal((await result.json()).status,'publicado');assert.equal(publishCalls,1);
await handler(req('publish',{id:jobID,veiculo:car,fotos:photos,legenda:'Fox disponível.'}));assert.equal(publishCalls,1,'Same operation must not publish twice');
const uncertainID='55555555-5555-4555-8555-555555555555';loseConfirmation=true;published=false;
result=await handler(req('publish',{id:uncertainID,veiculo:car,fotos:photos,legenda:'Outra prévia.'}));assert.equal((await result.json()).status,'incerto');assert.equal(publishCalls,2);
result=await handler(req('publication',{id:uncertainID}));assert.equal((await result.json()).status,'publicado');assert.equal(publishCalls,2,'Lost confirmation must be resolved without reposting');
eligible=false;assert.equal((await handler(req('connect'))).status,403);
await handler(req('disconnect'));assert.equal(connection,null);
const enc=await encrypt('a private value',env.IG_TOKEN_KEY);assert.equal(await decrypt(enc,env.IG_TOKEN_KEY),'a private value');await assert.rejects(()=>decrypt(enc,'wrong-key'));
console.log('PASS: live-session authentication, tenant and plan gates, fail-closed configuration, OAuth state/one-time use/denial, encrypted credentials, reviewed publish, idempotency and uncertain confirmation without duplication. All Meta responses simulated.');
