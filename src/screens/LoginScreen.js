import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  useWindowDimensions,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../services/supabaseClient';
import { purgeStoredPasswords, storeUserRole } from '../services/authGuard';
import { getApiHost } from '../services/apiConfig';
import { validatePasswordPolicy } from '../utils/passwordPolicy';
import { Ionicons } from '@expo/vector-icons';
import { TextField, PasswordField, PrimaryButton, InlineError, AuthHeader, AuthTabs, OTPInput } from '../components/auth';
import { THEME } from '../constants/theme';

export const LoginScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 860;

  const [activeTab, setActiveTab] = useState('login'); // 'login' | 'signup'
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [singleDob, setSingleDob] = useState('');
  const [usernameAvailable, setUsernameAvailable] = useState(null); // null | true | false
  const [usernameError, setUsernameError] = useState('');
  const [isCheckingUsername, setIsCheckingUsername] = useState(false);
  const [isWaitingParentConsent, setIsWaitingParentConsent] = useState(false);
  const [parentConsentRequestId, setParentConsentRequestId] = useState(null);
  const [parentResendCountdown, setParentResendCountdown] = useState(60);

  // Age bounds and calculation (strictly birth year >= currentYear - 18 and ages 10 to 18)
  const getMinMaxDob = () => {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const maxObj = new Date(now.getFullYear() - 10, now.getMonth(), now.getDate());
    const minYear = now.getFullYear() - 18;
    const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    return { minDate: `${minYear}-01-01`, maxDate: fmt(maxObj) };
  };
  const { minDate: minDobAllowed, maxDate: maxDobAllowed } = getMinMaxDob();

  const calculateAge = (dobString) => {
    if (!dobString || typeof dobString !== 'string') return null;
    const match = dobString.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const birth = new Date(year, month - 1, day);
    if (
      birth.getFullYear() !== year ||
      birth.getMonth() !== month - 1 ||
      birth.getDate() !== day
    ) {
      return null;
    }
    const today = new Date();
    if (birth > today) return null;
    let age = today.getFullYear() - year;
    const mDiff = today.getMonth() - (month - 1);
    if (mDiff < 0 || (mDiff === 0 && today.getDate() < day)) {
      age--;
    }
    return age;
  };

  const calculatedAge = calculateAge(singleDob);
  const parsedBirthYear = singleDob && /^\d{4}/.test(singleDob) ? Number(singleDob.slice(0, 4)) : null;
  const minAllowedBirthYear = new Date().getFullYear() - 18;
  const isAgeValid =
    calculatedAge !== null &&
    calculatedAge >= 10 &&
    calculatedAge <= 18 &&
    parsedBirthYear !== null &&
    parsedBirthYear >= minAllowedBirthYear;
  const dob = singleDob;
  const passwordPolicy = validatePasswordPolicy(password);
  const isPasswordStrong = passwordPolicy.isValid;
  const [isOtpStep, setIsOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [debugReason, setDebugReason] = useState('');
  const [statusMessage, setStatusMessage] = useState(
    route?.params?.sessionExpired ? 'Your session has expired. Please log in again.' : ''
  );
  // Live username validation & uniqueness check
  useEffect(() => {
    if (activeTab !== 'signup' || !username) {
      setUsernameAvailable(null);
      setUsernameError('');
      return;
    }
    const clean = String(username).trim();
    if (clean.includes('@')) {
      setUsernameError('Username cannot contain @ or be an email address.');
      setUsernameAvailable(false);
      return;
    }
    if (clean.length < 3 || clean.length > 20) {
      setUsernameError('Username must be 3 to 20 characters.');
      setUsernameAvailable(false);
      return;
    }
    if (!/^[a-zA-Z0-9_]+$/.test(clean)) {
      setUsernameError('Only letters, numbers, and underscore allowed.');
      setUsernameAvailable(false);
      return;
    }
    setUsernameError('');
    setIsCheckingUsername(true);

    const timer = setTimeout(async () => {
      try {
        const apiHost = getApiHost();
        const checkRes = await fetch(`${apiHost}/api/auth/check-username?username=${encodeURIComponent(clean)}`);
        const checkData = await checkRes.json().catch(() => null);
        if (checkRes.ok && checkData) {
          if (checkData.available === false) {
            setUsernameAvailable(false);
            setUsernameError('This username is already taken. Try another!');
          } else {
            setUsernameAvailable(true);
            setUsernameError('');
          }
          setIsCheckingUsername(false);
          return;
        }
      } catch (err) { }

      try {
        const { data, error: qErr } = await supabase
          .from('child_profiles')
          .select('id, username')
          .ilike('username', clean)
          .maybeSingle();

        if (!qErr && data && data.username) {
          setUsernameAvailable(false);
          setUsernameError('This username is already taken. Try another!');
        } else {
          setUsernameAvailable(true);
          setUsernameError('');
        }
      } catch (err) {
        setUsernameAvailable(true);
        setUsernameError('');
      } finally {
        setIsCheckingUsername(false);
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [username, activeTab]);


  // Parent guidance popup
  const [showParentHelpModal, setShowParentHelpModal] = useState(false);
  // Resend countdown timer for parent consent code
  useEffect(() => {
    let interval = null;
    if (isWaitingParentConsent && parentResendCountdown > 0) {
      interval = setInterval(() => {
        setParentResendCountdown(prev => (prev > 1 ? prev - 1 : 0));
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isWaitingParentConsent, parentResendCountdown]);


  // 2-step first login welcome state
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);
  const [welcomeStep, setWelcomeStep] = useState(1);
  const [selectedAvatar, setSelectedAvatar] = useState('🧸');
  const [nickname, setNickname] = useState('');
  const [authenticatedChildData, setAuthenticatedChildData] = useState(null);

  const AVATARS = [
    { emoji: '🧸', name: 'Teddy' },
    { emoji: '🦁', name: 'Lion' },
    { emoji: '🦊', name: 'Fox' },
    { emoji: '🐼', name: 'Panda' },
    { emoji: '🦉', name: 'Owl' },
    { emoji: '🐬', name: 'Dolphin' },
  ];


  // Realtime subscription for parent approval
  useEffect(() => {
    if (!isWaitingParentConsent || !authenticatedChildData?.userId) return;

    const childUserId = authenticatedChildData.userId;
    const channel = supabase
      .channel(`child_consent_${childUserId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'child_profiles',
          filter: `user_id=eq.${childUserId}`
        },
        (payload) => {
          if (payload.new && payload.new.status === 'active') {
            setIsWaitingParentConsent(false);
            navigation.replace('ChildDashboard', {
              ...authenticatedChildData,
              status: 'active'
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isWaitingParentConsent, authenticatedChildData]);

  // Purge any stale stored plaintext credentials
  useEffect(() => {
    (async () => {
      try {
        await purgeStoredPasswords();
      } catch (e) { }
    })();
  }, []);

  const handleChildLogin = async () => {
    const rawInput = String(username || '').trim().toLowerCase();
    const isDirectEmail = rawInput.includes('@');
    const cleanUsername = isDirectEmail ? rawInput : rawInput.replace(/[^a-z0-9_]/g, '');
    if (!cleanUsername || !password) {
      setError(t('auth.wrongCredentialsChild', 'That username or password is not right. Try again.'));
      setDebugReason('MISSING_FIELDS');
      return;
    }

    setIsLoading(true);
    setError('');
    setDebugReason('');
    setStatusMessage('');

    try {
      // Direct authentication using username or direct email
      const internalEmail = isDirectEmail ? cleanUsername : `${cleanUsername}@child.alphacare.internal`;
      let reasonCode = '';

      let data = null;
      let sbError = null;
      try {
        const sbRes = await supabase.auth.signInWithPassword({
          email: internalEmail,
          password,
        });
        data = sbRes.data;
        sbError = sbRes.error;
      } catch (sbEx) {
        sbError = sbEx;
      }

      if (sbError) {
        reasonCode = sbError.code || sbError.status || sbError.message;
      }

      // Backend fallback if direct signIn failed
      let authUser = data?.user;
      if (sbError || !authUser) {
        try {
          const apiHost = getApiHost();
          const res = await fetch(`${apiHost}/api/auth/child-login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: rawInput, password }),
          }).catch(() => null);

          if (res) {
            const blData = await res.json().catch(() => null);
            if (res.ok && blData?.user) {
              authUser = blData.user;
              sbError = null;
              if (blData.token) {
                await AsyncStorage.setItem('@alphacare_auth_token', blData.token);
                await AsyncStorage.setItem('@alphacare_auth_token_child', blData.token);
                if (Platform.OS === 'web' && typeof window !== 'undefined') {
                  if (window.localStorage) {
                    window.localStorage.setItem('@alphacare_auth_token', blData.token);
                    window.localStorage.setItem('@alphacare_auth_token_child', blData.token);
                  }
                  if (window.sessionStorage) {
                    window.sessionStorage.setItem('@alphacare_tab_auth_token_child', blData.token);
                  }
                }
              }
            } else if (blData?.reason_code) {
              reasonCode = blData.reason_code;
            }
          }
        } catch (blEx) { }
      }

      if (sbError || !authUser) {
        setDebugReason(String(reasonCode || 'INVALID_CREDENTIALS'));
        throw new Error(t('auth.wrongCredentialsChild', 'That username or password is not right. Try again.'));
      }

      // Role verification: verify role is child or student
      const isInternalChildEmail = authUser.email && authUser.email.toLowerCase().endsWith('@child.alphacare.internal');
      const isMetaChild = (authUser.user_metadata?.role || '').toLowerCase() === 'child';

      let verifiedRole = authUser.app_metadata?.role || authUser.role;
      if (isInternalChildEmail || isMetaChild) {
        verifiedRole = 'child';
      } else if (!verifiedRole) {
        try {
          const { data: prof } = await supabase.from('profiles').select('role').eq('id', authUser.id).maybeSingle();
          if (prof?.role) verifiedRole = prof.role;
        } catch (e) { }
      }
      if (!verifiedRole) {
        verifiedRole = 'child';
      }
      verifiedRole = String(verifiedRole).toLowerCase().trim();

      if (verifiedRole === 'parent' || verifiedRole === 'counselor') {
        await supabase.auth.signOut().catch(() => { });
        throw new Error(`This account is not a child account. Please use the ${verifiedRole === 'parent' ? 'Parent' : 'Counselor'} Portal.`);
      }

      await storeUserRole('child');

      // Login should go straight to ChildDashboard; avatar/nickname setup is only for registration
      const welcomeKey = `@alphacare_child_welcomed_${authUser.id}`;
      await AsyncStorage.setItem(welcomeKey, 'true');
      const savedAvatar = await AsyncStorage.getItem(`@alphacare_child_avatar_${authUser.id}`);

      const userMeta = authUser.user_metadata || {};
      let savedNickname = null;
      try {
        savedNickname = await AsyncStorage.getItem(`@alphacare_child_nickname_${authUser.id}`);
        if (!savedNickname && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          savedNickname = window.localStorage.getItem(`@alphacare_child_nickname_${authUser.id}`);
        }
      } catch (e) { }

      const isGenericName = (val) => {
        const v = String(val || '').trim().toLowerCase();
        return !v || v === 'friend' || v === 'student' || v === 'child';
      };

      const candidateNames = [
        savedNickname,
        userMeta.nickname,
        authUser.name,
        userMeta.name,
        userMeta.full_name,
        authUser.username,
        userMeta.username,
        cleanUsername,
      ];
      const childName = candidateNames.find((n) => !isGenericName(n)) || cleanUsername;
      const resolvedUsername = authUser.username || userMeta.username || cleanUsername;

      // Clear any unscoped single-user caches from an earlier child account
      for (const staleKey of ['@alphacare_linked_counselor', '@alphacare_last_shared_report', '@alphacare_latest_assessment', 'alphacare_current_user']) {
        await AsyncStorage.removeItem(staleKey).catch(() => {});
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          try { window.localStorage.removeItem(staleKey); } catch (e) {}
        }
      }

      await AsyncStorage.setItem('@alphacare_active_user_name', childName);
      await AsyncStorage.setItem('@alphacare_child_name', childName);
      if (authUser.email) {
        await AsyncStorage.setItem('@alphacare_active_user_email', authUser.email);
        await AsyncStorage.setItem('@alphacare_child_email', authUser.email);
      }
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        if (window.localStorage) {
          window.localStorage.setItem('@alphacare_active_user_name', childName);
          window.localStorage.setItem('@alphacare_child_name', childName);
          if (authUser.email) {
            window.localStorage.setItem('@alphacare_active_user_email', authUser.email);
            window.localStorage.setItem('@alphacare_child_email', authUser.email);
          }
        }
        if (window.sessionStorage) {
          window.sessionStorage.setItem('@alphacare_tab_child_name', childName);
          window.sessionStorage.setItem('@alphacare_tab_child_id', String(authUser.id || ''));
        }
      }
      try {
        const existingProfileRaw = await AsyncStorage.getItem('@alphacare_child_profile_settings');
        const existingProfile = existingProfileRaw ? JSON.parse(existingProfileRaw) : {};
        const sameId = existingProfile?.userId && String(existingProfile.userId) === String(authUser.id);
        const sameEmail = existingProfile?.email && authUser.email && existingProfile.email.toLowerCase() === authUser.email.toLowerCase();
        const isSameAccount = sameId || sameEmail;
        const mergedProfile = {
          ...(isSameAccount ? existingProfile : {}),
          userId: authUser.id,
          email: authUser.email || (isSameAccount ? existingProfile?.email : '') || '',
          name: (isSameAccount && !isGenericName(existingProfile?.name)) ? existingProfile.name : childName,
          ...(savedAvatar ? { avatar: savedAvatar } : {}),
        };
        await AsyncStorage.setItem('@alphacare_child_profile_settings', JSON.stringify(mergedProfile));
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem('@alphacare_child_profile_settings', JSON.stringify(mergedProfile));
        }
      } catch (e) { }

      const childPayload = {
        name: childName,
        childName: childName,
        username: resolvedUsername,
        userId: authUser.id,
        email: authUser.email,
        age: userMeta.age || 14,
        ...(savedAvatar ? { avatar: savedAvatar } : {}),
      };

      navigation.replace('ChildDashboard', childPayload);
    } catch (err) {
      setError(err.message || t('auth.wrongCredentialsChild', 'That username or password is not right. Try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleChildRegister = async () => {
    const cleanUsername = String(username || '').trim().toLowerCase();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(fullName || cleanUsername).trim();

    if (!cleanName) {
      setError('Please enter your full name or nickname.');
      return;
    }
    if (!cleanUsername || cleanUsername.length < 3 || cleanUsername.length > 20 || !/^[a-zA-Z0-9_]+$/.test(cleanUsername)) {
      setError('Username must be 3 to 20 characters and contain only letters, numbers, or underscore.');
      return;
    }
    if (cleanUsername.includes('@')) {
      setError('Username cannot contain @ or be an email address.');
      return;
    }
    if (usernameAvailable === false) {
      setError('This username is already taken. Please choose another username.');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!dob || !isAgeValid) {
      setError(
        calculatedAge !== null
          ? `Registration is only allowed for ages 10 to 18 (entered age: ${calculatedAge}).`
          : t('auth.ageRestricted', 'AlphaCare is for ages 10 to 18. Please enter a valid date of birth.')
      );
      return;
    }
    if (!passwordPolicy.isValid) {
      setError(passwordPolicy.message);
      return;
    }

    setIsLoading(true);
    setError('');
    setStatusMessage('');

    try {
      const apiHost = getApiHost();
      const res = await fetch(`${apiHost}/api/auth/send-registration-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          password,
          name: cleanName,
          username: cleanUsername,
          role: 'child',
          date_of_birth: dob
        })
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok || !resData?.success) {
        throw new Error(resData?.error || 'Could not send verification OTP. Please try again.');
      }

      setOtpCode('');
      setIsOtpStep(true);
      setStatusMessage(`We sent a 6-digit OTP to ${cleanEmail}. Check your Gmail inbox (or Spam) and enter it below.`);
    } catch (err) {
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendChildOtp = async () => {
    const cleanUsername = String(username || '').trim().toLowerCase();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(fullName || cleanUsername).trim();
    setError('');
    setIsLoading(true);
    try {
      const apiHost = getApiHost();
      const res = await fetch(`${apiHost}/api/auth/send-registration-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          password,
          name: cleanName,
          username: cleanUsername,
          role: 'child',
          date_of_birth: dob
        })
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok || !resData?.success) {
        throw new Error(resData?.error || 'Could not resend OTP.');
      }
      setStatusMessage(`A fresh 6-digit OTP has been sent to ${cleanEmail}.`);
    } catch (err) {
      setError(err.message || 'Could not resend OTP.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyChildOtp = async (codeOverride) => {
    const codeToVerify = typeof codeOverride === 'string' && codeOverride.length === 6 ? codeOverride : otpCode;
    if (!codeToVerify || codeToVerify.trim().length < 6) {
      setError('Please enter the 6-digit verification code.');
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanUsername = String(username || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
      const cleanName = String(fullName || cleanUsername).trim();

      const apiHost = getApiHost();
      const res = await fetch(`${apiHost}/api/auth/verify-registration-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          otp: codeToVerify.trim()
        })
      });
      const resData = await res.json().catch(() => ({}));

      if (!res.ok || !resData?.user) {
        throw new Error(resData?.error || 'Invalid or expired code. Please try again.');
      }

      if (resData.token) {
        await AsyncStorage.setItem('@alphacare_auth_token', resData.token);
        await AsyncStorage.setItem('@alphacare_auth_token_child', resData.token);
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          if (window.localStorage) {
            window.localStorage.setItem('@alphacare_auth_token', resData.token);
            window.localStorage.setItem('@alphacare_auth_token_child', resData.token);
          }
          if (window.sessionStorage) {
            window.sessionStorage.setItem('@alphacare_tab_auth_token_child', resData.token);
            window.sessionStorage.setItem('@alphacare_tab_child_name', cleanName);
            window.sessionStorage.setItem('@alphacare_tab_child_id', String(resData.user?.id || ''));
          }
          window.__ALPHACARE_ACTIVE_PORTAL_USER__ = { role: 'child', name: cleanName };
        }
      }
      await storeUserRole('child');
      for (const staleKey of ['@alphacare_linked_counselor', '@alphacare_last_shared_report', '@alphacare_latest_assessment', '@alphacare_child_profile_settings', 'alphacare_current_user']) {
        await AsyncStorage.removeItem(staleKey).catch(() => {});
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          try { window.localStorage.removeItem(staleKey); } catch (e) {}
        }
      }
      await AsyncStorage.setItem('@alphacare_active_user_name', cleanName);
      await AsyncStorage.setItem('@alphacare_active_user_email', cleanEmail);
      await AsyncStorage.setItem('@alphacare_child_name', cleanName);
      await AsyncStorage.setItem('@alphacare_child_email', cleanEmail);
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('@alphacare_active_user_name', cleanName);
        window.localStorage.setItem('@alphacare_active_user_email', cleanEmail);
        window.localStorage.setItem('@alphacare_child_name', cleanName);
        window.localStorage.setItem('@alphacare_child_email', cleanEmail);
      }

      const childPayload = {
        name: cleanName,
        childName: cleanName,
        username: resData.user.username || cleanUsername,
        userId: resData.user.id,
        email: cleanEmail,
        date_of_birth: dob,
        age: calculatedAge
      };
      setAuthenticatedChildData(childPayload);
      setNickname(cleanName);
      setIsOtpStep(false);
      setStatusMessage('');
      setShowWelcomeModal(true);
    } catch (err) {
      setError(err.message || 'OTP verification failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleFinishWelcome = async () => {
    if (!authenticatedChildData) return;
    try {
      await storeUserRole('child');
      const welcomeKey = `@alphacare_child_welcomed_${authenticatedChildData.userId}`;
      await AsyncStorage.setItem(welcomeKey, 'true');
      await AsyncStorage.setItem(`@alphacare_child_avatar_${authenticatedChildData.userId}`, selectedAvatar);
      const chosenNickname = nickname.trim() || authenticatedChildData.name || authenticatedChildData.childName;
      if (chosenNickname) {
        await AsyncStorage.setItem(`@alphacare_active_user_name`, chosenNickname);
        await AsyncStorage.setItem(`@alphacare_child_nickname_${authenticatedChildData.userId}`, chosenNickname);
        const profileObj = {
          email: authenticatedChildData.email || '',
          name: chosenNickname,
          avatar: selectedAvatar,
        };
        await AsyncStorage.setItem('@alphacare_child_profile_settings', JSON.stringify(profileObj));
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(`@alphacare_child_nickname_${authenticatedChildData.userId}`, chosenNickname);
          window.localStorage.setItem('@alphacare_child_profile_settings', JSON.stringify(profileObj));
        }

        // Persist nickname to backend/Supabase so future logins show it immediately
        try {
          let token = await AsyncStorage.getItem('@alphacare_auth_token');
          if (!token && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
            token = window.localStorage.getItem('@alphacare_auth_token');
          }
          if (token) {
            await fetch(`${getApiHost()}/api/user/profile`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ name: chosenNickname, nickname: chosenNickname }),
            }).catch(() => null);
          } else {
            await supabase.auth.updateUser({
              data: { name: chosenNickname, nickname: chosenNickname },
            }).catch(() => null);
          }
        } catch (syncErr) { }
      }
      if (authenticatedChildData.email) {
        await AsyncStorage.setItem(`@alphacare_active_user_email`, authenticatedChildData.email);
      }
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        if (chosenNickname) window.localStorage.setItem('@alphacare_active_user_name', chosenNickname);
        if (authenticatedChildData.email) window.localStorage.setItem('@alphacare_active_user_email', authenticatedChildData.email);
      }
    } catch (e) { }

    setShowWelcomeModal(false);
    navigation.replace('ChildDashboard', {
      ...authenticatedChildData,
      childName: nickname.trim() || authenticatedChildData.name,
      avatar: selectedAvatar,
    });
  };

  return (
    <View style={styles.root}>
      {/* Playful Soft Pastel Gradient */}
      <LinearGradient
        colors={['#F5F3FF', '#EDE9FE', '#FEF3C7', '#ECFDF5']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Unified Top Navigation Header */}
        <AuthHeader
          onBack={() => navigation.navigate('RoleSelection')}
          maxWidth={THEME.dimensions.cardMaxWidth}
        />

        {/* Playful Central Child Login Card */}
        <View style={styles.card}>
          {/* Header with Mascot */}
          <View style={styles.header}>
            <View style={styles.mascotCircle}>
              <Text style={{ fontSize: 48 }}>🧸</Text>
            </View>
            <Text style={styles.title}>
              {t('auth.childLoginTitle', 'Child Space 🧸')}
            </Text>
            <Text style={styles.subtitle}>
              {activeTab === 'login'
                ? t('auth.childLoginSub', 'Enter your username and password to step inside your safe space.')
                : 'Create your private, safe account with your nickname & details.'}
            </Text>
          </View>

          {/* Login / Create Account Tabs */}
          <AuthTabs
            activeTab={activeTab}
            onChangeTab={(tab) => {
              setActiveTab(tab);
              setError('');
              setStatusMessage('');
              setIsOtpStep(false);
            }}
            loginLabel={t('auth.tabLogin', 'Log in')}
            createLabel={t('auth.tabCreateAccount', 'Create account')}
            accentColor="#7C4DFF"
          />

          {/* Form */}
          <View style={[styles.form, { marginTop: 14 }]}>
            <InlineError message={error} />
            {__DEV__ && debugReason ? (
              <Text style={{ fontSize: 11, color: '#94A3B8', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', marginTop: -6, marginBottom: 8, textAlign: 'center' }}>
                [debug: {debugReason}]
              </Text>
            ) : null}
            {statusMessage ? (
              <View style={styles.statusBox}>
                <Text style={styles.statusText}>{statusMessage}</Text>
              </View>
            ) : null}

            {/* TAB 1: LOGIN */}
            {activeTab === 'login' && (
              <>
                <TextField
                  label={t('auth.usernameOrEmail', 'Username or Email')}
                  value={username}
                  onChangeText={(txt) => {
                    setUsername(txt);
                    setError('');
                  }}
                  placeholder="e.g. riya or riya@gmail.com"
                  autoCapitalize="none"
                  required
                  height={56}
                  accentColor="#7C4DFF"
                />

                <PasswordField
                  label={t('auth.password', 'Password')}
                  value={password}
                  onChangeText={(txt) => {
                    setPassword(txt);
                    setError('');
                  }}
                  placeholder="••••••••"
                  required
                  height={56}
                  accentColor="#7C4DFF"
                  onSubmitEditing={handleChildLogin}
                />

                <PrimaryButton
                  title={isLoading ? t('common.loading', 'Loading...') : `🚀 ${t('auth.letsGo', "Let's go")}!`}
                  onPress={handleChildLogin}
                  loading={isLoading}
                  gradientColors={['#7C4DFF', '#FFB74D']}
                  style={{ marginTop: 12, height: 56, borderRadius: 20 }}
                />
              </>
            )}

            {/* TAB 2: CREATE ACCOUNT (Child Self-Registration) */}
            {activeTab === 'signup' && !isOtpStep && !isWaitingParentConsent && (
              <>
                {/* 1. Full Name / Nickname */}
                <TextField
                  label={t('auth.fullName', 'Full Name / Nickname')}
                  value={fullName}
                  onChangeText={(txt) => {
                    setFullName(txt);
                    setError('');
                  }}
                  placeholder="e.g. Riya Sharma"
                  required
                  height={52}
                  accentColor="#7C4DFF"
                />

                {/* 2. Username with helper text and live uniqueness check */}
                <View style={{ marginBottom: 12 }}>
                  <TextField
                    label={t('auth.username', 'Username')}
                    value={username}
                    onChangeText={(txt) => {
                      setUsername(txt);
                      setError('');
                    }}
                    placeholder="e.g. rahul"
                    autoCapitalize="none"
                    required
                    height={52}
                    accentColor="#7C4DFF"
                    helperText={t('auth.usernameHelper', '4–20 characters. Letters, numbers, and underscore only. No @ allowed.')}
                  />
                  {usernameError ? (
                    <Text style={{ fontSize: 12, color: '#DC2626', marginTop: 4, marginLeft: 4, fontWeight: '500' }}>
                      {usernameError}
                    </Text>
                  ) : null}
                </View>

                {/* 3. Your Email Address */}
                <TextField
                  label={t('auth.email', 'Your Email Address')}
                  value={email}
                  onChangeText={(txt) => {
                    setEmail(txt);
                    setError('');
                  }}
                  placeholder="e.g. riya@gmail.com"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  required
                  height={52}
                  accentColor="#7C4DFF"
                />

                {/* 4. Single Unified Date of Birth Picker strictly 10 to 18 years */}
                <View style={{ marginBottom: 16 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: '#374151' }}>
                      {t('auth.dob', 'Date of Birth')} <Text style={{ color: '#EF4444' }}>*</Text>
                    </Text>
                    {calculatedAge !== null ? (
                      <View style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        backgroundColor: isAgeValid ? '#EDE9FE' : '#FEE2E2',
                        paddingHorizontal: 10,
                        paddingVertical: 3,
                        borderRadius: 12,
                        gap: 4
                      }}>
                        <Ionicons
                          name={isAgeValid ? "shield-checkmark" : "alert-circle"}
                          size={14}
                          color={isAgeValid ? "#7C3AED" : "#DC2626"}
                        />
                        <Text style={{
                          fontSize: 12,
                          fontWeight: '800',
                          color: isAgeValid ? '#7C3AED' : '#DC2626'
                        }}>
                          {isAgeValid
                            ? t('auth.ageChip', 'Age {{age}} ✓', { age: calculatedAge })
                            : `Age ${calculatedAge} ✗`}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {Platform.OS === 'web' ? (
                    <input
                      type="date"
                      value={singleDob}
                      min={minDobAllowed}
                      max={maxDobAllowed}
                      onChange={(e) => {
                        setSingleDob(e.target.value);
                        setError('');
                      }}
                      style={{
                        width: '100%',
                        height: 50,
                        borderRadius: 14,
                        border: singleDob && !isAgeValid ? '1.5px solid #DC2626' : '1.5px solid #E2E8F0',
                        padding: '0 14px',
                        fontSize: 15,
                        fontWeight: '500',
                        color: '#0F172A',
                        backgroundColor: singleDob && !isAgeValid ? '#FEF2F2' : '#FFFFFF',
                        outline: 'none',
                        boxSizing: 'border-box',
                        fontFamily: 'inherit',
                      }}
                    />
                  ) : (
                    <TextField
                      value={singleDob}
                      onChangeText={(val) => {
                        setSingleDob(val);
                        setError('');
                      }}
                      placeholder="YYYY-MM-DD"
                      height={50}
                      accentColor={singleDob && !isAgeValid ? '#DC2626' : '#7C4DFF'}
                    />
                  )}

                  {!isAgeValid && (calculatedAge !== null || Boolean(singleDob.trim())) ? (
                    <View style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      backgroundColor: '#FEF2F2',
                      borderColor: '#FCA5A5',
                      borderWidth: 1,
                      borderRadius: 10,
                      padding: 8,
                      marginTop: 6,
                      gap: 6
                    }}>
                      <Ionicons name="information-circle" size={16} color="#DC2626" />
                      <Text style={{ fontSize: 12, color: '#DC2626', fontWeight: '600', flex: 1 }}>
                        {calculatedAge !== null
                          ? `Registration is only allowed for ages 10 to 18 (your age: ${calculatedAge}).`
                          : 'Please enter a valid Date of Birth in YYYY-MM-DD format (ages 10 to 18 only).'}
                      </Text>
                    </View>
                  ) : (
                    <Text style={{ fontSize: 11, color: '#64748B', marginTop: 4, marginLeft: 2 }}>
                      Ages 10 to 18 eligible for safe space registration.
                    </Text>
                  )}
                </View>

                {/* 5. Password with Strength Meter */}
                <PasswordField
                  label={t('auth.password', 'Create Password')}
                  value={password}
                  onChangeText={(txt) => {
                    setPassword(txt);
                    setError('');
                  }}
                  placeholder="•••••••• (min 10 characters)"
                  required
                  height={52}
                  accentColor="#7C4DFF"
                  showStrengthMeter={true}
                  isNewPassword={true}
                />

                {/* 6. Submit Button */}
                <PrimaryButton
                  title={isLoading ? t('common.loading', 'Creating Account...') : 'Create My Account'}
                  onPress={handleChildRegister}
                  loading={isLoading}
                  disabled={!isAgeValid || !isPasswordStrong || usernameAvailable === false || isLoading}
                  gradientColors={isAgeValid && isPasswordStrong && usernameAvailable !== false ? ['#7C4DFF', '#6D28D9'] : ['#CBD5E1', '#94A3B8']}
                  style={{ marginTop: 12, height: 56, borderRadius: 20 }}
                />
              </>
            )}

            {/* TAB 2B: WAITING FOR PARENT APPROVAL SCREEN */}
            {activeTab === 'signup' && isWaitingParentConsent && (
              <View style={{ alignItems: 'center', paddingVertical: 12 }}>
                <View style={{
                  width: 68,
                  height: 68,
                  borderRadius: 34,
                  backgroundColor: '#EDE9FE',
                  justifyContent: 'center',
                  alignItems: 'center',
                  marginBottom: 16
                }}>
                  <Ionicons name="hourglass-outline" size={36} color="#7C4DFF" />
                </View>

                <Text style={{ fontSize: 20, fontWeight: '800', color: '#1E293B', textAlign: 'center', marginBottom: 8 }}>
                  {t('auth.waitingForParent', 'Waiting for your parent')}
                </Text>

                <Text style={{ fontSize: 14, color: '#64748B', textAlign: 'center', lineHeight: 21, marginBottom: 18 }}>
                  {t('auth.waitingForParentSub', 'We have sent an approval request and a 6-digit confirmation code to your parent or guardian.')}
                </Text>

                <View style={{
                  backgroundColor: '#F8F9FE',
                  borderColor: '#E2E8F0',
                  borderWidth: 1,
                  borderRadius: 14,
                  padding: 14,
                  width: '100%',
                  marginBottom: 18
                }}>
                  <Text style={{ fontSize: 12, color: '#64748B', textAlign: 'center' }}>
                    Parent Email: <Text style={{ fontWeight: '700', color: '#1E293B' }}>{authenticatedChildData?.parentEmail || ''}</Text>
                  </Text>
                  <Text style={{ fontSize: 11, color: '#94A3B8', textAlign: 'center', marginTop: 4 }}>
                    Your safe space will automatically unlock as soon as your parent enters the code in their portal.
                  </Text>
                </View>

                {/* Resend Code Button with 60s countdown */}
                <TouchableOpacity
                  disabled={parentResendCountdown > 0 || isLoading}
                  onPress={async () => {
                    if (parentResendCountdown > 0) return;
                    setIsLoading(true);
                    try {
                      const apiHost = getApiHost();
                      await fetch(`${apiHost}/api/consent/request`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          childId: authenticatedChildData?.userId,
                          childName: authenticatedChildData?.name,
                          childEmail: authenticatedChildData?.email,
                          parentEmail: authenticatedChildData?.parentEmail || '',
                          dateOfBirth: authenticatedChildData?.date_of_birth
                        })
                      });
                      setParentResendCountdown(60);
                      setStatusMessage('New approval code sent to parent.');
                    } catch (e) {
                      setError('Could not resend code. Please try again.');
                    } finally {
                      setIsLoading(false);
                    }
                  }}
                  style={{
                    paddingVertical: 10,
                    paddingHorizontal: 16,
                    borderRadius: 12,
                    backgroundColor: parentResendCountdown > 0 ? '#F1F5F9' : '#EDE9FE',
                    marginBottom: 14
                  }}
                >
                  <Text style={{
                    fontSize: 13,
                    fontWeight: '700',
                    color: parentResendCountdown > 0 ? '#94A3B8' : '#7C4DFF'
                  }}>
                    {parentResendCountdown > 0
                      ? `Resend Code (${parentResendCountdown}s)`
                      : t('auth.resendParentCode', 'Resend Code to Parent')}
                  </Text>
                </TouchableOpacity>

                {/* Sign Out Button */}
                <TouchableOpacity
                  onPress={async () => {
                    await supabase.auth.signOut().catch(() => { });
                    setIsWaitingParentConsent(false);
                    setActiveTab('login');
                  }}
                  style={{ paddingVertical: 8 }}
                >
                  <Text style={{ fontSize: 13, color: '#64748B', fontWeight: '600' }}>
                    Sign Out & Return Later
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* OTP VERIFICATION STEP IF EMAIL CONFIRMATION IS REQUIRED */}
            {activeTab === 'signup' && isOtpStep && (
              <>
                <Text style={{ fontSize: 14, color: '#475569', marginBottom: 16, textAlign: 'center' }}>
                  Please enter the 6-digit code sent to your email to confirm your account:
                </Text>

                <OTPInput
                  value={otpCode}
                  onChange={(val) => {
                    setOtpCode(val);
                    if (error) setError('');
                  }}
                  onComplete={(val) => {
                    setOtpCode(val);
                    handleVerifyChildOtp(val);
                  }}
                  onResend={handleResendChildOtp}
                  isResending={isLoading}
                  resendSeconds={60}
                  disabled={isLoading}
                />

                <PrimaryButton
                  title={isLoading ? 'Verifying...' : '✅ Verify & Continue'}
                  onPress={() => handleVerifyChildOtp(otpCode)}
                  loading={isLoading}
                  gradientColors={['#7C4DFF', '#00BCD4']}
                  style={{ marginTop: 16, height: 56, borderRadius: 20 }}
                />

                <TouchableOpacity
                  onPress={() => setIsOtpStep(false)}
                  style={{ marginTop: 12, alignItems: 'center' }}
                >
                  <Text style={{ fontSize: 13, color: '#7C4DFF', fontWeight: '600' }}>
                    ← Edit Details / Change Email
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>
            🌸 A friendly, private space made just for you.
          </Text>
        </View>
      </ScrollView>

      {/* ─────────────────────────────────────────────────────────────
          PARENT HELP MODAL
      ───────────────────────────────────────────────────────────── */}
      <Modal
        visible={showParentHelpModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowParentHelpModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={{ fontSize: 40, textAlign: 'center', marginBottom: 12 }}>👨‍👩‍👧</Text>
            <Text style={styles.modalHeading}>Parent-Managed Child Accounts</Text>
            <Text style={styles.modalBody}>
              To protect your safety and privacy, child accounts in AlphaCare cannot be registered directly.
              {'\n\n'}
              Ask your mom, dad, or guardian to open the <Text style={{ fontWeight: '800', color: '#7C4DFF' }}>Parent Portal</Text> and add you from their dashboard.
              {'\n\n'}
              Once created, they will give you your username and password so you can log in right here!
            </Text>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => setShowParentHelpModal(false)}
              activeOpacity={0.8}
            >
              <Text style={styles.modalCloseText}>Got it, thanks! 👍</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ─────────────────────────────────────────────────────────────
          2-STEP FIRST LOGIN WELCOME MODAL
      ───────────────────────────────────────────────────────────── */}
      <Modal
        visible={showWelcomeModal}
        transparent
        animationType="slide"
        onRequestClose={() => { }}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxWidth: 460 }]}>
            <Text style={styles.welcomeTitle}>
              {t('auth.childWelcome', 'Welcome to AlphaCare! 🌟')}
            </Text>
            <Text style={styles.welcomeSub}>
              {welcomeStep === 1
                ? t('auth.chooseAvatar', 'Choose an Avatar for your profile')
                : t('auth.chooseNickname', 'Choose a friendly nickname')}
            </Text>

            {welcomeStep === 1 && (
              <View style={styles.avatarGrid}>
                {AVATARS.map((av) => (
                  <TouchableOpacity
                    key={av.name}
                    style={[
                      styles.avatarBox,
                      selectedAvatar === av.emoji && styles.avatarBoxActive,
                    ]}
                    onPress={() => setSelectedAvatar(av.emoji)}
                    activeOpacity={0.7}
                  >
                    <Text style={{ fontSize: 36 }}>{av.emoji}</Text>
                    <Text style={styles.avatarName}>{av.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {welcomeStep === 2 && (
              <View style={{ width: '100%', marginVertical: 16 }}>
                <View style={{ alignItems: 'center', marginBottom: 16 }}>
                  <View style={styles.selectedAvatarPreview}>
                    <Text style={{ fontSize: 50 }}>{selectedAvatar}</Text>
                  </View>
                </View>
                <TextField
                  label="Your Nickname"
                  value={nickname}
                  onChangeText={setNickname}
                  placeholder="e.g. Star, Sunny, Champ"
                  height={56}
                  accentColor="#7C4DFF"
                />
              </View>
            )}

            <View style={{ width: '100%', marginTop: 14 }}>
              {welcomeStep === 1 ? (
                <PrimaryButton
                  title="Next: Choose Nickname →"
                  onPress={() => setWelcomeStep(2)}
                  gradientColors={['#7C4DFF', '#FFB74D']}
                  style={{ height: 52 }}
                />
              ) : (
                <PrimaryButton
                  title="Enter Safe Space ✨"
                  onPress={handleFinishWelcome}
                  gradientColors={['#7C4DFF', '#80CBC4']}
                  style={{ height: 52 }}
                />
              )}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'flex-start',
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  card: {
    width: '100%',
    maxWidth: THEME.dimensions.cardMaxWidth,
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radii.card,
    paddingHorizontal: THEME.spacing.cardPadding,
    paddingVertical: 24,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    ...THEME.shadows.card,
  },
  header: {
    alignItems: 'center',
    marginBottom: 16,
  },
  mascotCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FAF5FF',
    borderWidth: 2,
    borderColor: '#EDE7F6',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
    shadowColor: '#FFB74D',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    color: '#1E1B4B',
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
    paddingHorizontal: 8,
  },
  form: {
    width: '100%',
  },
  statusBox: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 10,
    marginBottom: 14,
  },
  statusText: {
    fontSize: 12.5,
    color: '#92400E',
    fontWeight: '700',
    textAlign: 'center',
  },
  parentHelpLink: {
    minHeight: 48,
    marginTop: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  parentHelpText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#7C4DFF',
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
  footer: {
    marginTop: 24,
    alignItems: 'center',
  },
  footerText: {
    fontSize: 12.5,
    color: '#7C3AED',
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
  },
  modalHeading: {
    fontSize: 19,
    fontWeight: '900',
    color: '#1E1B4B',
    textAlign: 'center',
    marginBottom: 12,
  },
  modalBody: {
    fontSize: 13.5,
    color: '#475569',
    lineHeight: 21,
    textAlign: 'center',
    marginBottom: 20,
  },
  modalCloseBtn: {
    backgroundColor: '#7C4DFF',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 16,
    width: '100%',
    alignItems: 'center',
  },
  modalCloseText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
  },
  welcomeTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#1E1B4B',
    textAlign: 'center',
    marginBottom: 6,
  },
  welcomeSub: {
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 18,
  },
  avatarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'center',
    marginBottom: 16,
  },
  avatarBox: {
    width: 86,
    height: 86,
    borderRadius: 18,
    backgroundColor: '#F8FAFC',
    borderWidth: 2,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarBoxActive: {
    borderColor: '#7C4DFF',
    backgroundColor: '#FAF5FF',
    transform: [{ scale: 1.05 }],
  },
  avatarName: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    marginTop: 4,
  },
  selectedAvatarPreview: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#FAF5FF',
    borderWidth: 2,
    borderColor: '#7C4DFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
