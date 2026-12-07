import { supabase } from './supabase.js?v=47';
const esc = value => String(value ?? '').replace(/[&<>"']/g,char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const labels = { draft:'Rascunho de teste',built_unsigned:'XML de teste validado',built_signed:'Certificado validado',authorize_pending:'Aguardando autorização de teste',authorized:'Teste autorizado pela SEFAZ',error:'Teste com pendência' };
const date = value => value ? value.slice(0,10).split('-').reverse().join('/') : 'não informada';
export function renderContoraPanel() {
  return `<section class="surface fiscal-list" id="contora-fiscal"><div class="section-head"><div><span class="eyebrow">NF-e · Mercadorias</span><h2 id="contora-title">Conexão com a Fiscal Contora</h2><p id="contora-message">Consultando o cadastro da empresa e o certificado.</p></div><button class="button secondary" type="button" data-contora-check>Consultar resultado</button></div><div id="contora-details"></div><div class="page-actions"><button class="button secondary" type="button" data-contora-sign disabled>Validar certificado</button><button class="button secondary" type="button" data-contora-authorize disabled>Autorizar nota de teste</button><button class="button secondary" type="button" data-contora-xml disabled>Baixar XML de teste</button><button class="button secondary" type="button" data-contora-pdf disabled>Baixar DANFE de teste</button></div><p class="fiscal-footnote">Homologação: os documentos desta conexão são testes sem valor fiscal. A emissão de mercadorias em produção ainda não está habilitada.</p></section>`;
}
export function bindContoraPanel({ state,user,openModal }) {
  const root = document.querySelector('#contora-fiscal');
  if (!root) return;
  const title = root.querySelector('#contora-title'), message = root.querySelector('#contora-message');
  const buttons = [...root.querySelectorAll('button')];
  let configuration, busy = false;
  const request = async action => {
    const { data } = await supabase.auth.getSession();
    if (!data.session?.access_token) throw new Error('Entre na sua conta para continuar.');
    return fetch('/api/fiscal/contora',{ method:'POST',headers:{ 'content-type':'application/json',authorization:`Bearer ${data.session.access_token}` },body:JSON.stringify({ action }) });
  };
  const call = async action => {
    const response = await request(action), data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Não foi possível consultar o emissor.');
    return data;
  };
  const availability = () => {
    buttons.forEach(button => { button.disabled = busy; });
    const note = configuration?.note;
    const waiting = ['queued','processing'].includes(note?.processing_status) || note?.status === 'authorize_pending';
    root.querySelector('[data-contora-sign]').disabled = busy || !configuration?.company?.has_certificate || waiting || !!note?.signed;
    root.querySelector('[data-contora-authorize]').disabled = busy || note?.status !== 'built_signed' || waiting;
    root.querySelector('[data-contora-xml]').disabled = busy || !note?.signed;
    root.querySelector('[data-contora-pdf]').disabled = busy || !note?.authorized;
  };
  const check = async () => {
    configuration = await call('configuration');
    const { company,note } = configuration;
    title.textContent = note.authorized ? 'NF-e de mercadorias · teste concluído' : 'Fiscal Contora conectada · homologação';
    const waiting = ['queued','processing'].includes(note.processing_status);
    message.textContent = `${labels[note.status] || note.status}${waiting ? ' · em processamento' : ''}${note.message ? ` — ${note.message}` : ''}`;
    root.querySelector('#contora-details').innerHTML = `<p class="fiscal-summary"><strong>${esc(company.name)}</strong><br>CNPJ ${esc(company.document)} · Inscrição estadual ${esc(company.state_registration)}<br>${company.has_certificate ? `Certificado A1 cadastrado · validade ${esc(date(company.certificate_valid_until))}` : 'Certificado pendente'}<br>Nota de homologação: série ${esc(note.series)}, número ${esc(note.number)}${note.protocol ? ` · protocolo ${esc(note.protocol)}` : ''}</p>`;
    availability();
  };
  const run = async action => {
    if (busy) return;
    busy = true; availability();
    try { await action(); } catch (error) { message.textContent = error.message; } finally { busy = false; availability(); }
  };
  root.querySelector('[data-contora-check]').addEventListener('click',() => run(check));
  root.querySelector('[data-contora-sign]').addEventListener('click',() => run(async () => { const data = await call('sign_test'); await check(); message.textContent = data.message; }));
  root.querySelector('[data-contora-authorize]').addEventListener('click',() => {
    openModal(`<span class="eyebrow">Homologação · sem valor fiscal</span><h2>Autorizar a nota de teste?</h2><p class="modal-copy">Será enviada à SEFAZ a nota de demonstração da série 800, número 1, em homologação. Ela usa dados fictícios e não representa uma venda real.</p><button class="button primary full" type="button" id="contora-confirm-test">Autorizar em homologação</button>`);
    document.querySelector('#contora-confirm-test')?.addEventListener('click',async event => {
      event.currentTarget.disabled = true;
      await run(async () => { const data = await call('authorize_test'); await check(); message.textContent = data.message; });
      document.querySelector('[data-modal-close]')?.click();
    });
  });
  const download = async (action,extension) => {
    const response = await request(action);
    if (!response.ok) { const data = await response.json(); throw new Error(data.error || 'Documento indisponível.'); }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a'); link.href = url; link.download = `LuxDomus_NFe_HOMOLOGACAO_800_1.${extension}`; link.click();
    setTimeout(() => URL.revokeObjectURL(url),10000);
  };
  root.querySelector('[data-contora-xml]').addEventListener('click',() => run(() => download('download_xml','xml')));
  root.querySelector('[data-contora-pdf]').addEventListener('click',() => run(() => download('download_pdf','pdf')));
  if (!state.remote || user.role !== 'admin') {
    buttons.forEach(button => { button.disabled = true; });
    title.textContent = state.remote ? 'Configuração gerenciada pelo administrador' : 'NF-e de mercadorias · homologação';
    message.textContent = state.remote ? 'O administrador pode consultar o emissor e acompanhar os testes.' : 'Na conta real, consulte o cadastro, valide o certificado e acompanhe a nota de teste por aqui.';
    return;
  }
  run(check);
}
