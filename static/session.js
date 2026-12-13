// The browser only gets a session status and a request nonce. The identity provider
// exchanges its code with the intake server, outside the static site.
export async function connection(base,screen){
  const root=new URL(base,location.href);
  const api=path=>new URL('participar-api/'+path,root);
  const response=await fetch(api('sessao'),{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw new Error('Login indisponível.');
  const session=await response.json();
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
  const draftKey='gov.git:'+root.pathname+':draft-v1';
  function allowExit(){
    try{
      return !localStorage.getItem(draftKey)||confirm('Os rascunhos de participação deste navegador serão removidos. Sair mesmo assim?');
    }catch{return true;}
  }
  function clearLocal(){
    try{localStorage.removeItem(draftKey);sessionStorage.removeItem('gov.git:editor:login');}catch{}
  }
  async function request(path,data){
    const options={cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)};
    if(data)Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json',
      ...(session.csrf?{'X-Gov-Session':session.csrf}:{})},body:JSON.stringify(data)});
    const r=await fetch(api(path),options);
    if(!r.ok){
      if(r.status===401||r.status===403)throw new Error('Entre novamente antes de enviar.');
      if(r.status===409)throw new Error('Outra edição foi salva. Guarde suas alterações e recarregue a página.');
      throw new Error('Não foi possível concluir. Confira os campos e tente novamente.');
    }
    return r.json();
  }
  function render(target,beforeLeave=()=>true){
    const links=document.createElement('div');
    links.className='provider-links';
    const note=document.createElement('p');
    note.className='local-note';
    target.replaceChildren(note,links);
    function addLink(text,url){
      const a=document.createElement('a');
      a.className='button compact';
      a.textContent=text;
      a.href=url;
      a.onclick=event=>{
        if((session.authenticated&&!allowExit())||!beforeLeave(session.authenticated))event.preventDefault();
        else if(session.authenticated)clearLocal();
      };
      links.append(a);
    }
    if(!session.authenticated){
      note.textContent=new URL(location.href).searchParams.get('login')==='erro'?
        'O login não foi concluído. Tente novamente.':'Entre para salvar e enviar pelo Gov.git.';
      if(session.proxy){
        const url=new URL('oauth2/start',root);
        url.searchParams.set('rd',screen==='editor'?root.pathname+'editor/':root.pathname+'#/participar');
        addLink('Entrar',url);
      }else for(const provider of session.providers){
        const url=api('entrar');
        url.searchParams.set('via',provider.id);
        url.searchParams.set('voltar',screen);
        addLink('Entrar com '+provider.label,url);
      }
    }else{
      note.textContent=session.label?'Sessão ativa · '+session.label:'Sessão ativa';
      if(session.proxy)addLink('Sair',new URL('oauth2/sign_out',root));
      else{
        const button=document.createElement('button');
        button.type='button';button.textContent='Sair';button.className='button compact';
        button.onclick=async()=>{
          if(!allowExit()||!beforeLeave(true))return;
          button.disabled=true;
          try{
            await request('sair',{});
            clearLocal();
            location.replace(root.href);
          }catch{button.disabled=false;note.textContent='Não foi possível sair. Tente novamente.';}
        };
        links.append(button);
      }
    }
  }
  return {authenticated:session.authenticated,request,render};
}
