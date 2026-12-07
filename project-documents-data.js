import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase.js?v=47';

const BUCKET = 'work-project-documents';
const MAX_BYTES = 10 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = ['contract','invoice_in','invoice_out','plan','bank_statement','other'];
const CATEGORIES = ['restaurant','market','fuel','material','labor','transport','third_party','tax','transfer','other'];
const FORMATS = {pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',xml:'application/xml',csv:'text/csv',ofx:'application/x-ofx',txt:'text/plain'};
const ENTRY_KINDS = ['receipt','material','labor','transport','third_party','other'];
function fail(error) { if (error) throw new Error(error.message || 'Não foi possível acessar os documentos.'); }
function uuid(value,label='registro') { if (!UUID.test(String(value || ''))) throw new Error(`Confira o ${label}.`); return String(value).toLowerCase(); }
function text(value,label,max,required=false) { const result=String(value ?? '').trim(); if ((required&&!result)||result.length>max) throw new Error(`Confira ${label}.`); return result; }
function num(value,label,min=0,max=999999999999.99) { const n=typeof value==='number' ? value : typeof value==='string'&&value.trim()!=='' ? Number(value) : NaN; if (!Number.isFinite(n)||n<min||n>max) throw new Error(`Confira ${label}.`);return n; }
function isoDate(value,label='a data',required=false) { if (value==null||value==='') {if(required)throw new Error(`Informe ${label}.`);return null;}if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw new Error(`Confira ${label}.`);const d=new Date(`${value}T12:00:00Z`);if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value)throw new Error(`Confira ${label}.`);return value; }
function ambiguous(error) {const result=new Error(error?.message || 'Não foi possível confirmar a alteração. Atualize e confira o histórico antes de repetir.');const code=String(error?.code || '');const status=Number(error?.status || error?.statusCode);if(!(/^(?:[0-9][0-9A-Z]|[A-Z][0-9]|HV|XX)[0-9A-Z]{3}$/.test(code)||/^PGRST\d{3}$/.test(code)||status>=400&&status<500))result.uncertain=true;if(code)result.code=code;return result;}
async function mutation(query,fields=[]) {let result;try {result=await query;}catch(error){throw ambiguous(error);}if(result?.error)throw ambiguous(result.error);if(!result||fields.some(key=>result.data?.[key]==null))throw ambiguous();return result.data;}
async function admin() {const auth=await supabase.auth.getSession();fail(auth.error);const session=auth.data?.session;const id=session?.user?.id;if(!id)throw new Error('Entre na sua conta para continuar.');const profile=await supabase.from('profiles').select('id,role').eq('id',id).single();fail(profile.error);if(profile.data?.role!=='admin')throw new Error('Somente a administração pode acessar os documentos das obras.');return session;}
function mapDocument(row) {return {id:row.id,projectId:row.project_id,kind:row.kind,name:row.name,mimeType:row.mime_type,sizeBytes:Number(row.size_bytes),sha256:row.sha256,storagePath:row.storage_path,trashed:Boolean(row.trash_previous_status),purging:Boolean(row.purge_started_at),status:row.status,analysis:row.analysis || {},createdAt:row.created_at,updatedAt:row.updated_at};}
function mapReview(row) {return {documentId:row.document_id,rowIndex:Number(row.row_index),action:row.action,bankScope:row.bank_scope || null,bankReference:row.bank_reference || null,entryId:row.entry_id || null,...(row.financial_entry_id?{financialEntryId:row.financial_entry_id}:{}),createdAt:row.created_at};}
function mapEstimate(row) {return {id:row.id,projectId:row.project_id,title:row.title,notes:row.notes || '',items:(row.items || []).map(item=>({description:item.description,quantity:Number(item.quantity),unit:item.unit,unitPrice:Number(item.unit_price),...(item.source_document_id ? {sourceDocumentId:item.source_document_id} : {})})),total:Number(row.total),status:row.status,createdAt:row.created_at,updatedAt:row.updated_at};}
export function emptyProjectDocumentsState() {return {workProjectDocuments:[],workDocumentReviews:[],workProjectEstimates:[],workInvoiceCosts:[]};}
async function allRows(table) {const rows=[];for(let offset=0;;offset+=500){let q=supabase.from(table).select(table==='work_invoice_costs'?'*,work_project_entries(deleted_at)':'*');q=table==='work_document_reviews' ? q.order('document_id').order('row_index') : q.order('id');const r=await q.range(offset,offset+499);fail(r.error);const page=r.data || [];rows.push(...page);if(page.length<500)break;}return [...new Map(rows.map(row=>[table==='work_document_reviews' ? `${row.document_id}:${row.row_index}` : row.id,row])).values()];}
export async function loadRemoteProjectDocumentsState() {await admin();const [documents,reviews,estimates,costs]=await Promise.all([allRows('work_project_documents'),allRows('work_document_reviews'),allRows('work_project_estimates'),allRows('work_invoice_costs')]);return {workProjectDocuments:documents.map(mapDocument),workDocumentReviews:reviews.map(mapReview),workProjectEstimates:estimates.map(mapEstimate),workInvoiceCosts:costs.map(({work_project_entries,...c})=>({...c,entryRemoved:Boolean(work_project_entries?.deleted_at)}))};}
async function documentRecord(value) {const id=uuid(typeof value==='object' ? value.id : value,'documento');const result=await supabase.from('work_project_documents').select('*').eq('id',id).single();fail(result.error);if(!result.data)throw new Error('Documento não encontrado.');return result.data;}
function extension(name) {return String(name || '').split('.').pop().toLowerCase();}
async function checkedFile(file) {if(!file||typeof file.arrayBuffer!=='function')throw new Error('Selecione um arquivo.');const name=text(file.name,'o nome do arquivo',240,true);const ext=extension(name);if(!FORMATS[ext])throw new Error('Use PDF, JPG, PNG, XML, CSV, OFX ou TXT.');if(!Number.isInteger(file.size)||file.size<1||file.size>MAX_BYTES)throw new Error('O arquivo deve ter até 10 MB.');const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length!==file.size)throw new Error('O tamanho do arquivo não pôde ser confirmado.');const header=new TextDecoder().decode(bytes.slice(0,512));if(ext==='pdf'&&!header.startsWith('%PDF-'))throw new Error('O conteúdo não corresponde a um PDF.');if(['jpg','jpeg'].includes(ext)&&!(bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff))throw new Error('O conteúdo não corresponde a uma imagem JPG.');if(ext==='png'&&![137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n))throw new Error('O conteúdo não corresponde a uma imagem PNG.');if(!['pdf','jpg','jpeg','png'].includes(ext)&&bytes.includes(0))throw new Error('O arquivo de texto contém dados binários.');return {file,name,ext,bytes,mime:FORMATS[ext]};}
function safeFilename(name) {const ext=extension(name);const base=name.slice(0,-ext.length-1).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9_-]+/g,'_').slice(0,100).replace(/^_+|_+$/g,'') || 'documento';return `${base}.${ext}`;}
export async function uploadRemoteProjectDocument({projectId,kind,file}) {await admin();if (projectId!==null || kind!=='bank_statement') projectId=uuid(projectId,'obra');if(!KINDS.includes(kind))throw new Error('Selecione o tipo de documento.');const checked=await checkedFile(file);const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',checked.bytes)),b=>b.toString(16).padStart(2,'0')).join('');const matchingDocument=()=>{const query=supabase.from('work_project_documents').select('*');return (projectId===null?query.is('project_id',null):query.eq('project_id',projectId)).eq('sha256',sha256).maybeSingle();};const existing=await matchingDocument();fail(existing.error);if(existing.data)return {...mapDocument(existing.data),duplicate:true};const id=crypto.randomUUID();const storagePath=`${projectId ?? 'finance'}/${id}/${safeFilename(checked.name)}`;let upload;try {upload=await supabase.storage.from(BUCKET).upload(storagePath,file,{contentType:checked.mime,upsert:false});}catch(error){throw ambiguous(error);}if(upload.error)throw ambiguous(upload.error);try {const row=await mutation(supabase.from('work_project_documents').insert({id,project_id:projectId,kind,name:checked.name,mime_type:checked.mime,size_bytes:checked.bytes.length,sha256,storage_path:storagePath}).select('*').single(),['id']);return mapDocument(row);}catch(error){if(!error.uncertain){try {await supabase.storage.from(BUCKET).remove([storagePath]);}catch{}}if(error.code==='23505'){const winner=await matchingDocument();if(!winner.error && winner.data)return {...mapDocument(winner.data),duplicate:true};}throw error;}}
export async function getRemoteProjectDocumentUrl(value) {await admin();const row=await documentRecord(value);const result=await supabase.storage.from(BUCKET).createSignedUrl(row.storage_path,60);fail(result.error);if(!result.data?.signedUrl)throw new Error('Não foi possível abrir o documento.');return result.data.signedUrl;}
export async function getRemoteProjectDocumentFile(value) {await admin();const row=await documentRecord(value);const result=await supabase.storage.from(BUCKET).download(row.storage_path);fail(result.error);if(!result.data)throw new Error('Não foi possível ler o documento.');if(result.data.size>MAX_BYTES)throw new Error('O documento excede 10 MB.');if(typeof File==='function')return new File([result.data],row.name,{type:row.mime_type});return Object.assign(result.data,{name:row.name});}
function blankAnalysis() {return {summary:'',warnings:[],contract:{client:'',scope:'',total:null,start_on:null,end_on:null,payment_terms:''},transactions:[],products:[],quote_items:[],plan:{scope:'',measurements:'',missing_information:[]}};}
function boundedArray(value,label,max) {if(!Array.isArray(value)||value.length>max)throw new Error(`Confira ${label}.`);return value;}
function nullableNumber(value,label,min=0) {return value==null ? null : num(value,label,min);}
function analysisObject(value,keys) {return value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));}
function analysisText(value,max=1000) {return typeof value==='string' && value.length<=max && !value.includes('\u0000');}
function analysisNumber(value,max=999999999999.99) {return value===null || typeof value==='number' && Number.isFinite(value) && value>=0 && value<=max;}
function analysisDate(value) {if(value===null)return true;try{return isoDate(value)===value;}catch{return false;}}
function analysisStrings(value) {return Array.isArray(value)&&value.length<=40&&value.every(item=>analysisText(item,2000));}
export function validateProjectDocumentAnalysis(value) {
  const invalid=()=>{throw new Error('A análise ficou incompleta ou não pôde ser validada. Nenhum lançamento foi criado.');};
  if(!analysisObject(value,['summary','warnings','contract','transactions','products','quote_items','plan',...(value && Object.hasOwn(value,'invoice')?['invoice']:[])]) || !analysisText(value.summary,6000) || !analysisStrings(value.warnings))invalid();
  if (Object.hasOwn(value,'invoice')) {
    const h=value.invoice;
    if (!analysisObject(h,['number','series','access_key','issuer_name','issuer_id','recipient_id','issued_on','total','operation'])
      || !['number','series','access_key','issuer_name','issuer_id','recipient_id'].every(k=>analysisText(h[k],240))
      || !analysisDate(h.issued_on) || !analysisNumber(h.total) || !['purchase','other','unknown'].includes(h.operation)) invalid();
  }
  const c=value.contract;
  if(!analysisObject(c,['client','scope','total','start_on','end_on','payment_terms']) || !analysisText(c.client,500) || !analysisText(c.scope,10000) || !analysisNumber(c.total) || !analysisDate(c.start_on) || !analysisDate(c.end_on) || !analysisText(c.payment_terms,5000))invalid();
  if(!Array.isArray(value.transactions) || value.transactions.length>500 || !value.transactions.every(row=>analysisObject(row,['date','description','direction','category','amount','reference','evidence']) && analysisDate(row.date) && analysisText(row.description,1000) && row.description.trim().length>0 && ['income','expense','unknown'].includes(row.direction) && CATEGORIES.includes(row.category) && analysisNumber(row.amount) && analysisText(row.reference,500) && analysisText(row.evidence,2000)))invalid();
  if(!Array.isArray(value.products) || value.products.length>200 || !value.products.every(row=>analysisObject(row,['description','quantity','unit','unit_price','total','ncm','evidence']) && analysisText(row.description,1000) && row.description.trim().length>0 && analysisNumber(row.quantity,1000000000) && analysisText(row.unit,40) && analysisNumber(row.unit_price) && analysisNumber(row.total) && (row.ncm==='' || typeof row.ncm==='string' && /^\d{8}$/.test(row.ncm)) && analysisText(row.evidence,2000)))invalid();
  if(!Array.isArray(value.quote_items) || value.quote_items.length>200 || !value.quote_items.every(row=>analysisObject(row,['description','quantity','unit','unit_price','evidence']) && analysisText(row.description,1000) && row.description.trim().length>0 && analysisNumber(row.quantity,1000000000) && analysisText(row.unit,40) && analysisNumber(row.unit_price) && analysisText(row.evidence,2000)))invalid();
  const p=value.plan;
  if(!analysisObject(p,['scope','measurements','missing_information']) || !analysisText(p.scope,10000) || !analysisText(p.measurements,10000) || !analysisStrings(p.missing_information))invalid();
  if(new TextEncoder().encode(JSON.stringify(value)).length>1048576)invalid();
  return value;
}
export async function saveRemoteProjectDocumentAnalysis(documentId,analysis) {await admin();const checked=validateProjectDocumentAnalysis(analysis);const row=await mutation(supabase.from('work_project_documents').update({analysis:checked,status:'analyzed'}).eq('id',uuid(documentId,'documento')).select('*').single(),['id']);return mapDocument(row);}
async function aiRequest(action,documentId) {const session=await admin();if(!session.access_token)throw new Error('Sua sessão terminou. Entre novamente.');let response;try{response=await fetch(`${SUPABASE_URL}/functions/v1/project-ai`,{method:'POST',headers:{'content-type':'application/json',apikey:SUPABASE_PUBLISHABLE_KEY,authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action,...(documentId ? {documentId:uuid(documentId,'documento')} : {})})});}catch {const error=new Error(action==='analyze' ? 'Não foi possível confirmar a leitura. Atualize e confira a análise salva antes de solicitar outra leitura; a solicitação pode já ter sido processada.' : 'Não foi possível consultar a IA. Confira a conexão antes de tentar novamente.');if(action==='analyze')error.uncertain=true;throw error;}let result;try{result=await response.json();}catch{const error=new Error('A IA não respondeu como esperado. Atualize o documento antes de pedir outra leitura.');if(response.ok&&action==='analyze')error.analysisCompleted=true;throw error;}if(!response.ok){const error=new Error(result.error || 'Não foi possível analisar o documento.');if(result.code)error.code=result.code;if(result.uncertain===true)error.uncertain=true;throw error;}return result;}
export async function getProjectAIStatus() {const result=await aiRequest('status');return {configured:result.configured===true};}
export async function analyzeRemoteProjectDocument(documentId) {
  const result=await aiRequest('analyze',documentId);
  let analysis;
  try {
    analysis=validateProjectDocumentAnalysis(result.analysis);
    await admin();
    const row=await documentRecord(documentId);
    if(row.status!=='analyzed')throw new Error('A leitura foi concluída, mas ainda não foi possível confirmar a análise salva. Atualize o documento antes de solicitar outra leitura.');
    return mapDocument(row);
  } catch(error) {
    if(analysis)error.analysis=analysis;
    error.analysisCompleted=true;
    throw error;
  }
}
export async function reconcileRemoteWorkDocument(projectId, documentId, {apply=false, replace=[], projectVersion=null, documentVersion=null, applyContractPrice=false}={}) {
  await admin();
  const keys={p_project_id:uuid(projectId,'obra'),p_document_id:uuid(documentId,'documento')};
  if (apply && applyContractPrice && !replace.length) return mutation(supabase.rpc('apply_work_document',keys),['fields','project_version','document_version']);
  const data = await mutation(supabase.rpc('reconcile_work_document', {
    p_project_id:uuid(projectId,'obra'), p_document_id:uuid(documentId,'documento'),
    p_apply:apply, p_replace:replace, p_project_version:projectVersion, p_document_version:documentVersion
  }),['fields','project_version','document_version']);
  if (!Array.isArray(data.fields)) throw new Error('Atualize a página para conferir os dados da obra.');
  return data;
}
export async function applyRemoteSupplierInvoice(docId,header={},existing=null) {
  await admin();
  return mutation(supabase.rpc('apply_supplier_invoice',{p_document_id:uuid(docId,'documento'),p_header:header,p_existing:existing}),['state']);
}
export async function settleRemoteSupplierInvoice(docId,index,invoiceId) {
  await admin();
  return mutation(supabase.rpc('settle_invoice_from_bank',{p_document_id:uuid(docId,'extrato'),p_index:index,p_invoice_id:uuid(invoiceId,'nota')}),['state']);
}
export async function commitRemoteBankSelection(doc,rows) {
  await admin();
  if (!Array.isArray(rows) || !rows.length || rows.length>500) throw new Error('Confira os movimentos selecionados.');
  return mutation(supabase.rpc('commit_bank_selection',{p_document:uuid(doc.id,'extrato'),p_expected:doc.updatedAt,p_rows:rows}),['posted','ignored','linked','held']);
}
export async function purgeRemoteWorkDocument(doc) {
  await admin();
  const args={p_id:uuid(doc.id,'documento'),p_expected:doc.updatedAt};
  const begin=await mutation(supabase.rpc('purge_work_document',{...args,p_finish:false}),['state']);
  if (begin.state==='deleted') return;
  if (begin.state!=='remove_file' || !doc.storagePath || begin.path!==doc.storagePath) throw new Error('Atualize a lixeira e confira o arquivo.');
  const removed=await supabase.storage.from(BUCKET).remove([begin.path]);
  if (removed.error && !['404','not_found','NoSuchKey'].includes(String(removed.error.statusCode || removed.error.code))) throw new Error('A remoção do arquivo ficou pendente. Tente concluir a exclusão na lixeira.');
  const result=await mutation(supabase.rpc('purge_work_document',{...args,p_finish:true}),['state']);
  if (result.state!=='deleted') throw new Error('Conclua a exclusão pela lixeira.');
}
export async function trashRemoteWorkDocument(doc,items=[],restore=false) {
  await admin();
  return mutation(supabase.rpc('trash_work_document',{p_id:uuid(doc.id,'documento'),p_expected:doc.updatedAt,
    p_items:items.map(item=>({id:uuid(item.id,'lançamento'),ledger:item.ledger,updated_at:item.updatedAt})),p_restore:restore}));
}
export async function archiveRemoteProjectDocument(id) {await admin();const row=await mutation(supabase.from('work_project_documents').update({status:'archived'}).eq('id',uuid(id,'documento')).select('*').single(),['id']);return mapDocument(row);}
export async function reviewRemoteProjectDocument({documentId,rowIndex,action,draft={},extraProjectId=null}) {await admin();if(!Number.isInteger(rowIndex)||rowIndex<0||rowIndex>499)throw new Error('Confira a linha do documento.');if(!['imported','ignored'].includes(action))throw new Error('Escolha importar ou ignorar.');let payload={};if(action==='imported'){if(!['income','expense'].includes(draft.direction)||!ENTRY_KINDS.includes(draft.kind)||(draft.direction==='income')!==(draft.kind==='receipt'))throw new Error('Confira o tipo e a classificação do lançamento.');if(!['paid','pending'].includes(draft.status))throw new Error('Confira a situação do lançamento.');payload={direction:draft.direction,kind:draft.kind,description:text(draft.description,'a descrição',240,true),amount:num(draft.amount,'o valor',0.01),occurred_on:isoDate(draft.occurredOn ?? draft.occurred_on,'a data',true),status:draft.status};}if(extraProjectId && action==='imported')return mapReview(await mutation(supabase.rpc('review_extra_movement',{p_document:uuid(documentId,'documento'),p_index:rowIndex,p_project:uuid(extraProjectId,'obra'),p_draft:payload}),['document_id','row_index','action']));return mapReview(await mutation(supabase.rpc('review_work_document',{p_document_id:uuid(documentId,'documento'),p_row_index:rowIndex,p_action:action,p_draft:payload}),['document_id','row_index','action']));}
export async function saveRemoteProjectEstimate(draft) {await admin();if(!['draft','archived'].includes(draft.status || 'draft'))throw new Error('Situação do orçamento inválida.');const items=boundedArray(draft.items,'os itens do orçamento',200).map(item=>({description:text(item.description,'a descrição do item',240,true),quantity:num(item.quantity,'a quantidade',0.0001,99999999.9999),unit:text(item.unit,'a unidade',20,true),unit_price:num(item.unitPrice ?? item.unit_price,'o valor unitário'),...(item.sourceDocumentId || item.source_document_id ? {source_document_id:uuid(item.sourceDocumentId || item.source_document_id,'documento de origem')} : {})}));if(!items.length)throw new Error('Adicione ao menos um item ao orçamento.');const payload={title:text(draft.title,'o título',180,true),notes:text(draft.notes,'as observações',4000),items,status:draft.status || 'draft'};if(!draft.id)payload.project_id=uuid(draft.projectId,'obra');const query=draft.id ? supabase.from('work_project_estimates').update(payload).eq('id',uuid(draft.id,'orçamento')) : supabase.from('work_project_estimates').insert(payload);return mapEstimate(await mutation(query.select('*').single(),['id']));}

function normalized(value) {return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();}
function category(description) {
  const value=normalized(description);
  if (/\b(entre (minhas |suas |as |proprias )?contas|mesma titularidade|aplicacao|resgate|rendimento)\b/.test(value)) return 'transfer';
  if (/restaurante|lanchonete|pizzaria|churrascaria|refeicao|ifood/.test(value)) return 'restaurant';
  if (/supermercado|mercado|mercearia|atacadao/.test(value)) return 'market';
  if (/\b(posto|combustivel|gasolina|etanol|diesel)\b/.test(value)) return 'fuel';
  if (/pedagio|estacionamento|uber|transporte|frete/.test(value)) return 'transport';
  if (/\b(imposto|tarifa|tributo|darf|simples nacional)\b/.test(value)) return 'tax';
  if (/\b(materiais|material eletrico|ferragens)\b/.test(value)) return 'material';
  if (/\b(salario|folha de pagamento|mao de obra)\b/.test(value)) return 'labor';
  return 'other';
}
function parsedDate(value) {const raw=String(value || '').trim();if(/^\d{4}-\d{2}-\d{2}$/.test(raw))return isoDate(raw);const br=raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(br)return isoDate(`${br[3]}-${br[2]}-${br[1]}`);throw new Error('Use datas completas no formato DD/MM/AAAA ou AAAA-MM-DD.');}
function moneyText(value,{decimal='auto',signed=true}={}) {let v=String(value ?? '').trim().replace(/^R\$\s*/i,'').replace(/\s/g,'');let negative=false;if(/^\(.+\)$/.test(v)){negative=true;v=v.slice(1,-1);}if(/^[+-]/.test(v)){if(negative)throw new Error('Valor com sinais redundantes no documento.');negative=v[0]==='-';v=v.slice(1);}if(decimal==='br'||decimal==='auto'&&v.includes(',')){if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,10})?$/.test(v))throw new Error('Valor numérico ambíguo no documento.');v=v.replace(/\./g,'').replace(',','.');}else{if(!/^\d+(?:\.\d{1,10})?$/.test(v))throw new Error('Valor numérico inválido no documento.');if(decimal==='auto'&&/^\d{1,3}\.\d{3}$/.test(v))throw new Error('Valor ambíguo: confira o separador decimal no arquivo.');}let n=Number(v)*(negative?-1:1);if(!Number.isFinite(n)||Math.abs(n)>999999999999.99||!signed&&n<0)throw new Error('Valor fora do limite no documento.');return n;}
function textAnalysisWarnings(analysis) {analysis.warnings.push('Classificações são sugestões. Confira a obra e os valores antes de importar. Transferências entre contas não são receitas ou despesas da obra.','Uma nota fiscal ou contrato não comprova pagamento. Não repita o mesmo gasto ao importar nota, comprovante e extrato.');return analysis;}
function parseCSV(source) {const headerLine=source.split(/\r?\n/).find(line=>line.trim());if(!headerLine)throw new Error('O CSV está vazio.');const separator=headerLine.includes(';') ? ';' : headerLine.includes('\t') ? '\t' : ',';const rows=[];let row=[],cell='',quoted=false;for(let i=0;i<source.length;i++){const c=source[i];if(c==='"'){if(quoted&&source[i+1]==='"'){cell+='"';i++;}else if(!cell||quoted)quoted=!quoted;else throw new Error('Aspas inválidas no CSV.');}else if(c===separator&&!quoted){row.push(cell);cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&source[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))rows.push(row);row=[];cell='';}else cell+=c;}if(quoted)throw new Error('CSV com aspas não fechadas.');row.push(cell);if(row.some(x=>x.trim()))rows.push(row);if(rows.length>501)throw new Error('Divida o extrato em arquivos de até 500 movimentações.');return rows;}
function parseBankCSV(source) {
  const records=parseCSV(source);
  const headers=records.shift().map(normalized);
  function column(aliases,label,required=false) {
    const found=headers.flatMap((name,i)=>aliases.includes(name)?[i]:[]);
    if (found.length>1 && label==='Tipo') throw new Error('O CSV contém mais de uma coluna de tipo de movimentação.');
    if (found.length>1 || (required && !found.length)) throw new Error(`O CSV precisa de uma coluna ${label} identificada sem ambiguidade.`);
    return found[0] ?? -1;
  }
  const date=column(['data','date','data lancamento','data de lancamento','data do lancamento','data da transacao'],'Data',true);
  const desc=column(['descricao','description','historico','memo','descricao da transacao','lancamento'],'Descrição',true);
  const value=column(['valor','amount','valor (r$)','valor r$','valor da transacao'],'Valor');
  const credit=column(['credito','creditos','credit','entrada','entradas','credito (r$)','creditos (r$)'],'Crédito');
  const debit=column(['debito','debitos','debit','saida','saidas','debito (r$)','debitos (r$)'],'Débito');
  const type=column(['tipo','natureza','direction','credito/debito'],'Tipo');
  const ref=column(['id','identificador','referencia','fitid','documento'],'Referência');
  if ((value<0 && (credit<0 || debit<0)) || (value>=0 && (credit>=0 || debit>=0))) throw new Error('Use uma coluna Valor com sinal ou as duas colunas Crédito e Débito.');
  const analysis=blankAnalysis();
  function readRow(row,index) {
    const line=index+2;
    if (row.length!==headers.length) throw new Error(`A linha ${line} do CSV tem colunas inconsistentes.`);
    const description=text(row[desc],`a descrição na linha ${line}`,1000,true);
    if (/^(saldo\b|saldos\b|totais\b|total (de |do |dos )?(creditos|debitos|entradas|saidas|movimentos|periodo|extrato)|limite disponivel)/.test(normalized(description))) return;
    let amount;
    if (value>=0) amount=moneyText(row[value]);
    else {
      const side=i=>/^(?:\s*|[-–—])$/.test(row[i].trim()) ? 0 : moneyText(row[i]);
      const incoming=side(credit),outgoing=side(debit);
      if ((incoming && outgoing) || incoming<0) throw new Error(`Confira as colunas Crédito e Débito na linha ${line}.`);
      amount=incoming-Math.abs(outgoing);
    }
    if (!amount) return;
    let direction=amount<0?'expense':'income';
    if (type>=0 && row[type].trim()) {
      const t=normalized(row[type]);
      const typed=['debito','d','saida','expense'].includes(t)?'expense':['credito','c','entrada','income'].includes(t)?'income':null;
      if (!typed) throw new Error(`Tipo de movimentação desconhecido na linha ${line}.`);
      if ((amount<0 || value<0) && typed!==direction) throw new Error(`Sinal e tipo divergentes na linha ${line}.`);
      direction=typed;
    }
    if (Math.abs(amount*100-Math.round(amount*100))>0.001) throw new Error(`Confira as casas decimais na linha ${line}.`);
    return {date:parsedDate(row[date]),description,direction,category:category(description),
      amount:Math.round(Math.abs(amount)*100)/100,reference:ref>=0?text(row[ref],'a referência',500):'',evidence:`CSV · linha ${line}`};
  }
  let incomplete=0,firstError;
  records.forEach((row,index)=>{
    try { const movement=readRow(row,index);if (movement) analysis.transactions.push(movement); }
    catch(error) {
      firstError ||= error;
      incomplete++;
      const label=String(row[desc] || '').trim().slice(0,1000);
      analysis.transactions.push({date:null,description:label || `Linha ${index+2} do extrato`,direction:'unknown',
        category:'other',amount:null,reference:'',evidence:`CSV · linha ${index+2}. ${error.message} ${row.join(' | ').slice(0,1000)}`});
    }
  });
  if (incomplete && incomplete===analysis.transactions.length) throw firstError;
  if (incomplete) analysis.warnings.push(`${incomplete} linha(s) com dados incompletos ficaram para conferência.`);
  analysis.summary=`Extrato CSV com ${analysis.transactions.length} movimentações.`;
  return analysis;
}
function ofxValue(source,tag) {const match=source.match(new RegExp(`<${tag}>([^<\\r\\n]*)`,'i'));return match ? match[1].trim() : '';}
function parseBankOFX(source) {if(!/<OFX[>\s]/i.test(source))throw new Error('O arquivo não contém um extrato OFX.');if(/<!DOCTYPE|<!ENTITY/i.test(source))throw new Error('OFX com declaração externa não é aceito.');const blocks=source.match(/<STMTTRN>[\s\S]*?(?:<\/STMTTRN>|(?=<STMTTRN>|<\/BANKTRANLIST>))/gi) || [];if(!blocks.length)throw new Error('Nenhuma movimentação encontrada no OFX.');if(blocks.length>500)throw new Error('Divida o extrato em arquivos de até 500 movimentações.');const a=blankAnalysis();const refs=new Set();for(let index=0;index<blocks.length;index++){const b=blocks[index];const dt=ofxValue(b,'DTPOSTED');if(!/^\d{8}(?:\d{6})?(?:\.\d+)?(?:\[[^\]]+\])?$/.test(dt))throw new Error(`Data OFX inválida na movimentação ${index+1}.`);const date=isoDate(`${dt.slice(0,4)}-${dt.slice(4,6)}-${dt.slice(6,8)}`);const signed=moneyText(ofxValue(b,'TRNAMT'),{decimal:'dot'});const reference=text(ofxValue(b,'FITID'),'o identificador OFX',500);if(reference&&refs.has(reference)){a.warnings.push(`Movimentação OFX repetida (${reference}) ignorada neste arquivo.`);continue;}if(reference)refs.add(reference);if(!signed)continue;const description=text([ofxValue(b,'NAME'),ofxValue(b,'MEMO')].filter(Boolean).join(' — '),'a descrição OFX',1000,true);a.transactions.push({date,description,direction:signed<0?'expense':'income',category:category(description),amount:Math.round(Math.abs(signed)*100)/100,reference,evidence:`OFX · movimentação ${index+1}${reference?` · FITID ${reference}`:''}`});}a.summary=`Extrato OFX: ${a.transactions.length} movimentações lidas.`;return a;}
function xmlChildren(parent,name) {return [...parent.getElementsByTagNameNS('*',name)];}
function xmlText(parent,name) {return xmlChildren(parent,name)[0]?.textContent?.trim() || '';}
function parseNFe(source) {
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw new Error('XML com entidades ou declarações externas não é aceito.');
  if (typeof DOMParser!=='function') throw new Error('A leitura XML deve ser feita no navegador.');
  const document=new DOMParser().parseFromString(source,'application/xml');
  if (xmlChildren(document,'parsererror').length) throw new Error('XML inválido.');
  const infos=xmlChildren(document,'infNFe');
  if (infos.length!==1) throw new Error('Use um XML NF-e com uma única nota.');
  const info=infos[0],products=xmlChildren(info,'det');
  if (products.length>200) throw new Error('Divida notas com mais de 200 itens.');
  const a=blankAnalysis();
  const value=(parent,field)=>parent?xmlText(parent,field):'';
  const group=tag=>xmlChildren(info,tag)[0];
  const ide=group('ide'),emit=group('emit'),dest=group('dest');
  const number=value(ide,'nNF'),emission=value(ide,'dhEmi') || value(ide,'dEmi');
  const issuer=value(emit,'xNome'),seller=value(emit,'CNPJ'),buyer=value(dest,'CNPJ');
  const payable=value(group('ICMSTot'),'vNF'),purpose=value(ide,'finNFe'),nature=normalized(value(ide,'natOp'));
  const firm='69480824000102';
  const special=/remessa|devolu|retorno|bonifica|transfer|anula|cancel|consigna|entrega futura|simples faturamento/.test(nature);
  let operation='unknown';
  if (seller===firm || (buyer && buyer!==firm) || (purpose && purpose!=='1') || special) operation='other';
  else if (buyer===firm && seller && purpose==='1' && value(ide,'tpNF')==='1' && /\bvenda\b/.test(nature)) operation='purchase';
  a.invoice={number,series:value(ide,'serie'),access_key:(info.getAttribute('Id')||'').replace(/^NFe/,''),
    issuer_name:issuer,issuer_id:seller,recipient_id:buyer,issued_on:emission?emission.slice(0,10):null,
    total:payable?moneyText(payable,{decimal:'dot',signed:false}):null,operation};
  for (const [i,detail] of products.entries()) {
    const product=xmlChildren(detail,'prod')[0];
    if (!product) throw new Error('Confira o conteúdo do item '+(i+1)+' da nota.');
    const amount=tag=>{
      const raw=xmlText(product,tag);
      return raw?moneyText(raw,{decimal:'dot',signed:false}):null;
    };
    a.products.push({description:text(xmlText(product,'xProd'),'o produto',1000,true),quantity:amount('qCom'),
      unit:text(xmlText(product,'uCom'),'a unidade',40),unit_price:amount('vUnCom'),total:amount('vProd'),
      ncm:text(xmlText(product,'NCM'),'o NCM',20),evidence:`XML NF-e ${number} · item ${detail.getAttribute('nItem') || i+1}`});
  }
  a.summary=`NF-e ${number || 'sem número'}${issuer?' · '+issuer:''}${emission?' · '+emission.slice(0,10):''}. ${a.products.length} itens lidos do XML.`;
  return textAnalysisWarnings(a);
}
function decodeDocumentText(checked) {
  try {return new TextDecoder('utf-8',{fatal:true}).decode(checked.bytes).replace(/^\uFEFF/,'');}
  catch (error) {
    if (!['csv','ofx'].includes(checked.ext)) throw error;
    return new TextDecoder('windows-1252').decode(checked.bytes);
  }
}
export async function parseProjectDocument(file,kind) {if(!KINDS.includes(kind))throw new Error('Selecione o tipo de documento.');const checked=await checkedFile(file);if(['pdf','jpg','jpeg','png'].includes(checked.ext))return null;if(checked.bytes.length>1024*1024)throw new Error('Para leitura local, divida arquivos de texto maiores que 1 MB.');const source=decodeDocumentText(checked);if(checked.ext==='xml')return validateProjectDocumentAnalysis(parseNFe(source,kind));if(checked.ext==='csv'){if(kind!=='bank_statement')throw new Error('A leitura CSV atual é para extratos bancários. Selecione Extrato.');return validateProjectDocumentAnalysis(parseBankCSV(source));}if(checked.ext==='ofx'){if(kind!=='bank_statement')throw new Error('Selecione Extrato bancário para ler OFX.');return validateProjectDocumentAnalysis(parseBankOFX(source));}return null;}
