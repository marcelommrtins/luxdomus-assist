const requestLabels = { time_off:'Folga', vacation:'Férias', document:'Documento', time_correction:'Correção de ponto' };
const documentLabels = { payslip:'Holerite', vacation:'Férias', epi:'EPI', other:'Outro' };
const requestStatusLabels = { pending:'Pendente', approved:'Aprovada', rejected:'Rejeitada' };
const maxFileBytes = 10 * 1024 * 1024;
const timeLabels = { entry:'Entrada', break_start:'Início do intervalo', break_end:'Fim do intervalo', exit:'Saída' };
const timeNext = { entry:['break_start','exit'], break_start:['break_end'], break_end:['break_start','exit'], exit:['entry'] };
const pendingTime = new Map();
const timeInFlight = new Set();
const timeSavedRefresh = new Set();
const timeZone = 'America/Sao_Paulo';

function esc(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[character]));
}
function list(state, key) { return Array.isArray(state?.[key]) ? state[key] : []; }
function employeeFor(state, user) { return list(state,'employeeRecords').find(employee => employee.userId === user?.id); }
function dateLabel(value) {
  const text = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}/.test(text)) return 'Não informada';
  const date = new Date(`${text.slice(0,10)}T12:00:00`);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('pt-BR') : 'Não informada';
}
function today() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
function accessUrl() {
  if (!globalThis.location?.href) return '?acesso=funcionario';
  const url = new URL(globalThis.location.href);
  url.search = ''; url.hash = ''; url.searchParams.set('acesso','funcionario');
  return url.href;
}
function errorBox() { return '<p class="team-error" data-team-error role="alert" hidden></p>'; }
function showError(root, error) {
  const box = root.querySelector('[data-team-error]');
  if (box) { box.textContent = error?.message || 'Não foi possível concluir. Tente novamente.'; box.hidden = false; }
}
function pageHead(title, copy, action = '') {
  return `<div class="page-head"><div><span class="eyebrow">Pessoas e documentos</span><h1>${esc(title)}</h1><p>${esc(copy)}</p></div>${action}</div>`;
}
function requestStatus(status) {
  return `<span class="status ${status === 'approved' ? 'done' : status === 'rejected' ? 'error' : 'warning'}">${esc(requestStatusLabels[status] || 'Não informada')}</span>`;
}
function documentRows(documents) {
  return documents.length ? `<div class="team-document-list">${documents.map(document => `<article><div><strong>${esc(document.title || document.fileName || 'Documento')}</strong><small>${esc(documentLabels[document.kind] || 'Outro')}${document.referenceDate ? ` · Referência: ${esc(dateLabel(document.referenceDate))}` : ''}</small><small>${esc(document.fileName || '')}${Number(document.sizeBytes) > 0 ? ` · ${esc(new Intl.NumberFormat('pt-BR',{ maximumFractionDigits:1 }).format(Number(document.sizeBytes)/1024))} KB` : ''}</small></div><button class="button secondary" type="button" data-team-download="${esc(document.id)}">Abrir documento</button></article>`).join('')}</div>` : '<div class="empty">Nenhum documento disponível ainda.</div>';
}
function requestHistory(requests, state, admin = false) {
  if (!requests.length) return '<div class="empty">Nenhuma solicitação registrada.</div>';
  return `<div class="team-request-list">${requests.map(request => {
    const employee = list(state,'employeeRecords').find(item => item.id === request.employeeId);
    return `<article class="team-request"><header><div>${admin ? `<small>${esc(employee?.fullName || 'Funcionário não localizado')}</small>` : ''}<strong>${esc(requestLabels[request.kind] || 'Solicitação')}</strong><small>${request.requestedOn ? `Referência: ${esc(dateLabel(request.requestedOn))} · ` : ''}Enviada em ${esc(dateLabel(request.createdAt))}</small></div>${requestStatus(request.status)}</header><p class="team-preserve">${esc(request.message || '')}</p>${request.adminResponse ? `<div class="team-response"><strong>Resposta da equipe</strong><p class="team-preserve">${esc(request.adminResponse)}</p></div>` : ''}${admin && request.status === 'pending' ? `<div class="team-request-actions"><button class="button secondary" type="button" data-team-respond="${esc(request.id)}" data-team-decision="rejected">Rejeitar</button><button class="button primary" type="button" data-team-respond="${esc(request.id)}" data-team-decision="approved">Aprovar</button></div>` : ''}</article>`;
  }).join('')}</div>`;
}

function validTimeEntry(entry) {
  return entry && Object.hasOwn(timeLabels,entry.kind) && typeof entry.employeeId === 'string'
    && typeof entry.recordedAt === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(entry.recordedAt)
    && Number.isFinite(new Date(entry.recordedAt).getTime())
    && typeof entry.latitude === 'number' && Number.isFinite(entry.latitude) && Math.abs(entry.latitude)<=90
    && typeof entry.longitude === 'number' && Number.isFinite(entry.longitude) && Math.abs(entry.longitude)<=180
    && typeof entry.accuracyM === 'number' && Number.isFinite(entry.accuracyM) && entry.accuracyM>0 && entry.accuracyM<=100000;
}
function timeEntries(state, employeeId) {
  return list(state,'employeeTimeEntries').filter(entry => validTimeEntry(entry) && (!employeeId || entry.employeeId === employeeId))
    .slice().sort((a,b) => new Date(b.recordedAt).getTime()-new Date(a.recordedAt).getTime());
}
function timeDateLabel(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('pt-BR',{ timeZone, day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23' }).format(date) : 'Data indisponível';
}
function timeDay(value) {
  const parts = new Intl.DateTimeFormat('en-CA',{ timeZone, year:'numeric', month:'2-digit', day:'2-digit' }).formatToParts(new Date(value));
  const part = type => parts.find(item => item.type === type)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}
function timeLocation(entry) {
  return `<span class="team-time-coordinates">${esc(entry.latitude.toFixed(6))}, ${esc(entry.longitude.toFixed(6))}</span><small>Precisão estimada: ±${esc(new Intl.NumberFormat('pt-BR',{ maximumFractionDigits:1 }).format(entry.accuracyM))} m</small>`;
}
function timeRows(entries, employees = null) {
  if (!entries.length) return '<div class="empty">Nenhuma batida encontrada.</div>';
  return `<div class="team-time-history">${entries.map(entry => {
    const employee = employees?.find(item => item.id === entry.employeeId);
    return `<article class="team-time-entry"><div>${employees ? `<small>${esc(employee?.fullName || 'Funcionário')}</small>` : ''}<strong>${esc(timeLabels[entry.kind])}</strong><time datetime="${esc(entry.recordedAt)}">${esc(timeDateLabel(entry.recordedAt))}</time></div><div class="team-time-location">${timeLocation(entry)}</div></article>`;
  }).join('')}</div>`;
}
function renderAdminTime(state, employees) {
  const ids = new Set(employees.map(employee => employee.id));
  const entries = timeEntries(state).filter(entry => ids.has(entry.employeeId));
  return `<section class="surface team-section team-time-admin"><div class="section-head"><div><h2>Batidas da equipe</h2><p>Horários de Brasília e localização informada pelo aparelho. Até as 1.000 batidas mais recentes.</p></div><span class="status soft">Controle interno</span></div><form class="team-time-filters" data-team-time-filter><label>Funcionário<select name="employeeId"><option value="">Todos os funcionários</option>${employees.map(employee => `<option value="${esc(employee.id)}">${esc(employee.fullName)}</option>`).join('')}</select></label><label>Data<input name="date" type="date"></label><button class="button secondary" type="submit">Filtrar</button><button class="button ghost" type="reset">Limpar</button><button class="button secondary" type="button" data-team-time-export ${entries.length ? '' : 'disabled'}>Exportar CSV</button></form><div data-team-time-rows>${timeRows(entries,employees)}</div><p class="team-time-footnote">As batidas originais permanecem no histórico. A precisão da localização depende do aparelho e do sinal.</p></section>`;
}
function renderEmployeeClock(state, user, employee) {
  const entries = timeEntries(state,employee.id);
  const latest = entries[0];
  const pending = pendingTime.get(user.id);
  const allowed = pending ? [pending.kind] : latest ? timeNext[latest.kind] : ['entry'];
  const blocked = timeInFlight.has(user.id) || timeSavedRefresh.has(user.id);
  const status = latest ? ({entry:'Em trabalho',break_start:'Em intervalo',break_end:'Em trabalho',exit:'Jornada encerrada'})[latest.kind] : 'Ainda sem batidas';
  return `${pageHead('Meu ponto','Registre sua entrada, intervalos e saída com data, horário e localização.')}<section class="surface team-clock" data-time-clock><span class="status soft">Controle interno</span><h2>${esc(status)}</h2><p>Ao tocar em uma batida, permita o acesso à localização. Ela será capturada somente nesse momento. A data e o horário são gravados pelo servidor.</p>${latest ? `<p class="team-time-last">Última batida: <strong>${esc(timeLabels[latest.kind])}</strong> · ${esc(timeDateLabel(latest.recordedAt))}</p>` : ''}<div class="team-time-actions">${Object.entries(timeLabels).map(([kind,label]) => `<button class="button ${kind === 'entry' || kind === 'exit' ? 'primary' : 'secondary'}" type="button" data-time-kind="${kind}" ${!blocked && allowed.includes(kind) ? '' : 'disabled'}>${pending?.kind === kind ? `Tentar novamente: ${esc(label)}` : esc(label)}</button>`).join('')}</div><p data-time-status role="status" aria-live="polite" class="team-time-feedback">${timeSavedRefresh.has(user.id) ? 'Batida salva. Atualize a página para conferir o histórico antes de registrar outra.' : timeInFlight.has(user.id) ? 'Sua batida está sendo processada. Aguarde.' : pending ? 'A última tentativa não foi confirmada. Tente novamente a mesma batida para conferir o resultado sem duplicar o registro.' : 'Horários exibidos no fuso de Brasília. A precisão da localização depende do aparelho e do sinal.'}</p><p data-time-feedback role="alert" class="team-error" hidden></p></section><section class="surface team-section"><div class="section-head"><div><h2>Minhas batidas</h2><p>Até as 1.000 batidas mais recentes, do registro mais novo para o mais antigo.</p></div></div>${timeRows(entries)}</section><section class="surface team-section"><div class="section-head"><h2>Meu cadastro</h2></div><dl class="team-profile"><div><dt>Nome</dt><dd>${esc(employee.fullName)}</dd></div><div><dt>Cargo</dt><dd>${esc(employee.jobTitle || 'Não informado')}</dd></div><div><dt>Admissão</dt><dd>${esc(dateLabel(employee.hiredOn))}</dd></div><div><dt>Email de acesso</dt><dd>${esc(employee.workEmail)}</dd></div></dl><div class="team-schedule"><h3>Horário informado pela empresa</h3><p class="team-preserve">${esc(employee.scheduleNotes || 'Nenhum horário informado. Consulte a administração.')}</p></div></section>`;
}
function bindAdminTimes(ctx) {
  const form = ctx.root.querySelector('[data-team-time-filter]');
  const rows = ctx.root.querySelector('[data-team-time-rows]');
  const exportButton = ctx.root.querySelector('[data-team-time-export]');
  if (!form || !rows || !exportButton) return;
  const employees = list(ctx.state,'employeeRecords');
  const ids = new Set(employees.map(employee => employee.id));
  let visible = timeEntries(ctx.state).filter(entry => ids.has(entry.employeeId));
  function filter(reset = false) {
    const data = new FormData(form);
    const employeeId = reset ? '' : String(data.get('employeeId') || '');
    const date = reset ? '' : String(data.get('date') || '');
    visible = timeEntries(ctx.state).filter(entry => ids.has(entry.employeeId) && (!employeeId || entry.employeeId === employeeId)
      && (!date || timeDay(entry.recordedAt) === date));
    rows.innerHTML = timeRows(visible,employees);
    exportButton.disabled = !visible.length;
  }
  form.addEventListener('submit',event => { event.preventDefault(); filter(); });
  form.addEventListener('reset',() => filter(true));
  exportButton.addEventListener('click',() => {
    if (!visible.length) return;
    const cell = value => '"'+String(value ?? '').replace(/^[\s\uFEFF]*[=+\-@]/,"'$&").replace(/"/g,'""')+'"';
    const records = [['Funcionário','Batida','Data e hora (Brasília)','Latitude','Longitude','Precisão estimada (m)','Identificador'],
      ...visible.map(entry => [employees.find(employee => employee.id === entry.employeeId)?.fullName || 'Funcionário',timeLabels[entry.kind],timeDateLabel(entry.recordedAt),entry.latitude,entry.longitude,entry.accuracyM,entry.id])];
    const url = URL.createObjectURL(new Blob(['\uFEFF'+records.map(row => row.map(cell).join(';')).join('\r\n')],{ type:'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href=url; anchor.download='luxdomus-batidas-internas.csv'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url),0);
  });
}
function locateForTime() {
  return new Promise((resolve,reject) => {
    if (!globalThis.navigator?.geolocation?.getCurrentPosition) return reject(new Error('Este navegador não oferece localização. Abra o app no navegador do celular e permita o acesso à localização.'));
    globalThis.navigator.geolocation.getCurrentPosition(position => {
      const latitude = position?.coords?.latitude; const longitude = position?.coords?.longitude; const accuracyM = position?.coords?.accuracy;
      const captured = Number(position?.timestamp);
      if (typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude)>90
        || typeof longitude !== 'number' || !Number.isFinite(longitude) || Math.abs(longitude)>180
        || typeof accuracyM !== 'number' || !Number.isFinite(accuracyM) || accuracyM<=0 || accuracyM>100000
        || !Number.isFinite(captured) || captured<=0 || captured<Date.now()-120000 || captured>Date.now()+30000) {
        reject(new Error('Não foi possível obter uma localização atual válida. Ative a localização do aparelho e tente novamente.')); return;
      }
      resolve({latitude,longitude,accuracyM,locationCapturedAt:new Date(captured).toISOString()});
    },error => {
      const messages = {1:'O acesso à localização foi negado. Permita a localização nas configurações do navegador para registrar a batida.',2:'Sua localização está indisponível. Ative a localização do aparelho e tente novamente.',3:'A localização demorou para responder. Vá a um local com melhor sinal e tente novamente.'};
      reject(new Error(messages[error?.code] || 'Não foi possível obter sua localização. Tente novamente.'));
    },{enableHighAccuracy:true,timeout:20000,maximumAge:0});
  });
}
function bindTimeClock(ctx) {
  const clock = ctx.root.querySelector('[data-time-clock]');
  if (!clock) return;
  const buttons = Array.from(clock.querySelectorAll('[data-time-kind]'));
  const feedback = clock.querySelector('[data-time-feedback]');
  const status = clock.querySelector('[data-time-status]');
  const employee = employeeFor(ctx.state,ctx.user);
  let busy = timeInFlight.has(ctx.user.id); let savedNeedsRefresh = timeSavedRefresh.has(ctx.user.id);
  function enableButtons() {
    const pending = pendingTime.get(ctx.user.id);
    const latest = timeEntries(ctx.state,employee.id)[0];
    const allowed = pending ? [pending.kind] : latest ? timeNext[latest.kind] : ['entry'];
    buttons.forEach(button => { button.disabled = busy || savedNeedsRefresh || !allowed.includes(button.dataset.timeKind); button.textContent = pending?.kind === button.dataset.timeKind ? `Tentar novamente: ${timeLabels[button.dataset.timeKind]}` : timeLabels[button.dataset.timeKind]; });
  }
  buttons.forEach(button => button.addEventListener('click',async () => {
    if (busy || timeInFlight.has(ctx.user.id) || savedNeedsRefresh || timeSavedRefresh.has(ctx.user.id) || button.disabled) return;
    const kind = button.dataset.timeKind;
    if (!Object.hasOwn(timeLabels,kind)) return;
    const pending = pendingTime.get(ctx.user.id);
    if (pending && pending.kind!==kind) return;
    busy=true; timeInFlight.add(ctx.user.id); feedback.hidden=true; enableButtons();
    try {
      let draft = pending;
      if (!draft) {
        status.textContent='Obtendo sua localização…';
        const position = await locateForTime();
        draft={kind,...position,requestId:crypto.randomUUID()};
        pendingTime.set(ctx.user.id,draft);
      }
      status.textContent='Registrando a batida…';
      await ctx.api.recordTime({...draft});
      pendingTime.delete(ctx.user.id);
      savedNeedsRefresh=true; timeSavedRefresh.add(ctx.user.id);
      try { await ctx.api.refresh(); }
      catch { status.textContent='Batida salva. Atualize a página para conferir o histórico antes de registrar outra.'; return; }
      timeSavedRefresh.delete(ctx.user.id);
      ctx.rerender(); ctx.notify?.('Batida registrada.');
    } catch (error) {
      if (error?.definitive === true) pendingTime.delete(ctx.user.id);
      feedback.textContent=error?.message || 'Não foi possível confirmar a batida. Tente novamente para conferir sem duplicar.'; feedback.hidden=false;
      status.textContent=pendingTime.has(ctx.user.id) ? 'Tente novamente a mesma batida. O identificador da tentativa será mantido para evitar duplicidade.' : 'Nenhuma nova batida confirmada. Confira a localização e tente novamente.';
    } finally {
      busy=false; timeInFlight.delete(ctx.user.id); enableButtons();
      const activeClock = ctx.root.querySelector('[data-time-clock]');
      if (activeClock && activeClock!==clock) ctx.rerender();
    }
  }));
}

export function renderTeamPanel({ state, user }) {
  if (user?.role !== 'admin') return '<section class="surface"><h2>Acesso restrito</h2><p>Esta área está disponível para a administração.</p></section>';
  const employees = list(state,'employeeRecords');
  const requests = list(state,'employeeRequests').slice().sort((a,b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const active = employees.filter(employee => employee.status === 'active');
  return `${pageHead('Equipe','Cadastro de funcionários, solicitações e documentos da empresa.','<button class="button primary" type="button" data-team-add>Cadastrar funcionário</button>')}
    <div class="metric-grid"><article><span>Funcionários ativos</span><strong>${active.length}</strong><small>Cadastros em atividade</small></article><article><span>Aguardando acesso</span><strong>${active.filter(employee => !employee.userId).length}</strong><small>Sem conta vinculada ao cadastro</small></article><article><span>Solicitações pendentes</span><strong>${requests.filter(request => request.status === 'pending').length}</strong><small>Aguardam análise da equipe</small></article></div>
    <section class="surface team-access"><div><h2>Acesso do funcionário</h2><p>O primeiro acesso deve usar o mesmo email informado no cadastro da equipe. Cadastrar um funcionário não cria uma conta nem envia um convite automaticamente.</p><a class="team-access-link" href="${esc(accessUrl())}">${esc(accessUrl())}</a></div><button class="button secondary" type="button" data-team-copy-access>Copiar link de acesso</button></section>
    <section class="surface team-section"><div class="section-head"><div><h2>Funcionários</h2><p>Edite o cadastro ou envie documentos para cada pessoa. Cadastros inativos preservam o histórico.</p></div></div>${errorBox()}${employees.length ? `<div class="table-wrap"><table><thead><tr><th>Nome / cargo</th><th>Email de acesso</th><th>Admissão</th><th>Situação</th><th>Acesso</th><th></th></tr></thead><tbody>${employees.map(employee => `<tr><td><strong>${esc(employee.fullName)}</strong><small>${esc(employee.jobTitle || 'Cargo não informado')}</small></td><td>${esc(employee.workEmail)}</td><td>${esc(dateLabel(employee.hiredOn))}</td><td><span class="status ${employee.status === 'active' ? 'done' : 'soft'}">${employee.status === 'active' ? 'Ativo' : 'Inativo'}</span></td><td><span class="status ${employee.userId ? 'done' : 'soft'}">${employee.userId ? 'Acesso vinculado' : 'Aguardando acesso'}</span></td><td><div class="team-row-actions"><button class="button ghost" type="button" data-team-edit="${esc(employee.id)}">Editar</button><button class="button ghost" type="button" data-team-documents="${esc(employee.id)}">Documentos</button></div></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Cadastre o primeiro funcionário para organizar solicitações e documentos por pessoa.</div>'}</section>
    ${renderAdminTime(state,employees)}
    <section class="surface team-section"><div class="section-head"><div><h2>Solicitações da equipe</h2><p>As decisões e respostas ficam registradas no histórico do funcionário.</p></div></div>${requestHistory(requests,state,true)}</section>`;
}

function unavailableEmployee(employee) {
  return `<section class="surface team-unavailable"><span class="status ${employee ? 'warning' : 'soft'}">${employee ? 'Acesso suspenso' : 'Aguardando vínculo'}</span><h2>${employee ? 'Seu cadastro está inativo' : 'Seu acesso está em preparação'}</h2><p>${employee ? 'Entre em contato com a administração para consultar a situação do seu cadastro.' : 'A administração precisa vincular este acesso ao seu cadastro de funcionário. Confira se você entrou com o mesmo email informado à empresa.'}</p></section>`;
}

export function renderEmployeePanel({ state, user, view = 'clock' }) {
  if (user?.role !== 'employee') return '<section class="surface"><h2>Acesso restrito</h2><p>Esta área é exclusiva do funcionário.</p></section>';
  const employee = employeeFor(state,user);
  if (!employee || employee.status !== 'active') return unavailableEmployee(employee);
  if (view === 'documents') {
    const documents = list(state,'employeeDocuments').filter(document => document.employeeId === employee.id).slice().sort((a,b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return `${pageHead('Meus documentos','Documentos enviados pela empresa para você.')}<section class="surface">${errorBox()}${documentRows(documents)}</section>`;
  }
  if (view === 'requests') {
    const requests = list(state,'employeeRequests').filter(request => request.employeeId === employee.id).slice().sort((a,b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return `${pageHead('Minhas solicitações','Envie seu pedido e acompanhe a resposta da equipe.')}<div class="team-employee-layout"><section class="surface"><div class="section-head"><div><h2>Nova solicitação</h2><p>Informe a data de referência e detalhe o período ou documento necessário.</p></div></div><form id="employee-request-form" class="form-stack">${errorBox()}<label>Tipo de solicitação<select name="kind" required><option value="time_off">Folga</option><option value="vacation">Férias</option><option value="document">Documento</option><option value="time_correction" disabled>Correção de ponto — aguarda integração</option></select></label><label>Data de referência<input name="requestedOn" type="date" value="${today()}" required></label><label>Mensagem<textarea name="message" rows="5" maxlength="2000" placeholder="Descreva seu pedido. Para férias ou folga, informe o período desejado." required></textarea></label><button class="button primary" type="submit">Enviar solicitação</button><small>Correções de ponto serão habilitadas após a integração do sistema de registro de jornada.</small></form></section><section class="surface"><div class="section-head"><h2>Histórico de solicitações</h2></div>${requestHistory(requests,state)}</section></div>`;
  }
  return renderEmployeeClock(state,user,employee);
}

async function commit(ctx, operation) {
  await operation();
  try { await ctx.api.refresh(); }
  catch {
    const error = new Error('Alteração salva. Atualize a página para conferir.');
    error.saved = true;
    throw error;
  }
}
async function submitForm(form, operation) {
  const button = form.querySelector('button[type="submit"]');
  if (button.disabled) return;
  const label = button.textContent;
  const error = form.querySelector('[data-team-error]');
  let saved = false;
  if (error) error.hidden = true;
  button.disabled = true; button.textContent = 'Salvando…';
  try { await operation(); }
  catch (failure) { saved = failure?.saved === true; showError(form,failure); }
  finally { button.disabled = saved; button.textContent = saved ? 'Salvo — atualize a página' : label; }
}
function employeeForm(ctx, id) {
  const existing = list(ctx.state,'employeeRecords').find(employee => employee.id === id);
  if (id && !existing) return;
  const employee = existing || { fullName:'', workEmail:'', jobTitle:'', hiredOn:'', scheduleNotes:'', status:'active' };
  ctx.openModal(`<span class="eyebrow">Equipe LuxDomus</span><h2>${existing ? 'Editar funcionário' : 'Cadastrar funcionário'}</h2><form id="team-employee-form" class="form-stack">${errorBox()}<label>Nome completo<input name="fullName" maxlength="180" value="${esc(employee.fullName)}" autocomplete="name" required></label><label>Email de acesso<input name="workEmail" type="email" maxlength="254" value="${esc(employee.workEmail)}" autocomplete="email" ${employee.userId ? 'readonly aria-describedby="team-linked-email"' : ''} required>${employee.userId ? '<small id="team-linked-email">Este email já está vinculado à conta do funcionário e permanece protegido neste cadastro.</small>' : ''}</label><div class="field-grid"><label>Cargo<input name="jobTitle" maxlength="120" value="${esc(employee.jobTitle || '')}" placeholder="Opcional"></label><label>Data de admissão<input name="hiredOn" type="date" value="${esc(employee.hiredOn || '')}"></label></div><label>Horário e orientações<textarea name="scheduleNotes" rows="4" maxlength="1000" placeholder="Informe somente o horário e as orientações definidos pela empresa.">${esc(employee.scheduleNotes || '')}</textarea></label>${existing ? `<label>Situação<select name="status"><option value="active" ${employee.status === 'active' ? 'selected' : ''}>Ativo</option><option value="inactive" ${employee.status === 'inactive' ? 'selected' : ''}>Inativo — suspender o acesso</option></select></label>` : ''}<p class="team-form-note">O email deve coincidir com o utilizado pelo funcionário no primeiro acesso. Este cadastro não envia email nem cria uma conta automaticamente.</p><button class="button primary full" type="submit">${existing ? 'Salvar alterações' : 'Cadastrar funcionário'}</button></form>`, (root,close) => {
    const form = root.querySelector('#team-employee-form');
    form.addEventListener('submit', event => {
      event.preventDefault();
      submitForm(form,async () => {
        const data = new FormData(form);
        const draft = { ...(existing ? { id:existing.id } : {}), fullName:String(data.get('fullName') || '').trim(), workEmail:String(data.get('workEmail') || '').trim().toLowerCase(), jobTitle:String(data.get('jobTitle') || '').trim(), hiredOn:String(data.get('hiredOn') || '') || null, scheduleNotes:String(data.get('scheduleNotes') || '').trim(), status:existing ? String(data.get('status')) : 'active' };
        if (!draft.fullName || !draft.workEmail || !['active','inactive'].includes(draft.status)) throw new Error('Confira o nome, o email e a situação do funcionário.');
        if (draft.scheduleNotes.length > 1000) throw new Error('Use no máximo 1.000 caracteres nas orientações.');
        await commit(ctx,() => ctx.api.saveEmployee(draft));
        close(); ctx.rerender(); ctx.notify?.('Cadastro salvo.');
      });
    });
  });
}
function respondForm(ctx, id, status) {
  if (!['approved','rejected'].includes(status)) return;
  const request = list(ctx.state,'employeeRequests').find(item => item.id === id && item.status === 'pending');
  if (!request) return;
  const employee = list(ctx.state,'employeeRecords').find(item => item.id === request.employeeId);
  ctx.openModal(`<span class="eyebrow">Solicitação da equipe</span><h2>${status === 'approved' ? 'Aprovar solicitação' : 'Rejeitar solicitação'}</h2><p class="modal-copy">${esc(employee?.fullName || 'Funcionário')} · ${esc(requestLabels[request.kind] || 'Solicitação')}</p><p class="team-preserve team-request-preview">${esc(request.message || '')}</p><form id="team-response-form" class="form-stack">${errorBox()}<label>Resposta ao funcionário (opcional)<textarea name="response" maxlength="2000" rows="4" placeholder="A resposta ficará no histórico desta solicitação."></textarea></label><button class="button ${status === 'approved' ? 'primary' : 'danger'} full" type="submit">Confirmar ${status === 'approved' ? 'aprovação' : 'rejeição'}</button></form>`, (root,close) => {
    const form = root.querySelector('#team-response-form');
    form.addEventListener('submit', event => {
      event.preventDefault();
      submitForm(form,async () => {
        const response = String(new FormData(form).get('response') || '').trim();
        if (response.length > 2000) throw new Error('Use no máximo 2.000 caracteres na resposta.');
        await commit(ctx,() => ctx.api.respondRequest(id,status,response));
        close(); ctx.rerender(); ctx.notify?.('Resposta registrada.');
      });
    });
  });
}
function validateFile(file) {
  if (!file || typeof file.name !== 'string' || !Number(file.size)) throw new Error('Selecione um arquivo PDF, JPG ou PNG.');
  if (file.size > maxFileBytes) throw new Error('O arquivo deve ter no máximo 10 MB.');
  if (!/\.(pdf|jpe?g|png)$/i.test(file.name) || (file.type && !['application/pdf','image/jpeg','image/png'].includes(file.type))) throw new Error('Use um arquivo PDF, JPG ou PNG.');
}
async function openDocument(ctx, document, errorRoot) {
  let tab;
  try {
    tab = globalThis.window?.open('about:blank','_blank');
    if (tab) tab.opener = null;
    const result = await ctx.api.getDocumentUrl(document);
    const raw = typeof result === 'string' ? result : result?.url || result?.signedUrl;
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.origin !== 'https://zzwnhvcivdxdaejdufam.supabase.co' || !url.pathname.startsWith('/storage/v1/object/sign/employee-documents/') || url.username || url.password) throw new Error('O endereço do documento não é válido.');
    if (tab) tab.location.replace(url.href);
    else {
      const anchor = globalThis.document.createElement('a');
      anchor.href = url.href; anchor.target = '_blank'; anchor.rel = 'noopener noreferrer'; anchor.click();
    }
  } catch (error) { tab?.close(); showError(errorRoot,error); }
}
function bindDownloads(ctx, root, documents) {
  root.querySelectorAll('[data-team-download]').forEach(button => button.addEventListener('click', async () => {
    const document = documents.find(item => item.id === button.dataset.teamDownload);
    if (!document || button.disabled) return;
    button.disabled = true;
    try { await openDocument(ctx,document,root); }
    finally { button.disabled = false; }
  }));
}
function employeeDocuments(ctx, id) {
  const employee = list(ctx.state,'employeeRecords').find(item => item.id === id);
  if (!employee) return;
  const documents = list(ctx.state,'employeeDocuments').filter(document => document.employeeId === id);
  ctx.openModal(`<span class="eyebrow">Documentos da equipe</span><h2>${esc(employee.fullName)}</h2>${errorBox()}${documentRows(documents)}<details class="team-upload" open><summary>Enviar documento</summary><form id="team-document-form" class="form-stack">${errorBox()}<label>Título<input name="title" maxlength="180" required placeholder="Identificação do documento"></label><div class="field-grid"><label>Tipo<select name="kind"><option value="payslip">Holerite</option><option value="vacation">Férias</option><option value="epi">EPI</option><option value="other">Outro</option></select></label><label>Competência / referência<input name="referenceDate" type="date"></label></div><label>Arquivo<input name="file" type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" required></label><small>PDF, JPG ou PNG de até 10 MB. O arquivo ficará disponível somente para este funcionário e a administração.</small><button class="button primary full" type="submit">Enviar documento</button></form></details>`, (root,close) => {
    bindDownloads(ctx,root,documents);
    const form = root.querySelector('#team-document-form');
    form.addEventListener('submit', event => {
      event.preventDefault();
      submitForm(form,async () => {
        const data = new FormData(form); const file = data.get('file'); validateFile(file);
        const meta = { title:String(data.get('title') || '').trim(), kind:String(data.get('kind') || ''), referenceDate:String(data.get('referenceDate') || '') || null };
        if (!meta.title || meta.title.length > 180 || !Object.hasOwn(documentLabels,meta.kind)) throw new Error('Confira o título e o tipo do documento.');
        await commit(ctx,() => ctx.api.uploadDocument(id,file,meta));
        close(); ctx.rerender(); ctx.notify?.('Documento enviado.');
      });
    });
  });
}

export function bindTeamPanel({ state, user, root = document, openModal, rerender, api, notify }) {
  if (user?.role !== 'admin') return;
  const ctx = { state,user,root,openModal,rerender,api,notify };
  bindAdminTimes(ctx);
  root.querySelectorAll('[data-team-add]').forEach(button => button.addEventListener('click',() => employeeForm(ctx)));
  root.querySelectorAll('[data-team-edit]').forEach(button => button.addEventListener('click',() => employeeForm(ctx,button.dataset.teamEdit)));
  root.querySelectorAll('[data-team-documents]').forEach(button => button.addEventListener('click',() => employeeDocuments(ctx,button.dataset.teamDocuments)));
  root.querySelectorAll('[data-team-respond]').forEach(button => button.addEventListener('click',() => respondForm(ctx,button.dataset.teamRespond,button.dataset.teamDecision)));
  root.querySelectorAll('[data-team-copy-access]').forEach(button => button.addEventListener('click',async () => {
    try {
      if (!globalThis.navigator?.clipboard?.writeText) {
        openModal(`<span class="eyebrow">Acesso do funcionário</span><h2>Link de acesso</h2><p class="modal-copy">Copie este endereço e compartilhe com o funcionário.</p><input aria-label="Link de acesso do funcionário" readonly value="${esc(accessUrl())}">`);
        return;
      }
      await globalThis.navigator.clipboard.writeText(accessUrl());
      button.textContent = 'Link copiado'; notify?.('Link de acesso copiado.');
    } catch (error) { showError(root,error); }
  }));
}

export function bindEmployeePanel({ state, user, root = document, openModal, rerender, api, notify }) {
  if (user?.role !== 'employee') return;
  const employee = employeeFor(state,user);
  if (!employee || employee.status !== 'active') return;
  const ctx = { state,user,root,openModal,rerender,api,notify };
  bindTimeClock(ctx);
  bindDownloads(ctx,root,list(state,'employeeDocuments').filter(document => document.employeeId === employee.id));
  const form = root.querySelector('#employee-request-form');
  form?.addEventListener('submit',event => {
    event.preventDefault();
    submitForm(form,async () => {
      const data = new FormData(form);
      const draft = { employeeId:employee.id, kind:String(data.get('kind') || ''), requestedOn:String(data.get('requestedOn') || ''), message:String(data.get('message') || '').trim() };
      if (!['time_off','vacation','document'].includes(draft.kind)) throw new Error('Escolha folga, férias ou documento. A correção de ponto aguarda integração.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.requestedOn) || !draft.message || draft.message.length > 2000) throw new Error('Informe a data e uma mensagem de até 2.000 caracteres.');
      await commit(ctx,() => api.saveRequest(draft));
      rerender(); notify?.('Solicitação enviada.');
    });
  });
}
