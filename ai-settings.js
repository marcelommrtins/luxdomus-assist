const screens = new Map();
const testStates = new Set(['not_tested','success','invalid_key','no_credit','not_allowed','unavailable']);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
function screenFor(user) {
  if (!screens.has(user.id)) screens.set(user.id,{metadata:null,loaded:false,busy:false,blockedSave:false,blockedTest:false,error:'',notice:''});
  return screens.get(user.id);
}
function metadata(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid configuration');
  return {
    configured:value.configured === true,enabled:value.enabled === true,test_in_progress:value.test_in_progress === true,
    model:typeof value.model === 'string' && value.model.length <= 80 ? value.model : '—',
    updated_at:typeof value.updated_at === 'string' ? value.updated_at.slice(0,40) : null,
    last_test_status:testStates.has(value.last_test_status) ? value.last_test_status : 'not_tested',
    last_test_at:typeof value.last_test_at === 'string' ? value.last_test_at.slice(0,40) : null
  };
}
function dateLabel(value) {
  if (!value) return 'Ainda não realizado';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(date) : 'Data indisponível';
}
function statusFor(value) {
  if (!value) return {label:'Conferindo configuração',tone:'waiting',title:'Sua conexão com a OpenAI',copy:'Aguarde a consulta da configuração ou use Atualizar situação.'};
  if (!value.configured) return {label:'Sem chave cadastrada',tone:'waiting',title:'Conecte a IA ao LuxDomus',copy:'Cadastre sua chave para habilitar a leitura de contratos, notas, plantas e extratos em PDF ou imagem.'};
  if (!value.enabled) return {label:'Conexão desativada',tone:'waiting',title:'A análise por IA está desativada',copy:'A chave permanece protegida no servidor. Para reativar a conexão, cadastre novamente a chave que deseja utilizar.'};
  if (value.test_in_progress) return {label:'Teste aguardando confirmação',tone:'waiting',title:'Confira o resultado do teste',copy:'Há um teste em andamento ou ainda sem confirmação. Use Atualizar situação para consultar o resultado antes de testar novamente.'};
  const states = {
    not_tested:{label:'Chave cadastrada',tone:'waiting',title:'Falta conferir a conexão',copy:'A chave foi guardada. Use Testar conexão para conferir a autenticação, o acesso ao modelo e os créditos disponíveis.'},
    success:{label:'Conexão testada',tone:'success',title:'A IA respondeu ao teste',copy:'O teste de conexão foi concluído. A análise de cada documento continua sujeita aos créditos e limites da sua conta.'},
    invalid_key:{label:'Chave inválida',tone:'error',title:'Confira a chave da OpenAI',copy:'O teste não confirmou a autenticação. Cadastre uma chave ativa pertencente ao projeto que deseja utilizar.'},
    no_credit:{label:'Créditos pendentes',tone:'waiting',title:'Confira os créditos da API',copy:'O teste indicou falta de créditos ou cota disponível. Confira o faturamento da sua conta OpenAI antes de analisar documentos.'},
    not_allowed:{label:'Acesso não liberado',tone:'error',title:'Confira as permissões da chave',copy:'O teste não confirmou acesso ao modelo configurado. Confira as permissões do projeto e da chave na OpenAI.'},
    unavailable:{label:'Teste não confirmado',tone:'waiting',title:'Não foi possível confirmar a conexão',copy:'A resposta do teste não pôde ser confirmada. Confira a conexão e o consumo antes de solicitar outro teste.'}
  };
  return states[value.last_test_status];
}
function errorMessage(error,operation) {
  if (error?.uncertain) return operation === 'save'
    ? 'O envio da chave ficou sem confirmação. Use Atualizar situação antes de cadastrar novamente.'
    : 'A operação ficou sem confirmação. Atualize a situação antes de tentar novamente.';
  const codes = {
    UNAUTHORIZED:'Sua sessão terminou. Entre novamente para configurar a IA.',
    FORBIDDEN:'Esta configuração está disponível apenas para a administração.',
    INVALID_KEY_FORMAT:'Confira a chave completa da OpenAI e tente novamente.',
    INVALID_KEY:'Confira a chave completa da OpenAI e tente novamente.',
    INVALID_REQUEST:'Confira os dados e tente novamente.',
    AI_TEST_COOLDOWN:'Aguarde um minuto entre os testes de conexão.',
    TEST_COOLDOWN:'Aguarde um minuto entre os testes de conexão.',
    RATE_LIMITED:'Aguarde um momento antes de testar novamente.',
    CONNECTION_CHANGED:'A configuração mudou durante a operação. Atualize a situação para conferir.',
    AI_NOT_CONFIGURED:'Cadastre e ative uma chave antes de testar a conexão.'
  };
  return codes[error?.code] || (operation === 'refresh' ? 'Não foi possível consultar a configuração. Tente Atualizar situação novamente.' : 'Não foi possível confirmar a operação. Atualize a situação para conferir.');
}
function messages(screen) {
  return `${screen.error ? `<p class="ai-settings-error" role="alert">${esc(screen.error)}</p>` : ''}${screen.notice ? `<p class="ai-settings-notice" role="status">${esc(screen.notice)}</p>` : ''}`;
}

export function renderAISettings({state,user}) {
  if (user?.role !== 'admin') return '<section class="surface"><h2>Acesso restrito</h2><p>A configuração da IA está disponível para a administração.</p></section>';
  const screen = screenFor(user),config=screen.metadata,status=statusFor(config);
  const projects=(state?.workProjects || []).filter(p=>p.status!=='archived');
  return `<div class="ai-settings" data-ai-settings="${esc(user.id)}">
    <div class="page-heading"><div><span class="eyebrow">Conexões da empresa</span><h1>Configuração da IA</h1><p>Conecte a OpenAI para analisar os documentos das suas obras.</p></div></div>
    <section class="surface doc-ai-launch"><div><h2>Analisar documentos de uma obra</h2><p>Escolha a obra para anexar arquivos ou aproveitar uma análise salva.</p></div>${projects.length?`<form data-ai-project-form><label>Obra<select name="project" required>${projects.length>1?'<option value="">Selecione a obra</option>':''}${projects.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label><button class="button primary" type="submit">Abrir documentos</button></form>`:'<button class="button secondary" type="button" data-view="projects">Abrir obras</button>'}</section>
    ${messages(screen)}
    <section class="surface ai-settings-status ${status.tone}"><div><span class="ai-settings-badge">${esc(status.label)}</span><h2>${esc(status.title)}</h2><p>${esc(status.copy)}</p></div><button type="button" class="button secondary" data-ai-settings-refresh>Atualizar situação</button></section>
    <div class="ai-settings-grid">
      <section class="surface ai-settings-key"><span class="eyebrow">Acesso à OpenAI</span><h2>${config?.configured ? 'Cadastrar uma chave' : 'Cadastrar chave da API'}</h2><p>Crie uma chave no projeto da sua conta OpenAI e cadastre diretamente aqui.</p>
        <a class="ai-settings-link" href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer">Abrir minhas chaves na OpenAI ↗</a>
        <form data-ai-settings-form class="form-stack" autocomplete="off"><label for="ai-settings-key">Chave da API OpenAI<input id="ai-settings-key" name="ai_key" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="512" aria-describedby="ai-settings-key-help" placeholder="Cole sua chave aqui" ${screen.blockedSave ? 'disabled' : ''} required></label><p id="ai-settings-key-help" class="ai-settings-caption">A chave é guardada de forma criptografada no servidor. Ela não será exibida nesta tela depois de salva.</p><button type="submit" class="button primary" ${screen.blockedSave ? 'disabled' : ''}>${screen.blockedSave ? 'Atualize a situação para continuar' : 'Salvar chave'}</button></form>
      </section>
      <section class="surface ai-settings-test"><span class="eyebrow">Conferência da integração</span><h2>Teste de conexão</h2><p>O teste envia uma mensagem curta à OpenAI. Ele pode consumir créditos da sua API e não utiliza documentos da empresa.</p><dl class="ai-settings-facts"><div><dt>Modelo configurado</dt><dd>${esc(config?.model || '—')}</dd></div><div><dt>Último teste</dt><dd>${esc(dateLabel(config?.last_test_at))}</dd></div><div><dt>Configuração atualizada em</dt><dd>${esc(config?.updated_at ? dateLabel(config.updated_at) : 'Ainda não cadastrada')}</dd></div></dl><button type="button" class="button secondary" data-ai-settings-test ${!config?.configured || !config.enabled || config.test_in_progress || screen.blockedTest ? 'disabled' : ''}>Testar conexão</button><p class="ai-settings-caption">A assinatura do ChatGPT e o uso da API são gerenciados separadamente. Confira os créditos e limites da sua conta OpenAI.</p></section>
    </div>
    <section class="surface ai-settings-privacy"><div><span class="eyebrow">Documentos e uso</span><h2>Você escolhe o que analisar</h2><p>Os documentos só são enviados à OpenAI quando você solicita uma análise. XML de NF-e e extratos CSV/OFX compatíveis continuam com leitura local.</p><p>Contratos e plantas podem preencher o cadastro da obra. Você escolhe quais diferenças aplicar e quais lançamentos incluir no financeiro.</p></div>${config?.configured && config.enabled ? '<button type="button" class="button ghost" data-ai-settings-disable>Desativar conexão</button>' : ''}</section>
  </div>`;
}

export function bindAISettings({state,user,root=document,api,rerender,openModal}) {
  if (user?.role !== 'admin') return Promise.resolve();
  const panel=root.querySelector('[data-ai-settings]');
  if (!panel) return Promise.resolve();
  const screen=screenFor(user),form=panel.querySelector('[data-ai-settings-form]');
  const mounted = () => panel.isConnected !== false;
  const render = () => { if (mounted()) rerender(); };
  async function run(operation,handler) {
    if (screen.busy) return;
    screen.busy=true;screen.error='';screen.notice='';
    const buttons=[...panel.querySelectorAll('button')];
    const previous=buttons.map(button=>button.disabled);
    buttons.forEach(button=>{button.disabled=true;});
    try { await handler(); }
    catch(error) {
      screen.error=errorMessage(error,operation);
      if(operation==='save' && (error?.uncertain || !['INVALID_KEY_FORMAT','INVALID_KEY','INVALID_REQUEST','UNAUTHORIZED','FORBIDDEN'].includes(error?.code))) screen.blockedSave=true;
      if(operation==='test' && error?.uncertain) screen.blockedTest=true;
    } finally {
      screen.busy=false;
      const input=form?.querySelector('input[name="ai_key"]');if(input)input.value='';
      buttons.forEach((button,index)=>{button.disabled=previous[index];});
      render();
    }
  }
  async function refresh() {
    // One initial lookup only; an offline response must not trigger a rerender
    // loop. The administrator can explicitly refresh again.
    screen.loaded=true;
    return run('refresh',async()=>{screen.metadata=metadata(await api.getConfiguration());screen.loaded=true;screen.blockedSave=false;screen.blockedTest=false;});
  }
  panel.querySelector('[data-ai-settings-refresh]')?.addEventListener('click',refresh);
  form?.addEventListener('submit',event=>{
    event.preventDefault();if(screen.busy || screen.blockedSave)return;
    const input=form.querySelector('input[name="ai_key"]');let apiKey=String(input?.value || '').trim();
    if(input)input.value='';
    if(!/^sk-[A-Za-z0-9_-]{37,509}$/.test(apiKey)) {apiKey='';screen.error='Confira a chave completa da OpenAI e tente novamente.';screen.notice='';render();return;}
    return run('save',async()=>{
      try {screen.metadata=metadata(await api.saveKey({apiKey}));screen.loaded=true;screen.blockedSave=false;screen.notice='Chave guardada. Use Testar conexão para conferir o acesso à IA.';}
      finally {apiKey='';}
    });
  });
  panel.querySelector('[data-ai-settings-test]')?.addEventListener('click',()=>{
    if(!screen.metadata?.configured || !screen.metadata.enabled || screen.blockedTest)return;
    return run('test',async()=>{screen.metadata=metadata(await api.testConnection());screen.loaded=true;screen.notice=screen.metadata.last_test_status==='success'?'O teste de conexão foi concluído.':'';});
  });
  panel.querySelector('[data-ai-settings-disable]')?.addEventListener('click',()=>{
    if(screen.busy || !screen.metadata?.configured || !screen.metadata.enabled)return;
    openModal('<span class="eyebrow">Configuração da IA</span><h2>Desativar conexão?</h2><p class="modal-copy">As novas análises por IA ficarão indisponíveis. Os documentos e as leituras já salvas serão preservados. Esta ação não revoga a chave na OpenAI.</p><form data-ai-disable-form class="form-stack"><p class="ai-settings-error" data-ai-disable-error role="alert" hidden></p><button class="button primary full" type="submit">Desativar conexão da IA</button></form>',(modalRoot,close)=>{
      const disableForm=modalRoot.querySelector('[data-ai-disable-form]');
      disableForm?.addEventListener('submit',async event=>{
        event.preventDefault();const button=disableForm.querySelector('button[type="submit"]');if(screen.busy || button.disabled)return;button.disabled=true;screen.busy=true;
        try {screen.metadata=metadata(await api.disableConnection());screen.loaded=true;screen.notice='Conexão desativada. Seus documentos e análises foram preservados.';screen.error='';close();render();}
        catch(error) {const box=disableForm.querySelector('[data-ai-disable-error]');if(box){box.textContent=errorMessage(error,'disable');box.hidden=false;}button.disabled=error?.uncertain===true;}
        finally {screen.busy=false;}
      });
    });
  });
  return !screen.loaded && !screen.busy ? refresh() : Promise.resolve();
}
