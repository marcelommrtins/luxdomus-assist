import { supabase } from './supabase.js?v=47';

const projectStates = ['planned','active','paused','completed','archived'];
const stageStates = ['pending','in_progress','completed','cancelled'];
const entryKinds = ['receipt','material','labor','transport','third_party','other'];
const pageSize = 500;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(error) { if (error) throw new Error(error.message || 'Não foi possível acessar os dados da obra.'); }
function uuid(value, label = 'cadastro') {
  if (!uuidPattern.test(String(value || ''))) throw new Error(`Confira o ${label}.`);
  return String(value);
}
function text(value, label, maximum, required = false) {
  const result = String(value ?? '').trim();
  if ((required && !result) || result.length > maximum) throw new Error(`Confira o campo ${label}.`);
  return result;
}
function date(value, label, required = false) {
  if (value == null || value === '') {
    if (required) throw new Error(`Informe ${label}.`);
    return null;
  }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`Confira ${label}.`);
  const parsed = new Date(`${value}T12:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10) !== value) throw new Error(`Confira ${label}.`);
  return value;
}
function number(value, label, minimum = 0, maximum = 999999999999.99) {
  if (!(typeof value === 'number' || typeof value === 'string' && value.trim() !== '')) throw new Error(`Confira ${label}.`);
  const result = Number(value);
  if (!Number.isFinite(result) || result < minimum || result > maximum) throw new Error(`Confira ${label}.`);
  return result;
}
async function requireAdmin() {
  const sessionResult = await supabase.auth.getSession(); fail(sessionResult.error);
  const id = sessionResult.data?.session?.user?.id;
  if (!id) throw new Error('Entre na sua conta para continuar.');
  const profile = await supabase.from('profiles').select('id,role').eq('id',id).single(); fail(profile.error);
  if (profile.data?.role !== 'admin') throw new Error('Somente a administração pode acessar as obras.');
  return profile.data;
}
function mutationFailure(failure, message = 'Não foi possível confirmar a alteração. Atualize a página antes de tentar novamente.') {
  const error = new Error(failure?.message || message);
  const code = typeof failure?.code === 'string' ? failure.code : '';
  const status = Number(failure?.status || failure?.statusCode);
  const rejected = /^(?:[0-9][0-9A-Z]|[A-Z][0-9]|HV|XX)[0-9A-Z]{3}$/.test(code) || /^PGRST\d{3}$/.test(code) || status>=400 && status<500;
  // A transport failure after a mutation can hide a successful commit. The UI
  // must refresh and inspect the result rather than blindly submit it again.
  if (!rejected) error.uncertain = true;
  if (code) error.code = code;
  return error;
}
async function mutationResult(query, rowFields = []) {
  let result;
  try { result = await query; }
  catch (error) { throw mutationFailure(error); }
  if (result?.error) throw mutationFailure(result.error);
  if (!result || rowFields.some(field => !result.data?.[field])) throw mutationFailure(null);
  return result.data;
}

export function emptyProjectsState() {
  return { workProjects:[],workProjectStages:[],workProjectTickets:[],workProjectEntries:[],workProjectHours:[] };
}
function mapProject(row) {
  return { id:row.id,name:row.name,clientId:row.client_record_id || row.client_id || null,
    clientRecordId:row.client_record_id || null,propertyId:row.property_id || null,
    responsibleName:row.responsible_name || '',status:row.status,contractValue:row.contract_value == null ? null : Number(row.contract_value),
    scope:row.scope || '',paymentTerms:row.payment_terms || '',
    plannedMaterialCost:Number(row.planned_material_cost),plannedLaborCost:Number(row.planned_labor_cost),
    plannedOtherCost:Number(row.planned_other_cost),startOn:row.start_on || '',endOn:row.end_on || '',
    notes:row.notes || '',createdAt:row.created_at,updatedAt:row.updated_at };
}
function mapStage(row) {
  return { id:row.id,projectId:row.project_id,name:row.name,responsibleName:row.responsible_name || '',
    status:row.status,dueOn:row.due_on || '',notes:row.notes || '',sortOrder:Number(row.sort_order),
    createdAt:row.created_at,updatedAt:row.updated_at };
}
function mapTicket(row) { return { projectId:row.project_id,ticketId:row.ticket_id,createdAt:row.created_at }; }
function mapEntry(row, allocations = []) {
  return { id:row.id,projectId:row.project_id,direction:row.direction,kind:row.kind,description:row.description,
    extraAmount:Number(row.material_extra_amount || 0),extraRevision:Number(row.material_extra_revision || 0),allocations,
    amount:Number(row.amount),occurredOn:row.occurred_on,status:row.status,createdAt:row.created_at,updatedAt:row.updated_at };
}
function mapHours(row) {
  return { id:row.id,projectId:row.project_id,employeeId:row.employee_id,workedOn:row.worked_on,
    hours:Number(row.hours),hourlyCost:Number(row.hourly_cost),notes:row.notes || '',status:row.status,
    createdAt:row.created_at,updatedAt:row.updated_at };
}
async function allRows(table) {
  const rows = [];
  for (let offset=0;;offset+=pageSize) {
    let query = supabase.from(table).select('*');
    query = table === 'work_project_tickets' ? query.order('project_id').order('ticket_id') : query.order('id');
    const result = await query.range(offset,offset+pageSize-1); fail(result.error);
    const page = result.data || [];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return [...new Map(rows.map(row => [table === 'work_project_tickets' ? `${row.project_id}:${row.ticket_id}` : row.id,row])).values()];
}
export async function loadRemoteProjectsState() {
  await requireAdmin();
  const [projects,stages,tickets,entries,hours,purchases] = await Promise.all([
    allRows('work_projects'),allRows('work_project_stages'),allRows('work_project_tickets'),
    allRows('work_project_entries'),allRows('work_project_hours'),allRows('work_material_allocations')
  ]);
  const allocations = new Map(),expenseTotals=new Map();
  for (const row of purchases) {
    expenseTotals.set(row.expense_id,(expenseTotals.get(row.expense_id) || 0)+Math.round(Number(row.amount)*100));
    if (!allocations.has(row.receipt_id)) allocations.set(row.receipt_id,[]);
    allocations.get(row.receipt_id).push({expenseId:row.expense_id,amount:Number(row.amount)});
  }
  return { workProjects:projects.map(mapProject),workProjectStages:stages.filter(r=>!r.deleted_at).map(mapStage),workProjectTickets:tickets.map(mapTicket),
    workProjectEntries:entries.filter(row=>!row.deleted_at).map(row=>{
      const item=mapEntry(row,allocations.get(row.id));
      if (item.direction==='expense') item.extraAmount=Math.max(item.extraAmount,(expenseTotals.get(item.id) || 0)/100);
      return item;
    }),workProjectHours:hours.filter(r=>!r.deleted_at).map(mapHours) };
}
async function save(table, id, payload, map) {
  const query = id ? supabase.from(table).update(payload).eq('id',uuid(id,'registro')) : supabase.from(table).insert(payload);
  const row = await mutationResult(query.select('*').single(),['id']);
  return map(row);
}
function contractFields(draft) {
  const startOn = date(draft.startOn,'a data de início');
  const endOn = date(draft.endOn,'a data de término');
  if (startOn && endOn && endOn < startOn) throw new Error('A data de término deve ser igual ou posterior ao início.');
  return { contract_value:draft.contractValue == null || draft.contractValue === '' ? null : number(draft.contractValue,'o valor contratado'), start_on:startOn, end_on:endOn };
}
export async function updateRemoteWorkProjectContract(projectId, draft) {
  await requireAdmin();
  return save('work_projects',uuid(projectId,'obra'),contractFields(draft),mapProject);
}
export async function saveRemoteWorkProject(draft) {
  await requireAdmin();
  if (!projectStates.includes(draft.status)) throw new Error('Situação da obra inválida.');
  return save('work_projects',draft.id,{ name:text(draft.name,'nome',180,true),client_id:draft.clientId && !draft.clientRecordId ? uuid(draft.clientId,'cliente') : null,
    client_record_id:draft.clientRecordId ? uuid(draft.clientRecordId,'cliente') : null,
    property_id:draft.propertyId ? uuid(draft.propertyId,'imóvel') : null,responsible_name:text(draft.responsibleName,'responsável',180) || null,
    status:draft.status,...contractFields(draft),
    ...(Object.hasOwn(draft,'scope') ? {scope:text(draft.scope,'escopo',10000) || null} : {}),
    ...(Object.hasOwn(draft,'paymentTerms') ? {payment_terms:text(draft.paymentTerms,'condições de pagamento',5000) || null} : {}),
    planned_material_cost:number(draft.plannedMaterialCost ?? 0,'o orçamento de materiais'),
    planned_labor_cost:number(draft.plannedLaborCost ?? 0,'o orçamento de mão de obra'),
    planned_other_cost:number(draft.plannedOtherCost ?? 0,'o orçamento de outros custos'),
    notes:text(draft.notes,'observações',4000) || null },mapProject);
}
export async function saveRemoteWorkStage(draft) {
  await requireAdmin();
  if (!stageStates.includes(draft.status)) throw new Error('Situação da etapa inválida.');
  const order = number(draft.sortOrder ?? 0,'a ordem da etapa',0,1000);
  if (!Number.isInteger(order)) throw new Error('A ordem da etapa deve ser um número inteiro.');
  return save('work_project_stages',draft.id,{ project_id:uuid(draft.projectId,'obra'),name:text(draft.name,'etapa',180,true),
    responsible_name:text(draft.responsibleName,'responsável',180) || null,status:draft.status,
    due_on:date(draft.dueOn,'o prazo'),notes:text(draft.notes,'observações',2000) || null,sort_order:order },mapStage);
}
export async function linkRemoteWorkTicket(projectId,ticketId) {
  await requireAdmin();
  const row = await mutationResult(supabase.from('work_project_tickets').insert({project_id:uuid(projectId,'obra'),ticket_id:uuid(ticketId,'chamado')}).select('*').single(),['project_id','ticket_id']);
  return mapTicket(row);
}
export async function unlinkRemoteWorkTicket(projectId,ticketId) {
  await requireAdmin();
  await mutationResult(supabase.from('work_project_tickets').delete().eq('project_id',uuid(projectId,'obra')).eq('ticket_id',uuid(ticketId,'chamado')));
}
export async function saveRemoteWorkEntry(draft) {
  await requireAdmin();
  if (!['income','expense'].includes(draft.direction) || !entryKinds.includes(draft.kind)
    || (draft.direction === 'income') !== (draft.kind === 'receipt')) throw new Error('Confira o tipo e a classificação do lançamento.');
  if (!['paid','pending','cancelled'].includes(draft.status)) throw new Error('Situação do lançamento inválida.');
  const payload={project_id:uuid(draft.projectId,'obra'),direction:draft.direction,kind:draft.kind,
    description:text(draft.description,'descrição',240,true),amount:number(draft.amount,'o valor',0.01),
    occurred_on:date(draft.occurredOn,'a data do lançamento',true),status:draft.status};
  if (draft.extraAmount==null) return save('work_project_entries',draft.id,payload,mapEntry);
  const {project_id,...fields}=payload;
  return mutationResult(supabase.rpc('edit_work_entry',{p_project:project_id,p_id:uuid(draft.id || draft.requestId,'lançamento'),
    p_expected:draft.updatedAt || null,p_bank:draft.bankId ? uuid(draft.bankId,'movimento do extrato') : null,
    p_draft:{...fields,extra:number(draft.extraAmount,'a parte de material extra',0,payload.amount)}}));
}
export async function removeRemoteWorkRecord(item,type) {
  await requireAdmin();
  return mutationResult(supabase.rpc('remove_work_record',{p_project:uuid(item.projectId,'obra'),p_id:uuid(item.id,'registro'),
    p_type:type,p_expected:item.updatedAt}));
}
export async function removeRemoteLedgerItem(entry,ledger) {
  await requireAdmin();
  return mutationResult(supabase.rpc('remove_ledger_item',{p_id:uuid(entry.id,'lançamento'),p_ledger:ledger,p_expected:entry.updatedAt}));
}
export async function saveRemoteMaterialFund(projectId,receipt,extraAmount,purchases) {
  await requireAdmin();
  return mutationResult(supabase.rpc('save_work_material_fund',{
    p_project_id:uuid(projectId,'obra'),p_receipt_id:uuid(receipt.id,'recebimento'),
    p_amount:number(extraAmount,'o valor de materiais extras',0,receipt.amount),
    p_expected_revision:receipt.extraRevision || 0,
    p_purchases:purchases.map(item=>({expense_id:uuid(item.expenseId,'despesa'),amount:number(item.amount,'o valor vinculado',0.01)}))
  }));
}
export async function saveRemoteWorkHours(draft) {
  await requireAdmin();
  if (!['active','void'].includes(draft.status || 'active')) throw new Error('Situação do apontamento inválida.');
  const payload = { hours:number(draft.hours,'as horas',0.01,24),hourly_cost:number(draft.hourlyCost ?? 0,'o custo por hora'),
    notes:text(draft.notes,'observações',1000) || null,status:draft.status || 'active' };
  if (!draft.id) Object.assign(payload,{ project_id:uuid(draft.projectId,'obra'),employee_id:uuid(draft.employeeId,'funcionário'),
    worked_on:date(draft.workedOn,'a data de trabalho',true) });
  return save('work_project_hours',draft.id,payload,mapHours);
}

function list(state,key) { return Array.isArray(state?.[key]) ? state[key] : []; }
function positive(value) { const n=Number(value); return Number.isFinite(n) && n>=0 ? n : 0; }
function cents(value) { return Math.round(positive(value)*100); }
function uniqueRows(rows) { return [...new Map(rows.filter(row => row?.id != null).map(row=>[String(row.id),row])).values()]; }

function materialFunds(entries) {
  const funds=[];
  const expenses=new Map(entries.filter(row=>row.direction==='expense').map(row=>[row.entryId,row]));
  const assigned=new Map();
  const unlinked=[];
  let received=0,paid=0,pending=0;
  for (const receipt of entries) {
    if (receipt.direction!=='income' || receipt.status!=='paid' || !receipt.extraAmount) continue;
    const reserved=cents(receipt.extraAmount);
    const purchases=[];
    let paidForReceipt=0,pendingForReceipt=0;
    for (const allocation of receipt.allocations || []) {
      const expense=expenses.get(allocation.expenseId);
      if (!expense) continue;
      const value=cents(allocation.amount);
      purchases.push({expense,amount:value/100});
      assigned.set(expense.entryId,(assigned.get(expense.entryId) || 0)+value);
      if (expense.status==='paid') paidForReceipt+=value;
      else pendingForReceipt+=value;
    }
    received+=reserved;paid+=paidForReceipt;pending+=pendingForReceipt;
    funds.push({receipt,purchases,received:reserved/100,paid:paidForReceipt/100,pending:pendingForReceipt/100,
      available:(reserved-paidForReceipt-pendingForReceipt)/100});
  }
  funds.sort((a,b)=>String(b.receipt.occurredOn).localeCompare(String(a.receipt.occurredOn)));
  for (const expense of expenses.values()) {
    const remainder=cents(expense.extraAmount)-(assigned.get(expense.entryId) || 0);
    if (remainder<=0) continue;
    unlinked.push({expense,amount:remainder/100});
    if (expense.status==='paid') paid+=remainder;
    else pending+=remainder;
  }
  const awaiting=entries.filter(e=>e.direction==='income' && e.status==='pending').reduce((sum,e)=>sum+cents(e.extraAmount),0);
  return {funds,unlinked,awaiting:awaiting/100,received:received/100,paid:paid/100,pending:pending/100,available:(received-paid-pending)/100};
}

// Cash receipts, committed costs and allocated labour are intentionally separate.
// Canonical financeEntries already includes stock consumption; never add those
// movements again here. Own-project entries represent additional, exclusive rows.
export function summarizeWorkProject({state,project,financeEntries=[]}) {
  const projectId=project?.id;
  const linkedTicketIds=[...new Set(list(state,'workProjectTickets').filter(row=>row.projectId===projectId).map(row=>row.ticketId))];
  const linked=new Set(linkedTicketIds);
  const rows=[];
  for (const row of uniqueRows(Array.isArray(financeEntries) ? financeEntries : [])) {
    if (!linked.has(row.ticketId) || !['paid','pending'].includes(row.status) || !Number.isFinite(Number(row.amount)) || Number(row.amount)<=0) continue;
    if (row.direction==='income' && !['revenue','advance'].includes(row.nature)) continue;
    if (!['income','expense'].includes(row.direction)) continue;
    rows.push({ ...row,id:`finance:${row.id}`,financeEntryId:row.id,source:row.source || 'Financeiro',kind:row.nature || 'other',
      amount:cents(row.amount)/100,automatic:true });
  }
  for (const row of uniqueRows(list(state,'workProjectEntries'))) {
    if (row.projectId!==projectId || !['paid','pending'].includes(row.status) || !Number.isFinite(Number(row.amount)) || Number(row.amount)<=0) continue;
    if (!['income','expense'].includes(row.direction) || (row.direction==='income') !== (row.kind==='receipt')) continue;
    rows.push({ ...row,id:`project:${row.id}`,entryId:row.id,source:'Obra',nature:row.kind,amount:cents(row.amount)/100,automatic:false });
  }
  const hours=uniqueRows(list(state,'workProjectHours')).filter(row=>row.projectId===projectId && row.status==='active'
    && Number.isFinite(Number(row.hours)) && Number(row.hours)>0 && Number(row.hours)<=24
    && Number.isFinite(Number(row.hourlyCost)) && Number(row.hourlyCost)>=0);
  let laborCents=0,allocatedHours=0;
  for (const row of hours) {
    const cost=Math.round(Number(row.hours)*Number(row.hourlyCost)*100);
    laborCents+=cost;allocatedHours+=Number(row.hours);
    const employee=list(state,'employeeRecords').find(employee=>employee.id===row.employeeId);
    rows.push({id:`hours:${row.id}`,hourAllocationId:row.id,description:`Horas de ${employee?.fullName || 'funcionário'}${row.notes ? ` — ${row.notes}` : ''}`,
      source:'Horas da equipe',direction:'expense',kind:'labor',nature:'labor',amount:cost/100,status:'allocated',occurredOn:row.workedOn,automatic:false});
  }
  let receivedCents=0,receivableCents=0,paidCostCents=0,pendingCostCents=0,paidCashCostCents=0,inventoryCents=0;
  for (const row of rows) {
    if (row.direction==='income') {
      if (row.status==='paid') receivedCents+=cents(row.amount);
      else if (row.status==='pending') receivableCents+=cents(row.amount);
    } else if (row.direction==='expense') {
      if (row.status==='paid') paidCostCents+=cents(row.amount);
      else if (row.status==='pending') pendingCostCents+=cents(row.amount);
      if (row.source==='Estoque' && ['paid','pending'].includes(row.status)) inventoryCents+=cents(row.amount);
      if (row.status==='paid' && row.source!=='Estoque') paidCashCostCents+=cents(row.amount);
    }
  }
  const contractCents=cents(project?.contractValue);
  const plannedCents=cents(project?.plannedMaterialCost)+cents(project?.plannedLaborCost)+cents(project?.plannedOtherCost);
  const actualCents=paidCostCents+pendingCostCents+laborCents;
  const extra=materialFunds(rows.filter(row=>row.entryId));
  const contractReceived=receivedCents-cents(extra.received);
  const contractCosts=actualCents-cents(extra.paid)-cents(extra.pending);
  const stages=uniqueRows(list(state,'workProjectStages')).filter(row=>row.projectId===projectId && row.status!=='cancelled');
  const completed=stages.filter(row=>row.status==='completed').length;
  return { contracted:contractCents/100,received:receivedCents/100,receivable:receivableCents/100,
    contractReceived:contractReceived/100,remainingContract:Math.max(contractCents-contractReceived,0)/100,
    extra,contractCosts:contractCosts/100,paidCosts:paidCostCents/100,pendingCosts:pendingCostCents/100,
    paidCashCosts:paidCashCostCents/100,inventoryCost:inventoryCents/100,
    laborCost:laborCents/100,actualCosts:actualCents/100,plannedCosts:plannedCents/100,
    estimatedResult:(contractCents-contractCosts)/100,estimatedMargin:contractCents>0 ? (contractCents-contractCosts)/contractCents*100 : null,
    cashBalance:(receivedCents-paidCashCostCents)/100,allocatedHours:Math.round(allocatedHours*1000)/1000,
    linkedTicketIds,sourceRows:rows.sort((a,b)=>String(b.occurredOn || '').localeCompare(String(a.occurredOn || '')) || String(a.id).localeCompare(String(b.id))),
    stageCompleted:completed,stageTotal:stages.length,stageProgress:stages.length ? Math.round(completed/stages.length*100) : 0 };
}
