import { mascots, portrait } from './mascots.js';

// Simulador didático. Valores em centésimos de USDC. Nenhuma API de pagamento.
const signersDemo = mascots.filter(m => ['capivara','anta','arara'].includes(m.id));
const initialEntries = [
  {label:'Hospedagem do site',amount:-3000,note:'Capivara e Anta'},
  {label:'Doação individual',amount:7500,note:'Entrada'},
  {label:'Doação coletiva',amount:25000,note:'Entrada'},
];
const amountLabel = cents => (cents/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' USDC';

export function donationsPage(root) {
  let entries = [...initialEntries];
  root.innerHTML=`<section class="donations">
    <div class="fund-intro">
      ${portrait('capivara')}
      <div><p class="eyebrow"><i></i> Doações · Demonstração</p>
        <h1>Apoie o Gov.git</h1>
        <p>Veja como a comunidade poderia financiar a hospedagem, a acessibilidade e a manutenção da plataforma.</p>
        <strong>Os dados são fictícios. Não envie dinheiro.</strong>
      </div>
    </div>
    <div class="fund-grid">
      <form class="give">
        <h2>Simule uma doação</h2>
        <p>Escolha um valor em USDC, uma stablecoin vinculada ao dólar, na rede Base.</p>
        <div class="presets" role="group" aria-label="Valores sugeridos em USDC">
          ${[5,10,25,50].map(value=>`<button type="button" data-amount="${value}" aria-pressed="${value===10}">${value} <small>USDC</small></button>`).join('')}
        </div>
        <label for="amount">Valor da simulação</label>
        <div class="amount-field"><input id="amount" name="amount" inputmode="decimal" autocomplete="off" value="10,00" required maxlength="12" aria-describedby="give-status"><b>USDC</b></div>
        <button type="submit" class="button primary">Simular doação</button>
        <p role="status" id="give-status">Sem conexão com carteira ou transferência de fundos.</p>
      </form>
      <div class="fund-wallet">
        <h2>Carteira pública multisig</h2>
        <small>Saldo simulado · Base</small>
        <strong class="fund-total"></strong>
        <div class="demo-address"><span>Endereço fictício e inválido</span><code>DEMO-GOV-GIT-SEM-VALOR</code></div>
        <p>Qualquer pessoa pode acompanhar o extrato. A carteira recebe doações diretamente. Cada saída exige <b>2 de 3 assinaturas</b>.</p>
        <a href="#/doacoes" class="sign-link">Testar assinaturas ↓</a>
      </div>
    </div>
    <section class="ledger">
      <div class="library-head"><h2>Extrato público simulado</h2><button class="jump-link" type="button" data-reset>Reiniciar simulação</button></div>
      <ul class="movements"></ul>
      <p class="local-note">A simulação dura até você sair desta página. Nenhuma operação é registrada em blockchain.</p>
    </section>
    <section class="expense" tabindex="-1">
      <div><p class="eyebrow">Exemplo de saída</p><h2>Revisão de acessibilidade</h2>
        <p>Escolha dois mascotes para autorizar um pagamento fictício de <b>35 USDC</b>.</p>
        <span role="status" id="sign-status"></span></div>
      <div class="signature-area">
        <div class="signatures" role="group" aria-label="Assinantes fictícios">
          ${signersDemo.map(m=>`<button type="button" aria-pressed="false" data-signer="${m.name}">${portrait(m.id)}<span>${m.name}</span></button>`).join('')}
        </div>
        <button class="button primary" data-pay type="button" disabled>Simular pagamento</button>
      </div>
    </section>
  </section>`;
  const form=root.querySelector('.give');
  const field=form.elements.amount;
  const presets=form.querySelectorAll('[data-amount]');
  const feedback=root.querySelector('#give-status');
  const originalText=feedback.textContent;
  const signers=[...root.querySelectorAll('[data-signer]')];
  const pay=root.querySelector('[data-pay]');
  const signatures=root.querySelector('#sign-status');
  const selected=()=>signers.filter(button=>button.getAttribute('aria-pressed')==='true');
  function renderLedger() {
    root.querySelector('.fund-total').textContent=amountLabel(entries.reduce((total,e)=>total+e.amount,0));
    root.querySelector('.movements').innerHTML=entries.map(entry=>`
      <li><span class="direction" aria-hidden="true">${entry.amount>0?'+':'−'}</span>
        <div><strong>${entry.label}</strong><small>${entry.amount>0?entry.note:'Saída · '+entry.note}</small></div>
        <b>${entry.amount>0?'+':'−'} ${amountLabel(Math.abs(entry.amount))}</b></li>`).join('');
  }
  function amount() {
    const value=field.value.trim();
    if (!/^\d{1,5}([.,]\d{1,2})?$/.test(value)) return 0;
    return Math.round(Number(value.replace(',','.'))*100);
  }
  function updateAmount() {
    for (const button of presets) button.setAttribute('aria-pressed',amount()===Number(button.dataset.amount)*100);
    feedback.textContent=originalText;
    field.removeAttribute('aria-invalid');
  }
  for (const button of presets) button.onclick=()=>{
    field.value=button.dataset.amount+',00';
    updateAmount();
  };
  field.oninput=updateAmount;
  form.onsubmit=event=>{
    event.preventDefault();
    const cents=amount();
    if (cents<1 || cents>1000000) {
      feedback.textContent='Informe um valor de 0,01 a 10000 USDC com até duas casas decimais.';
      field.setAttribute('aria-invalid','true');
      field.focus();
      return;
    }
    entries.unshift({label:'Sua doação simulada',amount:cents,note:'Entrada'});
    renderLedger();
    feedback.textContent='Simulação concluída. '+amountLabel(cents)+' adicionados ao extrato fictício.';
  };
  root.querySelector('.sign-link').onclick=event=>{
    event.preventDefault();
    const expense=root.querySelector('.expense');
    expense.focus({preventScroll:true});
    expense.scrollIntoView({block:'center'});
  };
  function updateSigners() {
    const count=selected().length;
    pay.disabled=count<2;
    signatures.textContent=count===0?'Nenhuma assinatura ainda.':count===1?'Falta uma assinatura.':count+' assinaturas. Pagamento autorizado na simulação.';
  }
  for (const signer of signers) signer.onclick=()=>{
    signer.setAttribute('aria-pressed',!selected().includes(signer));
    updateSigners();
  };
  pay.onclick=()=>{
    const approvals=selected();
    if (approvals.length<2 || pay.disabled) return;
    entries.unshift({label:'Revisão de acessibilidade',amount:-3500,note:approvals.map(b=>b.dataset.signer).join(' · ')});
    renderLedger();
    pay.disabled=true;
    for (const signer of signers) signer.disabled=true;
    signatures.textContent='Pagamento simulado. A saída de 35 USDC aparece no extrato.';
  };
  root.querySelector('[data-reset]').onclick=()=>{
    entries=[...initialEntries];
    for (const signer of signers) {
      signer.disabled=false;
      signer.setAttribute('aria-pressed','false');
    }
    form.reset();
    updateAmount();
    updateSigners();
    renderLedger();
    feedback.textContent='Simulação reiniciada. Nenhum valor real foi movimentado.';
  };
  updateSigners();
  renderLedger();
}
