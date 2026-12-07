import { supabase } from './supabase.js?v=47';

export const VAPID_PUBLIC_KEY = 'BJp-R79vEKUZ7DVebVKdoBV4Np1wiWR_cFvMW6P6BUy84WIykV8UvGTneosFjdgczh5YbSgsVWfmlzlWx6-Gy-w';

function applicationServerKey(value) {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map(character => character.charCodeAt(0)));
}

export function pushSupport() {
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  return { supported, ios, standalone, permission:supported ? Notification.permission : 'unsupported' };
}

async function currentSubscription() {
  if (!pushSupport().supported) return null;
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

async function saveSubscription(subscription) {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) throw new Error('Entre novamente para ativar as notificações.');
  const json = subscription.toJSON();
  const { error } = await supabase.from('push_subscriptions').upsert({
    user_id:userData.user.id, endpoint:json.endpoint, p256dh:json.keys?.p256dh,
    auth_key:json.keys?.auth, user_agent:navigator.userAgent, updated_at:new Date().toISOString()
  }, { onConflict:'endpoint' });
  if (error) throw new Error(error.message);
  return subscription;
}

export async function pushStatus() {
  const support = pushSupport();
  return { ...support, active:support.permission === 'granted' && Boolean(await currentSubscription()) };
}

export async function enablePush() {
  const support = pushSupport();
  if (!support.supported) throw new Error('Este navegador não oferece notificações para o aplicativo.');
  if (support.ios && !support.standalone) {
    const error = new Error('No iPhone, adicione primeiro o LuxDomus Assist à Tela de Início.');
    error.code = 'INSTALL_REQUIRED'; throw error;
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('A permissão de notificações não foi autorizada.');
  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  const subscription = existing || await registration.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:applicationServerKey(VAPID_PUBLIC_KEY) });
  await saveSubscription(subscription);
  await registration.showNotification('Notificações ativadas', {
    body:'Você receberá os avisos do LuxDomus Assist neste celular.',
    icon:'/assets/luxdomus-ld.png', badge:'/assets/luxdomus-ld.png', tag:'luxdomus-push-enabled'
  });
  return subscription;
}

export async function syncPushSubscription() {
  if (pushSupport().permission !== 'granted') return false;
  const subscription = await currentSubscription();
  if (!subscription) return false;
  await saveSubscription(subscription);
  return true;
}

export async function disablePush() {
  const subscription = await currentSubscription();
  if (!subscription) return;
  await supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint);
  await subscription.unsubscribe();
}

export async function detachPushSubscription() {
  const subscription = await currentSubscription();
  if (subscription) await supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint);
}

export async function notifyTicket(ticket, event) {
  if (!ticket?._dbId) return;
  const { error } = await supabase.functions.invoke('send-push', { body:{ ticket_id:ticket._dbId, event } });
  if (error) throw error;
}
