import { clientDirectory, projectClient } from './client-records.js?v=50';
import { summarizeWorkProject } from './projects-data.js?v=61';

const projectStatuses = { planned:'Planejada', active:'Em execução', paused:'Pausada', completed:'Concluída', archived:'Arquivada' };
const stageStatuses = { pending:'A iniciar', in_progress:'Em andamento', completed:'Concluída', cancelled:'Cancelada' };
const entryKinds = { receipt:'Recebimento', material:'Material', labor:'Mão de obra', transport:'Transporte', third_party:'Terceiros', other:'Outro' };
const entryStatuses = { paid:'Realizado', pending:'Pendente', cancelled:'Cancelado' };
const uiByUser = new Map();
const moneyFormat = new Intl.NumberFormat('pt-BR',{ style:'currency',currency:'BRL' });
const numberFormat = new Intl.NumberFormat('pt-BR',{ maximumFractionDigits:2 });
const esc = (value = '') => String(value ?? '').replace(/[&<>"']/g, character => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[character]));
const list = (state,key) => Array.isArray(state?.[key]) ? state[key] : [];
const money = value => moneyFormat.format(Number.isFinite(Number(value)) ? Number(value) : 0);
const contractLabel = value => value == null ? 'A definir' : money(value);
const number = value => numberFormat.format(Number.isFinite(Number(value)) ? Number(value) : 0);
function uiFor(user) {
  if (!uiByUser.has(user.id)) uiByUser.set(user.id,{ projectId:null,query:'',status:'open' });
  return uiByUser.get(user.id);
}
function today() {
  const parts = new Intl.DateTimeFormat('en-CA',{ timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit' }).formatToParts(new Date());
  return ['year','month','day'].map(type => parts.find(part => part.type === type)?.value).join('-');
}
function dateLabel(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return 'Não informada';
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC'}).format(date) : 'Não informada';
}
function text(value,label,max,required = false) {
  const result = String(value ?? '').trim();
  if ((required && !result) || result.length>max) throw new Error(`Confira o campo ${label}.`);
  return result;
}
function amount(value,label,{positive = false,max = 999999999999.99} = {}) {
  const result = Number(value);
  if (!Number.isFinite(result) || result<0 || (positive && result<=0) || result>max) throw new Error(`Informe um valor válido em ${label}.`);
  return result;
}
function dateValue(value,label,{required = false} = {}) {
  const result = String(value || '');
  if (!result && !required) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) throw new Error(`Confira a data de ${label}.`);
  const parsed = new Date(`${result}T12:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10)!==result) throw new Error(`Confira a data de ${label}.`);
  return result;
}
function options(labels,value) { return Object.entries(labels).map(([key,label]) => `<option value="${key}" ${key===value ? 'selected' : ''}>${esc(label)}</option>`).join(''); }
function badge(status,labels = projectStatuses) {
  const tone = ['completed','paid'].includes(status) ? 'done' : ['active','in_progress','pending'].includes(status) ? 'warning' : ['cancelled','void'].includes(status) ? 'error' : 'soft';
  return `<span class="status ${tone}">${esc(labels[status] || status || 'Não informado')}</span>`;
}
function clientName(state,id) { return id ? projectClient(state,id)?.name || 'Cliente não localizado' : 'Sem cliente vinculado'; }
function propertyName(state,id) { return list(state,'properties').find(property => property.id===id)?.name || 'Sem imóvel vinculado'; }
function employeeName(state,id) { return list(state,'employeeRecords').find(employee => employee.id===id)?.fullName || 'Funcionário não localizado'; }
function compatibleProperty(property,clientId) {
  return Boolean(clientId) && (property.ownerId===clientId || property.memberIds?.includes(clientId) || property.access?.some(access => access.userId===clientId));
}
function projectById(ctx,id) { return list(ctx.state,'workProjects').find(project => project.id===id); }
function errorBox() { return '<p class="projects-error" data-project-error role="alert" hidden></p>'; }
function showError(root,error) {
  const box = root.querySelector('[data-project-error]');
  if (box) { box.textContent=error?.message || 'Não foi possível concluir. Tente novamente.';box.hidden=false; }
}
function pageHead(title,copy,actions = '') {
  return `<div class="page-head"><div><span class="eyebrow">Execução e resultado</span><h1>${esc(title)}</h1><p>${esc(copy)}</p></div>${actions ? `<div class="page-actions">${actions}</div>` : ''}</div>`;
}
function metric(label,value,copy = '',tone = '') {
  return `<article class="${tone}"><span>${esc(label)}</span><strong>${esc(value)}</strong>${copy ? `<small>${esc(copy)}</small>` : ''}</article>`;
}
function summaryFor(ctx,project) { return summarizeWorkProject({state:ctx.state,project,financeEntries:ctx.financeEntries}); }
function projectCard(ctx,project) {
  const summary = summaryFor(ctx,project);
  return `<article class="surface projects-card"><header><div><small>${esc(clientName(ctx.state,project.clientId))}</small><h2>${esc(project.name)}</h2></div>${badge(project.status)}</header><p>${esc(project.propertyId ? propertyName(ctx.state,project.propertyId) : 'Obra sem imóvel vinculado')}</p><div class="projects-card-progress"><div><span>Etapas concluídas</span><strong>${summary.stageCompleted || 0}/${summary.stageTotal || 0}</strong></div><progress value="${Number(summary.stageProgress) || 0}" max="100" aria-label="Progresso de ${esc(project.name)}"></progress></div><dl><div><dt>Contrato</dt><dd>${contractLabel(project.contractValue)}</dd></div><div><dt>Resultado estimado do contrato</dt><dd class="${Number(summary.estimatedResult)<0 ? 'negative-text' : ''}">${money(summary.estimatedResult)}</dd></div></dl><footer><span>${project.endOn ? `Previsão: ${esc(dateLabel(project.endOn))}` : 'Prazo a definir'}</span><button class="button secondary" type="button" data-project-open="${esc(project.id)}">Abrir obra</button></footer></article>`;
}
function renderList(ctx) {
  const ui = uiFor(ctx.user);
  const all = list(ctx.state,'workProjects');
  const active = all.filter(project => project.status==='active');
  const query = ui.query.toLocaleLowerCase('pt-BR');
  const projects = all.filter(project => (ui.status==='all' || (ui.status==='open' ? !['completed','archived'].includes(project.status) : project.status===ui.status))
    && `${project.name} ${clientName(ctx.state,project.clientId)} ${project.responsibleName || ''}`.toLocaleLowerCase('pt-BR').includes(query));
  return `${pageHead('Obras','Etapas, chamados, materiais e custos reunidos por obra.','<button class="button primary" type="button" data-project-add>Nova obra</button>')}
    <div class="metric-grid projects-overview">${metric('Em execução',String(active.length),'Obras com andamento ativo')}${metric('Valor dos contratos',money(all.filter(project => project.status!=='archived').reduce((sum,project) => sum+Number(project.contractValue || 0),0)),'Obras não arquivadas')}${metric('Obras cadastradas',String(all.length),'Histórico da LuxDomus')}</div>
    <section class="projects-list-section" aria-label="Lista de obras"><form class="projects-filters" data-project-filter><label>Buscar obra<input name="query" value="${esc(ui.query)}" placeholder="Obra, cliente ou responsável" maxlength="180"></label><label>Situação<select name="status"><option value="open" ${ui.status==='open' ? 'selected' : ''}>Em planejamento e execução</option><option value="all" ${ui.status==='all' ? 'selected' : ''}>Todas</option>${options(projectStatuses,ui.status)}</select></label><button class="button secondary" type="submit">Filtrar</button></form>${errorBox()}${projects.length ? `<div class="projects-grid">${projects.map(project => projectCard(ctx,project)).join('')}</div>` : `<div class="empty">${all.length ? 'Nenhuma obra encontrada para este filtro.' : 'Cadastre a primeira obra para organizar a execução e acompanhar seu resultado.'}</div>`}</section>`;
}
function renderStages(ctx,project,summary) {
  const stages = list(ctx.state,'workProjectStages').filter(stage => stage.projectId===project.id).slice().sort((a,b) => Number(a.sortOrder)-Number(b.sortOrder) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  return `<section class="surface projects-section"><div class="section-head"><div><h2>Etapas da obra</h2><p>${summary.stageTotal ? `${summary.stageCompleted} de ${summary.stageTotal} etapas concluídas` : 'Organize a execução do início à entrega.'}</p></div><button class="button secondary" type="button" data-project-stage-add="${esc(project.id)}">Adicionar etapa</button></div>${stages.length ? `<div class="projects-stages">${stages.map(stage => `<article class="projects-stage ${stage.status==='cancelled' ? 'projects-muted' : ''}"><div class="projects-stage-order">${esc(stage.sortOrder ?? 0)}</div><div><header><h3>${esc(stage.name)}</h3>${badge(stage.status,stageStatuses)}</header><p>${stage.responsibleName ? esc(stage.responsibleName) : 'Responsável a definir'}${stage.dueOn ? ` · Prazo: ${esc(dateLabel(stage.dueOn))}` : ''}</p>${stage.dueOn && stage.dueOn<today() && !['completed','cancelled'].includes(stage.status) ? '<span class="projects-overdue">Prazo ultrapassado</span>' : ''}${stage.notes ? `<p class="projects-preserve">${esc(stage.notes)}</p>` : ''}</div><div class="work-record-actions"><button class="button ghost" type="button" data-project-stage-edit="${esc(stage.id)}">Editar</button><button type="button" class="button ghost danger" data-work-record-remove="${esc(stage.id)}" data-record-type="stage">Excluir</button></div></article>`).join('')}</div>` : '<div class="empty">Adicione etapas como infraestrutura, passagem de cabos, instalação e testes.</div>'}</section>`;
}
function renderTickets(ctx,project,summary) {
  const ids = new Set(summary.linkedTicketIds || []);
  const tickets = list(ctx.state,'tickets').filter(ticket => ids.has(ticket._dbId || ticket.id));
  return `<section class="surface projects-section"><div class="section-head"><div><h2>Chamados vinculados</h2><p>Recebimentos, despesas e baixas de estoque desses chamados compõem o resultado da obra.</p></div><button class="button secondary" type="button" data-project-ticket-add="${esc(project.id)}">Vincular chamado</button></div>${tickets.length ? `<div class="projects-linked-list">${tickets.map(ticket => `<article><div><strong>${esc(ticket.id)}</strong><p>${esc(ticket.description)}</p><small>${esc(ticket.status || '')}</small></div><button class="button ghost" type="button" data-project-ticket-remove="${esc(ticket._dbId || ticket.id)}" data-project-id="${esc(project.id)}">Desvincular</button></article>`).join('')}</div>` : '<div class="empty">Vincule os chamados desta obra para reunir os valores e os materiais já registrados no app.</div>'}</section>`;
}
function renderSourceRows(rows) {
  return rows.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Descrição / origem</th><th>Situação</th><th>Valor</th></tr></thead><tbody>${rows.map(row => `<tr><td>${esc(dateLabel(String(row.occurredOn || '').slice(0,10)))}</td><td><strong>${esc(row.description || 'Lançamento')}</strong><small>${esc(row.source || 'Chamado')}</small></td><td>${badge(row.status,entryStatuses)}</td><td class="${row.direction==='expense' ? 'negative-text' : 'positive-text'}">${row.direction==='expense' ? '− ' : '+ '}${money(row.amount)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nenhum recebimento ou custo encontrado nos chamados vinculados.</div>';
}

function entryName(ctx,entry) {
  const invoice=list(ctx.state,'workInvoiceCosts').find(row=>row.entry_id===(entry.entryId || entry.id));
  if (invoice) return `${invoice.issuer_name} · NF ${invoice.number}`;
  const description=String(entry.description || '');
  const party=description.match(/^(?:pix|pagamento|transferência)\s+(?:(?:enviad[oa]|recebid[oa])\s+)?(?:para|a|de)\s+([^,;]+?)(?:\s*[.,;]\s*(?:cnpj|cpf|instituiç)[\s\S]*|[,;][\s\S]*|$)/i);
  return party ? party[1].trim() : description;
}
function renderMaterialFunds(ctx,project,summary) {
  const extra=summary.extra;
  return `<section class="surface projects-section project-extra" data-material-panel>
    <div class="section-head"><div><h2>Materiais extras</h2><p>Vincule os pagamentos a fornecedores ao dinheiro que o cliente enviou para compras fora do contrato.</p></div>
    <div class="page-actions"><button class="button primary" type="button" data-extra-entry="${esc(project.id)}">Lançar material extra</button>
      <button class="button secondary" type="button" data-material-setup="${esc(project.id)}">Organizar recebimento</button></div></div>
    ${extra.funds.length || extra.unlinked.length || extra.awaiting ? `<dl class="material-balances"><div><dt>Recebido para extras</dt><dd>${money(extra.received)}</dd></div>
      <div><dt>Pago a fornecedores</dt><dd>${money(extra.paid)}</dd></div>
      ${extra.awaiting ? `<div><dt>Extras a receber</dt><dd>${money(extra.awaiting)}</dd></div>` : ''}
      ${extra.pending ? `<div><dt>Compras a pagar</dt><dd>${money(extra.pending)}</dd></div>` : ''}
      <div><dt>Saldo após as compras</dt><dd class="${extra.available<0?'negative-text':''}">${money(extra.available)}</dd></div></dl>
      ${extra.unlinked.length ? `<details class="material-fund" open><summary>Compras sem recebimento vinculado</summary><ul class="material-purchases">${extra.unlinked.map(({expense,amount})=>`<li><span>${esc(entryName(ctx,expense))}<small>${expense.status==='paid'?'Pago':'A pagar'}</small></span><strong>${money(amount)}</strong></li>`).join('')}</ul></details>`:''}
      ${extra.funds.map(fund=>`<details class="material-fund" ${extra.funds.length===1?'open':''}>
        <summary>${esc(dateLabel(fund.receipt.occurredOn))} · ${esc(entryName(ctx,fund.receipt))} · ${money(fund.received)}</summary>
        ${fund.purchases.length ? `<ul class="material-purchases">${fund.purchases.map(({expense,amount})=>`<li>
          <span><strong>${esc(entryName(ctx,expense))}</strong><small>${esc(dateLabel(expense.occurredOn))} · ${expense.status==='paid'?'Pago':'A pagar'}</small></span>
          <strong>${money(amount)}</strong></li>`).join('')}</ul>` : '<p>Nenhuma compra vinculada a este recebimento.</p>'}
        <div class="material-fund-footer"><span>Saldo deste recebimento <strong>${money(fund.available)}</strong></span>
        <button class="button ghost" type="button" data-material-edit="${esc(fund.receipt.entryId)}">Editar vínculos</button></div></details>`).join('')}`
      : '<p class="projects-footnote">Escolha um recebimento da obra para acompanhar as compras e o saldo disponível.</p>'}</section>`;
}

function materialFundForm(ctx,projectId,initialId='') {
  const project=projectById(ctx,projectId);
  if (!project) return;
  const entries=list(ctx.state,'workProjectEntries').filter(row=>row.projectId===projectId)
    .sort((a,b)=>String(b.occurredOn).localeCompare(String(a.occurredOn)) || String(a.id).localeCompare(String(b.id)));
  const receipts=entries.filter(row=>row.direction==='income' && row.status==='paid');
  if (!receipts.length) {
    ctx.openModal('<h2>Materiais extras</h2><p class="modal-copy">Registre o recebimento do cliente na obra ou importe o comprovante para vincular as compras.</p>');
    return;
  }
  const selected=initialId || (receipts.length===1 ? receipts[0].id : '');
  ctx.openModal(`<span class="eyebrow">${esc(project.name)}</span><h2>Organizar materiais extras</h2>
    <form class="form-stack" data-material-form>${errorBox()}<label>Recebimento do cliente<select name="receipt" required>
      <option value="">Escolha o recebimento</option>${receipts.map(r=>`<option value="${esc(r.id)}" ${selected===r.id?'selected':''}>${money(r.amount)} · ${esc(dateLabel(r.occurredOn))} · ${esc(entryName(ctx,r))}</option>`).join('')}</select></label>
      <div class="material-fields" data-material-fields></div><button class="button primary full" type="submit">Salvar vínculos</button></form>`,
    (root,close)=>{
      const form=root.querySelector('[data-material-form]');
      const fields=form.querySelector('[data-material-fields]');
      const selectedReceipt=()=>receipts.find(r=>r.id===form.elements.receipt.value);
      function updateBalance() {
        const remainder=fields.querySelector('[data-material-balance]');
        if (!remainder) return;
        const applied=[...fields.querySelectorAll('[data-material-check]:checked')].reduce((sum,box)=>{
          const input=box.closest('.material-choice').querySelector('[data-material-amount]');
          return sum+Math.round((Number(input.value)||0)*100);
        },0);
        remainder.textContent=money((Math.round((Number(form.elements.extraAmount.value)||0)*100)-applied)/100);
      }
      function renderChoices() {
        const receipt=selectedReceipt();
        form.querySelector('button[type="submit"]').disabled=!receipt;
        if (!receipt) { fields.innerHTML='';return; }
        const existing=new Map((receipt.allocations || []).map(a=>[a.expenseId,a.amount]));
        const used=new Map();
        for (const other of receipts.filter(r=>r.id!==receipt.id)) {
          for (const a of other.allocations || []) used.set(a.expenseId,(used.get(a.expenseId)||0)+Math.round(a.amount*100));
        }
        const choices=entries.filter(e=>e.direction==='expense' && e.status!=='cancelled').map(e=>{
          const remaining=(Math.round(e.amount*100)-(used.get(e.id)||0))/100;
          if (remaining<=0) return '';
          const value=existing.get(e.id);
          return `<div class="material-choice"><label><input type="checkbox" data-material-check value="${esc(e.id)}" ${value?'checked':''}>
            <span>${esc(entryName(ctx,e))}<small>${esc(dateLabel(e.occurredOn))} · ${money(e.amount)} · ${e.status==='paid'?'Pago':'A pagar'}</small></span></label>
            <label class="material-portion" ${value?'':'hidden'}>Valor vinculado (R$)<input data-material-amount type="number" step="0.01" min="0.01" max="${remaining}" value="${value || remaining}" ${value?'required':'disabled'}></label></div>`;
        }).join('');
        fields.innerHTML=`<label>Valor deste recebimento para extras (R$)<input type="number" name="extraAmount" min="0" max="${receipt.amount}" step="0.01" value="${receipt.extraAmount || receipt.amount}" required></label>
          <small>O restante do recebimento abate o saldo do contrato.</small><fieldset><legend>Compras deste recebimento</legend>
          ${choices || '<p>As despesas disponíveis aparecerão aqui quando forem registradas na obra.</p>'}</fieldset>
          <p class="material-preview">Saldo após as compras <strong data-material-balance></strong></p>`;
        updateBalance();
      }
      renderChoices();
      form.elements.receipt.addEventListener('change',renderChoices);
      fields.addEventListener('change',event=>{
        if (!event.target.matches('[data-material-check]')) return;
        const field=event.target.closest('.material-choice').querySelector('.material-portion');
        const input=field.querySelector('input');
        field.hidden=!event.target.checked;input.disabled=!event.target.checked;input.required=event.target.checked;
        updateBalance();
      });
      fields.addEventListener('input',updateBalance);
      form.addEventListener('submit',event=>{event.preventDefault();submit(form,async()=>{
        const receipt=selectedReceipt();
        if (!receipt) throw new Error('Escolha o recebimento da obra.');
        const extraAmount=amount(form.elements.extraAmount.value,'materiais extras',{max:receipt.amount});
        const purchases=[...fields.querySelectorAll('[data-material-check]:checked')].map(box=>{
          const input=box.closest('.material-choice').querySelector('[data-material-amount]');
          return {expenseId:box.value,amount:amount(input.value,'valor vinculado',{positive:true,max:Number(input.max)})};
        });
        if (!extraAmount && purchases.length) throw new Error('Para devolver o recebimento ao contrato, desmarque as compras vinculadas.');
        await commit(ctx,()=>ctx.api.saveMaterialFund(projectId,receipt,extraAmount,purchases));close();ctx.rerender();
      });});
    });
}
function renderEntries(ctx,project,summary) {
  const entries = list(ctx.state,'workProjectEntries').filter(entry => entry.projectId===project.id).slice().sort((a,b) => String(b.occurredOn).localeCompare(String(a.occurredOn)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const imported = (summary.sourceRows || []).filter(row => !row.entryId && !row.hourAllocationId);
  return `<section class="surface projects-section"><div class="section-head"><div><h2>Valores dos chamados</h2><p>Dados já existentes no financeiro e no estoque. As baixas de materiais são contabilizadas uma única vez por lançamento.</p></div></div>${renderSourceRows(imported)}</section><section class="surface projects-section"><div class="section-head"><div><h2>Lançamentos exclusivos da obra</h2><p>Registre aqui apenas valores que ainda não estão nos chamados vinculados.</p></div><button class="button secondary" type="button" data-project-entry-add="${esc(project.id)}">Novo lançamento</button></div>${entries.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Descrição</th><th>Classificação</th><th>Situação</th><th>Valor</th><th></th></tr></thead><tbody>${entries.map(entry => `<tr class="${entry.status==='cancelled' ? 'projects-muted' : ''}"><td>${esc(dateLabel(entry.occurredOn))}</td><td><strong>${esc(entry.description)}</strong><small>${entry.direction==='income' ? 'Recebimento' : 'Despesa'} da obra</small></td><td>${esc(entryKinds[entry.kind] || entry.kind)}${Number(entry.extraAmount || 0) ? `<small>Material extra · ${money(Number(entry.extraAmount || 0))}</small>` : ''}</td><td>${badge(entry.status,entryStatuses)}</td><td class="${entry.direction==='expense' ? 'negative-text' : 'positive-text'}">${entry.direction==='expense' ? '− ' : '+ '}${money(entry.amount)}</td><td><button class="button ghost" type="button" data-project-entry-edit="${esc(entry.id)}">Editar</button><button class="button ghost danger" type="button" data-project-entry-remove="${esc(entry.id)}">Excluir</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nenhum lançamento exclusivo registrado. Os valores dos chamados vinculados aparecem acima.</div>'}</section>`;
}
function renderHours(ctx,project,summary) {
  const hours = list(ctx.state,'workProjectHours').filter(item => item.projectId===project.id).slice().sort((a,b) => String(b.workedOn).localeCompare(String(a.workedOn)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return `<section class="surface projects-section"><div class="section-head"><div><h2>Horas da equipe</h2><p>${number(summary.allocatedHours)} h atribuídas à obra · custo estimado de ${money(summary.laborCost)}</p></div><button class="button secondary" type="button" data-project-hours-add="${esc(project.id)}">Apontar horas</button></div><p class="projects-note">Informe as horas dedicadas a esta obra e um custo por hora. Os apontamentos não alteram as batidas e não representam salário pago. Informe o custo por hora para considerar a equipe no resultado. Evite repetir mão de obra já lançada no financeiro.</p>${hours.length ? `<div class="table-wrap"><table><thead><tr><th>Funcionário</th><th>Dia</th><th>Horas</th><th>Custo/hora</th><th>Estimativa</th><th>Situação</th><th></th></tr></thead><tbody>${hours.map(item => `<tr class="${item.status==='void' ? 'projects-muted' : ''}"><td><strong>${esc(employeeName(ctx.state,item.employeeId))}</strong>${item.notes ? `<small>${esc(item.notes)}</small>` : ''}</td><td>${esc(dateLabel(item.workedOn))}</td><td>${number(item.hours)} h</td><td>${money(item.hourlyCost)}</td><td>${money(Number(item.hours)*Number(item.hourlyCost))}</td><td>${badge(item.status,{active:'Ativo',void:'Anulado'})}</td><td><button class="button ghost" type="button" data-project-hours-edit="${esc(item.id)}">Editar</button><button type="button" class="button ghost danger" data-work-record-remove="${esc(item.id)}" data-record-type="hours">Excluir</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Atribua as horas efetivamente dedicadas pela equipe a esta obra.</div>'}</section>`;
}
function renderMaterials(ctx,summary) {
  const ids = new Set(summary.linkedTicketIds || []);
  const movements = list(ctx.state,'inventoryMovements').filter(movement => movement.type==='consumption' && ids.has(movement.ticketId));
  return `<section class="surface projects-section"><div class="section-head"><div><h2>Materiais utilizados</h2><p>Baixas do estoque nos chamados vinculados. Seus custos já aparecem nos valores dos chamados.</p></div></div>${movements.length ? `<div class="table-wrap"><table><thead><tr><th>Material</th><th>Quantidade</th><th>Custo registrado</th><th>Chamado</th></tr></thead><tbody>${movements.map(movement => {
    const item = list(ctx.state,'inventoryItems').find(product => product.id===movement.itemId);
    const ticket = list(ctx.state,'tickets').find(item => (item._dbId || item.id)===movement.ticketId);
    return `<tr><td><strong>${esc(item?.name || 'Material não localizado')}</strong></td><td>${number(movement.quantity)} ${esc(item?.unit || 'un.')}</td><td>${money(Number(movement.quantity)*Number(movement.unitCost || 0))}</td><td>${esc(ticket?.id || 'Chamado')}</td></tr>`;
  }).join('')}</tbody></table></div>` : '<div class="empty">Nenhuma baixa de material registrada nos chamados desta obra.</div>'}</section>`;
}
function renderDetail(ctx,project) {
  const summary = summaryFor(ctx,project);
  return `${pageHead(project.name,`${clientName(ctx.state,project.clientId)} · ${project.propertyId ? propertyName(ctx.state,project.propertyId) : 'Sem imóvel vinculado'}`,'<button class="button secondary" type="button" data-project-back>Todas as obras</button><button class="button secondary" type="button" data-project-documents-jump>Documentos e orçamentos</button><button class="button primary" type="button" data-project-edit="'+esc(project.id)+'">Editar obra</button>')}
    <section class="surface projects-hero"><div><div class="projects-hero-status">${badge(project.status)}<span>${project.responsibleName ? `Responsável: ${esc(project.responsibleName)}` : 'Responsável a definir'}</span></div><h2>Visão da obra</h2><p>${project.startOn ? `Início: ${esc(dateLabel(project.startOn))}` : 'Início a definir'}${project.endOn ? ` · Previsão de entrega: ${esc(dateLabel(project.endOn))}` : ''}</p>${project.notes ? `<p class="projects-preserve">${esc(project.notes)}</p>` : ''}</div><div class="projects-hero-progress"><strong>${number(summary.stageProgress)}%</strong><span>Etapas concluídas</span><progress value="${Number(summary.stageProgress) || 0}" max="100" aria-label="Etapas concluídas"></progress></div></section>
    ${project.scope || project.paymentTerms ? `<details class="surface doc-project-terms"><summary>Escopo e condições de pagamento</summary>${project.scope ? `<h3>Escopo da obra</h3><p class="projects-preserve">${esc(project.scope)}</p>` : ''}${project.paymentTerms ? `<h3>Condições de pagamento</h3><p class="projects-preserve">${esc(project.paymentTerms)}</p>` : ''}</details>` : ''}
    <div class="projects-metrics">${metric('Valor contratado',contractLabel(project.contractValue))}${metric('Recebido do contrato',money(summary.contractReceived),'Parcelas do valor contratado')}${metric('Falta receber do contrato',money(summary.remainingContract),'Valor contratado menos parcelas recebidas')}${metric('Custos previstos',money(summary.plannedCosts),'Orçamento de materiais, equipe e outros')}${metric('Custos registrados',money(summary.actualCosts),summary.extra.funds.length ? money(summary.contractCosts)+' do contrato, além das compras extras' : 'Pagos, pendentes e horas atribuídas')}${metric('Resultado estimado do contrato',money(summary.estimatedResult),summary.estimatedMargin===null ? 'Informe o valor do contrato' : `Margem estimada: ${number(summary.estimatedMargin)}%`,Number(summary.estimatedResult)<0 ? 'negative' : 'positive')}</div>
    <div class="projects-budget"><span>Materiais previstos <strong>${money(project.plannedMaterialCost)}</strong></span><span>Equipe prevista <strong>${money(project.plannedLaborCost)}</strong></span><span>Outros previstos <strong>${money(project.plannedOtherCost)}</strong></span><span>Entradas totais <strong>${money(summary.received)}</strong></span><span>Saldo de caixa da obra <strong>${money(summary.cashBalance)}</strong></span></div>
    <p class="projects-footnote">O resultado estimado considera o valor contratado e os custos do contrato. O caixa soma todos os recebimentos da obra e desconta os pagamentos realizados.</p>
    ${errorBox()}${renderMaterialFunds(ctx,project,summary)}${renderStages(ctx,project,summary)}${renderTickets(ctx,project,summary)}${renderEntries(ctx,project,summary)}${renderHours(ctx,project,summary)}${renderMaterials(ctx,summary)}`;
}

export function renderProjectsPanel({ state,user,financeEntries = [] }) {
  if (user?.role!=='admin') return '<section class="surface"><h2>Acesso restrito</h2><p>As obras estão disponíveis para a administração.</p></section>';
  const ctx = {state,user,financeEntries};
  const ui = uiFor(user);
  const project = list(state,'workProjects').find(item => item.id===ui.projectId);
  if (ui.projectId && !project) ui.projectId=null;
  return project ? renderDetail(ctx,project) : renderList(ctx);
}
export function selectWorkProject({state,user},id) {
  if (user?.role!=='admin' || !list(state,'workProjects').some(project=>project.id===id)) return false;
  uiFor(user).projectId=id;
  return true;
}
export function selectedWorkProject({state,user}) {
  if (user?.role !== 'admin') return null;
  return list(state,'workProjects').find(item => item.id === uiFor(user).projectId) || null;
}
async function commit(ctx,operation) {
  const result = await operation();
  try { await ctx.api.refresh(); }
  catch { const error = new Error('Alteração salva. Atualize a página para conferir antes de enviar novamente.');error.saved=true;throw error; }
  return result;
}
async function submit(form,operation) {
  const button = form.querySelector('button[type="submit"]');
  if (!button || button.disabled) return;
  const original = button.textContent;
  button.disabled=true;button.textContent='Salvando…';
  const box = form.querySelector('[data-project-error]');if(box)box.hidden=true;
  let saved=false,uncertain=false;
  try { await operation(); }
  catch(error) {
    saved=error?.saved===true;uncertain=error?.uncertain===true;
    showError(form,uncertain ? new Error('Envio sem confirmação. Atualize a página e confira o histórico antes de tentar novamente.') : error);
  }
  finally {button.disabled=saved||uncertain;button.textContent=saved ? 'Salvo — atualize a página' : uncertain ? 'Confira o histórico — atualize a página' : original;}
}
function modalForm(ctx,html,selector,handler) {
  ctx.openModal(html,(root,close) => {
    const form = root.querySelector(selector);
    form?.addEventListener('submit',event => {event.preventDefault();submit(form,() => handler(form,root,close));});
  });
}
function projectForm(ctx,id) {
  const existing = id ? projectById(ctx,id) : null;
  if (id && !existing) return;
  const clients = clientDirectory(ctx.state);
  const project = existing || { name:'',clientId:null,propertyId:null,responsibleName:'',status:'planned',contractValue:null,plannedMaterialCost:0,plannedLaborCost:0,plannedOtherCost:0,startOn:null,endOn:null,notes:'' };
  const selectedClient = projectClient(ctx.state,project.clientId);
  const profileFor = clientId => clients.find(c => c.id===clientId)?.profileId || null;
  const propertyOptions = clientId => '<option value="">Sem imóvel vinculado</option>'+list(ctx.state,'properties').filter(property => compatibleProperty(property,profileFor(clientId))).map(property => `<option value="${esc(property.id)}" ${project.propertyId===property.id ? 'selected' : ''}>${esc(property.name)}</option>`).join('');
  ctx.openModal(`<span class="eyebrow">Gestão de obras</span><h2>${existing ? 'Editar obra' : 'Nova obra'}</h2><form id="project-form" class="form-stack">${errorBox()}<label>Nome da obra<input name="name" value="${esc(project.name)}" maxlength="180" placeholder="Ex.: Instalações — Residência" required></label><div class="field-grid"><label>Cliente (opcional)<select name="clientId"><option value="">Sem cliente vinculado</option>${clients.map(client => `<option value="${esc(client.id)}" ${client.id===selectedClient?.id ? 'selected' : ''}>${esc(client.name)}</option>`).join('')}</select></label><label>Imóvel<select name="propertyId">${propertyOptions(selectedClient?.id)}</select></label></div><details data-quick-client><summary>Cadastrar um novo cliente aqui</summary><label>Nome da pessoa ou empresa<input data-quick-name maxlength="180" autocomplete="off"></label><button class="button secondary" type="button" data-quick-save>Cadastrar e selecionar</button></details><div class="field-grid"><label>Responsável<input name="responsibleName" value="${esc(project.responsibleName || '')}" maxlength="180" placeholder="Nome do responsável"></label><label>Situação<select name="status">${options(projectStatuses,project.status)}</select></label></div><div class="field-grid"><label>Início<input name="startOn" type="date" value="${esc(project.startOn || '')}"></label><label>Previsão de entrega<input name="endOn" type="date" value="${esc(project.endOn || '')}"></label></div><label>Valor contratado (R$)<input name="contractValue" type="number" min="0" max="999999999999.99" step="0.01" value="${esc(project.contractValue ?? '')}" placeholder="A definir"></label><details class="projects-fieldset"><summary>Escopo e condições de pagamento</summary><label>Escopo da obra<textarea name="scope" maxlength="10000" rows="4">${esc(project.scope || '')}</textarea></label><label>Condições de pagamento<textarea name="paymentTerms" maxlength="5000" rows="3">${esc(project.paymentTerms || '')}</textarea></label></details><fieldset class="projects-fieldset"><legend>Custos previstos</legend><div class="field-grid"><label>Materiais (R$)<input name="plannedMaterialCost" type="number" min="0" step="0.01" value="${Number(project.plannedMaterialCost) || 0}" required></label><label>Equipe (R$)<input name="plannedLaborCost" type="number" min="0" step="0.01" value="${Number(project.plannedLaborCost) || 0}" required></label></div><label>Outros custos (R$)<input name="plannedOtherCost" type="number" min="0" step="0.01" value="${Number(project.plannedOtherCost) || 0}" required></label></fieldset><label>Observações<textarea name="notes" rows="4" maxlength="4000">${esc(project.notes || '')}</textarea></label><button class="button primary full" type="submit">${existing ? 'Salvar alterações' : 'Cadastrar obra'}</button></form>`,(root,close) => {
    const form = root.querySelector('#project-form');
    const quickName=form.querySelector('[data-quick-name]');
    if (quickName) {
      const quickSave=form.querySelector('[data-quick-save]');
      const submitButton=form.querySelector('button[type="submit"]');
      let newId=crypto.randomUUID();
      quickSave.addEventListener('click',async () => {
        const name=quickName.value.trim();
        if (!name) { quickName.focus(); showError(form,new Error('Informe o nome do cliente.')); return; }
        quickSave.disabled=true; submitButton.disabled=true;
        try {
          const client=await ctx.api.createClient({id:newId,name});
          clients.push(client);
          form.elements.clientId.add(new Option(client.name,client.id,true,true));
          form.elements.propertyId.innerHTML=propertyOptions(client.id);
          quickName.value=''; newId=crypto.randomUUID();
          form.querySelector('[data-quick-client]').open=false;
          form.querySelector('[data-project-error]').hidden=true;
        } catch(error) { showError(form,error); }
        finally { quickSave.disabled=false; submitButton.disabled=false; }
      });
    }
    form.elements.clientId.addEventListener('change',() => {form.elements.propertyId.innerHTML=propertyOptions(form.elements.clientId.value);form.elements.propertyId.value='';});
    form.addEventListener('submit',event => {event.preventDefault();submit(form,async () => {
      const data = new FormData(form);
      if (quickName?.value.trim()) throw new Error('Clique em Cadastrar e selecionar para incluir o novo cliente.');
      const clientId=String(data.get('clientId') || '') || null;const propertyId=String(data.get('propertyId') || '') || null;
      if ((clientId && !clients.some(client => client.id===clientId)) || (propertyId && !list(ctx.state,'properties').some(property => property.id===propertyId && compatibleProperty(property,profileFor(clientId))))) throw new Error('Confira o cliente e o imóvel da obra.');
      const status=String(data.get('status'));if(!Object.hasOwn(projectStatuses,status))throw new Error('Confira a situação da obra.');
      const startOn=dateValue(data.get('startOn'),'início');const endOn=dateValue(data.get('endOn'),'entrega');if(startOn&&endOn&&endOn<startOn)throw new Error('A entrega deve ser no início da obra ou depois dele.');
      const rawContractValue = data.get('contractValue');
      const draft={...(existing ? {id:existing.id} : {}),name:text(data.get('name'),'nome',180,true),clientId,...(clients.find(c => c.id===clientId)?.record ? {clientRecordId:clientId} : {}),propertyId,responsibleName:text(data.get('responsibleName'),'responsável',180),status,startOn,endOn,notes:text(data.get('notes'),'observações',4000),contractValue:rawContractValue == null || rawContractValue === '' ? null : amount(rawContractValue,'valor contratado'),scope:text(data.get('scope'),'escopo',10000),paymentTerms:text(data.get('paymentTerms'),'condições de pagamento',5000),plannedMaterialCost:amount(data.get('plannedMaterialCost'),'materiais previstos'),plannedLaborCost:amount(data.get('plannedLaborCost'),'equipe prevista'),plannedOtherCost:amount(data.get('plannedOtherCost'),'outros custos')};
      const saved=await commit(ctx,() => ctx.api.saveProject(draft));if(saved?.id)uiFor(ctx.user).projectId=saved.id;close();ctx.rerender();
    });});
  });
}
function stageForm(ctx,projectId,id) {
  const project=projectById(ctx,projectId);if(!project)return;
  const existing=id ? list(ctx.state,'workProjectStages').find(stage => stage.id===id && stage.projectId===projectId) : null;if(id&&!existing)return;
  const stages=list(ctx.state,'workProjectStages').filter(stage => stage.projectId===projectId);
  const stage=existing || {name:'',responsibleName:project.responsibleName || '',status:'pending',dueOn:null,notes:'',sortOrder:Math.min(1000,stages.reduce((max,item)=>Math.max(max,Number(item.sortOrder)||0),0)+10)};
  modalForm(ctx,`<span class="eyebrow">${esc(project.name)}</span><h2>${existing ? 'Editar etapa' : 'Adicionar etapa'}</h2><form id="project-stage-form" class="form-stack">${errorBox()}<label>Nome da etapa<input name="name" maxlength="180" value="${esc(stage.name)}" placeholder="Ex.: Infraestrutura elétrica" required></label><label>Responsável<input name="responsibleName" maxlength="180" value="${esc(stage.responsibleName || '')}"></label><div class="field-grid"><label>Situação<select name="status">${options(stageStatuses,stage.status)}</select></label><label>Prazo<input name="dueOn" type="date" value="${esc(stage.dueOn || '')}"></label></div><div><label for="project-stage-order">Posição da etapa na lista
    <input id="project-stage-order" name="sortOrder" type="number" min="0" max="1000" step="1" value="${Number(stage.sortOrder)||0}" aria-describedby="project-stage-order-hint" required></label>
    <small id="project-stage-order-hint">Números menores aparecem primeiro. Use 15 para colocar uma etapa entre 10 e 20.</small></div><label>Observações e pendências<textarea name="notes" rows="4" maxlength="2000">${esc(stage.notes || '')}</textarea></label><button class="button primary full" type="submit">Salvar etapa</button></form>`,'#project-stage-form',async(form,root,close) => {
    const data=new FormData(form);const status=String(data.get('status'));if(!Object.hasOwn(stageStatuses,status))throw new Error('Confira a situação da etapa.');
    const sortOrder=amount(data.get('sortOrder'),'ordem',{max:1000});if(!Number.isInteger(sortOrder))throw new Error('A ordem deve ser um número inteiro.');
    const draft={...(existing ? {id:existing.id} : {}),projectId,name:text(data.get('name'),'etapa',180,true),responsibleName:text(data.get('responsibleName'),'responsável',180),status,dueOn:dateValue(data.get('dueOn'),'prazo'),notes:text(data.get('notes'),'observações',2000),sortOrder};
    await commit(ctx,() => ctx.api.saveStage(draft));close();ctx.rerender();
  });
}
function ticketForm(ctx,projectId) {
  const project=projectById(ctx,projectId);if(!project)return;
  const already=new Set(list(ctx.state,'workProjectTickets').map(link=>link.ticketId));
  const client=projectClient(ctx.state,project.clientId);
  const profileId=client?.record ? client.profileId : client?.id;
  const tickets=list(ctx.state,'tickets').filter(ticket => profileId && ticket.clientId===profileId && (!project.propertyId || ticket.propertyId===project.propertyId) && !already.has(ticket._dbId || ticket.id));
  if(!tickets.length){ctx.openModal(`<h2>Nenhum chamado disponível</h2><p class="modal-copy">A obra aceita chamados do mesmo cliente${project.propertyId ? ' e imóvel' : ''}. Cada chamado pode pertencer a uma única obra.</p>`);return;}
  modalForm(ctx,`<span class="eyebrow">${esc(project.name)}</span><h2>Vincular chamado</h2><form id="project-ticket-form" class="form-stack">${errorBox()}<label>Chamado<select name="ticketId" required>${tickets.map(ticket=>`<option value="${esc(ticket._dbId || ticket.id)}">${esc(ticket.id)} — ${esc(ticket.description)}</option>`).join('')}</select></label><p class="projects-note">Os valores e as baixas de estoque já registrados neste chamado serão incluídos no resumo da obra.</p><button class="button primary full" type="submit">Vincular chamado</button></form>`,'#project-ticket-form',async(form,root,close) => {
    const ticketId=String(new FormData(form).get('ticketId') || '');if(!tickets.some(ticket=>(ticket._dbId || ticket.id)===ticketId))throw new Error('Escolha um chamado disponível.');
    await commit(ctx,() => ctx.api.linkTicket(projectId,ticketId));close();ctx.rerender();
  });
}
function unlinkTicket(ctx,projectId,ticketId) {
  const project=projectById(ctx,projectId);if(!project || !list(ctx.state,'workProjectTickets').some(link=>link.projectId===projectId&&link.ticketId===ticketId))return;
  modalForm(ctx,`<h2>Desvincular chamado</h2><p class="modal-copy">O chamado e seus lançamentos serão preservados. Seus valores deixarão de compor o resumo de ${esc(project.name)} até que sejam vinculados novamente.</p><form id="project-ticket-remove-form" class="form-stack">${errorBox()}<button class="button danger full" type="submit">Desvincular da obra</button></form>`,'#project-ticket-remove-form',async(form,root,close)=>{await commit(ctx,()=>ctx.api.unlinkTicket(projectId,ticketId));close();ctx.rerender();});
}
export function entryForm(ctx,projectId,id,bankEntry=null,preferExtra=false) {
  const project=projectById(ctx,projectId);
  if (!project && !bankEntry && !preferExtra) return;
  const existing=id ? list(ctx.state,'workProjectEntries').find(entry=>entry.id===id && entry.projectId===projectId) : null;
  if (id && !existing) return;
  const entry=existing || bankEntry || {direction:'expense',kind:'material',description:'',amount:'',occurredOn:today(),status:'paid'};
  const previous=Number(entry.extraAmount || 0);
  const selected=previous>0 ? (previous===entry.amount?'extra':'split') : (preferExtra || bankEntry?'extra':'contract');
  const expenseKinds=Object.fromEntries(Object.entries(entryKinds).filter(([key])=>key!=='receipt'));
  const kindOptions=direction=>options(direction==='income' ? {receipt:'Recebimento'} : expenseKinds,entry.kind || 'material');
  const invoice=existing && list(ctx.state,'workInvoiceCosts').some(cost=>cost.entry_id===id);
  const requestId=entry.id || crypto.randomUUID();
  const workChoice=!project ? `<label>Obra<select name="projectId" required><option value="">Escolha a obra</option>${list(ctx.state,'workProjects').map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label>` : '';
  const linked=(existing?.allocations?.length || (existing && list(ctx.state,'workProjectEntries').some(row=>row.allocations?.some(a=>a.expenseId===id))));
  ctx.openModal(`<span class="eyebrow">${esc(project?.name || (bankEntry?'Extrato da empresa':'Financeiro'))}</span>
    <h2>${bankEntry?'Vincular movimento à obra':existing?'Editar lançamento':'Novo lançamento da obra'}</h2>
    <form id="project-entry-form" class="form-stack">${errorBox()}${workChoice}
    <div class="field-grid"><label>Tipo<select name="direction" ${bankEntry || invoice?'disabled':''}>
      ${options({expense:'Despesa',income:'Recebimento'},entry.direction)}</select></label>
      <label>Classificação<select name="kind">${kindOptions(entry.direction)}</select></label></div>
    <label>Destino do valor<select name="destination">${options({contract:'Contrato da obra',extra:'Material extra',split:'Dividir entre contrato e material extra'},selected)}</select></label>
    <label class="material-split" data-extra-split ${selected==='split'?'':'hidden'}>Parte de material extra (R$)
      <input name="extraPart" type="number" step="0.01" min="0.01" value="${previous || ''}"></label>
    <p class="projects-note" data-destination-hint></p>
    <label>Descrição<input name="description" maxlength="240" value="${esc(entry.description)}" required></label>
    <div class="field-grid"><label>Valor (R$)<input name="amount" type="number" min="0.01" step="0.01" value="${Number(entry.amount)||''}" ${bankEntry || invoice?'readonly':''} required></label>
    <label>Data<input name="occurredOn" type="date" value="${esc(entry.occurredOn)}" ${bankEntry?'readonly':''} required></label></div>
    <label>Situação<select name="status" ${bankEntry?'disabled':''}>${options(entryStatuses,entry.status)}</select></label>
    <button class="button primary full" type="submit">Salvar lançamento</button></form>`,(root,close)=>{
    const form=root.querySelector('#project-entry-form');
    function updateDestination() {
      const split=form.elements.destination.value==='split';
      form.querySelector('[data-extra-split]').hidden=!split;
      form.elements.extraPart.required=split;
      form.elements.extraPart.max=form.elements.amount.value || '';
      const contract=form.elements.destination.value==='contract';
      const incoming=form.elements.direction.value==='income';
      const hint=form.querySelector('[data-destination-hint]');
      hint.textContent=contract ? (linked?'Ao salvar, os vínculos deste lançamento serão desfeitos.':'O valor entra no controle do contrato da obra.')
        : incoming?'A parte extra fica disponível para compras de material quando o recebimento é realizado.':'A parte extra entra nos custos de materiais extras. Você pode vinculá-la a um recebimento em Materiais extras.';
    }
    form.elements.direction.addEventListener('change',()=>{form.elements.kind.innerHTML=kindOptions(form.elements.direction.value);updateDestination();});
    form.elements.destination.addEventListener('change',updateDestination);
    form.elements.amount.addEventListener('input',updateDestination);
    updateDestination();
    form.addEventListener('submit',event=>{event.preventDefault();submit(form,async()=>{
      const data=new FormData(form);
      const direction=form.elements.direction.value, kind=String(data.get('kind')), status=form.elements.status.value;
      if (!['income','expense'].includes(direction) || !Object.hasOwn(entryKinds,kind) ||
        (direction==='income')!==(kind==='receipt') || !Object.hasOwn(entryStatuses,status)) throw new Error('Confira o tipo, a classificação e a situação do lançamento.');
      const total=amount(data.get('amount'),'valor',{positive:true});
      const dest=data.get('destination');
      const extraAmount=dest==='extra'?total:dest==='split'?amount(data.get('extraPart'),'material extra',{positive:true,max:total}):0;
      if (status==='cancelled' && extraAmount) throw new Error('Para cancelar, retire a destinação de material extra ou use Excluir.');
      const draft={id:existing?.id || bankEntry?.id,requestId,updatedAt:entry.updatedAt,bankId:bankEntry?.id,
        projectId:project?.id || String(data.get('projectId') || ''),direction,kind,status,
        description:text(data.get('description'),'descrição',240,true),amount:total,extraAmount,
        occurredOn:dateValue(data.get('occurredOn'),'lançamento',{required:true})};
      await commit(ctx,()=>ctx.api.saveEntry(draft));close();ctx.rerender();
    });});
  });
}

export function removeWorkRecordForm(ctx,type,item) {
  if (!item) return;
  const [label,subject,impact]=type==='stage'?['etapa',item.name,'O percentual concluído será recalculado pelas etapas restantes.']
    : type==='hours'?['apontamento',dateLabel(item.workedOn)+' · '+number(item.hours)+' h','Essas horas e seu custo sairão do resultado da obra.']
    : ['rascunho de orçamento',item.title,'O rascunho sairá da lista de orçamentos desta obra.'];
  modalForm(ctx,`<h2>Excluir ${label}?</h2><p><strong>${esc(subject)}</strong></p><p class="modal-copy">${impact}</p>
    <form id="remove-work-record" class="form-stack">${errorBox()}<button class="button danger full" type="submit">Excluir ${label}</button></form>`,
    '#remove-work-record',async(form,root,close)=>{await commit(ctx,()=>ctx.api.removeRecord(item,type));close();ctx.rerender();});
}
export function removeEntryForm(ctx,entry,ledger='work') {
  if (!entry) return;
  const invoice=list(ctx.state,'workInvoiceCosts').find(cost=>cost.entry_id===entry.id);
  const linked=entry.allocations?.length || list(ctx.state,'workProjectEntries').some(row=>row.allocations?.some(a=>a.expenseId===entry.id));
  const impact=entry.status==='paid' ? `O saldo de caixa ${entry.direction==='income'?'diminui':'aumenta'} ${money(entry.amount)}.`
    : entry.status==='pending' ? 'O lançamento sai dos valores pendentes.' : 'O lançamento já está cancelado.';
  modalForm(ctx,`<h2>Excluir lançamento?</h2><p><strong>${esc(entry.description)}</strong><br>${esc(dateLabel(entry.occurredOn))} · ${money(entry.amount)}</p>
    <p class="projects-note">${impact} ${linked?'Os vínculos com recebimentos e compras serão desfeitos. ':''}${invoice?'Os itens desta compra também sairão do dossiê. ':''}O arquivo de origem fica disponível para consulta.</p>
    <form id="remove-ledger-item" class="form-stack">${errorBox()}<button class="button danger full" type="submit">Excluir lançamento</button></form>`,
    '#remove-ledger-item',async(form,root,close)=>{await commit(ctx,()=>ctx.api.removeEntry(entry,ledger));close();ctx.rerender();});
}

function hoursForm(ctx,projectId,id) {
  const project=projectById(ctx,projectId);if(!project)return;
  const existing=id ? list(ctx.state,'workProjectHours').find(item=>item.id===id&&item.projectId===projectId) : null;if(id&&!existing)return;
  const employees=list(ctx.state,'employeeRecords').filter(employee=>employee.status==='active' || employee.id===existing?.employeeId);
  if(!employees.length){ctx.openModal('<h2>Cadastre a equipe primeiro</h2><p class="modal-copy">O apontamento de horas utiliza os funcionários cadastrados na aba Equipe.</p>');return;}
  const item=existing || {employeeId:employees[0].id,workedOn:today(),hours:'',hourlyCost:0,notes:'',status:'active'};
  modalForm(ctx,`<span class="eyebrow">${esc(project.name)}</span><h2>${existing ? 'Editar apontamento' : 'Apontar horas da equipe'}</h2><form id="project-hours-form" class="form-stack">${errorBox()}<p class="projects-note">Informe somente as horas dedicadas a esta obra. Informe o custo por hora para considerar estas horas no resultado. Esse custo é uma estimativa e não altera o ponto nem o financeiro. Evite repetir mão de obra já lançada em outro custo.</p><label>Funcionário<select name="employeeId" ${existing?'disabled':''} required>${employees.map(employee=>`<option value="${esc(employee.id)}" ${employee.id===item.employeeId?'selected':''}>${esc(employee.fullName)}</option>`).join('')}</select></label><div class="field-grid"><label>Dia trabalhado<input name="workedOn" type="date" value="${esc(item.workedOn)}" ${existing?'readonly':''} required></label><label>Horas nesta obra<input name="hours" type="number" min="0.01" max="24" step="0.01" value="${Number(item.hours)||''}" required></label></div><label>Custo estimado por hora (R$)<input name="hourlyCost" type="number" min="0" step="0.01" value="${Number(item.hourlyCost)||0}" required></label><label>Observações<textarea name="notes" rows="3" maxlength="1000">${esc(item.notes || '')}</textarea></label>${existing?`<label>Situação<select name="status">${options({active:'Ativo',void:'Anulado'},item.status)}</select></label><small>Para corrigir funcionário ou data, anule este apontamento e cadastre outro.</small>`:''}<button class="button primary full" type="submit">Salvar apontamento</button></form>`,'#project-hours-form',async(form,root,close)=>{
    const data=new FormData(form);const employeeId=existing?.employeeId || String(data.get('employeeId')||'');
    if(!employees.some(employee=>employee.id===employeeId))throw new Error('Confira o funcionário.');
    const status=existing?String(data.get('status')):'active';if(!['active','void'].includes(status))throw new Error('Confira a situação do apontamento.');
    const draft={...(existing?{id:existing.id}:{}),projectId,employeeId,workedOn:existing?.workedOn || dateValue(data.get('workedOn'),'trabalho',{required:true}),hours:amount(data.get('hours'),'horas',{positive:true,max:24}),hourlyCost:amount(data.get('hourlyCost'),'custo por hora'),notes:text(data.get('notes'),'observações',1000),status};
    await commit(ctx,()=>ctx.api.saveHours(draft));close();ctx.rerender();
  });
}

export function bindProjectsPanel({state,user,root=document,openModal,rerender,api,financeEntries=[]}) {
  if(user?.role!=='admin')return;
  const ctx={state,user,root,openModal,rerender,api,financeEntries};const ui=uiFor(user);
  root.querySelector('[data-project-filter]')?.addEventListener('submit',event=>{event.preventDefault();const data=new FormData(event.currentTarget);ui.query=String(data.get('query')||'').slice(0,180);ui.status=String(data.get('status')||'open');rerender();});
  root.querySelectorAll('[data-project-add]').forEach(button=>button.addEventListener('click',()=>projectForm(ctx)));
  root.querySelectorAll('[data-project-open]').forEach(button=>button.addEventListener('click',()=>{if(selectWorkProject(ctx,button.dataset.projectOpen)) rerender();}));
  root.querySelectorAll('[data-project-back]').forEach(button=>button.addEventListener('click',()=>{ui.projectId=null;rerender();}));
  root.querySelectorAll('[data-project-edit]').forEach(button=>button.addEventListener('click',()=>projectForm(ctx,button.dataset.projectEdit)));
  root.querySelectorAll('[data-project-stage-add]').forEach(button=>button.addEventListener('click',()=>stageForm(ctx,button.dataset.projectStageAdd)));
  root.querySelectorAll('[data-project-stage-edit]').forEach(button=>button.addEventListener('click',()=>{const item=list(state,'workProjectStages').find(stage=>stage.id===button.dataset.projectStageEdit);if(item)stageForm(ctx,item.projectId,item.id);}));
  root.querySelectorAll('[data-project-ticket-add]').forEach(button=>button.addEventListener('click',()=>ticketForm(ctx,button.dataset.projectTicketAdd)));
  root.querySelectorAll('[data-project-ticket-remove]').forEach(button=>button.addEventListener('click',()=>unlinkTicket(ctx,button.dataset.projectId,button.dataset.projectTicketRemove)));
  root.querySelectorAll('[data-project-entry-add]').forEach(button=>button.addEventListener('click',()=>entryForm(ctx,button.dataset.projectEntryAdd)));
  root.querySelectorAll('[data-work-record-remove]').forEach(button=>button.addEventListener('click',()=>{
    const type=button.dataset.recordType;
    removeWorkRecordForm(ctx,type,list(state,type==='stage'?'workProjectStages':'workProjectHours').find(e=>e.id===button.dataset.workRecordRemove));
  }));
  root.querySelectorAll('[data-extra-entry]').forEach(button=>button.addEventListener('click',()=>entryForm(ctx,button.dataset.extraEntry,null,null,true)));
  root.querySelectorAll('[data-project-entry-remove]').forEach(button=>button.addEventListener('click',()=>removeEntryForm(ctx,list(state,'workProjectEntries').find(e=>e.id===button.dataset.projectEntryRemove))));
  root.querySelectorAll('[data-project-entry-edit]').forEach(button=>button.addEventListener('click',()=>{const item=list(state,'workProjectEntries').find(entry=>entry.id===button.dataset.projectEntryEdit);if(item)entryForm(ctx,item.projectId,item.id);}));
  root.querySelectorAll('[data-material-setup]').forEach(button=>button.addEventListener('click',()=>materialFundForm(ctx,button.dataset.materialSetup)));
  root.querySelectorAll('[data-material-edit]').forEach(button=>button.addEventListener('click',()=>materialFundForm(ctx,ui.projectId,button.dataset.materialEdit)));
  root.querySelectorAll('[data-project-hours-add]').forEach(button=>button.addEventListener('click',()=>hoursForm(ctx,button.dataset.projectHoursAdd)));
  root.querySelectorAll('[data-project-hours-edit]').forEach(button=>button.addEventListener('click',()=>{const item=list(state,'workProjectHours').find(entry=>entry.id===button.dataset.projectHoursEdit);if(item)hoursForm(ctx,item.projectId,item.id);}));
}
