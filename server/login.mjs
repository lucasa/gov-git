import * as oauth from 'openid-client';
import {accountKey} from './ledger.mjs';
import {check} from '../shared/community.mjs';

const sessionName='__Host-govgit',attemptName='__Host-govgit-login';
const loginSeconds=600,sessionSeconds=28800;
const cookie=(name,id,ttl)=>name+'='+id+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+ttl;
function readCookie(req,name){
  const part=(req.headers.cookie||'').split(';').map(p=>p.trim()).find(p=>p.startsWith(name+'='));
  return part?.slice(name.length+1);
}
function insert(store,id,data,ttl){
  for(const [k,v] of store)if(v.expires<=Date.now())store.delete(k);
  check(store.size<10000,'Serviço ocupado.');
  store.set(id,{...data,expires:Date.now()+ttl*1000});
}
function redirect(res,url,cookies){
  res.writeHead(303,{Location:String(url),'Set-Cookie':cookies,'Referrer-Policy':'no-referrer'});
  res.end();
}

async function configure(env,transport){
  const providers=new Map();
  if(env.GOV_GITHUB_CLIENT_ID||env.GOV_GITHUB_CLIENT_SECRET){
    check(env.GOV_GITHUB_CLIENT_ID&&env.GOV_GITHUB_CLIENT_SECRET,'Complete a configuração OAuth do GitHub.');
    const client=new oauth.Configuration({
      issuer:'https://github.com',authorization_endpoint:'https://github.com/login/oauth/authorize',
      token_endpoint:'https://github.com/login/oauth/access_token'
    },env.GOV_GITHUB_CLIENT_ID,env.GOV_GITHUB_CLIENT_SECRET,oauth.ClientSecretPost());
    if(transport)client[oauth.customFetch]=transport;
    providers.set('github',{client,label:'GitHub',github:true});
  }
  if(env.GOV_OIDC_ISSUER||env.GOV_OIDC_CLIENT_ID||env.GOV_OIDC_CLIENT_SECRET){
    check(env.GOV_OIDC_CLIENT_ID&&env.GOV_OIDC_CLIENT_SECRET&&env.GOV_OIDC_ISSUER?.startsWith('https://'),
      'Configure um emissor OIDC HTTPS, ID e segredo.');
    const client=await oauth.discovery(new URL(env.GOV_OIDC_ISSUER),env.GOV_OIDC_CLIENT_ID,
      env.GOV_OIDC_CLIENT_SECRET,oauth.ClientSecretBasic(),{timeout:10,
        ...(transport?{[oauth.customFetch]:transport}:{}),execute:[oauth.enableNonRepudiationChecks]});
    providers.set('oidc',{client,label:'conta social'});
    // Optional Keycloak IdP shortcuts. They select a login screen, never an identity.
    const labels={matrix:'Matrix',fediverso:'Fediverso',facebook:'Facebook',github:'GitHub',x:'X'};
    for(const [id,hint] of Object.entries(JSON.parse(env.GOV_OIDC_ALIASES||'{}'))){
      check(Object.hasOwn(labels,id)&&!providers.has(id)&&typeof hint==='string'&&/^[a-zA-Z0-9_.-]{1,80}$/.test(hint),
        'Revise os atalhos do provedor social.');
      providers.set(id,{client,label:labels[id],hint});
    }
  }
  return providers;
}

async function identify(provider,attempt,url){
  const {client,github}=provider;
  const result=await oauth.authorizationCodeGrant(client,url,{
    expectedState:attempt.state,pkceCodeVerifier:attempt.verifier,
    ...(!github?{expectedNonce:attempt.nonce,idTokenExpected:true}:{})
  });
  if(github){
    const profile=await oauth.fetchProtectedResource(client,result.access_token,
      new URL('https://api.github.com/user'),'GET',undefined,new Headers({'User-Agent':'Gov.git','Accept':'application/vnd.github+json'}));
    check(profile.ok);
    const {id}=await profile.json();
    check(Number.isSafeInteger(id)&&id>0);
    return ['https://github.com',String(id)];
  }
  const {iss,sub}=result.claims();
  check(typeof sub==='string'&&sub.length>0);
  return [iss,sub];
}

export async function createLogin(env,transport){
  const origin=env.GOV_ORIGIN,secret=env.GOV_HMAC_SECRET;
  const providers=await configure(env,transport);
  const proxy=!providers.size;
  check(proxy?env.GOV_AUTH_MODE==='proxy':!env.GOV_AUTH_MODE||env.GOV_AUTH_MODE==='social',
    'Revise o modo de autenticação e as credenciais.');
  const attempts=new Map(),sessions=new Map();
  const choices=Array.from(providers,([id,{label}])=>({id,label}));
  return async function login(req,res,url,send){
    const id=readCookie(req,sessionName);
    let session=sessions.get(id);
    if(session&&session.expires<=Date.now()){sessions.delete(id);session=null;}
    if(proxy){
      // Trusted Unix-socket gateway only. In social mode headers are ignored.
      const issuer=req.headers['x-gov-issuer'],subject=req.headers['x-gov-subject'];
      if(issuer&&subject)session={key:accountKey(secret,issuer,subject)};
    }
    const get=req.method==='GET';
    if(get&&url.pathname==='/participar-api/sessao'){
      return send(200,{proxy,providers:choices,authenticated:Boolean(session),label:session?.label,csrf:session?.csrf});
    }
    if(!proxy&&get&&url.pathname==='/participar-api/entrar'){
      const via=url.searchParams.get('via'),provider=providers.get(via);
      if(!provider)return send(404);
      const destination=url.searchParams.get('voltar')==='editor'?'/editor/':'/#/participar';
      const state=oauth.randomState(),verifier=oauth.randomPKCECodeVerifier(),nonce=oauth.randomNonce();
      const attemptId=oauth.randomState();
      const params={redirect_uri:origin+'/participar-api/retorno/'+via,state,response_type:'code',
        code_challenge:await oauth.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256'};
      if(!provider.github)Object.assign(params,{nonce,scope:'openid'});
      if(provider.hint)params.kc_idp_hint=provider.hint;
      insert(attempts,attemptId,{via,state,verifier,nonce,destination},loginSeconds);
      return redirect(res,oauth.buildAuthorizationUrl(provider.client,params),[cookie(attemptName,attemptId,loginSeconds)]);
    }
    if(!proxy&&get&&url.pathname.startsWith('/participar-api/retorno/')){
      const attemptId=readCookie(req,attemptName),attempt=attempts.get(attemptId);
      attempts.delete(attemptId);
      const cookies=[cookie(attemptName,'',0)];
      try{
        check(attempt&&attempt.expires>Date.now()&&url.origin===origin&&url.pathname==='/participar-api/retorno/'+attempt.via);
        const provider=providers.get(attempt.via);
        const [issuer,subject]=await identify(provider,attempt,url);
        const key=accountKey(secret,issuer,subject),sid=oauth.randomState();
        sessions.delete(id);
        insert(sessions,sid,{key,label:provider.github?'GitHub':'conta social',csrf:oauth.randomState()},sessionSeconds);
        cookies.push(cookie(sessionName,sid,sessionSeconds));
        return redirect(res,attempt.destination,cookies);
      }catch{
        return redirect(res,attempt?.destination==='/editor/'?'/editor/?login=erro':'/?login=erro#/participar',cookies);
      }
    }
    if(!session)return send(401);
    if(!get&&(req.headers.origin!==origin||(!proxy&&req.headers['x-gov-session']!==session.csrf)))return send(403);
    if(!proxy&&req.method==='POST'&&url.pathname==='/participar-api/sair'){
      sessions.delete(id);
      res.setHeader('Set-Cookie',cookie(sessionName,'',0));
      return send(200);
    }
    return session.key;
  };
}
