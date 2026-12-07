// Supabase consumes the URL fragment during initialization. Match the returned
// token to the SDK session before opening either password form.
(() => {
  const fragment=new URLSearchParams(location.hash.slice(1));
  const query=new URLSearchParams(location.search);
  const purpose=fragment.get('type');
  const error=fragment.has('error') || query.has('error');
  if (!error && !['invite','recovery'].includes(purpose)) return;
  const token=fragment.get('access_token');
  window.luxDomusAuthReturn={purpose,error,matches:session => Boolean(token && session?.user?.id && session.access_token===token)};
})();
