/**
 * Streak and Wellness Stats Service
 * Single source of truth for streak calculation, calm minutes, and level derivation.
 */

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabaseClient';
import { getApiHost } from './apiConfig';

const STREAK_STORAGE_KEY = '@alphacare_cached_streak';
const ACTIVITY_LOGS_STORAGE_KEY = '@alphacare_wellness_activity_logs';
const MOOD_STORAGE_KEY = '@alphacare_child_mood_entries';

const decodeJwtSub = (token) => {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3 || typeof atob !== 'function') return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(b64))))?.sub || null;
  } catch (e) {
    return null;
  }
};

const readStorageStr = async (key) => {
  let val = await AsyncStorage.getItem(key).catch(() => null);
  if (!val && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    val = window.localStorage.getItem(key);
  }
  return val;
};

const writeStorageStr = async (key, valueStr) => {
  await AsyncStorage.setItem(key, valueStr).catch(() => {});
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(key, valueStr);
  }
};

const removeStorageKey = async (key) => {
  await AsyncStorage.removeItem(key).catch(() => {});
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(key);
  }
};

export const resolveChildMoodAuth = async () => {
  let localToken = await readStorageStr('@alphacare_auth_token_child');
  if (!localToken) localToken = await readStorageStr('@alphacare_auth_token');
  let uid = decodeJwtSub(localToken);
  let sbUser = null;
  let sbToken = null;

  try {
    const { data } = await supabase.auth.getUser();
    sbUser = data?.user || null;
    if (!uid && sbUser?.id) uid = sbUser.id;
    const { data: sess } = await supabase.auth.getSession();
    sbToken = sess?.session?.access_token || null;
  } catch (e) { }

  return {
    token: localToken || sbToken,
    hasLocalToken: Boolean(localToken),
    uid,
    supabaseUser: sbUser,
  };
};

const getScopedMoodKey = (uid) => (uid ? `${MOOD_STORAGE_KEY}_${uid}` : MOOD_STORAGE_KEY);

const mergeMoodLists = (...lists) => {
  const map = new Map();
  lists.forEach((arr) => {
    if (!Array.isArray(arr)) return;
    arr.forEach((item) => {
      if (!item || !item.mood) return;
      const key = item.id ? String(item.id) : `${item.created_at || ''}_${item.mood}`;
      map.set(key, item);
    });
  });
  return Array.from(map.values()).sort(
    (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
  );
};

/**
 * Loads user-scoped mood entries, migrates legacy unscoped local entries safely,
 * and bi-directionally syncs with GET/POST /api/moods so My Week persists across logins/devices.
 */
export const syncAndLoadChildMoods = async () => {
  const { token, hasLocalToken, uid, supabaseUser } = await resolveChildMoodAuth();
  const scopedKey = getScopedMoodKey(uid);

  let cached = [];
  try {
    const rawScoped = await readStorageStr(scopedKey);
    if (rawScoped) {
      const parsed = JSON.parse(rawScoped);
      if (Array.isArray(parsed)) cached = parsed;
    }

    if (uid) {
      const rawLegacy = await readStorageStr(MOOD_STORAGE_KEY);
      if (rawLegacy) {
        const parsedLegacy = JSON.parse(rawLegacy);
        if (Array.isArray(parsedLegacy)) {
          const ownLegacy = parsedLegacy
            .filter((m) => !m.child_id || m.child_id === 'local_user' || String(m.child_id) === String(uid))
            .map((m) => ({
              ...m,
              id: m.id || `mood_${new Date(m.created_at || Date.now()).getTime()}_${m.mood}`,
              child_id: uid,
            }));
          if (ownLegacy.length > 0) {
            cached = mergeMoodLists(cached, ownLegacy);
            await writeStorageStr(scopedKey, JSON.stringify(cached));
          }
          const others = parsedLegacy.filter(
            (m) => m.child_id && m.child_id !== 'local_user' && String(m.child_id) !== String(uid)
          );
          if (others.length > 0) {
            await writeStorageStr(MOOD_STORAGE_KEY, JSON.stringify(others));
          } else {
            await removeStorageKey(MOOD_STORAGE_KEY);
          }
        }
      }
    }
  } catch (e) { }

  let remote = [];
  if (token) {
    try {
      const res = await fetch(`${getApiHost()}/api/moods`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json?.moods)) {
          remote = json.moods;
        }
      }
    } catch (e) { }
  }

  if (!hasLocalToken && supabaseUser?.id) {
    try {
      const { data } = await supabase
        .from('mood_entries')
        .select('id, child_id, mood, mood_score, created_at')
        .eq('child_id', supabaseUser.id)
        .order('created_at', { ascending: true });
      if (Array.isArray(data)) {
        remote = mergeMoodLists(remote, data);
      }
    } catch (e) { }
  }

  if (token && cached.length > 0) {
    const remoteKeys = new Set(
      remote.map((r) => (r.id ? String(r.id) : `${r.created_at || ''}_${r.mood}`))
    );
    const unsynced = cached.filter((c) => {
      const k = c.id ? String(c.id) : `${c.created_at || ''}_${c.mood}`;
      return !remoteKeys.has(k) && !remote.some((r) => r.created_at === c.created_at && r.mood === c.mood);
    });
    if (unsynced.length > 0) {
      fetch(`${getApiHost()}/api/moods`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ moods: unsynced }),
      }).catch(() => {});
    }
  }

  const merged = mergeMoodLists(remote, cached);
  if (merged.length > 0) {
    await writeStorageStr(scopedKey, JSON.stringify(merged));
  }
  return merged;
};

/**
 * Records a new mood / face-scan / questionnaire mood entry into user-scoped storage
 * and syncs it to POST /api/moods (plus Supabase when logged in via Supabase).
 */
export const recordChildMoodEntry = async ({ mood, mood_score = 3, source = 'checkin', created_at }) => {
  const { token, hasLocalToken, uid, supabaseUser } = await resolveChildMoodAuth();
  const scopedKey = getScopedMoodKey(uid);
  const ts = created_at || new Date().toISOString();
  const entry = {
    id: `mood_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    child_id: uid || 'local_user',
    mood,
    mood_score,
    source,
    created_at: ts,
  };

  let existing = [];
  try {
    const raw = await readStorageStr(scopedKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) existing = parsed;
    }
  } catch (e) { }

  const updated = mergeMoodLists(existing, [entry]);
  await writeStorageStr(scopedKey, JSON.stringify(updated));

  if (token) {
    try {
      await fetch(`${getApiHost()}/api/moods`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(entry),
      });
    } catch (e) { }
  }

  if (!hasLocalToken && supabaseUser?.id) {
    try {
      await supabase.from('mood_entries').insert({
        child_id: supabaseUser.id,
        mood,
        mood_score,
      });
    } catch (e) { }
  }

  return updated;
};

/**
 * Calculates consecutive daily active streak from date-stamped items.
 * A new account with 0 entries returns 0.
 *
 * @param {Array<{created_at?: string, date?: string}>} entries
 * @returns {number} consecutive day streak
 */
export const calculateStreak = (entries) => {
  if (!Array.isArray(entries) || entries.length === 0) {
    return 0;
  }

  // Extract unique local dates (YYYY-MM-DD)
  const dateSet = new Set();
  entries.forEach((entry) => {
    const rawDate = entry?.created_at || entry?.date || entry?.completed_at;
    if (rawDate) {
      try {
        const d = new Date(rawDate);
        if (!isNaN(d.getTime())) {
          const year = d.getFullYear();
          const month = String(d.getMonth() + 1).padStart(2, '0');
          const day = String(d.getDate()).padStart(2, '0');
          dateSet.add(`${year}-${month}-${day}`);
        }
      } catch (e) { }
    }
  });

  if (dateSet.size === 0) {
    return 0;
  }

  const sortedDates = Array.from(dateSet).sort().reverse(); // Most recent first

  // Format today and yesterday in local YYYY-MM-DD
  const now = new Date();
  const formatYMD = (date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const todayStr = formatYMD(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = formatYMD(yesterday);

  // If the most recent checkin is neither today nor yesterday, streak is broken -> 0
  const mostRecent = sortedDates[0];
  if (mostRecent !== todayStr && mostRecent !== yesterdayStr) {
    return 0;
  }

  let streak = 0;
  let checkDate = new Date(mostRecent === todayStr ? now : yesterday);

  for (let i = 0; i < sortedDates.length; i++) {
    const expectedStr = formatYMD(checkDate);
    if (sortedDates.includes(expectedStr)) {
      streak++;
      checkDate.setDate(checkDate.getDate() - 1);
    } else {
      break;
    }
  }

  return streak;
};

/**
 * Calculates total calm minutes from logged wellness activities.
 * New account returns 0.
 *
 * @param {Array<{duration_seconds?: number}>} activityLogs
 * @returns {number} total minutes (rounded integer)
 */
export const calculateCalmMinutes = (activityLogs) => {
  if (!Array.isArray(activityLogs) || activityLogs.length === 0) {
    return 0;
  }

  const totalSeconds = activityLogs.reduce((acc, log) => {
    const sec = Number(log?.duration_seconds) || 0;
    return acc + sec;
  }, 0);

  return Math.max(0, Math.round(totalSeconds / 60));
};

/**
 * Derives level badge and title from REAL calm minutes.
 * Returns null if 0 minutes (so it can be hidden or rendered as a fresh starter).
 *
 * @param {number} totalMinutes
 * @returns {{level: number, title: string, badge: string} | null}
 */
export const deriveZenLevel = (totalMinutes) => {
  const mins = Number(totalMinutes) || 0;
  if (mins <= 0) {
    return null; // A brand-new user has no level yet
  }
  if (mins < 15) {
    return { level: 1, title: 'Mindful Explorer', badge: '🌱 LEVEL 1 EXPLORER' };
  }
  if (mins < 45) {
    return { level: 2, title: 'Calm Seeker', badge: '🌿 LEVEL 2 CALM SEEKER' };
  }
  return { level: 3, title: 'Zen Master', badge: '⭐ LEVEL 3 ZEN MASTER' };
};

/**
 * Loads all real activity and mood entries for the active child
 * and calculates the unified streak and calm minutes.
 */
export const loadUnifiedChildStats = async (userId) => {
  let entries = [];
  let activityLogs = [];

  try {
    // 1. User-scoped & backend-synced mood entries
    entries = await syncAndLoadChildMoods();

    // 2. Local activity logs
    const localActStr = await AsyncStorage.getItem(ACTIVITY_LOGS_STORAGE_KEY);
    if (localActStr) {
      const parsed = JSON.parse(localActStr);
      if (Array.isArray(parsed)) activityLogs.push(...parsed);
    }

    // 3. Remote Supabase activity logs if user is logged in
    if (userId) {
      const { data: remoteActs } = await supabase
        .from('wellness_activity_logs')
        .select('duration_seconds, completed_at')
        .eq('child_id', userId);
      if (remoteActs && Array.isArray(remoteActs)) {
        activityLogs.push(...remoteActs);
      }
    }
  } catch (e) {
    console.warn('[StreakService] Could not load entries:', e.message);
  }

  const streak = calculateStreak(entries);
  const calmMinutes = calculateCalmMinutes(activityLogs);
  const zenLevel = deriveZenLevel(calmMinutes);

  return {
    streak,
    calmMinutes,
    zenLevel,
    totalEntriesCount: entries.length,
    totalActivitiesCount: activityLogs.length,
  };
};

/**
 * Records a completed wellness activity / check-in / scan / game to /api/activities/log
 * and caches it locally in ACTIVITY_LOGS_STORAGE_KEY.
 */
export const recordChildActivity = async ({
  activity_id,
  activity_title,
  category = 'Wellbeing',
  duration_seconds = 120,
  feedback = 'helpful',
} = {}) => {
  try {
    const { token } = await resolveChildMoodAuth();
    const localEntry = {
      id: `act_${Date.now()}`,
      activity_id: activity_id || 'act_general',
      activity_title: activity_title || 'Mindful Activity',
      category,
      duration_seconds,
      completed_at: new Date().toISOString(),
    };
    try {
      const prevStr = await AsyncStorage.getItem(ACTIVITY_LOGS_STORAGE_KEY);
      const prevArr = prevStr ? JSON.parse(prevStr) : [];
      if (Array.isArray(prevArr)) {
        prevArr.unshift(localEntry);
        await AsyncStorage.setItem(ACTIVITY_LOGS_STORAGE_KEY, JSON.stringify(prevArr.slice(0, 200)));
      }
    } catch (e) { }

    if (token) {
      await fetch(`${getApiHost()}/api/activities/log`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          activity_id: localEntry.activity_id,
          activity_title: localEntry.activity_title,
          category: localEntry.category,
          duration_seconds,
          feedback,
        }),
      }).catch(() => {});
    }
    return localEntry;
  } catch (e) {
    return null;
  }
};

