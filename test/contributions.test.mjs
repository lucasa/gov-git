import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {formatIdentity,readIdentity,readCredits,publicCredit,verifyPR} from '../shared/contributions.mjs';

const person={nome:'Nome de teste',github:'conta-teste',agente:'Agente de teste',credito:'sim'};
const pr=(data=person,user={login:'Conta-Teste',type:'User'})=>({body:formatIdentity(data),user});
const one=JSON.stringify([publicCredit(person)]);
const empty='[]';
test('Modelo público não presume crédito nem aceita identificação ausente ou duplicada',async()=>{
  const body=await readFile('.github/PULL_REQUEST_TEMPLATE.md','utf8');
  assert.match(body,/^Crédito no portal: não$/m);
  assert.throws(()=>readIdentity(body));
  assert.equal(readCredits(await readFile('contribuidores.json','utf8')).length>=0,true);
  assert.deepEqual(readIdentity(pr().body.replaceAll('\n','\r\n')),person);
  assert.throws(()=>readIdentity(pr().body+'\nCrédito no portal: não'));
  for(const nome of ['','<script>','Ana\nGitHub: xyz','contato@example.org','https://example.org','11912345678']){
    assert.throws(()=>pr({...person,nome}));
  }
});
test('PR sem crédito não pode inscrever ninguém. Conta de bot pode preparar dados',()=>{
  const guest=pr({...person,credito:'não'},{type:'Bot',login:'assistente[bot]'});
  verifyPR(guest,empty,empty);
  verifyPR(guest,one,one);
  assert.throws(()=>verifyPR(guest,empty,one));
  assert.throws(()=>verifyPR(pr(),empty,empty));
});
test('Inclusão, atualização e retirada são restritas à conta responsável',()=>{
  verifyPR(pr(),empty,one);
  const updated={...person,nome:'Novo pseudônimo'};
  verifyPR(pr(updated),one,JSON.stringify([publicCredit(updated)]));
  verifyPR(pr({...person,credito:'retirar'}),one,empty);
  assert.throws(()=>verifyPR(pr(person,{type:'Bot',login:person.github}),empty,one));
  assert.throws(()=>verifyPR(pr(person,{type:'User',login:'terceiro'}),empty,one));
  assert.throws(()=>verifyPR(pr({...person,credito:'retirar'}),one,one));
  const forged=JSON.stringify([publicCredit(person),publicCredit({...person,github:'outra'})]);
  assert.throws(()=>verifyPR(pr(),empty,forged));
  assert.throws(()=>verifyPR(pr({...person,credito:'retirar'}),forged,empty));
});
test('A lista pública recusa duplicatas, dados extras, scripts e opt-in ausente',()=>{
  const row=publicCredit(person);
  for(const data of [[row,row],[row,{...row,github:'CONTA-TESTE'}],[{...row,email:'privado'}],[{...row,publicar:false}],[{...row,publicar:'sim'}],[{...row,nome:'<img>'}],[{...row,github:'x/other'}]]){
    assert.throws(()=>readCredits(JSON.stringify(data)));
  }
});
