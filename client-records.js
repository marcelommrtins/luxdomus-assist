import { supabase } from './supabase.js?v=47';

export function clientDirectory(state) {
  const records = state.clientRecords || [];
  const linked = new Set(records.map(r => r.profileId).filter(Boolean));
  const invited = new Set(records.filter(r => r.pendingEmail && !r.profileId).map(r => r.pendingEmail));
  const legacy = (state.users || []).filter(user => user.role === 'client' && !linked.has(user.id)
    && (!invited.has(user.email?.toLowerCase()) || (state.workProjects || []).some(p => p.clientId === user.id)
      || (state.properties || []).some(p => p.ownerId === user.id || p.memberIds?.includes(user.id))
      || (state.tickets || []).some(t => t.clientId === user.id)))
    .map(user => ({...user,profileId:user.id,record:false}));
  return [...records,...legacy].sort((a,b) => a.name.localeCompare(b.name,'pt-BR'));
}

export function projectClient(state,id) {
  if (!id) return null;
  return (state.clientRecords || []).find(r => r.id===id || r.profileId===id)
    || (state.users || []).find(user => user.role==='client' && user.id===id);
}

function fromRow(row) {
  return {id:row.id,record:true,name:row.full_name,email:row.email || '',phone:row.phone || '',taxId:row.cpf_cnpj || '',
    profileId:row.profile_id,pendingEmail:row.invite_email,sentAt:row.invite_sent_at};
}
const fields = 'id,full_name,email,phone,cpf_cnpj,profile_id,invite_email,invite_sent_at';
export async function loadClientRecords() {
  const records=[];
  for(let offset=0;;offset+=500) {
    const {data,error}=await supabase.from('client_records').select(fields).order('id').range(offset,offset+499);
    if(error) throw new Error(error.message);
    records.push(...data.map(fromRow));
    if(data.length<500) return records;
  }
}
export async function saveClientRecord(draft) {
  const {data,error}=await supabase.rpc('save_client_record',{record_id:draft.id,client_name:draft.name,contact_email:draft.email || null,
    contact_phone:draft.phone || null,tax_id:draft.taxId || null});
  if(error) throw new Error(error.message || 'Não foi possível salvar o cliente.');
  const result=await supabase.from('client_records').select(fields).eq('id',data).single();
  if(result.error) throw new Error('Cadastro salvo. Atualize a página para conferir.');
  return fromRow(result.data);
}
export async function sendClientInvitation(id) {
  const {data,error}=await supabase.functions.invoke('invite-client',{body:{recordId:id}});
  if(error) {
    const detail=await error.context?.json?.().catch(()=>null);
    throw new Error(detail?.error || 'Não foi possível confirmar o envio. Confira o cadastro antes de reenviar.');
  }
  if(!['invite','login'].includes(data?.mode)) throw new Error('Envio sem confirmação. Confira o cadastro antes de reenviar.');
  return data.mode;
}
