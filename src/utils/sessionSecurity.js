import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { supabase } from '../services/supabaseClient';
import { clearUserAuthSession } from '../services/authGuard';
import { getApiHost } from '../services/apiConfig';

/**
 * Session Security & Inactivity Timeout (M1 Hardening)
 * 
 * Rules:
 * - Admin auto sign-out after 15 minutes of inactivity
 * - Counselor auto sign-out after 30 minutes of inactivity
 * - 1-minute warning dialog before sign-out
 * - "Sign out of all devices" support (global scope)
 */

export const useInactivityTimeout = ({
  role = 'counselor',
  navigation,
  enabled = true,
}) => {
  const timeoutMs = role === 'admin' ? 15 * 60 * 1000 : 30 * 60 * 1000;
  const warningMs = timeoutMs - 60 * 1000; // 1-minute warning

  const [showWarning, setShowWarning] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState(60);
  const lastActiveRef = useRef(Date.now());
  const timerRef = useRef(null);
  const countdownRef = useRef(null);

  const resetActivity = () => {
    lastActiveRef.current = Date.now();
    if (showWarning) {
      setShowWarning(false);
      setSecondsRemaining(60);
      if (countdownRef.current) clearInterval(countdownRef.current);
    }
  };

  useEffect(() => {
    if (!enabled) return;

    // Attach web event listeners
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const handleUserActivity = () => resetActivity();
      window.addEventListener('mousemove', handleUserActivity);
      window.addEventListener('keydown', handleUserActivity);
      window.addEventListener('scroll', handleUserActivity);
      window.addEventListener('click', handleUserActivity);

      return () => {
        window.removeEventListener('mousemove', handleUserActivity);
        window.removeEventListener('keydown', handleUserActivity);
        window.removeEventListener('scroll', handleUserActivity);
        window.removeEventListener('click', handleUserActivity);
      };
    }

    // Mobile AppState listener
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        resetActivity();
      }
    });

    return () => {
      subscription?.remove();
    };
  }, [enabled, showWarning]);

  useEffect(() => {
    if (!enabled) return;

    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - lastActiveRef.current;

      if (elapsed >= timeoutMs) {
        // Inactivity limit reached: sign out immediately
        clearInterval(timerRef.current);
        if (countdownRef.current) clearInterval(countdownRef.current);
        setShowWarning(false);
        clearUserAuthSession(navigation);
      } else if (elapsed >= warningMs && !showWarning) {
        // Show 1-minute warning modal
        setShowWarning(true);
        const rem = Math.max(1, Math.round((timeoutMs - elapsed) / 1000));
        setSecondsRemaining(rem);

        countdownRef.current = setInterval(() => {
          setSecondsRemaining((prev) => {
            if (prev <= 1) {
              clearInterval(countdownRef.current);
              clearUserAuthSession(navigation);
              return 0;
            }
            return prev - 1;
          });
        }, 1000);
      }
    }, 5000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, [enabled, role, timeoutMs, warningMs, showWarning]);

  return {
    showWarning,
    secondsRemaining,
    keepSessionActive: resetActivity,
    signOutNow: () => clearUserAuthSession(navigation),
  };
};

/**
 * Sign out from all devices globally
 */
export const signOutAllDevices = async (navigation) => {
  try {
    await supabase.auth.signOut({ scope: 'global' }).catch(() => { });
  } catch (e) { }
  await clearUserAuthSession(navigation);
};

/**
 * Log structured auth audit event to backend
 */
export const logAuthAuditEvent = async (action, details = {}) => {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (!token) return;

    const apiHost = getApiHost();
    await fetch(`${apiHost}/api/audit/log`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        action,
        details,
        timestamp: new Date().toISOString(),
      }),
    }).catch(() => null);
  } catch (e) { }
};

