/**
 * Streak and Wellness Stats Service
 * Single source of truth for streak calculation, calm minutes, and level derivation.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabaseClient';

const STREAK_STORAGE_KEY = '@alphacare_cached_streak';
const ACTIVITY_LOGS_STORAGE_KEY = '@alphacare_wellness_activity_logs';
const MOOD_STORAGE_KEY = '@alphacare_child_mood_entries';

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
    // 1. Local mood entries
    const localMoodStr = await AsyncStorage.getItem(MOOD_STORAGE_KEY);
    if (localMoodStr) {
      const parsed = JSON.parse(localMoodStr);
      if (Array.isArray(parsed)) entries.push(...parsed);
    }

    // 2. Local activity logs
    const localActStr = await AsyncStorage.getItem(ACTIVITY_LOGS_STORAGE_KEY);
    if (localActStr) {
      const parsed = JSON.parse(localActStr);
      if (Array.isArray(parsed)) activityLogs.push(...parsed);
    }

    // 3. Remote Supabase entries if user is logged in
    if (userId) {
      const { data: remoteMoods } = await supabase
        .from('mood_entries')
        .select('created_at')
        .eq('child_id', userId);
      if (remoteMoods && Array.isArray(remoteMoods)) {
        entries.push(...remoteMoods);
      }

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

