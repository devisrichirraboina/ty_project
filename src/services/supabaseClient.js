import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'placeholder_key';

const hasLocalBackendSession =
  Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  Boolean(window.localStorage?.getItem('@alphacare_auth_token'));

if (hasLocalBackendSession && typeof window !== 'undefined' && window.localStorage) {
  Object.keys(window.localStorage).forEach((k) => {
    if (k.startsWith('sb-') && k.endsWith('-auth-token')) {
      window.localStorage.removeItem(k);
    }
  });
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: !hasLocalBackendSession,
    persistSession: !hasLocalBackendSession,
    detectSessionInUrl: Platform.OS === 'web' && !hasLocalBackendSession,
  },
});
