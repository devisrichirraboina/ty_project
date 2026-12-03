if (typeof global.WebSocket === 'undefined') {
  try {
    global.WebSocket = require('ws');
  } catch (e) {}
}
const { createClient } = require('@supabase/supabase-js');
const url = 'https://ykwtizyhuesoualndper.supabase.co';
const anon = 'sb_publishable_XRp3vIKDY-fPmXn-5uct7g_57ky99Dd';
const sb = createClient(url, anon, {
  auth: { persistSession: false, autoRefreshToken: false }
});

async function test() {
  console.log('Testing signInWithPassword for testchild999...');
  const res = await sb.auth.signInWithPassword({
    email: 'testchild999@child.alphacare.internal',
    password: 'Password123!'
  });
  console.log('signIn result:', {
    user: res.data?.user?.id,
    session: !!res.data?.session,
    error: res.error?.message,
    status: res.error?.status
  });
}
test();

