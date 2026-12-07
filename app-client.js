import { clientDirectory, saveClientRecord, sendClientInvitation } from './client-records.js?v=50';
import { renderFiscalPanel, bindFiscalPanel, renderClientInvoices } from './fiscal.js?v=55';
import { supabase } from './supabase.js?v=47';
import { renderTeamPanel, bindTeamPanel, renderEmployeePanel, bindEmployeePanel } from './team.js?v=47';
import { renderProjectsPanel, bindProjectsPanel, selectedWorkProject, selectWorkProject, entryForm, removeEntryForm, removeWorkRecordForm } from './projects.js?v=61';
import { renderProjectDocumentsPanel, bindProjectDocumentsPanel, renderBankStatementsPanel, companyBankScope, renderPurchaseItems } from './project-documents.js?v=63';
import { renderAISettings, bindAISettings } from './ai-settings.js?v=57';
import { getAIConfiguration, saveAIKey, testAIConnection, disableAIConnection } from './ai-settings-data.js?v=49';
import { emptyProjectDocumentsState, uploadRemoteProjectDocument, getRemoteProjectDocumentUrl,
  getRemoteProjectDocumentFile, parseProjectDocument, saveRemoteProjectDocumentAnalysis,
  getProjectAIStatus, analyzeRemoteProjectDocument, archiveRemoteProjectDocument, trashRemoteWorkDocument,
  reviewRemoteProjectDocument, saveRemoteProjectEstimate, reconcileRemoteWorkDocument, commitRemoteBankSelection, purgeRemoteWorkDocument, applyRemoteSupplierInvoice, settleRemoteSupplierInvoice } from './project-documents-data.js?v=62';
import { emptyProjectsState, saveRemoteWorkProject, updateRemoteWorkProjectContract, saveRemoteWorkStage, linkRemoteWorkTicket,
  unlinkRemoteWorkTicket, saveRemoteWorkEntry, saveRemoteWorkHours, saveRemoteMaterialFund, removeRemoteLedgerItem, removeRemoteWorkRecord } from './projects-data.js?v=61';
import {
  loadRemoteState, createRemoteTicket, createRemoteInterest, createRemoteProperty,
  updateRemoteTicket, updateRemoteProfile, updateRemoteProperty,
  addRemotePropertyAccess, removeRemotePropertyAccess, createRemoteEquipment,
  updateRemoteEquipment, deleteRemoteEquipment, uploadRemoteTicketAttachments,
  getRemoteAttachmentUrl, createRemoteTicketEvent, softDeleteRemoteTicket,
  respondRemoteAppointment, saveRemoteQuote, respondRemoteQuote, createRemotePixPayment,
  createRemoteFinancialEntry, updateRemoteFinancialEntry, deleteRemoteFinancialEntry,
  saveRemoteServiceOrder, acceptRemoteServiceOrder, createRemoteInventoryItem,
  updateRemoteInventoryItem, createRemoteInventoryMovement, requestRemoteEquipmentRestart,
  releaseRemoteClientRestart, saveRemoteEmployee, createRemoteEmployeeRequest,
  respondRemoteEmployeeRequest, uploadRemoteEmployeeDocument, getRemoteEmployeeDocumentUrl, recordRemoteEmployeeTime
} from './remote-data.js?v=62';
import {
  pushStatus, enablePush, disablePush, detachPushSubscription,
  syncPushSubscription, notifyTicket
} from './push-notifications.js?v=47';

const STORAGE_KEY = 'luxdomus-assist-v1';
const employeeAccessMode = new URLSearchParams(location.search).get('acesso') === 'funcionario';

const seed = {
  session: null,
  users: [
    { id: 'u-client-1', role: 'client', name: 'Alessandra', email: 'cliente@luxdomus.com.br', phone: '(48) 99999-0001', taxId:'' },
    { id: 'u-admin-1', role: 'admin', name: 'Marcelo', email: 'equipe@luxdomus.com.br', phone: '(48) 98817-0682', taxId:'' }
  ],
  properties: [
    {
      id: 'prop-1', ownerId: 'u-client-1', memberIds: ['u-client-1'], access: [{ userId:'u-client-1', accessLevel:'owner' }], name: 'Casa Itapema', address: 'Itapema, SC', partner: 'Indicação parceira', deliveredAt: '2026-08-30',
      equipment: [
        { id: 'eq-1', system: 'Automação', name: 'Home Assistant', location: 'Rack técnico', status: 'Monitorável', installedAt: '2026-08-14' },
        { id: 'eq-2', system: 'Rede', name: '3 roteadores mesh RW6181', location: 'Térreo, superior e subsolo', status: 'Cadastrado', installedAt: '2026-08-10' },
        { id: 'eq-3', system: 'Segurança', name: 'NVR + câmeras Intelbras', location: 'Acessos e garagem', status: 'Garantia ativa', installedAt: '2026-08-18' },
        { id: 'eq-4', system: 'Cortinas', name: '6 cortinas automatizadas', location: 'Quartos e áreas sociais', status: 'Cadastrado', installedAt: '2026-08-17' },
        { id: 'eq-5', system: 'Elétrica', name: 'Quadros e circuitos', location: '3 pavimentos', status: 'Projeto disponível', installedAt: '2026-08-05' },
        { id: 'eq-6', system: 'Interfonia', name: 'Vídeo porteiro', location: 'Garagem e entrada', status: 'Cadastrado', installedAt: '2026-08-19' }
      ],
      documents: [
        { id: 'doc-1', name: 'Diagrama do quadro elétrico', type: 'Projeto', updatedAt: '2026-08-30' },
        { id: 'doc-2', name: 'Relação de equipamentos', type: 'Inventário', updatedAt: '2026-08-30' },
        { id: 'doc-3', name: 'Manual do imóvel', type: 'Manual', updatedAt: '2026-08-30' }
      ]
    }
  ],
  tickets: [
    { id: 'LD-2026-0138', propertyId: 'prop-1', clientId: 'u-client-1', kind: 'Problema ou manutenção', category: 'Segurança', asset: 'Câmera da garagem', urgency: 'Alta', description: 'Câmera da garagem sem imagem.', preferredTime: 'Hoje após as 16h', status: 'Visita agendada', createdAt: '2026-09-01T10:30:00Z', technician: 'Marcelo' }
  ],
  leads: [],
  financialEntries: [], inventoryItems: [], inventoryMovements: []
};

const state = loadState();
state.clientRecords ||= [];
state.portalProjects ||= [];
state.serviceInvoices ||= [];
state.financialEntries ||= [];
state.inventoryItems ||= [];
state.inventoryMovements ||= [];
state.employeeRecords ||= [];
state.employeeRequests ||= [];
state.employeeDocuments ||= [];
state.employeeTimeEntries ||= [];
for (const [key, fallback] of Object.entries(emptyProjectsState())) state[key] ||= fallback;
for (const [key, fallback] of Object.entries(emptyProjectDocumentsState())) state[key] ||= fallback;
const app = document.querySelector('#app');
let activeScreen = { role:null, userId:null, view:null };
let shellUiController = null;
let realtimeChannel = null;
let realtimeSession = null;
let realtimeTimer = null;
let realtimeRefreshing = false;
let financeScope = 'general';
let financeMonthFilter = localDateInput().slice(0,7);

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function loadState() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return stored && stored.users && stored.properties && stored.tickets ? stored : clone(seed);
  } catch { return clone(seed); }
}
function saveState() { if (!state.remote) localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
function esc(value = '') {
  return String(value).replace(/[&<>'"]/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' })[char]);
}
function taxDigits(value = '') { return String(value).replace(/\D/g, ''); }
function validTaxId(value) {
  const number = taxDigits(value);
  if (![11, 14].includes(number.length) || /^(\d)\1+$/.test(number)) return false;
  const digit = (base, weights) => {
    const sum = weights.reduce((total, weight, index) => total + Number(base[index]) * weight, 0);
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };
  if (number.length === 11) {
    const first = digit(number, [10,9,8,7,6,5,4,3,2]);
    const second = digit(`${number.slice(0,9)}${first}`, [11,10,9,8,7,6,5,4,3,2]);
    return number.endsWith(`${first}${second}`);
  }
  const first = digit(number, [5,4,3,2,9,8,7,6,5,4,3,2]);
  const second = digit(`${number.slice(0,12)}${first}`, [6,5,4,3,2,9,8,7,6,5,4,3,2]);
  return number.endsWith(`${first}${second}`);
}
function formatTaxId(value) {
  const number = taxDigits(value);
  if (number.length === 11) return number.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (number.length === 14) return number.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return number;
}
function formatDate(value) {
  if (!value) return 'Não informado';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Não informado';
  return new Intl.DateTimeFormat('pt-BR', { day:'2-digit', month:'short', year:'numeric' }).format(date);
}
function formatDateTime(value) {
  if (!value) return 'Não informado';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Não informado';
  return new Intl.DateTimeFormat('pt-BR', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' }).format(date);
}
function formatMoney(value) {
  return new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' }).format(Number(value) || 0);
}
function localDateInput(value = new Date()) {
  const date = new Date(value); const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0,10);
}
function localTimeInput(value) {
  if (!value) return '';
  const date = new Date(value);
  return `${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`;
}
function visitValue(date, time) { return new Date(`${date}T${time}:00`).toISOString(); }
function visitText(value) {
  if (!value || value === 'A combinar') return 'A combinar';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : formatDateTime(parsed);
}
const appointmentLabels = { pending:'Aguardando confirmação', confirmed:'Confirmada', reschedule_requested:'Novo horário solicitado' };
const quoteStatusLabels = { draft:'Rascunho', sent:'Aguardando aprovação', approved:'Aprovado', revision_requested:'Revisão solicitada', cancelled:'Cancelado' };
const paymentStatusLabels = { pending:'Aguardando pagamento', confirmed:'Pagamento confirmado', received:'Pagamento recebido', overdue:'Pagamento vencido', refunded:'Pagamento estornado', cancelled:'Pagamento cancelado', failed:'Falha ao gerar cobrança' };
const timelineStatus = {
  new:'Aguardando triagem', triage:'Aguardando triagem', contacted:'Contato realizado', scheduled:'Visita agendada',
  quoted:'Orçamento enviado', in_progress:'Em atendimento', completed:'Concluído', cancelled:'Cancelado'
};
function eventText(event) {
  if (event.eventType === 'status_changed') return `Status atualizado para ${timelineStatus[event.data?.to] || event.data?.to || 'nova etapa'}`;
  if (event.eventType === 'attachment_added') return `Arquivo anexado: ${event.data?.file_name || 'anexo'}`;
  return event.message || (event.eventType === 'created' ? 'Solicitação recebida' : 'Atualização registrada');
}
function renderTicketTimeline(ticket) {
  const events = [...(ticket.events || [])].sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt));
  return `<section class="ticket-history"><h3>Histórico da ocorrência</h3><div class="timeline">${events.length ? events.map(event => `<article class="timeline-item"><span class="timeline-dot"></span><div><strong>${esc(eventText(event))}</strong><small>${formatDateTime(event.createdAt)} • ${esc(state.users.find(item => item.id === event.authorId)?.name || 'Equipe LuxDomus')}</small></div></article>`).join('') : '<div class="empty">O histórico aparecerá aqui.</div>'}</div></section>`;
}
function renderTicketAttachments(ticket) {
  const attachments = ticket.attachments || [];
  return `<section class="ticket-files"><h3>Anexos</h3>${attachments.length ? `<div class="attachment-list">${attachments.map(item => `<button class="attachment-button" type="button" data-attachment-path="${esc(item.storagePath)}"><span>${icon(item.mimeType?.startsWith('video/') ? 'camera' : 'file')}</span><span><strong>${esc(item.fileName)}</strong><small>${Math.max(1, Math.round((item.sizeBytes || 0) / 1024))} KB</small></span>${icon('arrow')}</button>`).join('')}</div>` : '<div class="empty">Nenhuma foto ou vídeo anexado.</div>'}</section>`;
}
function renderClientAppointment(ticket) {
  if (!ticket.scheduledAt) return `<section class="appointment-card preference"><div>${icon('calendar')}<div><span>Preferência informada</span><strong>${esc(visitText(ticket.preferredTime))}</strong></div></div></section>`;
  const label = appointmentLabels[ticket.appointmentStatus] || 'Aguardando confirmação';
  return `<section class="appointment-card"><div>${icon('calendar')}<div><span>Visita técnica</span><strong>${esc(visitText(ticket.scheduledAt))}</strong><small>${esc(label)}</small></div></div>${ticket.appointmentStatus === 'pending' ? '<div class="appointment-actions"><button class="button primary" type="button" data-confirm-visit>Confirmar horário</button><button class="button secondary" type="button" data-request-reschedule>Solicitar outra data</button></div>' : ''}${ticket.appointmentStatus === 'reschedule_requested' && ticket.requestedRescheduleAt ? `<p>Nova preferência: <strong>${esc(visitText(ticket.requestedRescheduleAt))}</strong></p>` : ''}</section>`;
}
function latestQuote(ticket) { return [...(ticket.quotes || [])].sort((a,b) => b.version - a.version)[0] || null; }
function quoteItemsTable(quote) {
  return `<div class="quote-items">${quote.items.map(item => `<div><span>${esc(item.description)}<small>${item.quantity} ${esc(item.unit)} × ${formatMoney(item.unitPrice)}</small></span><strong>${formatMoney(item.quantity * item.unitPrice)}</strong></div>`).join('')}</div>`;
}
function pixImageSource(value) {
  if (!value) return '';
  return String(value).startsWith('data:image/') ? String(value) : `data:image/png;base64,${value}`;
}
function isSandboxPayment(payment) {
  return String(payment?.invoiceUrl || '').includes('sandbox.asaas.com');
}
async function copyPixCode(field) {
  const code = field?.value?.trim() || '';
  if (!code) throw new Error('Código Pix indisponível.');
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(code);
      return;
    } catch {}
  }
  const helper = document.createElement('textarea');
  helper.value = code;
  helper.setAttribute('aria-hidden', 'true');
  helper.style.cssText = 'position:fixed;inset:0 auto auto 0;width:1px;height:1px;opacity:0;pointer-events:none';
  document.body.appendChild(helper);
  helper.focus();
  helper.select();
  helper.setSelectionRange(0, code.length);
  const copied = document.execCommand('copy');
  helper.remove();
  if (!copied) throw new Error('A cópia automática não foi permitida.');
}
function renderClientPayment(quote, canPay) {
  if (quote.status !== 'approved') return '';
  const payment = quote.payment;
  if (!payment) return canPay ? `<section class="payment-card payment-start"><div><span class="eyebrow">Pagamento seguro</span><h3>Pague com Pix</h3><p>O QR Code será gerado pelo Asaas e a confirmação acontecerá automaticamente.</p></div><button class="button gold" type="button" data-create-pix>Pagar agora</button></section>` : '';
  if (['received','confirmed'].includes(payment.status)) return `<section class="payment-card payment-paid"><div class="payment-paid-icon">${icon('check')}</div><div><span>Pagamento confirmado</span><strong>${formatMoney(payment.amount)}</strong><small>${payment.paidAt ? formatDateTime(payment.paidAt) : 'Confirmação recebida pelo Asaas'}</small></div>${payment.receiptUrl ? `<a class="button secondary" href="${esc(payment.receiptUrl)}" target="_blank" rel="noopener">Ver comprovante</a>` : ''}</section>`;
  if (payment.status === 'refunded') return `<section class="payment-card"><div><span class="eyebrow">Pagamento</span><h3>Valor estornado</h3><p>Consulte o histórico ou fale com a LuxDomus para mais informações.</p></div></section>`;
  if (payment.status === 'cancelled') return `<section class="payment-card"><div><span class="eyebrow">Pagamento</span><h3>Cobrança cancelada</h3><p>Solicite uma nova cobrança à LuxDomus.</p></div></section>`;
  if (payment.status === 'failed') return canPay ? `<section class="payment-card"><div><span class="eyebrow">Pagamento</span><h3>Não foi possível gerar o Pix</h3><p>Tente novamente ou fale com a LuxDomus.</p></div><button class="button gold" type="button" data-create-pix>Tentar novamente</button></section>` : '';
  const sandbox = isSandboxPayment(payment);
  return `<section class="payment-card"><div class="section-head"><div><span class="eyebrow">Pix via Asaas</span><h3>${esc(paymentStatusLabels[payment.status] || payment.status)}</h3></div><span class="status">${formatMoney(payment.amount)}</span></div>${sandbox ? '<div class="sandbox-payment-notice"><strong>Pagamento de teste</strong><span>Este Pix foi criado no Asaas Sandbox e não é aceito por aplicativos bancários reais. Para simular o recebimento, abra a cobrança no Asaas e use “Confirmar pagamento”.</span></div>' : ''}<div class="pix-layout">${payment.qrCodeBase64 ? `<img class="pix-qr" src="${pixImageSource(payment.qrCodeBase64)}" alt="QR Code Pix para pagamento">` : ''}<div class="pix-info"><p>${sandbox ? 'Use os dados abaixo apenas para validar a integração do aplicativo.' : 'Escaneie o QR Code com o aplicativo do seu banco ou use o Pix copia e cola.'}</p>${payment.pixCopyPaste ? `<label>Pix copia e cola<textarea readonly rows="3" data-pix-code>${esc(payment.pixCopyPaste)}</textarea></label><button class="button primary" type="button" data-copy-pix>Copiar código Pix</button>` : ''}<small>Vencimento: ${formatDate(`${payment.dueDate}T12:00:00`)}</small>${payment.invoiceUrl ? `<a href="${esc(payment.invoiceUrl)}" target="_blank" rel="noopener">${sandbox ? 'Abrir no Asaas Sandbox' : 'Abrir cobrança no Asaas'}</a>` : ''}</div></div></section>`;
}
function renderClientQuote(ticket, canRespond) {
  const quote = latestQuote(ticket);
  if (!quote || quote.status === 'draft') return '';
  const actions = canRespond && ['sent','revision_requested'].includes(quote.status)
    ? '<div class="quote-actions"><button class="button primary" type="button" data-approve-quote>Aprovar orçamento</button><button class="button secondary" type="button" data-review-quote>Solicitar revisão</button></div>' : '';
  return `<section class="quote-card"><div class="section-head"><div><span class="eyebrow">Orçamento ${quote.version}</span><h3>${esc(quoteStatusLabels[quote.status] || quote.status)}</h3></div><span class="status ${quote.status === 'approved' ? 'done' : ''}">${formatMoney(quote.total)}</span></div>${quoteItemsTable(quote)}<div class="quote-summary"><div><span>Subtotal</span><strong>${formatMoney(quote.subtotal)}</strong></div>${quote.discount ? `<div><span>Desconto</span><strong>− ${formatMoney(quote.discount)}</strong></div>` : ''}<div class="quote-total"><span>Total</span><strong>${formatMoney(quote.total)}</strong></div></div>${quote.validUntil ? `<p>Válido até <strong>${formatDate(`${quote.validUntil}T12:00:00`)}</strong></p>` : ''}${quote.notes ? `<p>${esc(quote.notes)}</p>` : ''}${quote.responseNote ? `<div class="quote-response"><strong>Observação do cliente</strong><p>${esc(quote.responseNote)}</p></div>` : ''}${actions}${renderClientPayment(quote, canRespond)}</section>`;
}
function renderAdminQuote(ticket) {
  const quote = latestQuote(ticket);
  const payment = quote?.payment;
  return `<section class="quote-admin"><div class="section-head"><div><h3>Orçamento</h3><p>${quote ? `Versão ${quote.version} • ${esc(quoteStatusLabels[quote.status] || quote.status)}` : 'Monte os itens e envie para aprovação do cliente.'}</p></div><button class="button gold" type="button" data-create-quote>${quote ? 'Nova versão' : 'Criar orçamento'}</button></div>${quote ? `<div class="quote-preview">${quoteItemsTable(quote)}<div class="quote-summary"><div><span>Subtotal</span><strong>${formatMoney(quote.subtotal)}</strong></div>${quote.discount ? `<div><span>Desconto</span><strong>− ${formatMoney(quote.discount)}</strong></div>` : ''}<div class="quote-total"><span>Total</span><strong>${formatMoney(quote.total)}</strong></div></div>${payment ? `<div class="admin-payment-status"><span>Pagamento</span><strong>${esc(paymentStatusLabels[payment.status] || payment.status)} • ${formatMoney(payment.amount)}</strong>${payment.paidAt ? `<small>${formatDateTime(payment.paidAt)}</small>` : ''}</div>` : ''}${quote.responseNote ? `<div class="quote-response"><strong>Solicitação do cliente</strong><p>${esc(quote.responseNote)}</p></div>` : ''}</div>` : ''}</section>`;
}
function serviceOrderMaterials(order) {
  if (!order.materials?.length) return '';
  return `<div class="service-order-materials"><strong>Materiais utilizados</strong>${order.materials.map(item => `<div><span>${esc(item.description)}</span><small>${esc(item.quantity)} ${esc(item.unit)}</small></div>`).join('')}</div>`;
}
function serviceOrderDetails(order) {
  const hours = order.laborMinutes ? `${Math.floor(order.laborMinutes / 60)}h${order.laborMinutes % 60 ? ` ${order.laborMinutes % 60}min` : ''}` : 'Não informado';
  return `<div class="service-order-details"><p>${esc(order.workSummary)}</p>${order.checklist?.length ? `<div class="service-order-checklist">${order.checklist.map(item => `<span>${icon('check')} ${esc(item.label || item)}</span>`).join('')}</div>` : ''}${serviceOrderMaterials(order)}${order.technicalNotes ? `<div class="service-order-notes"><strong>Observações técnicas</strong><p>${esc(order.technicalNotes)}</p></div>` : ''}<dl><div><dt>Técnico</dt><dd>${esc(order.technicianName)}</dd></div><div><dt>Tempo de trabalho</dt><dd>${esc(hours)}</dd></div><div><dt>Garantia do serviço</dt><dd>${order.warrantyDays ? `${order.warrantyDays} dias` : 'Não informada'}</dd></div></dl></div>`;
}
function renderAdminServiceOrder(ticket) {
  const order = ticket.serviceOrder;
  if (!order) return `<section class="service-order-card"><div class="section-head"><div><span class="eyebrow">Pós-atendimento</span><h3>Ordem de serviço</h3><p>Registre a execução, os materiais e a garantia.</p></div><button class="button gold" type="button" data-edit-service-order>Criar ordem</button></div></section>`;
  const accepted = order.acceptance;
  return `<section class="service-order-card"><div class="section-head"><div><span class="eyebrow">Ordem de serviço</span><h3>${order.status === 'completed' ? 'Serviço concluído' : 'Rascunho em andamento'}</h3><p>${order.completedAt ? formatDateTime(order.completedAt) : 'Ainda não enviada ao cliente'}</p></div>${accepted ? '<span class="status done">Aceita pelo cliente</span>' : `<button class="button gold" type="button" data-edit-service-order>${order.status === 'completed' ? 'Revisar' : 'Continuar'}</button>`}</div>${serviceOrderDetails(order)}${accepted ? `<div class="service-order-acceptance">${icon('check')}<div><strong>Aceite registrado por ${esc(accepted.acceptedName)}</strong><small>${formatDateTime(accepted.acceptedAt)}</small></div></div>` : order.status === 'completed' ? '<div class="service-order-waiting">Aguardando o aceite do cliente.</div>' : ''}</section>`;
}
function renderClientServiceOrder(ticket, canAccept) {
  const order = ticket.serviceOrder;
  if (!order || order.status !== 'completed') return '';
  const accepted = order.acceptance;
  return `<section class="service-order-card client"><div class="section-head"><div><span class="eyebrow">Ordem de serviço</span><h3>Relatório do atendimento</h3><p>Concluído em ${formatDateTime(order.completedAt)}</p></div><span class="status ${accepted ? 'done' : ''}">${accepted ? 'Aceito' : 'Aguardando aceite'}</span></div>${serviceOrderDetails(order)}${accepted ? `<div class="service-order-acceptance">${icon('check')}<div><strong>Serviço aceito por ${esc(accepted.acceptedName)}</strong><small>${formatDateTime(accepted.acceptedAt)}</small></div></div>` : canAccept ? '<button class="button primary full" type="button" data-accept-service-order>Confirmar serviço executado</button>' : '<div class="service-order-waiting">O solicitante do chamado fará o aceite.</div>'}</section>`;
}
function attachmentEvent(attachment, authorId) {
  return { id:`local-attachment-${attachment.id}`, ticketId:attachment.ticketId, authorId, eventType:'attachment_added', message:'Arquivo anexado', data:{ file_name:attachment.fileName }, createdAt:attachment.createdAt };
}
function bindAttachmentLinks(root = document) {
  root.querySelectorAll('[data-attachment-path]').forEach(button => button.addEventListener('click', async () => {
    const original = button.innerHTML;
    const preview = window.open('about:blank', '_blank');
    if (preview) preview.opener = null;
    button.disabled = true;
    try {
      const url = await getRemoteAttachmentUrl(button.dataset.attachmentPath);
      if (preview) preview.location.href = url; else location.href = url;
    } catch (error) { preview?.close(); alert(error.message); }
    finally { button.disabled = false; button.innerHTML = original; }
  }));
}
function icon(name) {
  const paths = {
    home:'<path d="m3 11 9-8 9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    house:'<path d="m3 11 9-8 9 8v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M9 21v-7h6v7"/>',
    spark:'<path d="m12 3-1.5 4.5L6 9l4.5 1.5L12 15l1.5-4.5L18 9l-4.5-1.5z"/><path d="m5 15-.7 2.3L2 18l2.3.7L5 21l.7-2.3L8 18l-2.3-.7z"/>',
    dashboard:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    logout:'<path d="M10 17l5-5-5-5M15 12H3"/><path d="M15 3h5a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-5"/>',
    calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/>',
    wifi:'<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 20h.01"/>',
    bolt:'<path d="m13 2-9 12h8l-1 8 9-12h-8z"/>',
    camera:'<path d="M14.5 4 16 7h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h3l1.5-3z"/><circle cx="12" cy="13" r="3"/>',
    file:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
    products:'<path d="M3 5h18v14H3zM3 10h18M8 5v14"/><path d="M12 14h5M12 17h3"/>',
    stock:'<path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/><path d="m7.5 5 9 4"/>',
    arrow:'<path d="M5 12h14M13 6l6 6-6 6"/>',
    user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    wallet:'<path d="M4 6h15a2 2 0 0 1 2 2v11H4a2 2 0 0 1-2-2V6a3 3 0 0 1 3-3h13"/><path d="M16 12h5M17 12h.01"/>',
    bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
    power:'<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/>'
  };
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.home}</svg>`;
}

function render() {
  if (!state.session) return renderLogin();
  const user = state.users.find(item => item.id === state.session.userId);
  if (!user) { state.session = null; return renderLogin(); }
  if (user.role === 'employee') return renderEmployee(user);
  return user.role === 'admin' ? renderAdmin(user) : renderClient(user);
}

function renderLogin() {
  shellUiController?.abort();
  app.innerHTML = `
    <main class="login-page">
      <section class="login-brand">
        <img src="/assets/luxdomus-ld.png" alt="Logo LuxDomus">
        <div><img class="wordmark" src="/assets/luxdomus-wordmark.png" alt="LuxDomus"><strong>Assist</strong></div>
        <h1>${employeeAccessMode ? 'Seu espaço na equipe LuxDomus.' : 'Toda a tecnologia e assistência do seu imóvel em um só lugar.'}</h1>
        <p>${employeeAccessMode ? 'Seus documentos, solicitações e informações de trabalho em um acesso individual.' : 'Passaporte técnico, chamados organizados e atendimento especializado LuxDomus.'}</p>
        <span class="availability">${icon('calendar')} Solicitações 7 dias por semana</span>
      </section>
      <section class="login-card"><button class="theme-toggle login-theme" type="button" data-theme-toggle aria-label="Trocar tema"><svg class="t-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><svg class="t-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg><svg class="t-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor"/></svg></button>
        <div><span class="eyebrow">${employeeAccessMode ? 'Acesso da equipe' : 'Acesso seguro'}</span><h2>${employeeAccessMode ? 'Entrar como funcionário' : 'Entrar no LuxDomus Assist'}</h2><p>${employeeAccessMode ? 'Use o email cadastrado pela LuxDomus na equipe.' : 'Acesse com sua conta LuxDomus.'}</p></div>
        <div id="auth-message"></div>
        <form id="login-form" class="form-stack">
          <label>E-mail<input id="login-email" type="email" autocomplete="email" required></label>
          <label>Senha<input id="login-password" type="password" minlength="6" autocomplete="current-password" required></label>
          <button class="button primary" type="submit">Entrar ${icon('arrow')}</button>
        </form>
        <button class="button ghost full" type="button" id="forgot-password">Esqueci minha senha</button>
        <button class="button secondary full" type="button" id="create-account">${employeeAccessMode ? 'Criar meu acesso' : 'Sou cliente novo: criar conta'}</button>
        <small>Acesso protegido pelo Supabase.</small>
      </section>
    </main>`;
  document.querySelector('#login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const email = document.querySelector('#login-email').value.trim().toLowerCase();
    const password = document.querySelector('#login-password').value;
    const button = event.currentTarget.querySelector('button[type="submit"]');
    button.disabled = true; button.textContent = 'Entrando…';
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      document.querySelector('#auth-message').innerHTML = `<div class="danger-message">${esc(error.message === 'Invalid login credentials' ? 'E-mail ou senha inválidos.' : error.message)}</div>`;
      button.disabled = false; button.innerHTML = `Entrar ${icon('arrow')}`;
      return;
    }
    await connectRemoteSession(data.session);
  });
  document.querySelector('#create-account').addEventListener('click', openSignUp);
  document.querySelector('#forgot-password').addEventListener('click', openPasswordRecovery);
}

function openPasswordRecovery() {
  openStandaloneModal(`<span class="eyebrow">Recuperar acesso</span><h2>Redefinir senha</h2><p class="modal-copy">Enviaremos um link seguro para o seu e-mail.</p><div id="recovery-message"></div><form id="recovery-form" class="form-stack"><label>E-mail<input name="email" type="email" autocomplete="email" required></label><button class="button primary full" type="submit">Enviar link</button></form>`, root => {
    root.querySelector('#recovery-form').addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const email = new FormData(form).get('email').trim().toLowerCase();
      const button = form.querySelector('button');
      button.disabled = true; button.textContent = 'Enviando…';
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/` });
      if (error) {
        root.querySelector('#recovery-message').innerHTML = `<div class="danger-message">${esc(error.message)}</div>`;
        button.disabled = false; button.textContent = 'Enviar link'; return;
      }
      root.querySelector('#recovery-message').innerHTML = '<div class="success-message">Se esse e-mail estiver cadastrado, o link de recuperação chegará em instantes.</div>';
      form.remove();
    });
  });
}

function renderPasswordReset(purpose,accountId) {
  const invite=purpose==='invite';
  app.innerHTML = `<main class="login-page"><section class="login-brand"><img src="/assets/luxdomus-ld.png" alt="Logo LuxDomus"><h1>${invite ? 'Bem-vindo ao portal da LuxDomus.' : 'Crie uma nova senha segura.'}</h1><p>${invite ? 'Defina sua senha para acompanhar suas obras.' : 'Depois da alteração, você entrará normalmente no LuxDomus Assist.'}</p></section><section class="login-card"><span class="eyebrow">${invite ? 'Convite da LuxDomus' : 'Recuperação de acesso'}</span><h2>${invite ? 'Criar minha senha' : 'Nova senha'}</h2><div id="reset-message"></div><form id="password-reset-form" class="form-stack"><label>Nova senha<input name="password" type="password" minlength="8" autocomplete="new-password" required></label><label>Confirmar nova senha<input name="confirmation" type="password" minlength="8" autocomplete="new-password" required></label><button class="button primary full" type="submit">Salvar nova senha</button></form></section></main>`;
  document.querySelector('#password-reset-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (data.get('password') !== data.get('confirmation')) {
      document.querySelector('#reset-message').innerHTML = '<div class="danger-message">As senhas não coincidem.</div>'; return;
    }
    const button = form.querySelector('button'); button.disabled = true; button.textContent = 'Salvando…';
    const identity=await supabase.auth.getUser();
    if(identity.error || !accountId || identity.data.user?.id!==accountId) {
      document.querySelector('#reset-message').textContent='A sessão deste link terminou. Peça um novo link à LuxDomus.';
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: data.get('password') });
    if (error) {
      document.querySelector('#reset-message').innerHTML = `<div class="danger-message">${esc(error.message)}</div>`;
      button.disabled = false; button.textContent = 'Salvar nova senha'; return;
    }
    history.replaceState({}, document.title, location.pathname);
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session) await connectRemoteSession(sessionData.session); else renderLogin();
  });
}

function openSignUp() {
  openStandaloneModal(`<span class="eyebrow">Primeiro acesso</span><h2>${employeeAccessMode ? 'Criar acesso de funcionário' : 'Criar conta'}</h2><p class="modal-copy">${employeeAccessMode ? 'Use o mesmo email informado pela LuxDomus no cadastro da equipe. Depois confirme o email para vincular seu acesso.' : 'Crie sua conta com o e-mail que ficará vinculado ao seu imóvel. A LuxDomus libera o acesso ao imóvel depois de conferir o cadastro.'}</p><div id="signup-message"></div><form id="signup-form" class="form-stack"><label>Nome completo<input name="name" required></label><label>E-mail<input name="email" type="email" autocomplete="email" required></label><label>WhatsApp<input name="phone" type="tel" autocomplete="tel" inputmode="tel" placeholder="(48) 99999-9999"></label><label>Senha<input name="password" type="password" minlength="8" autocomplete="new-password" required></label><button class="button primary full" type="submit">Criar conta</button></form>`, root => {
    root.querySelector('#signup-form').addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      const button = form.querySelector('button');
      button.disabled = true; button.textContent = 'Criando…';
      const result = await supabase.auth.signUp({ email: data.get('email').trim().toLowerCase(), password: data.get('password'), options: { emailRedirectTo: `${location.origin}/`, data: { full_name: data.get('name').trim(), phone: String(data.get('phone') || '').trim() } } });
      if (result.error) {
        root.querySelector('#signup-message').innerHTML = `<div class="danger-message">${esc(result.error.message)}</div>`;
        button.disabled = false; button.textContent = 'Criar conta'; return;
      }
      root.querySelector('#signup-message').innerHTML = '<div class="success-message">Conta criada. Confira seu e-mail para confirmar o cadastro. Depois a LuxDomus libera o acesso ao seu imóvel.</div>';
      form.remove();
      const phone = String(data.get('phone') || '').trim();
      if (result.data.session) {
        if (phone) await supabase.from('profiles').update({ phone }).eq('id', result.data.session.user.id);
        await connectRemoteSession(result.data.session);
      }
    });
  });
}

function openStandaloneModal(content, onReady) {
  const wrapper = document.createElement('div');
  wrapper.id = 'standalone-modal';
  wrapper.innerHTML = `<div class="modal-backdrop"><section class="modal" role="dialog" aria-modal="true"><button class="modal-close" type="button" aria-label="Fechar">×</button>${content}</section></div>`;
  document.body.appendChild(wrapper);
  const close = () => wrapper.remove();
  wrapper.querySelector('.modal-close').addEventListener('click', close);
  wrapper.querySelector('.modal-backdrop').addEventListener('click', event => { if (event.target === event.currentTarget) close(); });
  onReady?.(wrapper, close);
}

function login(user) {
  state.session = { userId: user.id, createdAt: new Date().toISOString() };
  saveState();
  render();
}

async function logout() {
  const wasRemote = state.remote;
  stopRealtimeSync();
  if (state.remote) await detachPushSubscription().catch(() => {});
  if (state.remote) await supabase.auth.signOut();
  state.session = null;
  state.remote = false;
  if (wasRemote) {
    Object.assign(state,{ users:[],properties:[],tickets:[],leads:[],financialEntries:[],inventoryItems:[],inventoryMovements:[],serviceInvoices:[],employeeRecords:[],employeeRequests:[],employeeDocuments:[],employeeTimeEntries:[],...emptyProjectsState(),...emptyProjectDocumentsState() });
    localStorage.removeItem(STORAGE_KEY);
  } else saveState();
  render();
}

function shell({ user, roleLabel, nav, content }) {
  const labels = { dashboard:'Visão geral', tickets:activeScreen.role === 'client' ? 'Solicitações' : 'Chamados', controls:'Controles', properties:'Imóveis', clients:'Clientes', products:'Produtos', inventory:'Estoque', finance:'Financeiro', invoices:'Notas fiscais', home:'Início', request:'Nova solicitação', property:'Meu imóvel', upgrades:'Melhorias',team:'Equipe',clock:'Meu ponto',requests:'Minhas solicitações',documents:'Meus documentos' };
  const initials = String(user.name || 'LuxDomus').trim().split(/\s+/).slice(0,2).map(part => Array.from(part)[0] || '').join('').toLocaleUpperCase('pt-BR');
  labels.projects = 'Obras';
  labels.aiSettings = 'Configuração da IA';
  const current = labels[activeScreen.view] || 'Visão geral';
  return `
    <div class="app-shell premium-shell">
      <a class="skip-link" href="#main-content">Ir para o conteúdo</a>
      <aside class="sidebar" id="app-sidebar" aria-label="Menu principal">
        <div class="sidebar-brand"><span class="sidebar-brand-mark"><img src="/assets/luxdomus-ld.png" alt=""></span><div class="sidebar-brand-text"><strong>LuxDomus</strong><small>Assist</small></div><button class="sidebar-close" type="button" data-close-sidebar aria-label="Fechar menu">×</button></div>
        <div class="sidebar-nav-wrap"><nav aria-label="${activeScreen.role === 'client' ? 'Área do cliente' : 'Gestão LuxDomus'}">${nav}</nav></div>
        <div class="sidebar-footer"><div class="sidebar-workspace"><span class="workspace-symbol">${icon('house')}</span><div><strong>LuxDomus</strong><small>${esc(roleLabel)}</small></div></div><button class="nav-button logout" type="button" data-logout>${icon('logout')}<span>Sair da conta</span></button></div>
      </aside>
      <header class="topbar">
        <div class="topbar-leading"><button class="menu-toggle" type="button" data-sidebar-toggle aria-label="Abrir menu" aria-controls="app-sidebar" aria-expanded="false"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button><nav class="breadcrumbs" aria-label="Página atual"><span class="breadcrumb-root">${activeScreen.role === 'client' ? 'Meu espaço' : 'Console'}</span><span aria-hidden="true">/</span><strong class="breadcrumb-current">${esc(current)}</strong></nav></div>
        <div class="topbar-right"><span class="workspace-pill"><i aria-hidden="true"></i>LuxDomus Assist</span><button class="theme-toggle" type="button" data-theme-toggle aria-label="Trocar tema"><svg class="t-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><svg class="t-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg><svg class="t-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor"/></svg></button>${user.role === 'employee' ? '' : '<button class="push-button" type="button" data-push-settings aria-label="Configurar notificações" title="Notificações">'+icon('bell')+'<span></span></button>'}<button class="profile-button" type="button" data-profile aria-label="Minha conta: ${esc(user.name)}"><span class="profile-avatar" aria-hidden="true">${esc(initials)}</span><span class="profile-info"><strong>${esc(user.name)}</strong><small>${esc(roleLabel)}</small></span><svg class="profile-chevron" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m7 10 5 5 5-5"/></svg></button></div>
      </header>
      <button class="sidebar-scrim" type="button" data-close-sidebar aria-label="Fechar menu" tabindex="-1"></button>
      <main class="main-content" id="main-content" tabindex="-1">${content}</main>
      <div id="modal-root"></div>
    </div>`;
}

function navButton(id, label, iconName, active) {
  return `<button class="nav-button ${active === id ? 'active' : ''}" type="button" data-view="${id}" aria-label="${esc(label)}"${active === id ? ' aria-current="page"' : ''}>${icon(iconName)}<span>${label}</span>${active === id ? '<i class="nav-active-dot" aria-hidden="true"></i>' : ''}</button>`;
}

function bindShell(renderView) {
  shellUiController?.abort();
  shellUiController = new AbortController();
  const { signal } = shellUiController;
  const frame = document.querySelector('.app-shell');
  const sidebar = frame.querySelector('#app-sidebar');
  const toggle = frame.querySelector('[data-sidebar-toggle]');
  const mobile = window.matchMedia('(max-width: 900px)');
  const setSidebar = (open, restoreFocus = false) => {
    const expanded = mobile.matches && open;
    frame.classList.toggle('sidebar-open', expanded);
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', expanded ? 'Fechar menu' : 'Abrir menu');
    sidebar.inert = mobile.matches && !expanded;
    if (mobile.matches && !expanded) sidebar.setAttribute('aria-hidden','true'); else sidebar.removeAttribute('aria-hidden');
    if (restoreFocus) toggle.focus();
  };
  setSidebar(false);
  mobile.addEventListener('change', () => setSidebar(false), { signal });
  toggle.addEventListener('click', () => {
    const expanded = !frame.classList.contains('sidebar-open');
    setSidebar(expanded);
    if (expanded) sidebar.querySelector('[aria-current="page"]')?.focus();
  });
  frame.querySelectorAll('[data-close-sidebar]').forEach(button => button.addEventListener('click', () => setSidebar(false,true)));
  frame.addEventListener('keydown', event => {
    if (!frame.classList.contains('sidebar-open')) return;
    if (event.key === 'Escape') { event.preventDefault(); setSidebar(false,true); }
    if (event.key === 'Tab') {
      const controls = [...sidebar.querySelectorAll('button:not(:disabled),a[href]')].filter(element => element.getClientRects().length);
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  });
  document.querySelector('[data-logout]').addEventListener('click', logout);
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => {
    setSidebar(false);
    renderView(button.dataset.view);
    if (mobile.matches) document.querySelector('#main-content')?.focus({ preventScroll:true });
  }));
  document.querySelector('[data-push-settings]')?.addEventListener('click', openPushSettings);
  refreshPushButton();
  document.querySelector('[data-profile]').addEventListener('click', () => {
    const user = state.users.find(item => item.id === state.session.userId);
    openModal(`<span class="eyebrow">Minha conta</span><h2>${esc(user.name)}</h2><div class="profile-detail"><div><span>E-mail</span><strong>${esc(user.email)}</strong></div><div><span>Telefone</span><strong>${esc(user.phone || 'Não informado')}</strong></div>${user.role === 'client' ? `<div><span>CPF/CNPJ</span><strong>${user.taxId ? 'Cadastrado' : 'Não informado'}</strong></div>` : ''}<div><span>Perfil</span><strong>${user.role === 'admin' ? 'Equipe LuxDomus' : user.role === 'employee' ? 'Funcionário' : 'Cliente'}</strong></div></div><div class="form-stack"><button class="button secondary full" type="button" data-modal-close>Fechar</button><button class="button danger full" type="button" data-profile-logout>${icon('logout')} Sair da conta</button></div>`);
    document.querySelector('[data-profile-logout]').addEventListener('click', logout);
  });
}

async function refreshPushButton() {
  const button = document.querySelector('[data-push-settings]');
  if (!button) return;
  try { button.classList.toggle('active', (await pushStatus()).active); }
  catch { button.classList.remove('active'); }
}

function openPushSettings() {
  openModal(`<span class="eyebrow">Avisos no celular</span><h2>Notificações LuxDomus</h2><div id="push-settings"><div class="empty">Verificando este aparelho…</div></div>`, async (root, close) => {
    const panel = root.querySelector('#push-settings');
    const renderSettings = async () => {
      const status = await pushStatus();
      if (!status.supported) {
        panel.innerHTML = '<div class="danger-message">Este navegador não oferece notificações push. Tente pelo Safari no iPhone ou Chrome no Android.</div>';
        return;
      }
      if (status.ios && !status.standalone) {
        panel.innerHTML = '<div class="install-guide"><strong>Instale o aplicativo primeiro</strong><ol><li>Abra este endereço no Safari.</li><li>Toque em Compartilhar.</li><li>Escolha “Adicionar à Tela de Início”.</li><li>Abra pelo novo ícone e ative as notificações.</li></ol></div>';
        return;
      }
      if (status.permission === 'denied') {
        panel.innerHTML = '<div class="danger-message">As notificações estão bloqueadas. Libere o LuxDomus Assist em Ajustes › Notificações no seu celular.</div>';
        return;
      }
      if (status.active) {
        panel.innerHTML = `<div class="push-ready">${icon('check')}<div><strong>Notificações ativadas</strong><p>Este celular receberá novos chamados e atualizações mesmo com o aplicativo fechado.</p></div></div><button class="button danger full" type="button" data-disable-push>Desativar neste celular</button>`;
        panel.querySelector('[data-disable-push]').addEventListener('click', async event => {
          event.currentTarget.disabled = true; event.currentTarget.textContent = 'Desativando…';
          try { await disablePush(); await refreshPushButton(); await renderSettings(); }
          catch (error) { alert(error.message); }
        });
        return;
      }
      panel.innerHTML = `<p class="modal-copy">Receba no celular avisos de novos chamados e das atualizações da equipe LuxDomus.</p><button class="button primary full" type="button" data-enable-push>${icon('bell')} Ativar notificações</button><small class="push-note">O celular pedirá sua autorização. Você poderá desativar quando quiser.</small>`;
      panel.querySelector('[data-enable-push]').addEventListener('click', async event => {
        event.currentTarget.disabled = true; event.currentTarget.textContent = 'Ativando…';
        try { await enablePush(); await refreshPushButton(); await renderSettings(); }
        catch (error) { alert(error.message); event.currentTarget.disabled = false; event.currentTarget.textContent = 'Ativar notificações'; }
      });
    };
    try { await renderSettings(); }
    catch (error) { panel.innerHTML = `<div class="danger-message">${esc(error.message)}</div>`; }
  });
}

function openModal(content, onReady) {
  const root = document.querySelector('#modal-root');
  const previousFocus = document.activeElement;
  root.innerHTML = `<div class="modal-backdrop" role="presentation"><section class="modal" role="dialog" aria-modal="true" tabindex="-1"><button class="modal-close" type="button" aria-label="Fechar" data-modal-close>×</button>${content}</section></div>`;
  const backdrop = root.querySelector('.modal-backdrop');
  const dialog = root.querySelector('.modal');
  const title = dialog.querySelector('h2,h1,h3');
  if (title) { title.id ||= 'luxdomus-modal-title'; dialog.setAttribute('aria-labelledby', title.id); }
  const close = () => {
    if (!backdrop.isConnected) return;
    backdrop.remove();
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll:true });
  };
  root.querySelectorAll('[data-modal-close]').forEach(button => button.addEventListener('click', close));
  backdrop.addEventListener('click', event => { if (event.target === event.currentTarget) close(); });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    if (event.key === 'Tab') {
      const controls = [...dialog.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[tabindex="0"]')].filter(element => element.getClientRects().length);
      const first = controls[0], last = controls[controls.length - 1];
      if (!controls.length) { event.preventDefault(); dialog.focus(); }
      else if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  onReady?.(root, close);
  (dialog.querySelector('input:not([type="hidden"]):not(:disabled),select:not(:disabled),textarea:not(:disabled)') || dialog).focus({ preventScroll:true });
}

function clientWorks() {
  if (!state.portalProjects?.length) return '';
  const status={planned:'Planejada',active:'Em andamento',paused:'Pausada',completed:'Concluída',archived:'Arquivada'};
  const rows=state.portalProjects.map(p => '<li><strong>'+esc(p.name)+'</strong> <span class="status">'+esc(status[p.status] || p.status)+'</span></li>').join('');
  return '<section class="surface"><h2>Minhas obras</h2><ul class="client-work-list">'+rows+'</ul></section>';
}

function renderClient(user, view = 'home') {
  const sameScreen = activeScreen.role === 'client' && activeScreen.userId === user.id && activeScreen.view === view;
  const expandedTicketId = sameScreen ? document.querySelector('[data-expanded-client-ticket]')?.dataset.expandedClientTicket : null;
  const scrollPosition = { left:window.scrollX, top:window.scrollY };
  activeScreen = { role:'client', userId:user.id, view };
  const property = state.properties.find(item => propertyHasMember(item, user.id));
  const accessiblePropertyIds = new Set(state.properties.filter(item => propertyHasMember(item, user.id)).map(item => item.id));
  const tickets = state.tickets.filter(item => item.clientId === user.id || accessiblePropertyIds.has(item.propertyId)).sort((a,b) => b.createdAt.localeCompare(a.createdAt));
  if (!property) {
    const nav = navButton('home','Início','home','home');
    const content = state.portalProjects?.length ? pageHead(`Olá, ${esc(user.name)}`,'Acompanhe suas obras com a LuxDomus.')+clientWorks() : `${pageHead(`Olá, ${esc(user.name)}`, 'Seu acesso está ativo e pronto para ser vinculado a um imóvel.')}<section class="surface empty-state"><div class="icon-box">${icon('house')}</div><h2>Cadastro recebido</h2><p>A equipe LuxDomus vai conferir seus dados e vincular seu imóvel, equipamentos e documentos a esta conta. Assim que isso acontecer, você poderá abrir chamados por aqui.</p><a class="button secondary" href="https://wa.me/5548988170682?text=${encodeURIComponent('Olá! Criei minha conta no LD Assist e gostaria de liberar o acesso ao meu imóvel.')}" target="_blank" rel="noopener">Falar com a LuxDomus no WhatsApp</a></section>`;
    app.innerHTML = shell({ user, roleLabel:'Cliente', nav, content });
    bindShell(() => renderClient(user));
    return;
  }
  const nav = [
    navButton('home','Início','home',view), navButton('request','Solicitar','plus',view), navButton('tickets','Solicitações','shield',view), navButton('property','Meu imóvel','house',view), navButton('upgrades','Melhorias','spark',view)
  ].join('');
  const pages = {
    home: clientHome(user, property, tickets)+clientWorks(), request: clientRequest(property), tickets: clientTickets(tickets), property: clientProperty(property), upgrades: clientUpgrades(property)
  };
  app.innerHTML = shell({ user, roleLabel:'Cliente', nav, content:pages[view] || pages.home });
  bindShell(next => renderClient(user, next));
  bindClientActions(user, property, view);
  if (expandedTicketId) {
    [...document.querySelectorAll('[data-view-ticket]')].find(button => button.dataset.viewTicket === expandedTicketId)?.click();
    window.scrollTo({ ...scrollPosition, behavior:'instant' });
  }
}

function pageHead(title, subtitle, action = '') {
  return `<div class="page-head"><div><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;
}

function clientHome(user, property, tickets) {
  const ticket = tickets[0];
  return `
    ${pageHead(`Olá, ${esc(user.name)}`, 'Seu imóvel e os serviços da LuxDomus em um só lugar.', '<button class="button primary" type="button" data-new-ticket>'+icon('plus')+' Nova solicitação</button>')}
    <div class="dashboard-grid">
      <div class="stack">
        <section class="surface">
          <div class="section-head"><h2>Atendimento em andamento</h2>${tickets.length ? '<button class="button ghost" type="button" data-go-tickets>Ver todas</button>' : ''}</div>
          ${ticket ? `<article class="ticket-row"><div class="icon-box">${icon(ticket.category === 'Segurança' ? 'camera' : 'bolt')}</div><div><strong>${esc(ticket.description)}</strong><span>${ticket.id} • ${esc(ticket.category)} • prioridade ${esc(ticket.urgency.toLowerCase())}</span></div><button class="button ghost" type="button" data-view-ticket="${ticket.id}">Detalhes</button></article>` : '<div class="empty">Nenhum atendimento aberto.</div>'}
          <div id="ticket-detail"></div>
        </section>
        ${renderPropertyControls(property, 'Ações rápidas do imóvel')}
        <section class="surface">
          <div class="section-head"><h2>Passaporte do imóvel</h2><span class="status soft">${esc(property.name)}</span></div>
          <div class="system-grid">${property.equipment.slice(0,6).map(item => `<button type="button" data-equipment="${item.id}">${icon(systemIcon(item.system))}<span>${esc(item.system)}</span><small>${esc(item.name)}</small></button>`).join('')}</div>
        </section>
      </div>
      <div class="stack">
        <section class="care-card"><span class="eyebrow light">Assistência contínua</span><h2>LuxDomus Care</h2><p>Solicitações 7 dias por semana, triagem técnica e histórico do imóvel preservado.</p><ul><li>${icon('calendar')}Solicitações todos os dias</li><li>${icon('shield')}Dados técnicos organizados</li><li>${icon('clock')}Prioridade conforme o chamado</li></ul><button class="button gold" type="button" data-care>Conhecer o plano</button></section>
        <section><div class="section-head"><h2>Acesso rápido</h2></div><div class="quick-grid"><button type="button" data-new-ticket>${icon('bolt')}Informar problema</button><button type="button" data-go-upgrades>${icon('spark')}Melhorar minha casa</button><button type="button" data-go-property>${icon('file')}Documentos</button><button type="button" data-go-property>${icon('house')}Equipamentos</button></div></section>
      </div>
    </div>`;
}

function clientTickets(tickets) {
  const openCount = tickets.filter(ticket => ticket.status !== 'Concluído').length;
  return `
    ${pageHead('Minhas solicitações', 'Acompanhe todos os atendimentos, inclusive os já concluídos.', '<button class="button primary" type="button" data-new-ticket>'+icon('plus')+' Nova solicitação</button>')}
    <section class="surface client-ticket-list">
      <div class="section-head"><div><h2>Histórico de atendimentos</h2><p>${tickets.length} ${tickets.length === 1 ? 'solicitação' : 'solicitações'} • ${openCount} em andamento</p></div><span class="status soft">Todos</span></div>
      ${tickets.length ? tickets.map(ticket => `<div class="client-ticket-item"><article class="ticket-row ticket-history-row"><div class="icon-box">${icon(ticket.category === 'Segurança' ? 'camera' : 'bolt')}</div><div><strong>${esc(ticket.description)}</strong><span>${esc(ticket.id)} • ${formatDate(ticket.createdAt)} • ${esc(ticket.category)}</span><small>${esc(ticket.status)} • prioridade ${esc(ticket.urgency.toLowerCase())}</small></div><button class="button ghost" type="button" data-view-ticket="${ticket.id}">Abrir</button></article><div data-client-ticket-detail></div></div>`).join('') : '<div class="empty">Você ainda não abriu nenhuma solicitação.</div>'}
    </section>`;
}

function systemIcon(system) {
  return ({ Segurança:'camera', Rede:'wifi', Elétrica:'bolt', Automação:'house', Cortinas:'spark', Interfonia:'shield' })[system] || 'house';
}

function clientRequest(property) {
  return `
    ${pageHead('Nova solicitação', 'O histórico técnico do imóvel será anexado automaticamente.', '<span class="status">Solicitações 7 dias por semana</span>')}
    <div id="request-success"></div>
    <form id="ticket-form" class="form-layout">
      <section class="surface form-stack">
        <div class="segment"><label><input type="radio" name="kind" value="Problema ou manutenção" checked><span>Problema ou manutenção</span></label><label><input type="radio" name="kind" value="Melhoria ou novo serviço"><span>Melhoria ou novo serviço</span></label></div>
        <label>Área do atendimento<select name="category" id="category"><option>Elétrica</option><option>Segurança</option><option>Rede e Wi‑Fi</option><option>Automação</option><option>Energia solar</option><option>Carregador veicular</option><option>Outro</option></select></label>
        <label>Equipamento relacionado<select name="asset" id="asset">${property.equipment.map(item => `<option>${esc(item.name)} — ${esc(item.location)}</option>`).join('')}<option>Outro ou novo equipamento</option></select></label>
        <label>O que aconteceu?<textarea name="description" rows="5" placeholder="Descreva o problema ou serviço necessário" required></textarea></label>
        <label>Urgência<select name="urgency" id="urgency"><option>Normal</option><option>Alta</option><option>Emergência — há risco elétrico</option></select></label>
        <div class="field-grid"><label>Melhor data<input name="preferredDate" type="date" min="${localDateInput()}" required></label><label>Melhor horário<input name="preferredTime" type="time" required></label></div>
        <label>Fotos ou vídeos<input name="files" type="file" accept="image/*,video/*" multiple></label>
      </section>
      <aside class="surface summary"><div class="section-head"><h2>Resumo do chamado</h2><span class="status soft">${esc(property.name)}</span></div><div id="safety-alert"></div><dl><div><dt>Imóvel</dt><dd>${esc(property.name)}</dd></div><div><dt>Origem</dt><dd>${esc(property.partner)}</dd></div><div><dt>Passaporte</dt><dd>${property.equipment.length} equipamentos vinculados</dd></div><div><dt>Atendimento</dt><dd>Triagem LuxDomus</dd></div></dl><button class="button primary full" type="submit">${icon('plus')} Abrir solicitação</button><small>O prazo será informado depois da triagem. Situações de risco exibem instruções imediatas de segurança.</small></aside>
    </form>`;
}

function clientProperty(property) {
  return `
    ${pageHead('Passaporte do imóvel', 'O histórico acompanha a unidade e facilita qualquer manutenção futura.', '<button class="button secondary" type="button" data-export>'+icon('file')+' Gerar relatório</button>')}
    <section class="surface property-card"><div><span class="eyebrow">Imóvel cadastrado</span><h2>${esc(property.name)}</h2><p>${esc(property.address)} • entregue em ${formatDate(property.deliveredAt)}</p><p>Origem: ${esc(property.partner)}</p></div><div class="qr-placeholder"><span>LD</span><small>QR do imóvel</small></div></section>
    <div class="metric-grid"><article><span>Equipamentos</span><strong>${property.equipment.length}</strong><small>Com localização técnica</small></article><article><span>Documentos</span><strong>${property.documents.length}</strong><small>Projetos, manuais e inventário</small></article><article><span>Atendimentos</span><strong>${state.tickets.filter(item => item.propertyId === property.id).length}</strong><small>Histórico preservado</small></article></div>
    ${renderPropertyControls(property)}
    ${renderPurchaseItems(property.purchaseItems)}
    <section class="surface"><div class="section-head"><h2>Sistemas e equipamentos</h2><span class="status soft">Atualizado</span></div><div class="table-wrap"><table><thead><tr><th>Sistema</th><th>Equipamento</th><th>Local</th><th>Instalação</th><th>Situação</th></tr></thead><tbody>${property.equipment.map(item => `<tr><td>${esc(item.system)}</td><td>${esc(item.name)}</td><td>${esc(item.location)}</td><td>${formatDate(item.installedAt)}</td><td><span class="status soft">${esc(item.status)}</span></td></tr>`).join('')}</tbody></table></div></section>
    <section class="surface"><div class="section-head"><h2>Documentos</h2></div><div class="document-list">${property.documents.map(item => `<button type="button" data-document="${item.id}">${icon('file')}<span><strong>${esc(item.name)}</strong><small>${esc(item.type)} • atualizado em ${formatDate(item.updatedAt)}</small></span>${icon('arrow')}</button>`).join('')}</div></section>`;
}

function renderPropertyControls(property, title = 'Controle do imóvel') {
  const equipment = property.equipment.filter(item => item.remoteControls?.includes('reboot'));
  if (!equipment.length) return '';
  return `<section class="surface remote-control-section">
    <div class="section-head"><div><h2>${esc(title)}</h2><p>Comandos seguros para recuperar equipamentos sem esperar uma visita.</p></div><span class="status done">Protegido</span></div>
    <div class="remote-control-grid">${equipment.map(item => {
      const lastAction = [...(item.actions || [])].sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
      const lastText = lastAction?.status === 'sent' ? `Reinício enviado em ${formatDateTime(lastAction.createdAt)}` : lastAction?.status === 'failed' ? `Última tentativa falhou em ${formatDateTime(lastAction.createdAt)}` : 'Nenhum reinício solicitado pelo aplicativo';
      const coolingDown = lastAction && ['accepted','sent'].includes(lastAction.status) && Date.now() - new Date(lastAction.createdAt).getTime() < 5 * 60 * 1000;
      const locked = item.clientRebootAvailable === false;
      const buttonText = locked ? 'Reinício já utilizado' : coolingDown ? 'Aguarde alguns minutos' : 'Reiniciar equipamento';
      return `<article class="remote-control-card ${locked ? 'control-locked' : ''}"><div class="remote-control-device"><div class="icon-box">${icon(systemIcon(item.system))}</div><div><span>${esc(item.system)}</span><strong>${esc(item.name)}</strong><small>${esc(item.brand)} ${esc(item.model)} • ${esc(item.location)}</small></div></div><p>${esc(lastText)}</p><button class="button ${locked || coolingDown ? 'secondary' : 'primary'}" type="button" data-restart-equipment="${item.id}" ${locked || coolingDown ? 'disabled' : ''}>${icon('power')} ${buttonText}</button>${locked ? '<small class="control-locked-note">Fale com a LuxDomus para liberar um novo reinício.</small>' : ''}</article>`;
    }).join('')}</div>
    <small class="remote-control-note">Cada liberação permite um reinício. O comando fica registrado no histórico técnico do imóvel.</small>
  </section>`;
}

function clientUpgrades(property) {
  const upgrades = [
    ['Carregador veicular','bolt','Validação da carga disponível, proteções e instalação de wallbox.'],
    ['Energia solar','spark','Estudo de geração, proteção e integração com o consumo da residência.'],
    ['Segurança ampliada','shield','Novas câmeras e sensores integrados ao sistema existente.'],
    ['Wi‑Fi premium','wifi','Medição de cobertura e expansão para novas áreas.'],
    ['Novas automações','house','Cenas, cortinas, climatização e gestão de energia.'],
    ['Energia de backup','bolt','Nobreak ou bateria para rede, segurança e automação.']
  ];
  return `
    ${pageHead('Melhorar minha casa', 'Sugestões compatíveis com a infraestrutura já cadastrada.', '<span class="status">'+esc(property.name)+'</span>')}
    <div id="upgrade-success"></div>
    <div class="upgrade-grid">${upgrades.map(([name,iconName,text]) => `<article><div class="icon-box">${icon(iconName)}</div><h2>${name}</h2><p>${text}</p><button class="button secondary" type="button" data-interest="${name}">Tenho interesse</button></article>`).join('')}</div>`;
}

function bindClientActions(user, property, view) {
  const go = next => renderClient(user, next);
  document.querySelectorAll('[data-new-ticket]').forEach(button => button.addEventListener('click', () => go('request')));
  document.querySelectorAll('[data-go-tickets]').forEach(button => button.addEventListener('click', () => go('tickets')));
  document.querySelectorAll('[data-go-property]').forEach(button => button.addEventListener('click', () => go('property')));
  document.querySelectorAll('[data-go-upgrades], [data-care]').forEach(button => button.addEventListener('click', () => go('upgrades')));
  document.querySelectorAll('[data-restart-equipment]').forEach(button => button.addEventListener('click', () => {
    const equipment = property.equipment.find(item => item.id === button.dataset.restartEquipment);
    if (!equipment) return;
    openModal(`<span class="eyebrow">Controle do imóvel</span><h2>Reiniciar ${esc(equipment.name)}?</h2><div class="control-warning">${icon(systemIcon(equipment.system))}<p>O equipamento pode ficar indisponível por alguns minutos durante o reinício.</p></div><p class="modal-copy">Esta liberação permite um único reinício. Para enviar outro depois, será necessário solicitar uma nova liberação à LuxDomus.</p><div class="form-stack"><button class="button primary full" type="button" data-confirm-restart>${icon('power')} Confirmar reinício</button><button class="button secondary full" type="button" data-modal-close>Cancelar</button></div>`, (root, close) => {
      root.querySelector('[data-confirm-restart]').addEventListener('click', async event => {
        const confirmButton = event.currentTarget;
        confirmButton.disabled = true; confirmButton.textContent = 'Enviando comando…';
        try {
          if (!state.remote) throw new Error('O controle remoto exige conexão com o aplicativo.');
          const result = await requestRemoteEquipmentRestart(equipment.id);
          equipment.actions = [result.action, ...(equipment.actions || [])];
          equipment.clientRebootAvailable = result.clientRebootAvailable ?? false;
          close(); renderClient(user, view);
          alert('Comando enviado. O equipamento pode ficar indisponível por alguns minutos.');
        } catch (error) {
          alert(error.message); confirmButton.disabled = false; confirmButton.innerHTML = `${icon('power')} Confirmar reinício`;
        }
      });
    });
  }));
  document.querySelectorAll('[data-view-ticket]').forEach(button => button.addEventListener('click', () => {
    const ticket = state.tickets.find(item => item.id === button.dataset.viewTicket);
    const detail = button.closest('.client-ticket-item')?.querySelector('[data-client-ticket-detail]') || document.querySelector('#ticket-detail');
    if (!ticket || !detail) return;
    document.querySelectorAll('[data-expanded-client-ticket]').forEach(item => { delete item.dataset.expandedClientTicket; });
    detail.dataset.expandedClientTicket = ticket.id;
    document.querySelectorAll('[data-client-ticket-detail]').forEach(item => { if (item !== detail) item.innerHTML = ''; });
    detail.innerHTML = `<div class="inline-detail"><div class="section-head"><div><strong>${esc(ticket.status)}</strong><span>Técnico: ${esc(ticket.technician || 'A definir')}</span></div><span class="status">${esc(ticket.id)}</span></div><p>${esc(ticket.description)}</p>${renderClientAppointment(ticket)}${renderClientQuote(ticket, ticket.clientId === user.id)}${renderClientInvoices(state, ticket)}${renderClientServiceOrder(ticket, ticket.clientId === user.id)}${renderTicketAttachments(ticket)}${renderTicketTimeline(ticket)}<form class="ticket-upload-form form-stack"><label>Adicionar fotos ou vídeos<input name="files" type="file" accept="image/*,video/*" multiple></label><button class="button secondary" type="submit">Adicionar anexos</button><small>Até 5 arquivos por vez, com no máximo 25 MB cada.</small></form>${ticket.clientId === user.id ? '<button class="button danger delete-ticket-button" type="button" data-delete-client-ticket>Excluir solicitação</button>' : ''}</div>`;
    bindAttachmentLinks(detail);
    detail.querySelector('.ticket-upload-form').addEventListener('submit', async event => {
      event.preventDefault();
      const files = [...new FormData(event.currentTarget).getAll('files')].filter(file => file?.size);
      if (!files.length) return alert('Selecione ao menos uma foto ou vídeo.');
      const submit = event.currentTarget.querySelector('button');
      submit.disabled = true; submit.textContent = 'Enviando…';
      try {
        if (!state.remote) throw new Error('O envio de arquivos exige a conexão com o aplicativo.');
        const uploaded = await uploadRemoteTicketAttachments(ticket, files, (current,total) => { submit.textContent = `Enviando ${current} de ${total}…`; });
        ticket.attachments = [...(ticket.attachments || []), ...uploaded];
        ticket.events = [...(ticket.events || []), ...uploaded.map(item => attachmentEvent(item, user.id))];
        notifyTicket(ticket, 'client_update').catch(error => console.warn('push', error));
        renderClient(user, view);
        document.querySelector(`[data-view-ticket="${ticket.id}"]`)?.click();
      } catch (error) { alert(error.message); submit.disabled = false; submit.textContent = 'Adicionar anexos'; }
    });
    detail.querySelector('[data-delete-client-ticket]')?.addEventListener('click', async () => {
      if (!confirm(`Excluir a solicitação ${ticket.id}? Ela sairá da sua lista, mas poderá ser recuperada pela LuxDomus.`)) return;
      try {
        if (state.remote) await softDeleteRemoteTicket(ticket._dbId);
        state.tickets = state.tickets.filter(item => item.id !== ticket.id);
        saveState(); renderClient(user, view);
      } catch (error) { alert(error.message); }
    });
    detail.querySelector('[data-confirm-visit]')?.addEventListener('click', async () => {
      try {
        if (state.remote) await respondRemoteAppointment(ticket._dbId, 'confirmed');
        ticket.appointmentStatus = 'confirmed';
        notifyTicket(ticket, 'visit_confirmed').catch(error => console.warn('push', error));
        saveState(); renderClient(user, view); document.querySelector(`[data-view-ticket="${ticket.id}"]`)?.click();
      } catch (error) { alert(error.message); }
    });
    detail.querySelector('[data-accept-service-order]')?.addEventListener('click', () => {
      openModal(`<span class="eyebrow">Ordem de serviço ${esc(ticket.id)}</span><h2>Confirmar execução</h2><p class="modal-copy">Ao confirmar, o relatório ficará registrado no histórico técnico do imóvel.</p><form id="service-order-accept-form" class="form-stack"><label>Seu nome completo<input name="acceptedName" value="${esc(user.name)}" required minlength="2"></label><label class="consent-check"><input name="confirmed" type="checkbox" required><span>Confirmo que li a ordem de serviço e que o atendimento descrito foi executado.</span></label><button class="button primary full" type="submit">Registrar aceite</button></form>`, (root, close) => {
        root.querySelector('#service-order-accept-form').addEventListener('submit', async event => {
          event.preventDefault(); const form = event.currentTarget; const name = new FormData(form).get('acceptedName').trim();
          const submit = form.querySelector('button'); submit.disabled = true; submit.textContent = 'Registrando…';
          try {
            if (state.remote) ticket.serviceOrder.acceptance = await acceptRemoteServiceOrder(ticket.serviceOrder.id, name);
            else ticket.serviceOrder.acceptance = { id:`accept-${Date.now()}`, acceptedBy:user.id, acceptedName:name, acceptedAt:new Date().toISOString() };
            saveState(); notifyTicket(ticket, 'service_order_accepted').catch(error => console.warn('push', error));
            close(); renderClient(user, view); document.querySelector(`[data-view-ticket="${ticket.id}"]`)?.click();
          } catch (error) { alert(error.message); submit.disabled = false; submit.textContent = 'Registrar aceite'; }
        });
      });
    });
    detail.querySelector('[data-request-reschedule]')?.addEventListener('click', () => {
      openModal(`<span class="eyebrow">Visita técnica</span><h2>Solicitar outra data</h2><form id="reschedule-form" class="form-stack"><div class="field-grid"><label>Nova data<input name="date" type="date" min="${localDateInput()}" required></label><label>Novo horário<input name="time" type="time" required></label></div><button class="button primary full" type="submit">Enviar nova preferência</button></form>`, (root, close) => {
        root.querySelector('#reschedule-form').addEventListener('submit', async event => {
          event.preventDefault(); const data = new FormData(event.currentTarget); const requestedAt = visitValue(data.get('date'), data.get('time'));
          try {
            if (state.remote) await respondRemoteAppointment(ticket._dbId, 'reschedule_requested', requestedAt);
            ticket.appointmentStatus = 'reschedule_requested'; ticket.requestedRescheduleAt = requestedAt;
            notifyTicket(ticket, 'reschedule_requested').catch(error => console.warn('push', error));
            saveState(); close(); renderClient(user, view); document.querySelector(`[data-view-ticket="${ticket.id}"]`)?.click();
          } catch (error) { alert(error.message); }
        });
      });
    });
    detail.querySelector('[data-approve-quote]')?.addEventListener('click', async () => {
      const quote = latestQuote(ticket);
      if (!confirm(`Aprovar o orçamento de ${formatMoney(quote.total)}?`)) return;
      try {
        if (state.remote) await respondRemoteQuote(quote.id, 'approved');
        quote.status = 'approved'; quote.respondedAt = new Date().toISOString();
        if (ticket.status === 'Orçamento enviado') {
          ticket.status = 'Orçamento aceito';
          if (state.remote) await updateRemoteTicket(ticket);
        }
        notifyTicket(ticket, 'quote_approved').catch(error => console.warn('push', error));
        saveState(); renderClient(user, view); document.querySelector(`[data-view-ticket="${ticket.id}"]`)?.click();
      } catch (error) { alert(error.message); }
    });
    detail.querySelector('[data-review-quote]')?.addEventListener('click', () => {
      const quote = latestQuote(ticket);
      openModal(`<span class="eyebrow">Orçamento ${quote.version}</span><h2>Solicitar revisão</h2><form id="quote-review-form" class="form-stack"><label>O que precisa mudar?<textarea name="note" rows="4" placeholder="Ex.: gostaria de retirar um item ou alterar a forma de execução" required></textarea></label><button class="button primary full" type="submit">Enviar pedido de revisão</button></form>`, (root, close) => {
        root.querySelector('#quote-review-form').addEventListener('submit', async event => {
          event.preventDefault(); const note = new FormData(event.currentTarget).get('note').trim();
          try {
            if (state.remote) await respondRemoteQuote(quote.id, 'revision_requested', note);
            quote.status = 'revision_requested'; quote.responseNote = note; quote.respondedAt = new Date().toISOString();
            notifyTicket(ticket, 'quote_revision_requested').catch(error => console.warn('push', error));
            saveState(); close(); renderClient(user, view); document.querySelector(`[data-view-ticket="${ticket.id}"]`)?.click();
          } catch (error) { alert(error.message); }
        });
      });
    });
    detail.querySelector('[data-create-pix]')?.addEventListener('click', async event => {
      const quote = latestQuote(ticket);
      const createPayment = async button => {
        button.disabled = true; button.textContent = 'Gerando Pix…';
        try {
          if (!state.remote) throw new Error('O pagamento exige conexão com o aplicativo.');
          quote.payment = await createRemotePixPayment(quote.id);
          renderClient(user, view); document.querySelector(`[data-view-ticket="${ticket.id}"]`)?.click();
        } catch (error) {
          alert(error.message); button.disabled = false;
          button.textContent = quote.payment?.status === 'failed' ? 'Tentar novamente' : 'Pagar agora';
        }
      };
      if (!validTaxId(user.taxId)) {
        openModal(`<span class="eyebrow">Identificação do pagamento</span><h2>Informe seu CPF ou CNPJ</h2><p class="modal-copy">O Asaas exige este dado para identificar o pagador e gerar o Pix. Você precisará informar somente uma vez.</p><form id="payment-tax-form" class="form-stack"><label>CPF ou CNPJ<input name="taxId" inputmode="numeric" autocomplete="off" placeholder="000.000.000-00" required></label><small>O dado ficará protegido no cadastro do cliente.</small><button class="button primary full" type="submit">Salvar e gerar Pix</button></form>`, (root, close) => {
          root.querySelector('#payment-tax-form').addEventListener('submit', async submitEvent => {
            submitEvent.preventDefault();
            const form = submitEvent.currentTarget;
            const taxId = taxDigits(new FormData(form).get('taxId'));
            if (!validTaxId(taxId)) { alert('Informe um CPF ou CNPJ válido.'); return; }
            const button = form.querySelector('button');
            button.disabled = true; button.textContent = 'Salvando e gerando Pix…';
            try {
              const updatedUser = { ...user, taxId };
              await updateRemoteProfile(updatedUser);
              user.taxId = taxId;
              quote.payment = await createRemotePixPayment(quote.id);
              saveState(); close(); renderClient(user, view);
              document.querySelector(`[data-view-ticket="${ticket.id}"]`)?.click();
            } catch (error) {
              alert(error.message); button.disabled = false; button.textContent = 'Salvar e gerar Pix';
            }
          });
        });
        return;
      }
      await createPayment(event.currentTarget);
    });
    detail.querySelector('[data-copy-pix]')?.addEventListener('click', async event => {
      const field = detail.querySelector('[data-pix-code]');
      try {
        await copyPixCode(field);
        event.currentTarget.textContent = 'Código copiado';
        setTimeout(() => { if (event.currentTarget?.isConnected) event.currentTarget.textContent = 'Copiar código Pix'; }, 2200);
      } catch {
        field?.focus();
        field?.select();
        field?.setSelectionRange(0, field.value.length);
        alert('Não foi possível copiar automaticamente. O código ficou selecionado; toque nele e escolha Copiar.');
      }
    });
  }));
  document.querySelectorAll('[data-equipment]').forEach(button => button.addEventListener('click', () => go('property')));
  document.querySelectorAll('[data-interest]').forEach(button => button.addEventListener('click', async () => {
    try {
      let interest = { id:`lead-${Date.now()}`, clientId:user.id, propertyId:property.id, service:button.dataset.interest, status:'Novo interesse', createdAt:new Date().toISOString() };
      if (state.remote) interest = await createRemoteInterest(interest);
      state.leads.push(interest); saveState();
      document.querySelector('#upgrade-success').innerHTML = `<div class="success-message">${icon('check')} Interesse em <strong>${esc(button.dataset.interest)}</strong> enviado à LuxDomus.</div>`;
    } catch (error) { alert(error.message); }
  }));
  if (view === 'request') bindTicketForm(user, property);
  document.querySelectorAll('[data-document]').forEach(button => button.addEventListener('click', () => {
    const documentItem = property.documents.find(item => item.id === button.dataset.document);
    openModal(`<span class="eyebrow">${esc(documentItem.type)}</span><h2>${esc(documentItem.name)}</h2><p class="modal-copy">Documento cadastrado no passaporte de ${esc(property.name)}. O arquivo real será disponibilizado após a integração do armazenamento seguro.</p><div class="profile-detail"><div><span>Última atualização</span><strong>${formatDate(documentItem.updatedAt)}</strong></div><div><span>Visibilidade</span><strong>Cliente e equipe LuxDomus</strong></div></div><button class="button secondary full" type="button" data-modal-close>Fechar</button>`);
  }));
  const exportButton = document.querySelector('[data-export]');
  if (exportButton) exportButton.addEventListener('click', () => window.print());
}

function bindTicketForm(user, property) {
  const urgency = document.querySelector('#urgency');
  const safety = document.querySelector('#safety-alert');
  urgency.addEventListener('change', () => {
    safety.innerHTML = urgency.value.startsWith('Emergência') ? '<div class="danger-message">Desligue o disjuntor do circuito se for seguro, não toque no equipamento e, em caso de incêndio, acione o Corpo de Bombeiros pelo 193.</div>' : '';
  });
  document.querySelector('#ticket-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const files = data.getAll('files').filter(file => file?.size);
    const ticket = {
      id: `LD-${new Date().getFullYear()}-${String(state.tickets.length + 139).padStart(4,'0')}`,
      propertyId: property.id, clientId: user.id, kind: data.get('kind'), category: data.get('category'), asset: data.get('asset'), urgency: data.get('urgency'), description: data.get('description'), preferredTime: visitValue(data.get('preferredDate'), data.get('preferredTime')), status:'Aguardando triagem', createdAt:new Date().toISOString(), technician:null, scheduledAt:null, appointmentStatus:null, requestedRescheduleAt:null, attachments:[], events:[]
    };
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const created = state.remote ? await createRemoteTicket(ticket) : ticket;
      let attachmentWarning = '';
      if (files.length && state.remote) {
        try {
          const uploaded = await uploadRemoteTicketAttachments(created, files, (current,total) => { submit.textContent = `Enviando arquivo ${current} de ${total}…`; });
          created.attachments.push(...uploaded);
          created.events.push(...uploaded.map(item => attachmentEvent(item, user.id)));
        } catch (error) { attachmentWarning = ` O chamado foi criado, mas os anexos não foram enviados: ${esc(error.message)}`; }
      }
      state.tickets.push(created); saveState();
      notifyTicket(created, 'ticket_created').catch(error => console.warn('push', error));
      document.querySelector('#request-success').innerHTML = `<div class="success-message">${icon('check')} Solicitação <strong>${created.id}</strong> recebida. A equipe LuxDomus fará a triagem.${attachmentWarning}</div>`;
      form.reset(); window.scrollTo({ top:0, behavior:'smooth' });
    } catch (error) { alert(error.message); }
    finally { submit.disabled = false; }
  });
}

function renderAdmin(user, view = 'dashboard') {
  const sameScreen = activeScreen.role === 'admin' && activeScreen.userId === user.id && activeScreen.view === view;
  const expandedTicketId = sameScreen ? document.querySelector('[data-admin-ticket-detail-row]:not([hidden])')?.dataset.adminTicketDetailRow : null;
  const scrollPosition = { left:window.scrollX, top:window.scrollY };
  activeScreen = { role:'admin', userId:user.id, view };
  const nav = [
    '<span class="nav-section-label">Operação</span>', navButton('dashboard','Visão geral','dashboard',view), ...(user.role === 'admin' ? [navButton('projects','Obras','house',view)] : []), navButton('tickets','Chamados','shield',view), navButton('controls','Controles','power',view),
    '<span class="nav-section-label">Relacionamento</span>', navButton('properties','Imóveis','house',view), navButton('clients','Clientes','user',view), ...(user.role === 'admin' ? [navButton('team','Equipe','user',view)] : []),
    '<span class="nav-section-label">Gestão</span>', navButton('products','Produtos','products',view), navButton('inventory','Estoque','stock',view), navButton('finance','Financeiro','wallet',view), ...(user.role === 'admin' ? [navButton('invoices','Notas fiscais','file',view),navButton('aiSettings','Configuração da IA','power',view)] : [])
  ].join('');
  const pages = { dashboard:adminDashboard(), tickets:adminTickets(), controls:adminControls(), properties:adminProperties(), clients:adminClients(user), products:adminProducts(), inventory:adminInventory(), finance:adminFinance(view==='finance' && user.role==='admin'?renderBankStatementsPanel({state,user}):''), invoices:renderFiscalPanel({ state, user }),team:user.role === 'admin' ? renderTeamPanel({ state,user }) : '' };
  if (view === 'projects' && user.role === 'admin') pages.projects = renderProjectsPanel({ state,user,financeEntries:financeAllEntries({ includeProjects:false }) });
  if (view === 'aiSettings' && user.role === 'admin') pages.aiSettings = renderAISettings({state,user});
  const documentProject = view === 'projects' ? selectedWorkProject({state,user}) : null;
  if (documentProject) pages.projects += renderProjectDocumentsPanel({state,user,project:documentProject});
  app.innerHTML = shell({ user, roleLabel:'Equipe LuxDomus', nav, content:pages[view] || pages.dashboard });
  bindShell(next => renderAdmin(user, next));
  bindAdminActions(user, view);
  if (user.role === 'admin') document.querySelectorAll('[data-open-ai-settings]').forEach(button => button.addEventListener('click',() => renderAdmin(user,'aiSettings')));
  if (view === 'aiSettings' && user.role === 'admin') bindAISettings({state,user,openModal,rerender:() => renderAdmin(user,'aiSettings'),api:aiSettingsApi(user)});
  if (view === 'aiSettings' && user.role === 'admin') {
    document.querySelector('[data-ai-project-form]')?.addEventListener('submit',event=>{
      event.preventDefault();
      const id=new FormData(event.currentTarget).get('project');
      if (selectWorkProject({state,user},id)) {
        renderAdmin(user,'projects');
        document.querySelector('[data-project-documents]')?.scrollIntoView({block:'start'});
      }
    });
  }
  if (view === 'projects' && user.role === 'admin') bindProjectsPanel({ state,user,openModal,rerender:() => renderAdmin(user,'projects'),api:projectsApi(user),financeEntries:financeAllEntries({ includeProjects:false }) });
  if (view==='finance' && user.role==='admin') bindProjectDocumentsPanel({state,user,project:companyBankScope,openModal,rerender:()=>renderAdmin(user,'finance'),api:projectDocumentsApi(user)});
  if (documentProject) bindProjectDocumentsPanel({state,user,project:documentProject,openModal,rerender:() => renderAdmin(user,'projects'),api:projectDocumentsApi(user)});
  if (documentProject) document.querySelector('[data-project-documents-jump]')?.addEventListener('click',() => {
    document.querySelector('[data-project-documents]')?.scrollIntoView({behavior:'smooth',block:'start'});
  });
  if (view === 'team' && user.role === 'admin') bindTeamPanel({ state,user,openModal,rerender:() => renderAdmin(user,'team'),api:teamApi(user) });
  if (view === 'invoices') bindFiscalPanel({ state, user, openModal, saveState, rerender:() => renderAdmin(user, 'invoices'), refresh:async () => { const { data } = await supabase.auth.getSession(); if (data.session) Object.assign(state, await loadRemoteState(data.session)); } });
  if (expandedTicketId && state.tickets.some(ticket => ticket.id === expandedTicketId)) {
    showAdminTicket(expandedTicketId, user, view, false);
    window.scrollTo({ ...scrollPosition, behavior:'instant' });
  }
}

function renderEmployee(user, view = 'clock') {
  if (!['clock','requests','documents'].includes(view)) view = 'clock';
  activeScreen = { role:'employee',userId:user.id,view };
  const nav = [navButton('clock','Meu ponto','clock',view),navButton('requests','Minhas solicitações','calendar',view),navButton('documents','Meus documentos','file',view)].join('');
  app.innerHTML = shell({ user,roleLabel:'Funcionário',nav,content:renderEmployeePanel({ state,user,view }) });
  bindShell(next => renderEmployee(user,next));
  bindEmployeePanel({ state,user,openModal,rerender:() => renderEmployee(user,view),api:teamApi(user) });
}

function projectsApi(user) {
  const requireRemote = () => {
    if (user.role !== 'admin') throw new Error('Esta área é restrita à administração.');
    if (!state.remote) throw new Error('Entre na conta real para gerenciar suas obras.');
  };
  return {
    async createClient(draft) { requireRemote(); return persistContact(draft); },
    async saveProject(draft) { requireRemote(); return saveRemoteWorkProject(draft); },
    async saveStage(draft) { requireRemote(); return saveRemoteWorkStage(draft); },
    async linkTicket(projectId,ticketId) { requireRemote(); return linkRemoteWorkTicket(projectId,ticketId); },
    async unlinkTicket(projectId,ticketId) { requireRemote(); return unlinkRemoteWorkTicket(projectId,ticketId); },
    async saveMaterialFund(...args) { requireRemote(); return saveRemoteMaterialFund(...args); },
    async removeRecord(item,type) { requireRemote(); return removeRemoteWorkRecord(item,type); },
    async removeEntry(entry,ledger) { requireRemote(); return removeRemoteLedgerItem(entry,ledger); },
    async saveEntry(draft) { requireRemote(); return saveRemoteWorkEntry(draft); },
    async saveHours(draft) { requireRemote(); return saveRemoteWorkHours(draft); },
    async refresh() { requireRemote(); const {data,error} = await supabase.auth.getSession(); if (error || !data.session) throw new Error('Sua sessão terminou. Entre novamente.'); Object.assign(state,await loadRemoteState(data.session)); }
  };
}

function openLedgerItem(user,rerender,id,ledger,action,preferExtra=false) {
  const entry=(ledger==='work'?state.workProjectEntries:state.financialEntries)?.find(row=>row.id===id);
  if (!entry || user.role!=='admin') return;
  const ctx={state,user,openModal,rerender,api:projectsApi(user)};
  if (action==='remove') removeEntryForm(ctx,entry,ledger);
  else if (ledger==='work') entryForm(ctx,entry.projectId,id,null,preferExtra);
  else entryForm(ctx,null,null,entry,true);
}

function projectDocumentsApi(user) {
  const requireRemote = () => {
    if (user.role !== 'admin' || !state.remote) throw new Error('Entre na conta de administrador para gerenciar os documentos da obra.');
  };
  const guarded = operation => async (...args) => { requireRemote(); return operation(...args); };
  return {
    uploadDocument:guarded(uploadRemoteProjectDocument),
    getDocumentUrl:guarded(getRemoteProjectDocumentUrl),
    getDocumentFile:guarded(getRemoteProjectDocumentFile),
    parseDocument:guarded(parseProjectDocument),
    saveAnalysis:guarded(saveRemoteProjectDocumentAnalysis),
    reconcileDocument:guarded(reconcileRemoteWorkDocument),
    commitBankSelection:guarded(commitRemoteBankSelection),
    openFinanceMonth:month=>{
      financeMonthFilter=month;financeScope='general';renderAdmin(user,'finance');
      document.querySelector('.finance-metric-grid')?.scrollIntoView({block:'center'});
    },
    purgeDocument:guarded(purgeRemoteWorkDocument),
    removeLedgerEntry:(id,ledger,rerender)=>openLedgerItem(user,rerender,id,ledger,'remove'),
    applyInvoice:guarded(applyRemoteSupplierInvoice),settleInvoice:guarded(settleRemoteSupplierInvoice),
    getAIStatus:guarded(getProjectAIStatus),
    analyzeDocument:guarded(analyzeRemoteProjectDocument),
    archiveDocument:guarded(archiveRemoteProjectDocument),
    trashDocument:guarded(trashRemoteWorkDocument),
    removeEstimate:(item,rerender)=>removeWorkRecordForm({state,user,openModal,rerender,api:projectsApi(user)},'estimate',item),
    editLedgerEntry:(id,ledger,rerender,extra)=>openLedgerItem(user,rerender,id,ledger,'edit',extra),
    reviewDocument:guarded(reviewRemoteProjectDocument),
    saveEstimate:guarded(saveRemoteProjectEstimate),
    updateProjectContract:guarded(updateRemoteWorkProjectContract),
    refresh:projectsApi(user).refresh
  };
}

function aiSettingsApi(user) {
  const guarded = operation => async (...args) => {
    if (user.role !== 'admin' || !state.remote) throw new Error('Entre na conta de administrador para configurar a IA.');
    return operation(...args);
  };
  return {getConfiguration:guarded(getAIConfiguration),saveKey:guarded(saveAIKey),testConnection:guarded(testAIConnection),disableConnection:guarded(disableAIConnection)};
}

function teamApi(user) {
  const requireLocalAdmin = () => { if (user.role !== 'admin') throw new Error('Esta ação é restrita à administração.'); };
  return {
    async recordTime(draft) {
      if (!state.remote) throw new Error('Entre na conta real para registrar sua batida.');
      return recordRemoteEmployeeTime(draft);
    },
    async saveEmployee(draft) {
      if (state.remote) return saveRemoteEmployee(draft);
      requireLocalAdmin();
      const existing = state.employeeRecords.find(employee => employee.id === draft.id);
      if (existing?.userId && draft.workEmail !== existing.workEmail) throw new Error('O email já está vinculado ao acesso do funcionário.');
      if (state.employeeRecords.some(employee => employee.id !== draft.id && employee.workEmail.toLowerCase() === draft.workEmail.toLowerCase())) throw new Error('Este email já está cadastrado na equipe.');
      const saved = { id:existing?.id || crypto.randomUUID(),userId:existing?.userId || null,
        fullName:draft.fullName,workEmail:draft.workEmail,jobTitle:draft.jobTitle || '',hiredOn:draft.hiredOn || '',
        status:draft.status,scheduleNotes:draft.scheduleNotes || '',createdAt:existing?.createdAt || new Date().toISOString() };
      if (existing) Object.assign(existing,saved); else state.employeeRecords.push(saved);
      return saved;
    },
    async saveRequest(draft) {
      if (state.remote) return createRemoteEmployeeRequest(draft);
      const own = state.employeeRecords.find(employee => employee.userId === user.id && employee.status === 'active');
      if (user.role !== 'employee' || !own || own.id !== draft.employeeId || !['time_off','vacation','document'].includes(draft.kind)) throw new Error('Não foi possível enviar esta solicitação.');
      const saved = { id:crypto.randomUUID(),employeeId:own.id,kind:draft.kind,requestedOn:draft.requestedOn,
        message:draft.message,status:'pending',adminResponse:'',createdAt:new Date().toISOString() };
      state.employeeRequests.unshift(saved); return saved;
    },
    async respondRequest(id,status,response) {
      if (state.remote) return respondRemoteEmployeeRequest(id,status,response);
      requireLocalAdmin();
      const request = state.employeeRequests.find(item => item.id === id && item.status === 'pending');
      if (!request || !['approved','rejected'].includes(status)) throw new Error('Esta solicitação já foi respondida.');
      Object.assign(request,{ status,adminResponse:response }); return request;
    },
    async uploadDocument(employeeId,file,meta) {
      if (!state.remote) throw new Error('Entre na conta real para enviar documentos privados.');
      return uploadRemoteEmployeeDocument(employeeId,file,meta);
    },
    async getDocumentUrl(document) {
      if (!state.remote) throw new Error('Documentos privados estão disponíveis apenas na conta real.');
      return getRemoteEmployeeDocumentUrl(document);
    },
    async refresh() {
      if (!state.remote) { saveState(); return; }
      const { data,error } = await supabase.auth.getSession();
      if (error || !data.session) throw new Error('Sua sessão terminou. Entre novamente.');
      Object.assign(state,await loadRemoteState(data.session,{ employeeAccess:employeeAccessMode }));
    }
  };
}

function visibleTicketStatus(ticket) {
  const quote = latestQuote(ticket);
  return quote?.status === 'approved' && ticket.status === 'Orçamento enviado' ? 'Orçamento aceito' : ticket.status;
}

function adminDashboard() {
  const open = state.tickets.filter(item => item.status !== 'Concluído').length;
  const urgent = state.tickets.filter(item => item.urgency !== 'Normal' && item.status !== 'Concluído').length;
  const user = state.users.find(item => item.id === state.session?.userId);
  const firstName = String(user?.name || 'Equipe LuxDomus').trim().split(/\s+/)[0];
  const today = new Intl.DateTimeFormat('pt-BR', { timeZone:'America/Sao_Paulo', weekday:'long', day:'numeric', month:'long' }).format(new Date());
  const waiting = state.users.filter(item => item.role === 'client' && !state.properties.some(property => propertyHasMember(property, item.id)));
  const waitingCard = waiting.length ? `<section class="surface signup-queue"><div class="section-head"><div><h2>${waiting.length === 1 ? '1 cliente novo aguardando liberação' : waiting.length + ' clientes novos aguardando liberação'}</h2><p>Eles criaram a conta, mas só veem o imóvel e abrem chamados depois que você vincular um imóvel a eles.</p></div><button class="button primary" type="button" data-go-properties>${icon('house')} Vincular em Imóveis</button></div><div class="signup-queue-list">${waiting.map(item => `<div><strong>${esc(item.name || 'Sem nome')}</strong><small>${esc(item.email || '')}${item.phone ? ' · ' + esc(item.phone) : ''}</small></div>`).join('')}</div></section>` : '';
  return `
    ${pageHead('Visão geral', 'Acompanhe os atendimentos e a operação da LuxDomus.', '<button class="button primary" type="button" data-admin-new>'+icon('plus')+' Novo chamado</button>')}
    <section class="dashboard-overview"><div><span class="overview-kicker">Seu espaço de trabalho</span><h2 class="overview-title">Olá, ${esc(firstName)}.</h2><p class="overview-copy">Tudo o que você precisa acompanhar, em um só lugar.</p></div><div class="overview-meta"><span>${icon('calendar')}${esc(today)}</span><small>Atendimento e gestão LuxDomus</small></div></section>
    ${waitingCard}
    <div class="metric-grid"><article><span class="metric-icon">${icon('shield')}</span><span>Chamados abertos</span><strong>${open}</strong><small>Todos os imóveis</small></article><article><span class="metric-icon metric-icon-warning">${icon('clock')}</span><span>Alta prioridade</span><strong>${urgent}</strong><small>Precisam de atenção</small></article><article><span class="metric-icon">${icon('house')}</span><span>Imóveis cadastrados</span><strong>${state.properties.length}</strong><small>${state.properties.reduce((sum,item)=>sum+item.equipment.length,0)} equipamentos mapeados</small></article></div>
    <div class="dashboard-grid"><section class="surface"><div class="section-head"><h2>Fila de atendimento</h2><button class="button ghost" type="button" data-go-tickets>Ver todos</button></div>${ticketTable(state.tickets.slice().reverse().slice(0,5))}</section><section class="surface"><div class="section-head"><h2>Novas oportunidades</h2><span class="status soft">${state.leads.length}</span></div>${state.leads.length ? state.leads.slice().reverse().map(item => `<div class="opportunity"><div class="icon-box">${icon('spark')}</div><div><strong>${esc(item.service)}</strong><span>${esc(clientName(item.clientId))} • ${formatDate(item.createdAt)}</span></div></div>`).join('') : '<div class="empty">Nenhum interesse registrado ainda.</div>'}</section></div>`;
}

function ticketTable(tickets) {
  return `<div class="table-wrap"><table><thead><tr><th>Ocorrência</th><th>Cliente / imóvel</th><th>Categoria</th><th>Prioridade</th><th>Status</th><th></th></tr></thead><tbody>${tickets.map(ticket => `<tr data-admin-ticket-row="${ticket.id}"><td><strong>${ticket.id}</strong></td><td>${esc(clientName(ticket.clientId))}<small>${esc(propertyName(ticket.propertyId))}</small></td><td>${esc(ticket.category)}</td><td>${esc(ticket.urgency)}</td><td><span class="status ${ticket.status === 'Concluído' ? 'done' : ''}">${esc(visibleTicketStatus(ticket))}</span></td><td><button class="button ghost" type="button" data-open-admin-ticket="${ticket.id}">Abrir</button></td></tr><tr class="admin-ticket-detail-row" data-admin-ticket-detail-row="${ticket.id}" hidden><td colspan="6"><div id="admin-ticket-detail-${ticket.id}"></div></td></tr>`).join('')}</tbody></table></div>`;
}

function adminTickets() {
  return `${pageHead('Chamados', 'Todos os atendimentos organizados por imóvel e prioridade.', '<div class="page-actions"><div class="search-field">'+icon('search')+'<input id="ticket-search" type="search" placeholder="Buscar chamado"></div><button class="button primary" type="button" data-admin-new>'+icon('plus')+' Novo chamado</button></div>')}<section class="surface" id="ticket-table-container">${ticketTable(state.tickets.slice().reverse())}</section>`;
}

function controlStatusText(status) {
  return ({ accepted:'Recebido', sent:'Comando enviado', failed:'Falha no envio' })[status] || status;
}

function adminControls() {
  const controlled = state.properties.flatMap(property => property.equipment
    .filter(item => item.remoteControls?.includes('reboot'))
    .map(item => ({ ...item, property })));
  const history = controlled.flatMap(item => (item.actions || []).map(action => ({ ...action, equipment:item })))
    .sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt));
  return `${pageHead('Controles remotos', 'Reinícios protegidos, liberações do cliente e histórico técnico.', '<span class="status done">Acesso da equipe</span>')}
    <section class="surface remote-control-section admin-control-section">
      <div class="section-head"><div><h2>Equipamentos conectados</h2><p>O cliente usa uma liberação por vez. A equipe LuxDomus pode reiniciar ou liberar uma nova tentativa.</p></div><span class="status soft">${controlled.length} ${controlled.length === 1 ? 'equipamento' : 'equipamentos'}</span></div>
      ${controlled.length ? `<div class="remote-control-grid">${controlled.map(item => {
        const lastAction = [...(item.actions || [])].sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
        const coolingDown = lastAction && ['accepted','sent'].includes(lastAction.status) && Date.now() - new Date(lastAction.createdAt).getTime() < 5 * 60 * 1000;
        const available = item.clientRebootAvailable !== false;
        return `<article class="remote-control-card admin-control-card"><div class="remote-control-device"><div class="icon-box">${icon(systemIcon(item.system))}</div><div><span>${esc(item.property.name)} • ${esc(clientName(item.property.ownerId))}</span><strong>${esc(item.name)}</strong><small>${esc(item.brand)} ${esc(item.model)} • ${esc(item.location)}</small></div></div><div class="control-access-state"><span class="status ${available ? 'done' : 'warning'}">${available ? 'Cliente liberado' : 'Cliente sem nova tentativa'}</span>${lastAction ? `<small>Último comando: ${formatDateTime(lastAction.createdAt)}</small>` : '<small>Nenhum comando registrado</small>'}</div><div class="control-admin-actions"><button class="button primary" type="button" data-admin-restart-equipment="${item.id}" ${coolingDown ? 'disabled' : ''}>${icon('power')} ${coolingDown ? 'Aguarde alguns minutos' : 'Reiniciar agora'}</button><button class="button secondary" type="button" data-release-client-restart="${item.id}" ${available ? 'disabled' : ''}>${icon('check')} ${available ? 'Cliente já liberado' : 'Liberar ao cliente'}</button></div></article>`;
      }).join('')}</div>` : '<div class="empty">Nenhum equipamento possui controle remoto habilitado.</div>'}
    </section>
    <section class="surface control-history"><div class="section-head"><div><h2>Histórico de reinícios</h2><p>Registro de quem solicitou, quando e se o comando chegou ao Home Assistant.</p></div><span class="status soft">${history.length}</span></div>${history.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Imóvel</th><th>Equipamento</th><th>Solicitado por</th><th>Resultado</th></tr></thead><tbody>${history.map(action => `<tr><td>${formatDateTime(action.createdAt)}</td><td><strong>${esc(action.equipment.property.name)}</strong><small>${esc(clientName(action.equipment.property.ownerId))}</small></td><td>${esc(action.equipment.name)}</td><td>${esc(clientName(action.requestedBy))}</td><td><span class="status ${action.status === 'failed' ? 'warning' : 'done'}">${esc(controlStatusText(action.status))}</span><small>${esc(action.message || '')}</small></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nenhum reinício foi solicitado ainda.</div>'}</section>`;
}

function adminProperties() {
  const dossiers=(state.workProjects||[]).filter(work=>!work.propertyId).map(work=>({
    work,items:(state.workInvoiceCosts||[]).filter(invoice=>invoice.project_id===work.id && !invoice.entryRemoved).flatMap(invoice=>invoice.items)
  })).filter(d=>d.items.length);
  const pending=dossiers.length?`<section class="surface doc-analysis-block purchase-dossiers"><div class="section-head"><div><h2>Dossiês de obras</h2><p>Ao vincular o imóvel na obra, os itens passam a aparecer no passaporte dele.</p></div></div>${dossiers.map(({work,items})=>`<details><summary><strong>${esc(work.name)}</strong><span>${items.length} itens</span></summary>${renderPurchaseItems(items)}</details>`).join('')}</section>`:'';
  return `${pageHead('Imóveis', 'Passaportes técnicos cadastrados pela LuxDomus.', '<button class="button primary" type="button" data-add-property>'+icon('plus')+' Cadastrar imóvel</button>')}<div class="property-grid">${state.properties.map(property => `<article class="surface"><div class="property-title"><div class="icon-box">${icon('house')}</div><div><h2>${esc(property.name)}</h2><p>${esc(property.address)}</p></div></div><dl><div><dt>Responsável</dt><dd>${esc(clientName(property.ownerId))}</dd></div><div><dt>Moradores</dt><dd>${propertyMembers(property).length}</dd></div><div><dt>Equipamentos</dt><dd>${property.equipment.length}</dd></div><div><dt>Documentos</dt><dd>${property.documents.length}</dd></div></dl><button class="button secondary full" type="button" data-property-detail="${property.id}">Abrir passaporte</button></article>`).join('')}</div><div id="property-admin-detail"></div>${pending}`;
}

function adminClients(user) {
  const clients=clientDirectory(state);
  const add=user.role==='admin' ? '<button class="button primary" type="button" data-add-client>'+icon('plus')+' Novo cliente</button>' : '';
  const rows=clients.map(client => {
    const profile=client.profileId;
    const works=state.workProjects.filter(p => p.clientId===client.id || (profile && p.clientId===profile)).length;
    const properties=profile ? state.properties.filter(p => propertyHasMember(p,profile)).length : 0;
    const tickets=profile ? state.tickets.filter(t => t.clientId===profile).length : 0;
    const access=profile ? 'Conta vinculada' : client.sentAt ? 'Convite enviado' : 'Somente cadastro';
    return `<tr><td><strong>${esc(client.name)}</strong><small>${esc(client.email || 'Sem e-mail cadastrado')}</small></td><td>${esc(client.phone || '—')}</td><td>${works}</td><td>${properties}</td><td>${tickets}</td><td><span class="status ${profile ? 'done' : 'soft'}">${access}</span></td><td><button class="button ghost" type="button" data-edit-client="${esc(client.id)}">Editar</button>${client.record && !profile && state.remote ? `<button class="button secondary" type="button" data-invite-client="${esc(client.id)}">${client.sentAt ? 'Reenviar convite' : 'Convidar'}</button>` : ''}</td></tr>`;
  }).join('');
  return pageHead('Clientes','Cadastre pessoas e empresas. Libere o acesso ao portal quando quiser.',add)
    +'<div data-client-notice role="status"></div>'
    +(rows ? `<section class="surface"><div class="table-wrap"><table><thead><tr><th>Cliente</th><th>Telefone</th><th>Obras</th><th>Imóveis</th><th>Chamados</th><th>Portal do cliente</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></section>` : '<section class="surface empty-state"><h2>Nenhum cliente cadastrado</h2><p>Você pode começar só com o nome da pessoa ou da empresa.</p></section>');
}

function stockQuantity(item) { return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits:3 }).format(item.quantity)} ${esc(item.unit)}`; }
const inventoryMovementLabels = { purchase:'Compra / entrada', adjustment_in:'Ajuste de entrada', adjustment_out:'Ajuste de saída', consumption:'Uso em chamado', return:'Devolução ao estoque' };

function inventoryItemName(id) { return state.inventoryItems.find(item => item.id === id)?.name || 'Material'; }
function inventoryBalancePending(item) {
  return Number(item.quantity) === 0 && !!item.importSource && !(state.inventoryMovements || []).some(movement => movement.itemId === item.id);
}

function inventoryPurchaseDate(value) {
  const text = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}/.test(text)) return 'Data não informada';
  const date = new Date(`${text.slice(0,10)}T12:00:00`);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('pt-BR') : 'Data não informada';
}

function inventoryInvoiceMetadata(item) {
  const sources = Array.isArray(item.purchaseSources) ? item.purchaseSources.filter(source => source && typeof source === 'object' && !Array.isArray(source)) : [];
  const fields = [
    ['NCM informado na compra', item.ncm], ['CEST informado na compra', item.cest], ['GTIN / código de barras', item.gtin],
    ['Fabricante informado', item.manufacturer], ['Fornecedor da última nota', item.supplierName],
    ['CNPJ do fornecedor', item.supplierDocument], ['Código do produto no fornecedor', item.supplierProductCode],
    ['Data da última nota', item.lastPurchaseAt ? inventoryPurchaseDate(item.lastPurchaseAt) : ''],
    ['Valor unitário da última nota', item.lastPurchaseUnitCost == null ? '' : `${formatMoney(item.lastPurchaseUnitCost)} / ${item.unit}`]
  ].filter(([,value]) => value !== '' && value != null);
  if (!fields.length && !sources.length && !item.importSource) return '';
  const recent = sources.slice().sort((a,b) => String(b.issued_at || '').localeCompare(String(a.issued_at || ''))).slice(0,5);
  return `<details class="inventory-invoice-details"><summary>Dados fiscais e notas de compra</summary><p>Classificação informada pelo fornecedor na nota de compra. Quantidades compradas ficam no histórico da nota; o saldo atual muda por movimentações de estoque.</p><dl>${fields.map(([label,value]) => `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`).join('')}</dl>${recent.length ? `<h3>Notas de origem (${sources.length})</h3><ul>${recent.map(source => `<li><strong>NF-e ${esc(source.invoice_number || 'sem número')}${source.invoice_series ? ` · série ${esc(source.invoice_series)}` : ''}</strong><small>${esc(inventoryPurchaseDate(source.issued_at))}${source.invoice_item_number ? ` · item ${esc(source.invoice_item_number)}` : ''}${source.supplier_product_code ? ` · código ${esc(source.supplier_product_code)}` : ''}</small>${source.purchased_quantity != null ? `<small>${source.entry_type === 'bonus' ? 'Bonificação' : 'Compra'}: ${esc(new Intl.NumberFormat('pt-BR', { maximumFractionDigits:4 }).format(Number(source.purchased_quantity)))} ${esc(source.unit || item.unit)}${source.unit_price != null ? ` · Valor unitário na nota: ${formatMoney(source.unit_price)} / ${esc(source.unit || item.unit)}` : ''}</small>` : ''}</li>`).join('')}</ul>${sources.length > recent.length ? '<small>Exibindo as cinco referências mais recentes.</small>' : ''}` : ''}</details>`;
}

function inventoryItemsInStock() {
  return state.inventoryItems.filter(item => Number(item.quantity) > 0);
}

function inventorySearchItems(query, view = 'products') {
  const items = view === 'inventory' ? inventoryItemsInStock() : state.inventoryItems;
  const text = String(query || '').trim().toLocaleLowerCase('pt-BR');
  return items.filter(item => `${item.name} ${item.sku || ''} ${item.category || ''} ${item.unit || ''} ${item.ncm || ''} ${item.gtin || ''} ${item.supplierProductCode || ''} ${item.supplierName || ''} ${item.manufacturer || ''}`.toLocaleLowerCase('pt-BR').includes(text));
}

function productCatalogTable(items = state.inventoryItems) {
  return `<div class="table-wrap"><table><thead><tr><th>Produto / código</th><th>Fornecedor</th><th>Unidade</th><th>Saldo atual</th><th>Preço de venda</th><th>Situação</th><th></th></tr></thead><tbody>${items.map(item => {
    const pending = inventoryBalancePending(item);
    const status = !item.active ? 'Inativo' : pending ? 'Saldo a conferir' : Number(item.quantity) > 0 ? 'Disponível' : 'Sem saldo';
    return `<tr><td><strong>${esc(item.name)}</strong><small>${esc(item.sku || 'Sem código')}</small>${item.ncm ? `<small>NCM ${esc(item.ncm)}</small>` : ''}${item.gtin ? `<small>GTIN ${esc(item.gtin)}</small>` : ''}</td><td>${item.supplierName ? esc(item.supplierName) : '<small>Não informado</small>'}${item.supplierProductCode ? `<small>Código no fornecedor: ${esc(item.supplierProductCode)}</small>` : ''}</td><td>${esc(item.unit)}</td><td>${pending ? '<strong>A conferir</strong><small>Saldo ainda não informado</small>' : stockQuantity(item)}</td><td>${Number(item.salePrice) > 0 ? formatMoney(item.salePrice) : '<small>Não definido</small>'}</td><td><span class="status ${!item.active ? '' : pending ? 'warning' : Number(item.quantity) > 0 ? 'done' : 'soft'}">${status}</span></td><td><div class="inventory-actions"><button class="button ghost" type="button" data-edit-inventory="${esc(item.id)}">Editar</button><button class="button ghost" type="button" data-entry-inventory="${esc(item.id)}" ${item.active ? '' : 'disabled title="Ative o produto para registrar uma entrada"'}>Registrar entrada</button></div></td></tr>`;
  }).join('')}</tbody></table></div>`;
}

function adminProducts() {
  return `${pageHead('Produtos', 'Catálogo completo, com ou sem saldo em estoque.', `<div class="page-actions"><div class="search-field">${icon('search')}<input id="products-search" type="search" placeholder="Buscar produto, NCM ou fornecedor"></div><button class="button primary" type="button" data-add-inventory>${icon('plus')} Novo produto</button></div>`)}
    <section class="surface"><div class="section-head"><div><h2>Catálogo de produtos <span class="status soft">${state.inventoryItems.length}</span></h2><p>O produto permanece no catálogo quando o saldo chega a zero. Registre uma entrada para incluí-lo no estoque.</p><p>Produtos importados das notas entram no catálogo; saldo atual e preço de venda precisam ser definidos.</p></div></div><div id="product-table-container">${state.inventoryItems.length ? productCatalogTable() : '<div class="empty">Cadastre o primeiro produto. O saldo inicial é opcional.</div>'}</div></section>`;
}

function inventoryTable(items = inventoryItemsInStock()) {
  return `<div class="table-wrap"><table><thead><tr><th>Material</th><th>Categoria</th><th>Quantidade</th><th>Custo médio</th><th>Preço de venda</th><th>Situação</th><th></th></tr></thead><tbody>${items.map(item => {
    const balancePending = inventoryBalancePending(item);
    const low = !balancePending && item.quantity <= item.minimumQuantity;
    return `<tr><td><strong>${esc(item.name)}</strong><small>${esc(item.sku || 'Sem código')}</small>${item.ncm ? `<small>NCM ${esc(item.ncm)}</small>` : ''}${item.gtin ? `<small>GTIN ${esc(item.gtin)}</small>` : ''}${item.supplierName ? `<small>${esc(item.supplierName)}</small>` : ''}</td><td>${esc(item.category)}</td><td><strong>${balancePending ? 'A conferir' : stockQuantity(item)}</strong><small>${balancePending ? 'Saldo atual ainda não informado' : `Mínimo: ${item.minimumQuantity} ${esc(item.unit)}`}</small></td><td>${balancePending ? '<small>Não apurado</small>' : formatMoney(item.averageCost)}${item.lastPurchaseUnitCost == null ? '' : `<small>Última nota: ${formatMoney(item.lastPurchaseUnitCost)} / ${esc(item.unit)}</small>`}</td><td>${item.salePrice > 0 ? formatMoney(item.salePrice) : '<small>Não definido</small>'}</td><td><span class="status ${!item.active ? '' : balancePending || low ? 'warning' : 'done'}">${!item.active ? 'Inativo' : balancePending ? 'Saldo a conferir' : item.quantity === 0 ? 'Sem estoque' : low ? 'Estoque baixo' : 'Disponível'}</span></td><td><div class="inventory-actions"><button class="button ghost" type="button" data-move-inventory="${item.id}">Movimentar</button><button class="button ghost" type="button" data-edit-inventory="${item.id}">Editar</button></div></td></tr>`;
  }).join('')}</tbody></table></div>`;
}

function adminInventory() {
  const stocked = inventoryItemsInStock();
  const low = stocked.filter(item => item.active && Number(item.quantity) <= Number(item.minimumQuantity)).length;
  const value = stocked.reduce((sum,item) => sum + item.quantity * item.averageCost, 0);
  const movements = (state.inventoryMovements || []).slice(0,10);
  return `${pageHead('Estoque', 'Produtos com saldo positivo, entradas e retiradas dos atendimentos.', `<div class="page-actions"><div class="search-field">${icon('search')}<input id="inventory-search" type="search" placeholder="Buscar no estoque"></div><button class="button primary" type="button" data-register-inventory-entry>${icon('plus')} Registrar entrada</button></div>`)}
    <div class="metric-grid"><article><span>Produtos em estoque</span><strong>${stocked.length}</strong><small>Com saldo positivo, inclusive inativos</small></article><article><span>Valor em estoque</span><strong>${formatMoney(value)}</strong><small>Pelo custo médio dos saldos positivos</small></article><article><span>Estoque baixo</span><strong>${low}</strong><small>Ativos no mínimo ou abaixo dele</small></article></div>
    <section class="surface"><div class="section-head"><div><h2>Saldo em estoque</h2><p>Somente produtos com saldo maior que zero aparecem aqui. A quantidade muda por movimentações registradas.</p><button class="button ghost" type="button" data-go-products>Ver catálogo completo</button></div></div><div id="inventory-table-container">${stocked.length ? inventoryTable() : '<div class="empty">Nenhum produto com saldo em estoque. Registre uma entrada em um produto do catálogo para começar.</div>'}</div></section>
    <section class="surface inventory-history"><div class="section-head"><div><h2>Movimentações recentes</h2><p>Histórico preservado para conferência.</p></div></div>${movements.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Material</th><th>Movimento</th><th>Chamado</th><th>Quantidade</th><th>Custo</th></tr></thead><tbody>${movements.map(item => { const stock = state.inventoryItems.find(product => product.id === item.itemId); const outgoing = ['consumption','adjustment_out'].includes(item.type); const ticket = state.tickets.find(ticketItem => ticketItem._dbId === item.ticketId); return `<tr><td>${formatDateTime(item.createdAt)}</td><td>${esc(stock?.name || 'Material')}</td><td>${esc(inventoryMovementLabels[item.type] || item.type)}</td><td>${esc(ticket?.id || '—')}</td><td><strong class="${outgoing ? 'negative-text' : 'positive-text'}">${outgoing ? '−' : '+'} ${item.quantity} ${esc(stock?.unit || '')}</strong></td><td>${formatMoney(item.quantity * item.unitCost)}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="empty">Nenhuma movimentação registrada.</div>'}</section>`;
}

function openInventoryItemForm(itemId, user, { returnView = 'products' } = {}) {
  const destination = returnView === 'inventory' ? 'inventory' : 'products';
  const item = state.inventoryItems.find(product => product.id === itemId) || { sku:'', name:'', category:'Geral', unit:'un.', salePrice:0, minimumQuantity:0, active:true };
  openModal(`<span class="eyebrow">Produtos LuxDomus</span><h2>${itemId ? 'Editar produto' : 'Novo produto'}</h2><form id="inventory-item-form" class="form-stack"><div class="field-grid"><label>Nome do produto<input name="name" value="${esc(item.name)}" maxlength="180" required></label><label>Código / SKU<input name="sku" value="${esc(item.sku || '')}" maxlength="80" placeholder="Opcional"></label></div><div class="field-grid"><label>Categoria<input name="category" value="${esc(item.category)}" maxlength="100" required></label><label>Unidade<input name="unit" value="${esc(item.unit)}" maxlength="20" placeholder="un., m, cx." required></label></div><div class="field-grid"><label>Estoque mínimo<input name="minimumQuantity" type="number" min="0" step="0.001" value="${item.minimumQuantity || 0}"></label><label>Preço de venda<input name="salePrice" type="number" min="0" step="0.01" value="${item.salePrice || 0}"></label></div>${inventoryInvoiceMetadata(item)}${itemId ? `<label class="consent-check"><input name="active" type="checkbox" ${item.active ? 'checked' : ''}><span>Produto ativo para novas entradas</span></label>` : `<details class="inventory-initial-balance"><summary>Informar saldo inicial (opcional)</summary><p>Deixe em zero para cadastrar somente o produto. Informe uma quantidade apenas se o saldo atual já foi conferido.</p><div class="field-grid"><label>Quantidade inicial<input name="initialQuantity" type="number" min="0" step="0.001" value="0"></label><label>Custo unitário inicial<input name="initialCost" type="number" min="0" step="0.01" value="0"></label></div></details>`}<button class="button primary full" type="submit">${itemId ? 'Salvar alterações' : 'Cadastrar produto'}</button></form>`, (root, close) => {
    root.querySelector('#inventory-item-form').addEventListener('submit', async event => {
      event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
      const draft = { ...item, name:data.get('name').trim(), sku:data.get('sku').trim(), category:data.get('category').trim(), unit:data.get('unit').trim(), minimumQuantity:Number(data.get('minimumQuantity')) || 0, salePrice:Number(data.get('salePrice')) || 0, active:itemId ? data.get('active') === 'on' : true };
      const submit = form.querySelector('button'); submit.disabled = true; submit.textContent = 'Salvando…';
      try {
        let saved;
        if (state.remote) saved = itemId ? await updateRemoteInventoryItem(draft) : await createRemoteInventoryItem(draft);
        else saved = itemId ? draft : { ...draft, id:`stock-${Date.now()}`, quantity:0, averageCost:0, createdAt:new Date().toISOString(), updatedAt:new Date().toISOString() };
        const index = state.inventoryItems.findIndex(product => product.id === saved.id);
        if (index >= 0) state.inventoryItems[index] = saved; else state.inventoryItems.push(saved);
        if (!itemId && Number(data.get('initialQuantity')) > 0) await registerInventoryMovement({ itemId:saved.id, type:Number(data.get('initialCost')) > 0 ? 'purchase' : 'adjustment_in', quantity:Number(data.get('initialQuantity')), unitCost:Number(data.get('initialCost')) || null, ticketId:null, notes:'Saldo inicial' }, user);
        saveState(); close(); renderAdmin(user, destination);
      } catch (error) { alert(error.message); submit.disabled = false; submit.textContent = itemId ? 'Salvar alterações' : 'Cadastrar produto'; }
    });
  });
}

async function registerInventoryMovement(movement, user) {
  if (state.remote) {
    const result = await createRemoteInventoryMovement(movement);
    const index = state.inventoryItems.findIndex(item => item.id === result.item.id);
    if (index >= 0) state.inventoryItems[index] = result.item;
    state.inventoryMovements.unshift(result.movement);
    return;
  }
  const item = state.inventoryItems.find(product => product.id === movement.itemId); const incoming = ['purchase','adjustment_in','return'].includes(movement.type);
  if (!incoming && item.quantity < movement.quantity) throw new Error('Estoque insuficiente para esta retirada.');
  const previousQuantity = item.quantity; item.quantity += incoming ? movement.quantity : -movement.quantity;
  if (movement.type === 'purchase') item.averageCost = ((previousQuantity * item.averageCost) + (movement.quantity * movement.unitCost)) / item.quantity;
  state.inventoryMovements.unshift({ ...movement, id:`movement-${Date.now()}`, unitCost:movement.unitCost ?? item.averageCost, createdBy:user.id, createdAt:new Date().toISOString() });
}

function openInventoryMovementForm(itemId, user, { type = 'consumption', returnView = 'inventory' } = {}) {
  const item = state.inventoryItems.find(product => product.id === itemId);
  if (!item) return;
  const destination = returnView === 'products' ? 'products' : 'inventory';
  openModal(`<span class="eyebrow">${esc(item.name)}</span><h2>Movimentar estoque</h2><p class="modal-copy">${inventoryBalancePending(item) ? '<strong>Saldo a conferir</strong> — registre a quantidade conferida para iniciar o controle.' : `Saldo atual: <strong>${stockQuantity(item)}</strong>`}</p><form id="inventory-movement-form" class="form-stack"><label>Tipo de movimentação<select name="type"><option value="consumption" ${type === 'consumption' ? 'selected' : ''}>Uso em chamado</option><option value="purchase" ${type === 'purchase' ? 'selected' : ''}>Compra / entrada</option><option value="return" ${type === 'return' ? 'selected' : ''}>Devolução ao estoque</option><option value="adjustment_in" ${type === 'adjustment_in' ? 'selected' : ''}>Ajuste de entrada</option><option value="adjustment_out" ${type === 'adjustment_out' ? 'selected' : ''}>Ajuste de saída</option></select></label><div class="field-grid"><label>Quantidade<input name="quantity" type="number" min="0.001" step="0.001" required></label><label>Custo unitário<input name="unitCost" type="number" min="0" step="0.01" value="${item.averageCost || 0}"></label></div><label>Vincular ao chamado<select name="ticketId"><option value="">Sem vínculo</option>${state.tickets.slice().reverse().map(ticket => `<option value="${ticket._dbId || ticket.id}">${esc(ticket.id)} — ${esc(propertyName(ticket.propertyId))}</option>`).join('')}</select></label><label>Observação<textarea name="notes" rows="3" maxlength="1000" placeholder="Compra, instalação ou motivo do ajuste"></textarea></label><button class="button primary full" type="submit">Registrar movimentação</button><small>O uso em chamado será incluído automaticamente no custo do serviço.</small></form>`, (root, close) => {
    const form = root.querySelector('#inventory-movement-form');
    form.addEventListener('submit', async event => {
      event.preventDefault(); const data = new FormData(form); const type = data.get('type');
      if (type === 'consumption' && !data.get('ticketId')) return alert('Escolha o chamado que utilizou este material.');
      const movement = { itemId:item.id, type, quantity:Number(data.get('quantity')), unitCost:data.get('unitCost') === '' ? null : Number(data.get('unitCost')), ticketId:data.get('ticketId') || null, notes:data.get('notes').trim() };
      const submit = form.querySelector('button'); submit.disabled = true; submit.textContent = 'Registrando…';
      try { await registerInventoryMovement(movement, user); saveState(); close(); renderAdmin(user, destination); }
      catch (error) { alert(error.message); submit.disabled = false; submit.textContent = 'Registrar movimentação'; }
    });
  });
}

function openInventoryEntryPicker(user, { returnView = 'inventory' } = {}) {
  const activeItems = state.inventoryItems.filter(item => item.active);
  if (!activeItems.length) {
    renderAdmin(user, 'products');
    return;
  }
  const options = items => `<option value="">Selecione um produto</option>${items.map(item => `<option value="${esc(item.id)}">${esc(item.name)}${item.sku ? ` · ${esc(item.sku)}` : ''} · ${esc(item.unit)}</option>`).join('')}`;
  openModal(`<span class="eyebrow">Entrada no estoque</span><h2>Escolher produto do catálogo</h2><p class="modal-copy">Use o produto já cadastrado para registrar a quantidade recebida.</p><form id="inventory-entry-picker" class="form-stack"><label>Buscar produto<input name="query" type="search" placeholder="Nome, código, NCM ou fornecedor" autocomplete="off"></label><label>Produto<select name="itemId" required>${options(activeItems)}</select></label><small data-entry-picker-count>${activeItems.length} produtos ativos disponíveis.</small><button class="button primary full" type="submit">Continuar para a entrada</button></form>`, (root, close) => {
    const form = root.querySelector('#inventory-entry-picker');
    form.elements.query.addEventListener('input', () => {
      const selected = form.elements.itemId.value;
      const filtered = inventorySearchItems(form.elements.query.value).filter(item => item.active);
      form.elements.itemId.innerHTML = options(filtered);
      if (filtered.some(item => item.id === selected)) form.elements.itemId.value = selected;
      root.querySelector('[data-entry-picker-count]').textContent = filtered.length ? `${filtered.length} produtos ativos disponíveis.` : 'Nenhum produto encontrado. Tente outro termo.';
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const item = state.inventoryItems.find(product => product.id === form.elements.itemId.value && product.active);
      if (!item) return;
      close();
      openInventoryMovementForm(item.id, user, { type:'purchase', returnView });
    });
  });
}

const financeNatureLabels = {
  revenue:'Venda ou serviço', advance:'Adiantamento', material:'Material e insumos', labor:'Mão de obra',
  fuel:'Combustível', transport:'Deslocamento', tools:'Ferramentas', tax:'Impostos e taxas',
  transfer:'Transferência entre contas', loan:'Empréstimo', reimbursement:'Reembolso recebido',
  refund:'Estorno ao cliente', other:'Outro'
};
const financeStatusLabels = { paid:'Pago', pending:'Pendente', cancelled:'Cancelado' };

function monthLabel(month) {
  const [year, number] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('pt-BR', { month:'long', year:'numeric' }).format(new Date(year, number - 1, 1));
}

function financeAutomaticReceipts() {
  return state.tickets.flatMap(ticket => (ticket.quotes || []).flatMap(quote => {
    const payment = quote.payment;
    if (!payment || !['received','confirmed'].includes(payment.status)) return [];
    return [{
      id:`asaas-${payment.id}`, source:'Asaas', direction:'income', nature:'revenue',
      description:`Orçamento ${ticket.id}`, amount:Number(payment.amount), status:'paid',
      occurredOn:String(payment.paidAt || quote.respondedAt || payment.dueDate || quote.createdAt).slice(0,10),
      paidAt:payment.paidAt, ticketId:ticket._dbId, propertyId:ticket.propertyId, clientId:ticket.clientId,
      ticketCode:ticket.id, automatic:true
    }];
  }));
}

function financeInventoryCosts() {
  return (state.inventoryMovements || []).filter(item => item.type === 'consumption').map(item => {
    const stockItem = state.inventoryItems.find(stock => stock.id === item.itemId);
    const ticket = state.tickets.find(ticketItem => ticketItem._dbId === item.ticketId);
    return { id:`stock-${item.id}`, source:'Estoque', direction:'expense', nature:'material',
      description:`${stockItem?.name || 'Material'} utilizado`, amount:Number(item.quantity) * Number(item.unitCost), status:'paid',
      occurredOn:String(item.createdAt).slice(0,10), paidAt:item.createdAt, ticketId:item.ticketId,
      propertyId:ticket?.propertyId || null, clientId:ticket?.clientId || null, ticketCode:ticket?.id || '', automatic:true };
  });
}

function bankEntriesById() {
  const documents=new Map((state.workProjectDocuments || []).filter(doc=>doc.kind==='bank_statement').map(doc=>[doc.id,doc]));
  const result=new Map();
  for (const review of state.workDocumentReviews || []) {
    const doc=documents.get(review.documentId);
    if ((doc || review.bankScope) && review.action==='imported') result.set(review.financialEntryId || review.entryId,doc?.analysis?.transactions?.[review.rowIndex]?.category || 'other');
  }
  return result;
}
function financeProjectEntries(bank=bankEntriesById()) {
  return (state.workProjectEntries || []).filter(item => ['paid','pending'].includes(item.status)).map(item => {
    const project = (state.workProjects || []).find(row => row.id === item.projectId);
    return { id:`work-entry-${item.id}`,workEntryId:item.id,source:bank.has(item.id)?'Extrato':'Obras',bankCategory:bank.get(item.id),extraAmount:item.extraAmount || 0,automatic:true,direction:item.direction,
      nature:item.direction === 'income' ? (item.extraAmount && Number(item.extraAmount)===Number(item.amount) ? 'advance' : 'revenue') : item.kind === 'third_party' ? 'other' : item.kind,
      description:item.description,amount:Number(item.amount),status:item.status,occurredOn:item.occurredOn,
      paidAt:item.status === 'paid' ? item.occurredOn : null,ticketId:null,projectId:item.projectId,
      ticketCode:`Obra: ${project?.name || 'Não encontrada'}` };
  });
}

function financeAllEntries({ includeProjects = true } = {}) {
  const bank=bankEntriesById();
  const general=(state.financialEntries || []).map(item=>({...item,source:bank.has(item.id)?'Extrato':'Manual',bankCategory:bank.get(item.id),automatic:false}));
  return [...financeAutomaticReceipts(),...financeInventoryCosts(),...general,...(includeProjects?financeProjectEntries(bank):[])];
}

function financeDisplayEntries(scope) {
  const entries=financeAllEntries();
  if (scope!=='general') return entries;
  const companyDocs=new Set((state.workProjectDocuments || []).filter(d=>d.kind==='bank_statement' && d.projectId===null).map(d=>d.id));
  const companyMatches=new Set((state.workDocumentReviews || []).filter(r=>r.action==='imported' && (r.bankScope==='general' || companyDocs.has(r.documentId))).map(r=>r.entryId));
  return entries.filter(e=>!e.workEntryId || companyMatches.has(e.workEntryId));
}

function financeReceivables(scope) {
  const quotes = state.tickets.flatMap(ticket => {
    const quote = latestQuote(ticket);
    if (!quote || quote.status !== 'approved' || ['received','confirmed','refunded','cancelled'].includes(quote.payment?.status)) return [];
    return [{ id:`quote-${quote.id}`, description:`Orçamento ${ticket.id}`, amount:Number(quote.payment?.amount || quote.total), dueDate:quote.payment?.dueDate || quote.validUntil, ticketCode:ticket.id }];
  });
  const manual = (state.financialEntries || []).filter(item => item.direction === 'income' && item.status === 'pending').map(item => ({ id:item.id, description:item.description, amount:item.amount, dueDate:item.dueDate, ticketCode:state.tickets.find(ticket => ticket._dbId === item.ticketId)?.id || '' }));
  const projects = financeProjectEntries().filter(item => item.direction === 'income' && item.status === 'pending')
    .map(item => ({ ...item,dueDate:item.occurredOn }));
  return [...quotes, ...manual, ...(scope==='general'?[]:projects)];
}

function financeMonthData(month = financeMonthFilter, scope='all') {
  const entries = financeDisplayEntries(scope).filter(item => String(item.occurredOn || item.paidAt || '').slice(0,7) === month && item.status !== 'cancelled');
  const received = entries.filter(item => item.direction === 'income' && item.status === 'paid' && ['revenue','advance'].includes(item.nature)).reduce((sum,item) => sum + Number(item.amount), 0);
  const expenses = entries.filter(item => item.direction === 'expense' && item.status === 'paid').reduce((sum,item) => sum + Number(item.amount), 0);
  const movements = entries.filter(item => item.direction === 'income' && item.status === 'paid' && !['revenue','advance'].includes(item.nature)).reduce((sum,item) => sum + Number(item.amount), 0);
  const receivable = financeReceivables(scope).reduce((sum,item) => sum + Number(item.amount), 0);
  const cash=entries.filter(e=>e.status==='paid' && e.source!=='Estoque');
  const sumCents=direction=>cash.filter(e=>e.direction===direction).reduce((sum,e)=>sum+Math.round(Number(e.amount)*100),0);
  const inCents=sumCents('income'),outCents=sumCents('expense');
  return { entries, received, expenses, movements, receivable, result:received - expenses, cashIn:inCents/100,cashOut:outCents/100,cashNet:(inCents-outCents)/100 };
}

function financeChart() {
  const current = new Date(`${financeMonthFilter}-01T12:00:00`);
  const months = Array.from({ length:6 }, (_, index) => {
    const date = new Date(current.getFullYear(), current.getMonth() - (5 - index), 1);
    const key = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;
    return { key, label:new Intl.DateTimeFormat('pt-BR', { month:'short' }).format(date).replace('.',''), ...financeMonthData(key,financeScope) };
  });
  const ceiling = Math.max(1, ...months.flatMap(item => [item.cashIn, item.cashOut]));
  return `<div class="finance-chart" aria-label="Entradas e despesas dos últimos seis meses">${months.map(item => `<div class="finance-chart-column"><div class="finance-bars"><i class="finance-bar income" style="height:${Math.max(item.cashIn ? 5 : 0, item.cashIn / ceiling * 100)}%" title="Entradas: ${formatMoney(item.cashIn)}"></i><i class="finance-bar expense" style="height:${Math.max(item.cashOut ? 5 : 0, item.cashOut / ceiling * 100)}%" title="Despesas: ${formatMoney(item.cashOut)}"></i></div><strong>${esc(item.label)}</strong></div>`).join('')}</div><div class="finance-legend"><span><i class="income"></i> Entradas</span><span><i class="expense"></i> Despesas</span></div>`;
}

function financeJobResults() {
  const entries = financeAllEntries().filter(item => item.status === 'paid' && item.ticketId);
  return state.tickets.map(ticket => {
    const linked = entries.filter(item => item.ticketId === ticket._dbId);
    const income = linked.filter(item => item.direction === 'income' && ['revenue','advance'].includes(item.nature)).reduce((sum,item) => sum + Number(item.amount), 0);
    const expense = linked.filter(item => item.direction === 'expense').reduce((sum,item) => sum + Number(item.amount), 0);
    return { ticket, income, expense, result:income-expense, hasData:linked.length > 0 };
  }).filter(item => item.hasData).sort((a,b) => Math.max(...financeAllEntries().filter(item => item.ticketId === b.ticket._dbId).map(item => new Date(item.paidAt || item.occurredOn).getTime()),0) - Math.max(...financeAllEntries().filter(item => item.ticketId === a.ticket._dbId).map(item => new Date(item.paidAt || item.occurredOn).getTime()),0));
}

function financeRowActions(item) {
  if (item.workEntryId || item.source==='Extrato') {
    const ledger=item.workEntryId?'work':'general', id=esc(item.workEntryId || item.id);
    return `<div class="finance-row-actions"><button class="button ghost" type="button" data-ledger-edit="${id}" data-ledger="${ledger}">${item.workEntryId?'Editar':'Material extra'}</button>
      <button class="button ghost danger" type="button" data-ledger-remove="${id}" data-ledger="${ledger}">Excluir</button></div>`;
  }
  if (item.automatic) return '<small>Automático</small>';
  return `<div class="finance-row-actions"><button class="button ghost" type="button" data-edit-financial-entry="${esc(item.id)}">Editar</button>
    <button class="button ghost danger" type="button" data-delete-financial-entry="${esc(item.id)}">Excluir</button></div>`;
}

function adminFinance(bankPanel='') {
  const month = financeMonthData(financeMonthFilter,financeScope);
  const ledger = month.entries.sort((a,b) => String(b.occurredOn).localeCompare(String(a.occurredOn)));
  const jobs = financeJobResults();
  const bankMovements=ledger.filter(item=>item.source==='Extrato' && item.status==='paid');
  const bankTotal=direction=>bankMovements.filter(item=>item.direction===direction).reduce((total,item)=>total+Math.round(item.amount*100),0)/100;
  const bankIncome=bankTotal('income'),bankExpense=bankTotal('expense');
  return `${pageHead('Financeiro', 'Entradas, saídas e saldo da LuxDomus.', `<div class="page-actions"><input class="month-filter" id="finance-month" type="month" value="${financeMonthFilter}"><button class="button secondary" type="button" data-finance-extra>Lançar material extra</button><button class="button primary" type="button" data-add-financial-entry>${icon('plus')} Novo lançamento</button></div>`)}
    <div class="finance-scope" role="group" aria-label="Visão do financeiro">
      <button type="button" data-finance-scope="general" aria-pressed="${financeScope==='general'}">Financeiro geral</button>
      <button type="button" data-finance-scope="all" aria-pressed="${financeScope==='all'}">Consolidado com obras</button></div>
    <div class="finance-metric-grid"><article><span>Entradas no caixa</span><strong>${formatMoney(month.cashIn)}</strong><small>${esc(monthLabel(financeMonthFilter))}</small></article><article><span>Saídas do caixa</span><strong>${formatMoney(month.cashOut)}</strong><small>Pagamentos do mês</small></article><article class="${month.cashNet<0?'negative':'positive'}"><span>Saldo do período</span><strong>${formatMoney(month.cashNet)}</strong><small>Entradas menos saídas</small></article><article><span>A receber</span><strong>${formatMoney(month.receivable)}</strong><small>Orçamentos e entradas pendentes</small></article></div>
    ${bankPanel}
    <div class="finance-layout"><section class="surface"><div class="section-head"><div><h2>Movimento mensal</h2><p>Últimos seis meses</p></div></div>${financeChart()}</section><section class="surface"><div class="section-head"><div><h2>Resultado por serviço</h2><p>Recebido menos despesas vinculadas</p></div></div>${jobs.length ? `<div class="finance-job-list">${jobs.slice(0,6).map(item => `<article><div><strong>${esc(item.ticket.id)} · ${esc(propertyName(item.ticket.propertyId))}</strong><small>${esc(item.ticket.description)}</small></div><span class="${item.result < 0 ? 'negative-text' : 'positive-text'}">${formatMoney(item.result)}</span></article>`).join('')}</div>` : '<div class="empty">Vincule despesas aos chamados para acompanhar o resultado de cada serviço.</div>'}</section></div>
    <section class="surface finance-ledger"><div class="section-head"><div><h2>Lançamentos de ${esc(monthLabel(financeMonthFilter))}</h2><p>Entradas e saídas do período, com a origem de cada lançamento.</p></div></div>${bankMovements.length?`<dl class="bank-posted-totals"><div><dt>Entradas de extratos</dt><dd class="positive-text">${formatMoney(bankIncome)}</dd></div><div><dt>Saídas de extratos</dt><dd class="negative-text">${formatMoney(bankExpense)}</dd></div><div><dt>Saldo dos lançamentos de extratos</dt><dd>${formatMoney(bankIncome-bankExpense)}</dd></div></dl>`:''}${ledger.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Descrição</th><th>Classificação</th><th>Origem</th><th>Status</th><th>Valor</th><th></th></tr></thead><tbody>${ledger.map(item => `<tr><td>${formatDate(`${item.occurredOn}T12:00:00`)}</td><td><strong>${esc(item.description)}</strong>${item.ticketCode || item.ticketId ? `<small>${esc(item.ticketCode || state.tickets.find(ticket => ticket._dbId === item.ticketId)?.id || '')}</small>` : ''}</td><td>${esc(financeNatureLabels[item.nature] || 'Outro')}${item.extraAmount ? `<small>Materiais extras · ${formatMoney(item.extraAmount)}</small>` : ''}${item.bankCategory && item.direction==='expense' && ['restaurant','market','third_party'].includes(item.bankCategory)?`<small>${esc({restaurant:'Alimentação',market:'Mercado',third_party:'Terceiros'}[item.bankCategory])}</small>`:''}</td><td>${esc(item.source)}</td><td><span class="status ${item.status === 'paid' ? 'done' : ''}">${esc(financeStatusLabels[item.status] || item.status)}</span></td><td><strong class="${item.direction === 'expense' ? 'negative-text' : 'positive-text'}">${item.direction === 'expense' ? '− ' : '+ '}${formatMoney(item.amount)}</strong></td><td>${financeRowActions(item)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nenhum lançamento neste mês. Pagamentos confirmados pelo Asaas aparecerão aqui automaticamente.</div>'}</section>`;
}

function financeNatureOptions(direction, selected = '') {
  const values = direction === 'expense' ? ['material','labor','fuel','transport','tools','tax','refund','other'] : ['revenue','advance','transfer','loan','reimbursement','other'];
  return values.map(value => `<option value="${value}" ${value === selected ? 'selected' : ''}>${esc(financeNatureLabels[value])}</option>`).join('');
}

function openFinancialEntryForm(entryId, user) {
  const entry = (state.financialEntries || []).find(item => item.id === entryId) || { direction:'expense', nature:'material', description:'', amount:'', status:'paid', occurredOn:localDateInput(), dueDate:'', ticketId:'', notes:'' };
  openModal(`<span class="eyebrow">Controle financeiro</span><h2>${entryId ? 'Editar lançamento' : 'Novo lançamento'}</h2><form id="financial-entry-form" class="form-stack"><div class="field-grid"><label>Tipo<select name="direction"><option value="expense" ${entry.direction === 'expense' ? 'selected' : ''}>Despesa</option><option value="income" ${entry.direction === 'income' ? 'selected' : ''}>Entrada manual</option></select></label><label>Classificação<select name="nature"></select></label></div><label>Descrição<input name="description" value="${esc(entry.description)}" maxlength="240" placeholder="Ex.: materiais para instalação" required></label><div class="field-grid"><label>Valor (R$)<input name="amount" type="number" min="0.01" step="0.01" value="${esc(entry.amount)}" required></label><label>Situação<select name="status"><option value="paid" ${entry.status === 'paid' ? 'selected' : ''}>Pago</option><option value="pending" ${entry.status === 'pending' ? 'selected' : ''}>Pendente</option><option value="cancelled" ${entry.status === 'cancelled' ? 'selected' : ''}>Cancelado</option></select></label></div><div class="field-grid"><label>Data do lançamento<input name="occurredOn" type="date" value="${esc(entry.occurredOn)}" required></label><label>Vencimento (opcional)<input name="dueDate" type="date" value="${esc(entry.dueDate || '')}"></label></div><label>Vincular a um chamado (opcional)<select name="ticketId"><option value="">Sem vínculo</option>${state.tickets.slice().reverse().map(ticket => `<option value="${ticket._dbId || ticket.id}" ${(entry.ticketId === (ticket._dbId || ticket.id)) ? 'selected' : ''}>${esc(ticket.id)} — ${esc(propertyName(ticket.propertyId))}</option>`).join('')}</select></label><label>Observações (opcional)<textarea name="notes" rows="3" maxlength="1000">${esc(entry.notes || '')}</textarea></label><button class="button primary full" type="submit">${entryId ? 'Salvar alterações' : 'Adicionar lançamento'}</button><small>Pagamentos feitos pelo Asaas não precisam ser lançados manualmente.</small></form>`, (root, close) => {
    const form = root.querySelector('#financial-entry-form');
    const updateNatures = () => { form.elements.nature.innerHTML = financeNatureOptions(form.elements.direction.value, entry.nature); };
    form.elements.direction.addEventListener('change', () => { entry.nature = ''; updateNatures(); });
    updateNatures();
    form.addEventListener('submit', async event => {
      event.preventDefault(); const data = new FormData(form); const ticket = state.tickets.find(item => (item._dbId || item.id) === data.get('ticketId'));
      const draft = { ...entry, direction:data.get('direction'), nature:data.get('nature'), description:data.get('description').trim(), amount:Number(data.get('amount')), status:data.get('status'), occurredOn:data.get('occurredOn'), dueDate:data.get('dueDate') || null, paidAt:data.get('status') === 'paid' ? (entry.paidAt || new Date().toISOString()) : null, ticketId:ticket?._dbId || null, propertyId:ticket?.propertyId || null, clientId:ticket?.clientId || null, notes:data.get('notes').trim() };
      const submit = form.querySelector('button[type="submit"]'); submit.disabled = true; submit.textContent = 'Salvando…';
      try {
        let saved;
        if (state.remote) saved = entryId ? await updateRemoteFinancialEntry(draft) : await createRemoteFinancialEntry(draft);
        else saved = { ...draft, id:entryId || `financial-${Date.now()}`, createdBy:user.id, createdAt:entry.createdAt || new Date().toISOString(), updatedAt:new Date().toISOString() };
        const index = state.financialEntries.findIndex(item => item.id === saved.id);
        if (index >= 0) state.financialEntries[index] = saved; else state.financialEntries.unshift(saved);
        saveState(); close(); renderAdmin(user, 'finance');
      } catch (error) { alert(error.message); submit.disabled = false; submit.textContent = entryId ? 'Salvar alterações' : 'Adicionar lançamento'; }
    });
  });
}

function clientName(id) { return state.users.find(item => item.id === id)?.name || 'Cliente'; }
function propertyName(id) { return state.properties.find(item => item.id === id)?.name || 'Imóvel'; }
function propertyMembers(property) { return [...new Set(property.memberIds || [property.ownerId])]; }
function propertyHasMember(property, userId) { return propertyMembers(property).includes(userId); }

function bindAdminActions(user, view) {
  const go = next => renderAdmin(user, next);
  document.querySelectorAll('[data-go-tickets]').forEach(button => button.addEventListener('click', () => go('tickets')));
  document.querySelectorAll('[data-admin-new]').forEach(button => button.addEventListener('click', () => openAdminTicketForm(user, view)));
  document.querySelectorAll('[data-go-properties]').forEach(button => button.addEventListener('click', () => go('properties')));
  document.querySelectorAll('[data-open-admin-ticket]').forEach(button => button.addEventListener('click', () => showAdminTicket(button.dataset.openAdminTicket, user, view)));
  document.querySelectorAll('[data-admin-restart-equipment]').forEach(button => button.addEventListener('click', async () => {
    const equipment = state.properties.flatMap(property => property.equipment).find(item => item.id === button.dataset.adminRestartEquipment);
    if (!equipment || !confirm(`Reiniciar ${equipment.name} agora? O comando ficará registrado no histórico.`)) return;
    button.disabled = true; button.textContent = 'Enviando comando…';
    try {
      if (!state.remote) throw new Error('O controle remoto exige conexão com o aplicativo.');
      const result = await requestRemoteEquipmentRestart(equipment.id);
      equipment.actions = [result.action, ...(equipment.actions || [])];
      renderAdmin(user, 'controls');
      alert('Comando enviado ao Home Assistant.');
    } catch (error) { alert(error.message); button.disabled = false; button.innerHTML = `${icon('power')} Reiniciar agora`; }
  }));
  document.querySelectorAll('[data-release-client-restart]').forEach(button => button.addEventListener('click', async () => {
    const equipment = state.properties.flatMap(property => property.equipment).find(item => item.id === button.dataset.releaseClientRestart);
    if (!equipment || !confirm(`Liberar um novo reinício de ${equipment.name} para o cliente?`)) return;
    button.disabled = true; button.textContent = 'Liberando…';
    try {
      if (!state.remote) throw new Error('A liberação exige conexão com o aplicativo.');
      const permission = await releaseRemoteClientRestart(equipment.id);
      equipment.clientRebootAvailable = permission.clientRebootAvailable;
      equipment.controlPermissionUpdatedAt = permission.updatedAt;
      renderAdmin(user, 'controls');
      alert('Novo reinício liberado para o cliente.');
    } catch (error) { alert(error.message); button.disabled = false; button.innerHTML = `${icon('check')} Liberar ao cliente`; }
  }));
  const search = document.querySelector('#ticket-search');
  if (search) search.addEventListener('input', () => {
    const query = search.value.toLowerCase();
    const filtered = state.tickets.filter(ticket => `${ticket.id} ${clientName(ticket.clientId)} ${propertyName(ticket.propertyId)} ${ticket.category} ${ticket.status}`.toLowerCase().includes(query));
    document.querySelector('#ticket-table-container').innerHTML = ticketTable(filtered.slice().reverse());
    document.querySelectorAll('[data-open-admin-ticket]').forEach(button => button.addEventListener('click', () => showAdminTicket(button.dataset.openAdminTicket, user, view)));
  });
  document.querySelectorAll('[data-property-detail]').forEach(button => button.addEventListener('click', () => {
    const property = state.properties.find(item => item.id === button.dataset.propertyDetail);
    document.querySelector('#property-admin-detail').innerHTML = `<section class="surface inline-admin"><div class="section-head"><div><h2>${esc(property.name)}</h2><p>${esc(property.address)} • responsável ${esc(clientName(property.ownerId))}</p></div><div class="page-actions"><button class="button secondary" type="button" data-manage-residents="${property.id}">Gerenciar moradores</button><button class="button secondary" type="button" data-edit-property="${property.id}">Editar imóvel</button></div></div><div class="resident-list">${propertyMembers(property).map(id => `<div class="resident-row"><span>${esc(clientName(id))}</span><strong>${id === property.ownerId ? 'Responsável' : 'Morador'}</strong></div>`).join('')}</div><div class="section-head"><div><h2>Dispositivos e equipamentos</h2><p>${property.equipment.length} itens cadastrados</p></div><button class="button primary" type="button" data-add-equipment="${property.id}">${icon('plus')} Cadastrar dispositivo</button></div>${property.equipment.length ? `<div class="system-grid">${property.equipment.map(item => `<button type="button" data-edit-equipment="${item.id}">${icon(systemIcon(item.system))}<span>${esc(item.system)}</span><small>${esc(item.name)}${item.location ? ` • ${esc(item.location)}` : ''}</small></button>`).join('')}</div>` : '<div class="empty">Nenhum dispositivo cadastrado neste imóvel.</div>'}</section>${renderPurchaseItems(property.purchaseItems)}`;
    document.querySelector('[data-edit-property]').addEventListener('click', () => openPropertyEditForm(property.id, user, view));
    document.querySelector('[data-manage-residents]').addEventListener('click', () => openResidentsForm(property.id, user, view));
    document.querySelector('[data-add-equipment]').addEventListener('click', () => openEquipmentForm(property.id, null, user, view));
    document.querySelectorAll('[data-edit-equipment]').forEach(item => item.addEventListener('click', () => openEquipmentForm(property.id, item.dataset.editEquipment, user, view)));
  }));
  document.querySelectorAll('[data-add-property]').forEach(button => button.addEventListener('click', () => openPropertyForm(user, view)));
  document.querySelectorAll('[data-add-client]').forEach(button => button.addEventListener('click', () => openClientForm(user, view)));
  document.querySelectorAll('[data-edit-client]').forEach(button => button.addEventListener('click', () => openClientEditForm(button.dataset.editClient, user, view)));
  document.querySelectorAll('[data-invite-client]').forEach(button => button.addEventListener('click',() => openClientEditForm(button.dataset.inviteClient,user,view,true)));
  document.querySelectorAll('[data-finance-scope]').forEach(button=>button.addEventListener('click',()=>{
    financeScope=button.dataset.financeScope==='all'?'all':'general';
    renderAdmin(user,'finance');
  }));
  document.querySelector('#finance-month')?.addEventListener('change', event => {
    financeMonthFilter = event.currentTarget.value || localDateInput().slice(0,7);
    renderAdmin(user, 'finance');
  });
  document.querySelector('[data-finance-extra]')?.addEventListener('click',()=>{
    if (!state.workProjects?.length) {openModal('<h2>Material extra</h2><p class="modal-copy">Cadastre uma obra para vincular este valor.</p>');return;}
    entryForm({state,user,openModal,rerender:()=>renderAdmin(user,'finance'),api:projectsApi(user)},null,null,null,true);
  });
  document.querySelectorAll('[data-add-financial-entry]').forEach(button => button.addEventListener('click', () => openFinancialEntryForm(null, user)));
  document.querySelectorAll('[data-edit-financial-entry]').forEach(button => button.addEventListener('click', () => openFinancialEntryForm(button.dataset.editFinancialEntry, user)));
  for (const action of ['edit','remove']) {
    document.querySelectorAll(`[data-ledger-${action}]`).forEach(button=>button.addEventListener('click',()=>{
      openLedgerItem(user,()=>renderAdmin(user,'finance'),button.getAttribute(`data-ledger-${action}`),button.dataset.ledger,action);
    }));
  }
  document.querySelectorAll('[data-delete-financial-entry]').forEach(button => button.addEventListener('click', async () => {
    const entryId = button.dataset.deleteFinancialEntry;
    const entry = state.financialEntries.find(item => item.id === entryId);
    if (entry && state.remote) {openLedgerItem(user,()=>renderAdmin(user,'finance'),entryId,'general','remove');return;}
    if (!entry || !confirm(`Excluir o lançamento "${entry.description}"?`)) return;
    try {
      if (state.remote) await deleteRemoteFinancialEntry(entryId);
      state.financialEntries = state.financialEntries.filter(item => item.id !== entryId);
      saveState(); renderAdmin(user, 'finance');
    } catch (error) { alert(error.message); }
  }));
  const bindInventoryRows = (root = document) => {
    root.querySelectorAll('[data-move-inventory]').forEach(button => button.addEventListener('click', () => openInventoryMovementForm(button.dataset.moveInventory, user, { returnView:view })));
    root.querySelectorAll('[data-edit-inventory]').forEach(button => button.addEventListener('click', () => openInventoryItemForm(button.dataset.editInventory, user, { returnView:view })));
    root.querySelectorAll('[data-entry-inventory]').forEach(button => button.addEventListener('click', () => {
      if (state.inventoryItems.find(item => item.id === button.dataset.entryInventory)?.active) openInventoryMovementForm(button.dataset.entryInventory, user, { type:'purchase', returnView:view });
    }));
  };
  document.querySelectorAll('[data-add-inventory]').forEach(button => button.addEventListener('click', () => openInventoryItemForm(null, user, { returnView:view })));
  document.querySelectorAll('[data-register-inventory-entry]').forEach(button => button.addEventListener('click', () => openInventoryEntryPicker(user, { returnView:view })));
  document.querySelectorAll('[data-go-products]').forEach(button => button.addEventListener('click', () => go('products')));
  bindInventoryRows();
  for (const [inputId, containerId, searchView, table] of [['inventory-search','inventory-table-container','inventory',inventoryTable], ['products-search','product-table-container','products',productCatalogTable]]) {
    document.querySelector(`#${inputId}`)?.addEventListener('input', event => {
      const filtered = inventorySearchItems(event.currentTarget.value, searchView);
      const container = document.querySelector(`#${containerId}`);
      container.innerHTML = filtered.length ? table(filtered) : `<div class="empty">${searchView === 'inventory' ? 'Nenhum produto com saldo encontrado no estoque.' : 'Nenhum produto encontrado no catálogo.'}</div>`;
      bindInventoryRows(container);
    });
  }
}

async function persistContact(draft) {
  const saved=state.remote ? await saveClientRecord(draft) : {...draft,record:true};
  state.clientRecords ||= [];
  const index=state.clientRecords.findIndex(c => c.id===saved.id);
  if(index<0) state.clientRecords.push(saved); else state.clientRecords[index]=saved;
  if(saved.profileId) {
    const profile=state.users.find(p => p.id===saved.profileId);
    if(profile) Object.assign(profile,{name:saved.name,phone:saved.phone,taxId:saved.taxId});
  }
  saveState();
  return saved;
}

function openClientForm(user, view, existing=null, inviteFocus=false) {
  if(user.role!=='admin') return;
  let client=existing || {id:crypto.randomUUID(),name:'',email:'',phone:'',taxId:''};
  const canInvite=state.remote && !client.profileId;
  openModal(`<h2>${existing ? 'Editar cliente' : 'Novo cliente'}</h2><p class="modal-copy">Só o nome é obrigatório. O convite dá acesso ao portal do cliente.</p>
    <form id="client-record-form" class="form-stack"><div data-client-error role="alert" hidden></div>
    <label>Nome da pessoa ou empresa<input name="name" value="${esc(client.name)}" maxlength="180" autocomplete="off" required></label>
    <label>E-mail ${client.profileId ? 'de acesso' : '(opcional)'}<input name="email" type="email" autocomplete="off" maxlength="254" value="${esc(client.email || '')}" ${client.profileId ? 'readonly' : ''}></label>
    <label>Telefone (opcional)<input name="phone" type="tel" maxlength="60" value="${esc(client.phone || '')}"></label>
    ${existing ? `<label>CPF ou CNPJ (opcional)<input name="taxId" value="${esc(formatTaxId(client.taxId || ''))}" inputmode="numeric" autocomplete="off"></label>` : ''}
    <button class="button primary full" type="submit">Salvar cadastro</button>
    ${canInvite ? `<button class="button secondary full" type="submit" name="action" value="invite">${client.sentAt ? 'Salvar e reenviar convite' : 'Salvar e enviar convite por e-mail'}</button>` : ''}</form>`, (root,close) => {
    const form=root.querySelector('#client-record-form');
    if(inviteFocus) requestAnimationFrame(() => form.elements.email.focus());
    let busy=false;
    form.addEventListener('submit',async event => {
      event.preventDefault(); if(busy) return;
      const send=canInvite && event.submitter?.value==='invite';
      const data=new FormData(form);
      const name=data.get('name').trim(),email=data.get('email').trim().toLowerCase(),phone=data.get('phone').trim(),taxId=taxDigits(data.get('taxId') || '');
      const errorBox=form.querySelector('[data-client-error]');
      const showError=message => {errorBox.className='danger-message';errorBox.textContent=message;errorBox.hidden=false;};
      if(!name) {showError('Informe o nome do cliente.');form.elements.name.focus();return;}
      if(send && !email) {showError('Informe o e-mail que deve receber o convite.');form.elements.email.focus();return;}
      if(taxId && !validTaxId(taxId)) {showError('Informe um CPF ou CNPJ válido.');return;}
      busy=true;errorBox.hidden=true;
      const buttons=form.querySelectorAll('button[type="submit"]');buttons.forEach(b => b.disabled=true);
      let saved=false;
      try {
        client=await persistContact({...client,name,email,phone,taxId});saved=true;
        let message='Cadastro salvo.';
        if(send) {
          const mode=await sendClientInvitation(client.id);
          client.sentAt=new Date().toISOString();client.pendingEmail=client.email;
          message=mode==='login' ? 'Link de acesso enviado para '+email+'. O cliente pode usar a senha que já tem.' : 'Convite enviado para '+email+'. O cliente poderá definir a própria senha.';
        }
        close();renderAdmin(user,view);
        const notice=document.querySelector('[data-client-notice]');
        if(notice) {notice.className='success-message';notice.textContent=message;}
      } catch(error) { showError((saved ? 'Cadastro salvo. ' : '')+error.message); }
      finally {busy=false;buttons.forEach(b => b.disabled=false);}
    });
  });
}

function openClientEditForm(clientId, user, view, inviteFocus=false) {
  const record=state.clientRecords.find(item => item.id===clientId);
  if(record) return openClientForm(user,view,record,inviteFocus);
  const client = state.users.find(item => item.id === clientId);
  openModal(`<span class="eyebrow">Cliente</span><h2>Editar cadastro</h2><form id="client-edit-form" class="form-stack"><label>Nome completo<input name="name" value="${esc(client.name)}" required></label><label>E-mail<input value="${esc(client.email)}" disabled><small>O e-mail de acesso é alterado pela autenticação.</small></label><label>Telefone<input name="phone" value="${esc(client.phone || '')}" inputmode="tel"></label><label>CPF ou CNPJ<input name="taxId" value="${esc(formatTaxId(client.taxId || ''))}" inputmode="numeric" autocomplete="off" placeholder="Somente para cobranças"><small>Exigido pelo Asaas para gerar Pix.</small></label><button class="button primary full" type="submit">Salvar alterações</button></form>`, (root, close) => {
    root.querySelector('#client-edit-form').addEventListener('submit', async event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      const taxId = taxDigits(data.get('taxId'));
      if (taxId && !validTaxId(taxId)) { alert('Informe um CPF ou CNPJ válido.'); return; }
      const updated={...client,name:data.get('name').trim(),phone:data.get('phone').trim(),taxId};
      try { if (state.remote) await updateRemoteProfile(updated); Object.assign(client,updated); saveState(); close(); renderAdmin(user, view); }
      catch (error) { alert(error.message); }
    });
  });
}

function openPropertyForm(user, view) {
  const clients = state.users.filter(item => item.role === 'client');
  openModal(`<span class="eyebrow">Passaporte digital</span><h2>Cadastrar imóvel</h2><form id="property-create-form" class="form-stack"><label>Cliente<select name="ownerId" required>${clients.map(client => `<option value="${client.id}">${esc(client.name)} — ${esc(client.email)}</option>`).join('')}</select></label><label>Nome do imóvel<input name="name" placeholder="Ex.: Casa Itapema" required></label><label>Cidade e estado<input name="address" placeholder="Ex.: Itapema, SC" required></label><label>Origem da indicação<input name="partner" placeholder="Construtora, arquiteto ou cliente"></label><button class="button primary full" type="submit">${icon('plus')} Criar passaporte</button></form>`, (root, close) => {
    root.querySelector('#property-create-form').addEventListener('submit', async event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      let property = { id:`prop-${Date.now()}`, ownerId:data.get('ownerId'), memberIds:[data.get('ownerId')], access:[{ userId:data.get('ownerId'), accessLevel:'owner' }], name:data.get('name').trim(), address:data.get('address').trim(), partner:data.get('partner').trim() || 'Contato direto', deliveredAt:new Date().toISOString().slice(0,10), equipment:[], documents:[] };
      try { if (state.remote) property = await createRemoteProperty(property); state.properties.push(property); saveState(); close(); renderAdmin(user, view); }
      catch (error) { alert(error.message); }
    });
  });
}

function openPropertyEditForm(propertyId, user, view) {
  const property = state.properties.find(item => item.id === propertyId);
  const clients = state.users.filter(item => item.role === 'client');
  openModal(`<span class="eyebrow">Passaporte digital</span><h2>Editar imóvel</h2><form id="property-edit-form" class="form-stack"><label>Cliente<select name="ownerId" required>${clients.map(client => `<option value="${client.id}" ${client.id === property.ownerId ? 'selected' : ''}>${esc(client.name)}</option>`).join('')}</select></label><label>Nome do imóvel<input name="name" value="${esc(property.name)}" required></label><label>Cidade e estado<input name="address" value="${esc(property.address)}" required></label><label>Origem da indicação<input name="partner" value="${esc(property.partner || '')}"></label><label>Data de entrega<input name="deliveredAt" type="date" value="${esc(String(property.deliveredAt).slice(0,10))}"></label><button class="button primary full" type="submit">Salvar alterações</button></form>`, (root, close) => {
    root.querySelector('#property-edit-form').addEventListener('submit', async event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      Object.assign(property, { ownerId:data.get('ownerId'), name:data.get('name').trim(), address:data.get('address').trim(), partner:data.get('partner').trim() || 'Contato direto', deliveredAt:data.get('deliveredAt') || property.deliveredAt });
      property.memberIds = [...new Set([property.ownerId, ...propertyMembers(property)])];
      try { if (state.remote) await updateRemoteProperty(property); saveState(); close(); renderAdmin(user, view); }
      catch (error) { alert(error.message); }
    });
  });
}

function openResidentsForm(propertyId, user, view) {
  const property = state.properties.find(item => item.id === propertyId);
  const clients = state.users.filter(item => item.role === 'client');
  const available = clients.filter(client => !propertyHasMember(property, client.id));
  openModal(`<span class="eyebrow">Acessos do imóvel</span><h2>Moradores de ${esc(property.name)}</h2><p class="modal-copy">Cada morador usa seu próprio e-mail e senha.</p><div class="resident-list">${propertyMembers(property).map(id => `<div class="resident-row"><div><strong>${esc(clientName(id))}</strong><small>${esc(state.users.find(item => item.id === id)?.email || '')}</small></div>${id === property.ownerId ? '<span class="status">Responsável</span>' : `<button class="button ghost" type="button" data-remove-resident="${id}">Remover</button>`}</div>`).join('')}</div>${available.length ? `<form id="resident-add-form" class="form-stack"><label>Adicionar morador<select name="userId">${available.map(client => `<option value="${client.id}">${esc(client.name)} — ${esc(client.email)}</option>`).join('')}</select></label><button class="button primary full" type="submit">Vincular ao imóvel</button></form>` : '<div class="empty">Todos os clientes cadastrados já estão vinculados.</div>'}`, (root, close) => {
    root.querySelectorAll('[data-remove-resident]').forEach(button => button.addEventListener('click', async () => {
      if (!confirm(`Remover o acesso de ${clientName(button.dataset.removeResident)} deste imóvel?`)) return;
      try {
        if (state.remote) await removeRemotePropertyAccess(property.id, button.dataset.removeResident);
        property.memberIds = propertyMembers(property).filter(id => id !== button.dataset.removeResident);
        property.access = (property.access || []).filter(item => item.userId !== button.dataset.removeResident);
        close(); renderAdmin(user, view);
      } catch (error) { alert(error.message); }
    }));
    root.querySelector('#resident-add-form')?.addEventListener('submit', async event => {
      event.preventDefault(); const userId = new FormData(event.currentTarget).get('userId');
      try {
        if (state.remote) await addRemotePropertyAccess(property.id, userId, 'resident');
        property.memberIds = [...new Set([...propertyMembers(property), userId])];
        property.access = [...(property.access || []).filter(item => item.userId !== userId), { userId, accessLevel:'resident' }];
        close(); renderAdmin(user, view);
      } catch (error) { alert(error.message); }
    });
  });
}

function openEquipmentForm(propertyId, equipmentId, user, view) {
  const property = state.properties.find(item => item.id === propertyId);
  const equipment = property.equipment.find(item => item.id === equipmentId);
  const systemOptions = ['Automação','Elétrica','Segurança','Rede e Wi‑Fi','Interfonia','Energia solar','Carregador veicular','Climatização','Áudio e vídeo','Cortinas','Outro'];
  openModal(`<span class="eyebrow">Passaporte técnico</span><h2>${equipment ? 'Editar dispositivo' : 'Cadastrar dispositivo'}</h2><p class="modal-copy">${esc(property.name)}</p><form id="equipment-form" class="form-stack"><div class="field-grid"><label>Sistema<select name="system" required>${systemOptions.map(option => `<option ${option === equipment?.system ? 'selected' : ''}>${esc(option)}</option>`).join('')}</select></label><label>Status<select name="status"><option ${equipment?.status === 'Cadastrado' ? 'selected' : ''}>Cadastrado</option><option ${equipment?.status === 'Garantia ativa' ? 'selected' : ''}>Garantia ativa</option><option ${equipment?.status === 'Monitorável' ? 'selected' : ''}>Monitorável</option><option ${equipment?.status === 'Manutenção necessária' ? 'selected' : ''}>Manutenção necessária</option></select></label></div><label>Nome do dispositivo<input name="name" value="${esc(equipment?.name || '')}" placeholder="Ex.: NVR Intelbras 16 canais" required></label><div class="field-grid"><label>Marca<input name="brand" value="${esc(equipment?.brand || '')}" placeholder="Intelbras"></label><label>Modelo<input name="model" value="${esc(equipment?.model || '')}"></label></div><label>Número de série<input name="serialNumber" value="${esc(equipment?.serialNumber || '')}"></label><div class="field-grid"><label>Localização<input name="location" value="${esc(equipment?.location === 'Não informado' ? '' : equipment?.location || '')}" placeholder="Rack técnico, garagem..."></label><label>Circuito ou identificação<input name="circuit" value="${esc(equipment?.circuit || '')}" placeholder="QDC-01 / C12"></label></div><div class="field-grid"><label>Data da instalação<input name="installedAt" type="date" value="${esc(String(equipment?.installedAt || '').slice(0,10))}"></label><label>Garantia até<input name="warrantyUntil" type="date" value="${esc(String(equipment?.warrantyUntil || '').slice(0,10))}"></label></div><button class="button primary full" type="submit">${equipment ? 'Salvar alterações' : 'Cadastrar dispositivo'}</button>${equipment ? '<button class="button danger full" type="button" data-delete-equipment>Remover dispositivo</button>' : ''}</form>`, (root, close) => {
    root.querySelector('#equipment-form').addEventListener('submit', async event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      const values = { system:data.get('system'), status:data.get('status'), name:data.get('name').trim(), brand:data.get('brand').trim(), model:data.get('model').trim(), serialNumber:data.get('serialNumber').trim(), location:data.get('location').trim() || 'Não informado', circuit:data.get('circuit').trim(), installedAt:data.get('installedAt'), warrantyUntil:data.get('warrantyUntil') };
      try {
        if (equipment) {
          Object.assign(equipment, values);
          if (state.remote) await updateRemoteEquipment(equipment);
        } else {
          let created = { id:`eq-${Date.now()}`, ...values };
          if (state.remote) created = await createRemoteEquipment(property.id, created);
          property.equipment.push(created);
        }
        saveState(); close(); renderAdmin(user, view);
      } catch (error) { alert(error.message); }
    });
    root.querySelector('[data-delete-equipment]')?.addEventListener('click', async () => {
      if (!confirm(`Remover ${equipment.name} do passaporte deste imóvel?`)) return;
      try {
        if (state.remote) await deleteRemoteEquipment(equipment.id);
        property.equipment = property.equipment.filter(item => item.id !== equipment.id);
        saveState(); close(); renderAdmin(user, view);
      } catch (error) { alert(error.message); }
    });
  });
}

function openAdminTicketForm(user, view) {
  const clients = state.users.filter(item => item.role === 'client');
  openModal(`<span class="eyebrow">Atendimento interno</span><h2>Novo chamado</h2><form id="admin-ticket-form" class="form-stack"><label>Cliente<select name="clientId" id="modal-client" required>${clients.map(client => `<option value="${client.id}">${esc(client.name)}</option>`).join('')}</select></label><label>Imóvel<select name="propertyId" id="modal-property" required></select></label><label>Categoria<select name="category"><option>Elétrica</option><option>Segurança</option><option>Rede e Wi‑Fi</option><option>Automação</option><option>Energia solar</option><option>Carregador veicular</option><option>Outro</option></select></label><label>Descrição<textarea name="description" rows="3" required></textarea></label><label>Prioridade<select name="urgency"><option>Normal</option><option>Alta</option><option>Emergência — há risco elétrico</option></select></label><button class="button primary full" type="submit">${icon('plus')} Abrir chamado</button></form>`, (root, close) => {
    const clientSelect = root.querySelector('#modal-client');
    const propertySelect = root.querySelector('#modal-property');
    const syncProperties = () => {
      const options = state.properties.filter(property => propertyHasMember(property, clientSelect.value));
      propertySelect.innerHTML = options.map(property => `<option value="${property.id}">${esc(property.name)}</option>`).join('');
    };
    clientSelect.addEventListener('change', syncProperties); syncProperties();
    root.querySelector('#admin-ticket-form').addEventListener('submit', async event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      if (!data.get('propertyId')) return alert('Cadastre primeiro um imóvel para este cliente.');
      let ticket = { id:`LD-${new Date().getFullYear()}-${String(state.tickets.length + 139).padStart(4,'0')}`, propertyId:data.get('propertyId'), clientId:data.get('clientId'), kind:'Atendimento interno', category:data.get('category'), asset:'A definir na triagem', urgency:data.get('urgency'), description:data.get('description').trim(), preferredTime:'A combinar', status:'Aguardando triagem', createdAt:new Date().toISOString(), technician:user.name };
      try { if (state.remote) ticket = await createRemoteTicket(ticket); state.tickets.push(ticket); saveState(); notifyTicket(ticket, 'ticket_created').catch(error => console.warn('push', error)); close(); renderAdmin(user, view); }
      catch (error) { alert(error.message); }
    });
  });
}

function quoteItemRow(item = {}) {
  return `<div class="quote-item-row"><label>Tipo<select data-quote-type><option value="service">Serviço</option><option value="material">Material</option><option value="visit">Visita</option><option value="other">Outro</option></select></label><label class="quote-description">Descrição<input data-quote-description value="${esc(item.description || '')}" placeholder="Ex.: instalação e configuração" required></label><label>Qtd.<input data-quote-quantity type="number" min="0.001" step="0.001" value="${item.quantity || 1}" required></label><label>Unidade<input data-quote-unit value="${esc(item.unit || 'un.')}" maxlength="20" required></label><label>Valor unitário<input data-quote-price type="number" min="0" step="0.01" value="${item.unitPrice ?? ''}" placeholder="0,00" required></label><button class="button ghost quote-remove" type="button" data-remove-quote-item aria-label="Remover item">×</button></div>`;
}

function openQuoteModal(ticket, user, view) {
  const defaultValidity = localDateInput(new Date(Date.now() + 7 * 86400000));
  openModal(`<span class="eyebrow">${esc(ticket.id)}</span><h2>Novo orçamento</h2><form id="quote-form" class="form-stack"><div class="quote-editor-head"><strong>Itens do orçamento</strong><button class="button secondary" type="button" data-add-quote-item>${icon('plus')} Adicionar item</button></div><div id="quote-editor-items">${quoteItemRow({ description:'Mão de obra', quantity:1, unit:'serviço' })}</div><div class="quote-editor-fields"><label>Desconto (R$)<input name="discount" type="number" min="0" step="0.01" value="0"></label><label>Validade<input name="validUntil" type="date" min="${localDateInput()}" value="${defaultValidity}"></label></div><label>Observações<textarea name="notes" rows="3" placeholder="Condições, prazo de execução ou informações importantes"></textarea></label><div class="quote-editor-total"><span>Total do orçamento</span><strong data-quote-total>${formatMoney(0)}</strong></div><div class="quote-editor-actions"><button class="button primary full" type="submit" data-send="true">Enviar ao cliente</button></div><small>Ao enviar, o cliente receberá uma notificação e poderá aprovar ou pedir revisão.</small></form>`, (root, close) => {
    const itemsRoot = root.querySelector('#quote-editor-items');
    const form = root.querySelector('#quote-form');
    const calculate = () => {
      const subtotal = [...itemsRoot.querySelectorAll('.quote-item-row')].reduce((sum, row) => sum + (Number(row.querySelector('[data-quote-quantity]').value) || 0) * (Number(row.querySelector('[data-quote-price]').value) || 0), 0);
      const total = Math.max(0, subtotal - (Number(form.elements.discount.value) || 0));
      root.querySelector('[data-quote-total]').textContent = formatMoney(total);
    };
    const bindRows = () => {
      itemsRoot.querySelectorAll('input,select').forEach(input => { input.removeEventListener('input', calculate); input.addEventListener('input', calculate); });
      itemsRoot.querySelectorAll('[data-remove-quote-item]').forEach(button => button.onclick = () => {
        if (itemsRoot.querySelectorAll('.quote-item-row').length === 1) return alert('O orçamento precisa ter ao menos um item.');
        button.closest('.quote-item-row').remove(); calculate();
      });
    };
    root.querySelector('[data-add-quote-item]').addEventListener('click', () => { itemsRoot.insertAdjacentHTML('beforeend', quoteItemRow()); bindRows(); });
    form.elements.discount.addEventListener('input', calculate); bindRows(); calculate();
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const send = event.submitter?.dataset.send === 'true';
      const items = [...itemsRoot.querySelectorAll('.quote-item-row')].map((row, index) => ({
        item_type:row.querySelector('[data-quote-type]').value,
        description:row.querySelector('[data-quote-description]').value.trim(),
        quantity:Number(row.querySelector('[data-quote-quantity]').value),
        unit:row.querySelector('[data-quote-unit]').value.trim(),
        unit_price:Number(row.querySelector('[data-quote-price]').value), sort_order:index
      }));
      if (items.some(item => !item.description || !item.unit || item.quantity <= 0 || item.unit_price < 0)) return alert('Revise os itens e os valores do orçamento.');
      const data = new FormData(form); const discount = Number(data.get('discount')) || 0;
      const subtotal = items.reduce((sum, item) => sum + item.quantity * item.unit_price, 0);
      if (subtotal <= 0 || discount > subtotal) return alert('O total precisa ser maior que zero e o desconto não pode superar o subtotal.');
      const submit = event.submitter; submit.disabled = true; submit.textContent = send ? 'Enviando…' : 'Salvando…';
      try {
        let quote;
        if (state.remote) quote = await saveRemoteQuote(ticket._dbId, { items, discount, validUntil:data.get('validUntil'), notes:data.get('notes').trim(), send });
        else quote = { id:`quote-${Date.now()}`, ticketId:ticket._dbId, version:(latestQuote(ticket)?.version || 0) + 1, status:send ? 'sent' : 'draft', subtotal, discount, total:subtotal-discount, validUntil:data.get('validUntil'), notes:data.get('notes').trim(), createdBy:user.id, createdAt:new Date().toISOString(), items:items.map(item => ({ itemType:item.item_type, description:item.description, quantity:item.quantity, unit:item.unit, unitPrice:item.unit_price, sortOrder:item.sort_order })) };
        ticket.quotes = [quote, ...(ticket.quotes || [])];
        if (send) { ticket.status = 'Orçamento enviado'; notifyTicket(ticket, 'quote_sent').catch(error => console.warn('push', error)); }
        saveState(); close(); renderAdmin(user, view);
      } catch (error) { alert(error.message); submit.disabled = false; submit.textContent = send ? 'Enviar ao cliente' : 'Salvar rascunho'; }
    });
  });
}

function openServiceOrderModal(ticket, user, view) {
  const order = ticket.serviceOrder || { workSummary:'', technicalNotes:'', checklist:[], materials:[], laborMinutes:0, warrantyDays:90, technicianName:ticket.technician || user.name };
  const checklistText = (order.checklist || []).map(item => item.label || item).join('\n');
  const stockMaterials = (state.inventoryMovements || []).filter(item => item.type === 'consumption' && item.ticketId === ticket._dbId).map(item => {
    const stock = state.inventoryItems.find(product => product.id === item.itemId);
    return { description:stock?.name || 'Material do estoque', quantity:item.quantity, unit:stock?.unit || 'un.' };
  });
  const materialsText = ((order.materials || []).length ? order.materials : stockMaterials).map(item => `${item.description} | ${item.quantity} | ${item.unit}`).join('\n');
  openModal(`<span class="eyebrow">${esc(ticket.id)}</span><h2>Ordem de serviço</h2><form id="service-order-form" class="form-stack"><label>Resumo do trabalho executado<textarea name="workSummary" rows="4" maxlength="2000" placeholder="Explique o diagnóstico e o que foi realizado" required>${esc(order.workSummary)}</textarea></label><label>Checklist da execução<textarea name="checklist" rows="4" placeholder="Um item por linha&#10;Teste de funcionamento&#10;Organização do quadro&#10;Orientação ao cliente">${esc(checklistText)}</textarea><small>Escreva uma atividade concluída por linha.</small></label><label>Materiais utilizados<textarea name="materials" rows="4" placeholder="Descrição | quantidade | unidade&#10;Cabo de rede CAT6 | 20 | m">${esc(materialsText)}</textarea><small>Use uma linha por material. Quantidade e unidade são opcionais.</small></label><div class="field-grid"><label>Tempo de trabalho (horas)<input name="laborHours" type="number" min="0" max="1666" step="0.25" value="${order.laborMinutes ? order.laborMinutes / 60 : 0}"></label><label>Garantia do serviço (dias)<input name="warrantyDays" type="number" min="0" max="3650" value="${order.warrantyDays ?? 90}"></label></div><label>Técnico responsável<input name="technicianName" value="${esc(order.technicianName || ticket.technician || user.name)}" maxlength="160" required></label><label>Observações técnicas<textarea name="technicalNotes" rows="3" maxlength="4000" placeholder="Medições, recomendações ou cuidados futuros">${esc(order.technicalNotes || '')}</textarea></label><label>Fotos finais (opcional)<input name="files" type="file" accept="image/*,video/*" multiple></label><div class="service-order-actions"><button class="button secondary" type="submit" data-order-status="draft">Salvar rascunho</button><button class="button primary" type="submit" data-order-status="completed">Concluir e enviar ao cliente</button></div><small>Depois do aceite do cliente, a ordem de serviço ficará bloqueada para edição.</small></form>`, (root, close) => {
    root.querySelector('#service-order-form').addEventListener('submit', async event => {
      event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); const status = event.submitter?.dataset.orderStatus || 'draft';
      const checklist = String(data.get('checklist') || '').split('\n').map(value => value.trim()).filter(Boolean).map(label => ({ label, done:status === 'completed' }));
      const materials = String(data.get('materials') || '').split('\n').map(value => value.trim()).filter(Boolean).map(line => {
        const [description, quantity = '1', unit = 'un.'] = line.split('|').map(value => value.trim());
        return { description, quantity:quantity || '1', unit:unit || 'un.' };
      }).filter(item => item.description);
      const files = data.getAll('files').filter(file => file?.size);
      const draft = { ...order, status, workSummary:data.get('workSummary').trim(), technicalNotes:data.get('technicalNotes').trim(), checklist, materials, laborMinutes:Math.round((Number(data.get('laborHours')) || 0) * 60), warrantyDays:Number(data.get('warrantyDays')) || 0, technicianName:data.get('technicianName').trim(), completedAt:status === 'completed' ? (order.completedAt || new Date().toISOString()) : null };
      if (status === 'completed' && !checklist.length) return alert('Inclua ao menos um item no checklist antes de concluir.');
      const submit = event.submitter; submit.disabled = true; submit.textContent = status === 'completed' ? 'Concluindo…' : 'Salvando…';
      try {
        if (state.remote) ticket.serviceOrder = await saveRemoteServiceOrder(ticket._dbId, draft);
        else ticket.serviceOrder = { ...draft, id:order.id || `order-${Date.now()}`, createdBy:user.id, createdAt:order.createdAt || new Date().toISOString(), updatedAt:new Date().toISOString(), acceptance:null };
        if (files.length && state.remote) {
          const uploaded = await uploadRemoteTicketAttachments(ticket, files, (current,total) => { submit.textContent = `Enviando foto ${current} de ${total}…`; });
          ticket.attachments = [...(ticket.attachments || []), ...uploaded];
          ticket.events = [...(ticket.events || []), ...uploaded.map(item => attachmentEvent(item, user.id))];
        }
        if (status === 'completed') {
          ticket.status = 'Concluído'; ticket.technician = draft.technicianName;
          if (state.remote) {
            await updateRemoteTicket(ticket);
            ticket.events = [...(ticket.events || []), await createRemoteTicketEvent(ticket, 'Ordem de serviço concluída e enviada para aceite do cliente', 'service_order_completed')];
          }
          notifyTicket(ticket, 'ticket_updated').catch(error => console.warn('push', error));
        }
        saveState(); close(); renderAdmin(user, view);
      } catch (error) { alert(error.message); submit.disabled = false; submit.textContent = status === 'completed' ? 'Concluir e enviar ao cliente' : 'Salvar rascunho'; }
    });
  });
}

function showAdminTicket(id, user, view, shouldScroll = true) {
  const ticket = state.tickets.find(item => item.id === id);
  document.querySelectorAll('[data-admin-ticket-detail-row]').forEach(row => { row.hidden = row.dataset.adminTicketDetailRow !== id; });
  const target = document.querySelector(`#admin-ticket-detail-${id}`);
  target.innerHTML = `<section class="inline-admin"><div class="section-head"><div><span class="eyebrow">${ticket.id}</span><h2>${esc(ticket.description)}</h2></div><div class="page-actions"><span class="status">${esc(ticket.urgency)}</span><button class="button danger" type="button" data-delete-admin-ticket>Excluir chamado</button></div></div><div class="detail-grid"><div><span>Cliente</span><strong>${esc(clientName(ticket.clientId))}</strong></div><div><span>Imóvel</span><strong>${esc(propertyName(ticket.propertyId))}</strong></div><div><span>Equipamento</span><strong>${esc(ticket.asset)}</strong></div><div><span>Preferência</span><strong>${esc(visitText(ticket.preferredTime))}</strong></div></div><section class="appointment-admin"><div class="section-head"><div><h3>Agendamento da visita</h3><p>${ticket.scheduledAt ? `${esc(visitText(ticket.scheduledAt))} • ${esc(appointmentLabels[ticket.appointmentStatus] || 'Aguardando confirmação')}` : 'Defina a data e avise o cliente.'}${ticket.requestedRescheduleAt ? `<br>Cliente sugeriu: <strong>${esc(visitText(ticket.requestedRescheduleAt))}</strong>` : ''}</p></div></div><div class="appointment-schedule"><label>Data<input id="admin-visit-date" type="date" min="${localDateInput()}" value="${ticket.scheduledAt ? localDateInput(ticket.scheduledAt) : ''}"></label><label>Horário<input id="admin-visit-time" type="time" value="${ticket.scheduledAt ? localTimeInput(ticket.scheduledAt) : ''}"></label><button class="button gold" type="button" data-schedule-visit>${ticket.scheduledAt ? 'Atualizar e avisar' : 'Agendar e avisar'}</button></div></section>${renderAdminQuote(ticket)}${renderAdminServiceOrder(ticket)}<div class="ticket-tools"><label>Status<select id="admin-status"><option>Aguardando triagem</option><option>Contato realizado</option><option>Visita agendada</option><option>Orçamento enviado</option><option>Orçamento aceito</option><option>Em atendimento</option><option>Concluído</option></select></label><label>Técnico responsável<input id="admin-technician" value="${esc(ticket.technician || '')}" placeholder="Nome do técnico"></label><button class="button primary" id="save-ticket" type="button">Salvar situação</button></div>${renderTicketAttachments(ticket)}${renderTicketTimeline(ticket)}<form id="ticket-update-form" class="form-stack ticket-update-form"><h3>Nova atualização</h3><label>Mensagem para o histórico<textarea name="message" rows="3" placeholder="Ex.: visita confirmada para amanhã às 14h"></textarea></label><label>Adicionar fotos ou vídeos<input name="files" type="file" accept="image/*,video/*" multiple></label><button class="button secondary" type="submit">Registrar atualização</button><small>A mensagem e os anexos ficam visíveis ao cliente.</small></form></section>`;
  target.querySelector('#admin-status').value = visibleTicketStatus(ticket);
  bindAttachmentLinks(target);
  target.querySelector('[data-create-quote]').addEventListener('click', () => openQuoteModal(ticket, user, view));
  target.querySelector('[data-edit-service-order]')?.addEventListener('click', () => openServiceOrderModal(ticket, user, view));
  target.querySelector('[data-schedule-visit]').addEventListener('click', async () => {
    const date = target.querySelector('#admin-visit-date').value; const time = target.querySelector('#admin-visit-time').value;
    if (!date || !time) return alert('Escolha a data e o horário da visita.');
    const previous = { scheduledAt:ticket.scheduledAt, appointmentStatus:ticket.appointmentStatus, requestedRescheduleAt:ticket.requestedRescheduleAt, status:ticket.status };
    ticket.scheduledAt = visitValue(date, time); ticket.appointmentStatus = 'pending'; ticket.requestedRescheduleAt = null; ticket.status = 'Visita agendada';
    try {
      if (state.remote) await updateRemoteTicket(ticket);
      notifyTicket(ticket, 'visit_scheduled').catch(error => console.warn('push', error));
      saveState(); renderAdmin(user, view);
    } catch (error) { Object.assign(ticket, previous); alert(error.message); }
  });
  target.querySelector('#save-ticket').addEventListener('click', async () => {
    const previousStatus = ticket.status;
    ticket.status = target.querySelector('#admin-status').value;
    ticket.technician = target.querySelector('#admin-technician').value.trim() || null;
    try {
      if (state.remote) await updateRemoteTicket(ticket);
      notifyTicket(ticket, 'ticket_updated').catch(error => console.warn('push', error));
      if (previousStatus !== ticket.status) ticket.events = [...(ticket.events || []), { id:`local-status-${Date.now()}`, ticketId:ticket._dbId, authorId:user.id, eventType:'status_changed', message:'Status atualizado', data:{ from:previousStatus, to:Object.keys(timelineStatus).find(key => timelineStatus[key] === ticket.status) || ticket.status }, createdAt:new Date().toISOString() }];
      saveState(); renderAdmin(user, view);
    }
    catch (error) { ticket.status = previousStatus; alert(error.message); }
  });
  target.querySelector('#ticket-update-form').addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const message = data.get('message').trim();
    const files = data.getAll('files').filter(file => file?.size);
    if (!message && !files.length) return alert('Escreva uma atualização ou selecione ao menos um arquivo.');
    const submit = event.currentTarget.querySelector('button');
    submit.disabled = true; submit.textContent = 'Registrando…';
    try {
      if (!state.remote) throw new Error('As atualizações exigem a conexão com o aplicativo.');
      if (message) ticket.events = [...(ticket.events || []), await createRemoteTicketEvent(ticket, message)];
      if (files.length) {
        const uploaded = await uploadRemoteTicketAttachments(ticket, files, (current,total) => { submit.textContent = `Enviando ${current} de ${total}…`; });
        ticket.attachments = [...(ticket.attachments || []), ...uploaded];
        ticket.events = [...(ticket.events || []), ...uploaded.map(item => attachmentEvent(item, user.id))];
      }
      notifyTicket(ticket, 'ticket_updated').catch(error => console.warn('push', error));
      renderAdmin(user, view);
    } catch (error) { alert(error.message); submit.disabled = false; submit.textContent = 'Registrar atualização'; }
  });
  target.querySelector('[data-delete-admin-ticket]').addEventListener('click', async () => {
    if (!confirm(`Excluir o chamado ${ticket.id}? Ele sairá das listas, mas continuará recuperável.`)) return;
    try {
      if (state.remote) await softDeleteRemoteTicket(ticket._dbId);
      state.tickets = state.tickets.filter(item => item.id !== ticket.id);
      saveState(); renderAdmin(user, view);
    } catch (error) { alert(error.message); }
  });
  if (shouldScroll) target.scrollIntoView({ behavior:'smooth', block:'nearest' });
}

async function connectRemoteSession(session) {
  app.innerHTML = '<main class="login-page"><section class="login-card"><h2>Carregando seu acesso…</h2><p>Conectando ao passaporte digital do imóvel.</p></section></main>';
  try {
    Object.assign(state, await loadRemoteState(session,{ employeeAccess:employeeAccessMode }));
    // New client accounts: carry the WhatsApp typed at sign-up into the profile.
    const me = state.users.find(user => user.id === session.user.id);
    const signupPhone = String(session.user.user_metadata?.phone || '').trim().slice(0, 30);
    if (me && me.role === 'client' && !me.phone && signupPhone) {
      const { error } = await supabase.from('profiles').update({ phone: signupPhone }).eq('id', me.id);
      if (!error) me.phone = signupPhone;
    }
    render();
    startRealtimeSync(session);
    if (state.users.find(user => user.id === session.user.id)?.role !== 'employee') syncPushSubscription().then(refreshPushButton).catch(error => console.warn('push_sync', error));
  } catch (error) {
    state.session = null; state.remote = false;
    renderLogin();
    document.querySelector('#auth-message').innerHTML = `<div class="danger-message">O banco ainda não está preparado: ${esc(error.message)}</div>`;
  }
}

function stopRealtimeSync() {
  if (realtimeTimer) clearTimeout(realtimeTimer);
  realtimeTimer = null;
  realtimeSession = null;
  if (realtimeChannel) supabase.removeChannel(realtimeChannel).catch(() => {});
  realtimeChannel = null;
}

function scheduleRealtimeRefresh(delay = 350) {
  if (!realtimeSession) return;
  if (realtimeTimer) clearTimeout(realtimeTimer);
  realtimeTimer = setTimeout(refreshFromRealtime, delay);
}

async function refreshFromRealtime() {
  realtimeTimer = null;
  if (!realtimeSession || realtimeRefreshing) return;
  const editing = activeScreen.view === 'request' || document.querySelector('.modal-backdrop,.app-shell.sidebar-open') ||
    ['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName || '');
  if (editing) return;
  realtimeRefreshing = true;
  try {
    Object.assign(state, await loadRemoteState(realtimeSession));
    const user = state.users.find(item => item.id === activeScreen.userId);
    if (!user) return;
    if (user.role === 'employee') renderEmployee(user,activeScreen.role === 'employee' ? activeScreen.view : 'clock');
    else if (activeScreen.role === 'admin') renderAdmin(user, activeScreen.view || 'dashboard');
    else renderClient(user, activeScreen.view || 'home');
  } catch (error) {
    console.warn('realtime_refresh', error);
  } finally {
    realtimeRefreshing = false;
  }
}

function startRealtimeSync(session) {
  stopRealtimeSync();
  realtimeSession = session;
  realtimeChannel = supabase
    .channel(`luxdomus-live-${session.user.id}-${Date.now()}`)
    .on('postgres_changes', { event:'*', schema:'public' }, () => scheduleRealtimeRefresh())
    .subscribe(status => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') console.warn('realtime_status', status);
    });
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) scheduleRealtimeRefresh(100);
});

let recoveryAccountId=null;
supabase.auth.onAuthStateChange((event,session) => {
  if(event==='PASSWORD_RECOVERY' && session?.user?.id) {
    recoveryAccountId=session.user.id;
    renderPasswordReset('recovery',recoveryAccountId);
  }
});

async function bootstrap() {
  const incoming=window.luxDomusAuthReturn;
  delete window.luxDomusAuthReturn;
  const { data } = await supabase.auth.getSession();
  if (incoming?.error || (incoming?.purpose && !incoming.matches(data.session))) {
    history.replaceState({},document.title,location.pathname);
    renderLogin();
    document.querySelector('#auth-message').innerHTML='<div class="danger-message">Este link expirou ou já foi usado. Peça um novo convite à LuxDomus ou use Esqueci minha senha.</div>';
    return;
  }
  if(incoming?.purpose) return renderPasswordReset(incoming.purpose,data.session.user.id);
  if(recoveryAccountId && recoveryAccountId===data.session?.user?.id) return renderPasswordReset('recovery',recoveryAccountId);
  if (data.session) return connectRemoteSession(data.session);
  if (state.session?.remote) state.session = null;
  render();
}

if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
bootstrap();
