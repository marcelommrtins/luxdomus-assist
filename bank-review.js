// The review holds choices in memory until the administrator submits the batch.
const drafts=new Map();
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const brl=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const money=value=>brl.format(value);
const dayLabel=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')?value.split('-').reverse().join('/'):'Data a conferir';
const cents=value=>Math.round(Number(value)*100);
const bankCategories={restaurant:'Restaurante e alimentação',market:'Mercado',fuel:'Combustível',material:'Materiais',labor:'Mão de obra',transport:'Transporte',third_party:'Terceiros',tax:'Impostos',transfer:'Transferência bancária',other:'Outros'};
const natures={income:{other:'Outra entrada',revenue:'Recebimento de cliente',advance:'Adiantamento',reimbursement:'Reembolso',transfer:'Transferência',loan:'Empréstimo'},expense:{other:'Outra despesa',material:'Material',labor:'Mão de obra',fuel:'Combustível',transport:'Transporte',tools:'Ferramentas',tax:'Impostos',refund:'Reembolso'}};
const kinds={material:'Material',labor:'Mão de obra',transport:'Transporte',third_party:'Terceiros',other:'Outra despesa'};
const opt=(id,label,current)=>`<option value="${esc(id)}" ${id===current?'selected':''}>${esc(label)}</option>`;
const normal=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const sourceId=r=>r?.financialEntryId||r?.entryId;
function session(ctx,doc) {
  const key=[ctx.user.id,doc.id,doc.updatedAt].join('/');
  if (!drafts.has(key)) drafts.set(key,{edits:new Map(),held:new Set(),message:'',busy:false});
  return drafts.get(key);
}
function suggestion(row) {
  const label=normal(row.description);
  if (/^\s*(saldo(?:s)?\b|totais\b|total (?:de |do |dos )?(?:creditos|debitos|entradas|saidas|movimentos|periodo|extrato)|limite disponivel)/.test(label)) return 'Saldo do extrato';
  if (/entre (?:as |minhas |suas |nossas |proprias )?contas|mesma titularidade|contas? (?:de )?(?:mesmo titular|titularidade propria)/.test(label)) return 'Entre contas próprias';
  const counterparty=row.direction==='income'
    ? label.match(/\b(?:recebid[oa] (?:de|da|do)|remetente|origem)\s*[:\-]?\s*(.+)/)?.[1]
    : label.match(/\b(?:enviad[oa] (?:para|a)|favorecid[oa]|destinatari[oa]|destino)\s*[:\-]?\s*(.+)/)?.[1];
  if (/\b(?:pix|ted|transferencia)\b/.test(label) && /^lux\s?domus(?:\s+instalacoes e automacao(?:\s+ltda)?\b|\s*(?:$|[,;|·]))/.test(counterparty||'')) return 'Entre contas próprias';
  if (/\b(reembols\w*|estorn\w*|ressarc\w*|devolu\w*)\b/.test(label)) return 'Reembolso ou devolução';
  return '';
}
function initialDraft(row) {
  const kind=row.direction==='income'?'receipt':Object.hasOwn(kinds,row.category)?row.category:row.category==='fuel'?'transport':'other';
  return {direction:row.direction,kind,amount:row.amount,occurred_on:row.date,description:String(row.description||'').slice(0,240),status:'paid'};
}
function complete(d) {
  const day=new Date(d.occurred_on+'T12:00:00Z');
  return ['income','expense'].includes(d.direction)&&Number.isFinite(day.getTime())&&day.toISOString().slice(0,10)===d.occurred_on&&Number(d.amount)>0&&String(d.description||'').trim().length>=2;
}
const isActive=e=>e&&!e.deletedAt&&e.status!=='cancelled';
function matches(ctx,doc,d,prior) {
  if (!complete(d)) return [];
  const work=ctx.state.workProjectEntries||[],general=ctx.state.financialEntries||[],projects=ctx.state.workProjects||[];
  const same=e=>isActive(e)&&e.id!==sourceId(prior)&&e.direction===d.direction&&cents(e.amount)===cents(d.amount)&&e.occurredOn===d.occurred_on;
  const used=new Set((ctx.state.workDocumentReviews||[]).filter(r=>r.documentId===doc.id && r!==prior).map(sourceId));
  const choices=[];
  for(const entry of work) if(same(entry)&&entry.status==='paid'&&(doc.projectId==null||doc.projectId===entry.projectId)&&!used.has(entry.id)){
    const name=projects.find(p=>p.id===entry.projectId)?.name || 'Obra';
    choices.push({action:'link_work',target:entry.id,label:`${name} · ${entry.description}`});
  }
  if (doc.projectId==null&&!prior?.financialEntryId) for(const e of general) if(same(e)&&e.status==='paid'&&!used.has(e.id)) choices.push({action:'link_general',target:e.id,label:`Financeiro geral · ${e.description}`});
  if(!prior?.financialEntryId && d.direction==='expense') for(const c of ctx.state.workInvoiceCosts||[]){
    const e=work.find(e=>e.id===c.entry_id);
    const age=(Date.parse(d.occurred_on)-Date.parse(c.issued_on))/86400000;
    if(isActive(e)&&e.status==='pending'&&cents(c.total)===cents(d.amount)&&age>=-7&&age<=180&&(doc.projectId==null||doc.projectId===c.project_id)) choices.push({action:'settle',target:c.id,label:`Pagar NF ${c.number||''} · ${c.issuer_name||e.description}`});
  }
  return choices;
}
export function bankReviewRows(ctx,doc,selection=session(ctx,doc)) {
  const reviews=(ctx.state.workDocumentReviews||[]).filter(r=>r.documentId===doc.id);
  const work=ctx.state.workProjectEntries||[],general=ctx.state.financialEntries||[];
  return (doc.analysis?.transactions || []).map((row,index)=>{
    const prior=reviews.find(r=>Number(r.rowIndex)===index), edit=selection.edits.get(index);
    const entry=prior?.action==='imported'&&(prior.entryId?work:general).find(e=>e.id===sourceId(prior)&&isActive(e));
    const draft=edit?.draft || initialDraft(row);
    const hint=suggestion(row),balance=hint==='Saldo do extrato';
    const candidates=balance?[]:matches(ctx,doc,draft,prior);
    let action=edit?.action || (entry?'posted':prior?'omitted':balance?'balance':hint?'ignore':!complete(draft)||candidates.length||selection.held.has(index)?'hold':'post');
    if(balance) action='balance';
    const reason=hint||(candidates.length?'Possível lançamento já registrado':selection.held.has(index)?'Possível duplicidade':!complete(draft)?'Dados incompletos':'');
    return {index,row,draft,prior,entry,candidates,action,reason,balance,edit};
  });
}
const selected=r=>['post','separate','link_work','link_general','settle'].includes(r.action);
const link=r=>['link_work','link_general','settle'].includes(r.action);
export function bankSelectionOperations(data) {
  return data.filter(r=>selected(r)||r.action==='ignore'&&!r.prior).map(r=>{
    const op={index:r.index,action:r.action};
    if (op.action!=='ignore') {
      op.draft=r.draft;
      if (r.prior&&!r.entry) op.reopen=true;
      for (const k of ['target','extra','nature']) if (r.edit?.[k]) op[k]=r.edit[k];
    }
    return op;
  });
}
function rowHTML(r) {
  const cls=r.action==='posted'?'posted':selected(r)?'selected':r.action==='hold'?'hold':'off';
  const status=r.action==='posted'?'Já lançado':link(r)?(r.action==='settle'?'Pagamento a conciliar':'Vínculo selecionado'):selected(r)?'Selecionado':r.action==='hold'?'Conferir':r.action==='later'?'Para depois':r.action==='balance'?'Informativo':'Fora do lançamento';
  const btn=(cmd,label,style='ghost')=>`<button type="button" class="button ${style}" data-bank-action="${cmd}" data-index="${r.index}">${label}</button>`;
  let controls='';
  if(r.entry) {
    if(r.prior.financialEntryId&&r.candidates.some(c=>c.action==='link_work')) controls+=btn('edit',link(r)?'Rever vínculo':'Conciliar com obra','secondary');
    if(link(r)) controls+=btn('undo','Desfazer');
    else controls+=btn('remove','Excluir lançamento','ghost danger');
    controls+=btn('classify','Material extra');
  } else if(!r.balance) {
    if(selected(r)) controls=btn('edit','Editar')+btn('omit','Excluir','ghost danger');
    else if(r.action==='hold') controls=btn('edit','Conferir','secondary')+btn('omit','Excluir','ghost danger');
    else controls=btn('include','Incluir','secondary');
  }
  const val=r.draft.amount;
  return `<li class="bank-row ${cls}"><div class="bank-line-info"><small>${dayLabel(r.draft.occurred_on)} · ${r.draft.direction==='income'?'Entrada':r.draft.direction==='expense'?'Saída':'Tipo a conferir'}${r.row.category?' · '+esc(bankCategories[r.row.category]||'Outros'):''}</small><strong>${esc(r.draft.description||'Descrição a conferir')}</strong>
    <small>${status}${r.reason?' · '+esc(r.reason):''}</small></div><strong class="bank-line-value ${r.draft.direction==='income'?'positive-text':'negative-text'}">${val==null?'Valor a conferir':(r.draft.direction==='expense'?'− ':'+ ')+money(val)}</strong><div class="bank-line-actions">${controls}</div></li>`;
}
function monthButtons(ctx,doc,data) {
  if (doc.projectId!==null) return '';
  const months=[...new Set(data.filter(r=>r.entry).map(r=>String(r.entry.occurredOn||'').slice(0,7)).filter(m=>/^\d{4}-\d{2}$/.test(m)))].sort().reverse();
  return months.map(m=>{
    const label=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric'}).format(new Date(m+'-15T12:00:00'));
    return `<button class="button ghost" type="button" data-bank-month="${m}">Ver ${label} no financeiro</button>`;
  }).join('');
}
function contents(ctx,doc) {
  const s=session(ctx,doc),data=bankReviewRows(ctx,doc,s),chosen=data.filter(selected);
  const total=dir=>chosen.filter(r=>r.draft.direction===dir).reduce((sum,r)=>sum+cents(r.draft.amount),0)/100;
  const available=data.some(r=>r.action==='later'&&!r.reason);
  const ops=bankSelectionOperations(data),holds=data.filter(r=>r.action==='hold').length;
  return `<div class="section-head"><div><h3>Conferir movimentações</h3><p>Exclua o que quiser deixar de fora e lance a seleção no financeiro.</p></div><div class="bank-line-actions">${chosen.length?`<button class="button ghost" type="button" data-bank-bulk="none">Desmarcar todos</button>`:''}${available?`<button class="button ghost" type="button" data-bank-bulk="available">Selecionar disponíveis</button>`:''}</div></div>
    ${s.message?`<p class="doc-info" role="status">${esc(s.message)}</p>`:''}${holds?`<p class="bank-attention">${holds} movimento(s) aguardando conferência.</p>`:''}
    ${data.length?`<ul class="bank-review-list">${data.map(rowHTML).join('')}</ul>`:'<p class="empty">Nenhuma movimentação identificada neste extrato.</p>'}
    ${data.length?`<div class="bank-review-foot"><div><strong>${chosen.length} movimento(s) selecionado(s)</strong><small>Entradas ${money(total('income'))} · Saídas ${money(total('expense'))}</small></div>
      <button type="button" class="button primary" data-bank-submit ${!ops.length||s.busy?'disabled':''}>${s.busy?'Salvando…':chosen.length?'Lançar selecionados':'Salvar exclusões'}</button></div>${monthButtons(ctx,doc,data)}`:''}`;
}
export function renderBankReview(ctx,doc) {
  return `<section class="doc-analysis-block bank-review" data-bank-review="${esc(doc.id)}">${contents(ctx,doc)}</section>`;
}
function editRow(ctx,doc,r,save) {
  const d=r.draft,onlyLink=Boolean(r.entry), s=session(ctx,doc);
  const possible=r.candidates.map(c=>opt(c.action+'/'+c.target,c.label,r.edit?.target===c.target?c.action+'/'+c.target:'')).join('');
  const first=r.edit?.target?'':onlyLink||r.candidates.length?' selected':'';
  const projects=(ctx.state.workProjects||[]).filter(p=>!doc.projectId||doc.projectId===p.id);
  const decision=possible||onlyLink||s.held.has(r.index);
  const fields=onlyLink?'':`<label>Descrição<input name="description" maxlength="240" value="${esc(d.description)}" required></label>
    <div class="bank-fields"><label>Data<input name="day" type="date" value="${esc(d.occurred_on)}" required></label><label>Valor (R$)<input name="amount" type="number" step="0.01" min="0.01" value="${esc(d.amount)}" required></label></div>
    <label>Movimento<select name="direction">${opt('income','Entrada',d.direction)}${opt('expense','Saída',d.direction)}</select></label>
    <label>Classificação<select name="nature"></select></label>
    ${projects.length?`<label>Material extra da obra<select name="extra">${opt('','Sem vínculo de material extra',r.edit?.extra||'')}${projects.map(p=>opt(p.id,p.name,r.edit?.extra)).join('')}</select></label>`:''}`;
  ctx.openModal(`<h2>${onlyLink?'Conciliar com a obra':'Conferir movimento'}</h2><p class="modal-copy">${esc(r.row.description)} · ${dayLabel(d.occurred_on)} · ${money(d.amount||0)}</p>
    <form class="form-stack" data-bank-edit>${decision?`<label>Como registrar<select name="choice" required><option value=""${first}>Selecione uma opção</option>${possible}${onlyLink?'':opt('separate','Registrar como outro movimento',r.action==='separate'?'separate':'')}</select></label>`:''}
    ${onlyLink?'<p>Ao confirmar o lote, o registro da obra também aparecerá no financeiro geral. O consolidado contará esse valor uma vez.</p>':`<div class="bank-edit-fields">${fields}</div>`}
    <p class="doc-error" role="alert" hidden></p><button class="button primary" type="submit">Guardar na seleção</button></form>`,(root,close)=>{
    const form=root.querySelector('[data-bank-edit]'), f=form.elements;
    function categories() {
      if(!f.nature) return;
      const options=doc.projectId && f.direction.value==='expense'?kinds:natures[f.direction.value];
      const picked=r.edit?.nature || (doc.projectId?d.kind:r.row.category);
      f.nature.innerHTML=Object.entries(options).map(([k,v])=>opt(k,v,picked)).join('');
    }
    function fieldsVisibility(){const hidden=f.choice?.value.includes('/');const fields=form.querySelector('.bank-edit-fields');if(fields){fields.hidden=Boolean(hidden);for(const input of fields.querySelectorAll('input,select'))input.disabled=Boolean(hidden);}}
    categories();fieldsVisibility();f.direction?.addEventListener('change',categories);f.choice?.addEventListener('change',fieldsVisibility);
    form.addEventListener('submit',event=>{
      event.preventDefault();const choice=f.choice?.value;
      if(choice?.includes('/')) {const [action,target]=choice.split('/');save({action,target,draft:d});close();return;}
      const direction=f.direction.value, nature=f.nature.value;
      const kind=direction==='income'?'receipt':Object.hasOwn(kinds,nature)?nature:nature==='fuel'?'transport':'other';
      const draft={direction,kind,amount:Number(f.amount.value),occurred_on:f.day.value,description:f.description.value.trim(),status:'paid'};
      if(!complete(draft)){const err=form.querySelector('[role=alert]');err.hidden=false;err.textContent='Confira a data, a descrição e o valor.';return;}
      const op={action:choice==='separate'?'separate':'post',draft};
      if(f.extra?.value)op.extra=f.extra.value;
      else if(!doc.projectId)op.nature=nature;
      save(op);close();
    });
  });
}
export function bindBankReview(ctx,doc) {
  const panel=ctx.root.querySelector('[data-bank-review]');
  if(!panel||panel.dataset.bankReview!==doc.id) return;
  const s=session(ctx,doc);
  const paint=()=>{panel.innerHTML=contents(ctx,doc);};
  panel.addEventListener('click',async event=>{
    const el=event.target.closest('button');if(!el||el.disabled||s.busy)return;
    const data=bankReviewRows(ctx,doc,s);
    if(el.dataset.bankBulk){
      for (const r of data) {
        if (el.dataset.bankBulk==='none' && selected(r)) {
          if(r.entry) s.edits.delete(r.index);
          else s.edits.set(r.index,{...r.edit,action:'later'});
        } else if(el.dataset.bankBulk==='available' && r.action==='later' && !r.reason) s.edits.set(r.index,{...r.edit,action:'post'});
      }
      paint();return;
    }
    if(el.hasAttribute('data-bank-submit')){
      const ops=bankSelectionOperations(data);if(!ops.length)return;
      s.busy=true;s.message='';paint();
      try {
        const result=await ctx.api.commitBankSelection(doc,ops);
        const held=new Set(result.held || []);
        for (const op of ops){s.edits.delete(op.index);s.held.delete(op.index);}
        for (const idx of held) s.held.add(idx);
        s.message=`${result.posted} lançado(s), ${result.linked} conciliado(s) e ${result.ignored} deixado(s) de fora.${held.size?' Confira as possíveis duplicidades.':''}`;
        try {await ctx.api.refresh();} catch {s.message+=' Atualize a página para conferir os saldos.';return;}
        s.busy=false;ctx.rerender();
      }catch(err){s.message=err?.message||'Não foi possível salvar a seleção.';}
      finally{s.busy=false;if(panel.isConnected!==false)paint();}
      return;
    }
    if(el.dataset.bankMonth){ctx.api.openFinanceMonth(el.dataset.bankMonth);return;}
    const r=data[Number(el.dataset.index)],cmd=el.dataset.bankAction;if(!r||!cmd)return;
    const save=choice=>{s.edits.set(r.index,choice);s.message='';paint();};
    if(cmd==='omit')return save({...r.edit,action:'ignore'});
    if(cmd==='undo'){s.edits.delete(r.index);paint();return;}
    if(cmd==='remove'&&r.entry)return ctx.api.removeLedgerEntry(r.entry.id,r.prior.entryId?'work':'general',ctx.rerender);
    if(cmd==='classify'&&r.entry)return ctx.api.editLedgerEntry(r.entry.id,r.prior.entryId?'work':'general',ctx.rerender,true);
    if(cmd==='include'&&complete(r.draft)&&!r.candidates.length&&!s.held.has(r.index))return save({...r.edit,action:'post',draft:r.draft});
    if(cmd==='include'||cmd==='edit')editRow(ctx,doc,r,save);
  });
}
