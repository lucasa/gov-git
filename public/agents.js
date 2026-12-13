import {formatIdentity,publicCredit} from './contributions.js';

const $=id=>document.getElementById(id);
const generator=$('generator'),consent=$('consent'),result=$('result'),validation=$('validation');
const manual=$('manual-copy');
let timer;

function clearOutput(){
  result.hidden=true;
  $('pr-text').textContent='';
  $('credit-text').textContent='';
  $('credit-result').hidden=true;
  validation.textContent='';
  $('note').textContent=consent.checked
    ? 'Você precisará abrir o PR com sua própria conta do GitHub. O histórico do Git é público.'
    : 'O crédito no portal é opcional e começa desativado.';
}

generator.addEventListener('input',clearOutput);
$('generate').addEventListener('click',()=>{
  clearOutput();
  for(const field of generator.querySelectorAll('input[required]')){
    if(!field.value.trim()){validation.textContent='Preencha os três campos de identificação.';field.focus();return;}
  }
  try{
    const data={nome:$('nome').value.trim(),github:$('github').value.trim().replace(/^@/,''),
      agente:$('agente').value.trim(),credito:consent.checked?'sim':'não'};
    $('pr-text').textContent=formatIdentity(data);
    if(consent.checked){
      $('credit-text').textContent=JSON.stringify(publicCredit(data),null,2);
      $('credit-result').hidden=false;
    }
    result.hidden=false;
    $('pr-text').focus();
  }catch(error){validation.textContent=error.message;}
});

function assignment(button){
  const row=button.closest('.assignment');
  return [
    'Ajude o projeto Gov.git seguindo '+new URL('./AGENTS.md',import.meta.url).href+'.',
    'Tarefa federal '+row.dataset.id+' · '+row.querySelector('h3').textContent,
    row.querySelector('p').textContent,
    'Pauta em '+row.querySelector('h3 a').href,
    'Documento inicial em '+row.querySelector('.mission-links a').href,
    'Registre órgão, data, trecho literal e URL. Sem prova suficiente, preserve o estágio da tarefa.',
    'Somente por pull request, com um responsável identificado e sem crédito no portal por padrão.',
    'Use uma branch no seu fork de https://github.com/lucasa/gov-git e abra o PR para main.',
  ].join('\n');
}

function feedback(text){
  clearTimeout(timer);
  $('copied').textContent=text;
  timer=setTimeout(()=>{$('copied').textContent='';},3200);
}

async function copy(button){
  const kind=button.dataset.copy;
  let value;
  if(kind==='guide'){
    try {
      const response=await fetch(new URL('./AGENTS.md',import.meta.url));
      if(!response.ok)throw new Error();
      value=await response.text();
    }catch{feedback('Não foi possível carregar o guia. Abra AGENTS.md.');return;}
  }else if(kind==='task')value=assignment(button);
  else if(kind==='commands')value=document.querySelector('.git-box code').textContent;
  else value=$(kind).textContent;
  if(!value)return;
  try{
    await navigator.clipboard.writeText(value);
    feedback('Texto copiado.');
  }catch{
    const box=manual.querySelector('textarea');
    box.value=value;manual.showModal();box.select();
  }
}
manual.querySelector('button').onclick=()=>manual.close();
manual.addEventListener('close',()=>{manual.querySelector('textarea').value='';});
generator.hidden=false;
for(const button of document.querySelectorAll('[data-copy]')){
  button.hidden=false;
  button.addEventListener('click',()=>copy(button));
}
