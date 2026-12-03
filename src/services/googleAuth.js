import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from './supabaseClient';

const OAUTH_ROLE_KEY = '@alphacare_oauth_role';

const storeOAuthRole = async (role) => {
  await AsyncStorage.setItem(OAUTH_ROLE_KEY, role);
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.localStorage.setItem(OAUTH_ROLE_KEY, role);
  }
};

const clearOAuthRole = async () => {
  await AsyncStorage.removeItem(OAUTH_ROLE_KEY);
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.localStorage.removeItem(OAUTH_ROLE_KEY);
  }
};

export const consumeGoogleOAuthRole = async () => {
  const role = Platform.OS === 'web' && typeof window !== 'undefined'
    ? window.localStorage.getItem(OAUTH_ROLE_KEY)
    : null;
  const storedRole = role || await AsyncStorage.getItem(OAUTH_ROLE_KEY);
  await clearOAuthRole();
  return storedRole;
};

export const startGoogleSignIn = async (role = 'child') => {
  const requestedRole = ['child', 'parent', 'counselor'].includes(role) ? role : 'child';
  await storeOAuthRole(requestedRole);

  const redirectTo = Platform.OS === 'web'
    ? (typeof window !== 'undefined' ? window.location.origin : '')
    : Linking.createURL('auth/callback');

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true, // Validate before redirecting
      queryParams: { prompt: 'select_account' },
    },
  });

  if (error) {
    await clearOAuthRole();
    const msg = error.message ? error.message.toLowerCase() : '';
    if (msg.includes('not enabled') || msg.includes('unsupported provider') || msg.includes('validation_failed')) {
      throw new Error('Google sign-in is not set up yet');
    }
    throw error;
  }

  if (Platform.OS === 'web') {
    if (!data?.url) {
      await clearOAuthRole();
      throw new Error('Google sign-in is not set up yet');
    }

    // Verify whether Google OAuth is enabled in Supabase without taking the user to a 400 error page
    try {
      const probeRes = await fetch(data.url, { method: 'GET' });
      if (!probeRes.ok) {
        const body = await probeRes.json().catch(() => ({}));
        if (probeRes.status === 400 || (body?.msg && body.msg.toLowerCase().includes('not enabled'))) {
          await clearOAuthRole();
          throw new Error('Google sign-in is not set up yet');
        }
      }
    } catch (probeErr) {
      if (probeErr.message === 'Google sign-in is not set up yet') {
        throw probeErr;
      }
      // If CORS blocks reading the 302/redirect response, Google OAuth is configured and ready
    }

    if (typeof window !== 'undefined' && data?.url) {
      window.location.assign(data.url);
    }
    return true;
  }

  if (!data?.url) {
    await clearOAuthRole();
    throw new Error('Google sign-in did not return an authorization URL.');
  }

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success' || !result.url) {
    await clearOAuthRole();
    return false;
  }

  const fragment = new URL(result.url).hash.slice(1);
  const tokens = new URLSearchParams(fragment);
  const accessToken = tokens.get('access_token');
  const refreshToken = tokens.get('refresh_token');
  if (!accessToken || !refreshToken) {
    await clearOAuthRole();
    throw new Error('Google sign-in completed without a session token.');
  }

  const { error: sessionError } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  if (sessionError) {
    await clearOAuthRole();
    throw sessionError;
  }
  return true;
};

WebBrowser.maybeCompleteAuthSession();
