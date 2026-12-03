const fs = require('fs');
const path = require('path');

let env = '';
try {
  env = fs.readFileSync(path.join(__dirname, '../.env'), 'utf8');
} catch (e) {}

const parsed = {};
for (const line of env.split('\n')) {
  const parts = line.split('=');
  if (parts.length >= 2) {
    const key = parts[0].trim();
    const val = parts.slice(1).join('=').trim().replace(/^['"]|['"]$/g, '');
    parsed[key] = val;
  }
}

const { createClient } = require('@supabase/supabase-js');
const sbUrl = parsed.EXPO_PUBLIC_SUPABASE_URL || parsed.SUPABASE_URL;
const sbKey = parsed.SUPABASE_SERVICE_ROLE_KEY;

if (!sbUrl || !sbKey) {
  console.log('Missing Supabase credentials in .env');
  process.exit(1);
}

const sb = createClient(sbUrl, sbKey);

async function check() {
  console.log('Querying Supabase Auth...');
  const { data, error } = await sb.auth.admin.listUsers({ perPage: 100 });
  if (error) {
    console.error('List users error:', error.message);
    return;
  }
  console.log('Total users:', data.users.length);
  const childUsers = data.users.filter(u => 
    (u.email && u.email.toLowerCase().includes('maahi')) ||
    (u.email && u.email.toLowerCase().includes('@child.alphacare.internal')) ||
    (u.user_metadata && (u.user_metadata.role === 'child' || u.user_metadata.username))
  );
  console.log('Matched child/maahi users:', JSON.stringify(childUsers.map(u => ({
    id: u.id,
    email: u.email,
    email_confirmed_at: u.email_confirmed_at,
    metadata: u.user_metadata,
    app_metadata: u.app_metadata
  })), null, 2));

  // Check child_profiles table
  const { data: profs, error: pErr } = await sb.from('child_profiles').select('*');
  console.log('child_profiles table rows:', profs);
}

check();

