import { loadClientRecords } from './client-records.js?v=50';
import { supabase } from './supabase.js?v=47';
import { emptyProjectsState, loadRemoteProjectsState } from './projects-data.js?v=61';
import { emptyProjectDocumentsState, loadRemoteProjectDocumentsState } from './project-documents-data.js?v=62';

const statusFromDb = {
  new: 'Aguardando triagem', triage: 'Aguardando triagem', contacted: 'Contato realizado',
  scheduled: 'Visita agendada', quoted: 'Orçamento enviado', in_progress: 'Em atendimento',
  completed: 'Concluído', cancelled: 'Cancelado'
};
const statusToDb = Object.fromEntries(Object.entries(statusFromDb).map(([key, value]) => [value, key]));
statusToDb['Orçamento aceito'] = 'quoted';
const priorityFromDb = { normal: 'Normal', high: 'Alta', emergency: 'Emergência — há risco elétrico' };
const priorityToDb = Object.fromEntries(Object.entries(priorityFromDb).map(([key, value]) => [value, key]));

function fail(error) {
  if (error) throw new Error(error.message || 'Não foi possível acessar o Supabase.');
}

export async function loadRemoteState(session, { employeeAccess = false } = {}) {
  let { data: ownProfile, error: profileError } = await supabase.from('profiles').select('*').eq('id', session.user.id).single();
  fail(profileError);
  if (ownProfile.role === 'client') {
    const claim = await supabase.rpc('claim_employee_access');
    fail(claim.error);
    if (claim.data) {
      const refreshed = await supabase.from('profiles').select('*').eq('id', session.user.id).single();
      fail(refreshed.error); ownProfile = refreshed.data;
    }
  }
  // Resolve the employee profile before querying any customer or business table.
  if (ownProfile.role === 'employee') return loadEmployeeRemoteState(session, ownProfile);
  if (employeeAccess && ownProfile.role !== 'admin') throw new Error('Seu e-mail ainda não está vinculado à equipe. Confirme o cadastro com a LuxDomus.');
  let clientRecords=[],portalProjects=[];
  if (ownProfile.role === 'admin') clientRecords=await loadClientRecords();
  if (ownProfile.role === 'client') {
    const result=await supabase.rpc('my_client_projects');
    fail(result.error); portalProjects=result.data || [];
  }
  const teamPromise = ownProfile.role === 'admin'
    ? loadRemoteTeamState('admin', session.user.id).then(data => ({ data }), error => ({ error }))
    : Promise.resolve({ data:emptyTeamState() });
  const projectsPromise = ownProfile.role === 'admin'
    ? loadRemoteProjectsState().then(data => ({ data }), error => ({ error }))
    : Promise.resolve({ data:emptyProjectsState() });
  const projectDocumentsPromise = ownProfile.role === 'admin'
    ? loadRemoteProjectDocumentsState().then(data => ({ data }), error => ({ error }))
    : Promise.resolve({ data:emptyProjectDocumentsState() });
  const staff = ['admin', 'technician'].includes(ownProfile.role);
  const [profilesResult, propertiesResult, accessResult, equipmentResult, equipmentActionsResult, equipmentPermissionsResult, documentsResult, ticketsResult, eventsResult, attachmentsResult, quotesResult, quoteItemsResult, paymentsResult, interestsResult, financialEntriesResult, serviceOrdersResult, serviceOrderAcceptancesResult, inventoryItemsResult, inventoryMovementsResult, serviceInvoicesResult] = await Promise.all([
    staff ? supabase.from('profiles').select('*').order('full_name') : Promise.resolve({ data: [ownProfile], error: null }),
    supabase.from('properties').select('*').order('created_at'),
    supabase.from('property_access').select('*'),
    supabase.from('equipment').select('*').order('created_at'),
    supabase.from('equipment_actions').select('*').order('created_at', { ascending:false }),
    supabase.from('equipment_control_permissions').select('*'),
    supabase.from('documents').select('*').order('created_at'),
    supabase.from('tickets').select('*').is('deleted_at', null).order('created_at'),
    supabase.from('ticket_events').select('*').order('created_at'),
    supabase.from('ticket_attachments').select('*').order('created_at'),
    supabase.from('ticket_quotes').select('*').order('version', { ascending:false }),
    supabase.from('ticket_quote_items').select('*').order('sort_order'),
    supabase.from('payment_transactions').select('*').order('created_at', { ascending:false }),
    supabase.from('service_interests').select('*').order('created_at'),
    staff ? supabase.from('financial_entries').select('*').is('deleted_at',null).order('occurred_on', { ascending:false }).order('created_at', { ascending:false }) : Promise.resolve({ data: [], error: null }),
    supabase.from('service_orders').select('*').order('created_at', { ascending:false }),
    supabase.from('service_order_acceptances').select('*').order('accepted_at', { ascending:false }),
    staff ? supabase.from('inventory_items').select('*').order('name') : Promise.resolve({ data:[], error:null }),
    staff ? supabase.from('inventory_movements').select('*').order('created_at', { ascending:false }) : Promise.resolve({ data:[], error:null }),
    supabase.from('service_invoices').select('*').order('created_at', { ascending:false })
  ]);
  [profilesResult, propertiesResult, accessResult, equipmentResult, equipmentActionsResult, equipmentPermissionsResult, documentsResult, ticketsResult, eventsResult, attachmentsResult, quotesResult, quoteItemsResult, paymentsResult, interestsResult, financialEntriesResult, serviceOrdersResult, serviceOrderAcceptancesResult, inventoryItemsResult, inventoryMovementsResult, serviceInvoicesResult].forEach(result => fail(result.error));

  const purchases=new Map();
  for(let offset=0;propertiesResult.data?.length;offset+=500) {
    const page=await supabase.rpc('property_purchase_items').range(offset,offset+499);
    fail(page.error);
    for(const row of page.data || []) {
      if (!purchases.has(row.property_id)) purchases.set(row.property_id,[]);
      purchases.get(row.property_id).push(...row.items);
    }
    if ((page.data || []).length<500) break;
  }
  const equipment = equipmentResult.data || [];
  const equipmentActions = equipmentActionsResult.data || [];
  const equipmentPermissions = equipmentPermissionsResult.data || [];
  const documents = documentsResult.data || [];
  const users = (profilesResult.data || []).map(profile => ({
    id: profile.id, role: profile.role, name: profile.full_name,
    email: profile.email || (profile.id === session.user.id ? session.user.email : ''),
    phone: profile.phone || '', taxId: profile.cpf_cnpj || ''
  }));
  const properties = (propertiesResult.data || []).map(property => ({
    id: property.id, ownerId: property.owner_id, purchaseItems:purchases.get(property.id) || [],
    access: (accessResult.data || []).filter(item => item.property_id === property.id).map(item => ({ userId: item.user_id, accessLevel: item.access_level })),
    memberIds: [...new Set([property.owner_id, ...(accessResult.data || []).filter(item => item.property_id === property.id).map(item => item.user_id)])],
    name: property.name, address: property.address,
    partner: property.partner_name || 'Contato direto', deliveredAt: property.delivered_at || property.created_at,
    equipment: equipment.filter(item => item.property_id === property.id).map(item => ({
      id: item.id, system: item.system, name: item.name, location: item.location || 'Não informado',
      brand: item.brand || '', model: item.model || '', serialNumber: item.serial_number || '',
      circuit: item.circuit || '', status: item.status || 'Cadastrado',
      installedAt: item.installed_at || '', warrantyUntil: item.warranty_until || '',
      remoteControls: Array.isArray(item.metadata?.remote_controls) ? item.metadata.remote_controls : [],
      clientRebootAvailable: equipmentPermissions.find(permission => permission.equipment_id === item.id)?.client_reboot_available ?? true,
      controlPermissionUpdatedAt: equipmentPermissions.find(permission => permission.equipment_id === item.id)?.updated_at || null,
      actions: equipmentActions.filter(action => action.equipment_id === item.id).map(action => ({
        id:action.id, action:action.action, status:action.status, providerStatus:action.provider_status,
        message:action.message || '', requestedBy:action.requested_by,
        createdAt:action.created_at, completedAt:action.completed_at || null
      }))
    })),
    documents: documents.filter(item => item.property_id === property.id).map(item => ({
      id: item.id, name: item.name, type: item.type, updatedAt: item.created_at, storagePath: item.storage_path
    }))
  }));
  const tickets = (ticketsResult.data || []).map(ticket => ({
    _dbId: ticket.id, id: ticket.public_code, propertyId: ticket.property_id, clientId: ticket.client_id,
    kind: ticket.kind, category: ticket.category, asset: ticket.asset_name || 'A definir na triagem',
    urgency: priorityFromDb[ticket.priority] || 'Normal', description: ticket.description,
    preferredTime: ticket.preferred_time || 'A combinar', status: statusFromDb[ticket.status] || ticket.status,
    createdAt: ticket.created_at, technician: ticket.technician_name || null,
    scheduledAt: ticket.scheduled_at || null, appointmentStatus: ticket.appointment_status || null,
    requestedRescheduleAt: ticket.requested_reschedule_at || null,
    serviceOrder: (serviceOrdersResult.data || []).filter(item => item.ticket_id === ticket.id).map(order => ({
      id:order.id, ticketId:order.ticket_id, status:order.status, workSummary:order.work_summary,
      technicalNotes:order.technical_notes || '', checklist:order.checklist || [], materials:order.materials || [],
      laborMinutes:order.labor_minutes || 0, warrantyDays:order.warranty_days || 0,
      technicianName:order.technician_name, completedAt:order.completed_at || null,
      createdBy:order.created_by, createdAt:order.created_at, updatedAt:order.updated_at,
      acceptance:(serviceOrderAcceptancesResult.data || []).filter(item => item.service_order_id === order.id).map(item => ({
        id:item.id, serviceOrderId:item.service_order_id, acceptedBy:item.accepted_by,
        acceptedName:item.accepted_name, acceptedAt:item.accepted_at
      }))[0] || null
    }))[0] || null,
    quotes: (quotesResult.data || []).filter(item => item.ticket_id === ticket.id).map(quote => ({
      id: quote.id, ticketId: quote.ticket_id, version: quote.version, status: quote.status,
      subtotal: Number(quote.subtotal), discount: Number(quote.discount), total: Number(quote.total),
      validUntil: quote.valid_until || null, notes: quote.notes || '', createdBy: quote.created_by,
      sentAt: quote.sent_at || null, respondedAt: quote.responded_at || null,
      responseNote: quote.response_note || '', createdAt: quote.created_at,
      payment: (paymentsResult.data || []).filter(item => item.quote_id === quote.id).map(item => ({
        id:item.id, quoteId:item.quote_id, status:item.status, amount:Number(item.amount), dueDate:item.due_date,
        qrCodeBase64:item.qr_code_base64 || null, pixCopyPaste:item.pix_copy_paste || null,
        pixExpiresAt:item.pix_expires_at || null, invoiceUrl:item.invoice_url || null,
        receiptUrl:item.receipt_url || null, paidAt:item.paid_at || null
      }))[0] || null,
      items: (quoteItemsResult.data || []).filter(item => item.quote_id === quote.id).map(item => ({
        id:item.id, itemType:item.item_type, description:item.description, quantity:Number(item.quantity),
        unit:item.unit, unitPrice:Number(item.unit_price), sortOrder:item.sort_order
      }))
    })),
    events: (eventsResult.data || []).filter(item => item.ticket_id === ticket.id).map(item => ({
      id: item.id, ticketId: item.ticket_id, authorId: item.author_id, eventType: item.event_type,
      message: item.message || '', data: item.data || {}, createdAt: item.created_at
    })),
    attachments: (attachmentsResult.data || []).filter(item => item.ticket_id === ticket.id).map(item => ({
      id: item.id, ticketId: item.ticket_id, uploadedBy: item.uploaded_by, storagePath: item.storage_path,
      fileName: item.file_name, mimeType: item.mime_type, sizeBytes: item.size_bytes, createdAt: item.created_at
    }))
  }));
  const leads = (interestsResult.data || []).map(item => ({
    id: item.id, clientId: item.client_id, propertyId: item.property_id, service: item.service,
    status: item.status, createdAt: item.created_at
  }));
  const financialEntries = (financialEntriesResult.data || []).map(item => ({
    id:item.id, direction:item.direction, nature:item.nature, description:item.description,
    amount:Number(item.amount), status:item.status, occurredOn:item.occurred_on,
    dueDate:item.due_date || null, paidAt:item.paid_at || null, ticketId:item.ticket_id || null,
    propertyId:item.property_id || null, clientId:item.client_id || null, notes:item.notes || '',
    createdBy:item.created_by, createdAt:item.created_at, updatedAt:item.updated_at
  }));
  const inventoryItems = (inventoryItemsResult.data || []).map(mapInventoryItem);
  const inventoryMovements = (inventoryMovementsResult.data || []).map(item => ({
    id:item.id, itemId:item.item_id, type:item.movement_type, quantity:Number(item.quantity),
    unitCost:Number(item.unit_cost || 0), ticketId:item.ticket_id || null, notes:item.notes || '',
    createdBy:item.created_by, createdAt:item.created_at
  }));
  const team = await teamPromise; fail(team.error);
  const projects = await projectsPromise; fail(projects.error);
  const projectDocuments = await projectDocumentsPromise; fail(projectDocuments.error);
  return { session: { userId: session.user.id, remote: true }, clientRecords, portalProjects, users, properties, tickets, leads, financialEntries, inventoryItems, inventoryMovements, serviceInvoices:serviceInvoicesResult.data || [], ...team.data, ...projects.data, ...projectDocuments.data, remote: true };
}

function emptyTeamState() { return { employeeRecords:[], employeeRequests:[], employeeDocuments:[], employeeTimeEntries:[] }; }
function mapEmployeeRecord(row) {
  return { id:row.id,userId:row.user_id || null,fullName:row.full_name,workEmail:row.work_email,
    jobTitle:row.job_title || '',hiredOn:row.hired_on || '',status:row.status,
    scheduleNotes:row.schedule_notes || '',createdAt:row.created_at };
}
function mapEmployeeRequest(row) {
  return { id:row.id,employeeId:row.employee_id,kind:row.kind,requestedOn:row.requested_on,
    message:row.message,status:row.status,adminResponse:row.admin_response || '',createdAt:row.created_at };
}
function mapEmployeeDocument(row) {
  return { id:row.id,employeeId:row.employee_id,title:row.title,kind:row.kind,
    referenceDate:row.reference_date || '',storagePath:row.storage_path,fileName:row.file_name,
    mimeType:row.mime_type,sizeBytes:Number(row.size_bytes),createdAt:row.created_at };
}
function mapEmployeeTimeEntry(row) {
  return { id:row.id,employeeId:row.employee_id,kind:row.kind,recordedAt:row.recorded_at,
    latitude:Number(row.latitude),longitude:Number(row.longitude),accuracyM:Number(row.accuracy_m),
    locationCapturedAt:row.location_captured_at,requestId:row.request_id };
}
async function loadRemoteTeamState(role, userId) {
  let query = supabase.from('employee_records').select('*').order('full_name');
  if (role === 'employee') query = query.eq('user_id',userId);
  const records = await query; fail(records.error);
  const employeeRecords = (records.data || []).map(mapEmployeeRecord);
  const own = employeeRecords.find(record => record.userId === userId);
  if (role === 'employee' && (!own || own.status !== 'active')) return { employeeRecords,employeeRequests:[],employeeDocuments:[],employeeTimeEntries:[] };
  let requests = supabase.from('employee_requests').select('*').order('created_at',{ ascending:false });
  let documents = supabase.from('employee_documents').select('*').order('created_at',{ ascending:false });
  let times = supabase.from('employee_time_entries').select('id,employee_id,kind,recorded_at,latitude,longitude,accuracy_m,location_captured_at,request_id').order('recorded_at',{ ascending:false }).limit(1000);
  if (role === 'employee') { requests = requests.eq('employee_id',own.id); documents = documents.eq('employee_id',own.id); times = times.eq('employee_id',own.id); }
  const [requestRows,documentRows,timeRows] = await Promise.all([requests,documents,times]);
  fail(requestRows.error); fail(documentRows.error); fail(timeRows.error);
  return { employeeRecords,employeeRequests:(requestRows.data || []).map(mapEmployeeRequest),employeeDocuments:(documentRows.data || []).map(mapEmployeeDocument),employeeTimeEntries:(timeRows.data || []).map(mapEmployeeTimeEntry) };
}
async function loadEmployeeRemoteState(session, profile) {
  const team = await loadRemoteTeamState('employee',session.user.id);
  return { session:{ userId:session.user.id,remote:true },remote:true,clientRecords:[],portalProjects:[],
    users:[{ id:profile.id,role:'employee',name:profile.full_name,email:profile.email || session.user.email || '',phone:profile.phone || '',taxId:'' }],
    properties:[],tickets:[],leads:[],financialEntries:[],inventoryItems:[],inventoryMovements:[],serviceInvoices:[],...emptyProjectsState(),...emptyProjectDocumentsState(),...team };
}
async function requireTeamRole(roles) {
  const { data:auth,error:authError } = await supabase.auth.getSession(); fail(authError);
  if (!auth?.session?.user?.id) throw new Error('Entre na sua conta para continuar.');
  const profile = await supabase.from('profiles').select('id,role').eq('id',auth.session.user.id).single(); fail(profile.error);
  if (!roles.includes(profile.data?.role)) throw new Error('Seu perfil não tem acesso a esta ação.');
  return profile.data;
}
function teamText(value, label, maximum, required = false) {
  const text = String(value || '').trim();
  if ((required && !text) || text.length > maximum) throw new Error(`Confira o campo ${label}.`);
  return text;
}
function teamUuid(value) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value))) throw new Error('Cadastro não encontrado.');
  return value;
}
export async function recordRemoteEmployeeTime(draft) {
  const profile = await requireTeamRole(['employee']);
  try {
    if (!draft || !['entry','break_start','break_end','exit'].includes(draft.kind)) throw new Error('Escolha uma marcação válida.');
    if (typeof draft.latitude !== 'number' || !Number.isFinite(draft.latitude) || Math.abs(draft.latitude)>90 ||
      typeof draft.longitude !== 'number' || !Number.isFinite(draft.longitude) || Math.abs(draft.longitude)>180 ||
      typeof draft.accuracyM !== 'number' || !Number.isFinite(draft.accuracyM) || draft.accuracyM<=0 || draft.accuracyM>100000) throw new Error('Não foi possível validar a localização. Tente obter o GPS novamente.');
    teamUuid(draft.requestId);
    if (typeof draft.locationCapturedAt !== 'string' || !Number.isFinite(Date.parse(draft.locationCapturedAt))) throw new Error('Não foi possível validar o horário da localização.');
  } catch (error) { error.definitive = true; throw error; }
  const employee = await supabase.from('employee_records').select('id,status').eq('user_id',profile.id).single(); fail(employee.error);
  if (!employee.data || employee.data.status !== 'active') throw new Error('Seu cadastro está inativo ou não vinculado.');
  // Identity and recording time are resolved in the database. The caller can
  // supply only a kind, one captured position and an idempotency identifier.
  const result = await supabase.rpc('record_employee_time',{
    p_kind:draft.kind,p_latitude:draft.latitude,p_longitude:draft.longitude,
    p_accuracy_m:draft.accuracyM,p_location_captured_at:draft.locationCapturedAt,p_request_id:draft.requestId
  });
  if (result.error) {
    const error = new Error(result.error.message || 'Não foi possível confirmar a batida. Tente novamente.');
    error.definitive = ['42501','22023','23514','23505','P0001','P0002','42883'].includes(result.error.code);
    throw error;
  }
  if (!result.data?.id || !result.data?.recorded_at) throw new Error('Não foi possível confirmar o registro. Reenvie a mesma batida.');
  return mapEmployeeTimeEntry(result.data);
}
export async function saveRemoteEmployee(draft) {
  await requireTeamRole(['admin']);
  const email = teamText(draft.workEmail,'e-mail',254,true).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Informe um e-mail válido.');
  if (!['active','inactive'].includes(draft.status)) throw new Error('Situação inválida.');
  const payload = { full_name:teamText(draft.fullName,'nome',180,true),work_email:email,
    job_title:teamText(draft.jobTitle,'cargo',120) || null,hired_on:draft.hiredOn || null,
    status:draft.status,schedule_notes:teamText(draft.scheduleNotes,'jornada',1000) || null };
  const query = draft.id ? supabase.from('employee_records').update(payload).eq('id',teamUuid(draft.id)) : supabase.from('employee_records').insert(payload);
  const result = await query.select().single(); fail(result.error); return mapEmployeeRecord(result.data);
}
export async function createRemoteEmployeeRequest(draft) {
  const profile = await requireTeamRole(['employee']);
  if (!['time_off','vacation','document'].includes(draft.kind)) throw new Error('Este tipo de solicitação ainda não está disponível.');
  const employee = await supabase.from('employee_records').select('id,status').eq('user_id',profile.id).single(); fail(employee.error);
  if (employee.data.status !== 'active' || employee.data.id !== draft.employeeId) throw new Error('Acesso de funcionário inativo ou não vinculado.');
  const result = await supabase.from('employee_requests').insert({ employee_id:employee.data.id,
    kind:draft.kind,requested_on:draft.requestedOn,message:teamText(draft.message,'mensagem',2000,true) }).select().single();
  fail(result.error); return mapEmployeeRequest(result.data);
}
export async function respondRemoteEmployeeRequest(id,status,adminResponse) {
  await requireTeamRole(['admin']);
  if (!['approved','rejected'].includes(status)) throw new Error('Resposta inválida.');
  const result = await supabase.from('employee_requests').update({ status,admin_response:teamText(adminResponse,'resposta',2000) || null })
    .eq('id',teamUuid(id)).eq('status','pending').select().single();
  fail(result.error); return mapEmployeeRequest(result.data);
}
export async function uploadRemoteEmployeeDocument(employeeId,file,meta) {
  await requireTeamRole(['admin']); teamUuid(employeeId);
  const types = { 'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png' };
  if (!file || !types[file.type] || !file.size || file.size > 10 * 1024 * 1024) throw new Error('Envie um PDF, JPG ou PNG de até 10 MB.');
  if (!['payslip','vacation','epi','other'].includes(meta.kind)) throw new Error('Tipo de documento inválido.');
  const title = teamText(meta.title,'título',180,true);
  const path = `${employeeId}/${crypto.randomUUID()}.${types[file.type]}`;
  const bucket = supabase.storage.from('employee-documents');
  const upload = await bucket.upload(path,file,{ contentType:file.type,upsert:false }); fail(upload.error);
  const inserted = await supabase.from('employee_documents').insert({ employee_id:employeeId,title,kind:meta.kind,
    reference_date:meta.referenceDate || null,storage_path:path,file_name:String(file.name || `documento.${types[file.type]}`).slice(0,180),mime_type:file.type,size_bytes:file.size }).select().single();
  if (inserted.error) { await bucket.remove([path]).catch(() => {}); fail(inserted.error); }
  return mapEmployeeDocument(inserted.data);
}
export async function getRemoteEmployeeDocumentUrl(document) {
  await requireTeamRole(['admin','employee']);
  const row = await supabase.from('employee_documents').select('storage_path').eq('id',teamUuid(document.id)).single(); fail(row.error);
  const path = row.data.storage_path;
  if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|jpg|png)$/i.test(path)) throw new Error('Arquivo inválido.');
  const result = await supabase.storage.from('employee-documents').createSignedUrl(path,120); fail(result.error);
  const url = new URL(result.data.signedUrl);
  if (url.protocol !== 'https:' || url.origin !== 'https://zzwnhvcivdxdaejdufam.supabase.co' || !url.pathname.startsWith('/storage/v1/object/sign/employee-documents/')) throw new Error('Não foi possível abrir o documento com segurança.');
  return url.href;
}

function financialEntryPayload(entry) {
  return {
    direction:entry.direction, nature:entry.nature, description:entry.description,
    amount:entry.amount, status:entry.status, occurred_on:entry.occurredOn,
    due_date:entry.dueDate || null,
    paid_at:entry.status === 'paid' ? (entry.paidAt || new Date().toISOString()) : null,
    ticket_id:entry.ticketId || null, property_id:entry.propertyId || null,
    client_id:entry.clientId || null, notes:entry.notes || null, updated_at:new Date().toISOString()
  };
}

function mapFinancialEntry(item) {
  return {
    id:item.id, direction:item.direction, nature:item.nature, description:item.description,
    amount:Number(item.amount), status:item.status, occurredOn:item.occurred_on,
    dueDate:item.due_date || null, paidAt:item.paid_at || null, ticketId:item.ticket_id || null,
    propertyId:item.property_id || null, clientId:item.client_id || null, notes:item.notes || '',
    createdBy:item.created_by, createdAt:item.created_at, updatedAt:item.updated_at
  };
}

export async function createRemoteFinancialEntry(entry) {
  const { data, error } = await supabase.from('financial_entries').insert(financialEntryPayload(entry)).select().single();
  fail(error);
  return mapFinancialEntry(data);
}

export async function updateRemoteFinancialEntry(entry) {
  const { data, error } = await supabase.from('financial_entries').update(financialEntryPayload(entry)).eq('id', entry.id).select().single();
  fail(error);
  return mapFinancialEntry(data);
}

export async function deleteRemoteFinancialEntry(entryId) {
  const { error } = await supabase.from('financial_entries').delete().eq('id', entryId);
  fail(error);
}

function mapServiceOrder(order, acceptance = null) {
  return {
    id:order.id, ticketId:order.ticket_id, status:order.status, workSummary:order.work_summary,
    technicalNotes:order.technical_notes || '', checklist:order.checklist || [], materials:order.materials || [],
    laborMinutes:order.labor_minutes || 0, warrantyDays:order.warranty_days || 0,
    technicianName:order.technician_name, completedAt:order.completed_at || null,
    createdBy:order.created_by, createdAt:order.created_at, updatedAt:order.updated_at, acceptance
  };
}

export async function saveRemoteServiceOrder(ticketId, order) {
  const payload = {
    ticket_id:ticketId, status:order.status, work_summary:order.workSummary,
    technical_notes:order.technicalNotes || null, checklist:order.checklist || [], materials:order.materials || [],
    labor_minutes:order.laborMinutes || 0, warranty_days:order.warrantyDays || 0,
    technician_name:order.technicianName,
    completed_at:order.status === 'completed' ? (order.completedAt || new Date().toISOString()) : null,
    updated_at:new Date().toISOString()
  };
  const { data, error } = await supabase.from('service_orders').upsert(payload, { onConflict:'ticket_id' }).select().single();
  fail(error);
  return mapServiceOrder(data, order.acceptance || null);
}

export async function acceptRemoteServiceOrder(serviceOrderId, acceptedName) {
  const { data, error } = await supabase.from('service_order_acceptances').insert({
    service_order_id:serviceOrderId, accepted_name:acceptedName.trim()
  }).select().single();
  fail(error);
  return { id:data.id, serviceOrderId:data.service_order_id, acceptedBy:data.accepted_by, acceptedName:data.accepted_name, acceptedAt:data.accepted_at };
}

function mapInventoryItem(item) {
  return { id:item.id, sku:item.sku || '', name:item.name, category:item.category, unit:item.unit,
    quantity:Number(item.quantity), averageCost:Number(item.average_cost), salePrice:Number(item.sale_price),
    minimumQuantity:Number(item.minimum_quantity), active:item.active, createdAt:item.created_at, updatedAt:item.updated_at,
    ncm:item.ncm || '', cest:item.cest || '', gtin:item.gtin || '', manufacturer:item.manufacturer || '',
    supplierProductCode:item.supplier_product_code || '', supplierDocument:item.supplier_document || '', supplierName:item.supplier_name || '',
    lastPurchaseUnitCost:item.last_purchase_unit_cost == null ? null : Number(item.last_purchase_unit_cost),
    lastPurchaseAt:item.last_purchase_at || null, importSource:item.import_source || '',
    purchaseSources:Array.isArray(item.purchase_sources) ? item.purchase_sources : [] };
}

export async function createRemoteInventoryItem(item) {
  const { data, error } = await supabase.from('inventory_items').insert({
    sku:item.sku || null, name:item.name, category:item.category, unit:item.unit,
    sale_price:item.salePrice || 0, minimum_quantity:item.minimumQuantity || 0, active:true
  }).select().single();
  fail(error); return mapInventoryItem(data);
}

export async function updateRemoteInventoryItem(item) {
  const { data, error } = await supabase.from('inventory_items').update({
    sku:item.sku || null, name:item.name, category:item.category, unit:item.unit,
    sale_price:item.salePrice || 0, minimum_quantity:item.minimumQuantity || 0,
    active:item.active, updated_at:new Date().toISOString()
  }).eq('id', item.id).select().single();
  fail(error); return mapInventoryItem(data);
}

export async function createRemoteInventoryMovement(movement) {
  const { data, error } = await supabase.from('inventory_movements').insert({
    item_id:movement.itemId, movement_type:movement.type, quantity:movement.quantity,
    unit_cost:movement.unitCost ?? null, ticket_id:movement.ticketId || null, notes:movement.notes || null
  }).select().single();
  fail(error);
  const { data:item, error:itemError } = await supabase.from('inventory_items').select('*').eq('id', movement.itemId).single();
  fail(itemError);
  return { movement:{ id:data.id, itemId:data.item_id, type:data.movement_type, quantity:Number(data.quantity), unitCost:Number(data.unit_cost || 0), ticketId:data.ticket_id || null, notes:data.notes || '', createdBy:data.created_by, createdAt:data.created_at }, item:mapInventoryItem(item) };
}

export async function createRemoteTicket(ticket) {
  const publicCode = `LD-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
  const { data, error } = await supabase.from('tickets').insert({
    public_code: publicCode, property_id: ticket.propertyId, client_id: ticket.clientId,
    kind: ticket.kind, category: ticket.category, asset_name: ticket.asset,
    priority: priorityToDb[ticket.urgency] || 'normal', description: ticket.description,
    preferred_time: ticket.preferredTime, status: 'new'
  }).select().single();
  fail(error);
  return {
    ...ticket, _dbId: data.id, id: data.public_code, createdAt: data.created_at, attachments: [],
    events: [{ id:`local-${data.id}`, ticketId:data.id, authorId:ticket.clientId, eventType:'created', message:'Solicitação recebida', data:{ status:'new' }, createdAt:data.created_at }]
  };
}

function validateFiles(files) {
  const selected = [...files].filter(file => file?.size);
  if (selected.length > 5) throw new Error('Envie no máximo 5 arquivos por vez.');
  for (const file of selected) {
    if (!/^image\//.test(file.type) && !/^video\//.test(file.type)) throw new Error(`O arquivo ${file.name} não é uma foto ou vídeo.`);
    if (file.size > 26214400) throw new Error(`O arquivo ${file.name} ultrapassa 25 MB.`);
  }
  return selected;
}

export async function uploadRemoteTicketAttachments(ticket, files, onProgress) {
  const selected = validateFiles(files);
  if (!selected.length) return [];
  const { data: userData, error: userError } = await supabase.auth.getUser();
  fail(userError);
  const uploaded = [];
  for (let index = 0; index < selected.length; index += 1) {
    const file = selected[index];
    const safeName = file.name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'arquivo';
    const path = `${ticket._dbId}/${userData.user.id}/${crypto.randomUUID()}-${safeName}`;
    onProgress?.(index + 1, selected.length, file.name);
    const { error: uploadError } = await supabase.storage.from('ticket-attachments').upload(path, file, { contentType:file.type, upsert:false });
    fail(uploadError);
    const { data, error } = await supabase.from('ticket_attachments').insert({
      ticket_id: ticket._dbId, uploaded_by: userData.user.id, storage_path: path,
      file_name: file.name, mime_type: file.type, size_bytes: file.size
    }).select().single();
    if (error) {
      await supabase.storage.from('ticket-attachments').remove([path]);
      fail(error);
    }
    uploaded.push({
      id:data.id, ticketId:data.ticket_id, uploadedBy:data.uploaded_by, storagePath:data.storage_path,
      fileName:data.file_name, mimeType:data.mime_type, sizeBytes:data.size_bytes, createdAt:data.created_at
    });
  }
  return uploaded;
}

export async function getRemoteAttachmentUrl(storagePath) {
  const { data, error } = await supabase.storage.from('ticket-attachments').createSignedUrl(storagePath, 300);
  fail(error);
  return data.signedUrl;
}

export async function createRemoteTicketEvent(ticket, message, eventType = 'note') {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  fail(userError);
  const { data, error } = await supabase.from('ticket_events').insert({
    ticket_id: ticket._dbId, author_id: userData.user.id, event_type: eventType, message: message.trim()
  }).select().single();
  fail(error);
  return { id:data.id, ticketId:data.ticket_id, authorId:data.author_id, eventType:data.event_type, message:data.message || '', data:data.data || {}, createdAt:data.created_at };
}

export async function createRemoteInterest(interest) {
  const { data, error } = await supabase.from('service_interests').insert({
    property_id: interest.propertyId, client_id: interest.clientId, service: interest.service
  }).select().single();
  fail(error);
  return { ...interest, id: data.id, createdAt: data.created_at };
}

export async function createRemoteProperty(property) {
  const { data, error } = await supabase.from('properties').insert({
    owner_id: property.ownerId, name: property.name, address: property.address,
    partner_name: property.partner, delivered_at: property.deliveredAt
  }).select().single();
  fail(error);
  return { ...property, id: data.id, access: [{ userId: property.ownerId, accessLevel: 'owner' }], memberIds: [property.ownerId] };
}

export async function addRemotePropertyAccess(propertyId, userId, accessLevel = 'resident') {
  const { error } = await supabase.from('property_access').upsert({
    property_id: propertyId, user_id: userId, access_level: accessLevel
  }, { onConflict: 'property_id,user_id' });
  fail(error);
}

export async function removeRemotePropertyAccess(propertyId, userId) {
  const { error } = await supabase.from('property_access').delete().eq('property_id', propertyId).eq('user_id', userId);
  fail(error);
}

export async function createRemoteEquipment(propertyId, equipment) {
  const { data, error } = await supabase.from('equipment').insert({
    property_id: propertyId, system: equipment.system, name: equipment.name,
    brand: equipment.brand || null, model: equipment.model || null,
    serial_number: equipment.serialNumber || null, location: equipment.location || null,
    circuit: equipment.circuit || null, status: equipment.status,
    installed_at: equipment.installedAt || null, warranty_until: equipment.warrantyUntil || null
  }).select().single();
  fail(error);
  return { ...equipment, id: data.id };
}

export async function updateRemoteEquipment(equipment) {
  const { error } = await supabase.from('equipment').update({
    system: equipment.system, name: equipment.name, brand: equipment.brand || null,
    model: equipment.model || null, serial_number: equipment.serialNumber || null,
    location: equipment.location || null, circuit: equipment.circuit || null,
    status: equipment.status, installed_at: equipment.installedAt || null,
    warranty_until: equipment.warrantyUntil || null
  }).eq('id', equipment.id);
  fail(error);
}

export async function deleteRemoteEquipment(equipmentId) {
  const { error } = await supabase.from('equipment').delete().eq('id', equipmentId);
  fail(error);
}

export async function updateRemoteTicket(ticket) {
  const { error } = await supabase.from('tickets').update({
    status: statusToDb[ticket.status] || 'triage', technician_name: ticket.technician || null,
    scheduled_at: ticket.scheduledAt || null, appointment_status: ticket.appointmentStatus || null,
    requested_reschedule_at: ticket.requestedRescheduleAt || null
  }).eq('id', ticket._dbId);
  fail(error);
}

export async function respondRemoteAppointment(ticketId, response, requestedAt = null) {
  const { error } = await supabase.rpc('respond_ticket_appointment', {
    p_ticket_id: ticketId, p_response: response, p_requested_at: requestedAt
  });
  fail(error);
}

export async function softDeleteRemoteTicket(ticketId) {
  const { error } = await supabase.rpc('soft_delete_ticket', { p_ticket_id: ticketId });
  fail(error);
}

export async function saveRemoteQuote(ticketId, quote) {
  const { data: quoteId, error } = await supabase.rpc('save_ticket_quote', {
    p_ticket_id: ticketId, p_items: quote.items, p_discount: quote.discount || 0,
    p_valid_until: quote.validUntil || null, p_notes: quote.notes || null, p_send: quote.send !== false
  });
  fail(error);
  const [quoteResult, itemsResult] = await Promise.all([
    supabase.from('ticket_quotes').select('*').eq('id', quoteId).single(),
    supabase.from('ticket_quote_items').select('*').eq('quote_id', quoteId).order('sort_order')
  ]);
  fail(quoteResult.error); fail(itemsResult.error);
  const saved = quoteResult.data;
  return {
    id:saved.id, ticketId:saved.ticket_id, version:saved.version, status:saved.status,
    subtotal:Number(saved.subtotal), discount:Number(saved.discount), total:Number(saved.total),
    validUntil:saved.valid_until || null, notes:saved.notes || '', createdBy:saved.created_by,
    sentAt:saved.sent_at || null, respondedAt:saved.responded_at || null,
    responseNote:saved.response_note || '', createdAt:saved.created_at,
    items:(itemsResult.data || []).map(item => ({
      id:item.id, itemType:item.item_type, description:item.description, quantity:Number(item.quantity),
      unit:item.unit, unitPrice:Number(item.unit_price), sortOrder:item.sort_order
    }))
  };
}

export async function respondRemoteQuote(quoteId, response, note = null) {
  const { error } = await supabase.rpc('respond_ticket_quote', {
    p_quote_id: quoteId, p_response: response, p_note: note
  });
  fail(error);
}

export async function createRemotePixPayment(quoteId) {
  const { data, error } = await supabase.functions.invoke('create-pix-payment', { body:{ quote_id:quoteId } });
  if (error) {
    let message = error.message;
    try { message = (await error.context?.json())?.error || message; } catch {}
    throw new Error(message || 'Não foi possível gerar a cobrança Pix.');
  }
  if (data?.error) throw new Error(data.error);
  if (!data?.payment) throw new Error('Não foi possível gerar a cobrança Pix.');
  return data.payment;
}

export async function requestRemoteEquipmentRestart(equipmentId) {
  const { data, error } = await supabase.functions.invoke('control-equipment', {
    body:{ equipment_id:equipmentId, action:'reboot' }
  });
  if (error) {
    let message = error.message;
    try { message = (await error.context?.json())?.error || message; } catch {}
    throw new Error(message || 'Não foi possível enviar o comando.');
  }
  if (data?.error) throw new Error(data.error);
  if (!data?.action) throw new Error('O comando não foi confirmado pelo servidor.');
  return { action:{
    id:data.action.id, action:data.action.action, status:data.action.status,
    providerStatus:data.action.provider_status, message:data.action.message || '',
    requestedBy:data.action.requested_by, createdAt:data.action.created_at,
    completedAt:data.action.completed_at || null
  }, clientRebootAvailable:data.client_reboot_available };
}

export async function releaseRemoteClientRestart(equipmentId) {
  const { data, error } = await supabase.functions.invoke('control-equipment', {
    body:{ equipment_id:equipmentId, action:'release_client_reboot' }
  });
  if (error) {
    let message = error.message;
    try { message = (await error.context?.json())?.error || message; } catch {}
    throw new Error(message || 'Não foi possível liberar um novo reinício.');
  }
  if (data?.error) throw new Error(data.error);
  if (!data?.permission) throw new Error('A liberação não foi confirmada pelo servidor.');
  return {
    clientRebootAvailable:data.permission.client_reboot_available,
    updatedAt:data.permission.updated_at,
    lastReleasedAt:data.permission.last_released_at
  };
}

export async function updateRemoteProfile(profile) {
  const { error } = await supabase.from('profiles').update({
    full_name: profile.name,
    phone: profile.phone,
    cpf_cnpj: String(profile.taxId || '').replace(/\D/g, '') || null
  }).eq('id', profile.id);
  fail(error);
}

export async function updateRemoteProperty(property) {
  const { error } = await supabase.from('properties').update({
    owner_id: property.ownerId, name: property.name, address: property.address,
    partner_name: property.partner, delivered_at: property.deliveredAt
  }).eq('id', property.id);
  fail(error);
}
