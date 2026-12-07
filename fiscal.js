import { renderServiceIssuer, bindServiceIssuer } from './service-issuer.js?v=55';
import { renderContoraPanel, bindContoraPanel } from './contora-fiscal.js?v=53';
import { supabase } from './supabase.js?v=47';

const labels = { draft:'Rascunho', submitting:'Enviando', unknown:'Confirmar envio', scheduled:'Agendada', processing:'Em processamento',
  authorized:'Autorizada', error:'Erro na emissão', cancelled:'Cancelada', cancelling:'Em cancelamento', cancellation_denied:'Cancelamento recusado' };
const money = value => new Intl.NumberFormat('pt-BR',{ style:'currency', currency:'BRL' }).format(Number(value || 0));
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
const safeUrl = value => { try { const url = new URL(value); return url.protocol === 'https:' ? url.href : ''; } catch { return ''; } };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date());
const dateLabel = value => value ? new Intl.DateTimeFormat('pt-BR').format(new Date(`${value}T12:00:00`)) : '—';

async function fiscalAction(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke('manage-service-invoices', { body:{ action, ...payload } });
  if (error) {
    const detail = await error.context?.json?.().catch(() => null);
    throw new Error(detail?.error || error.message || 'Não foi possível acessar o serviço fiscal.');
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export function serviceAmount(quote) {
  const sum = (quote.items || []).filter(item => ['service','visit'].includes(item.itemType))
    .reduce((value,item) => value + Number(item.quantity) * Number(item.unitPrice), 0);
  return Number(quote.subtotal) > 0 ? Math.max(0, Math.round(Math.min(sum, sum * Number(quote.total) / Number(quote.subtotal)) * 100) / 100) : 0;
}

function candidates(state, existingId, environment) {
  return state.tickets.flatMap(ticket => (ticket.quotes || []).filter(quote => quote.status === 'approved' && serviceAmount(quote) > 0 &&
    ['received','confirmed'].includes(quote.payment?.status) && !state.serviceInvoices.some(note => note.quote_id === quote.id && note.id !== existingId &&
      (!environment || note.environment === environment)))
    .map(quote => ({ ticket, quote })));
}

function documents(note) {
  return [['pdf_url','PDF'],['xml_url','XML']].map(([key,label]) => safeUrl(note[key]) ?
    `<a class="button secondary" href="${esc(safeUrl(note[key]))}" target="_blank" rel="noopener noreferrer">${label}</a>` : '').join('');
}

export function renderClientInvoices(state, ticket) {
  const notes = (state.serviceInvoices || []).filter(note => note.ticket_id === ticket._dbId && note.environment === 'production' && ['authorized','cancellation_denied'].includes(note.status));
  return notes.length ? `<section class="fiscal-client"><h3>Notas fiscais</h3>${notes.map(note => `<article><div><strong>NFS-e ${esc(note.number || '')}</strong><small>${dateLabel(note.effective_date)} · ${money(note.value)}</small></div><div class="page-actions">${documents(note)}</div></article>`).join('')}</section>` : '';
}

export function renderFiscalPanel({ state, user }) {
  const notes = state.serviceInvoices || [];
  const authorized = notes.filter(note => ['authorized','cancellation_denied'].includes(note.status) && note.environment === 'production');
  const pending = notes.filter(note => !['authorized','cancellation_denied','cancelled'].includes(note.status));
  return `<div class="page-head"><div><span class="eyebrow">Emissão fiscal</span><h1>Notas fiscais</h1></div><div class="page-actions"><button class="button secondary" type="button" data-fiscal-setup>Como funciona a emissão</button></div></div>
    ${user.role === 'admin' ? `<section class="surface fiscal-list"><div class="section-head"><div><span class="eyebrow">Em adaptação</span><h2>Emissores de NFS-e e NF-e</h2><p>Os emissores rodavam no servidor antigo e estão sendo refeitos para esta versão do app. Nenhuma nota real foi emitida por eles. Até lá, emita as notas pelo portal da prefeitura ou pelo seu emissor de costume.</p></div></div></section>` : ''}
    ${notes.length ? `<details class="surface fiscal-provider-option" id="fiscal-asaas"><summary>Histórico da integração anterior</summary>
    <div class="finance-metric-grid fiscal-metrics"><article><span>Notas autorizadas</span><strong>${authorized.length}</strong><small>Ambiente de produção · Asaas</small></article><article><span>Total autorizado</span><strong>${money(authorized.reduce((sum,note) => sum + Number(note.value),0))}</strong><small>Notas fiscais de serviço · Asaas</small></article><article><span>Em acompanhamento</span><strong>${pending.length}</strong><small>Rascunhos, envios e pendências</small></article></div>
    <section class="surface fiscal-list"><div class="section-head"><div><h2>Suas notas</h2><p>Revise os dados antes de enviar para emissão.</p></div></div><div class="table-wrap"><table><thead><tr><th>Data</th><th>Cliente e atendimento</th><th>Nota</th><th>Valor</th><th>Situação</th><th>Ações</th></tr></thead><tbody>${notes.map(note => { const ticket = state.tickets.find(item => item._dbId === note.ticket_id); const client = state.users.find(item => item.id === note.client_id); return `<tr><td>${dateLabel(note.effective_date)}</td><td><strong>${esc(note.recipient_name || client?.name || 'Cliente')}</strong><small>${esc(ticket?.id || '')}</small></td><td>${note.number ? `NFS-e ${esc(note.number)}` : 'Aguardando número'}${note.environment === 'sandbox' ? '<small class="fiscal-test">Teste · sem validade fiscal</small>' : ''}</td><td>${money(note.value)}</td><td><span class="status ${['authorized','cancellation_denied'].includes(note.status) ? 'done' : 'warning'}">${esc(labels[note.status] || note.status)}</span>${note.last_error ? `<small class="fiscal-error">${esc(note.last_error)}</small>` : ''}</td><td><div class="fiscal-actions">${note.status === 'draft' && user.role === 'admin' ? `<button class="button secondary" type="button" data-edit-invoice="${esc(note.id)}">Editar</button><button class="button primary" type="button" data-issue-invoice="${esc(note.id)}">Revisar e emitir</button>` : ''}${note.status !== 'draft' && user.role === 'admin' ? `<button class="button secondary" type="button" data-sync-invoice="${esc(note.id)}">Consultar resultado</button>` : ''}${['authorized','cancellation_denied'].includes(note.status) ? documents(note) : ''}</div></td></tr>`; }).join('')}</tbody></table></div></section>
    </details>` : ''}`;
}

export function bindFiscalPanel(ctx) {
  const { state, user, openModal, rerender, saveState } = ctx;
  const replace = note => { const index = state.serviceInvoices.findIndex(item => item.id === note.id); if (index < 0) state.serviceInvoices.unshift(note); else state.serviceInvoices[index] = note; saveState(); };
  document.querySelector('[data-fiscal-setup]')?.addEventListener('click', () => openModal(`
    <h2>Emitir uma nota de serviço</h2>
    <p class="modal-copy">Em <strong>Nova NFS-e</strong>, informe quem contratou o serviço, a descrição, o valor e os dados fiscais. Salve o rascunho e abra a revisão para conferir os dados.</p>
    <p class="modal-copy">Em <strong>Produção</strong>, confirmar o envio solicita a autorização de uma nota com valor fiscal. Em <strong>Homologação</strong>, o envio é de teste.</p>
    <p class="modal-copy">Acompanhe a resposta na lista de notas. Quando a NFS-e for autorizada, o PDF e o XML ficam disponíveis aqui.</p>
    <button type="button" class="button secondary full" data-modal-close>Entendi</button>`));
  const edit = (id, standalone = false) => {
    if (!state.remote) { openModal('<span class="eyebrow">Modo demonstrativo</span><h2>Preparar uma NFS-e</h2><p class="modal-copy">Na sua conta real, você pode preparar uma nota avulsa ou vinculada a orçamento. A emissão só acontece depois da revisão e confirmação do administrador.</p>'); return; }
    const note = state.serviceInvoices.find(item => item.id === id);
    if (note) standalone = !note.quote_id;
    const options = candidates(state, id, note?.environment);
    if (!standalone && !options.length) { openModal('<h2>Nenhum orçamento disponível</h2><p class="modal-copy">Para preparar uma NFS-e, cadastre um orçamento com itens classificados como serviço ou visita, obtenha a aprovação e confirme o pagamento pelo Asaas.</p>'); return; }
    openModal(`<span class="eyebrow">NFS-e · rascunho</span><h2>${standalone ? 'NFS-e avulsa via Asaas' : note ? 'Editar nota de serviço' : 'Preparar nota de serviço'}</h2><form id="fiscal-draft" class="form-stack">${standalone ? `<p>Você pode salvar antes do pagamento. Para transmitir pelo Asaas, conecte a conta fiscal da LuxDomus.</p><label>Nome ou razão social do tomador<input name="recipient_name" required maxlength="200" value="${esc(note?.recipient_name)}"></label><label>CPF ou CNPJ do tomador<input name="recipient_document" required inputmode="numeric" maxlength="18" value="${esc(note?.recipient_document)}"></label>` : `<label>Orçamento<select name="quote_id" ${note ? 'disabled' : ''}>${options.map(({ ticket,quote }) => `<option value="${esc(quote.id)}" ${note?.quote_id === quote.id ? 'selected' : ''}>${esc(ticket.id)} · ${esc(state.users.find(client => client.id === ticket.clientId)?.name || 'Cliente')}</option>`).join('')}</select></label><p id="fiscal-service-summary" class="fiscal-summary"></p>`}<label>Descrição do serviço<textarea name="service_description" rows="3" maxlength="4000" required>${esc(note?.service_description || '')}</textarea></label><div class="field-grid"><label>Valor do serviço (R$)<input name="value" type="number" min="0.01" step="0.01" value="${esc(note?.value || '')}" required></label><label>Data de emissão<input name="effective_date" type="date" value="${esc(note?.effective_date || today())}" required></label></div><div class="field-grid"><label>Identificação do serviço<select name="service_identifier_type"><option value="code" ${note?.municipal_service_id ? '' : 'selected'}>Código municipal</option><option value="id" ${note?.municipal_service_id ? 'selected' : ''}>ID retornado pelo Asaas</option></select></label><label>Código ou ID do serviço<input name="service_identifier" value="${esc(note?.municipal_service_code || note?.municipal_service_id || '')}" maxlength="80" required></label></div><label>Nome do serviço municipal<input name="municipal_service_name" value="${esc(note?.municipal_service_name || '')}" maxlength="255" required></label><div class="field-grid"><label>ISS (%)<input name="iss" type="number" min="0" max="100" step="0.0001" value="${esc(note?.taxes?.iss ?? '')}" required></label><label>Retenção de ISS<select name="retainIss" required><option value="">Selecione</option><option value="false" ${note?.taxes?.retainIss === false ? 'selected' : ''}>Sem retenção</option><option value="true" ${note?.taxes?.retainIss === true ? 'selected' : ''}>ISS retido pelo tomador</option></select></label></div><label>Deduções da base de ISS (R$)<input name="deductions" type="number" min="0" step="0.01" value="${esc(note?.deductions ?? 0)}" required></label><details class="fiscal-tax-details"><summary>Outros tributos e informações fiscais</summary><div class="field-grid">${['pis','cofins','csll','inss','ir'].map(key => `<label>${key.toUpperCase()} (%)<input name="${key}" type="number" min="0" max="100" step="0.0001" value="${esc(note?.taxes?.[key] ?? 0)}" required></label>`).join('')}</div><div class="field-grid">${[['nbsCode','Código NBS'],['taxSituationCode','Situação tributária IBS/CBS'],['taxClassificationCode','Classificação tributária IBS/CBS'],['operationIndicatorCode','Indicador de operação']].map(([key,label]) => `<label>${label}<input name="${key}" value="${esc(note?.taxes?.[key] || '')}" maxlength="40"></label>`).join('')}</div><small>Preencha os campos adicionais exigidos pelo município e pelo enquadramento tributário com orientação da contabilidade.</small></details><label>Observações<textarea name="observations" rows="2" maxlength="2000">${esc(note?.observations || '')}</textarea></label><div id="fiscal-form-error" role="alert"></div><button class="button primary full" type="submit">Salvar rascunho</button><small>O rascunho não emite a nota. A confirmação acontece na próxima etapa.</small></form>`, (root, close) => {
      const form = root.querySelector('#fiscal-draft');
      const update = () => { const selected = options.find(item => item.quote.id === form.elements.quote_id.value); if (!selected) return;
        const amount = serviceAmount(selected.quote);
        root.querySelector('#fiscal-service-summary').textContent = `${money(amount)} em serviços e visitas, considerando o desconto proporcional do orçamento. Materiais ficam fora da NFS-e.`;
        form.elements.value.max = amount;
        if (!note) { form.elements.value.value = amount; form.elements.service_description.value = selected.quote.items.filter(item => ['service','visit'].includes(item.itemType)).map(item => item.description).join('; '); }
      };
      if (!standalone) { form.elements.quote_id.addEventListener('change',update); update(); }
      form.addEventListener('submit',async event => {
        event.preventDefault(); const button = form.querySelector('[type="submit"]'); button.disabled = true;
        try {
          const data = new FormData(form); const taxes = { ...(note?.taxes || {}) };
          for (const key of ['nbsCode','taxSituationCode','taxClassificationCode','operationIndicatorCode']) { const value = String(data.get(key) || '').trim(); if (value) taxes[key] = value; else delete taxes[key]; }
          for (const key of ['iss','pis','cofins','csll','inss','ir']) taxes[key] = Number(data.get(key));
          taxes.retainIss = data.get('retainIss') === 'true';
          const type = data.get('service_identifier_type');
          const result = await fiscalAction('save_draft', { id:note?.id, kind:standalone ? 'standalone' : 'quote', recipient_name:data.get('recipient_name'), recipient_document:data.get('recipient_document'), quote_id:note?.quote_id || data.get('quote_id'), draft:{
            service_description:data.get('service_description'), value:Number(data.get('value')), effective_date:data.get('effective_date'),
            municipal_service_code:type === 'code' ? data.get('service_identifier') : '', municipal_service_id:type === 'id' ? data.get('service_identifier') : '',
            municipal_service_name:data.get('municipal_service_name'), deductions:Number(data.get('deductions')), observations:data.get('observations'), taxes } });
          replace(result.invoice); close(); rerender();
        } catch (error) { root.querySelector('#fiscal-form-error').textContent = error.message; button.disabled = false; }
      });
    });
  };
  document.querySelectorAll('[data-edit-invoice]').forEach(button => button.addEventListener('click',() => edit(button.dataset.editInvoice)));
  document.querySelectorAll('[data-issue-invoice]').forEach(button => button.addEventListener('click',() => {
    const note = state.serviceInvoices.find(item => item.id === button.dataset.issueInvoice);
    const client = state.users.find(item => item.id === note.client_id);
    openModal(`<span class="eyebrow">${note.environment === 'sandbox' ? 'Teste · sem validade fiscal' : 'Emissão de NFS-e'}</span><h2>Conferir e emitir</h2><dl class="fiscal-review"><dt>Cliente</dt><dd>${esc(note.recipient_name || client?.name || 'Cliente')}<small>${esc(note.recipient_document || client?.taxId || 'CPF/CNPJ não cadastrado')}</small></dd><dt>Valor</dt><dd>${money(note.value)}</dd><dt>Data</dt><dd>${dateLabel(note.effective_date)}</dd><dt>Serviço</dt><dd>${esc(note.municipal_service_code || note.municipal_service_id)} · ${esc(note.municipal_service_name)}</dd><dt>Descrição</dt><dd>${esc(note.service_description)}</dd><dt>Tributos</dt><dd>${['iss','pis','cofins','csll','inss','ir'].map(key => `${key.toUpperCase()}: ${note.taxes[key]}%`).join(' · ')}<small>${note.taxes.retainIss ? 'ISS retido' : 'ISS sem retenção'} · Deduções: ${money(note.deductions)}</small></dd></dl><form id="fiscal-issue-form" class="form-stack"><label class="consent-check"><input type="checkbox" required><span>Conferi os dados do cliente, do serviço e os tributos com as informações da contabilidade.</span></label><div id="fiscal-issue-error" role="alert"></div><button type="submit" class="button primary full">${note.environment === 'sandbox' ? 'Enviar nota de teste' : 'Confirmar e emitir NFS-e'}</button></form>`, (root, close) => {
      root.querySelector('form').addEventListener('submit',async event => {
        event.preventDefault(); const submit = root.querySelector('[type="submit"]'); submit.disabled = true; submit.textContent = 'Enviando…';
        try { const result = await fiscalAction('issue', { id:note.id, confirmed:true }); replace(result.invoice); close(); rerender(); }
        catch (error) { root.querySelector('#fiscal-issue-error').textContent = error.message; submit.textContent = 'Atualizar lista'; submit.type = 'button'; submit.disabled = false; submit.onclick = async () => { close(); await ctx.refresh(); rerender(); }; }
      });
    });
  }));
  document.querySelectorAll('[data-sync-invoice]').forEach(button => button.addEventListener('click',async () => {
    button.disabled = true; button.textContent = 'Consultando…';
    try { const result = await fiscalAction('sync',{ id:button.dataset.syncInvoice }); replace(result.invoice); rerender(); }
    catch (error) { alert(error.message); button.disabled = false; button.textContent = 'Consultar resultado'; }
  }));
}
