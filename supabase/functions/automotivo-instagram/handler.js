const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
class Failure extends Error{constructor(status,message){super(message);this.status=status;}}
const bytesTo64=bytes=>btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(''));
const from64=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
export async function hash(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');}
async function key(secret){return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',new TextEncoder().encode('desenvolve-instagram:'+secret)),{name:'AES-GCM'},false,['encrypt','decrypt']);}
export async function encrypt(value,secret){const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(secret),new TextEncoder().encode(value));return bytesTo64(iv)+'.'+bytesTo64(new Uint8Array(data));}
export async function decrypt(value,secret){const [iv,data]=value.split('.');return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(iv)},await key(secret),from64(data)));}
export function createHandler(env,fetcher=fetch){
 const base=env.SUPABASE_URL,service=env.SUPABASE_SERVICE_ROLE_KEY,anon=env.SUPABASE_ANON_KEY;
 const panel=env.IG_PANEL_URL||'https://tiagohmoreira.github.io/desenvolve-business/automotivo/painel.html';
 const origin=new URL(panel).origin;
 const redirect=env.IG_REDIRECT_URI||base+'/functions/v1/automotivo-instagram?action=callback';
 const configured=Boolean(env.IG_APP_ID&&env.IG_APP_SECRET&&env.IG_TOKEN_KEY?.length>=32&&env.IG_PUBLICATION_ENABLED==='true');
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS','Vary':'Origin'};
 const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
 async function rest(path,{method='GET',body,prefer='return=representation'}={}){
  const response=await fetcher(base+'/rest/v1/'+path,{method,headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json',Prefer:prefer},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Failure(500,'Não foi possível atualizar a integração. Tente novamente.');
  const text=await response.text();return text?JSON.parse(text):null;
 }
 const setJob=(id,data)=>rest('auto_instagram_publicacoes?id=eq.'+id,{method:'PATCH',body:{...data,atualizado_em:new Date().toISOString()}});
 async function graph(path,token,body){
  const response=await fetcher('https://graph.instagram.com/v27.0/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
  const data=await response.json();if(!response.ok||data.error)throw new Failure(502,'O Instagram não concluiu a solicitação'+(Number.isInteger(data.error?.code)?' (código '+data.error.code+')':'')+'. Confira a conexão e tente novamente.');return data;
 }
 async function owned(company,user){
  const rows=await rest('empresas?id=eq.'+company+'&proprietario_id=eq.'+user+'&segmento=eq.automotivo&select=id');
  if(!rows.length)throw new Failure(403,'Esta loja não pertence à conta conectada.');
  const [subscription]=await rest('auto_assinaturas?empresa_id=eq.'+company);
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
  return Boolean(subscription?.ativa&&['profissional','premium'].includes(subscription.plano)&&(!subscription.vence_em||subscription.vence_em>=today));
 }
 async function connection(company){return (await rest('auto_instagram_conexoes?empresa_id=eq.'+company))[0];}
 async function accessToken(conn){
  if(!conn||Date.parse(conn.expira_em)<=Date.now())throw new Failure(409,'Conecte novamente o Instagram da loja.');
  return decrypt(conn.token_enc,env.IG_TOKEN_KEY);
 }
 async function callback(url){
  const state=url.searchParams.get('state')||'';
  if(!/^[a-f0-9]{64}$/.test(state))throw new Failure(400,'Autorização inválida. Volte ao painel e conecte novamente.');
  const rows=await rest('auto_instagram_estados?id=eq.'+await hash(state)+'&expira_em=gt.'+encodeURIComponent(new Date().toISOString()),{method:'DELETE'});
  const stored=rows[0];if(!stored)throw new Failure(400,'A autorização venceu ou já foi utilizada. Volte ao painel.');
  const target=new URL(panel);target.searchParams.set('empresa',stored.empresa_id);
  if(url.searchParams.has('error')){target.searchParams.set('instagram','cancelado');return Response.redirect(target.href,302);}
  if(!configured||!await owned(stored.empresa_id,stored.usuario_id))throw new Failure(403,'A conexão não está liberada para esta loja.');
  const code=url.searchParams.get('code');if(!code||code.length>4000)throw new Failure(400,'Código de autorização inválido.');
  const tokenResponse=await fetcher('https://api.instagram.com/oauth/access_token',{method:'POST',body:new URLSearchParams({client_id:env.IG_APP_ID,client_secret:env.IG_APP_SECRET,grant_type:'authorization_code',redirect_uri:redirect,code}),signal:AbortSignal.timeout(20000)});
  const tokenBody=await tokenResponse.json(),short=tokenBody.data?.[0]||tokenBody;
  if(!tokenResponse.ok||!short.access_token)throw new Failure(502,'Não foi possível confirmar a autorização do Instagram. Conecte novamente.');
  if(short.permissions&&!String(short.permissions).includes('instagram_business_content_publish'))throw new Failure(403,'A permissão para publicar não foi autorizada.');
  const exchange=new URL('https://graph.instagram.com/access_token');exchange.search=new URLSearchParams({grant_type:'ig_exchange_token',client_secret:env.IG_APP_SECRET,access_token:short.access_token}).toString();
  const longResponse=await fetcher(exchange,{signal:AbortSignal.timeout(20000)}),long=await longResponse.json();
  if(!longResponse.ok||!long.access_token||!long.expires_in)throw new Failure(502,'Não foi possível concluir a conexão do Instagram.');
  const profile=await graph('me?fields=user_id,username',long.access_token);
  const ig=String(profile.user_id||short.user_id||'');if(!/^\d+$/.test(ig)||!profile.username)throw new Failure(502,'A conta profissional não foi identificada.');
  await rest('auto_instagram_conexoes?on_conflict=empresa_id',{method:'POST',prefer:'resolution=merge-duplicates,return=representation',body:{empresa_id:stored.empresa_id,usuario_id:stored.usuario_id,ig_user_id:ig,username:profile.username,token_enc:await encrypt(long.access_token,env.IG_TOKEN_KEY),expira_em:new Date(Date.now()+Number(long.expires_in)*1000).toISOString(),atualizado_em:new Date().toISOString()}});
  target.searchParams.set('instagram','conectado');return Response.redirect(target.href,302);
 }
 return async function handle(request){
  try{
   const url=new URL(request.url);
   if(request.method==='GET'&&url.searchParams.get('action')==='callback')return await callback(url);
   if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
   if(request.method!=='POST')return json({error:'Método indisponível.'},405);
   if(request.headers.get('Origin')&&request.headers.get('Origin')!==origin)return json({error:'Origem não autorizada.'},403);
   const authorization=request.headers.get('Authorization')||'';
   if(!/^Bearer [^\s]+$/.test(authorization))return json({error:'Entre novamente na sua conta.'},401);
   const auth=await fetcher(base+'/auth/v1/user',{headers:{apikey:anon,Authorization:authorization},signal:AbortSignal.timeout(10000)});
   if(!auth.ok)return json({error:'A sessão venceu. Entre novamente.'},401);
   const user=await auth.json();if(!user.id)return json({error:'Sessão inválida.'},401);
   const raw=await request.text();if(raw.length>40000)return json({error:'Solicitação muito grande.'},413);
   let data;try{data=JSON.parse(raw);}catch{return json({error:'Solicitação inválida.'},400);}
   if(!uuid.test(data.empresa||''))return json({error:'Loja inválida.'},400);
   const eligible=await owned(data.empresa,user.id);
   if(data.action==='status'){
    const conn=await connection(data.empresa);
    return json({configurado:configured,plano_liberado:eligible,conectado:Boolean(conn&&Date.parse(conn.expira_em)>Date.now()),username:conn?.username||null,expira_em:conn?.expira_em||null});
   }
   if(data.action==='disconnect'){
    await rest('auto_instagram_conexoes?empresa_id=eq.'+data.empresa,{method:'DELETE'});await rest('auto_instagram_estados?empresa_id=eq.'+data.empresa,{method:'DELETE'});return json({desconectado:true});
   }
   if(!eligible)return json({error:'Requer plano Profissional ou Premium ativo.'},403);
   if(!configured)return json({error:'A Desenvolve ainda precisa configurar e liberar a integração na Meta.'},503);
   if(data.action==='connect'){
    const state=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
    await rest('auto_instagram_estados?expira_em=lt.'+encodeURIComponent(new Date().toISOString()),{method:'DELETE'});
    await rest('auto_instagram_estados',{method:'POST',body:{id:await hash(state),empresa_id:data.empresa,usuario_id:user.id,expira_em:new Date(Date.now()+600000).toISOString()}});
    const target=new URL('https://www.instagram.com/oauth/authorize');target.search=new URLSearchParams({client_id:env.IG_APP_ID,redirect_uri:redirect,response_type:'code',scope:'instagram_business_basic,instagram_business_content_publish',state,force_reauth:'true'}).toString();return json({url:target.href});
   }
   const conn=await connection(data.empresa),token=await accessToken(conn);
   if(data.action==='publication'){
    if(!uuid.test(data.id||''))return json({error:'Publicação inválida.'},400);
    const [job]=await rest('auto_instagram_publicacoes?id=eq.'+data.id+'&empresa_id=eq.'+data.empresa);
    if(!job)return json({error:'Publicação não encontrada.'},404);
    if(['publicando','incerto'].includes(job.status)&&job.container_id){
     const state=await graph(job.container_id+'?fields=status_code',token);
     if(state.status_code==='PUBLISHED'){await setJob(job.id,{status:'publicado',erro:null});job.status='publicado';}
    }
    return json({id:job.id,status:job.status,permalink:job.permalink,erro:job.erro});
   }
   if(data.action!=='publish')return json({error:'Ação indisponível.'},400);
   if(!uuid.test(data.id||'')||!uuid.test(data.veiculo||'')||typeof data.legenda!=='string'||data.legenda.length>2200||!Array.isArray(data.fotos)||data.fotos.length<1||data.fotos.length>4||data.fotos.some(path=>typeof path!=='string'||!path.startsWith(data.empresa+'/')||!new RegExp('^'+data.empresa+'/[a-f0-9-]{36}$').test(path)))return json({error:'Confira a prévia, a legenda e as fotos.'},400);
   const [car]=await rest('auto_veiculos?id=eq.'+data.veiculo+'&empresa_id=eq.'+data.empresa+'&status=eq.disponivel&publicado=eq.true');
   if(!car)return json({error:'Veículo indisponível para publicação.'},409);
   const valid=await rest('rpc/auto_ig_validar_fotos',{method:'POST',body:{p_empresa:data.empresa,p_fotos:data.fotos}});if(!valid)return json({error:'As fotos para Instagram precisam ser JPEG, com até 2 MB cada, e pertencer à loja.'},400);
   const claim=await rest('rpc/auto_ig_reservar',{method:'POST',body:{p_id:data.id,p_empresa:data.empresa,p_veiculo:data.veiculo,p_legenda:data.legenda,p_fotos:data.fotos}});
   const job=claim.publicacao;if(!claim.executar)return json({id:job.id,status:job.status,permalink:job.permalink,erro:job.erro},job.status==='publicado'?200:202);
   let sent=false;
   try{
    let container=job.container_id;
    if(!container){
     const children=[];
     for(const path of data.fotos){const child=await graph(conn.ig_user_id+'/media',token,{image_url:base+'/storage/v1/object/public/automotivo-midia/'+path,...(data.fotos.length>1?{is_carousel_item:true}:{caption:data.legenda})});if(!child.id)throw new Failure(502,'O Instagram não preparou uma foto.');children.push(child.id);}
     container=children[0];if(children.length>1)container=(await graph(conn.ig_user_id+'/media',token,{media_type:'CAROUSEL',children:children.join(','),caption:data.legenda})).id;
     if(!container)throw new Failure(502,'O Instagram não preparou a publicação.');await setJob(job.id,{container_id:container});
    }
    const state=await graph(container+'?fields=status_code',token);
    if(state.status_code==='PUBLISHED'){await setJob(job.id,{status:'publicado'});return json({id:job.id,status:'publicado'});}
    if(['ERROR','EXPIRED'].includes(state.status_code))throw new Failure(502,'O Instagram não aceitou a mídia. Prepare uma nova prévia.');
    if(state.status_code!=='FINISHED'){await setJob(job.id,{status:'aguardando',lease_ate:new Date(0).toISOString()});return json({id:job.id,status:'aguardando'},202);}
    await setJob(job.id,{status:'publicando'});sent=true;
    const published=await graph(conn.ig_user_id+'/media_publish',token,{creation_id:container});
    if(!published.id)throw new Failure(502,'A confirmação de publicação não chegou.');
    let permalink=null;try{permalink=(await graph(published.id+'?fields=permalink',token)).permalink||null;}catch{}
    await setJob(job.id,{status:'publicado',media_id:published.id,permalink});return json({id:job.id,status:'publicado',permalink});
   }catch(error){
    await setJob(job.id,{status:sent?'incerto':'erro',erro:sent?'Confira o Instagram antes de repetir. A confirmação não foi recebida.':'Não foi possível preparar a publicação.'}).catch(()=>{});
    if(sent)return json({id:job.id,status:'incerto',erro:'Confira o Instagram antes de repetir. A confirmação não foi recebida.'},202);
    throw error;
   }
  }catch(error){return json({error:error instanceof Failure?error.message:'Não foi possível concluir a integração. Tente novamente.'},error instanceof Failure?error.status:500);}
 };
}
