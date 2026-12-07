import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase.js?v=47';

const statuses = new Set(['not_tested','success','invalid_key','no_credit','not_allowed','unavailable']);
const messages = {
  UNAUTHORIZED:'Sua sessão terminou. Entre novamente.',
  FORBIDDEN:'Esta área é restrita à administração.',
  INVALID_KEY_FORMAT:'Confira a chave copiada da OpenAI.',
  INVALID_REQUEST:'Confira os dados informados.',
  AI_NOT_CONFIGURED:'Cadastre uma chave antes de testar a conexão.',
  TEST_RATE_LIMIT:'Aguarde um minuto antes de testar a conexão novamente.',
  CONNECTION_CHANGED:'A conexão foi alterada durante o teste. Atualize a situação.',
  TEST_RESULT_UNCERTAIN:'Não foi possível confirmar o teste. Atualize a situação antes de solicitar outro.',
  AI_SETTINGS_UNAVAILABLE:'A configuração está indisponível. Atualize a situação antes de tentar novamente.'
};
function metadata(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.configured !== 'boolean' || typeof value.enabled !== 'boolean') throw new Error('Não foi possível conferir a configuração. Atualize a situação.');
  return { configured:value.configured,enabled:value.enabled,
    model:typeof value.model === 'string' && /^[A-Za-z0-9._-]{1,80}$/.test(value.model) ? value.model : '—',
    updated_at:typeof value.updated_at === 'string' && !Number.isNaN(Date.parse(value.updated_at)) ? value.updated_at : null,
    last_test_status:statuses.has(value.last_test_status) ? value.last_test_status : 'not_tested',
    last_test_at:typeof value.last_test_at === 'string' && !Number.isNaN(Date.parse(value.last_test_at)) ? value.last_test_at : null,
    test_in_progress:value.test_in_progress === true };
}
async function administrator() {
  const session = await supabase.auth.getSession();
  const user = session.data?.session?.user;
  if (session.error || !user?.id || !session.data.session.access_token) throw new Error(messages.UNAUTHORIZED);
  const profile = await supabase.from('profiles').select('role').eq('id',user.id).single();
  if (profile.error || profile.data?.role !== 'admin') throw new Error(messages.FORBIDDEN);
  return session.data.session;
}
async function request(action, payload = {}) {
  const session = await administrator();
  const mutation = ['save_key','disable'].includes(action);
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}/functions/v1/project-ai`,{method:'POST',headers:{'content-type':'application/json',apikey:SUPABASE_PUBLISHABLE_KEY,authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action,...payload})});
  } catch {
    const error = new Error('Não foi possível confirmar a operação. Atualize a situação antes de tentar novamente.');
    if (mutation || action === 'test_connection') error.uncertain = true;
    throw error;
  }
  let result;
  try { result = await response.json(); }
  catch {
    const error = new Error('Não foi possível conferir o resultado. Atualize a situação.');
    if (mutation || action === 'test_connection') error.uncertain = true;
    throw error;
  }
  if (!response.ok) {
    const error = new Error(messages[result?.code] || 'Não foi possível concluir a operação. Atualize a situação.');
    if (Object.hasOwn(messages,result?.code || '')) error.code = result.code;
    if (result?.uncertain === true || mutation && response.status >= 500) error.uncertain = true;
    throw error;
  }
  try { return metadata(result); }
  catch(error) { if (mutation || action === 'test_connection') error.uncertain = true; throw error; }
}
export const getAIConfiguration = () => request('configuration');
export function saveAIKey({apiKey}) {
  if (typeof apiKey !== 'string' || !/^sk-[A-Za-z0-9_-]{37,509}$/.test(apiKey)) throw new Error(messages.INVALID_KEY_FORMAT);
  return request('save_key',{apiKey});
}
export const testAIConnection = () => request('test_connection');
export const disableAIConnection = () => request('disable');
