import { supabase } from './supabase.js?v=47';

const escapeHtml = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const brl = value => value == null ? '—' : new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(value));
const places = {producao:'Produção', homologacao:'Homologação'};
const labels = {draft:'Rascunho', pending:'Em processamento', authorized:'Autorizada', error:'Com pendência', cancelled:'Cancelada', cancelling:'Em cancelamento', other:'Consultar situação'};
const adjustments = {
  unconditional_discount:'Desconto incondicionado', conditional_discount:'Desconto condicionado', deductions:'Deduções',
  ir_amount:'IR retido', inss_amount:'INSS retido', csll_amount:'CSLL retida'
};
const field = (name, label, attrs = '') => '<label>' + label + '<input name="' + name + '" ' + attrs + '></label>';
const currencyAttr = 'type="number" inputmode="decimal" min="0" step="0.01"';
const messageOf = error => error?.message || 'Não foi possível concluir a solicitação.';
const date = value => value && !Number.isNaN(Date.parse(value)) ? new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo'}).format(new Date(value)) : '—';

export function renderServiceIssuer(remote) {
  return `<section class="surface fiscal-list" id="service-issuer" aria-labelledby="nfse-heading">
    <div class="section-head"><div><h2 id="nfse-heading">Notas de serviço</h2><p>Prepare uma NFS-e, confira os dados e acompanhe a autorização.</p></div>
    <button class="button primary" data-nfse-new type="button">Nova NFS-e</button></div>
    <div class="nfse-toolbar"><label>Ambiente<select data-nfse-env><option value="producao">Produção · emissão real</option><option value="homologacao">Homologação · teste</option></select></label>
    <button class="button secondary" data-nfse-check type="button">Verificar conexão</button><button class="button secondary" data-nfse-settings type="button">Parâmetros da empresa</button></div>
    <div data-nfse-health role="status" class="nfse-health">${remote ? 'Verificando a empresa e o certificado…' : 'Demonstração. A emissão está disponível na conta da empresa.'}</div>
    <div class="section-head nfse-history"><h3>Rascunhos e notas</h3><button class="button secondary" type="button" data-nfse-reload>Atualizar lista</button></div>
    <div data-nfse-message role="status"></div><div data-nfse-list aria-live="polite">${remote ? 'Consultando o histórico…' : 'Nenhum documento nesta demonstração.'}</div>
  </section>`;
}

function serialize(form) {
  const f = new FormData(form);
  const value = key => String(f.get(key) || '').trim();
  const digits = key => value(key).replace(/\D/g,'');
  const num = key => value(key) === '' ? undefined : Number(value(key).replace(',','.'));
  const service = {description:value('description'), service_code:value('service_code'), additional_info:value('additional_info') || undefined, national_tax_code:value('national_tax_code'), iss_withheld:value('iss_withheld') === 'true',
    municipal_tax_code:value('municipal_tax_code') || undefined, cnae:value('cnae') || undefined, incidence_city_code:value('incidence_city_code') || undefined,
    iss_rate:num('iss_rate'), total_tax_rate_sn:num('total_tax_rate_sn') };
  const taker = {name:value('name'),document:digits('document'),email:value('email') || undefined};
  const addressKeys = ['street','number','complement','district','postal_code','city_code','state_code'];
  if (addressKeys.some(key => value(key))) {
    if (addressKeys.some(key => key !== 'complement' && !value(key))) throw new Error('Complete o endereço do tomador ou deixe todos os campos de endereço em branco.');
    taker.address = Object.fromEntries(addressKeys.filter(key => value(key)).map(key => [key,value(key)]));
    taker.address.postal_code = digits('postal_code'); taker.address.state_code = value('state_code').toUpperCase();
  }
  const amounts = {service_amount:num('service_amount')};
  for (const key of Object.keys(adjustments)) if (value(key) !== '') amounts[key] = num(key);
  return {taker,service,amounts};
}

function formMarkup(environment, health) {
  const rate = health?.snRate, defaults = health?.defaults || {};
  return `<span class="eyebrow">NFS-e · ${places[environment]}</span><h2>Nova nota de serviço</h2>
    <form class="form-stack" data-nfse-form>
    <h3>Tomador do serviço</h3><div class="field-grid">
    ${field('name','Nome ou razão social','required maxlength="150" autocomplete="organization"')}
    ${field('document','CPF ou CNPJ','required inputmode="numeric" maxlength="18"')}</div>
    ${field('email','E-mail do tomador (opcional)','type="email" maxlength="160"')}
    <details class="fiscal-tax-details"><summary>Endereço do tomador</summary><div class="form-stack">
    ${field('street','Logradouro','maxlength="160"')}<div class="field-grid">${field('number','Número','maxlength="60"')}${field('complement','Complemento','maxlength="100"')}</div>
    ${field('district','Bairro','maxlength="100"')}<div class="field-grid">${field('postal_code','CEP','inputmode="numeric" maxlength="9"')}${field('state_code','UF','maxlength="2"')}</div>
    ${field('city_code','Código IBGE da cidade','inputmode="numeric" pattern="[0-9]{7}" maxlength="7"')}</div></details>
    <h3>Serviço prestado</h3><label>Descrição<textarea name="description" required maxlength="2000" rows="3"></textarea></label>
    <div class="field-grid">${field('service_amount','Valor bruto do serviço (R$)', 'required type="number" inputmode="decimal" min="0.01" max="999999999999.99" step="0.01"')}
    ${field('national_tax_code','Código de tributação nacional','required inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="6 dígitos"')}</div>
    ${field('service_code','Código do serviço da prefeitura','required maxlength="40" value="' + escapeHtml(defaults.serviceCode) + '"')}
    <div class="field-grid"><label>ISS retido pelo tomador<select name="iss_withheld" required><option value="">Selecione</option><option value="false">Não</option><option value="true">Sim</option></select></label>
    ${field('iss_rate','Alíquota de ISS (%)','type="number" inputmode="decimal" min="0" max="100" step="any" required value="' + escapeHtml(defaults.issRate) + '"')}</div>
    ${field('total_tax_rate_sn','Percentual total de tributos do Simples na competência (%)','type="number" inputmode="decimal" min="0" max="100" step="any" required' + (rate != null ? ' value="' + escapeHtml(rate) + '"' : ''))}
    <details class="fiscal-tax-details"><summary>Outros códigos, descontos e retenções</summary><div class="form-stack">
    <div class="field-grid">${field('municipal_tax_code','Complemento municipal (cTribMun, 3 dígitos)','inputmode="numeric" pattern="[0-9]{3}" maxlength="3"')}${field('cnae','CNAE do serviço','inputmode="numeric" pattern="[0-9]{7}" maxlength="7"')}</div>
    ${field('incidence_city_code','Código IBGE do município de incidência','inputmode="numeric" pattern="[0-9]{7}" maxlength="7"')}
    <label>Informações complementares<textarea name="additional_info" rows="2" maxlength="2000"></textarea></label>
    <div class="field-grid">${Object.entries(adjustments).map(([key,label]) => field(key,label + ' (R$)',currencyAttr)).join('')}</div></div></details>
    <p class="fiscal-error" aria-live="polite" data-nfse-form-error></p>
    <button class="button primary full" type="submit">Salvar rascunho</button></form>`;
}

function listMarkup(result) {
  const rows = result.items.map(note => `<tr><td>${escapeHtml(date(note.createdAt))}</td><td><strong>${escapeHtml(note.number ? 'NFS-e ' + note.number : note.taker || 'Nota de serviço')}</strong>
    <small>${escapeHtml(note.number ? note.taker : note.rps ? 'RPS ' + note.rps : note.id.slice(0,8))}</small></td>
    <td>${brl(note.amount)}</td><td><span class="status ${note.status === 'authorized' ? 'done' : 'warning'}">${escapeHtml(labels[note.status])}</span></td>
    <td><button class="button secondary" type="button" data-nfse-id="${escapeHtml(note.id)}">${note.status === 'draft' ? 'Revisar' : 'Ver nota'}</button></td></tr>`).join('');
  return (rows ? `<div class="table-wrap"><table><thead><tr><th>Cadastro</th><th>Nota / tomador</th><th>Valor</th><th>Situação</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` :
    '<p class="fiscal-footnote">Nenhuma nota encontrada neste ambiente' + (result.page > 1 ? ' nesta página' : '') + '.</p>') +
    (result.page > 1 || result.more ? `<div class="page-actions nfse-pages"><button class="button secondary" type="button" data-nfse-page="${result.page - 1}" ${result.page <= 1 ? 'disabled' : ''}>Anterior</button><span>Página ${result.page}</span><button class="button secondary" type="button" data-nfse-page="${result.page + 1}" ${!result.more ? 'disabled' : ''}>Próxima</button></div>` : '');
}

function reviewMarkup(info) {
  const {note, payload, reviewToken} = info, service = payload?.service || {}, taker = payload?.taker || {}, amounts = payload?.amounts || {};
  const line = (title, val) => val != null && val !== '' ? '<dt>' + escapeHtml(title) + '</dt><dd>' + escapeHtml(val) + '</dd>' : '';
  const percent = v => v != null && v !== '' ? Number(v).toLocaleString('pt-BR',{maximumFractionDigits:8}) + '%' : '';
  const address = taker.address;
  const canSubmit = note.status === 'draft' && !!reviewToken;
  const authorizedFile = ['authorized','cancelled','cancelling'].includes(note.status);
  return `<span class="eyebrow">NFS-e · ${places[note.environment]}</span><h2>${canSubmit ? 'Revisar rascunho' : note.number ? 'NFS-e ' + escapeHtml(note.number) : 'Nota de serviço'}</h2>
    <p class="modal-copy"><strong>${escapeHtml(labels[note.status])}</strong>${note.message ? ' · ' + escapeHtml(note.message) : ''}</p>
    <dl class="fiscal-review">${line('Prestador',info.company)}${line('CNPJ do prestador',info.issuer)}${line('Tomador',taker.name || note.taker)}${line('CPF / CNPJ',taker.document)}
    ${line('E-mail',taker.email)}${line('Endereço',address && [address.street,address.number,address.complement,address.district,address.postal_code,address.city_code,address.state_code].filter(Boolean).join(', '))}
    ${line('Descrição',service.description)}${line('Informações complementares',service.additional_info)}${line('Valor bruto',brl(amounts.service_amount ?? note.amount))}
    ${line('Tributação nacional',service.national_tax_code)}${line('Serviço na prefeitura',service.service_code)}${line('Complemento municipal',service.municipal_tax_code)}${line('CNAE',service.cnae)}${line('Município de incidência (IBGE)',service.incidence_city_code)}
    ${line('ISS retido',service.iss_withheld === true ? 'Sim' : service.iss_withheld === false ? 'Não' : '')}${line('Alíquota de ISS',percent(service.iss_rate))}
    ${line('Total do Simples',percent(service.total_tax_rate_sn))}${Object.entries(adjustments).map(([key,title]) => amounts[key] != null ? line(title,brl(amounts[key])) : '').join('')}
    ${line('Chave de acesso',note.accessKey)}${line('Protocolo',note.protocol)}</dl>
    ${payload ? '<details class="fiscal-tax-details"><summary>Dados completos do documento</summary><pre class="nfse-data">' + escapeHtml(JSON.stringify(payload,null,2)) + '</pre></details>' : ''}
    <p role="status" class="fiscal-error" data-nfse-detail-message></p>
    ${canSubmit ? `<form class="form-stack" data-nfse-send><label class="consent-check"><input required type="checkbox"><span>${note.environment === 'producao' ? 'Revisei os dados e confirmo a emissão de uma nota real pela LuxDomus.' : 'Revisei os dados e confirmo o envio de teste em homologação.'}</span></label>
       <button class="button primary full" type="submit">${note.environment === 'producao' ? 'Confirmar emissão' : 'Enviar nota de teste'}</button></form>` : ''}
    <div class="page-actions">${payload && ['draft','error'].includes(note.status) ? '<button class="button secondary" type="button" data-nfse-correct>Corrigir em novo rascunho</button>' : ''}
    ${note.status !== 'draft' ? '<button class="button secondary" type="button" data-nfse-sync>Consultar resultado</button>' : '<button class="button secondary" type="button" data-modal-close>Voltar à lista</button>'}
    ${authorizedFile ? '<button class="button secondary" type="button" data-nfse-file="pdf">Baixar PDF</button><button class="button secondary" type="button" data-nfse-file="xml">Baixar XML</button>' : ''}</div>`;
}

async function api(action, environment, body = {}) {
  const {data} = await supabase.auth.getSession();
  if (!data.session?.access_token) throw new Error('Entre na sua conta para continuar.');
  const response = await fetch('/api/fiscal/nfse',{method:'POST',cache:'no-store',
    headers:{'content-type':'application/json',authorization:'Bearer ' + data.session.access_token},body:JSON.stringify({...body,action,environment})});
  if (response.ok && ['pdf','xml'].includes(action)) return response.blob();
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || 'Não foi possível confirmar a resposta do emissor. Consulte o histórico.');
  return result;
}

export function bindServiceIssuer({state,user,openModal}, request = api) {
  const root = document.querySelector('#service-issuer');
  if (!root || user.role !== 'admin') return;
  const $ = selector => root.querySelector(selector);
  const selector = $('[data-nfse-env]'), availability = $('[data-nfse-health]'), list = $('[data-nfse-list]'), notice = $('[data-nfse-message]');
  if (!state.remote) {
    root.querySelectorAll('button').forEach(button => { button.disabled = true; });
    selector.disabled = true;
    return;
  }
  let connection = null, page = 1, listVersion = 0, healthVersion = 0;
  const valid = env => root.isConnected && selector.value === env;
  async function check() {
    const env = selector.value, version = ++healthVersion;
    connection = null;
    availability.textContent = 'Verificando a liberação da empresa…';
    try {
      const health = await request('health',env);
      if (!valid(env) || version !== healthVersion) return;
      connection = health;
      const label = health.ready ? 'Conexão pronta para envio' : health.perDocument ? 'Empresa conectada · preencha os dados fiscais na nota' : 'Transmissão pendente';
      const details = [...health.issues,...health.warnings].map(msg => '<div>' + escapeHtml(msg) + '</div>').join('');
      availability.innerHTML = '<strong>' + label + '</strong>' + (health.company ? ' · ' + escapeHtml(health.company) : '') +
        (health.perDocument ? '<div>Informe o código do serviço da prefeitura, o código nacional, o ISS e o percentual do Simples para esta operação.</div>' : '') +
        (details ? '<details ' + (health.perDocument ? '' : 'open') + '><summary>Diagnóstico do emissor</summary>' + details + '</details>' : '');

    } catch (e) { if (valid(env) && version === healthVersion) availability.textContent = 'Conexão não verificada. ' + messageOf(e); }
  }
  async function load(target = page) {
    const env = selector.value, version = ++listVersion;
    list.textContent = 'Consultando o histórico…';
    try {
      const result = await request('list',env,{page:target});
      if (!valid(env) || version !== listVersion) return;
      page = target; list.innerHTML = listMarkup(result);
    } catch (e) { if (valid(env) && version === listVersion) list.textContent = messageOf(e); }
  }
  async function showDoc(id, env, message = '', guard = () => true) {
    const info = await request('detail',env,{id});
    if (!valid(env) || !guard()) return;
    openModal(reviewMarkup(info),(modal,close) => {
      const dialog = modal.querySelector('[role="dialog"]'), status = modal.querySelector('[data-nfse-detail-message]');
      status.textContent = message;
      const alive = () => dialog.isConnected && valid(env);
      modal.querySelector('[data-nfse-correct]')?.addEventListener('click',() => openDraft(info.payload));
      const form = modal.querySelector('[data-nfse-send]');
      if (form && connection?.ready === false && !connection.perDocument) {
        form.querySelector('button').disabled = true;
        status.textContent = connection.issues.join(' ') || 'O emissor ainda precisa liberar o envio da NFS-e.';
      }
      form?.addEventListener('submit', async e => {
        e.preventDefault();
        const btn = form.querySelector('button');
        if (btn.disabled || !form.reportValidity()) return;
        btn.disabled = true; status.textContent = 'Enviando o rascunho revisado…';
        try {
          const result = await request('submit',env,{id,reviewToken:info.reviewToken,confirmed:true});
          if (valid(env)) {
            notice.textContent = result.already ? 'A situação da nota foi atualizada.' : 'Envio recebido. Acompanhe a autorização no histórico.';
            void load();
          }
          if (alive()) close();
        } catch (e) {
          if (alive()) {
            status.textContent = messageOf(e);
            form.innerHTML = '<button class="button secondary" type="button" data-check-again>Conferir situação antes de tentar de novo</button>';
            form.querySelector('button').addEventListener('click', () => showDoc(id,env,'',alive).catch(err => {status.textContent = messageOf(err);}));
          }
        }
      });
      modal.querySelector('[data-nfse-sync]')?.addEventListener('click',async e => {
        const btn = e.currentTarget; btn.disabled = true;
        try {
          const result = await request('refresh',env,{id});
          if (valid(env)) void load();
          if (alive()) await showDoc(id,env,'Consulta realizada. ' + (labels[result.note?.status] || ''),alive);
        } catch (err) { if (alive()) status.textContent = messageOf(err); }
        finally { btn.disabled = false; }
      });
      modal.querySelectorAll('[data-nfse-file]').forEach(button => button.addEventListener('click',async () => {
        const action = button.dataset.nfseFile; button.disabled = true;
        try {
          const blob = await request(action,env,{id});
          if (!alive()) return;
          const url = URL.createObjectURL(blob), link = document.createElement('a');
          link.href = url; link.download = 'LuxDomus_NFSe_' + env + '_' + (String(info.note.number || id).replace(/[^a-zA-Z0-9_-]/g,'')) + '.' + action;
          document.body.append(link); link.click(); link.remove();
          setTimeout(() => URL.revokeObjectURL(url),60000);
        } catch (e) { if (alive()) status.textContent = messageOf(e); }
        finally { button.disabled = false; }
      }));
    });
  }
  function openDraft(previous) {
    const env = selector.value, requestId = crypto.randomUUID();
    openModal(formMarkup(env,connection),(modal,close) => {
      const form = modal.querySelector('[data-nfse-form]'), msg = form.querySelector('[data-nfse-form-error]');
      if (previous) {
        for (const [key,value] of Object.entries({...previous.taker,...previous.taker?.address,...previous.service,...previous.amounts})) {
          const input = form.elements.namedItem(key);
          if (input && value != null && typeof value !== 'object') input.value = String(value);
        }
        msg.textContent = 'Confira os dados desta cópia. Ao salvar, o rascunho anterior continuará no histórico.';
      }
      form.addEventListener('submit',async e => {
        e.preventDefault();
        const btn = form.querySelector('[type="submit"]');
        if (btn.disabled || !form.reportValidity()) return;
        btn.disabled = true; msg.textContent = '';
        try {
          const payload = serialize(form);
          const result = await request('create',env,{requestId,payload});
          if (!valid(env)) return;
          notice.textContent = 'Rascunho salvo. A emissão depende da sua confirmação.';
          void load(1);
          if (form.isConnected) {
            close();
            await showDoc(result.note.id,env).catch(err => { if (valid(env)) notice.textContent = 'Rascunho salvo. Abra a revisão na lista. ' + messageOf(err); });
          }
        } catch (err) { if (form.isConnected) {msg.textContent = messageOf(err); btn.disabled = false;} }
      });
    });
  }
  $('[data-nfse-settings]').addEventListener('click',async e => {
    const env = selector.value, trigger = e.currentTarget;
    if (env !== 'producao') return;
    trigger.disabled = true;
    try {
      const fresh = await request('health',env);
      if (!valid(env)) return;
      const defaults = fresh.defaults || {};
      openModal(`<span class="eyebrow">NFS-e · Produção</span><h2>Parâmetros da empresa</h2>
        <p class="modal-copy">${escapeHtml(fresh.company)} · CNPJ ${escapeHtml(fresh.document)}. Os valores salvos aparecem nas novas notas e podem ser ajustados para cada serviço.</p>
        <form class="form-stack" data-nfse-defaults>
        ${field('serviceCode','Código padrão do serviço da prefeitura','maxlength="40" value="' + escapeHtml(defaults.serviceCode) + '"')}
        ${field('issRate','Alíquota padrão de ISS (%)','type="number" inputmode="decimal" min="0" max="100" step="any" value="' + escapeHtml(defaults.issRate) + '"')}
        <p class="fiscal-error" data-settings-message role="status"></p><button class="button primary full" type="submit">Salvar parâmetros da empresa</button></form>`,(modal,close) => {
        const form = modal.querySelector('[data-nfse-defaults]'), message = form.querySelector('[data-settings-message]');
        form.addEventListener('submit',async event => {
          event.preventDefault();
          const btn = form.querySelector('button');
          if (btn.disabled || !form.reportValidity()) return;
          const code = form.elements.serviceCode.value.trim(), rate = form.elements.issRate.value;
          const changes = {};
          if (code && code !== defaults.serviceCode) changes.serviceCode = code;
          if (rate !== '' && Number(rate) !== defaults.issRate) changes.issRate = Number(rate);
          if (!Object.keys(changes).length) { message.textContent = 'Informe um novo valor para salvar.';return; }
          btn.disabled = true;
          try {
            await request('settings',env,{previous:defaults,changes,confirmed:true});
            if (valid(env)) {notice.textContent = 'Parâmetros da empresa salvos.';void check();}
            if (form.isConnected) close();
          } catch (err) { if (form.isConnected) {message.textContent = messageOf(err);btn.disabled = false;} }
        });
      });
    } catch (err) { if (valid(env)) notice.textContent = messageOf(err); }
    finally {trigger.disabled = selector.value !== 'producao';}
  });
  $('[data-nfse-new]').addEventListener('click',() => openDraft());
  list.addEventListener('click',async e => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    if (btn.dataset.nfsePage) { void load(Number(btn.dataset.nfsePage)); return; }
    if (btn.dataset.nfseId) {
      btn.disabled = true; const env = selector.value; notice.textContent = '';
      try { await showDoc(btn.dataset.nfseId,env); }
      catch (err) { if (valid(env)) notice.textContent = messageOf(err); }
      finally {btn.disabled = false;}
    }
  });
  selector.addEventListener('change',() => { $('[data-nfse-settings]').disabled = selector.value !== 'producao'; page = 1; notice.textContent = ''; void check(); void load(1); });
  $('[data-nfse-check]').addEventListener('click',check);
  $('[data-nfse-reload]').addEventListener('click',() => load());
  void check(); void load(1);
}
