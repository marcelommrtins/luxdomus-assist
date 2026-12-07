import { renderBankReview, bindBankReview } from './bank-review.js?v=63';
const kinds = {contract:'Contrato com o cliente',invoice_in:'Nota fiscal de entrada',invoice_out:'Nota fiscal de saída',plan:'Planta ou projeto',bank_statement:'Extrato bancário',other:'Outro documento'};
const categories = {restaurant:'Restaurante e alimentação',market:'Mercado',fuel:'Combustível',material:'Materiais',labor:'Mão de obra',transport:'Transporte',third_party:'Terceiros',tax:'Impostos e taxas',transfer:'Transferência entre contas',other:'Outros'};
export const companyBankScope=Object.freeze({id:null,name:'Financeiro da LuxDomus'});
const bankStates={match_invoice:'Possível pagamento de nota de fornecedor',possible_duplicate:'Possível duplicidade',transfer:'Transferência entre contas',incomplete:'Dados incompletos',balance:'Saldo informativo'};
const financialKinds = {material:'Material',labor:'Mão de obra',transport:'Transporte',third_party:'Terceiros',other:'Outro'};
const ui = new Map();
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rows = (state,key) => Array.isArray(state?.[key]) ? state[key] : [];
const array = value => Array.isArray(value) ? value : [];
const money = value => value == null || !Number.isFinite(Number(value)) ? 'A conferir' : new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(value));
const number = value => value == null || !Number.isFinite(Number(value)) ? 'A conferir' : new Intl.NumberFormat('pt-BR',{maximumFractionDigits:4}).format(Number(value));
const options = (labels,value) => Object.entries(labels).map(([key,label])=>`<option value="${key}" ${key===value?'selected':''}>${esc(label)}</option>`).join('');
function view(ctx) { const key=`${ctx.user.id}:${ctx.project.id}`;if(!ui.has(key))ui.set(key,{documentId:null,configured:null});return ui.get(key); }
function documents(ctx) {return rows(ctx.state,'workProjectDocuments').filter(doc=>doc.projectId===ctx.project.id);}
function documentById(ctx,id) {return documents(ctx).find(doc=>doc.id===id);}
function reviewsFor(ctx,id) {return rows(ctx.state,'workDocumentReviews').filter(review=>review.documentId===id);}
function dateLabel(value) {if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value||'')))return 'Data a conferir';const parts=value.split('-');return `${parts[2]}/${parts[1]}/${parts[0]}`;}
function errorBox(){return '<p class="doc-error" data-doc-error role="alert" hidden></p>';}
function showError(root,error){const el=root.querySelector('[data-doc-error]');if(el){el.textContent=error?.message||'Não foi possível concluir a operação.';el.hidden=false;}}
function valueText(value,max,label,required=true){const result=String(value??'').trim();if(result.length>max||(required&&!result))throw new Error(`Confira ${label}.`);return result;}
function numeric(value,label,positive=false,max=999999999999.99){if(String(value??'').trim()==='')throw new Error(`Informe ${label}.`);const n=Number(value);if(!Number.isFinite(n)||n<0||(positive&&n<=0)||n>max)throw new Error(`Confira ${label}.`);return n;}
function iso(value,label,required=true){if(!value&&!required)return null;const result=String(value||'');const parsed=new Date(result+'T12:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(result)||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==result)throw new Error(`Confira ${label}.`);return result;}
async function commit(ctx,operation){const result=await operation();try{await ctx.api.refresh();}catch{const error=new Error('Alteração salva. Atualize a página para conferir antes de enviar novamente.');error.saved=true;throw error;}return result;}
async function submit(form,operation){const button=form.querySelector('button[type="submit"]');if(!button||button.disabled)return;const label=button.textContent;button.disabled=true;button.textContent='Processando…';const box=form.querySelector('[data-doc-error]');if(box)box.hidden=true;let blocked=false;try{await operation();}catch(error){blocked=error?.saved===true||error?.uncertain===true||error?.analysisCompleted===true;showError(form,error?.uncertain?new Error('Envio sem confirmação. Atualize a página e confira os documentos e lançamentos antes de repetir.'):error);}finally{button.disabled=blocked;button.textContent=blocked?'Confira o histórico — atualize a página':label;}}
function modal(ctx,html,selector,handler){ctx.openModal(html,(root,close)=>{const form=root.querySelector(selector);form?.addEventListener('submit',event=>{event.preventDefault();submit(form,()=>handler(form,root,close));});});}
function formHead(ctx,title){return `<span class="eyebrow">${esc(ctx.project.name)}</span><h2>${esc(title)}</h2>`;}
function evidence(value){return value?`<small class="doc-evidence">Trecho de origem: ${esc(value)}</small>`:'';}

const projectFieldLabels = {
  contract_value:'Valor contratado', start_on:'Início da obra', end_on:'Previsão de entrega',
  scope:'Escopo da obra', payment_terms:'Condições de pagamento'
};
const fieldStatus = {
  filled:'Preenchido', replaced:'Atualizado', same:'Já consta na obra', open:'Em aberto',
  different:'Valores diferentes', date_conflict:'Confira o período da obra'
};
const localFile = doc => /\.(xml|csv|ofx)$/i.test(doc.name);
const hasProjectFields = doc => doc.kind==='contract' || doc.kind==='plan';

function formatField(key,value) {
  if (value == null || value === '') return 'Em aberto';
  if (key==='contract_value') return money(value);
  if (key==='start_on' || key==='end_on') return dateLabel(value);
  return String(value);
}
const isInvoice = doc => doc.kind==='invoice_in' || doc.kind==='invoice_out';

export function renderPurchaseItems(items,title='Equipamentos e materiais das notas') {
  if (!items?.length) return '';
  return `<section class="surface doc-analysis-block purchase-items"><div class="section-head"><div><h2>${esc(title)}</h2><p>${items.length} ${items.length===1?'item de nota':'itens de notas'} · quantidades conforme o fornecedor</p></div></div><div class="table-wrap"><table><thead><tr><th>Equipamento ou material</th><th>Quantidade</th></tr></thead><tbody>${items.map(item=>`<tr><td>${esc(item.description)}</td><td>${item.quantity==null?'A conferir':number(item.quantity)} ${esc(item.unit || '')}</td></tr>`).join('')}</tbody></table></div></section>`;
}

function invoiceResult(result) {
  switch(result.state) {
    case 'applied': return `Custo de ${money(result.total)} registrado na obra. Dossiê atualizado com ${result.count} itens.`;
    case 'already_applied': return 'Esta nota já consta no custo e no dossiê da obra.';
    case 'other_project': return 'Esta nota já está registrada em outra obra. Confira onde os materiais foram destinados.';
    case 'not_purchase': return 'A operação ou o destinatário da nota indica que ela não é uma compra da LuxDomus.';
    case 'needs_items': return 'A leitura não identificou os produtos. Confira o arquivo e, se possível, anexe o XML da NF-e.';
    case 'match_required': return 'Há uma saída do mesmo valor. Confira qual lançamento corresponde à nota.';
    case 'invalid_key': return 'A chave de acesso diverge dos dados da nota. Confira o número, a série e o emitente.';
    default: return 'Confira o cabeçalho da nota para registrar a compra.';
  }
}

function savedInvoice(ctx,doc) {
  return rows(ctx.state,'workInvoiceCosts').find(row=>row.id===doc.id || row.sha256===doc.sha256 && row.project_id===doc.projectId);
}

function invoiceForm(ctx,doc,matches=[],lastHeader=null) {
  const original=doc.analysis?.invoice || {};
  const h={...(lastHeader || original)};
  if (!lastHeader && !doc.analysis?.invoice) {
    const summary=doc.analysis?.summary || '';
    const seller=summary.match(/emitida? em (\d{4}-\d{2}-\d{2}) por ([^,;]+),\s*CNPJ\s*([\d./-]{14,18})/i);
    const buyer=summary.match(/(?:para|destinat[aá]ri[oa]:?)\s+[^,;]+,\s*CNPJ\s*([\d./-]{14,18})/i);
    const total=summary.match(/(?:valor total da (?:nota|NF-e)|total (?:dos produtos e )?da nota)\s*(?:de|:)?\s*R\$\s*([\d.]+,\d{2})(?!\d)/i);
    if (seller) Object.assign(h,{issued_on:seller[1],issuer_name:seller[2].trim(),issuer_id:seller[3].replace(/\D/g,'')});
    if (buyer) h.recipient_id=buyer[1].replace(/\D/g,'');
    if (total) h.total=Number(total[1].replace(/\./g,'').replace(',','.'));
  }
  // Older saved analyses already show their source summary and product list.
  // A fiscal key in a filename is only a hint; the database checks it against the document header.
  const key=h.access_key || doc.name.match(/(?:^|\D)(\d{44})(?!\d)/)?.[1] || '';
  const fields=(label,name,value,attrs='')=>`<label>${label}<input name="${name}" value="${esc(value??'')}" ${attrs}></label>`;
  const blocked=original.operation==='other' || original.issuer_id?.replace(/\D/g,'')==='69480824000102';
  if(blocked){displayResult(ctx,doc,{message:invoiceResult({state:'not_purchase'})});return;}
  const linkChoices=matches.length?`<label>Saída do mesmo valor<select name="existing" required><option value="">Selecione o lançamento</option>${matches.map(m=>`<option value="${esc(m.choice)}">${m.choice.startsWith('general:')?'Financeiro geral':'Nesta obra'} · ${esc(m.description)} · ${esc(dateLabel(m.occurred_on))} · ${m.status==='paid'?'pago':'pendente'}</option>`).join('')}<option value="separate">São compras diferentes. Registrar outro custo.</option></select></label><p class="doc-caption">Ao escolher uma saída do financeiro geral, ela passa a pertencer a esta obra e mantém o pagamento registrado.</p>`:'';
  modal(ctx,`${formHead(ctx,'Conferir nota de fornecedor')}<p class="doc-info">O total da compra entra nos custos da obra. Os equipamentos e materiais aparecem no dossiê com as quantidades da nota.</p>${!original.number && doc.analysis?.summary?`<details class="doc-checks"><summary>Ver leitura salva</summary><p>${esc(doc.analysis.summary)}</p></details>`:''}<form id="supplier-invoice-form" class="form-stack">${errorBox()}${fields('Fornecedor','issuer_name',h.issuer_name,'maxlength="180"')}<div class="field-grid">${fields('CNPJ do fornecedor','issuer_id',h.issuer_id || key.slice(6,20),'required maxlength="18" inputmode="numeric"')}${fields('CNPJ do destinatário','recipient_id',h.recipient_id,'required maxlength="18" inputmode="numeric"')}</div><div class="field-grid">${fields('Número da nota','number',h.number || (key?String(Number(key.slice(25,34))):''),'required inputmode="numeric" maxlength="9"')}${fields('Série','series',h.series || (key?String(Number(key.slice(22,25))):''),'required inputmode="numeric" maxlength="3"')}</div>${fields('Chave de acesso, se informada','access_key',key,'inputmode="numeric" maxlength="54"')}<div class="field-grid">${fields('Data de emissão','issued_on',h.issued_on,'required type="date"')}${fields('Total final da nota (R$)','total',h.total,'required type="number" min="0.01" step="0.01"')}</div>${linkChoices}<button class="button primary full" type="submit">Registrar compra e itens</button></form>`,'#supplier-invoice-form',async(form,root,close)=>{
    const data=new FormData(form),header={operation:'purchase'};
    for(const field of ['number','series','issuer_name','issued_on'])header[field]=String(data.get(field)||'').trim();
    for(const field of ['issuer_id','recipient_id','access_key'])header[field]=String(data.get(field)||'').replace(/\D/g,'');
    header.total=numeric(data.get('total'),'o total da nota',true);
    const result=await ctx.api.applyInvoice(doc.id,header,data.get('existing') || null);
    if(result.state==='match_required'){close();invoiceForm(ctx,doc,result.matches,header);return;}
    if(!['applied','already_applied'].includes(result.state))throw new Error(invoiceResult(result));
    close();
    try {await ctx.api.refresh();} finally {displayResult(ctx,doc,{message:invoiceResult(result)});}
  });
}

function fileAction(doc,ctx) {
  if (isInvoice(doc) && doc.status==='analyzed') {
    const cost=savedInvoice(ctx,doc);
    if (cost) return !cost.entryRemoved
      ? `<span class="status done">Compra registrada</span>${cost.entry_id?`<button class="button ghost" type="button" data-doc-classify="${esc(cost.entry_id)}">Material extra</button>`:''}`
      : '<span class="status soft">Lançamento excluído</span>';
    return `<button class="button secondary" type="button" data-supplier-invoice="${esc(doc.id)}">Registrar custo e itens</button>`;
  }

  if (doc.kind==='bank_statement' && doc.status==='analyzed') return '';
  if (doc.status==='uploaded') return `<button class="button primary" type="button" data-doc-extract="${esc(doc.id)}">${doc.kind==='bank_statement'?'Ler extrato':isInvoice(doc)?'Analisar nota':localFile(doc)?'Extrair dados':'Analisar com IA'}</button>`;
  if (doc.status==='analyzed' && hasProjectFields(doc)) return `<button class="button secondary" type="button" data-doc-fill="${esc(doc.id)}">${doc.kind==='contract'?'Aplicar contrato à obra':'Preencher dados da obra'}</button>`;
  return '';
}
function linkedDocumentEntries(ctx,doc) {
  const work=new Map(rows(ctx.state,'workProjectEntries').map(entry=>[entry.id,entry]));
  const general=new Map(rows(ctx.state,'financialEntries').map(entry=>[entry.id,entry]));
  const costs=rows(ctx.state,'workInvoiceCosts'),reviews=rows(ctx.state,'workDocumentReviews');
  const links=new Map();
  function add(id,ledger) {
    const entry=(ledger==='work'?work:general).get(id);
    if (!entry) return;
    const shared=ledger==='work' && costs.some(c=>c.entry_id===id && c.id!==doc.id) || reviews.some(r=>(ledger==='work'?r.entryId:r.financialEntryId)===id && r.documentId!==doc.id);
    links.set(ledger+id,{...entry,ledger,shared});
  }
  for (const r of reviewsFor(ctx,doc.id)) if (r.action==='imported') add(r.entryId || r.financialEntryId,r.entryId?'work':'general');
  for (const cost of costs) if (cost.id===doc.id) add(cost.entry_id,'work');
  return [...links.values()];
}

function renderDocumentTrash(ctx) {
  const trash=documents(ctx).filter(doc=>doc.trashed);
  if (!trash.length) return '';
  return `<details class="doc-trash"><summary>Lixeira de documentos (${trash.length})</summary>
    <ul>${trash.map(doc=>`<li><span>${esc(doc.name)}</span>${doc.purging?'':`<button type="button" class="button ghost" data-doc-restore="${esc(doc.id)}">Restaurar arquivo</button>`}<button type="button" class="button ghost danger" data-doc-purge="${esc(doc.id)}">${doc.purging?'Concluir exclusão':'Excluir definitivamente'}</button></li>`).join('')}</ul></details>`;
}

function purgeDocumentForm(ctx,doc) {
  modal(ctx,`${formHead(ctx,'Excluir definitivamente?')}<p class="modal-copy"><strong>${esc(doc.name)}</strong></p>
    <p>O arquivo será apagado e deixará de aparecer na lixeira. Os lançamentos já registrados continuam no financeiro.</p>
    <form class="form-stack" data-doc-purge-form>${errorBox()}<button type="submit" class="button danger">Excluir definitivamente</button></form>`,
    '[data-doc-purge-form]',async(form,root,close)=>{await commit(ctx,()=>ctx.api.purgeDocument(doc));close();ctx.rerender();});
}
function deleteDocumentForm(ctx,doc) {
  const entries=linkedDocumentEntries(ctx,doc);
  const items=entries.map((entry,index)=>`<label class="doc-delete-row"><input type="checkbox" value="${index}" ${entry.shared?'disabled':''}>
    <span><strong>${esc(entry.description)}</strong><small>${esc(dateLabel(entry.occurredOn))} · ${entry.direction==='expense'?'Saída':'Entrada'} · ${money(entry.amount)}${entry.status==='pending'?' · Pendente':''}${entry.shared?' · Conciliado com outro documento':''}</small></span></label>`).join('');
  const isBank=doc.kind==='bank_statement';
  ctx.openModal(`${formHead(ctx,isBank?'Excluir extrato?':'Excluir documento?')}<p class="modal-copy">${esc(doc.name)}</p>
    <form data-doc-trash-form class="form-stack">${errorBox()}<p>O arquivo vai para a lixeira e pode ser restaurado.</p>
    ${doc.kind==='contract'?'<p>Os valores já aplicados à obra continuam registrados no contrato.</p>':''}
    ${entries.length ? `<fieldset class="doc-delete-options"><legend>Excluir também estes lançamentos</legend>
      <p>Marque somente os valores que deseja retirar do financeiro.</p>${items}
      ${entries.some(e=>e.shared)?'<p>Para excluir um movimento conciliado com outro arquivo, abra o lançamento no Financeiro.</p>':''}
      ${costNote(ctx,doc)}</fieldset>`:''}
    <p class="doc-info" data-delete-impact role="status"></p>
    <button class="button danger full" type="submit">Excluir ${isBank?'extrato':'documento'}</button></form>`,(root,close)=>{
    const form=root.querySelector('[data-doc-trash-form]');
    const chosen=()=>[...form.querySelectorAll('input:checked:not(:disabled)')].map(box=>entries[Number(box.value)]);
    function update() {
      const selected=chosen();
      const cash=selected.filter(e=>e.status==='paid').reduce((sum,e)=>sum+(e.direction==='income'?-1:1)*Math.round(e.amount*100),0);
      form.querySelector('[data-delete-impact]').textContent=selected.length
        ? `${selected.length} lançamento(s) serão excluídos. Variação no saldo de caixa: ${money(cash/100)}. Restaurar o arquivo recupera apenas o documento.`
        : 'Somente o arquivo será movido. Os saldos permanecem iguais.';
    }
    form.addEventListener('change',update);update();
    form.addEventListener('submit',event=>{event.preventDefault();submit(form,async()=>{
      await commit(ctx,()=>ctx.api.trashDocument(doc,chosen()));
      view(ctx).documentId=null;view(ctx).lastUpdate=null;close();ctx.rerender();
    });});
  });
}
function costNote(ctx,doc) {
  return rows(ctx.state,'workInvoiceCosts').some(c=>c.id===doc.id)
    ? '<p>Excluir o custo da nota também retira seus itens do dossiê.</p>' : '';
}

function renderDocumentCard(ctx,doc) {
  const selected=view(ctx).documentId===doc.id;
  const count=array(doc.analysis?.transactions).length;
  return `<article class="doc-card ${selected?'selected':''}"><div><span class="doc-type">${esc(kinds[doc.kind]||'Documento')}</span><h3>${esc(doc.name)}</h3><p>${number(Number(doc.sizeBytes)/1024)} KB · ${doc.status==='analyzed'?'Dados extraídos':'Aguardando leitura'}${count?` · ${count} movimentos`:''}</p></div><div class="doc-file-actions">${selected?'':fileAction(doc,ctx)}<button class="button secondary" type="button" data-doc-open="${esc(doc.id)}">${doc.kind==='bank_statement'&&doc.status==='analyzed'?'Conferir movimentos':'Conferir documento'}</button><button class="button ghost danger" type="button" data-doc-trash="${esc(doc.id)}">Excluir</button></div></article>`;
}
function renderFieldComparison(row) {
  const values=row.state==='different' || row.state==='date_conflict' || row.state==='replaced';
  return `<article class="doc-field-change"><header><strong>${esc(projectFieldLabels[row.key])}</strong><span>${esc(fieldStatus[row.state])}</span></header>${values?`<dl><div><dt>${row.state==='replaced'?'Antes':'Na obra'}</dt><dd>${esc(formatField(row.key,row.current))}</dd></div><div><dt>No documento</dt><dd>${esc(formatField(row.key,row.suggested))}</dd></div></dl>`:`<p>${esc(formatField(row.key,row.suggested))}</p>`}</article>`;
}
function renderUpdate(ctx,doc) {
  const update=view(ctx).lastUpdate;
  if (!update || update.documentId!==doc.id) return '';
  if (update.bank) {
    const b=update.bank;
    return `<p class="doc-info" role="status">${b.posted?'Lançamentos incluídos agora: '+esc(b.posted)+'.':'Nenhum lançamento novo.'} ${b.held?'Para conferir: '+esc(b.held)+'.':''}</p>`;
  }
  if (update.message) return `<p class="doc-info" role="status">${esc(update.message)}</p>`;
  const data=update.result, fields=array(data?.fields).filter(row=>Object.hasOwn(projectFieldLabels,row.key) && Object.hasOwn(fieldStatus,row.state));
  const saved=fields.filter(row=>row.state==='filled' || row.state==='replaced').length;
  const differences=fields.filter(row=>row.state==='different');
  const headline=saved ? (saved===1?'1 campo atualizado na obra':saved+' campos atualizados na obra')
    : differences.length?'Há dados diferentes na obra e no documento'
    : fields.some(row=>row.state==='date_conflict')?'Confira as datas da obra'
    : fields.some(row=>row.state==='open')?'Há campos em aberto para preencher'
    : fields.length?'A obra já está atualizada com estes dados':'A leitura não encontrou campos para preencher na obra';
  return `<section class="doc-update" aria-label="Resultado do preenchimento"><div class="section-head"><h3 role="status">${esc(headline)}</h3>${differences.length?`<button class="button secondary" type="button" data-doc-differences="${esc(doc.id)}">Revisar diferenças (${differences.length})</button>`:''}</div>${fields.some(row=>row.state==='date_conflict')?'<p>A entrega precisa ser igual ou posterior ao início. Confira as datas em Editar obra.</p>':''}<div class="doc-field-list">${fields.map(renderFieldComparison).join('')}</div></section>`;
}
function renderContract(ctx,doc,analysis){const contract=analysis.contract||{};if(!contract.scope&&!contract.client&&contract.total==null&&!contract.start_on&&!contract.end_on&&!contract.payment_terms)return '';return `<section class="doc-analysis-block"><div class="section-head"><h3>Dados do contrato</h3>${doc.kind==='contract'?`<button class="button ghost" type="button" data-doc-contract="${esc(doc.id)}">Ajustar valor e datas</button>`:''}</div><dl class="doc-facts"><div><dt>Cliente identificado</dt><dd>${esc(contract.client||'A conferir')}</dd></div><div><dt>Valor identificado</dt><dd>${money(contract.total)}</dd></div><div><dt>Início</dt><dd>${esc(dateLabel(contract.start_on))}</dd></div><div><dt>Entrega</dt><dd>${esc(dateLabel(contract.end_on))}</dd></div></dl>${contract.scope?`<p class="doc-preserve">${esc(contract.scope)}</p>`:''}${contract.payment_terms?`<p><strong>Condições de pagamento</strong><br>${esc(contract.payment_terms)}</p>`:''}</section>`;}
function renderCategoryTotals(ctx,doc,transactions,reviews,entries){
 const groups=new Map();let missing=0,transfers=0;
 transactions.forEach((row,index)=>{if(row.category==='transfer'){transfers++;return;}if(row.direction!=='expense')return;if(row.amount==null||!Number.isFinite(Number(row.amount))||Number(row.amount)<=0){missing++;return;}const key=Object.hasOwn(categories,row.category)?row.category:'other';if(!groups.has(key))groups.set(key,{pending:0,imported:0,ignored:0,removed:0});const review=reviews.find(item=>Number(item.rowIndex)===index);const id=review?.entryId || review?.financialEntryId;const bucket=review?.action==='imported'?(id && !entries.has(id)?'removed':'imported'):review?.action==='ignored'?'ignored':'pending';groups.get(key)[bucket]+=Math.round(Number(row.amount)*100);});
 return `${groups.size?`<div class="doc-category-summary"><h4>Despesas identificadas por categoria</h4><p class="doc-caption">Valores do documento de origem. Uma conferência pode alterar o valor lançado; os valores lançados aparecem no Financeiro.</p><div class="doc-category-grid">${[...groups].map(([key,total])=>`<article><strong>${esc(categories[key])}</strong><dl><div><dt>Para conferir</dt><dd>${money(total.pending/100)}</dd></div><div><dt>Incluído · valor de origem</dt><dd>${money(total.imported/100)}</dd></div><div><dt>Ignorado</dt><dd>${money(total.ignored/100)}</dd></div>${total.removed?`<div><dt>Excluído do financeiro</dt><dd>${money(total.removed/100)}</dd></div>`:''}</dl></article>`).join('')}</div></div>`:''}${missing?`<p class="doc-caption">${missing} despesas com valor ausente ou inválido não entram nestes totais.</p>`:''}${transfers?`<p class="doc-caption">${transfers} movimentos classificados como transferência foram separados dos totais de gastos.</p>`:''}`;
}
function renderTransactions(ctx,doc,analysis) {
  const transactions=array(analysis.transactions),reviews=reviewsFor(ctx,doc.id);
  if (!transactions.length) return doc.kind==='bank_statement'?'<p class="doc-caption">Nenhum movimento bancário identificado neste arquivo.</p>':'';
  const bank=doc.kind==='bank_statement', lookup=new Map(reviews.map(r=>[Number(r.rowIndex),r]));
  const update=view(ctx).lastUpdate;
  const states=new Map((update?.documentId===doc.id?array(update.bank?.rows):[]).map(r=>[r.index,r.state]));
  const entries=new Map([...rows(ctx.state,'workProjectEntries'),...rows(ctx.state,'financialEntries')].map(e=>[e.id,e]));
  const totals={income:0,expense:0};
  for (const review of reviews) {
    const entry=entries.get(review.financialEntryId || review.entryId);
    if (review.action==='imported' && entry?.status==='paid' && Object.hasOwn(totals,entry.direction)) totals[entry.direction]+=Math.round(Number(entry.amount)*100);
  }
  const summary=bank?`<dl class="bank-posted-totals"><div><dt>Entradas lançadas</dt><dd class="positive-text">${money(totals.income/100)}</dd></div><div><dt>Saídas lançadas</dt><dd class="negative-text">${money(totals.expense/100)}</dd></div><div><dt>Saldo dos lançamentos</dt><dd>${money((totals.income-totals.expense)/100)}</dd></div></dl>`:'';
  return `<section class="doc-analysis-block"><h3>${bank?'Movimentos do extrato':'Movimentos para conferir'}</h3>${summary}${renderCategoryTotals(ctx,doc,transactions,reviews,entries)}<div class="doc-transactions">${transactions.map((row,index)=>{
    const review=lookup.get(index),state=states.get(index),flag=bankStates[state] || (bank && row.category==='transfer'?bankStates.transfer:'');
    const categoryName=row.direction==='income' && row.category==='other'?'Entrada':categories[row.category]||'Classificação a conferir';
    const entry=review && entries.get(review.entryId || review.financialEntryId);
    const posted=review?.action==='imported' && entry;
    const action=review?`<span class="status ${posted?'done':'soft'}">${posted?'Incluído no financeiro':review.action==='imported'?'Lançamento excluído':'Ignorado'}</span>
      ${posted && entry.status!=='cancelled'?`<button class="button ghost" type="button" data-doc-classify="${esc(entry.id)}" data-ledger="${review.entryId?'work':'general'}">Material extra</button>`:''}`
      :`${flag?`<span class="status soft">${esc(flag)}</span>`:''}${state==='balance'?'':`<button class="button secondary" type="button" data-doc-review="${esc(doc.id)}" data-row-index="${index}">Revisar lançamento</button>`}`;
    return `<article class="doc-transaction"><div><span class="doc-type">${esc(categoryName)} · ${esc(dateLabel(row.date))}</span><h4>${esc(row.description||'Descrição a conferir')}</h4>${evidence(row.evidence)}${row.reference?`<small>Referência: ${esc(row.reference)}</small>`:''}</div><div class="doc-transaction-value"><strong class="${row.direction==='expense'?'negative-text':row.direction==='income'?'positive-text':''}">${row.direction==='expense'?'− ':row.direction==='income'?'+ ':''}${money(row.amount)}</strong>${action}</div></article>`;
  }).join('')}</div></section>`;
}
function renderProducts(doc,analysis){const products=array(analysis.products);return products.length?`<section class="doc-analysis-block"><h3>Produtos identificados</h3><p>Quantidades e valores conforme a nota fiscal.</p><div class="table-wrap"><table><thead><tr><th>Produto / origem</th><th>Quantidade</th><th>Preço unitário</th><th>Total</th><th>NCM informado</th></tr></thead><tbody>${products.map(item=>`<tr><td><strong>${esc(item.description||'A conferir')}</strong>${evidence(item.evidence)}</td><td>${number(item.quantity)} ${esc(item.unit||'')}</td><td>${money(item.unit_price)}</td><td>${money(item.total)}</td><td>${esc(item.ncm||'Não informado')}</td></tr>`).join('')}</tbody></table></div></section>`:'';}
function renderAnalysis(ctx,doc){const analysis=doc.analysis||{};if(doc.status!=='analyzed')return '<div class="empty">Arquivo salvo. Peça a leitura quando quiser.</div>';if(doc.kind==='bank_statement')return renderBankReview(ctx,doc)+(array(analysis.warnings).length?`<details class="doc-checks"><summary>Observações da leitura</summary><ul>${analysis.warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></details>`:'');const plan=analysis.plan||{};return `${analysis.summary?`<p class="doc-summary">${esc(analysis.summary)}</p>`:''}${array(analysis.warnings).length?`<div class="doc-checks"><strong>Pontos para conferir</strong><ul>${analysis.warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></div>`:''}${renderContract(ctx,doc,analysis)}${renderTransactions(ctx,doc,analysis)}${renderProducts(doc,analysis)}${plan.scope||plan.measurements||array(plan.missing_information).length?`<section class="doc-analysis-block"><h3>Levantamento da planta</h3><p class="doc-preserve">${esc(plan.scope||'')}</p>${plan.measurements?`<p class="doc-preserve">${esc(plan.measurements)}</p>`:''}${array(plan.missing_information).length?`<ul>${plan.missing_information.map(item=>`<li>${esc(item)}</li>`).join('')}</ul>`:''}<p class="doc-caption">Confira escala, medidas, quantidades e condições de execução antes de fechar o orçamento.</p></section>`:''}${doc.projectId!==null && array(analysis.quote_items).length?`<section class="doc-analysis-block"><div class="section-head"><h3>Itens sugeridos para orçamento</h3><button class="button secondary" type="button" data-doc-estimate="${esc(doc.id)}">Montar orçamento</button></div><p>${array(analysis.quote_items).length} itens disponíveis. Quantidades e preços incompletos serão solicitados na conferência.</p></section>`:''}`;}
function renderSelected(ctx,doc){return `<section class="surface doc-detail" data-doc-detail tabindex="-1"><div class="section-head"><div><span class="eyebrow">Conferência do documento</span><h2>${esc(doc.name)}</h2><p>${esc(kinds[doc.kind]||'Documento')} · ${doc.projectId===null?'Financeiro geral':'Arquivo privado da obra'}</p></div><button class="button ghost" type="button" data-doc-close>Fechar conferência</button></div><div class="doc-toolbar"><button class="button secondary" type="button" data-doc-download="${esc(doc.id)}">Abrir arquivo</button>${fileAction(doc,ctx)}${doc.status==='analyzed' && doc.kind!=='bank_statement'?`<button class="button secondary" type="button" data-doc-estimate="${esc(doc.id)}">Criar rascunho de orçamento</button>`:''}${doc.status!=='archived'?`<button class="button ghost" type="button" data-doc-archive="${esc(doc.id)}">Arquivar</button>`:''}<button class="button ghost danger" type="button" data-doc-trash="${esc(doc.id)}">Excluir</button></div>${['invoice_in','invoice_out'].includes(doc.kind)?'<p class="doc-info">Uma nota fiscal comprova a operação. Confirme se houve pagamento antes de registrar um valor como recebido ou pago.</p>':''}${doc.kind!=='bank_statement' && reviewsFor(ctx,doc.id).length?'<p class="doc-caption">A leitura foi preservada porque este documento já tem movimentos revisados.</p>':''}${renderUpdate(ctx,doc)}${renderAnalysis(ctx,doc)}</section>`;}
function renderEstimates(ctx){const estimates=rows(ctx.state,'workProjectEstimates').filter(item=>item.projectId===ctx.project.id&&item.status!=='archived');return `<section class="surface doc-estimates"><div class="section-head"><div><h2>Orçamentos em preparação</h2><p>Rascunhos salvos na obra, com quantidades e preços para sua conferência.</p></div><button class="button secondary" type="button" data-doc-estimate-new>Novo rascunho</button></div>${estimates.length?`<div class="doc-estimate-list">${estimates.map(item=>`<article><div><h3>${esc(item.title)}</h3><p>${array(item.items).length} itens · Rascunho interno</p></div><strong>${money(item.total)}</strong><button class="button secondary" type="button" data-doc-estimate-edit="${esc(item.id)}">Conferir orçamento</button><button class="button ghost" type="button" data-doc-estimate-preview="${esc(item.id)}">Prévia / PDF</button><button class="button ghost danger" type="button" data-estimate-remove="${esc(item.id)}">Excluir</button></article>`).join('')}</div>`:'<div class="empty">Comece do zero ou aproveite os itens extraídos de uma nota fiscal ou planta.</div>'}</section>`;}

export function renderBankStatementsPanel({state,user}) {
  if (user?.role!=='admin') return '';
  const ctx={state,user,project:companyBankScope};
  const docs=documents(ctx).filter(d=>d.kind==='bank_statement' && d.status!=='archived');
  const selected=docs.find(d=>d.id===view(ctx).documentId);
  return `<div class="project-documents bank-statements" id="extratos"><section class="surface doc-workspace"><div class="section-head"><div><h2>Extratos bancários</h2><p>Adicione o extrato, confira cada movimento e lance os selecionados no financeiro geral.</p></div><button class="button primary" type="button" data-doc-upload>Adicionar extrato</button></div>${errorBox()}${docs.length?`<div class="doc-grid">${docs.map(doc=>renderDocumentCard(ctx,doc)).join('')}</div>`:''}${renderDocumentTrash(ctx)}</section>${selected?renderSelected(ctx,selected):''}</div>`;
}
export function renderProjectDocumentsPanel({state,user,project}){
 if(user?.role!=='admin'||!project?.id)return '';
 const ctx={state,user,project},screen=view(ctx);const docs=documents(ctx).filter(doc=>doc.status!=='archived');const selected=docs.find(item=>item.id===screen.documentId);const analyzed=docs.filter(doc=>doc.status==='analyzed').length;
 return `<div class="project-documents" data-project-documents="${esc(project.id)}"><section class="surface doc-workspace"><div class="section-head"><div><span class="eyebrow">Documentos e inteligência</span><h2>Central de documentos da obra</h2><p>Reúna contratos, notas fiscais, plantas e extratos para montar o levantamento.</p></div><button class="button primary" type="button" data-doc-upload>Adicionar documento</button></div>${errorBox()}<div class="doc-status-line"><p>${docs.length} documentos · ${analyzed} com dados extraídos</p><button class="button ghost" type="button" data-doc-ai-status>${screen.configured===true?'IA disponível':screen.configured===false?'IA aguardando ativação':'Verificar conexão da IA'}</button><button class="button secondary" type="button" data-open-ai-settings>Configurar IA</button></div><p class="doc-caption">O anexo fica guardado até você pedir a leitura. XML de NF-e e extratos CSV/OFX são lidos no próprio app. PDFs, fotos e textos podem ser analisados com IA.</p>${docs.length?`<div class="doc-grid">${docs.map(doc=>renderDocumentCard(ctx,doc)).join('')}</div>`:'<div class="doc-upload-empty"><strong>Uma obra, todos os documentos</strong><p>Adicione o contrato para guardar o escopo e os valores. Depois, reúna notas, comprovantes, extratos e plantas conforme a execução avança.</p><small>PDF, JPG, PNG, XML, CSV, OFX ou TXT · até 10 MB por arquivo</small></div>'}${renderDocumentTrash(ctx)}</section>${selected?renderSelected(ctx,selected):''}${renderPurchaseItems(rows(state,'workInvoiceCosts').filter(c=>c.project_id===project.id && !c.entryRemoved).flatMap(c=>array(c.items)),'Dossiê da obra')}${renderEstimates(ctx)}</div>`;
}

function uploadForm(ctx) {
  const bank=ctx.project.id===null;
  ctx.openModal(`${formHead(ctx,bank?'Adicionar extrato':'Adicionar documento')}<p class="modal-copy">${bank?'Confira as entradas e saídas antes de lançá-las no financeiro geral.':'Guarde o arquivo nesta obra e peça a análise quando quiser.'}</p><form id="doc-upload-form" class="form-stack">${errorBox()}${bank?'<input type="hidden" name="kind" value="bank_statement">':`<label>Tipo de documento<select name="kind">${options(kinds,'contract')}</select></label>`}<label>Arquivo<input name="file" type="file" accept="${bank?'.ofx,.csv,.pdf,.jpg,.jpeg,.png,.txt':'.pdf,.jpg,.jpeg,.png,.xml,.csv,.ofx,.txt'}" required></label><small class="doc-caption">Até 10 MB por arquivo.</small><label class="bank-read-choice" ${bank?'':'hidden'} data-read-choice><input type="checkbox" name="readBank" checked> Ler o extrato ao adicionar</label><small class="doc-caption" ${bank?'':'hidden'} data-read-choice>CSV e OFX são lidos no aparelho. PDFs, imagens e textos usam os créditos de IA da empresa.</small><button class="button primary full" type="submit">${bank?'Adicionar extrato':'Salvar documento'}</button></form>`,(root,close)=>{
    const form=root.querySelector('#doc-upload-form');
    form.elements.kind?.addEventListener?.('change',()=>{for(const el of form.querySelectorAll('[data-read-choice]')) el.hidden=form.elements.kind.value!=='bank_statement';});
    form.addEventListener('submit',event=>{event.preventDefault();submit(form,async()=>{
    const kind=String(new FormData(form).get('kind'));
    if (!Object.hasOwn(kinds,kind)) throw new Error('Confira o tipo de documento.');
    const file=form.elements.file?.files?.[0];
    if (!file || !file.size || file.size>10485760) throw new Error('Selecione um arquivo de até 10 MB.');
    const doc=await commit(ctx,()=>ctx.api.uploadDocument({projectId:ctx.project.id,kind,file}));
    if (doc.trashed) throw new Error('Este arquivo está na lixeira. Use Restaurar arquivo para voltar a consultá-lo.');
    if (doc.status==='archived') throw new Error('Este arquivo já está arquivado nesta obra.');
    view(ctx).documentId=doc.id;
    view(ctx).lastUpdate=null;
    if(kind==='bank_statement' && doc.status==='uploaded' && form.elements.readBank?.checked) {
      if(view(ctx).pendingAnalyses?.[doc.id]) {close();completedAnalysisForm(ctx,doc,view(ctx).pendingAnalyses[doc.id]);return;}
      try {await readDocument(ctx,doc,close);}
      catch(error) {close();displayResult(ctx,doc,{message:'Extrato salvo. '+(error?.message || 'Tente ler o arquivo novamente.')});}
      return;
    }
    close();
    revealDocument(ctx);
    });});
  });
}
function revealDocument(ctx) {
  ctx.rerender();
  const detail=ctx.root.querySelector('[data-doc-detail]');
  detail?.focus({preventScroll:true});
  detail?.scrollIntoView({block:'start'});
}
function displayResult(ctx,doc,update) {
  const screen=view(ctx);
  screen.documentId=doc.id;
  screen.lastUpdate={documentId:doc.id,...update};
  revealDocument(ctx);
}
async function finishReading(ctx,doc,close) {
  let update={message:'Leitura concluída. Confira abaixo os dados encontrados.'};
  if (doc.kind==='bank_statement') update={message:'Leitura concluída. Confira os movimentos abaixo e lance os selecionados.'};
  if (isInvoice(doc)) {
    try {
      const result=await ctx.api.applyInvoice(doc.id);
      update={message:invoiceResult(result)};
      if (result.state==='match_required') update.matches=result.matches;
    } catch {
      update={message:'Leitura salva. Use “Registrar custo e itens” para concluir com a mesma nota.'};
    }
  }
  if (hasProjectFields(doc)) {
    try { update={result:await ctx.api.reconcileDocument(ctx.project.id,doc.id,doc.kind==='contract'?{apply:true,applyContractPrice:true}:{apply:true})}; }
    catch { update={message:'A leitura está salva. Use “Preencher dados da obra” para conferir o cadastro com essa mesma análise.'}; }
  }
  try { await ctx.api.refresh(); }
  catch {
    const error=new Error('A leitura foi salva. Atualize a página para conferir o resultado na obra.');
    error.saved=true;
    throw error;
  }
  close();
  displayResult(ctx,doc,update);
}
function completedAnalysisForm(ctx,doc,analysis) {
  modal(ctx,`${formHead(ctx,'Salvar leitura já concluída')}<p class="doc-info">Guarde o resultado sem consumir a IA novamente.</p><p class="doc-summary">${esc(analysis.summary||'Leitura concluída.')}</p><form id="doc-completed-form" class="form-stack">${errorBox()}<button class="button primary full" type="submit">Salvar leitura concluída</button></form>`,'#doc-completed-form',async(form,root,close)=>{
    await ctx.api.saveAnalysis(doc.id,analysis);
    delete view(ctx).pendingAnalyses?.[doc.id];
    await finishReading(ctx,doc,close);
  });
}
function extractionForm(ctx,doc) {
  view(ctx).documentId=doc.id;
  const completed=view(ctx).pendingAnalyses?.[doc.id];
  if (completed) { completedAnalysisForm(ctx,doc,completed); return; }
  if (doc.status!=='uploaded' || reviewsFor(ctx,doc.id).length) return;
  const local=localFile(doc), fills=hasProjectFields(doc);
  const bank=doc.kind==='bank_statement';
  const label=bank?'Ler e conferir extrato':isInvoice(doc)?'Analisar nota e registrar compra':local?'Extrair dados':fills?'Analisar e preencher':'Analisar com IA';
  modal(ctx,`${formHead(ctx,local?'Extrair dados do arquivo':'Analisar documento com IA')}<p class="modal-copy">${esc(doc.name)}</p><p>${local?'O app faz a leitura no próprio aparelho.':'Este arquivo será enviado à OpenAI usando os créditos de API da empresa.'}</p><p class="doc-info">${bank?`As entradas e saídas aparecerão para sua conferência. Escolha as que deseja lançar ${ctx.project.id===null?'no financeiro geral':'na obra '+esc(ctx.project.name)}.`:isInvoice(doc)?'Se a nota identificar uma compra da LuxDomus, o total será registrado como custo e os produtos irão para o dossiê. O pagamento pode ser conciliado pelo extrato.':doc.kind==='contract'?'O valor total identificado passa a ser o valor contratado da obra. Os demais campos em aberto são preenchidos.':fills?'O app preenche os campos em aberto e mostra as diferenças para você decidir o que atualizar.':'Os dados encontrados ficam disponíveis para conferir lançamentos e preparar orçamentos.'}</p><form id="doc-extract-form" class="form-stack">${errorBox()}<button class="button primary full" type="submit">${label}</button></form>`,'#doc-extract-form',async(form,root,close)=>{
    await readDocument(ctx,doc,close);
  });
}
async function readDocument(ctx,doc,close) {
    if (localFile(doc)) {
      const file=await ctx.api.getDocumentFile(doc);
      const analysis=await ctx.api.parseDocument(file,doc.kind);
      if (!analysis) throw new Error('O formato não foi reconhecido para leitura local.');
      await ctx.api.saveAnalysis(doc.id,analysis);
    } else {
      const status=await ctx.api.getAIStatus();
      view(ctx).configured=status?.configured===true;
      if (!status?.configured) throw new Error('A análise com IA está aguardando ativação. Seu arquivo permanece salvo na obra.');
      try { await ctx.api.analyzeDocument(doc.id); }
      catch (error) {
        if (!error?.analysisCompleted || !error.analysis) throw error;
        view(ctx).pendingAnalyses||={};
        view(ctx).pendingAnalyses[doc.id]=error.analysis;
        close();
        completedAnalysisForm(ctx,doc,error.analysis);
        return;
      }
    }
    await finishReading(ctx,doc,close);
}
async function fillFromSaved(ctx,button) {
  const doc=documentById(ctx,button.dataset.docFill);
  if (!doc || doc.status!=='analyzed' || !hasProjectFields(doc) || button.disabled) return;
  button.disabled=true;
  try {
    const result=await commit(ctx,()=>ctx.api.reconcileDocument(ctx.project.id,doc.id,doc.kind==='contract'?{apply:true,applyContractPrice:true}:{apply:true}));
    displayResult(ctx,doc,{result});
  } catch(error) { showError(ctx.root,error); }
  finally { button.disabled=false; }
}
async function reviewDifferences(ctx,button) {
  const doc=documentById(ctx,button.dataset.docDifferences);
  if (!doc || doc.status!=='analyzed' || !hasProjectFields(doc) || button.disabled) return;
  button.disabled=true;
  try {
    const preview=await ctx.api.reconcileDocument(ctx.project.id,doc.id,{apply:false});
    const choices=preview.fields.filter(row=>row.state==='different' && Object.hasOwn(projectFieldLabels,row.key));
    if (!choices.length) { displayResult(ctx,doc,{result:preview}); return; }
    const fields=choices.map(row=>`<div class="doc-review-option">${renderFieldComparison(row)}<label><input type="checkbox" name="replaceField" value="${esc(row.key)}"> Usar o valor do documento para ${esc(projectFieldLabels[row.key].toLocaleLowerCase('pt-BR'))}</label></div>`).join('');
    modal(ctx,`${formHead(ctx,'Revisar diferenças')}<p class="modal-copy">${esc(doc.name)}</p><form id="doc-replace-form" class="form-stack">${errorBox()}${fields}<button class="button primary full" type="submit">Aplicar seleção</button></form>`,'#doc-replace-form',async(form,root,close)=>{
      const selected=new FormData(form).getAll('replaceField');
      if (!selected.length) throw new Error('Marque os campos que deseja atualizar.');
      const replace=choices.map(row=>row.key).filter(key=>selected.includes(key));
      if (replace.length!==selected.length) throw new Error('Confira a seleção dos campos.');
      const result=await commit(ctx,()=>ctx.api.reconcileDocument(ctx.project.id,doc.id,{
        apply:true,replace,projectVersion:preview.project_version,documentVersion:preview.document_version
      }));
      close();
      displayResult(ctx,doc,{result});
    });
  } catch(error) { showError(ctx.root,error); }
  finally { button.disabled=false; }
}
function matchingEntries(ctx,row){return [...rows(ctx.state,'workProjectEntries'),...rows(ctx.state,'financialEntries')].filter(entry=>entry.status!=='cancelled'&&entry.direction===row.direction&&entry.occurredOn===row.date&&Math.abs(Number(entry.amount)-Number(row.amount))<.005);}
function pendingInvoiceChoices(ctx,doc,row) {
 if(doc.kind!=='bank_statement' || row.direction!=='expense' || row.category==='transfer' || !row.date)return [];
 const entries=new Map(rows(ctx.state,'workProjectEntries').map(e=>[e.id,e]));
 return rows(ctx.state,'workInvoiceCosts').filter(c=>{
   const entry=entries.get(c.entry_id);
   const days=(Date.parse(row.date)-Date.parse(c.issued_on))/86400000;
   return (doc.projectId===null || doc.projectId===c.project_id) && entry?.status==='pending' &&
     Number(entry.amount)===Number(row.amount) && Number(c.total)===Number(row.amount) && days>=-7 && days<=180;
 });
}
function reviewForm(ctx,doc,index){const row=array(doc.analysis?.transactions)[index];if(!row||reviewsFor(ctx,doc.id).some(review=>Number(review.rowIndex)===index))return;const transfer=row.category==='transfer';const matches=matchingEntries(ctx,row);
 const knownDuplicate=view(ctx).lastUpdate?.documentId===doc.id && view(ctx).lastUpdate?.bank?.rows?.some(r=>r.index===index && r.state==='possible_duplicate');
 const invoices=pendingInvoiceChoices(ctx,doc,row);
 const invoiceChoices=invoices.map(c=>`<option value="settle:${esc(c.id)}">Conciliar pagamento da NF ${esc(c.number)} · ${esc(c.issuer_name)} · ${esc(rows(ctx.state,'workProjects').find(w=>w.id===c.project_id)?.name || '')}</option>`).join('');
 const preferIgnore=transfer || knownDuplicate || matches.length>0;const initialKind=['material','labor','transport','third_party'].includes(row.category)?row.category:row.category==='fuel'?'transport':'other';
 modal(ctx,`${formHead(ctx,'Conferir lançamento')}<p class="modal-copy">Origem: ${esc(doc.name)} · ${esc(categories[row.category]||'Classificação a conferir')}</p>${evidence(row.evidence)}${transfer?'<p class="doc-checks">Este movimento parece uma transferência entre contas. Ignore se for uma movimentação entre suas próprias contas; só inclua se houver receita ou despesa real da obra.</p>':''}${knownDuplicate && !matches.length?'<p class="doc-checks">Este valor pode já constar no financeiro. Confira a referência antes de incluir.</p>':''}${matches.length?`<div class="doc-checks"><strong>Possível valor já registrado</strong><p>${matches.map(item=>`${esc(item.description)} · ${money(item.amount)} · ${esc(dateLabel(item.occurredOn))}`).join('<br>')}</p><p>Confira se o extrato e a nota fiscal representam a mesma operação antes de incluir novamente.</p></div>`:''}<form id="doc-review-form" class="form-stack">${errorBox()}<label>O que deseja fazer?<select name="action">${invoices.length?`<option selected value="">Escolha a nota ou o destino deste movimento</option>${invoiceChoices}`:''}<option value="ignore" ${!invoices.length&&preferIgnore?'selected':''}>Ignorar este movimento</option><option value="import" ${!invoices.length&&!preferIgnore?'selected':''}>Incluir no financeiro</option></select></label><label>Tipo<select name="direction"><option value="" ${transfer?'selected':''}>Selecione após conferir</option><option value="expense" ${!transfer&&row.direction==='expense'?'selected':''}>Saída</option><option value="income" ${!transfer&&row.direction==='income'?'selected':''}>Entrada</option></select></label><label>Descrição<input name="description" maxlength="240" value="${esc(row.description||'')}" required></label><div class="field-grid"><label>Data<input name="occurredOn" type="date" value="${esc(row.date||'')}"></label><label>Valor (R$)<input name="amount" type="number" min="0.01" step="0.01" value="${row.amount==null?'':Number(row.amount)}"></label></div><label>Classificação da despesa<select name="kind">${options(financialKinds,initialKind)}</select></label><label>Situação<select name="status"><option value="pending" ${doc.kind!=='bank_statement'?'selected':''}>Pendente de pagamento / recebimento</option><option value="paid" ${doc.kind==='bank_statement'?'selected':''}>Pago / recebido — confirmado</option></select></label><label>Destino do lançamento<select name="extraProject"><option value="">${doc.projectId?'Contrato da obra':'Financeiro geral'}</option>${(doc.projectId?[ctx.project]:rows(ctx.state,'workProjects')).map(p=>`<option value="${esc(p.id)}">Material extra${doc.projectId?'':' · '+esc(p.name)}</option>`).join('')}</select></label><p class="doc-caption">${['invoice_in','invoice_out'].includes(doc.kind)?'A nota fiscal não confirma o pagamento.':ctx.project.id===null?'Confira o valor e a classificação.':'Confira se este valor pertence a esta obra.'} O movimento aprovado aparece também no Financeiro geral.</p><button class="button primary full" type="submit">Salvar conferência</button></form>`,'#doc-review-form',async(form,root,close)=>{
 const data=new FormData(form);const action=String(data.get('action'));
 if(action.startsWith('settle:')){
   const invoiceId=action.slice(7);if(!invoices.some(c=>c.id===invoiceId))throw new Error('Confira a nota selecionada.');
   await commit(ctx,()=>ctx.api.settleInvoice(doc.id,index,invoiceId));close();ctx.rerender();return;
 }
 if(!['ignore','import'].includes(action))throw new Error('Confira a ação.');let draft={};if(action==='import'){const direction=String(data.get('direction'));const kind=String(data.get('kind'));const status=String(data.get('status'));if(!['income','expense'].includes(direction)||!Object.hasOwn(financialKinds,kind)||!['paid','pending'].includes(status))throw new Error('Confira o tipo, a classificação e a situação.');draft={direction,kind:direction==='income'?'receipt':kind,description:valueText(data.get('description'),240,'a descrição'),amount:numeric(data.get('amount'),'o valor',true),occurred_on:iso(data.get('occurredOn'),'a data'),status};}
 await commit(ctx,()=>ctx.api.reviewDocument({documentId:doc.id,rowIndex:index,action:action==='ignore'?'ignored':'imported',draft,...(action==='import' && data.get('extraProject')?{extraProjectId:data.get('extraProject')}:{})}));close();ctx.rerender();
 });}
function contractForm(ctx, doc) {
  const contract = doc.analysis?.contract || {};
  const project = ctx.project;
  const html = `${formHead(ctx,'Conferir dados do contrato')}
    <p class="modal-copy">Confira o valor e as datas antes de aplicar o contrato à obra.</p>
    <p class="doc-info">${esc(contract.scope || 'Confira o contrato de origem.')}</p>
    <form id="doc-contract-form" class="form-stack">
      ${errorBox()}
      <label>Valor contratado (R$)<input name="contractValue" type="number" min="0" step="0.01" value="${esc(project.contractValue ?? contract.total ?? '')}" required></label>
      <div class="field-grid">
        <label>Início<input name="startOn" type="date" value="${esc(project.startOn || contract.start_on || '')}"></label>
        <label>Previsão de entrega<input name="endOn" type="date" value="${esc(project.endOn || contract.end_on || '')}"></label>
      </div>
      <button class="button primary full" type="submit">Aplicar dados conferidos na obra</button>
    </form>`;
  modal(ctx,html,'#doc-contract-form',async (form,root,close) => {
    const data = new FormData(form);
    const contractValue = numeric(data.get('contractValue'),'o valor contratado');
    const startOn = iso(data.get('startOn'),'o início',false);
    const endOn = iso(data.get('endOn'),'a entrega',false);
    if (startOn && endOn && endOn < startOn) throw new Error('Confira as datas de início e entrega.');
    await commit(ctx,() => ctx.api.updateProjectContract(project.id,{contractValue,startOn,endOn}));
    close();
    ctx.rerender();
  });
}
function estimateItem(item={},index=0){return `<fieldset class="doc-estimate-item" data-estimate-row><legend>Item ${index+1}</legend><label>Descrição<input name="itemDescription" maxlength="240" value="${esc(item.description||'')}" required></label><div class="doc-item-values"><label>Quantidade<input name="itemQuantity" type="number" min="0.0001" step="0.0001" value="${item.quantity==null?'':Number(item.quantity)}" required></label><label>Unidade<input name="itemUnit" maxlength="20" value="${esc(item.unit||'un.')}" required></label><label>Preço unitário (R$)<input name="itemUnitPrice" type="number" min="0" step="0.01" value="${item.unitPrice==null?'':Number(item.unitPrice)}" required></label></div><input name="itemSource" type="hidden" value="${esc(item.sourceDocumentId||'')}"><button class="button ghost" type="button" data-estimate-remove>Remover item</button></fieldset>`;}
function estimateForm(ctx,{doc=null,existing=null}={}){const analysis=doc?.analysis||{};const sources=array(analysis.quote_items).length?analysis.quote_items:array(analysis.products);const initial=existing?array(existing.items):sources.map(item=>({description:item.description,quantity:item.quantity,unit:item.unit,unitPrice:item.unit_price,sourceDocumentId:doc.id}));const items=initial.length?initial:[{description:'',quantity:1,unit:'un.',unitPrice:null}];ctx.openModal(`${formHead(ctx,existing?'Conferir orçamento':'Preparar orçamento')}<p class="doc-info">Rascunho interno. Confira quantidades, escala da planta, preços, mão de obra e condições de execução antes de apresentar ao cliente. Valores ausentes precisam ser informados.</p><form id="doc-estimate-form" class="form-stack">${errorBox()}<label>Título<input name="title" maxlength="180" value="${esc(existing?.title||`Orçamento — ${ctx.project.name}`)}" required></label><div class="doc-estimate-items" data-estimate-items>${items.map(estimateItem).join('')}</div><button class="button secondary" type="button" data-estimate-add>Adicionar item</button><div class="doc-estimate-total"><span>Total dos itens conferidos</span><strong data-estimate-total>${money(existing?.total??0)}</strong></div><label>Observações e condições<textarea name="notes" maxlength="4000" rows="4">${esc(existing?.notes||'')}</textarea></label><button class="button primary full" type="submit">Salvar rascunho de orçamento</button></form>`,(root,close)=>{const form=root.querySelector('#doc-estimate-form');const container=form.querySelector('[data-estimate-items]');const preview=form.querySelector('[data-estimate-total]');const update=()=>{let cents=0;form.querySelectorAll('[data-estimate-row]').forEach(item=>{const q=Number(item.querySelector('[name="itemQuantity"]').value),p=Number(item.querySelector('[name="itemUnitPrice"]').value);if(Number.isFinite(q)&&Number.isFinite(p)&&q>=0&&p>=0)cents+=Math.round(q*p*100);});preview.textContent=money(cents/100);};const bindRows=()=>{form.querySelectorAll('[data-estimate-remove]').forEach(button=>{button.onclick=()=>{button.closest('[data-estimate-row]').remove();update();};});};form.querySelector('[data-estimate-add]').addEventListener('click',()=>{const count=form.querySelectorAll('[data-estimate-row]').length;if(count>=200){showError(form,new Error('Use até 200 itens por rascunho.'));return;}container.insertAdjacentHTML('beforeend',estimateItem({quantity:1,unit:'un.'},count));bindRows();});form.addEventListener('input',update);bindRows();update();form.addEventListener('submit',event=>{event.preventDefault();submit(form,async()=>{const data=new FormData(form);const elements=[...form.querySelectorAll('[data-estimate-row]')];if(!elements.length||elements.length>200)throw new Error('Informe de 1 a 200 itens.');const items=elements.map(item=>{const source=item.querySelector('[name="itemSource"]').value;return {description:valueText(item.querySelector('[name="itemDescription"]').value,240,'a descrição do item'),quantity:numeric(item.querySelector('[name="itemQuantity"]').value,'a quantidade',true,99999999),unit:valueText(item.querySelector('[name="itemUnit"]').value,20,'a unidade'),unitPrice:numeric(item.querySelector('[name="itemUnitPrice"]').value,'o preço unitário'),...(source?{sourceDocumentId:source}:{})};});const draft={...(existing?{id:existing.id}:{}),projectId:ctx.project.id,title:valueText(data.get('title'),180,'o título'),notes:valueText(data.get('notes'),4000,'as observações',false),items,status:'draft'};await commit(ctx,()=>ctx.api.saveEstimate(draft));close();ctx.rerender();});});});}


function estimatePreview(ctx,estimate){const items=array(estimate.items);ctx.openModal(`<div class="doc-print-preview"><div class="doc-print-brand">LuxDomus <span>Instalações e automação</span></div><span class="doc-type">Rascunho de orçamento · sujeito à conferência</span><h2>${esc(estimate.title)}</h2><p>Obra: ${esc(ctx.project.name)}</p><div class="table-wrap"><table><thead><tr><th>Item</th><th>Quantidade</th><th>Preço unitário</th><th>Total</th></tr></thead><tbody>${items.map(item=>`<tr><td>${esc(item.description)}</td><td>${number(item.quantity)} ${esc(item.unit)}</td><td>${money(item.unitPrice)}</td><td>${money(Math.round(Number(item.quantity)*Number(item.unitPrice)*100)/100)}</td></tr>`).join('')}</tbody></table></div><div class="doc-estimate-total"><span>Total do rascunho</span><strong>${money(estimate.total)}</strong></div>${estimate.notes?`<h3>Observações e condições</h3><p class="doc-preserve">${esc(estimate.notes)}</p>`:''}<p class="doc-caption">Confira escopo, medidas, quantidades, preços e condições antes de apresentar uma proposta final ao cliente.</p></div><button class="button primary full doc-print-action" type="button" data-doc-print>Imprimir / salvar PDF</button>`,root=>{root.querySelector('[data-doc-print]')?.addEventListener('click',()=>window.print());});}

export function bindProjectDocumentsPanel({state,user,project,root=document,openModal,rerender,api}){
 if(user?.role!=='admin'||(!project?.id && project!==companyBankScope))return;
 const ctx={state,user,project,root,openModal,rerender,api};const bind=(selector,fn)=>root.querySelectorAll(selector).forEach(button=>button.addEventListener('click',()=>fn(button)));
 bind('[data-doc-upload]',()=>uploadForm(ctx));bind('[data-doc-open]',button=>{view(ctx).documentId=button.dataset.docOpen;revealDocument(ctx);});bind('[data-doc-close]',()=>{view(ctx).documentId=null;rerender();});
 bind('[data-doc-ai-status]',async button=>{if(button.disabled)return;button.disabled=true;try{const status=await api.getAIStatus();view(ctx).configured=status?.configured===true;rerender();}catch(error){showError(root,error);button.disabled=false;}});
 bind('[data-doc-download]',async button=>{const doc=documentById(ctx,button.dataset.docDownload);if(!doc)return;button.disabled=true;try{const result=await api.getDocumentUrl(doc);const raw=typeof result==='string'?result:result?.signedUrl;const url=new URL(raw);if(url.protocol!=='https:'&&url.protocol!=='http:')throw new Error('Não foi possível abrir o arquivo.');openModal(`${formHead(ctx,'Abrir documento')}<p>${esc(doc.name)}</p><p class="modal-copy">O acesso a este arquivo expira em instantes. Se necessário, solicite um novo link.</p><a class="button primary" href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">Abrir arquivo privado</a>`);}catch(error){showError(root,error);}finally{button.disabled=false;}});
 bind('[data-doc-classify]',button=>api.editLedgerEntry(button.dataset.docClassify,button.dataset.ledger || 'work',rerender,true));
 bind('[data-doc-trash]',button=>{const doc=documentById(ctx,button.dataset.docTrash);if(doc && !doc.trashed)deleteDocumentForm(ctx,doc);});
 bind('[data-estimate-remove]',button=>{
   const item=rows(state,'workProjectEstimates').find(e=>e.id===button.dataset.estimateRemove && e.projectId===project.id);
   if(item)api.removeEstimate(item,rerender);
 });
 bind('[data-doc-restore]',async button=>{
   const doc=documentById(ctx,button.dataset.docRestore);
   if(!doc?.trashed || button.disabled)return;
   button.disabled=true;
   try {await commit(ctx,()=>api.trashDocument(doc,[],true));rerender();}
   catch(error){showError(root,error);button.disabled=false;}
 });
 bind('[data-doc-extract]',button=>{const doc=documentById(ctx,button.dataset.docExtract);if(doc)extractionForm(ctx,doc);});
 const selectedDoc=documentById(ctx,view(ctx).documentId);
 if(selectedDoc?.kind==='bank_statement' && selectedDoc.status==='analyzed') bindBankReview(ctx,selectedDoc);
 bind('[data-doc-purge]',button=>{const doc=documentById(ctx,button.dataset.docPurge);if(doc?.trashed)purgeDocumentForm(ctx,doc);});
 bind('[data-supplier-invoice]',button=>{
   const doc=documentById(ctx,button.dataset.supplierInvoice);
   if(doc && isInvoice(doc) && doc.status==='analyzed')invoiceForm(ctx,doc,view(ctx).lastUpdate?.documentId===doc.id?view(ctx).lastUpdate.matches:[]);
 });
 bind('[data-doc-fill]',button=>fillFromSaved(ctx,button));
 bind('[data-doc-differences]',button=>reviewDifferences(ctx,button));
 bind('[data-doc-review]',button=>{const doc=documentById(ctx,button.dataset.docReview);const index=Number(button.dataset.rowIndex);if(doc&&doc.kind!=='bank_statement'&&Number.isInteger(index)&&index>=0)reviewForm(ctx,doc,index);});
 bind('[data-doc-contract]',button=>{const doc=documentById(ctx,button.dataset.docContract);if(doc?.kind==='contract'&&doc.status==='analyzed')contractForm(ctx,doc);});
 bind('[data-doc-estimate-new]',()=>estimateForm(ctx));bind('[data-doc-estimate]',button=>{const doc=documentById(ctx,button.dataset.docEstimate);if(doc)estimateForm(ctx,{doc});});bind('[data-doc-estimate-edit]',button=>{const existing=rows(state,'workProjectEstimates').find(item=>item.projectId===project.id&&item.id===button.dataset.docEstimateEdit);if(existing)estimateForm(ctx,{existing});});
 bind('[data-doc-estimate-preview]',button=>{const estimate=rows(state,'workProjectEstimates').find(item=>item.projectId===project.id&&item.id===button.dataset.docEstimatePreview);if(estimate)estimatePreview(ctx,estimate);});
 bind('[data-doc-archive]',button=>{const doc=documentById(ctx,button.dataset.docArchive);if(!doc)return;modal(ctx,`${formHead(ctx,'Arquivar documento')}<p>O arquivo e seu histórico serão preservados. Lançamentos já conferidos continuam no financeiro.</p><form id="doc-archive-form" class="form-stack">${errorBox()}<button class="button primary full" type="submit">Arquivar documento</button></form>`,'#doc-archive-form',async(form,modalRoot,close)=>{await commit(ctx,()=>api.archiveDocument(doc.id));view(ctx).documentId=null;close();rerender();});});
}
