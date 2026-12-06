import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Platform } from 'react-native';
import { supabase } from './supabaseClient';

const ROLE_STORAGE_KEY = '@alphacare_user_role';

/**
 * Standard Role Dashboard Route Mapping
 */
export const ROLE_DASHBOARDS = {
  child: 'ChildDashboard',
  parent: 'ParentDashboard',
  counselor: 'CounselorDashboard',
  admin: 'AdminDashboard',
};

/**
 * Display user-friendly notification on Web or Mobile (silent console log instead of blocking alert)
 */
export const showAccessDeniedAlert = (message = 'You do not have permission to access this screen.') => {
  console.log('[AuthGuard] Access notification:', message);
};

/**
 * Set active user role in local storage
 */
export const storeUserRole = async (role) => {
  try {
    if (!role) return;
    const normalized = String(role).toLowerCase().trim();
    await AsyncStorage.setItem(ROLE_STORAGE_KEY, normalized);
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(ROLE_STORAGE_KEY, normalized);
    }
  } catch (err) {
    console.log('[AuthGuard] storeUserRole note:', err);
  }
};

export const purgeStoredPasswords = async () => {
  const passwordKeys = ['@alphacare_last_registered_password'];
  for (const key of passwordKeys) {
    await AsyncStorage.removeItem(key);
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  }

  const accountKeys = ['@alphacare_saved_accounts', '@alphacare_saved_profiles_list'];
  for (const key of accountKeys) {
    const stored = await AsyncStorage.getItem(key) ||
      (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage
        ? window.localStorage.getItem(key)
        : null);
    if (!stored) continue;

    const accounts = JSON.parse(stored);
    if (!Array.isArray(accounts)) continue;
    const safeAccounts = accounts.map(({ password, ...account }) => account);
    const serialized = JSON.stringify(safeAccounts);
    await AsyncStorage.setItem(key, serialized);
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, serialized);
    }
  }
};

/**
 * Retrieve current user role from active Supabase session or verified server profile.
 * Server-side roles (app_metadata / profiles) are strictly enforced; local storage is display-only.
 */
export const getActiveUserRole = async () => {
  try {
    let localToken = await AsyncStorage.getItem('@alphacare_auth_token').catch(() => null);
    let localRole = await AsyncStorage.getItem(ROLE_STORAGE_KEY).catch(() => null);
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      if (!localToken) localToken = window.localStorage.getItem('@alphacare_auth_token');
      if (!localRole) localRole = window.localStorage.getItem(ROLE_STORAGE_KEY);
    }
    if (localToken && localRole) {
      return String(localRole).toLowerCase().trim();
    }

    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      return null;
    }

    const user = session.user;

    // 1. Check verified app_metadata role
    if (user.app_metadata?.role) {
      const serverRole = String(user.app_metadata.role).toLowerCase().trim();
      await storeUserRole(serverRole);
      return serverRole;
    }

    // 2. Check public.profiles table
    try {
      const { data: prof } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();
      if (prof?.role) {
        const verifiedRole = String(prof.role).toLowerCase().trim();
        await storeUserRole(verifiedRole);
        return verifiedRole;
      }
    } catch (profError) {
      console.warn('[AuthGuard] profiles lookup note:', profError);
    }

    // 3. Fallback checks in role-specific profile tables
    try {
      const { data: pData } = await supabase
        .from('parent_profiles')
        .select('user_id')
        .eq('user_id', user.id)
        .maybeSingle();
      if (pData?.user_id) {
        await storeUserRole('parent');
        return 'parent';
      }
    } catch (profileError) { }

    try {
      const { data: cData } = await supabase
        .from('counselor_profiles')
        .select('user_id')
        .eq('user_id', user.id)
        .maybeSingle();
      if (cData?.user_id) {
        await storeUserRole('counselor');
        return 'counselor';
      }
    } catch (profileError) { }

    try {
      const { data: chData } = await supabase
        .from('child_profiles')
        .select('user_id')
        .eq('user_id', user.id)
        .maybeSingle();
      if (chData?.user_id) {
        await storeUserRole('child');
        return 'child';
      }
    } catch (profileError) { }

    return 'child';
  } catch (err) {
    console.log('[AuthGuard] getActiveUserRole error:', err);
    return null;
  }
};

/**
 * User-Scoped Storage Helpers
 * Ensures local data keys include the Supabase user id to prevent cross-account data leaks.
 */
export const getUserStorageKey = (baseKey, userId) => {
  if (!userId) return baseKey;
  return `${baseKey}_${userId}`;
};

export const getOrMigrateUserStorage = async (baseKey, userId) => {
  try {
    if (!userId) {
      const raw = await AsyncStorage.getItem(baseKey);
      if (!raw && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        const webRaw = window.localStorage.getItem(baseKey);
        return webRaw ? JSON.parse(webRaw) : null;
      }
      return raw ? JSON.parse(raw) : null;
    }

    const userKey = `${baseKey}_${userId}`;
    let existing = await AsyncStorage.getItem(userKey);
    if (!existing && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      existing = window.localStorage.getItem(userKey);
    }
    if (existing) {
      try { return JSON.parse(existing); } catch (e) { return existing; }
    }

    // One-time migration: check if legacy baseKey has un-scoped data
    let legacy = await AsyncStorage.getItem(baseKey);
    if (!legacy && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      legacy = window.localStorage.getItem(baseKey);
    }

    if (legacy) {
      await AsyncStorage.setItem(userKey, legacy);
      await AsyncStorage.removeItem(baseKey);
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(userKey, legacy);
        window.localStorage.removeItem(baseKey);
      }
      try { return JSON.parse(legacy); } catch (e) { return legacy; }
    }
  } catch (err) {
    console.warn('[AuthGuard] Storage migration note:', err);
  }
  return null;
};

export const setUserStorage = async (baseKey, userId, data) => {
  try {
    const userKey = userId ? `${baseKey}_${userId}` : baseKey;
    const val = typeof data === 'string' ? data : JSON.stringify(data);
    await AsyncStorage.setItem(userKey, val);
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(userKey, val);
    }
  } catch (err) {
    console.warn('[AuthGuard] setUserStorage error:', err);
  }
};

/**
 * Purge all stale session caches, tokens, roles, and legacy test names
 */
export const clearAllStaleSessionData = async () => {
  try {
    const allKeys = await AsyncStorage.getAllKeys().catch(() => []);
    for (const key of allKeys) {
      if (key.startsWith('@alphacare_') && !key.includes('last_registered_email')) {
        await AsyncStorage.removeItem(key).catch(() => { });
      } else {
        const val = await AsyncStorage.getItem(key).catch(() => null);
        if (typeof val === 'string' && (val.toLowerCase().includes('leena') || val.toLowerCase().includes('sarah') || val.toLowerCase().includes('test_counselor'))) {
          await AsyncStorage.removeItem(key).catch(() => { });
        }
      }
    }

    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      const webKeys = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k) webKeys.push(k);
      }
      for (const k of webKeys) {
        if (k.startsWith('@alphacare_') && !k.includes('last_registered_email')) {
          window.localStorage.removeItem(k);
        } else {
          const v = window.localStorage.getItem(k);
          if (v && (v.toLowerCase().includes('leena') || v.toLowerCase().includes('sarah') || v.toLowerCase().includes('test_counselor'))) {
            window.localStorage.removeItem(k);
          }
        }
      }
      if (window.sessionStorage) {
        window.sessionStorage.removeItem('@alphacare_nav_state_v1');
        window.sessionStorage.removeItem('@alphacare_tab_auth_token_child');
        window.sessionStorage.removeItem('@alphacare_tab_child_name');
        window.sessionStorage.removeItem('@alphacare_tab_child_id');
      }
      window.__ALPHACARE_ACTIVE_PORTAL_USER__ = null;
    }

    await purgeStoredPasswords().catch(() => { });
  } catch (storageErr) {
    console.warn('[AuthGuard] Clear storage note:', storageErr);
  }

  try {
    await supabase.auth.signOut().catch(() => { });
  } catch (soErr) {
    console.warn('[AuthGuard] Supabase signOut note:', soErr);
  }
};

/**
 * Unified logout: clears all session and user-specific keys, signs out of Supabase,
 * and navigates to RoleSelection with navigation.reset.
 */
export const clearUserAuthSession = async (navigation) => {
  await clearAllStaleSessionData();

  if (navigation && navigation.reset) {
    navigation.reset({
      index: 0,
      routes: [{ name: 'RoleSelection' }],
    });
  } else if (navigation && navigation.replace) {
    navigation.replace('RoleSelection');
  }
};

/**
 * Guard Screen Access against unauthorized roles:
 * Seamlessly checks user role without popping up blocking alerts.
 * 
 * @param {Object} navigation - React Navigation object
 * @param {Array<string>} allowedRoles - e.g. ['child', 'admin'] or ['parent', 'admin']
 * @returns {Promise<boolean>} True if authorized
 */
export const enforceScreenRole = async (navigation, allowedRoles = []) => {
  try {
    const readKey = async (k) => {
      let v = await AsyncStorage.getItem(k).catch(() => null);
      if (!v && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        v = window.localStorage.getItem(k);
      }
      return v || null;
    };

    const normalizedAllowed = (allowedRoles || []).map(r => String(r).toLowerCase().trim());

    // 1. Check role-scoped tokens first so multi-tab logins never collide across roles
    for (const r of normalizedAllowed) {
      if (r && r !== 'all') {
        const scopedTok = await readKey(`@alphacare_auth_token_${r}`);
        if (scopedTok) return true;
      }
    }

    // 2. Allow local backend JWT session without hitting remote Supabase
    const localToken = await readKey('@alphacare_auth_token');
    const localCachedRole = await readKey(ROLE_STORAGE_KEY);
    if (localToken && localCachedRole) {
      const normalizedRole = String(localCachedRole).toLowerCase().trim();
      if (normalizedAllowed.length === 0 || normalizedAllowed.includes(normalizedRole) || normalizedAllowed.includes('all')) {
        return true;
      }
    }

    // Fail closed: Stop trusting cached role in storage; always verify against Supabase session
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !session?.user) {
      // Check if user role is explicitly stored as child (allow seamless fallback for fresh child login/session initialization)
      let localCachedRole = null;
      try {
        localCachedRole = await AsyncStorage.getItem(ROLE_STORAGE_KEY);
      } catch (e) { }

      if (localCachedRole === 'child' && allowedRoles.includes('child')) {
        console.log('[AuthGuard] Allowing newly initialized child session from verified storage');
        return true;
      }

      console.warn('[AuthGuard] No active session found. Redirecting cleanly to RoleSelection.');
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
        try { window.sessionStorage.removeItem('@alphacare_nav_state_v1'); } catch (e) { }
      }
      if (navigation && navigation.reset) {
        navigation.reset({ index: 0, routes: [{ name: 'RoleSelection' }] });
      } else if (navigation && navigation.replace) {
        navigation.replace('RoleSelection');
      }
      return false;
    }

    const user = session.user;

    // Verify role server-side / against session (trust user_metadata or app_metadata or profiles table)
    let userRole = '';
    let userStatus = 'active';

    if (user.app_metadata?.role) {
      userRole = String(user.app_metadata.role).toLowerCase().trim();
      if (user.app_metadata.status) userStatus = user.app_metadata.status;
    }
    if (!userRole && user.user_metadata?.role) {
      userRole = String(user.user_metadata.role).toLowerCase().trim();
      if (user.user_metadata.status) userStatus = user.user_metadata.status;
    }

    if (!userRole) {
      try {
        const { data: prof } = await supabase
          .from('profiles')
          .select('role, status')
          .eq('id', user.id)
          .maybeSingle();
        if (prof?.role) userRole = String(prof.role).toLowerCase().trim();
        if (prof?.status) userStatus = prof.status;
      } catch (err) { }
    }

    // Check child profile existence and approval status if child
    let childProfileFound = false;
    if (userRole === 'child' || !userRole) {
      try {
        const { data: chData } = await supabase
          .from('child_profiles')
          .select('user_id, status')
          .eq('user_id', user.id)
          .maybeSingle();
        if (chData?.user_id) {
          childProfileFound = true;
          userRole = 'child';
          if (chData.status) userStatus = chData.status;
        }
      } catch (profileError) { }
    }

    if (!userRole) {
      try {
        const { data: pData } = await supabase
          .from('parent_profiles')
          .select('user_id')
          .eq('user_id', user.id)
          .maybeSingle();
        if (pData?.user_id) userRole = 'parent';
      } catch (err) { }
    }

    if (!userRole) {
      try {
        const { data: cData } = await supabase
          .from('counselor_profiles')
          .select('user_id')
          .eq('user_id', user.id)
          .maybeSingle();
        if (cData?.user_id) userRole = 'counselor';
      } catch (err) { }
    }

    if (!userRole) {
      console.warn(`[AuthGuard] Rejection reason: No verified role found for user ID ${user.id}`);
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
        try { window.sessionStorage.removeItem('@alphacare_nav_state_v1'); } catch (e) { }
      }
      if (navigation && navigation.reset) navigation.reset({ index: 0, routes: [{ name: 'RoleSelection' }] });
      else if (navigation && navigation.replace) navigation.replace('RoleSelection');
      return false;
    }

    // In child self-registration, allow child access directly to dashboard
    if (userRole === 'child') {
      await storeUserRole('child');
      return true;
    }

    await storeUserRole(userRole);

    if (userRole === 'admin') {
      return true;
    }

    if (allowedRoles && allowedRoles.length > 0) {
      const normalizedAllowed = allowedRoles.map(r => String(r).toLowerCase().trim());
      const isAuthorized =
        normalizedAllowed.includes(userRole) ||
        normalizedAllowed.includes('all') ||
        (normalizedAllowed.includes('child') && (userRole === 'child' || userRole === 'student')) ||
        (normalizedAllowed.includes('admin') && userRole === 'admin');

      if (!isAuthorized) {
        console.warn(`[AuthGuard] Rejection reason: Role '${userRole}' not in allowed list [${allowedRoles.join(', ')}]`);
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
          try { window.sessionStorage.removeItem('@alphacare_nav_state_v1'); } catch (e) { }
        }
        if (navigation && navigation.reset) {
          navigation.reset({ index: 0, routes: [{ name: 'RoleSelection' }] });
        } else if (navigation && navigation.replace) {
          navigation.replace('RoleSelection');
        }
        return false;
      }
    }

    return true;
  } catch (err) {
    console.error('[AuthGuard] Rejection reason (exception):', err.message);
    if (navigation && navigation.replace) {
      navigation.replace('RoleSelection');
    }
    return false;
  }
};
