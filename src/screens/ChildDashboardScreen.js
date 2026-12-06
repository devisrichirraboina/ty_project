import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, StyleSheet, TouchableOpacity, ScrollView, Image, useWindowDimensions, Platform, Modal, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../services/supabaseClient';
import { BarChart } from '../components/charts/BarChart';
import { AppIcon } from '../components/icons/AppIcon';
import { NotificationCenterModal } from '../components/NotificationCenterModal';
import { ProfilePrivacyView } from '../components/ProfilePrivacyView';
import { LanguageDropdown } from '../components/LanguageDropdown';
import { ChildSidebar } from '../components/ChildSidebar';
import { getApiHost } from '../services/apiConfig';
import { enforceScreenRole, clearUserAuthSession, getOrMigrateUserStorage, setUserStorage } from '../services/authGuard';
import { formatWeekday, formatDate, formatNumber } from '../services/i18n';
import { calculateStreak, syncAndLoadChildMoods, recordChildMoodEntry, recordChildActivity } from '../services/streakService';
import { calculateStressAssessment } from '../services/stressEngine';

export const ChildDashboardScreen = ({ navigation, route }) => {
  const { t, i18n } = useTranslation();
  const { width, height: windowHeight } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' ? width >= 600 : width >= 768;

  const [userName, setUserName] = useState(route?.params?.childName || route?.params?.name || 'Friend');

  const [activeTab, setActiveTab] = useState('Home');
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [selectedMood, setSelectedMood] = useState(null);
  const [userStreak, setUserStreak] = useState(0);
  const [totalSessionsCompleted, setTotalSessionsCompleted] = useState(0);
  const [isSavingMood, setIsSavingMood] = useState(false);
  const [showMoodSuccess, setShowMoodSuccess] = useState(false);
  const [stressLevel, setStressLevel] = useState(null);
  const [moodHistory, setMoodHistory] = useState([]);
  const [counselorRecs, setCounselorRecs] = useState([]);

  // M11 — Consent, Privacy & Data Security State
  const [isConsentModalVisible, setIsConsentModalVisible] = useState(false);

  // M10 — Notifications & Alerts State
  const [isNotificationModalVisible, setIsNotificationModalVisible] = useState(false);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);

  // M9 — Smart Recommendation Engine State
  const [smartRecs, setSmartRecs] = useState([]);
  const [recAffirmation, setRecAffirmation] = useState(null);
  const [isRecLoading, setIsRecLoading] = useState(false);
  const [completedRecIds, setCompletedRecIds] = useState({});

  // M8 — Child Wellness Reports & Analytics State
  const [isReportModalVisible, setIsReportModalVisible] = useState(false);
  const [reportPeriod, setReportPeriod] = useState('weekly'); // 'weekly' | 'monthly'
  const [reportData, setReportData] = useState(null);
  const [isReportLoading, setIsReportLoading] = useState(false);

  // Recovery & Intervention Progress Tracking State
  const [isProgressModalVisible, setIsProgressModalVisible] = useState(false);
  const [recoveryProgress, setRecoveryProgress] = useState(null);
  const [isProgressLoading, setIsProgressLoading] = useState(false);

  // Child Profile & Avatar Edit Modal State
  const [isEditProfileModalVisible, setIsEditProfileModalVisible] = useState(false);
  const [editNameInput, setEditNameInput] = useState(userName);
  const [editAgeInput, setEditAgeInput] = useState('11');
  const [editBioInput, setEditBioInput] = useState('Loving my creative journey on AlphaCare ✨');
  const [editFavoriteActivity, setEditFavoriteActivity] = useState('Color Calm');
  const [selectedAvatar, setSelectedAvatar] = useState('👦');
  const [userPhotoUrl, setUserPhotoUrl] = useState(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // M15 — Child Direct Safety / Bullying Reporting Modal State
  const [isSafetyModalVisible, setIsSafetyModalVisible] = useState(false);
  const [safetyModalTab, setSafetyModalTab] = useState('new'); // 'new' | 'history'
  const [safetyCategory, setSafetyCategory] = useState('Bullying');
  const [safetyDescription, setSafetyDescription] = useState('');
  const [safetyDate, setSafetyDate] = useState(new Date().toISOString().split('T')[0]);
  const [safetyDetails, setSafetyDetails] = useState('');
  const [isSubmittingSafety, setIsSubmittingSafety] = useState(false);
  const [safetySuccessMsg, setSafetySuccessMsg] = useState(false);
  const [childSafetyHistory, setChildSafetyHistory] = useState([]);
  const [isLoadingSafetyHistory, setIsLoadingSafetyHistory] = useState(false);

  const decodeChildJwtPayload = (jwtToken) => {
    try {
      const parts = String(jwtToken || '').split('.');
      if (parts.length !== 3 || typeof atob !== 'function') return null;
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(escape(atob(b64))));
    } catch (e) {
      return null;
    }
  };

  const loadChildSafetyHistory = async () => {
    setIsLoadingSafetyHistory(true);
    try {
      const localToken = await getLocalAuthToken();
      const jwtPayload = localToken ? decodeChildJwtPayload(localToken) : null;
      const token = await getAuthToken();
      let remoteReports = [];
      if (token) {
        try {
          const res = await fetch(`${getApiHost()}/api/safety-reports`, {
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            const json = await res.json();
            if (Array.isArray(json.reports)) {
              remoteReports = json.reports;
            }
          }
        } catch (e) { }
      }

      const activeChildId = String(jwtPayload?.sub || route?.params?.userId || '');
      const activeEmail = String(
        jwtPayload?.email ||
        route?.params?.email ||
        (await AsyncStorage.getItem('@alphacare_child_email')) ||
        (await AsyncStorage.getItem('@alphacare_active_user_email')) ||
        ''
      ).toLowerCase();

      const scopedKey = activeChildId ? `@alphacare_safety_reports_child_${activeChildId}` : '@alphacare_safety_reports';
      let existingStr = await AsyncStorage.getItem(scopedKey);
      if (!existingStr && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        existingStr = window.localStorage.getItem(scopedKey);
      }
      const localList = existingStr ? JSON.parse(existingStr) : [];
      const ownLocal = (Array.isArray(localList) ? localList : []).filter((r) => {
        if (activeChildId && r.child_id && String(r.child_id) === activeChildId) return true;
        if (activeEmail && r.child_email && String(r.child_email).toLowerCase() === activeEmail) return true;
        return false;
      });

      const merged = [...remoteReports];
      ownLocal.forEach((lr) => {
        if (!merged.some((mr) => String(mr.id) === String(lr.id))) {
          merged.push(lr);
        }
      });
      merged.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
      setChildSafetyHistory(merged);
    } catch (e) {
      console.log('Error loading child safety history:', e);
    } finally {
      setIsLoadingSafetyHistory(false);
    }
  };

  useEffect(() => {
    if (isSafetyModalVisible) {
      loadChildSafetyHistory();
    }
  }, [isSafetyModalVisible]);

  const handleSubmitChildSafetyReport = async () => {
    if (!safetyDescription.trim()) {
      return;
    }
    setIsSubmittingSafety(true);
    try {
      const localToken = await getLocalAuthToken();
      const jwtPayload = localToken ? decodeChildJwtPayload(localToken) : null;
      const token = await getAuthToken();
      let user = null;
      if (!localToken) {
        try {
          const { data } = await supabase.auth.getUser();
          user = data?.user || null;
        } catch (e) { }
      }
      const resolvedChildId = jwtPayload?.sub || user?.id || route?.params?.userId || 'child_user';
      const activeEmail = (
        jwtPayload?.email ||
        user?.email ||
        route?.params?.email ||
        (await AsyncStorage.getItem('@alphacare_child_email')) ||
        (await AsyncStorage.getItem('@alphacare_active_user_email')) ||
        ''
      ).toLowerCase();

      let reportItem = {
        id: 'safety_rep_' + Date.now(),
        child_id: resolvedChildId,
        child_name: userName,
        child_email: activeEmail,
        parent_id: null,
        incident_type: safetyCategory,
        incident_date: safetyDate,
        location: safetyDetails.trim() || 'School / Online',
        description: safetyDescription.trim(),
        created_at: new Date().toISOString(),
        status: 'Submitted — Under Review',
        reported_by: 'child',
        reviewed_by: 'School Counselor & Wellbeing Safety Team'
      };

      // Sync to AlphaCare backend so Counselors & linked Parents receive it across sessions/devices
      if (token) {
        try {
          const apiRes = await fetch(`${getApiHost()}/api/safety-reports`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(reportItem)
          });
          if (apiRes.ok) {
            const apiJson = await apiRes.json();
            if (apiJson?.report) {
              reportItem = apiJson.report;
            }
          }
        } catch (apiErr) { }
      }

      // Persist ONLY to this child's scoped safety reports storage
      const scopedKey = `@alphacare_safety_reports_child_${resolvedChildId}`;
      const existingStr = await AsyncStorage.getItem(scopedKey);
      const list = existingStr ? JSON.parse(existingStr) : [];
      list.unshift(reportItem);
      const serialized = JSON.stringify(list);
      await AsyncStorage.setItem(scopedKey, serialized);
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(scopedKey, serialized);
      }

      // Also trigger Supabase alert record if online & UUID present
      try {
        if (!localToken && user?.id) {
          await supabase.from('alerts').insert({
            child_id: user.id,
            risk_level: 'Critical',
            contributing_factors: [
              `[STUDENT DIRECT REPORT] ${safetyCategory}: ${safetyDescription.trim()}`,
              `Details: ${safetyDetails.trim() || 'Direct child report'}`
            ],
            status: 'New'
          });
        }
      } catch (dbErr) { }

      setChildSafetyHistory((prev) => [reportItem, ...prev.filter((r) => r.id !== reportItem.id)]);
      setSafetySuccessMsg(true);
      setSafetyDescription('');
      setSafetyDetails('');
      setTimeout(() => {
        setSafetySuccessMsg(false);
        setSafetyModalTab('history');
      }, 1600);
    } catch (e) {
      console.log('Error submitting child safety report:', e);
    } finally {
      setIsSubmittingSafety(false);
    }
  };

  // Search Bar State & Catalog
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);

  const searchableItems = [
    { title: t('dashboard.cardFaceScanTitle', 'Face Scan'), type: t('dashboard.cardFaceScanSub', 'AI Camera'), iconName: 'camera', route: 'FacialEmotion', keywords: 'face scan camera emotions feelings stress' },
    { title: t('dashboard.cardCheckinTitle', 'Check-in'), type: t('dashboard.cardCheckinSub', '2-Stage Quiz'), iconName: 'check-in', route: 'Questionnaire', keywords: 'quiz questionnaire test assessment stress checkin' },
    { title: t('dashboard.cardAiBuddyTitle', 'AI Buddy'), type: t('dashboard.cardAiBuddySub', 'Empathetic Chat'), iconName: 'bot', route: 'Chatbot', keywords: 'ai buddy bot chat assistant friend companion talk' },
    { title: t('dashboard.cardBreatheTitle', 'Breathe'), type: t('dashboard.cardBreatheSub', '4-7-8 Rhythms'), iconName: 'flower', route: 'BreatheWithMe', keywords: 'breathe relax meditation exercises calm lung' },
    { title: t('dashboard.cardJournalTitle', 'My Journal'), type: t('dashboard.cardJournalSub', 'Private Diary'), iconName: 'journal', route: 'Journal', keywords: 'journal diary write thoughts feelings entry' },
    { title: t('dashboard.cardStressBustersTitle', 'Stress Busters'), type: t('dashboard.cardStressBustersSub', 'Relaxing Games'), iconName: 'games', route: 'StressBusters', keywords: 'games zen bubble garden memory calm play' },
    { title: t('dashboard.cardCounselorTitle', 'Counselor'), type: t('dashboard.cardCounselorSub', '1-on-1 Chat'), iconName: 'counselor', route: 'CounselorChat', keywords: 'counselor therapist doctor chat appointment help' },
    { title: t('common.progress', 'Your Wellness Progress'), type: 'Analytics', iconName: 'progress', action: 'progress', keywords: 'progress charts history analytics mood trends' },
    { title: t('common.reports', 'My Wellness Reports'), type: 'Reports', iconName: 'reports', action: 'report', keywords: 'report weekly monthly doctor summary' },
  ];

  const filteredSearchItems = searchQuery.trim()
    ? searchableItems.filter(item =>
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.keywords.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.type.toLowerCase().includes(searchQuery.toLowerCase())
    )
    : [];

  useEffect(() => {
    const initScreen = async () => {
      const isAllowed = await enforceScreenRole(navigation, ['child', 'admin']);
      if (!isAllowed) return;
      fetchCurrentUserInfo();
      fetchRecentMoodAndStress();
      fetchSmartRecommendations();
      fetchUnreadNotifCount();
      fetchRecoveryProgress();
    };
    initScreen();
  }, []);

  const getLocalAuthToken = async () => {
    try {
      let localToken = null;
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
        localToken = window.sessionStorage.getItem('@alphacare_tab_auth_token_child');
      }
      if (!localToken) localToken = await AsyncStorage.getItem('@alphacare_auth_token_child');
      if (!localToken && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        localToken = window.localStorage.getItem('@alphacare_auth_token_child');
      }
      if (!localToken) {
        localToken = await AsyncStorage.getItem('@alphacare_auth_token');
        if (!localToken && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          localToken = window.localStorage.getItem('@alphacare_auth_token');
        }
        if (localToken) {
          try {
            const parts = String(localToken).split('.');
            if (parts.length === 3 && typeof atob === 'function') {
              const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
              const payload = JSON.parse(decodeURIComponent(escape(atob(b64))));
              if (payload?.role && payload.role !== 'child' && payload.role !== 'admin') {
                localToken = null;
              }
            }
          } catch (e) { }
        }
      }
      return localToken || null;
    } catch (e) {
      return null;
    }
  };

  const getAuthToken = async () => {
    const localToken = await getLocalAuthToken();
    if (localToken) return localToken;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      return session?.access_token || null;
    } catch (e) {
      return null;
    }
  };

  const fetchCurrentUserInfo = async () => {
    try {
      const routeEmail = route?.params?.email;
      let activeEmail = routeEmail;
      if (!activeEmail) {
        activeEmail = await AsyncStorage.getItem('@alphacare_active_user_email');
      }
      if (!activeEmail) {
        activeEmail = await AsyncStorage.getItem('@alphacare_last_registered_email');
      }
      const initialProvidedName = route?.params?.childName || route?.params?.name;

      const localToken = await getLocalAuthToken();
      let user = null;
      if (!localToken) {
        try {
          const sbRes = await supabase.auth.getUser();
          user = sbRes?.data?.user || null;
        } catch (e) { }
      }

      const isGenericName = (val) => {
        const v = String(val || '').trim().toLowerCase();
        return !v || v === 'friend' || v === 'student' || v === 'child' || v === 'user';
      };

      const userRole = user?.app_metadata?.role || user?.user_metadata?.role;
      const isCounselorOrParent = user && (userRole === 'counselor' || userRole === 'parent' || userRole === 'admin');
      let resolvedDisplayName = null;

      if (user && !isCounselorOrParent) {
        const meta = user.user_metadata || {};
        const activeStoredName = await AsyncStorage.getItem('@alphacare_active_user_name');
        const realName = [
          meta.nickname,
          meta.name,
          meta.full_name,
          !isGenericName(activeStoredName) ? activeStoredName : null,
          meta.username,
          user.email?.split('@')[0],
        ].find((n) => !isGenericName(n));
        if (realName) {
          resolvedDisplayName = realName.trim();
          setUserName(resolvedDisplayName);
        }
        if (meta.avatar) setSelectedAvatar(meta.avatar);
        if (meta.customPhotoUrl) setUserPhotoUrl(meta.customPhotoUrl);
      } else if (!isGenericName(initialProvidedName)) {
        resolvedDisplayName = initialProvidedName.trim();
        setUserName(resolvedDisplayName);
      } else {
        let activeName = null;
        if (localToken) {
          try {
            const parts = localToken.split('.');
            if (parts.length >= 2 && typeof atob === 'function') {
              const payload = JSON.parse(decodeURIComponent(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')).split('').map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join('')));
              const tokenName = payload?.name || payload?.username;
              if (!isGenericName(tokenName)) {
                activeName = String(tokenName).trim();
              }
            }
          } catch (e) { }
        }
        if (isGenericName(activeName)) {
          activeName = await AsyncStorage.getItem('@alphacare_child_name');
          if (isGenericName(activeName) && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
            activeName = window.localStorage.getItem('@alphacare_child_name');
          }
        }
        if (isGenericName(activeName)) {
          activeName = await AsyncStorage.getItem('@alphacare_active_user_name');
          if (isGenericName(activeName) && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
            activeName = window.localStorage.getItem('@alphacare_active_user_name');
          }
        }
        if (!isGenericName(activeName)) {
          resolvedDisplayName = activeName.trim();
          setUserName(resolvedDisplayName);
        }
        if (!resolvedDisplayName && activeEmail) {
          const derivedName = activeEmail.split('@')[0];
          if (!isGenericName(derivedName)) {
            resolvedDisplayName = derivedName.charAt(0).toUpperCase() + derivedName.slice(1);
            setUserName(resolvedDisplayName);
          }
        }
      }

      // Check cached profile - verify it belongs to this tab's child (never overwrite a different child's tab!)
      const routeUserId = route?.params?.userId || route?.params?.childId || '';
      const cached = await AsyncStorage.getItem('@alphacare_child_profile_settings');
      if (cached) {
        const parsed = JSON.parse(cached);
        const isStaleCounselorCache = (parsed.name && (parsed.name.toLowerCase().includes('veda') || parsed.name.toLowerCase().includes('siddi')));
        const isWrongEmail = parsed.email && activeEmail && parsed.email.toLowerCase() !== activeEmail.toLowerCase();
        const isWrongUserId = routeUserId && parsed.userId && String(parsed.userId) !== String(routeUserId);
        const isWrongRouteName = !isGenericName(initialProvidedName) && parsed.name && parsed.name.trim().toLowerCase() !== initialProvidedName.trim().toLowerCase();

        if (isStaleCounselorCache || isWrongEmail) {
          await AsyncStorage.removeItem('@alphacare_child_profile_settings');
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.removeItem('@alphacare_child_profile_settings');
          }
          setUserPhotoUrl(null);
        } else if (!isWrongUserId && !isWrongRouteName) {
          if (parsed.customPhotoUrl) setUserPhotoUrl(parsed.customPhotoUrl);
          if (parsed.avatar) setSelectedAvatar(parsed.avatar);
          if (!isGenericName(parsed.name) && !isCounselorOrParent && isGenericName(resolvedDisplayName)) {
            resolvedDisplayName = parsed.name.trim();
            setUserName(resolvedDisplayName);
          }
        }
      }

      if (!isGenericName(resolvedDisplayName)) {
        await AsyncStorage.setItem('@alphacare_active_user_name', resolvedDisplayName);
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          if (window.localStorage) {
            window.localStorage.setItem('@alphacare_active_user_name', resolvedDisplayName);
          }
          if (window.sessionStorage) {
            window.sessionStorage.setItem('@alphacare_tab_child_name', resolvedDisplayName);
          }
          window.__ALPHACARE_ACTIVE_PORTAL_USER__ = { role: 'child', name: resolvedDisplayName };
          window.dispatchEvent(new CustomEvent('alphacare_active_user_changed', { detail: { role: 'child', name: resolvedDisplayName } }));
        }
      }
    } catch (e) {
      console.log('Error fetching user info:', e);
    }
  };

  const fetchUnreadNotifCount = async () => {
    try {
      const token = await getAuthToken();
      if (!token) return;
      const apiHost = getApiHost();

      const res = await fetch(`${apiHost}/api/notifications/unread-count`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
      if (res.ok) {
        const data = await res.json();
        setUnreadNotifCount(data.unreadCount || 0);
      }
    } catch (e) {
      console.log('Unread count note:', e.message);
    }
  };

  const fetchSmartRecommendations = async () => {
    setIsRecLoading(true);
    try {
      const token = await getAuthToken();
      if (!token) return;
      const apiHost = getApiHost();

      const res = await fetch(`${apiHost}/api/recommendations`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.recommendations) && data.recommendations.length > 0) {
          setSmartRecs(data.recommendations);

          // M10: Dispatch single non-intrusive recommendation notification if top recommendation is available
          try {
            const topRec = data.recommendations[0];
            await fetch(`${apiHost}/api/notifications/trigger-alert`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                event_type: 'recommendation_ready',
                details: {
                  recommendation_title: topRec?.title || 'Daily Wellness Reset'
                }
              })
            });
          } catch (notifErr) {
            // Non-fatal, handled gracefully
          }
        }
        if (data.ai_affirmation) {
          setRecAffirmation(data.ai_affirmation);
        }
      }
    } catch (e) {
      console.log('Recommendation API notice (graceful fallback):', e.message);
    } finally {
      setIsRecLoading(false);
    }
  };

  const handleCompleteRecommendation = async (rec) => {
    setCompletedRecIds(prev => ({ ...prev, [rec.id]: true }));
    try {
      const token = await getAuthToken();
      if (!token) return;
      const apiHost = getApiHost();

      // 1. Mark recommendation as completed
      await fetch(`${apiHost}/api/recommendations/complete`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          recommendation_id: rec.id,
          helpful: true
        })
      });

      // 2. M12: Also record to wellness activity progress logs
      await fetch(`${apiHost}/api/activities/log`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          activity_id: rec.id,
          activity_title: rec.title,
          category: rec.category || 'Relaxation',
          duration_seconds: 180,
          feedback: 'helpful'
        })
      });
      fetchRecoveryProgress();
    } catch (err) {
      console.log('Complete recommendation notice:', err.message);
    }
  };

  const fetchReportAnalytics = async (period = reportPeriod) => {
    setIsReportLoading(true);
    try {
      const token = await getAuthToken();
      const apiHost = getApiHost();

      const res = token
        ? await fetch(`${apiHost}/api/reports/analytics?period=${period}`, {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        })
        : null;

      if (res && res.ok) {
        const data = await res.json();
        setReportData(data);
      } else {
        const daysBack = period === 'monthly' ? 30 : 7;
        const sinceMs = Date.now() - daysBack * 86400000;

        let localMoods = [];
        try {
          localMoods = await syncAndLoadChildMoods();
        } catch (e) { }

        const moods = (Array.isArray(localMoods) ? localMoods : []).filter(
          m => new Date(m.created_at || Date.now()).getTime() >= sinceMs
        );

        let sData = null;
        const localToken = await getLocalAuthToken();
        if (!localToken) {
          try {
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
              const { data } = await supabase
                .from('questionnaire_responses')
                .select('*')
                .eq('child_id', user.id)
                .gte('created_at', new Date(sinceMs).toISOString())
                .order('created_at', { ascending: false });
              sData = data;
            }
          } catch (e) { }
        }

        const avgScore = moods.length > 0
          ? Number((moods.reduce((a, b) => a + (b.mood_score || 3), 0) / moods.length).toFixed(1))
          : null;

        setReportData({
          period,
          child_name: userName,
          analytics: {
            avgMoodScore: avgScore,
            mostFrequentMood: moods.length > 0 ? (moods[0]?.mood || null) : null,
            totalMoodCheckins: moods.length,
            currentStressLevel: sData?.[0]?.result_level || null,
            avgStressScore: sData?.[0]?.final_stress_score || null,
            stressTrendText: sData?.length ? 'Manageable & Grounded' : null,
            totalAssessments: (sData || []).length,
            aiInsight: moods.length > 0 ? 'Your stress has been balanced this week. Continue practicing calming routines!' : null
          },
          moodHistory: moods,
          assessmentHistory: sData || []
        });
      }
    } catch (e) {
      console.log('Error fetching child report analytics:', e);
    } finally {
      setIsReportLoading(false);
    }
  };

  const openReportModal = () => {
    setIsReportModalVisible(true);
    fetchReportAnalytics(reportPeriod);
  };

  const fetchRecoveryProgress = async () => {
    setIsProgressLoading(true);
    try {
      const token = await getAuthToken();
      if (!token) return;
      const apiHost = getApiHost();

      const res = await fetch(`${apiHost}/api/progress/recovery`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
      if (res.ok) {
        const data = await res.json();
        setRecoveryProgress(data);
      }
    } catch (e) {
      console.log('Recovery progress notice:', e.message);
    } finally {
      setIsProgressLoading(false);
    }
  };

  const openProgressModal = () => {
    setIsProgressModalVisible(true);
    fetchRecoveryProgress();
  };

  const computeWeekStrip = (localMoodList) => {
    const now = new Date();
    const currentDay = now.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
    const distToMon = (currentDay + 6) % 7;
    const monDate = new Date(now);
    monDate.setDate(now.getDate() - distToMon);
    monDate.setHours(0, 0, 0, 0);

    const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const dayTranslationKeys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

    return dayNames.map((name, idx) => {
      const d = new Date(monDate);
      d.setDate(monDate.getDate() + idx);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const dayNum = String(d.getDate()).padStart(2, '0');
      const dateStr = `${y}-${m}-${dayNum}`;
      const isToday = d.toDateString() === now.toDateString();

      const match = (localMoodList || []).slice().reverse().find((entry) => {
        if (!entry.created_at) return false;
        const entryDate = new Date(entry.created_at);
        const ey = entryDate.getFullYear();
        const em = String(entryDate.getMonth() + 1).padStart(2, '0');
        const ed = String(entryDate.getDate()).padStart(2, '0');
        return `${ey}-${em}-${ed}` === dateStr;
      });

      return {
        dayName: name,
        dayLabel: t(`time.${dayTranslationKeys[idx]}`, name),
        dateStr,
        isToday,
        hasData: !!match,
        mood: match ? match.mood : null,
        score: match ? (match.mood_score || getMoodScore(match.mood)) : null,
      };
    });
  };

  const fetchRecentMoodAndStress = async () => {
    try {
      const routeEmail = route?.params?.email;
      const activeEmail = routeEmail || await AsyncStorage.getItem('@alphacare_active_user_email') || '';
      const localToken = await getLocalAuthToken();

      let user = null;
      if (!localToken) {
        try {
          const sbRes = await supabase.auth.getUser();
          user = sbRes?.data?.user || null;
        } catch (e) { }
      }

      const userRole = user?.app_metadata?.role || user?.user_metadata?.role;
      const isCounselorOrParent = user && (userRole === 'counselor' || userRole === 'parent' || userRole === 'admin');

      if (user && !isCounselorOrParent) {
        // Fetch actual child name/nickname from metadata, active cache, or child_profiles table
        const isGeneric = (v) => {
          const s = String(v || '').trim().toLowerCase();
          return !s || s === 'friend' || s === 'student' || s === 'child' || s === 'user';
        };
        const activeCachedName = await AsyncStorage.getItem('@alphacare_active_user_name').catch(() => null);
        const metaName = [
          user.user_metadata?.nickname,
          user.user_metadata?.name,
          user.user_metadata?.full_name,
          !isGeneric(activeCachedName) ? activeCachedName : null,
          user.user_metadata?.username,
        ].find((n) => !isGeneric(n));
        if (metaName) {
          setUserName(metaName.trim());
        } else {
          try {
            const { data: profile } = await supabase
              .from('child_profiles')
              .select('name')
              .eq('user_id', user.id)
              .maybeSingle();
            if (profile?.name && !isGeneric(profile.name)) {
              setUserName(profile.name.trim());
            }
          } catch (e) { }
        }
      }

      // 1. Load user-scoped and backend-synced mood history
      let localMoodList = [];
      try {
        localMoodList = await syncAndLoadChildMoods();
      } catch (lErr) { }

      if (localMoodList.length > 0 && localMoodList[localMoodList.length - 1].mood) {
        setSelectedMood(localMoodList[localMoodList.length - 1].mood);
      } else {
        setSelectedMood(null);
      }

      // Compute Mon to Sun strip for current week (zero fake data)
      setMoodHistory(computeWeekStrip(localMoodList));

      // Calculate streak from unified streak service
      const unifiedStreak = calculateStreak(localMoodList);
      setUserStreak(unifiedStreak);
      setTotalSessionsCompleted(localMoodList.length);

      // 2. Load stress level from Supabase if active
      let stressLevelFound = 'Low';
      if (user) {
        try {
          const { data: qData } = await supabase
            .from('questionnaire_responses')
            .select('result_level, score')
            .eq('child_id', user.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (qData) {
            stressLevelFound = qData.result_level || (qData.score > 35 ? 'Moderate' : 'Low');
          }
        } catch (qErr) { }
      }
      setStressLevel(stressLevelFound);

      let finalRecs = [];
      if (user) {
        try {
          const { data: recsData } = await supabase
            .from('recommendations')
            .select('*')
            .eq('child_id', user.id)
            .order('created_at', { ascending: false })
            .limit(5);
          if (Array.isArray(recsData)) finalRecs = recsData;
        } catch (e) { }
      }

      // Check locally stored recommendations targeted to this child
      try {
        const storedRecsStr = await AsyncStorage.getItem('@alphacare_recommendations');
        if (storedRecsStr) {
          const localRecs = JSON.parse(storedRecsStr);
          localRecs.forEach(lr => {
            if (((user && lr.child_id === user.id) || !lr.child_id) && !finalRecs.some(r => r.id === lr.id)) {
              finalRecs.unshift(lr);
            }
          });
        }
      } catch (locRecErr) {
        console.log('Error reading local recommendations on child dashboard:', locRecErr);
      }

      setCounselorRecs(finalRecs.slice(0, 3));
    } catch (err) {
      console.log('Error fetching dashboard data:', err);
    }
  };

  const getMoodScore = (moodLabel) => {
    const scores = { Happy: 5, Calm: 4, Neutral: 3, Anxious: 2, Sad: 2, Angry: 1 };
    return scores[moodLabel] || 3;
  };

  const handleMoodSelect = async (moodLabel) => {
    setSelectedMood(moodLabel); // Update UI immediately for responsiveness
    setIsSavingMood(true);
    setShowMoodSuccess(false);

    try {
      const moodScore = getMoodScore(moodLabel);

      // Record into user-scoped cache + backend /api/moods + activity log
      let list = [];
      try {
        list = await recordChildMoodEntry({
          mood: moodLabel,
          mood_score: moodScore,
          source: 'dashboard_mood',
        });
        setMoodHistory(computeWeekStrip(list));
        await recordChildActivity({
          activity_id: `daily_mood_${moodLabel.toLowerCase()}`,
          activity_title: `Daily Mood Check-In (${moodLabel})`,
          category: 'Mood Pulse',
          duration_seconds: 30,
        });
      } catch (locErr) { }

      // Update live composite stress assessment in backend (/api/stress-assessments)
      try {
        const latestTok = await AsyncStorage.getItem('@alphacare_auth_token_child').catch(() => null);
        let childIdForStress = 'child_user';
        if (latestTok) {
          const p = String(latestTok).split('.')[1];
          if (p && typeof atob === 'function') {
            const dec = JSON.parse(decodeURIComponent(escape(atob(p.replace(/-/g, '+').replace(/_/g, '/')))));
            if (dec?.sub) childIdForStress = dec.sub;
          }
        }
        await calculateStressAssessment(childIdForStress, null, { dominant_mood: { title: moodLabel } });
      } catch (stressErr) { }

      // Update unified streak and session count
      setUserStreak(calculateStreak(list));
      setTotalSessionsCompleted(prev => prev + 1);

      setShowMoodSuccess(true);
      setTimeout(() => setShowMoodSuccess(false), 3000);
      fetchSmartRecommendations();
    } catch (err) {
      console.error('Exception saving mood:', err);
    } finally {
      setIsSavingMood(false);
    }
  };

  const sidebarItems = [
    { iconName: 'home', label: 'Home', route: 'ChildDashboard' },
    { iconName: 'camera', label: 'Face Emotion Scan', route: 'FacialEmotion' },
    { iconName: 'check-in', label: 'Wellness Check-in', route: 'Questionnaire' },
    { iconName: 'progress', label: 'Wellness Progress', action: 'open_progress' },
    { iconName: 'reports', label: 'Wellness Reports', action: 'open_reports' },
    { iconName: 'chat', label: 'Counselor Chat', route: 'CounselorChat' },
    { iconName: 'journal', label: 'My Journal', route: 'Journal' },
    { iconName: 'games', label: 'Stress Busters', route: 'StressBusters' },
    { iconName: 'bot', label: 'AI Assistant', route: 'Chatbot' },
    { iconName: 'bell', label: 'Notifications', action: 'open_notifications' },
    { iconName: 'user', label: 'Profile & Privacy', action: 'open_privacy' },
    { iconName: 'logout', label: 'Log Out', route: 'Login' },
  ];

  const moodDetails = {
    Happy: {
      title: t('dashboard.moodHappyTitle', 'Radiating Happiness!'),
      desc: t('dashboard.moodHappyDesc', "It's wonderful to feel happy! Keep sharing that positive energy, or try a creative activity."),
      actionLabel: t('dashboard.moodHappyAction', 'Try Color Calm ➔'),
      route: "ColorCalm",
      bg: "#ECFDF5",
      border: "#A7F3D0",
      btnBg: "#059669",
    },
    Calm: {
      title: t('dashboard.moodCalmTitle', 'Peaceful & Grounded'),
      desc: t('dashboard.moodCalmDesc', 'Your mind is quiet and centered. Immerse yourself in the tranquility of the Zen Garden.'),
      actionLabel: t('dashboard.moodCalmAction', 'Visit Zen Garden ➔'),
      route: "ZenGarden",
      bg: "#F0F9FF",
      border: "#BAE6FD",
      btnBg: "#0284C7",
    },
    Neutral: {
      title: t('dashboard.moodNeutralTitle', 'Balanced & Steady'),
      desc: t('dashboard.moodNeutralDesc', "Taking it easy today? That's completely fine. A short breathing break can refresh your mind."),
      actionLabel: t('dashboard.moodNeutralAction', '2-Min Breathing ➔'),
      route: "BreatheWithMe",
      bg: "#FEFCE8",
      border: "#FEF08A",
      btnBg: "#CA8A04",
    },
    Sad: {
      title: t('dashboard.moodSadTitle', 'Sending Warm Hugs'),
      desc: t('dashboard.moodSadDesc', "It's totally okay to feel sad. You don't have to go through it alone — your AI Buddy is always here to chat."),
      actionLabel: t('dashboard.moodSadAction', 'Chat with AI Buddy ➔'),
      route: "Chatbot",
      bg: "#FFF7ED",
      border: "#FED7AA",
      btnBg: "#EA580C",
    },
    Angry: {
      title: t('dashboard.moodAngryTitle', 'Release the Tension'),
      desc: t('dashboard.moodAngryDesc', "Feeling frustrated or overwhelmed? Let's burst some stress away with the Bubble Break game!"),
      actionLabel: t('dashboard.moodAngryAction', 'Play Bubble Break ➔'),
      route: "BubbleBreak",
      bg: "#FFF1F2",
      border: "#FECDD3",
      btnBg: "#E11D48",
    },
    Anxious: {
      title: t('dashboard.moodAnxiousTitle', 'You Are Safe & Loved'),
      desc: t('dashboard.moodAnxiousDesc', "Take a slow, deep breath in... and let it out. Let's do a gentle guided breathing rhythm together."),
      actionLabel: t('dashboard.moodAnxiousAction', 'Guided Breathing ➔'),
      route: "BreatheWithMe",
      bg: "#FAF5FF",
      border: "#DDD6FE",
      btnBg: "#7C3AED",
    },
  };

  const handleNav = async (targetRoute) => {
    if (targetRoute === 'Login') {
      try {
        await clearUserAuthSession(navigation);
        navigation.replace('RoleSelection');
      } catch (error) {
        console.log('Error logging out:', error);
      }
      return;
    }

    if (targetRoute === 'CounselorChat') {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        let counselorInfo = null;
        const stored = await AsyncStorage.getItem('@alphacare_last_shared_report');
        if (stored) {
          const parsed = JSON.parse(stored);
          // ONLY use if it actually belongs to the logged-in child
          if (user && (parsed?.childId === user.id || parsed?.childName?.toLowerCase() === userName.toLowerCase())) {
            counselorInfo = parsed;
          }
        }

        navigation.navigate('CounselorChat', {
          counselorId: counselorInfo?.counselorId || null,
          counselorName: counselorInfo?.counselorName || null,
          childId: user?.id || null,
          childName: userName,
          currentRole: 'child',
          initialReport: counselorInfo?.reportData || null
        });
      } catch (e) {
        navigation.navigate('CounselorChat', {
          childName: userName,
          currentRole: 'child'
        });
      }
      return;
    }

    if (targetRoute) {
      navigation.navigate(targetRoute, { childName: userName });
    }
  };

  const handleSidebarTabPress = (item) => {
    setActiveTab(item.label || item.key);
    if (item.action === 'open_reports' || item.key === 'reports') {
      openReportModal();
      return true;
    } else if (item.action === 'open_progress' || item.key === 'progress') {
      openProgressModal();
      return true;
    } else if (item.action === 'open_notifications' || item.key === 'notifications') {
      setIsNotificationModalVisible(true);
      return true;
    } else if (item.action === 'open_privacy' || item.key === 'profilePrivacy' || item.label === 'Profile & Privacy') {
      setActiveTab('Profile & Privacy');
      return true;
    } else if (item.route && item.route !== 'ChildDashboard') {
      handleNav(item.route);
      return true;
    }
    return false;
  };

  const moodOptions = [
    { label: 'Happy', displayLabel: t('dashboard.moodHappy', 'Happy'), iconName: 'mood-happy', color: '#A7F3D0', iconColor: '#059669' },
    { label: 'Calm', displayLabel: t('dashboard.moodCalm', 'Calm'), iconName: 'mood-calm', color: '#BAE6FD', iconColor: '#0284C7' },
    { label: 'Neutral', displayLabel: t('dashboard.moodNeutral', 'Neutral'), iconName: 'mood-neutral', color: '#FEF08A', iconColor: '#D97706' },
    { label: 'Sad', displayLabel: t('dashboard.moodSad', 'Sad'), iconName: 'mood-sad', color: '#FDBA74', iconColor: '#EA580C' },
    { label: 'Angry', displayLabel: t('dashboard.moodAngry', 'Angry'), iconName: 'mood-angry', color: '#FECDD3', iconColor: '#E11D48' },
    { label: 'Anxious', displayLabel: t('dashboard.moodAnxious', 'Anxious'), iconName: 'mood-anxious', color: '#DDD6FE', iconColor: '#7C3AED' }
  ];

  const getGreetingData = () => {
    const hr = new Date().getHours();
    if (hr < 12) return { text: t('dashboard.greetingMorning', 'Good morning'), icon: 'sun', iconColor: '#F59E0B' };
    if (hr < 17) return { text: t('dashboard.greetingAfternoon', 'Good afternoon'), icon: 'sun', iconColor: '#EA580C' };
    return { text: t('dashboard.greetingEvening', 'Good evening'), icon: 'moon', iconColor: '#7C3AED' };
  };

  const moodMeta = {
    Happy: { icon: 'mood-happy', color: '#059669', bg: '#D1FAE5' },
    Calm: { icon: 'mood-calm', color: '#0284C7', bg: '#E0F2FE' },
    Neutral: { icon: 'mood-neutral', color: '#D97706', bg: '#FEF08A' },
    Sad: { icon: 'mood-sad', color: '#EA580C', bg: '#FFEDD5' },
    Angry: { icon: 'mood-angry', color: '#E11D48', bg: '#FFE4E6' },
    Anxious: { icon: 'mood-anxious', color: '#7C3AED', bg: '#EDE9FE' },
  };

  const getCategoryIcon = (category, route) => {
    const c = (category || '').toLowerCase();
    const r = (route || '').toLowerCase();
    if (c.includes('journal') || r.includes('journal')) return 'book';
    if (c.includes('breath') || r.includes('breathe')) return 'flower';
    if (c.includes('game') || c.includes('stress') || r.includes('game') || r.includes('stress')) return 'gamepad';
    if (c.includes('counselor') || r.includes('counselor')) return 'counselor';
    if (c.includes('meditation') || c.includes('calm') || r.includes('zen')) return 'moon';
    return 'sparkles';
  };

  const quickActionTiles = [
    {
      key: 'aiBuddy',
      title: t('dashboard.cardAiBuddyTitle', 'AI Buddy'),
      sub: t('dashboard.tileAiBuddySub', 'Chat anytime'),
      icon: 'bot',
      iconColor: '#0284C7',
      iconBg: '#E0F2FE',
      route: 'Chatbot',
    },
    {
      key: 'journal',
      title: t('dashboard.cardJournalTitle', 'My Journal'),
      sub: t('dashboard.tileJournalSub', 'Private thoughts'),
      icon: 'book',
      iconColor: '#D97706',
      iconBg: '#FEF3C7',
      route: 'Journal',
    },
    {
      key: 'breathe',
      title: t('dashboard.cardBreatheTitle', 'Breathe'),
      sub: t('dashboard.tileBreatheSub', '4-7-8 rhythm'),
      icon: 'flower',
      iconColor: '#059669',
      iconBg: '#D1FAE5',
      route: 'BreatheWithMe',
    },
    {
      key: 'stressBusters',
      title: t('dashboard.cardStressBustersTitle', 'Stress Busters'),
      sub: t('dashboard.tileStressBustersSub', 'Relaxing games'),
      icon: 'gamepad',
      iconColor: '#9333EA',
      iconBg: '#F3E8FF',
      route: 'StressBusters',
    },
    {
      key: 'counselor',
      title: t('dashboard.cardCounselorTitle', 'Counselor'),
      sub: t('dashboard.tileCounselorSub', '1-on-1 support'),
      icon: 'counselor',
      iconColor: '#2563EB',
      iconBg: '#DBEAFE',
      route: 'CounselorChat',
    },
    {
      key: 'faceScan',
      title: t('dashboard.cardFaceScanTitle', 'Face Scan'),
      sub: t('dashboard.tileFaceScanSub', 'AI emotion check'),
      icon: 'camera',
      iconColor: '#DB2777',
      iconBg: '#FCE7F3',
      route: 'FacialEmotion',
    },
  ];

  return (
    <View style={styles.appContainer}>
      <ChildSidebar
        activeTab={activeTab}
        navigation={navigation}
        userName={userName}
        onTabPress={handleSidebarTabPress}
        isMobileDrawerOpen={isMobileDrawerOpen}
        onCloseMobileDrawer={() => setIsMobileDrawerOpen(false)}
      />

      {/* MAIN CONTENT AREA */}
      <View style={styles.mainArea}>
        {/* SECTION A: HEADER ROW */}
        <View style={[styles.header, !isDesktop && styles.headerMobile]}>
          {!isDesktop && (
            <TouchableOpacity
              style={styles.mobileMenuBtn}
              onPress={() => setIsMobileDrawerOpen(true)}
              activeOpacity={0.75}
              accessibilityLabel={t('common.menu', 'Open menu')}
            >
              <AppIcon name="menu" size={20} color="#1E293B" strokeWidth={2.2} />
            </TouchableOpacity>
          )}

          <View style={[styles.headerGreetingCol, !isDesktop && styles.headerGreetingColMobile]}>
            <View style={styles.greetingRow}>
              <Text style={[styles.greetingText, !isDesktop && styles.greetingTextMobile]} numberOfLines={2}>
                {isDesktop ? getGreetingData().text : t('common.hiShort', 'Hi')}, <Text style={styles.greetingNameText}>{userName}</Text>
              </Text>
              <View style={{ marginLeft: 6 }}>
                <AppIcon name={getGreetingData().icon} size={isDesktop ? 18 : 16} color={getGreetingData().iconColor} strokeWidth={2.2} />
              </View>
            </View>
            {userStreak > 0 ? (
              <TouchableOpacity
                style={styles.headerStreakChip}
                onPress={() => handleNav('Questionnaire')}
                activeOpacity={0.8}
              >
                <AppIcon name="fire" size={14} color="#EA580C" strokeWidth={2.2} />
                <Text style={styles.headerStreakText}>
                  {t('dashboard.streakCount', { count: userStreak })}
                </Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.headerSubText} numberOfLines={1}>
                {t('dashboard.headerSub', 'Your daily mental wellness space')}
              </Text>
            )}
          </View>

          <View style={styles.headerRight}>
            {/* M15 — Discrete "Get Help / Report Concern" Button */}
            <TouchableOpacity
              style={isDesktop ? styles.safetyReportHeaderBtn : styles.mobileHeaderIconBtnDanger}
              onPress={() => setIsSafetyModalVisible(true)}
              activeOpacity={0.8}
              accessibilityLabel={t('dashboard.getHelpReport', 'Get Help / Report')}
            >
              <AppIcon name="shield" size={16} color="#B91C1C" strokeWidth={2.2} />
              {isDesktop && (
                <Text style={styles.safetyReportHeaderBtnText}>{t('dashboard.getHelpReport', 'Get Help / Report')}</Text>
              )}
            </TouchableOpacity>

            {isDesktop && <LanguageDropdown variant="compact" customStyle={{ marginRight: 8 }} />}

            <TouchableOpacity
              style={[styles.bellBtn, !isDesktop && styles.bellBtnMobile]}
              onPress={() => {
                setIsNotificationModalVisible(true);
                setUnreadNotifCount(0);
              }}
              accessibilityLabel={t('common.notifications', 'Notifications')}
            >
              <AppIcon name="bell" size={18} color="#6E56D6" strokeWidth={2} />
              {unreadNotifCount > 0 && <View style={styles.notificationDot} />}
            </TouchableOpacity>

            {isDesktop && (
              <TouchableOpacity
                style={styles.profileBadge}
                onPress={() => setActiveTab('Profile & Privacy')}
                activeOpacity={0.8}
                accessibilityLabel={t('common.profile', 'Profile')}
              >
                {userPhotoUrl ? (
                  <Image source={{ uri: userPhotoUrl }} style={styles.headerProfileImg} />
                ) : (
                  <View style={styles.profileAvatarPlaceholder}>
                    <AppIcon name="user" size={15} color="#7C3AED" strokeWidth={2} />
                  </View>
                )}
                <Text style={styles.profileName} numberOfLines={1}>{userName}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* WORKSPACE VIEW: PROFILE & PRIVACY VS DASHBOARD HOME */}
        {activeTab === 'Profile & Privacy' ? (
          <ProfilePrivacyView
            userName={userName}
            currentAvatar={selectedAvatar}
            currentPhotoUrl={userPhotoUrl}
            onProfileUpdated={({ name: newName, avatar: newAvatar, customPhotoUrl: newPhoto }) => {
              if (newName) setUserName(newName);
              if (newAvatar) setSelectedAvatar(newAvatar);
              setUserPhotoUrl(newPhoto !== undefined ? newPhoto : null);
            }}
            onBackToHome={() => setActiveTab('Home')}
            navigation={navigation}
          />
        ) : (
          <ScrollView
            style={styles.mainScrollView}
            contentContainerStyle={[styles.scrollContent, !isDesktop && styles.scrollContentMobile]}
            showsVerticalScrollIndicator={true}
          >
            <View style={[styles.dashboardContainer, !isDesktop && styles.dashboardContainerMobile]}>

              {/* SECTION B: HOW ARE YOU FEELING RIGHT NOW? (FIRST, PROMINENT) */}
              <View style={[styles.homeCard, !isDesktop && styles.homeCardMobile]}>
                <View style={styles.sectionHeaderCol}>
                  <Text style={styles.sectionTitle}>{t('dashboard.howAreYouFeeling', 'How are you feeling right now?')}</Text>
                  <Text style={styles.sectionSubtitle}>{t('dashboard.howAreYouFeelingSub', 'Tap any emotion to record your mood pulse')}</Text>
                </View>

                {/* 6 Emotion Buttons (3x2 on mobile, 6-row on desktop) */}
                <View style={[styles.moodGrid, !isDesktop && styles.moodGridMobile]}>
                  {moodOptions.map((m) => {
                    const isSelected = selectedMood === m.label;
                    return (
                      <TouchableOpacity
                        key={m.label}
                        style={[styles.moodCircleBtn, !isDesktop && styles.moodCircleBtnMobile, isSelected && styles.moodCircleBtnSelected]}
                        onPress={() => handleMoodSelect(m.label)}
                        activeOpacity={0.82}
                        disabled={isSavingMood}
                      >
                        <View style={[styles.moodCircleWrap, !isDesktop && styles.moodCircleWrapMobile, { backgroundColor: m.color }, isSelected && styles.moodCircleWrapSelected]}>
                          <AppIcon name={m.iconName} size={isDesktop ? 30 : 26} color={m.iconColor} strokeWidth={2.2} />
                        </View>
                        <Text style={[styles.moodCircleLabel, isSelected && styles.moodCircleLabelSelected]} numberOfLines={1}>
                          {m.displayLabel || m.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Feedback Guidance Banner Tailored to Emotion */}
                {selectedMood && moodDetails[selectedMood] && (
                  <View
                    style={[
                      styles.moodGuidanceBanner,
                      !isDesktop && styles.moodGuidanceBannerMobile,
                      { backgroundColor: moodDetails[selectedMood].bg, borderColor: moodDetails[selectedMood].border }
                    ]}
                  >
                    <View style={[styles.guidanceBodyRow, isDesktop && styles.guidanceBodyRowDesktop]}>
                      <View style={styles.guidanceIconBox}>
                        <AppIcon
                          name={moodOptions.find((m) => m.label === selectedMood)?.iconName || 'mood-happy'}
                          size={24}
                          color={moodOptions.find((m) => m.label === selectedMood)?.iconColor || '#7C3AED'}
                          strokeWidth={2.2}
                        />
                      </View>
                      <View style={styles.guidanceTextWrap}>
                        <Text style={styles.guidanceTitle}>{moodDetails[selectedMood].title}</Text>
                        <Text style={styles.guidanceDesc}>{moodDetails[selectedMood].desc}</Text>
                      </View>
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.guidanceActionBtn,
                        !isDesktop && styles.guidanceActionBtnMobile,
                        { backgroundColor: moodDetails[selectedMood].btnBg }
                      ]}
                      onPress={() => handleNav(moodDetails[selectedMood].route)}
                      activeOpacity={0.88}
                    >
                      <Text style={styles.guidanceActionBtnText}>{moodDetails[selectedMood].actionLabel}</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              {/* SECTION E & G: BALANCED 2-COLUMN ROW (MY WEEK + TODAY'S AFFIRMATION) */}
              <View style={[styles.twoColRow, !isDesktop && styles.twoColRowMobile]}>
                <View style={[styles.homeCard, !isDesktop && styles.homeCardMobile, styles.weekCardCol]}>
                  <View style={[styles.sectionHeaderRow, !isDesktop && styles.sectionHeaderRowMobile]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <AppIcon name="calendar" size={18} color="#7C3AED" strokeWidth={2} />
                      <Text style={styles.sectionTitle}>{t('dashboard.myWeekTitle', 'My Week')}</Text>
                    </View>
                    <Text style={styles.sectionHeaderSub}>{t('dashboard.myWeekSub', 'Your 7-day mood reflections')}</Text>
                  </View>

                  {/* 7-Day Strip */}
                  {moodHistory.some((d) => d.hasData) ? (
                    <View style={styles.weekStripContainer}>
                      <View style={styles.weekDaysRow}>
                        {moodHistory.map((day) => {
                          const meta = moodMeta[day.mood] || { icon: 'mood-neutral', color: '#7C3AED', bg: '#EDE9FE' };
                          const barHeight = day.hasData ? Math.max(16, (day.score || 3) * 12) : 0;

                          return (
                            <View key={day.dateStr} style={styles.weekDayCol}>
                              <View style={styles.weekBarArea}>
                                {day.hasData ? (
                                  <>
                                    <View style={[styles.weekMoodIconCircle, { backgroundColor: meta.bg }]}>
                                      <AppIcon name={meta.icon} size={15} color={meta.color} strokeWidth={2.2} />
                                    </View>
                                    <View style={[styles.weekBarPill, { height: barHeight }]} />
                                  </>
                                ) : (
                                  <View style={styles.weekEmptyDot} />
                                )}
                              </View>
                              <Text style={[styles.weekDayLabel, day.isToday && styles.weekDayLabelToday]}>
                                {formatWeekday(new Date(day.dateStr + 'T12:00:00'), i18n.language, 'short')}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    </View>
                  ) : (
                    <View style={styles.emptyWeekBox}>
                      <View style={styles.emptyWeekIconCircle}>
                        <AppIcon name="flower" size={22} color="#A78BFA" strokeWidth={2} />
                      </View>
                      <Text style={styles.emptyWeekText}>
                        {t('dashboard.emptyWeekState', 'Tap how you feel to start your week')}
                      </Text>
                    </View>
                  )}
                </View>

                <View style={[styles.affirmationCard, styles.affirmationCardCol]}>
                  <View style={styles.affirmationTopRow}>
                    <AppIcon name="sun" size={18} color="#D97706" strokeWidth={2} />
                    <Text style={styles.affirmationCardTitle}>{t('dashboard.todaysAffirmation', "Today's Affirmation")}</Text>
                  </View>
                  <Text style={styles.affirmationQuoteText}>
                    {(i18n.language === 'en' && recAffirmation) ? recAffirmation : t('dashboard.affirmationText', '"I am enough. I am capable. I am proud of myself."')}
                  </Text>
                  <View style={styles.affirmationSubRow}>
                    <AppIcon name="sparkles" size={13} color="#7C3AED" strokeWidth={2} />
                    <Text style={styles.affirmationSubText}>
                      {t('dashboard.affirmationSub', '"It\'s okay to feel your feelings. They help you grow every single day."')}
                    </Text>
                  </View>
                </View>
              </View>

              {/* SECTION F: RECOMMENDED FOR YOU (MAX 3 CARDS) */}
              <View style={[styles.homeCard, !isDesktop && styles.homeCardMobile]}>
                <View style={styles.sectionHeaderRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <AppIcon name="sparkles" size={18} color="#7C3AED" strokeWidth={2.2} />
                    <Text style={styles.sectionTitle}>{t('dashboard.recommendedTitle', 'Recommended for You')}</Text>
                  </View>
                  <TouchableOpacity onPress={fetchSmartRecommendations}>
                    <Text style={styles.refreshLink}>
                      {isRecLoading ? t('dashboard.refreshing', 'Refreshing...') : t('dashboard.refresh', 'Refresh ↻')}
                    </Text>
                  </TouchableOpacity>
                </View>

                {smartRecs.length > 0 ? (
                  <View style={[styles.recCardsRow, isDesktop ? styles.recCardsRowDesktop : styles.recCardsRowMobile]}>
                    {smartRecs.slice(0, 3).map((rec) => {
                      const isDone = completedRecIds[rec.id];
                      const iconName = getCategoryIcon(rec.category, rec.route);
                      const recTransKey = rec.id || rec.key || (rec.route ? `rec_${rec.route.toLowerCase()}_1` : 'rec_breathe_1');
                      const recTitle = t(`recommendations.${recTransKey}.title`, rec.title);
                      const recDesc = t(`recommendations.${recTransKey}.desc`, rec.explanation || rec.desc);
                      const recCategory = t(`recommendations.${recTransKey}.category`, t(`common.categories.${rec.category}`, rec.category || 'Mindfulness'));
                      const recDuration = t(`recommendations.${recTransKey}.duration`, rec.duration || '3 min');

                      return (
                        <View
                          key={rec.id}
                          style={[
                            styles.cleanRecCard,
                            isDesktop ? styles.cleanRecCardDesktop : styles.cleanRecCardMobile,
                            { backgroundColor: rec.bg || '#FAF5FF', borderColor: rec.borderColor || '#EDE9FE' }
                          ]}
                        >
                          <View style={styles.recCardHeader}>
                            <Text style={[styles.recCategoryTag, { color: rec.btnBg || '#7C3AED' }]}>
                              {recCategory}
                            </Text>
                            <Text style={styles.recDurationText}>{recDuration}</Text>
                          </View>

                          <View style={styles.recBodyRow}>
                            <View style={[styles.recIconWrap, { backgroundColor: (rec.btnBg || '#7C3AED') + '15' }]}>
                              <AppIcon name={iconName} size={22} color={rec.btnBg || '#7C3AED'} strokeWidth={2.2} />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.cleanRecTitle} numberOfLines={1}>{recTitle}</Text>
                              <Text style={styles.cleanRecDesc} numberOfLines={2}>{recDesc}</Text>
                            </View>
                          </View>

                          <View style={styles.recCardFooter}>
                            <TouchableOpacity
                              style={[styles.recStartBtn, { backgroundColor: rec.btnBg || '#7C3AED' }]}
                              onPress={() => handleNav(rec.route || 'BreatheWithMe')}
                              activeOpacity={0.85}
                            >
                              <Text style={styles.recStartBtnText}>{t('dashboard.startActivity', 'Start Activity ➔')}</Text>
                            </TouchableOpacity>

                            {!isDone && (
                              <TouchableOpacity
                                style={styles.recCheckBtn}
                                onPress={() => handleCompleteRecommendation(rec)}
                                activeOpacity={0.8}
                              >
                                <AppIcon name="check" size={15} color="#10B981" strokeWidth={2.5} />
                              </TouchableOpacity>
                            )}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <View style={[styles.recCardsRow, isDesktop ? styles.recCardsRowDesktop : styles.recCardsRowMobile]}>
                    <View style={[styles.cleanRecCard, isDesktop ? styles.cleanRecCardDesktop : styles.cleanRecCardMobile, { backgroundColor: '#F5F3FF', borderColor: '#DDD6FE' }]}>
                      <View style={styles.recCardHeader}>
                        <Text style={[styles.recCategoryTag, { color: '#7C3AED' }]}>{t('common.support', 'SUPPORT')}</Text>
                        <Text style={styles.recDurationText}>{t('recommendations.rec_counselor_1.duration', 'Live')}</Text>
                      </View>
                      <View style={styles.recBodyRow}>
                        <View style={[styles.recIconWrap, { backgroundColor: '#EDE9FE' }]}>
                          <AppIcon name="counselor" size={22} color="#7C3AED" strokeWidth={2.2} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.cleanRecTitle}>{t('dashboard.tileCounselor', 'Counselor Chat')}</Text>
                          <Text style={styles.cleanRecDesc} numberOfLines={2}>
                            {t('dashboard.counselorFallbackDesc', 'Confidential, compassionate guidance from a child counselor.')}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.recCardFooter}>
                        <TouchableOpacity
                          style={[styles.recStartBtn, { backgroundColor: '#7C3AED' }]}
                          onPress={() => handleNav('CounselorChat')}
                        >
                          <Text style={styles.recStartBtnText}>{t('dashboard.talkToCounselor', 'Talk to Counselor ➔')}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>

                    <View style={[styles.cleanRecCard, isDesktop ? styles.cleanRecCardDesktop : styles.cleanRecCardMobile, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
                      <View style={styles.recCardHeader}>
                        <Text style={[styles.recCategoryTag, { color: '#059669' }]}>{t('common.exercise', 'MINDFULNESS')}</Text>
                        <Text style={styles.recDurationText}>{t('recommendations.rec_breathe_1.duration', '2 min')}</Text>
                      </View>
                      <View style={styles.recBodyRow}>
                        <View style={[styles.recIconWrap, { backgroundColor: '#D1FAE5' }]}>
                          <AppIcon name="flower" size={22} color="#059669" strokeWidth={2.2} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.cleanRecTitle}>{t('dashboard.cardBreatheTitle', 'Breathe')}</Text>
                          <Text style={styles.cleanRecDesc} numberOfLines={2}>
                            {t('dashboard.breatheFallbackDesc', 'Guided gentle breathing rhythms to ground your thoughts.')}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.recCardFooter}>
                        <TouchableOpacity
                          style={[styles.recStartBtn, { backgroundColor: '#059669' }]}
                          onPress={() => handleNav('BreatheWithMe')}
                        >
                          <Text style={styles.recStartBtnText}>{t('dashboard.startBreathing', 'Start Breathing ➔')}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                )}
              </View>

            </View>
          </ScrollView>
        )}
      </View>

      {/* ================= M8 CHILD WELLNESS REPORT MODAL ================= */}
      < Modal visible={isReportModalVisible} animationType="slide" transparent onRequestClose={() => setIsReportModalVisible(false)}>
        <View style={{
          flex: 1,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          justifyContent: 'center',
          alignItems: 'center',
          padding: 20
        }}>
          <View style={{
            width: '100%',
            maxWidth: 680,
            maxHeight: '90%',
            backgroundColor: '#FFFFFF',
            borderRadius: 20,
            padding: 24,
            shadowColor: '#000',
            shadowOpacity: 0.15,
            shadowRadius: 20,
            elevation: 8
          }}>
            {/* MODAL HEADER */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <View>
                <Text style={{ fontSize: 18, fontWeight: '900', color: '#26345D' }}>{t('dashboard.reportModalTitle', '📊 My Wellness Report & Progress')}</Text>
                <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>{t('dashboard.reportModalSub', { name: userName, defaultValue: `Personal insights and progress summary for ${userName}` })}</Text>
              </View>
              <TouchableOpacity onPress={() => setIsReportModalVisible(false)}>
                <Text style={{ fontSize: 18, fontWeight: '800', color: '#64748B', padding: 4 }}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* PERIOD TOGGLE: WEEKLY VS MONTHLY */}
            <View style={{ flexDirection: 'row', backgroundColor: '#F1F5F9', borderRadius: 10, padding: 3, marginBottom: 14 }}>
              <TouchableOpacity
                style={{
                  flex: 1,
                  paddingVertical: 8,
                  alignItems: 'center',
                  borderRadius: 8,
                  backgroundColor: reportPeriod === 'weekly' ? '#FFFFFF' : 'transparent',
                  shadowOpacity: reportPeriod === 'weekly' ? 0.05 : 0
                }}
                onPress={() => {
                  setReportPeriod('weekly');
                  fetchReportAnalytics('weekly');
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: '800', color: reportPeriod === 'weekly' ? '#7C3AED' : '#64748B' }}>
                  📅 {t('dashboard.weeklySummary', 'Weekly Report')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{
                  flex: 1,
                  paddingVertical: 8,
                  alignItems: 'center',
                  borderRadius: 8,
                  backgroundColor: reportPeriod === 'monthly' ? '#FFFFFF' : 'transparent',
                  shadowOpacity: reportPeriod === 'monthly' ? 0.05 : 0
                }}
                onPress={() => {
                  setReportPeriod('monthly');
                  fetchReportAnalytics('monthly');
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: '800', color: reportPeriod === 'monthly' ? '#7C3AED' : '#64748B' }}>
                  📆 {t('dashboard.monthlyTrend', 'Monthly Report')}
                </Text>
              </TouchableOpacity>
            </View>

            {isReportLoading ? (
              <View style={{ paddingVertical: 50, alignItems: 'center' }}>
                <ActivityIndicator size="large" color="#8B5CF6" />
                <Text style={{ fontSize: 13, color: '#64748B', marginTop: 12 }}>{t('dashboard.loadingReport', 'Loading your wellness report...')}</Text>
              </View>
            ) : (
              <ScrollView style={{ paddingRight: 4 }}>
                {/* SUMMARY CARDS (Zero fake data: show "—" if no entries exist) */}
                <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
                  <View style={{ flex: 1, backgroundColor: '#FAF5FF', borderColor: '#DDD6FE', borderWidth: 1, borderRadius: 12, padding: 12, alignItems: 'center' }}>
                    <Text style={{ fontSize: 18, fontWeight: '900', color: '#7C3AED' }}>
                      {reportData?.analytics?.avgMoodScore ? `${reportData.analytics.avgMoodScore} / 5` : '—'}
                    </Text>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: '#6B7280', marginTop: 2 }}>{t('dashboard.avgMood', 'Avg Mood')}</Text>
                  </View>
                  <View style={{ flex: 1, backgroundColor: '#ECFDF5', borderColor: '#A7F3D0', borderWidth: 1, borderRadius: 12, padding: 12, alignItems: 'center' }}>
                    <Text style={{ fontSize: 18, fontWeight: '900', color: '#059669' }}>
                      {reportData?.analytics?.mostFrequentMood || '—'}
                    </Text>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: '#6B7280', marginTop: 2 }}>{t('dashboard.topMood', 'Top Mood')}</Text>
                  </View>
                  <View style={{ flex: 1, backgroundColor: '#EFF6FF', borderColor: '#BFDBFE', borderWidth: 1, borderRadius: 12, padding: 12, alignItems: 'center' }}>
                    <Text style={{ fontSize: 18, fontWeight: '900', color: '#2563EB' }}>
                      {reportData?.analytics?.currentStressLevel || '—'}
                    </Text>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: '#6B7280', marginTop: 2 }}>{t('dashboard.stressLevel', 'Stress Level')}</Text>
                  </View>
                  <View style={{ flex: 1, backgroundColor: '#FFFBEB', borderColor: '#FDE68A', borderWidth: 1, borderRadius: 12, padding: 12, alignItems: 'center' }}>
                    <Text style={{ fontSize: 18, fontWeight: '900', color: '#D97706' }}>
                      {reportData?.analytics?.completedActivitiesCount ?? 0}
                    </Text>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: '#6B7280', marginTop: 2 }}>{t('common.activity', 'Activities')}</Text>
                  </View>
                </View>

                {/* AI WELLNESS INSIGHT OR FRIENDLY EMPTY STATE */}
                {reportData?.analytics?.aiInsight ? (
                  <View style={{ backgroundColor: '#F5F3FF', borderColor: '#C4B5FD', borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 14 }}>
                    <Text style={{ fontSize: 13, fontWeight: '800', color: '#6D28D9', marginBottom: 4 }}>
                      {t('dashboard.friendlyInsight', '💡 Friendly Wellness Insight')}
                    </Text>
                    <Text style={{ fontSize: 13, color: '#4C1D95', lineHeight: 19 }}>
                      {reportData.analytics.aiInsight}
                    </Text>
                    <Text style={{ fontSize: 11, color: '#7C3AED', marginTop: 6, fontStyle: 'italic' }}>
                      {t('dashboard.medicalDisclaimer', 'Non-medical emotional guidance. Remember your trusted adults and counselors are always here for you.')}
                    </Text>
                  </View>
                ) : (
                  <View style={{ backgroundColor: '#FAF5FF', borderColor: '#EDE9FE', borderWidth: 1, borderRadius: 12, padding: 22, alignItems: 'center', marginBottom: 14 }}>
                    <Text style={{ fontSize: 32, marginBottom: 8 }}>🌱</Text>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: '#6D28D9', textAlign: 'center' }}>
                      {t('dashboard.checkInToSeeReport', 'Check in to see your report')}
                    </Text>
                    <Text style={{ fontSize: 12, color: '#64748B', textAlign: 'center', marginTop: 4, lineHeight: 18 }}>
                      {t('dashboard.noEntriesReportSub', 'Your mood charts and wellness insights will update as you record daily check-ins.')}
                    </Text>
                  </View>
                )}

                {/* 7-DAY MOOD HISTORY CHART (Real entries only) */}
                {Array.isArray(reportData?.moodHistory) && reportData.moodHistory.length > 0 && (
                  <View style={{ backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 14 }}>
                    <BarChart
                      title={`${reportPeriod === 'weekly' ? t('dashboard.weeklySummary', 'Weekly') : t('dashboard.monthlyTrend', 'Monthly')} ${t('dashboard.moodProgression', 'Mood Progression')}`}
                      data={reportData.moodHistory}
                      barColor="#A78BFA"
                      height={120}
                    />
                  </View>
                )}

                {/* ASSESSMENT HISTORY SUMMARY */}
                <View style={{ backgroundColor: '#F8FAFC', borderColor: '#E2E8F0', borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 16 }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E293B', marginBottom: 6 }}>
                    {t('dashboard.checkinProgress', '🌿 Check-in & Coping Progress')}
                  </Text>
                  <Text style={{ fontSize: 12, color: '#475569', lineHeight: 18 }}>
                    {t('dashboard.totalCheckins', 'Total Check-ins Logged:')} <Text style={{ fontWeight: '800', color: '#0F172A' }}>{reportData?.analytics?.totalMoodCheckins || moodHistory.length}</Text>
                  </Text>
                  <Text style={{ fontSize: 12, color: '#475569', lineHeight: 18, marginTop: 3 }}>
                    {t('dashboard.currentTrend', 'Current Trend:')} <Text style={{ fontWeight: '800', color: '#16A34A' }}>{reportData?.analytics?.stressTrendText || t('dashboard.trendSteady', 'Steady & Healthy')}</Text>
                  </Text>
                </View>

                {/* PDF EXPORT BUTTON */}
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TouchableOpacity
                    style={{
                      flex: 1,
                      backgroundColor: '#7C3AED',
                      paddingVertical: 12,
                      borderRadius: 10,
                      alignItems: 'center',
                      flexDirection: 'row',
                      justifyContent: 'center',
                      gap: 6
                    }}
                    onPress={() => {
                      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.print) {
                        window.print();
                      } else {
                        Alert.alert(t('dashboard.reportReadyTitle', 'Report Ready'), t('dashboard.reportReadyMsg', 'You can take a screenshot or print this wellness summary.'));
                      }
                    }}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>{t('dashboard.exportPdf', '🖨️ Export Report as PDF')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={{
                      backgroundColor: '#F1F5F9',
                      paddingVertical: 12,
                      paddingHorizontal: 20,
                      borderRadius: 10,
                      alignItems: 'center'
                    }}
                    onPress={() => setIsReportModalVisible(false)}
                  >
                    <Text style={{ color: '#475569', fontSize: 14, fontWeight: '700' }}>{t('common.close', 'Close')}</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal >
      {/* ================= RECOVERY & WELLNESS PROGRESS MODAL ================= */}
      < Modal visible={isProgressModalVisible} animationType="slide" transparent onRequestClose={() => setIsProgressModalVisible(false)}>
        <View style={{
          flex: 1,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          justifyContent: 'center',
          alignItems: 'center',
          padding: 20
        }}>
          <View style={{
            width: '100%',
            maxWidth: 680,
            maxHeight: '90%',
            backgroundColor: '#FFFFFF',
            borderRadius: 20,
            padding: 24,
            shadowColor: '#000',
            shadowOpacity: 0.15,
            shadowRadius: 20,
            elevation: 8
          }}>
            {/* MODAL HEADER */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <View>
                <Text style={{ fontSize: 18, fontWeight: '900', color: '#14532D' }}>{t('dashboard.progressTitle', '📈 Your Wellness Progress')}</Text>
                <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>{t('dashboard.progressSub', { name: userName, defaultValue: `Real-time check-in milestones and trend summary for ${userName}` })}</Text>
              </View>
              <TouchableOpacity onPress={() => setIsProgressModalVisible(false)}>
                <Text style={{ fontSize: 18, fontWeight: '800', color: '#64748B', padding: 4 }}>✕</Text>
              </TouchableOpacity>
            </View>

            {isProgressLoading ? (
              <View style={{ paddingVertical: 50, alignItems: 'center' }}>
                <ActivityIndicator size="large" color="#16A34A" />
                <Text style={{ fontSize: 13, color: '#64748B', marginTop: 12 }}>{t('dashboard.loadingProgress', 'Loading your progress...')}</Text>
              </View>
            ) : (
              <ScrollView style={{ paddingRight: 4 }}>
                {/* 4 PROGRESS KPI CARDS */}
                <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
                  <View style={{ flex: 1, backgroundColor: '#F0FDF4', borderColor: '#BBF7D0', borderWidth: 1, borderRadius: 12, padding: 12, alignItems: 'center' }}>
                    <Text style={{ fontSize: 18, fontWeight: '900', color: '#15803D' }}>
                      {recoveryProgress?.metrics?.wellnessActivitiesCompleted ?? 0}
                    </Text>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: '#166534', marginTop: 2 }}>{t('dashboard.activitiesDone', 'Activities Done')}</Text>
                  </View>
                  <View style={{ flex: 1, backgroundColor: '#EFF6FF', borderColor: '#BFDBFE', borderWidth: 1, borderRadius: 12, padding: 12, alignItems: 'center' }}>
                    <Text style={{ fontSize: 18, fontWeight: '900', color: '#1D4ED8' }}>
                      {recoveryProgress?.metrics?.counselingSessionsCompleted ?? 0}
                    </Text>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: '#1E40AF', marginTop: 2 }}>{t('dashboard.sessions', 'Sessions')}</Text>
                  </View>
                  <View style={{ flex: 1, backgroundColor: '#FAF5FF', borderColor: '#DDD6FE', borderWidth: 1, borderRadius: 12, padding: 12, alignItems: 'center' }}>
                    <Text style={{ fontSize: 18, fontWeight: '900', color: '#7E22CE' }}>
                      {recoveryProgress?.metrics?.currentMoodAvg ? `${recoveryProgress.metrics.currentMoodAvg}/5` : '—'}
                    </Text>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: '#6B21A8', marginTop: 2 }}>{t('dashboard.moodTrend', 'Mood Trend')}</Text>
                  </View>
                  <View style={{ flex: 1, backgroundColor: '#FFFBEB', borderColor: '#FDE68A', borderWidth: 1, borderRadius: 12, padding: 12, alignItems: 'center' }}>
                    <Text style={{ fontSize: 14, fontWeight: '900', color: '#B45309', marginTop: 3 }}>
                      {recoveryProgress?.evaluation?.trend || t('dashboard.trendActive', 'Active')}
                    </Text>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: '#92400E', marginTop: 4 }}>{t('dashboard.overallState', 'Overall State')}</Text>
                  </View>
                </View>

                {/* PROGRESS EVALUATION CARD */}
                <View style={{
                  backgroundColor: recoveryProgress?.evaluation?.trend === 'Improving' ? '#ECFDF5' : recoveryProgress?.evaluation?.trend === 'Needs Attention' ? '#FFFBEB' : '#F8FAFC',
                  borderColor: recoveryProgress?.evaluation?.trend === 'Improving' ? '#A7F3D0' : recoveryProgress?.evaluation?.trend === 'Needs Attention' ? '#FDE68A' : '#E2E8F0',
                  borderWidth: 1,
                  borderRadius: 12,
                  padding: 14,
                  marginBottom: 14
                }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                    <Text style={{ fontSize: 16 }}>{recoveryProgress?.evaluation?.trend === 'Improving' ? '🌿' : '🌱'}</Text>
                    <Text style={{ fontSize: 14, fontWeight: '800', color: '#1E293B' }}>
                      {t('dashboard.recentProgress', 'Recent Progress & Trend')}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 13, color: '#334155', lineHeight: 19 }}>
                    {recoveryProgress?.evaluation?.progressSummary || t('dashboard.defaultProgressSummary', "Continue completing wellness check-ins to build your progress history.")}
                  </Text>
                  <Text style={{ fontSize: 11, color: '#64748B', marginTop: 6, fontStyle: 'italic' }}>
                    {t('dashboard.progressDisclaimer', 'Non-medical wellness progress tracking based on your recent check-ins and activities.')}
                  </Text>
                </View>

                {/* MOOD TREND CHART */}
                {recoveryProgress?.charts?.mood && recoveryProgress.charts.mood.length > 0 && (
                  <View style={{ backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 14 }}>
                    <BarChart
                      title={t('dashboard.moodRecentDays', 'Mood Progression (Recent Days)')}
                      data={recoveryProgress.charts.mood}
                      barColor="#86EFAC"
                      height={120}
                    />
                  </View>
                )}

                {/* STRESS TREND CHART */}
                {recoveryProgress?.charts?.stress && recoveryProgress.charts.stress.length > 0 && (
                  <View style={{ backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 14 }}>
                    <BarChart
                      title={t('dashboard.stressMilestones', 'Stress Score Milestones')}
                      data={recoveryProgress.charts.stress}
                      barColor="#FCA5A5"
                      height={120}
                    />
                  </View>
                )}

                {/* RECENT COMPLETED ACTIVITIES */}
                {Array.isArray(recoveryProgress?.recentActivities) && recoveryProgress.recentActivities.length > 0 && (
                  <View style={{ backgroundColor: '#F0FDF4', borderColor: '#BBF7D0', borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 14 }}>
                    <Text style={{ fontSize: 13, fontWeight: '800', color: '#166534', marginBottom: 8 }}>
                      ✅ Recent Completed Activities ({recoveryProgress.recentActivities.length})
                    </Text>
                    {recoveryProgress.recentActivities.slice(0, 5).map((act, idx) => (
                      <View key={act.id || idx} style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingVertical: 6,
                        borderBottomWidth: idx !== Math.min(4, recoveryProgress.recentActivities.length - 1) ? 1 : 0,
                        borderBottomColor: '#DCFCE7'
                      }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#14532D', flex: 1, paddingRight: 8 }}>
                          {act.activity_title || 'Wellness Activity'}
                        </Text>
                        <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#15803D' }}>
                          {act.category || 'Wellbeing'} • {act.completed_at ? new Date(act.completed_at).toLocaleDateString() : 'Today'}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                {/* COUNSELING / INTERVENTION HISTORY (REUSING MEETINGS SYSTEM) */}
                <View style={{ backgroundColor: '#F8FAFC', borderColor: '#E2E8F0', borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 16 }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E293B', marginBottom: 8 }}>
                    {t('dashboard.counselingSessions', '🗓️ Counseling & Check-in Sessions')}
                  </Text>
                  {recoveryProgress?.sessionHistory && recoveryProgress.sessionHistory.length > 0 ? (
                    recoveryProgress.sessionHistory.map((s, idx) => (
                      <View key={s.id || idx} style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingVertical: 8,
                        borderBottomWidth: idx !== recoveryProgress.sessionHistory.length - 1 ? 1 : 0,
                        borderBottomColor: '#F1F5F9'
                      }}>
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: '#1E293B' }}>{s.title}</Text>
                          <Text style={{ fontSize: 10, color: '#64748B', marginTop: 2 }}>{t('common.date', 'Date')}: {s.date}</Text>
                        </View>
                        <View style={{
                          backgroundColor: s.status === 'completed' ? '#DCFCE7' : '#FEF3C7',
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 6
                        }}>
                          <Text style={{
                            fontSize: 10,
                            fontWeight: '800',
                            color: s.status === 'completed' ? '#166534' : '#B45309',
                            textTransform: 'capitalize'
                          }}>
                            {s.status}
                          </Text>
                        </View>
                      </View>
                    ))
                  ) : (
                    <Text style={{ fontSize: 12, color: '#64748B', fontStyle: 'italic' }}>
                      {t('dashboard.noCounselingScheduled', 'No counseling sessions scheduled yet. Check-ins booked with your counselor will appear here.')}
                    </Text>
                  )}
                </View>

                {/* CLOSE BUTTON */}
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TouchableOpacity
                    style={{
                      flex: 1,
                      backgroundColor: '#16A34A',
                      paddingVertical: 12,
                      borderRadius: 10,
                      alignItems: 'center'
                    }}
                    onPress={() => setIsProgressModalVisible(false)}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>{t('common.done', 'Done')}</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal >
      {/* NOTIFICATION CENTER MODAL (M10) */}
      <NotificationCenterModal
        visible={isNotificationModalVisible}
        onClose={() => {
          setIsNotificationModalVisible(false);
          fetchUnreadNotifCount();
        }}
        navigation={navigation}
        userRole="child"
      />

      {/* M15 — CHILD DIRECT SAFETY & BULLYING REPORTING MODAL */}
      <Modal
        visible={isSafetyModalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setIsSafetyModalVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.65)', justifyContent: 'center', alignItems: 'center', padding: 14 }}>
          <View style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 24,
            width: '100%',
            maxWidth: 500,
            maxHeight: '90%',
            padding: 18,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 10 },
            shadowOpacity: 0.25,
            shadowRadius: 20,
          }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12, gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#FEE2E2', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Text style={{ fontSize: 20 }}>🛡️</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: '#1E293B' }}>
                    {t('dashboard.safetyReportModalTitle', 'Confidential Safety & Bullying Report')}
                  </Text>
                  <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2, lineHeight: 16 }}>
                    {t('dashboard.safetyReportSub', 'Sent confidentially to your School Counselor & Wellbeing Safety Team.')}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setIsSafetyModalVisible(false)}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 10,
                  backgroundColor: '#F1F5F9',
                  flexShrink: 0
                }}
                activeOpacity={0.7}
              >
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#334155' }}>← {t('common.back', 'Back')}</Text>
              </TouchableOpacity>
            </View>

            {/* Tab Switcher: New Report | My History */}
            <View style={{ flexDirection: 'row', gap: 8, backgroundColor: '#F1F5F9', padding: 4, borderRadius: 12, marginBottom: 14 }}>
              <TouchableOpacity
                onPress={() => setSafetyModalTab('new')}
                style={{
                  flex: 1,
                  paddingVertical: 8,
                  borderRadius: 9,
                  backgroundColor: safetyModalTab === 'new' ? '#FFFFFF' : 'transparent',
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '800', color: safetyModalTab === 'new' ? '#DC2626' : '#64748B' }}>
                  📝 New Report
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setSafetyModalTab('history');
                  loadChildSafetyHistory();
                }}
                style={{
                  flex: 1,
                  paddingVertical: 8,
                  borderRadius: 9,
                  backgroundColor: safetyModalTab === 'history' ? '#FFFFFF' : 'transparent',
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '800', color: safetyModalTab === 'history' ? '#7C3AED' : '#64748B' }}>
                  📋 My History ({childSafetyHistory.length})
                </Text>
              </TouchableOpacity>
            </View>

            {safetySuccessMsg ? (
              <View style={{ paddingVertical: 30, alignItems: 'center' }}>
                <Text style={{ fontSize: 44, marginBottom: 12 }}>✅</Text>
                <Text style={{ fontSize: 18, fontWeight: '800', color: '#065F46', textAlign: 'center', marginBottom: 6 }}>
                  {t('dashboard.safetyReportSuccessTitle', 'Report Sent Confidentially')}
                </Text>
                <Text style={{ fontSize: 13, color: '#475569', textAlign: 'center', lineHeight: 18 }}>
                  {t('dashboard.safetyReportSuccessDesc', 'Your School Counselor has been notified. Opening your report history...')}
                </Text>
              </View>
            ) : safetyModalTab === 'history' ? (
              <ScrollView showsVerticalScrollIndicator={false}>
                <View style={{ backgroundColor: '#F5F3FF', borderRadius: 12, padding: 10, marginBottom: 12, borderWidth: 1, borderColor: '#DDD6FE' }}>
                  <Text style={{ fontSize: 12, color: '#5B21B6', fontWeight: '700', lineHeight: 17 }}>
                    👩‍⚕️ Reports you submit here go directly to your School Counselor & Wellbeing Safety Team for confidential review.
                  </Text>
                </View>

                {isLoadingSafetyHistory ? (
                  <View style={{ paddingVertical: 30, alignItems: 'center' }}>
                    <ActivityIndicator size="small" color="#7C3AED" />
                    <Text style={{ fontSize: 12, color: '#64748B', marginTop: 8 }}>Loading your reports...</Text>
                  </View>
                ) : childSafetyHistory.length === 0 ? (
                  <View style={{ paddingVertical: 28, alignItems: 'center' }}>
                    <Text style={{ fontSize: 32, marginBottom: 8 }}>📭</Text>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: '#334155', marginBottom: 4 }}>
                      No safety reports submitted yet
                    </Text>
                    <Text style={{ fontSize: 12, color: '#64748B', textAlign: 'center', marginBottom: 14 }}>
                      When you submit a concern, you can track its date, time, and counselor status right here.
                    </Text>
                  </View>
                ) : (
                  childSafetyHistory.map((rep) => {
                    const isResolved = rep.status === 'Resolved';
                    const submittedAt = rep.created_at
                      ? new Date(rep.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
                      : rep.incident_date;
                    return (
                      <View
                        key={rep.id}
                        style={{
                          backgroundColor: '#F8FAFC',
                          borderRadius: 14,
                          borderWidth: 1,
                          borderColor: '#E2E8F0',
                          padding: 12,
                          marginBottom: 10,
                        }}
                      >
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
                          <View style={{ backgroundColor: '#FEE2E2', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                            <Text style={{ fontSize: 11, fontWeight: '800', color: '#B91C1C' }}>
                              {rep.incident_type || 'Safety Concern'}
                            </Text>
                          </View>
                          <View style={{ backgroundColor: isResolved ? '#DCFCE7' : '#FEF3C7', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                            <Text style={{ fontSize: 11, fontWeight: '800', color: isResolved ? '#166534' : '#92400E' }}>
                              {rep.status || 'Submitted — Under Review'}
                            </Text>
                          </View>
                        </View>
                        <Text style={{ fontSize: 13, color: '#1E293B', lineHeight: 18, marginBottom: 6 }}>
                          {rep.description}
                        </Text>
                        <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600' }}>
                          📅 Incident: {rep.incident_date || '—'} • 📍 {rep.location || 'School / Online'}
                        </Text>
                        <Text style={{ fontSize: 11, color: '#7C3AED', fontWeight: '600', marginTop: 2 }}>
                          🕒 Submitted: {submittedAt} • Sent to: {rep.reviewed_by || 'School Counselor'}
                        </Text>
                      </View>
                    );
                  })
                )}

                <TouchableOpacity
                  onPress={() => setIsSafetyModalVisible(false)}
                  style={{
                    backgroundColor: '#F1F5F9',
                    paddingVertical: 11,
                    borderRadius: 12,
                    alignItems: 'center',
                    marginTop: 6,
                  }}
                >
                  <Text style={{ fontSize: 13, fontWeight: '800', color: '#334155' }}>← Back to Dashboard</Text>
                </TouchableOpacity>
              </ScrollView>
            ) : (
              <ScrollView showsVerticalScrollIndicator={false}>
                {/* Category Picker */}
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#334155', marginBottom: 8 }}>
                  {t('dashboard.safetyCategoryLabel', 'What kind of concern would you like to report?')}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                  {['Bullying', 'Cyberbullying', 'Harassment', 'Threats', 'Other safety concerns'].map(cat => (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setSafetyCategory(cat)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: 10,
                        backgroundColor: safetyCategory === cat ? '#DC2626' : '#F1F5F9',
                      }}
                    >
                      <Text style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: safetyCategory === cat ? '#FFFFFF' : '#475569',
                      }}>
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Description */}
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#334155', marginBottom: 6 }}>
                  {t('dashboard.safetyDescLabel', 'Please describe what happened:')} *
                </Text>
                <TextInput
                  style={{
                    backgroundColor: '#F8FAFC',
                    borderWidth: 1.5,
                    borderColor: '#E2E8F0',
                    borderRadius: 12,
                    padding: 12,
                    fontSize: 14,
                    minHeight: 80,
                    textAlignVertical: 'top',
                    color: '#1E293B',
                    marginBottom: 14,
                  }}
                  multiline
                  placeholder={t('dashboard.safetyDescPlaceholder', 'Tell us as much as you feel comfortable sharing. We are here to help.')}
                  placeholderTextColor="#94A3B8"
                  value={safetyDescription}
                  onChangeText={setSafetyDescription}
                />

                {/* Date & Location */}
                <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4 }}>
                      {t('common.date', 'Date')}
                    </Text>
                    <TextInput
                      style={{
                        backgroundColor: '#F8FAFC',
                        borderWidth: 1,
                        borderColor: '#E2E8F0',
                        borderRadius: 10,
                        padding: 10,
                        fontSize: 13,
                        color: '#1E293B',
                      }}
                      value={safetyDate}
                      onChangeText={setSafetyDate}
                    />
                  </View>

                  <View style={{ flex: 1.2 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4 }}>
                      {t('dashboard.safetyLocationLabel', 'Where? (optional)')}
                    </Text>
                    <TextInput
                      style={{
                        backgroundColor: '#F8FAFC',
                        borderWidth: 1,
                        borderColor: '#E2E8F0',
                        borderRadius: 10,
                        padding: 10,
                        fontSize: 13,
                        color: '#1E293B',
                      }}
                      placeholder="e.g. In class, online..."
                      placeholderTextColor="#94A3B8"
                      value={safetyDetails}
                      onChangeText={setSafetyDetails}
                    />
                  </View>
                </View>

                {/* Submit & Back Actions */}
                <View style={{ flexDirection: 'row', gap: 10, marginBottom: 8 }}>
                  <TouchableOpacity
                    style={{
                      flex: 0.45,
                      backgroundColor: '#F1F5F9',
                      paddingVertical: 12,
                      borderRadius: 12,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    onPress={() => setIsSafetyModalVisible(false)}
                    activeOpacity={0.8}
                  >
                    <Text style={{ color: '#334155', fontSize: 13, fontWeight: '800' }}>← {t('common.back', 'Back')}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={{
                      flex: 1,
                      backgroundColor: !safetyDescription.trim() ? '#FCA5A5' : '#DC2626',
                      paddingVertical: 12,
                      borderRadius: 12,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    onPress={handleSubmitChildSafetyReport}
                    disabled={isSubmittingSafety || !safetyDescription.trim()}
                    activeOpacity={0.8}
                  >
                    {isSubmittingSafety ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800' }}>
                        🚀 {t('dashboard.submitConfidentialReport', 'Submit Confidential Report')}
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>

                <Text style={{ fontSize: 11, color: '#64748B', textAlign: 'center', fontStyle: 'italic' }}>
                  🔒 {t('dashboard.safetyPrivacyNotice', 'Reviewed privately by qualified school counselors and wellbeing staff.')}
                </Text>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View >
  );
};

// Simple helper to avoid expo-linear-gradient requirement for a simple background
const LinearGradientBg = ({ children, style, colors }) => (
  <View style={[style, { backgroundColor: colors[0] }]}>{children}</View>
);

const styles = StyleSheet.create({
  appContainer: {
    flex: 1,
    width: '100%',
    height: Platform.OS === 'web' ? '100vh' : '100%',
    flexDirection: 'row',
    backgroundColor: '#FDFBFF',
    overflow: 'hidden',
  },

  sidebar: {
    width: 250,
    height: '100%',
    backgroundColor: '#FFFFFF',
    paddingVertical: 20,
    borderRightWidth: 1,
    borderRightColor: '#F0EEF9',
    display: 'flex',
    flexDirection: 'column',
  },
  logoIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  navIconBox: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  bottomDecorBox: {
    marginTop: 6,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoSection: { flexDirection: 'row', alignItems: 'center', marginBottom: 30, paddingHorizontal: 20 },
  logoIcon: { fontSize: 32, marginRight: 10 },
  logoText: { fontSize: 20, fontWeight: '900', color: '#26345D' },
  logoSubtext: { fontSize: 9, color: '#6B7280', fontWeight: '600' },
  navContainer: { paddingHorizontal: 15 },
  navItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 15, borderRadius: 15, marginBottom: 5 },
  navItemActive: { backgroundColor: '#F3E8FF' },
  navIcon: { fontSize: 18, marginRight: 15, opacity: 0.6 },
  navIconActive: { opacity: 1 },
  navText: { fontSize: 14, fontWeight: '700', color: '#64748B' },
  navTextActive: { color: '#7656D6', fontWeight: '800' },
  sidebarBottom: { paddingHorizontal: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  profileCard: { backgroundColor: '#F8FAFC', borderRadius: 14, padding: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  profileCardTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  profileAvatarCircle: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#EDE9FE', alignItems: 'center', justifyContent: 'center', marginRight: 9, borderWidth: 1, borderColor: '#DDD6FE' },
  profileAvatarText: { fontSize: 14, fontWeight: '800', color: '#7C3AED' },
  profileInfoCol: { flex: 1 },
  profileNameText: { fontSize: 13, fontWeight: '800', color: '#1E293B' },
  profileRoleText: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  profileMenuRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  profileMenuBtn: { flex: 1, paddingVertical: 5, paddingHorizontal: 4, borderRadius: 6, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center' },
  profileMenuBtnText: { fontSize: 10, fontWeight: '700', color: '#475569' },
  profileSignoutBtn: { backgroundColor: '#FFF1F2', borderColor: '#FECDD3' },
  profileSignoutBtnText: { color: '#E11D48' },

  mainArea: {
    flex: 1,
    height: '100%',
    backgroundColor: '#FDFBFF',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  mainScrollView: {
    flex: 1,
    width: '100%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    zIndex: 9999,
    flexWrap: 'wrap',
    gap: 12,
  },
  headerMobile: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    flexWrap: 'nowrap',
    gap: 10,
  },
  mobileMenuBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerGreetingCol: {
    flex: 1,
    minWidth: 200,
  },
  headerGreetingColMobile: {
    minWidth: 0,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  greetingText: {
    fontSize: 20,
    fontWeight: '800',
    color: '#1E293B',
  },
  greetingTextMobile: {
    fontSize: 16,
    flexShrink: 1,
  },
  greetingNameText: {
    color: '#7C3AED',
  },
  headerSubText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
    marginTop: 2,
  },
  headerStreakChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FFEDD5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  headerStreakText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#EA580C',
  },
  searchWrapper: {
    position: 'relative',
    zIndex: 9999,
  },
  searchWrapperMobile: {
    display: 'none',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    width: 280,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchBarFocused: {
    borderColor: '#7C3AED',
    backgroundColor: '#FFFFFF',
  },
  searchIcon: { marginRight: 8, fontSize: 16, opacity: 0.7 },
  searchInput: { flex: 1, color: '#1E293B', fontSize: 13, fontWeight: '600', padding: 0, outlineStyle: 'none' },
  searchDropdown: {
    position: 'absolute',
    top: 44,
    left: 0,
    width: 280,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 8,
    maxHeight: 340,
    overflow: 'hidden',
    zIndex: 99999,
  },
  searchResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  headerRight: { flexDirection: 'row', alignItems: 'center' },
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FAF5FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    borderWidth: 1,
    borderColor: '#EDE9FE',
    position: 'relative',
  },
  bellBtnMobile: {
    width: 36,
    height: 36,
    borderRadius: 11,
    marginRight: 0,
  },
  mobileHeaderIconBtnDanger: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  safetyReportHeaderBtn: {
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    marginRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  safetyReportHeaderBtnText: {
    color: '#B91C1C',
    fontSize: 12,
    fontWeight: '700',
  },
  notificationDot: { position: 'absolute', top: 10, right: 10, width: 8, height: 8, borderRadius: 4, backgroundColor: '#EF4444' },
  profileBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAF5FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  profileAvatarPlaceholder: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  headerProfileImg: { width: 26, height: 26, borderRadius: 13, marginRight: 8, borderWidth: 1.5, borderColor: '#8B5CF6' },
  profileEmoji: { fontSize: 20, marginRight: 8 },
  profileName: { fontWeight: '700', color: '#1E293B', fontSize: 13, maxWidth: 100 },
  profileArrow: { fontSize: 10, color: '#64748B' },

  scrollContent: {
    padding: 20,
    paddingTop: 16,
    paddingBottom: 48,
  },
  scrollContentMobile: {
    padding: 14,
    paddingTop: 14,
    paddingBottom: 32,
  },
  dashboardContainer: {
    width: '100%',
    maxWidth: 1100,
    alignSelf: 'center',
    gap: 20,
  },
  dashboardContainerMobile: {
    gap: 14,
  },

  // Cards Base
  homeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    shadowColor: '#7C3AED',
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    elevation: 1,
  },
  homeCardMobile: {
    borderRadius: 18,
    padding: 16,
  },
  sectionHeaderCol: {
    marginBottom: 16,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    flexWrap: 'wrap',
    gap: 8,
  },
  sectionHeaderRowMobile: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 3,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1E293B',
  },
  sectionSubtitle: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 3,
  },
  sectionHeaderSub: {
    fontSize: 12,
    color: '#64748B',
  },

  // Section B: 6 Emotion Buttons (compact, balanced proportions)
  moodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  moodGridMobile: {
    justifyContent: 'space-between',
    gap: 8,
  },
  moodCircleBtn: {
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'transparent',
    minWidth: 72,
    flex: 1,
  },
  moodCircleBtnMobile: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: '31%',
    width: '31%',
    minWidth: 0,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  moodCircleBtnSelected: {
    backgroundColor: '#FAF5FF',
    borderColor: '#DDD6FE',
  },
  moodCircleWrap: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  moodCircleWrapMobile: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  moodCircleWrapSelected: {
    borderWidth: 2.5,
    borderColor: '#7C3AED',
    transform: [{ scale: 1.04 }],
  },
  moodCircleLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
    marginTop: 8,
    textAlign: 'center',
  },
  moodCircleLabelSelected: {
    color: '#7C3AED',
    fontWeight: '800',
  },
  moodGuidanceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginTop: 16,
    gap: 12,
    flexWrap: 'nowrap',
  },
  moodGuidanceBannerMobile: {
    flexDirection: 'column',
    alignItems: 'stretch',
    flexWrap: 'nowrap',
    padding: 14,
    gap: 12,
  },
  guidanceBodyRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  guidanceBodyRowDesktop: {
    flex: 1,
    width: 'auto',
    minWidth: 0,
    alignItems: 'center',
  },
  guidanceTextWrap: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  guidanceIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  guidanceTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1E293B',
  },
  guidanceDesc: {
    fontSize: 12,
    color: '#475569',
    marginTop: 3,
    lineHeight: 17,
    flexShrink: 1,
  },
  guidanceActionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    alignSelf: 'center',
  },
  guidanceActionBtnMobile: {
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingVertical: 11,
  },
  guidanceActionBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },

  // Section C: Today's Check-in Hero Card
  checkinHeroCard: {
    backgroundColor: '#FAF5FF',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    padding: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#7C3AED',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 1,
  },
  checkinHeroLeft: {
    flex: 1.3,
    paddingRight: 16,
  },
  checkinHeroChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFEDD5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: 'flex-start',
    marginBottom: 10,
  },
  checkinHeroChipText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#EA580C',
  },
  checkinHeroTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 6,
  },
  checkinHeroDesc: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 19,
    marginBottom: 14,
  },
  checkinHeroBtn: {
    backgroundColor: '#7C3AED',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    alignSelf: 'flex-start',
    shadowColor: '#7C3AED',
    shadowOpacity: 0.25,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 6,
    elevation: 2,
  },
  checkinHeroBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  checkinHeroRight: {
    width: 140,
    height: 120,
    borderRadius: 16,
    overflow: 'hidden',
  },
  checkinHeroImage: {
    width: '100%',
    height: '100%',
  },

  // Section D: Quick Actions Grid (6 Tiles)
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  quickTile: {
    flex: 1,
    minWidth: 140,
    minHeight: 96,
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    borderRadius: 16,
    padding: 14,
    justifyContent: 'center',
  },
  quickTileIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  quickTileTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1E293B',
  },
  quickTileSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },

  // Section E: 7-Day Mon to Sun Mood Strip
  weekStripContainer: {
    width: '100%',
    paddingVertical: 8,
  },
  weekDaysRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-end',
    height: 120,
    paddingHorizontal: 8,
  },
  weekDayCol: {
    alignItems: 'center',
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
  },
  weekBarArea: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: 90,
    width: '100%',
    paddingBottom: 6,
  },
  weekMoodIconCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 3,
  },
  weekBarPill: {
    width: 14,
    borderRadius: 7,
    backgroundColor: '#C4B5FD',
  },
  weekEmptyDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E2E8F0',
    marginBottom: 4,
  },
  weekDayLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    marginTop: 4,
  },
  weekDayLabelToday: {
    color: '#7C3AED',
    fontWeight: '900',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 16,
    alignItems: 'stretch',
  },
  twoColRowMobile: {
    flexDirection: 'column',
  },
  weekCardCol: {
    flex: 1.45,
  },
  affirmationCardCol: {
    flex: 1,
    justifyContent: 'center',
  },
  emptyWeekBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
  emptyWeekIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FAF5FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  emptyWeekText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#7C3AED',
  },

  // Section F: Recommended Cards
  recCardsRow: {
    flexDirection: 'row',
    gap: 14,
  },
  recCardsRowDesktop: {
    flexDirection: 'row',
    gap: 14,
  },
  recCardsRowMobile: {
    flexDirection: 'column',
    gap: 12,
  },
  cleanRecCard: {
    width: 280,
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    borderRadius: 16,
    padding: 14,
    justifyContent: 'space-between',
  },
  cleanRecCardDesktop: {
    flex: 1,
    minWidth: 220,
  },
  cleanRecCardMobile: {
    width: '100%',
    minWidth: '100%',
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
  },
  recCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  recCategoryTag: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  recDurationText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  recBodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  recIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cleanRecTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 2,
  },
  cleanRecDesc: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 16,
  },
  recCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recStartBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recStartBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  recCheckBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshLink: {
    fontSize: 12,
    fontWeight: '800',
    color: '#7C3AED',
  },

  // Section G: Today's Affirmation
  affirmationCard: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FEF3C7',
    borderRadius: 20,
    padding: 18,
  },
  affirmationTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  affirmationCardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#92400E',
  },
  affirmationQuoteText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#78350F',
    lineHeight: 22,
    fontStyle: 'italic',
    marginBottom: 6,
  },
  affirmationSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  affirmationSubText: {
    fontSize: 12,
    color: '#B45309',
  },

  // 1. Clean Hero Section
  heroSection: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 26,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    shadowColor: '#7C3AED',
    shadowOpacity: 0.05,
    shadowRadius: 18,
    elevation: 2,
    alignItems: 'center',
  },
  heroLeft: {
    flex: 1.25,
    paddingRight: 24,
    justifyContent: 'center',
  },
  heroBadge: {
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  heroBadgeText: {
    color: '#7C3AED',
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  greeting: {
    fontSize: 28,
    fontWeight: '900',
    color: '#1E293B',
    lineHeight: 34,
  },
  greetingName: {
    color: '#7C3AED',
  },
  greetingSub: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 4,
    fontWeight: '600',
    marginBottom: 18,
  },
  streakCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAF5FF',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E9D5FF',
    ...(Platform.OS === 'web' ? { cursor: 'pointer', userSelect: 'none' } : {}),
  },
  fireIcon: {
    fontSize: 26,
    marginRight: 12,
  },
  streakNum: {
    fontSize: 18,
    fontWeight: '900',
    color: '#1E293B',
  },
  streakText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '700',
  },
  streakMsgSub: {
    fontSize: 12,
    color: '#7C3AED',
    fontWeight: '600',
    marginTop: 1,
  },
  streakArrow: {
    backgroundColor: '#7C3AED',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    marginLeft: 14,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  streakArrowTxt: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12,
  },
  heroRight: {
    flex: 0.75,
    height: 160,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#F3E8FF',
  },
  heroImage: {
    width: '100%',
    height: '100%',
    borderRadius: 20,
  },

  // 2. Streamlined Wellness Activities Grid
  quickActionsSection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    shadowColor: '#7C3AED',
    shadowOpacity: 0.04,
    shadowRadius: 16,
    elevation: 2,
  },
  quickActionsHeaderRow: {
    marginBottom: 16,
  },
  sectionHeaderTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: '#1E293B',
  },
  quickActionsHeaderSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
    fontWeight: '500',
  },
  quickActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  actionCard: {
    flex: 1,
    minWidth: 110,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: 'center',
    shadowColor: '#7C3AED',
    shadowOpacity: 0.03,
    shadowRadius: 8,
  },
  actionIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  actionIcon: {
    fontSize: 22,
  },
  actionTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#1E293B',
    textAlign: 'center',
    marginBottom: 2,
  },
  actionSub: {
    fontSize: 10.5,
    color: '#64748B',
    fontWeight: '600',
    textAlign: 'center',
  },

  // 3. Unified Clean Mood Section
  moodSectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    shadowColor: '#7C3AED',
    shadowOpacity: 0.04,
    shadowRadius: 14,
    elevation: 2,
  },
  moodSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 18,
  },
  moodSectionTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: '#1E293B',
  },
  moodSectionSub: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
    fontWeight: '500',
  },
  scanFaceBadgeBtn: {
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D8B4FE',
  },
  scanFaceBadgeTxt: {
    color: '#7C3AED',
    fontWeight: '800',
    fontSize: 12,
  },
  moodEmojiRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  moodItemBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 16,
  },
  moodItemBtnActive: {
    backgroundColor: '#F5F3FF',
  },
  moodEmojiCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  moodEmojiCircleActive: {
    transform: [{ scale: 1.08 }],
    borderWidth: 2.5,
    borderColor: '#7C3AED',
  },
  moodEmoji: {
    fontSize: 26,
  },
  moodItemLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  moodItemLabelActive: {
    color: '#7C3AED',
    fontWeight: '900',
  },
  activeDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#7C3AED',
    marginTop: 4,
  },
  moodResponseBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1.5,
  },
  moodResponseTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: '#1E293B',
    marginBottom: 2,
  },
  moodResponseDesc: {
    fontSize: 12.5,
    color: '#475569',
    fontWeight: '500',
    lineHeight: 18,
  },
  moodResponseBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
    marginLeft: 12,
  },
  moodResponseBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12,
  },
  moodChartContainer: {
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },

  // 4. 2-Column Bottom Grid
  bottomTwoColGrid: {
    flexDirection: 'row',
    gap: 20,
  },
  recommendedSection: {
    flex: 1.25,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 22,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    shadowColor: '#7C3AED',
    shadowOpacity: 0.04,
    shadowRadius: 14,
    elevation: 2,
  },
  recGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  recFooterRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
  },

  sideInspirationsCol: {
    flex: 0.85,
    flexDirection: 'column',
    gap: 16,
  },
  affirmationSideCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    shadowColor: '#7C3AED',
    shadowOpacity: 0.04,
    shadowRadius: 14,
    elevation: 2,
  },
  cardHeaderTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1E293B',
  },
  affirmationQuote: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#7C3AED',
    lineHeight: 20,
    marginBottom: 10,
  },
  affirmationDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 10,
  },
  tipTextInline: {
    fontSize: 12,
    color: '#64748B',
    flex: 1,
    lineHeight: 17,
    fontStyle: 'italic',
  },

  progressSummaryCard: {
    backgroundColor: '#F5F3FF',
    borderRadius: 22,
    padding: 18,
    borderWidth: 1.5,
    borderColor: '#DDD6FE',
    shadowColor: '#7C3AED',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  progressIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  progressCardTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#1E293B',
  },
  progressCardSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
});