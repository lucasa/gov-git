import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {createLogin} from '../server/login.mjs';

const origin='https://gov.example.org',issuer='https://login.example.org';
const env={GOV_ORIGIN:origin,GOV_HMAC_SECRET:'secret'.repeat(8),GOV_AUTH_MODE:'social'};
const github={...env,GOV_GITHUB_CLIENT_ID:'app-id',GOV_GITHUB_CLIENT_SECRET:'app-secret'};
const oidc={...env,GOV_OIDC_ISSUER:issuer,GOV_OIDC_CLIENT_ID:'app-id',GOV_OIDC_CLIENT_SECRET:'app-secret',
  GOV_OIDC_ALIASES:JSON.stringify({matrix:'matrix-social'})};
async function call(login,path,headers={},method='GET'){
  const res={writeHead(status,h){this.status=status;this.headers=h;},setHeader(){},end(){}};
  const key=await login({method,headers},res,new URL(path,origin),(code,data)=>{res.status=code;res.data=data;});
  return {...res,key};
}
async function start(login,via){
  const r=await call(login,'/participar-api/entrar?voltar=editor&via='+via);
  const {searchParams:q}=new URL(r.headers.Location);
  const cookie=r.headers['Set-Cookie'][0].split(';')[0];
  assert.equal(q.get('code_challenge_method'),'S256');
  assert.equal(q.get('redirect_uri'),origin+'/participar-api/retorno/'+via);
  return {q,cookie,callback:q.get('redirect_uri')+'?code=abc&state='+q.get('state')};
}
test('O serviço só aceita identidade de proxy por opção explícita',async()=>{
  await assert.rejects(createLogin({...env,GOV_AUTH_MODE:undefined}),/modo de autenticação/);
  await assert.rejects(createLogin({...github,GOV_AUTH_MODE:'proxy'}),/modo de autenticação/);
});

test('GitHub • PKCE, sessão privada, tentativa de uso único e saída',async()=>{
  let started;
  const calls=[];
  const login=await createLogin(github,async(url,options)=>{
    calls.push(String(url));
    if(String(url)==='https://github.com/login/oauth/access_token'){
      const params=new URLSearchParams(options.body);
      assert.equal(params.get('client_secret'),'app-secret');
      assert.equal(createHash('sha256').update(params.get('code_verifier')).digest('base64url'),started.q.get('code_challenge'));
      return Response.json({token_type:'bearer',access_token:'mock-token'});
    }
    assert.equal(String(url),'https://api.github.com/user');
    return Response.json({id:12345,login:'pessoa'});
  });
  assert.equal((await call(login,'/participar-api/minha',{'x-gov-issuer':issuer,'x-gov-subject':'user'})).status,401);
  const attempt=await start(login,'github');
  const wrong=await call(login,attempt.callback+'-invalido',{cookie:attempt.cookie});
  assert.match(wrong.headers.Location,/login=erro/);
  assert.equal(calls.length,0);
  started=await start(login,'github');
  const r=await call(login,started.callback,{cookie:started.cookie});
  assert.equal(r.headers.Location,'/editor/');
  const value=r.headers['Set-Cookie'][1];
  assert.match(value,/HttpOnly; Secure; SameSite=Lax/);
  const cookie=value.split(';')[0];
  const profile=await call(login,'/participar-api/sessao',{cookie});
  assert.equal(profile.data.authenticated,true);
  assert(!/mock-token|pessoa|12345|app-secret/.test(JSON.stringify(profile.data)));
  assert.match((await call(login,'/participar-api/minha',{cookie})).key,/^[a-f0-9]{64}$/);
  assert.match((await call(login,started.callback,{cookie:started.cookie})).headers.Location,/login=erro/);
  assert.equal(calls.length,2);
  assert.equal((await call(login,'/participar-api/sair',{cookie,origin},'POST')).status,403);
  assert.equal((await call(login,'/participar-api/sair',{cookie,origin,'x-gov-session':profile.data.csrf},'POST')).status,200);
  assert.equal((await call(login,'/participar-api/minha',{cookie})).status,401);
});

test('OIDC • verifica assinatura e nonce, inclusive ao escolher uma rede no portal',async()=>{
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const part=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  let nonce,valid=true;
  const login=await createLogin(oidc,async url=>{
    switch(String(url)){
      case issuer+'/.well-known/openid-configuration':return Response.json({issuer,authorization_endpoint:issuer+'/authorize',
        token_endpoint:issuer+'/token',jwks_uri:issuer+'/keys',id_token_signing_alg_values_supported:['RS256']});
      case issuer+'/keys':return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'test',use:'sig',alg:'RS256'}]});
      case issuer+'/token':{
        const now=Math.floor(Date.now()/1000);
        const token=part({alg:'RS256',kid:'test'})+'.'+part({iss:issuer,sub:'private-id',aud:'app-id',nonce,exp:now+300,iat:now});
        const signature=sign('RSA-SHA256',Buffer.from(token),privateKey);
        if(!valid)signature[0]^=1;
        return Response.json({access_token:'demo-token',token_type:'Bearer',id_token:token+'.'+signature.toString('base64url')});
      }
      default:throw new Error('Unexpected URL');
    }
  });
  for(const scenario of ['ok','nonce','signature']){
    const a=await start(login,'matrix');
    assert.equal(a.q.get('kc_idp_hint'),'matrix-social');
    assert.equal(a.q.get('scope'),'openid');
    nonce=scenario==='nonce'?'other':a.q.get('nonce');
    valid=scenario!=='signature';
    const response=await call(login,a.callback,{cookie:a.cookie});
    assert.equal(response.headers.Location,scenario==='ok'?'/editor/':'/editor/?login=erro');
  }
});
