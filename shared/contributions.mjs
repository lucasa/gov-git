// Shared by the GitHub check, the portal's Worker and the local PR assistant.
function requireValue(condition,message){
  if(!condition)throw new Error(message);
}
function label(value,field){
  requireValue(typeof value==='string' && value===value.trim() && value.length<=70 &&
    /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._’'()+-]*$/u.test(value) && /\p{L}/u.test(value) &&
    !/https?:|www\.|\d{7}|^(?:preencher|pendente|seu nome|nome do agente|a definir)$/iu.test(value),
    'Revise '+field+'. Use até 70 caracteres, sem contatos ou links.');
  return value;
}
function login(value){
  requireValue(typeof value==='string' && /^(?!.*--)[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(value),
    'Informe o nome de usuário do GitHub, sem endereço ou e-mail.');
  return value.toLowerCase();
}

export function identity({nome,github,agente,credito}){
  requireValue(['não','sim','retirar'].includes(credito),'Escolha não, sim ou retirar para o crédito no portal.');
  return {nome:label(nome,'o nome ou pseudônimo'),github:login(github),agente:label(agente,'o agente'),credito};
}
export function formatIdentity(data){
  const {nome,github,agente,credito}=identity(data);
  return ['Responsável: '+nome,'GitHub: @'+github,'Agente: '+agente,'Crédito no portal: '+credito].join('\n');
}
export function publicCredit(data){
  const {nome,github,agente,credito}=identity(data);
  requireValue(credito==='sim','Falta autorização para exibir o crédito.');
  return {github,nome,agente,publicar:true};
}

export function readIdentity(body){
  const lines=String(body??'').split(/\r?\n/).map(l=>l.trim());
  function field(key) {
    const matches=lines.filter(line=>line.startsWith(key+':'));
    requireValue(matches.length===1,'Preencha uma única linha para '+key+' no texto do PR.');
    return matches[0].slice(key.length+1).trim();
  }
  return identity({nome:field('Responsável'),github:field('GitHub').replace(/^@/,''),
    agente:field('Agente'),credito:field('Crédito no portal').toLowerCase()});
}

export function readCredits(raw){
  requireValue(typeof raw==='string' && raw.length<=512*1024,'Lista de créditos inválida ou muito grande.');
  const rows=JSON.parse(raw);
  requireValue(Array.isArray(rows),'Use uma lista JSON em contribuidores.json.');
  const seen=new Set();
  return rows.map(row=>{
    requireValue(row?.publicar===true && Object.keys(row).sort().join('|')==='agente|github|nome|publicar',
      'Inclua somente créditos autorizados com github, nome, agente e publicar igual a true.');
    const credit=publicCredit({...row,credito:'sim'});
    requireValue(!seen.has(credit.github),'Há mais de um crédito para a mesma conta.');
    seen.add(credit.github);
    return credit;
  });
}

// Compare by GitHub account so reordering entries cannot disguise other edits.
export function verifyPR(pr,before,after){
  const data=readIdentity(pr.body);
  const index=entries=>new Map(entries.map(row=>[row.github,JSON.stringify(row)]));
  const old=index(readCredits(before)),next=index(readCredits(after));
  const accounts=new Set([...old.keys(),...next.keys()]);
  const changed=[...accounts].filter(key=>old.get(key)!==next.get(key));
  if(data.credito==='não'){
    requireValue(changed.length===0,'Com crédito desativado, mantenha contribuidores.json sem alterações.');
    return;
  }
  requireValue(pr.user?.type==='User' && login(pr.user.login)===data.github,
    'O próprio responsável precisa abrir o PR de crédito com sua conta pessoal do GitHub.');
  requireValue(changed.every(account=>account===data.github),'Altere apenas o seu crédito.');
  if(data.credito==='retirar'){
    requireValue(old.has(data.github)&&!next.has(data.github),'Remova o seu registro de contribuidores.json.');
  } else {
    requireValue(next.get(data.github)===JSON.stringify(publicCredit(data)),
      'O crédito em contribuidores.json precisa corresponder à identificação do PR.');
  }
}
