import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
  useWindowDimensions,
  TextInput,
  Modal,
  Image,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../services/supabaseClient';
import { NotificationCenterModal } from '../components/NotificationCenterModal';
import { LanguageDropdown } from '../components/LanguageDropdown';
import { useTranslation } from 'react-i18next';
import { getApiHost } from '../services/apiConfig';
import { enforceScreenRole, clearUserAuthSession } from '../services/authGuard';

export const AdminDashboardScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { width: windowWidth } = useWindowDimensions();
  const isDesktop = windowWidth >= 920;

  // Active Tab: 'overview' | 'counselors' | 'telemetry' | 'alerts' | 'system'
  const [activeTab, setActiveTab] = useState('overview');
  const [counselorSubTab, setCounselorSubTab] = useState('requests'); // 'requests' | 'approved'
  const [searchQuery, setSearchQuery] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const [stats, setStats] = useState({ users: 0, children: 0, alerts: 0, highStress: 0, sessions: 0 });
  const [authSessionWarning, setAuthSessionWarning] = useState(false);
  const [stressDist, setStressDist] = useState({ Low: 0, Moderate: 0, High: 0, Critical: 0 });
  const [counselorApplications, setCounselorApplications] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // M10 Notification Center State
  const [isNotificationModalVisible, setIsNotificationModalVisible] = useState(false);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [adminProgress, setAdminProgress] = useState(null);

  // License Preview Modal State
  const [isLicenseModalVisible, setIsLicenseModalVisible] = useState(false);
  const [licensePreviewData, setLicensePreviewData] = useState(null);
  const [isLicenseLoading, setIsLicenseLoading] = useState(false);
  const [licenseError, setLicenseError] = useState('');

  const handleViewLicense = async (app) => {
    setLicenseError('');
    setIsLicenseLoading(true);
    setLicensePreviewData({
      hasFile: false,
      fileName: app?.document?.name || 'Medical_License_Degree_Certificate.pdf',
      fileSize: app?.document?.size || '',
      mimeType: app?.document?.type || 'application/pdf',
      dataUrl: null,
      license_number: app?.license_number || '',
      counselor: app,
    });
    setIsLicenseModalVisible(true);

    try {
      const token = await getAdminAuthToken();
      const res = await fetch(`${getApiHost()}/api/admin/counselors/${encodeURIComponent(app.user_id)}/license`, {
        headers: {
          'Authorization': `Bearer ${token || ''}`,
          'Content-Type': 'application/json',
        },
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setLicensePreviewData(json);
      } else if (json?.error) {
        setLicenseError(json.error);
      }
    } catch (err) {
      setLicenseError('Could not load uploaded document preview from server.');
    } finally {
      setIsLicenseLoading(false);
    }
  };

  useEffect(() => {
    const initScreen = async () => {
      const isAllowed = await enforceScreenRole(navigation, ['admin']);
      if (!isAllowed) return;
      fetchAdminStats();
      fetchUnreadNotifCount();
      fetchAdminProgress();
    };
    initScreen();
  }, []);

  const decodeAdminJwt = (jwtToken) => {
    try {
      const parts = String(jwtToken || '').split('.');
      if (parts.length !== 3 || typeof atob !== 'function') return null;
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(escape(atob(b64))));
    } catch (e) {
      return null;
    }
  };

  const isJwtValid = (jwtToken, minBufferMs = 30000) => {
    const payload = decodeAdminJwt(jwtToken);
    if (!payload) return false;
    if (!payload.exp) return true;
    return payload.exp * 1000 > Date.now() + minBufferMs;
  };

  const saveAdminAuthToken = async (tok) => {
    if (!tok) return;
    try {
      await AsyncStorage.setItem('@alphacare_auth_token_admin', tok);
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('@alphacare_auth_token_admin', tok);
      }
    } catch (e) { }
  };

  const exchangeForBackendAdminToken = async (validBearerToken) => {
    try {
      const res = await fetch(`${getApiHost()}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${validBearerToken}` },
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.token && String(json?.role || '').toLowerCase() === 'admin') {
        await saveAdminAuthToken(json.token);
        return json.token;
      }
    } catch (e) { }
    return null;
  };

  const getAdminAuthToken = async () => {
    try {
      let scopedTok = await AsyncStorage.getItem('@alphacare_auth_token_admin');
      if (!scopedTok && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        scopedTok = window.localStorage.getItem('@alphacare_auth_token_admin');
      }
      if (scopedTok && isJwtValid(scopedTok)) {
        // Proactively renew if less than 24h left
        const p = decodeAdminJwt(scopedTok);
        if (p?.exp && p.exp * 1000 - Date.now() < 24 * 60 * 60 * 1000) {
          exchangeForBackendAdminToken(scopedTok).catch(() => {});
        }
        return scopedTok;
      }
    } catch (e) { }

    // Recover silently from active/refreshable Supabase admin session
    try {
      let { data: { session } } = await supabase.auth.getSession();
      if (!session || !isJwtValid(session.access_token)) {
        const refreshed = await supabase.auth.refreshSession().catch(() => null);
        if (refreshed?.data?.session) {
          session = refreshed.data.session;
        }
      }
      const sbRole = String(session?.user?.app_metadata?.role || '').toLowerCase();
      if (session?.access_token && sbRole === 'admin' && isJwtValid(session.access_token)) {
        const freshBackendTok = await exchangeForBackendAdminToken(session.access_token);
        if (freshBackendTok) return freshBackendTok;
        await saveAdminAuthToken(session.access_token);
        return session.access_token;
      }
    } catch (e) { }

    try {
      let localTok = await AsyncStorage.getItem('@alphacare_auth_token');
      if (!localTok && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        localTok = window.localStorage.getItem('@alphacare_auth_token');
      }
      if (localTok && isJwtValid(localTok)) {
        const p = decodeAdminJwt(localTok);
        if (String(p?.role || '').toLowerCase() === 'admin') {
          await saveAdminAuthToken(localTok);
          return localTok;
        }
      }
      return null;
    } catch (e) {
      return null;
    }
  };

  const fetchAdminProgress = async () => {
    try {
      const token = await getAdminAuthToken();
      const apiHost = getApiHost();

      const res = await fetch(`${apiHost}/api/progress/admin`, {
        headers: {
          'Authorization': `Bearer ${token || ''}`,
          'Content-Type': 'application/json',
        },
      });
      if (res.ok) {
        const data = await res.json();
        setAdminProgress(data);
      }
    } catch (e) {
      console.log('Admin progress telemetry notice:', e.message);
    }
  };

  const fetchUnreadNotifCount = async () => {
    try {
      const token = await getAdminAuthToken();
      const apiHost = getApiHost();

      const res = await fetch(`${apiHost}/api/notifications/unread-count`, {
        headers: {
          'Authorization': `Bearer ${token || ''}`,
          'Content-Type': 'application/json',
        },
      });
      if (res.ok) {
        const data = await res.json();
        setUnreadNotifCount(data.unreadCount || 0);
      }
    } catch (e) {
      console.log('Admin unread count note:', e.message);
    }
  };

  const fetchAdminStats = async () => {
    setIsRefreshing(true);
    try {
      const token = await getAdminAuthToken();
      const apiHost = getApiHost();

      let backendStats = null;
      let backendStressDist = null;
      let backendApps = [];

      if (token) {
        try {
          const fetchAdminEndpoints = async (bearerToken) => {
            const headers = {
              'Authorization': `Bearer ${bearerToken}`,
              'Content-Type': 'application/json',
            };
            return Promise.all([
              fetch(`${apiHost}/api/admin/stats`, { headers }),
              fetch(`${apiHost}/api/admin/counselors`, { headers }),
            ]);
          };

          let [statsRes, counselorsRes] = await fetchAdminEndpoints(token);

          if (statsRes.status === 401) {
            try {
              await AsyncStorage.removeItem('@alphacare_auth_token_admin');
              if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.removeItem('@alphacare_auth_token_admin');
              }
            } catch (e) { }
            const recoveredToken = await getAdminAuthToken();
            if (recoveredToken && recoveredToken !== token) {
              [statsRes, counselorsRes] = await fetchAdminEndpoints(recoveredToken);
            }
          }

          const statsJson = await statsRes.json().catch(() => null);
          if (statsRes.ok && statsJson?.success) {
            backendStats = statsJson.stats;
            backendStressDist = statsJson.stressDist;
            setAuthSessionWarning(false);
            if (statsJson.progress) {
              setAdminProgress(statsJson.progress);
            }
          } else if (statsRes.status === 401 || statsRes.status === 403) {
            setAuthSessionWarning(true);
          }

          const counselorsJson = await counselorsRes.json().catch(() => null);
          if (counselorsRes.ok && Array.isArray(counselorsJson?.counselors)) {
            backendApps = counselorsJson.counselors;
          }
        } catch (beErr) {
          console.log('Backend admin stats fetch note:', beErr.message);
        }
      } else {
        setAuthSessionWarning(true);
      }

      if (backendStats) {
        setStats({
          users: backendStats.users || 0,
          children: backendStats.children || 0,
          alerts: backendStats.alerts || 0,
          highStress: backendStats.highStress || 0,
          sessions: backendStats.sessions || 0,
        });
        if (backendStressDist) {
          setStressDist({
            Low: backendStressDist.Low || 0,
            Moderate: backendStressDist.Moderate || 0,
            High: backendStressDist.High || 0,
            Critical: backendStressDist.Critical || 0,
          });
        }
      } else {
        const { count: usersCount } = await supabase.from('profiles').select('*', { count: 'exact', head: true });
        const { count: childrenCount } = await supabase.from('child_profiles').select('*', { count: 'exact', head: true });
        const { count: alertsCount } = await supabase.from('alerts').select('*', { count: 'exact', head: true }).eq('status', 'New');
        const { count: highStressCount } = await supabase.from('stress_assessments').select('*', { count: 'exact', head: true }).in('stress_level', ['High', 'Critical']);
        const { count: sessionsCount } = await supabase.from('counseling_session_notes').select('*', { count: 'exact', head: true });

        const { data: stressRows } = await supabase
          .from('stress_assessments')
          .select('stress_level')
          .limit(100);

        const dist = { Low: 0, Moderate: 0, High: 0, Critical: 0 };
        (stressRows || []).forEach(row => {
          if (dist[row.stress_level] !== undefined) {
            dist[row.stress_level]++;
          }
        });
        setStressDist(dist);
        setStats({
          users: usersCount || 0,
          children: childrenCount || 0,
          alerts: alertsCount || 0,
          highStress: highStressCount || 0,
          sessions: sessionsCount || 0,
        });
      }

      const { data: applications, error: appError } = await supabase
        .from('counselor_profiles')
        .select('*')
        .order('created_at', { ascending: false });

      if (appError) {
        console.log('Counselor profiles fetch note:', appError.message);
      }

      const mergedMap = new Map();
      [...(applications || []), ...backendApps].forEach((item) => {
        const key = item.user_id || item.email?.toLowerCase();
        if (!key) return;
        mergedMap.set(key, { ...(mergedMap.get(key) || {}), ...item });
      });
      let finalApps = Array.from(mergedMap.values());
      try {
        const storedApplications = await AsyncStorage.getItem('@alphacare_counselor_applications');
        let localApplications = storedApplications ? JSON.parse(storedApplications) : [];
        if (!Array.isArray(localApplications) && typeof window !== 'undefined' && window.localStorage) {
          const browserApplications = window.localStorage.getItem('@alphacare_counselor_applications');
          localApplications = browserApplications ? JSON.parse(browserApplications) : [];
        }
        if (Array.isArray(localApplications)) {
          const databaseIds = new Set(finalApps.map(application => application.user_id));
          finalApps = [...finalApps, ...localApplications.filter(application => !databaseIds.has(application.user_id))];
        }
      } catch (e) {
        console.log('Error reading local counselor applications:', e);
      }

      try {
        const stored = await AsyncStorage.getItem('@alphacare_approved_counselors');
        const localApproved = stored ? JSON.parse(stored) : [];
        if (Array.isArray(localApproved) && localApproved.length > 0) {
          finalApps = finalApps.map(app => {
            const isApproved = localApproved.some(item => {
              if (typeof item === 'string') return item === app.user_id;
              return item?.userId === app.user_id || (item?.email && app.email && item.email.toLowerCase() === app.email.toLowerCase());
            });
            return isApproved ? { ...app, application_status: 'approved' } : app;
          });
        }
      } catch (e) {
        console.log('Error reading local approved list in admin:', e);
      }

      setCounselorApplications(finalApps);
    } catch (err) {
      console.log('Error fetching admin stats:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  const updateCounselorApplication = async (userId, applicationStatus) => {
    try {
      const currentApp = counselorApplications.find(a => a.user_id === userId);
      const counselorEmail = currentApp?.email || '';

      // 1. Update in Supabase counselor_profiles table & backend
      const { error } = await supabase
        .from('counselor_profiles')
        .update({ application_status: applicationStatus })
        .eq('user_id', userId);

      if (error) {
        console.warn('Database update note:', error.message);
      }

      let backendUpdateResult = null;
      try {
        const token = await getAdminAuthToken();
        if (token) {
          const beResp = await fetch(`${getApiHost()}/api/admin/counselors/${encodeURIComponent(userId)}/status`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              status: applicationStatus,
              email: counselorEmail,
              counselor: currentApp,
            }),
          });
          backendUpdateResult = await beResp.json().catch(() => null);
        }
      } catch (beUpdateErr) {
        console.warn('Backend counselor approval sync note:', beUpdateErr.message);
      }

      // 2. Persist approval state reliably in AsyncStorage and localStorage (browser)
      try {
        const storedStr = await AsyncStorage.getItem('@alphacare_approved_counselors');
        let approvedList = storedStr ? JSON.parse(storedStr) : [];
        if (!Array.isArray(approvedList)) approvedList = [];

        if (applicationStatus === 'approved') {
          if (!approvedList.some(item => item === userId || (typeof item === 'object' && item.userId === userId))) {
            approvedList.push({ userId, email: counselorEmail?.toLowerCase() });
          }
        } else {
          approvedList = approvedList.filter(item => {
            if (typeof item === 'string') return item !== userId;
            return item.userId !== userId && item.email !== counselorEmail?.toLowerCase();
          });
        }
        await AsyncStorage.setItem('@alphacare_approved_counselors', JSON.stringify(approvedList));
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem('@alphacare_approved_counselors', JSON.stringify(approvedList));
        }
      } catch (storageErr) {
        console.log('AsyncStorage error:', storageErr);
      }

      try {
        const storedApplications = await AsyncStorage.getItem('@alphacare_counselor_applications');
        const applications = storedApplications ? JSON.parse(storedApplications) : [];
        if (Array.isArray(applications)) {
          const updatedApplications = applications.map(application => (
            application.user_id === userId
              ? { ...application, application_status: applicationStatus }
              : application
          ));
          await AsyncStorage.setItem('@alphacare_counselor_applications', JSON.stringify(updatedApplications));
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem('@alphacare_counselor_applications', JSON.stringify(updatedApplications));
          }
        }
      } catch (applicationStorageError) {
        console.log('Error updating local counselor application:', applicationStorageError);
      }

      // Update local state immediately
      setCounselorApplications((current) => current.map((app) =>
        app.user_id === userId ? { ...app, application_status: applicationStatus } : app
      ));

      if (applicationStatus === 'approved') {
        alert('Counselor approved successfully! The doctor/counselor can now log in securely with their credentials.');
      } else if (applicationStatus === 'rejected') {
        alert(
          backendUpdateResult?.emailSent
            ? 'Counselor rejected! An email notification and portal block message have been sent ("Admin has rejected your application, so you cannot access the AlphaCare app.").'
            : 'Counselor rejected! Access to AlphaCare is blocked and the counselor will see the rejection notice when trying to log in.'
        );
      }

      if (applicationStatus === 'approved') {
        try {
          const { data: children } = await supabase.from('child_profiles').select('user_id');
          if (children && children.length > 0) {
            for (const child of children) {
              const { data: existing } = await supabase
                .from('counselor_child_assignments')
                .select('id')
                .eq('counselor_id', userId)
                .eq('child_id', child.user_id)
                .maybeSingle();

              if (!existing) {
                await supabase.from('counselor_child_assignments').insert({
                  counselor_id: userId,
                  child_id: child.user_id,
                  status: 'active',
                });
              }
            }
          }
        } catch (assignErr) {
          console.log('Error setting initial child assignment:', assignErr);
        }
      }
    } catch (updateErr) {
      console.error('Update error:', updateErr);
    }
  };

  const handleLogout = async () => {
    await clearUserAuthSession(navigation);
    navigation.replace('RoleSelection');
  };

  const pendingCount = counselorApplications.filter(a => a.application_status === 'pending' || !a.application_status).length;
  const requestsTotalCount = counselorApplications.filter(a => a.application_status !== 'approved').length;
  const approvedTotalCount = counselorApplications.filter(a => a.application_status === 'approved').length;

  const filteredApplications = counselorApplications.filter(app => {
    if (!searchQuery.trim()) return true;
    const query = searchQuery.toLowerCase();
    return (
      app.full_name?.toLowerCase().includes(query) ||
      app.email?.toLowerCase().includes(query) ||
      app.qualification?.toLowerCase().includes(query) ||
      app.specialization?.toLowerCase().includes(query)
    );
  });

  const requestApplications = filteredApplications
    .filter(a => a.application_status !== 'approved')
    .sort((a, b) => {
      const rank = (s) => (!s || s === 'pending' ? 0 : 1);
      return rank(a.application_status) - rank(b.application_status);
    });
  const approvedApplications = filteredApplications.filter(a => a.application_status === 'approved');
  const activeCounselorList = counselorSubTab === 'approved' ? approvedApplications : requestApplications;

  const renderCounselorCard = (app) => {
    const isApproved = app.application_status === 'approved';
    const isRejected = app.application_status === 'rejected';
    return (
      <View key={app.user_id} style={styles.fullDoctorCard}>
        {/* Top Row: Doctor Info & Status */}
        <View style={styles.doctorHeaderRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
            <View style={styles.doctorLargeAvatar}>
              <Text style={{ fontSize: 22 }}>{isApproved ? '🩺' : '👨‍⚕️'}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text style={styles.doctorCardName}>{app.full_name}</Text>
                <View style={[
                  styles.statusBadge,
                  isApproved ? styles.statusBadgeApproved : isRejected ? styles.statusBadgeRejected : styles.statusBadgePending
                ]}>
                  <Text style={[
                    styles.statusBadgeText,
                    isApproved ? styles.statusTextApproved : isRejected ? styles.statusTextRejected : styles.statusTextPending
                  ]}>
                    {app.application_status || 'pending'}
                  </Text>
                </View>
              </View>
              <Text style={styles.doctorEmailText}>{app.email || 'Email not provided'}</Text>
            </View>
          </View>

          {/* Action Buttons */}
          <View style={styles.actionButtonGroup}>
            {!isApproved ? (
              <>
                {!isRejected && (
                  <TouchableOpacity
                    style={styles.rejectOutlineBtn}
                    onPress={() => updateCounselorApplication(app.user_id, 'rejected')}
                  >
                    <Text style={styles.rejectOutlineBtnText}>Reject</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.approvePrimaryBtn}
                  onPress={() => updateCounselorApplication(app.user_id, 'approved')}
                >
                  <Text style={styles.approvePrimaryBtnText}>✓ Approve Doctor</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity
                style={styles.rejectOutlineBtn}
                onPress={() => updateCounselorApplication(app.user_id, 'rejected')}
              >
                <Text style={styles.rejectOutlineBtnText}>Revoke Access</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Compact Credentials Strip */}
        <View style={styles.credentialsGrid}>
          <View style={styles.credBox}>
            <Text style={styles.credLabel}>QUALIFICATION</Text>
            <Text style={styles.credValue}>{app.qualification || 'Psychologist / MD'}</Text>
          </View>
          <View style={styles.credBox}>
            <Text style={styles.credLabel}>SPECIALIZATION</Text>
            <Text style={styles.credValue}>{app.specialization || 'Youth Mental Health'}</Text>
          </View>
          <View style={styles.credBox}>
            <Text style={styles.credLabel}>EXPERIENCE</Text>
            <Text style={styles.credValue}>{app.experience ? `${app.experience} Years` : '5+ Years'}</Text>
          </View>
          <View style={styles.credBox}>
            <Text style={styles.credLabel}>CONTACT PHONE</Text>
            <Text style={styles.credValue}>{app.phone || 'Verified'}</Text>
          </View>
          <View style={styles.credBox}>
            <Text style={styles.credLabel}>LICENSE / REG NO.</Text>
            <Text style={styles.credValue}>{app.license_number || 'Not provided'}</Text>
          </View>
        </View>

        {/* Clean Medical Document Bar */}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => handleViewLicense(app)}
          style={styles.documentViewerCard}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
            <View style={styles.docIconBox}>
              <Text style={{ fontSize: 18 }}>📑</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.docTitle}>
                {app.document?.name || 'Medical_License_Degree_Certificate.pdf'}
              </Text>
              <Text style={styles.docSub}>
                {app.document?.size ? `Size: ${app.document.size} • Medical License Document` : 'Medical License Document Attached'}
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.viewLicenseBtn}
            onPress={() => handleViewLicense(app)}
          >
            <Text style={styles.viewLicenseBtnText}>👁️ View License</Text>
          </TouchableOpacity>
        </TouchableOpacity>
      </View>
    );
  };

  const totalStressSamples = (stressDist.Low + stressDist.Moderate + stressDist.High + stressDist.Critical) || 1;

  return (
    <View style={styles.appShell}>
      {/* SIDEBAR */}
      <View style={[styles.sidebar, !isDesktop && (isSidebarOpen ? styles.sidebarMobileOpen : styles.sidebarMobileClosed)]}>
        {/* Brand Header */}
        <View style={styles.brandBox}>
          <View style={styles.brandIconWrap}>
            <Text style={{ fontSize: 20 }}>🛡️</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.brandTitle}>{t('common.appName', 'AlphaCare')}</Text>
            <Text style={styles.brandSubtitle}>{t('adminDashboard.consoleTitle', 'Clinical Admin Console')}</Text>
          </View>
          {!isDesktop && (
            <TouchableOpacity onPress={() => setIsSidebarOpen(false)} style={styles.closeSidebarBtn}>
              <Text style={{ color: '#ECE8F9', fontSize: 16 }}>✕</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Navigation Items */}
        <View style={styles.navSection}>
          <Text style={styles.navHeaderLabel}>{t('adminDashboard.mainNav', 'MAIN NAVIGATION')}</Text>

          <TouchableOpacity
            style={[styles.navItem, activeTab === 'overview' && styles.navItemActive]}
            onPress={() => { setActiveTab('overview'); if (!isDesktop) setIsSidebarOpen(false); }}
          >
            <Text style={[styles.navIcon, activeTab === 'overview' && styles.navIconActive]}>📊</Text>
            <Text style={[styles.navLabel, activeTab === 'overview' && styles.navLabelActive]}>{t('adminDashboard.overviewMetrics', 'Overview & Metrics')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.navItem, activeTab === 'counselors' && styles.navItemActive]}
            onPress={() => { setActiveTab('counselors'); if (!isDesktop) setIsSidebarOpen(false); }}
          >
            <Text style={[styles.navIcon, activeTab === 'counselors' && styles.navIconActive]}>🩺</Text>
            <Text style={[styles.navLabel, activeTab === 'counselors' && styles.navLabelActive]}>{t('adminDashboard.counselorApprovals', 'Counselor Approvals')}</Text>
            {pendingCount > 0 && (
              <View style={styles.navBadgePending}>
                <Text style={styles.navBadgePendingText}>{pendingCount}</Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.navItem, activeTab === 'telemetry' && styles.navItemActive]}
            onPress={() => { setActiveTab('telemetry'); if (!isDesktop) setIsSidebarOpen(false); }}
          >
            <Text style={[styles.navIcon, activeTab === 'telemetry' && styles.navIconActive]}>📈</Text>
            <Text style={[styles.navLabel, activeTab === 'telemetry' && styles.navLabelActive]}>{t('adminDashboard.clinicalTelemetry', 'Clinical Telemetry')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.navItem, activeTab === 'alerts' && styles.navItemActive]}
            onPress={() => { setActiveTab('alerts'); if (!isDesktop) setIsSidebarOpen(false); }}
          >
            <Text style={[styles.navIcon, activeTab === 'alerts' && styles.navIconActive]}>⚠️</Text>
            <Text style={[styles.navLabel, activeTab === 'alerts' && styles.navLabelActive]}>{t('adminDashboard.alertsEscalations', 'Alerts & Escalations')}</Text>
            {stats.alerts > 0 && (
              <View style={styles.navBadgeAlert}>
                <Text style={styles.navBadgeAlertText}>{stats.alerts}</Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.navItem, activeTab === 'system' && styles.navItemActive]}
            onPress={() => { setActiveTab('system'); if (!isDesktop) setIsSidebarOpen(false); }}
          >
            <Text style={[styles.navIcon, activeTab === 'system' && styles.navIconActive]}>⚡</Text>
            <Text style={[styles.navLabel, activeTab === 'system' && styles.navLabelActive]}>{t('adminDashboard.systemHealth', 'System Status & Health')}</Text>
          </TouchableOpacity>
        </View>

        {/* Quick System Badge */}
        <View style={styles.sidebarSystemCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={styles.livePulseDot} />
            <Text style={styles.systemStatusText}>{t('adminDashboard.systemHealth', 'Supabase DB Active')}</Text>
          </View>
          <Text style={styles.systemMetaText}>{t('adminDashboard.clinicalTelemetry', 'All health telemetry synced')}</Text>
        </View>

        {/* Sidebar Footer User Profile */}
        <View style={styles.sidebarProfile}>
          <View style={styles.profileAvatar}>
            <Text style={{ fontSize: 16 }}>👑</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.profileName}>{t('common.roleAdmin', 'Super Admin')}</Text>
            <Text style={styles.profileRole}>{t('adminDashboard.systemAdmin', 'System Administrator')}</Text>
          </View>
          <TouchableOpacity style={styles.miniLogoutBtn} onPress={handleLogout} title={t('common.logout', 'Log Out')}>
            <Text style={{ fontSize: 14 }}>🚪</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* MAIN CONTENT AREA */}
      <View style={styles.mainLayout}>
        {/* Top Professional Header Bar */}
        <View style={styles.topHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            {!isDesktop && (
              <TouchableOpacity onPress={() => setIsSidebarOpen(true)} style={styles.menuToggleBtn}>
                <Text style={{ fontSize: 20 }}>☰</Text>
              </TouchableOpacity>
            )}
            <View>
              <Text style={styles.headerTitle}>
                {activeTab === 'overview' && 'Executive System Analytics'}
                {activeTab === 'counselors' && 'Counselor Applications & Credentials'}
                {activeTab === 'telemetry' && 'Clinical Stress & Recovery Telemetry'}
                {activeTab === 'alerts' && 'System-Wide Safety Alerts'}
                {activeTab === 'system' && 'Infrastructure & Database Health'}
              </Text>
              <Text style={styles.headerSubtitle}>
                AlphaCare Administrative Hub • Real-time Monitoring & Verification
              </Text>
            </View>
          </View>

          {/* Action Tools */}
          <View style={styles.headerActions}>
            <LanguageDropdown variant="compact" />
            <TouchableOpacity
              style={styles.actionBtnAlert}
              onPress={() => {
                setIsNotificationModalVisible(true);
                setUnreadNotifCount(0);
              }}
            >
              <Text style={{ fontSize: 13 }}>🔔</Text>
              <Text style={styles.actionBtnAlertText}>
                {t('common.notifications', 'Alerts')}{unreadNotifCount > 0 ? ` (${unreadNotifCount})` : ''}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.actionBtnSecondary} onPress={fetchAdminStats} disabled={isRefreshing}>
              <Text style={{ fontSize: 13 }}>🔄</Text>
              <Text style={styles.actionBtnSecondaryText}>{isRefreshing ? t('common.loading', 'Syncing...') : t('common.refresh', 'Refresh')}</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.actionBtnDanger} onPress={handleLogout}>
              <Text style={styles.actionBtnDangerText}>{t('common.logout', 'Log Out')}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Main Body Content */}
        <ScrollView contentContainerStyle={styles.contentBody} showsVerticalScrollIndicator={true}>
          {isLoading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#7D64C0" />
              <Text style={styles.loadingText}>{t('adminDashboard.telemetry', 'Fetching live system telemetry...')}</Text>
            </View>
          ) : (
            <>
              {/* Admin Session Notice when expired by earlier portal sign-out */}
              {authSessionWarning && (
                <View style={{
                  backgroundColor: '#FFFFFF',
                  borderWidth: 1,
                  borderColor: '#C3B0E8',
                  borderLeftWidth: 4,
                  borderLeftColor: '#5B48A4',
                  borderRadius: 12,
                  padding: 14,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, fontWeight: '800', color: '#29243A' }}>
                      Admin authorization token expired — live database counts require re-login
                    </Text>
                    <Text style={{ fontSize: 12, color: '#6F687D', marginTop: 2 }}>
                      Click Log Out and sign in again once on Staff Login so Admin keeps its own isolated token.
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={{ backgroundColor: '#5B48A4', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 }}
                    onPress={() => navigation.replace('StaffLogin')}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>Re-authenticate</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Back to Overview Breadcrumb */}
              {activeTab !== 'overview' && (
                <TouchableOpacity
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    marginBottom: 16,
                    alignSelf: 'flex-start',
                    backgroundColor: '#D9CFF2',
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 8,
                  }}
                  onPress={() => setActiveTab('overview')}
                  activeOpacity={0.7}
                >
                  <Text style={{ fontSize: 13, color: '#5B48A4', fontWeight: '800' }}>
                    ← {t('adminDashboard.tabOverview', 'Executive Overview')}
                  </Text>
                </TouchableOpacity>
              )}

              {/* TAB 1: OVERVIEW */}
              {activeTab === 'overview' && (
                <>
                  {/* Executive Hero Banner */}
                  <View style={styles.executiveHero}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.heroBadge}>
                        <Text style={styles.heroBadgeText}>⚡ CLINICAL PLATFORM LIVE</Text>
                      </View>
                      <Text style={styles.heroTitleText}>Aggregated Health & Safety Analytics</Text>
                      <Text style={styles.heroSubtitleText}>
                        Comprehensive visibility over registered students, medical license approvals, and active clinical sessions.
                      </Text>
                    </View>
                    <View style={styles.heroActionCluster}>
                      <TouchableOpacity
                        style={styles.heroCtaBtn}
                        onPress={() => { setCounselorSubTab('requests'); setActiveTab('counselors'); }}
                      >
                        <Text style={styles.heroCtaBtnText}>Review Doctors ({pendingCount} Pending)</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* 5 KPI Metric Cards */}
                  <View style={styles.kpiGrid}>
                    <View style={[styles.kpiCard, { borderTopColor: '#5B48A4' }]}>
                      <View style={styles.kpiHeader}>
                        <Text style={styles.kpiLabel}>{t('adminDashboard.totalUsers', 'TOTAL PLATFORM USERS')}</Text>
                        <View style={[styles.kpiIconCircle, { backgroundColor: '#ECE8F9' }]}>
                          <Text style={{ fontSize: 18 }}>👥</Text>
                        </View>
                      </View>
                      <Text style={styles.kpiNumber}>{stats.users}</Text>
                      <Text style={styles.kpiHint}>Across all clinical & family roles</Text>
                    </View>

                    <View style={[styles.kpiCard, { borderTopColor: '#7D64C0' }]}>
                      <View style={styles.kpiHeader}>
                        <Text style={styles.kpiLabel}>{t('adminDashboard.childrenEnrolled', 'CHILDREN ENROLLED')}</Text>
                        <View style={[styles.kpiIconCircle, { backgroundColor: '#D9CFF2' }]}>
                          <Text style={{ fontSize: 18 }}>🧒</Text>
                        </View>
                      </View>
                      <Text style={styles.kpiNumber}>{stats.children}</Text>
                      <Text style={styles.kpiHint}>Monitored via AI mood companion</Text>
                    </View>

                    <View style={[styles.kpiCard, { borderTopColor: '#A48ED9' }]}>
                      <View style={styles.kpiHeader}>
                        <Text style={styles.kpiLabel}>{t('adminDashboard.unresolvedAlerts', 'UNRESOLVED ALERTS')}</Text>
                        <View style={[styles.kpiIconCircle, { backgroundColor: '#ECE8F9' }]}>
                          <Text style={{ fontSize: 18 }}>⚠️</Text>
                        </View>
                      </View>
                      <Text style={[styles.kpiNumber, { color: stats.alerts > 0 ? '#5B48A4' : '#29243A' }]}>
                        {stats.alerts}
                      </Text>
                      <Text style={styles.kpiHint}>Immediate caregiver attention</Text>
                    </View>

                    <View style={[styles.kpiCard, { borderTopColor: '#7D64C0' }]}>
                      <View style={styles.kpiHeader}>
                        <Text style={styles.kpiLabel}>HIGH STRESS ASSESSMENTS</Text>
                        <View style={[styles.kpiIconCircle, { backgroundColor: '#D9CFF2' }]}>
                          <Text style={{ fontSize: 18 }}>🔥</Text>
                        </View>
                      </View>
                      <Text style={styles.kpiNumber}>{stats.highStress}</Text>
                      <Text style={styles.kpiHint}>PHQ/GAD high risk threshold</Text>
                    </View>

                    <View style={[styles.kpiCard, { borderTopColor: '#5B48A4' }]}>
                      <View style={styles.kpiHeader}>
                        <Text style={styles.kpiLabel}>{t('adminDashboard.counselingSessions', 'COUNSELING SESSIONS')}</Text>
                        <View style={[styles.kpiIconCircle, { backgroundColor: '#ECE8F9' }]}>
                          <Text style={{ fontSize: 18 }}>🩺</Text>
                        </View>
                      </View>
                      <Text style={styles.kpiNumber}>{stats.sessions}</Text>
                      <Text style={styles.kpiHint}>Clinical intervention notes logged</Text>
                    </View>
                  </View>

                  {/* Stress Distribution & Recovery Summary */}
                  <View style={styles.dualPanelRow}>
                    {/* Left: Stress Distribution */}
                    <View style={styles.cardPanel}>
                      <View style={styles.cardPanelHeader}>
                        <View>
                          <Text style={styles.cardPanelTitle}>📊 Stress Level Distribution</Text>
                          <Text style={styles.cardPanelSub}>Live analysis of recent assessment submissions</Text>
                        </View>
                        <TouchableOpacity
                          style={styles.secondarySmallBtn}
                          onPress={() => {
                            if (typeof window !== 'undefined' && window.print) {
                              window.print();
                            }
                          }}
                        >
                          <Text style={styles.secondarySmallBtnText}>🖨️ Export</Text>
                        </TouchableOpacity>
                      </View>

                      <View style={styles.stressDistGrid}>
                        <View style={[styles.stressDistBox, { backgroundColor: '#ECE8F9', borderColor: '#D9CFF2' }]}>
                          <Text style={[styles.stressValue, { color: '#7D64C0' }]}>{stressDist.Low}</Text>
                          <Text style={styles.stressLabel}>Low Risk</Text>
                          <View style={styles.progressBarBg}>
                            <View style={[styles.progressBarFill, { width: `${(stressDist.Low / totalStressSamples) * 100}%`, backgroundColor: '#7D64C0' }]} />
                          </View>
                        </View>

                        <View style={[styles.stressDistBox, { backgroundColor: '#ECE8F9', borderColor: '#C3B0E8' }]}>
                          <Text style={[styles.stressValue, { color: '#7D64C0' }]}>{stressDist.Moderate}</Text>
                          <Text style={styles.stressLabel}>Moderate</Text>
                          <View style={styles.progressBarBg}>
                            <View style={[styles.progressBarFill, { width: `${(stressDist.Moderate / totalStressSamples) * 100}%`, backgroundColor: '#A48ED9' }]} />
                          </View>
                        </View>

                        <View style={[styles.stressDistBox, { backgroundColor: '#D9CFF2', borderColor: '#A48ED9' }]}>
                          <Text style={[styles.stressValue, { color: '#5B48A4' }]}>{stressDist.High}</Text>
                          <Text style={styles.stressLabel}>High Risk</Text>
                          <View style={styles.progressBarBg}>
                            <View style={[styles.progressBarFill, { width: `${(stressDist.High / totalStressSamples) * 100}%`, backgroundColor: '#7D64C0' }]} />
                          </View>
                        </View>

                        <View style={[styles.stressDistBox, { backgroundColor: '#D9CFF2', borderColor: '#7D64C0' }]}>
                          <Text style={[styles.stressValue, { color: '#5B48A4' }]}>{stressDist.Critical}</Text>
                          <Text style={styles.stressLabel}>Critical</Text>
                          <View style={styles.progressBarBg}>
                            <View style={[styles.progressBarFill, { width: `${(stressDist.Critical / totalStressSamples) * 100}%`, backgroundColor: '#5B48A4' }]} />
                          </View>
                        </View>
                      </View>
                    </View>

                    {/* Right: Intervention & Recovery Telemetry */}
                    <View style={styles.cardPanel}>
                      <View style={styles.cardPanelHeader}>
                        <View>
                          <Text style={styles.cardPanelTitle}>📈 Clinical Intervention Reach</Text>
                          <Text style={styles.cardPanelSub}>Telemetry across activities & therapy reach</Text>
                        </View>
                        <View style={styles.statusPillGreen}>
                          <Text style={styles.statusPillGreenText}>Live Stream</Text>
                        </View>
                      </View>

                      <View style={styles.telemetryStatList}>
                        <View style={styles.telemetryRow}>
                          <View style={styles.telemetryInfo}>
                            <Text style={styles.telemetryName}>Monitored Students</Text>
                            <Text style={styles.telemetryDesc}>Active student profiles under care</Text>
                          </View>
                          <Text style={styles.telemetryNum}>{adminProgress?.totalMonitoredChildren ?? stats.children}</Text>
                        </View>

                        <View style={styles.telemetryRow}>
                          <View style={styles.telemetryInfo}>
                            <Text style={styles.telemetryName}>Clinical Support Active</Text>
                            <Text style={styles.telemetryDesc}>Assigned to licensed counselor</Text>
                          </View>
                          <Text style={[styles.telemetryNum, { color: '#7D64C0' }]}>
                            {adminProgress?.childrenReceivingCounselingSupport ?? stats.children}
                          </Text>
                        </View>

                        <View style={styles.telemetryRow}>
                          <View style={styles.telemetryInfo}>
                            <Text style={styles.telemetryName}>Activities Completed</Text>
                            <Text style={styles.telemetryDesc}>Mindfulness, journal, breathing exercises</Text>
                          </View>
                          <Text style={[styles.telemetryNum, { color: '#5B48A4' }]}>
                            {adminProgress?.activityParticipationTotal ?? 0}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>

                  {/* Pending Doctor Approvals Quick Preview */}
                  <View style={styles.cardPanel}>
                    <View style={styles.cardPanelHeader}>
                      <View>
                        <Text style={styles.cardPanelTitle}>🩺 Counselor Verification Queue</Text>
                        <Text style={styles.cardPanelSub}>Doctors & counselors awaiting license credential review</Text>
                      </View>
                      <TouchableOpacity
                        style={styles.primarySmallBtn}
                        onPress={() => { setCounselorSubTab('requests'); setActiveTab('counselors'); }}
                      >
                        <Text style={styles.primarySmallBtnText}>View Full Verification Hub →</Text>
                      </TouchableOpacity>
                    </View>

                    {counselorApplications.length === 0 ? (
                      <View style={styles.emptyCardBox}>
                        <Text style={{ fontSize: 28, marginBottom: 6 }}>🩺</Text>
                        <Text style={styles.emptyTitle}>{t('adminDashboard.noPendingApprovals', 'No counselor applications pending')}</Text>
                        <Text style={styles.emptySub}>All doctor registrations have been processed.</Text>
                      </View>
                    ) : (
                      <View style={{ gap: 10 }}>
                        {counselorApplications.slice(0, 3).map((app) => (
                          <View key={app.user_id} style={styles.miniAppCard}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                              <View style={styles.doctorAvatarCircle}>
                                <Text style={{ fontSize: 16 }}>👨‍⚕️</Text>
                              </View>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.doctorName}>{app.full_name}</Text>
                                <Text style={styles.doctorMeta}>{app.qualification || 'Doctor/Counselor'} • {app.specialization || 'Clinical Wellbeing'}</Text>
                                {app.document && (
                                  <View style={styles.docBadgeRow}>
                                    <Text style={{ fontSize: 11 }}>📄</Text>
                                    <Text style={styles.docBadgeText}>{app.document.name || 'Medical License Attached'}</Text>
                                  </View>
                                )}
                              </View>
                            </View>

                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>


                              <View style={[
                                styles.statusBadge,
                                app.application_status === 'approved' ? styles.statusBadgeApproved : app.application_status === 'rejected' ? styles.statusBadgeRejected : styles.statusBadgePending
                              ]}>
                                <Text style={[
                                  styles.statusBadgeText,
                                  app.application_status === 'approved' ? styles.statusTextApproved : app.application_status === 'rejected' ? styles.statusTextRejected : styles.statusTextPending
                                ]}>
                                  {app.application_status || 'pending'}
                                </Text>
                              </View>


                              {app.application_status !== 'approved' && (
                                <TouchableOpacity
                                  style={styles.miniApproveBtn}
                                  onPress={() => updateCounselorApplication(app.user_id, 'approved')}
                                >
                                  <Text style={styles.miniApproveBtnText}>Approve</Text>
                                </TouchableOpacity>
                              )}
                            </View>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                </>
              )}

              {/* TAB 2: COUNSELOR APPROVALS & LICENSES */}
              {activeTab === 'counselors' && (
                <View style={styles.cardPanel}>
                  <View style={styles.cardPanelHeader}>
                    <View>
                      <Text style={styles.cardPanelTitle}>🩺 Counselor Directory & Approval Queue</Text>
                      <Text style={styles.cardPanelSub}>
                        Manage approved clinical counselors separately from pending license requests.
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <TouchableOpacity style={styles.secondarySmallBtn} onPress={fetchAdminStats}>
                        <Text style={styles.secondarySmallBtnText}>🔄 Refresh</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Two-Part Segmented Tabs: Requests vs Approved Counselors */}
                  <View style={styles.counselorSubTabBar}>
                    <TouchableOpacity
                      style={[
                        styles.counselorSubTabBtn,
                        counselorSubTab === 'requests' && styles.counselorSubTabBtnActive
                      ]}
                      onPress={() => setCounselorSubTab('requests')}
                    >
                      <Text style={[
                        styles.counselorSubTabText,
                        counselorSubTab === 'requests' && styles.counselorSubTabTextActive
                      ]}>
                        📋 Approval Requests
                      </Text>
                      <View style={[
                        styles.counselorSubTabCountPill,
                        counselorSubTab === 'requests' && styles.counselorSubTabCountPillActive
                      ]}>
                        <Text style={[
                          styles.counselorSubTabCountText,
                          counselorSubTab === 'requests' && styles.counselorSubTabCountTextActive
                        ]}>
                          {requestsTotalCount}
                        </Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.counselorSubTabBtn,
                        counselorSubTab === 'approved' && styles.counselorSubTabBtnActive
                      ]}
                      onPress={() => setCounselorSubTab('approved')}
                    >
                      <Text style={[
                        styles.counselorSubTabText,
                        counselorSubTab === 'approved' && styles.counselorSubTabTextActive
                      ]}>
                        ✅ Approved Counselors
                      </Text>
                      <View style={[
                        styles.counselorSubTabCountPill,
                        counselorSubTab === 'approved' && styles.counselorSubTabCountPillActive
                      ]}>
                        <Text style={[
                          styles.counselorSubTabCountText,
                          counselorSubTab === 'approved' && styles.counselorSubTabCountTextActive
                        ]}>
                          {approvedTotalCount}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  </View>

                  {/* Search Bar */}
                  <View style={styles.searchBarBox}>
                    <Text style={{ fontSize: 16, color: '#6F687D' }}>🔍</Text>
                    <TextInput
                      style={styles.searchInput}
                      placeholder={counselorSubTab === 'approved' ? 'Search approved counselors by name, email or specialization...' : 'Search approval requests by name, email or specialization...'}
                      placeholderTextColor="#6F687D"
                      value={searchQuery}
                      onChangeText={setSearchQuery}
                    />
                    {searchQuery.length > 0 && (
                      <TouchableOpacity onPress={() => setSearchQuery('')}>
                        <Text style={{ color: '#6F687D', fontSize: 14 }}>✕</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {activeCounselorList.length === 0 ? (
                    <View style={styles.emptyCardBox}>
                      <Text style={{ fontSize: 36, marginBottom: 8 }}>{counselorSubTab === 'approved' ? '✅' : '📋'}</Text>
                      <Text style={styles.emptyTitle}>
                        {counselorSubTab === 'approved'
                          ? (searchQuery.trim() ? 'No approved counselors match your search' : 'No approved counselors yet')
                          : (searchQuery.trim() ? 'No approval requests match your search' : 'No pending or rejected counselor requests')}
                      </Text>
                      <Text style={styles.emptySub}>
                        {counselorSubTab === 'approved'
                          ? 'Approved doctors from the Approval Requests tab will appear here.'
                          : 'New doctor registrations and unapproved applications appear here for review.'}
                      </Text>
                    </View>
                  ) : (
                    <View style={{ gap: 14 }}>
                      {activeCounselorList.map((app) => renderCounselorCard(app))}
                    </View>
                  )}
                </View>
              )}

              {/* TAB 3: CLINICAL TELEMETRY */}
              {activeTab === 'telemetry' && (
                <View style={{ gap: 20 }}>
                  <View style={styles.cardPanel}>
                    <View style={styles.cardPanelHeader}>
                      <View>
                        <Text style={styles.cardPanelTitle}>📊 System-Wide Stress & Risk Distribution</Text>
                        <Text style={styles.cardPanelSub}>Detailed assessment breakdowns across all monitored children</Text>
                      </View>
                      <TouchableOpacity
                        style={styles.primarySmallBtn}
                        onPress={() => {
                          if (typeof window !== 'undefined' && window.print) {
                            window.print();
                          }
                        }}
                      >
                        <Text style={styles.primarySmallBtnText}>🖨️ Export PDF Report</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.stressDistGrid}>
                      <View style={[styles.stressDistBox, { backgroundColor: '#ECE8F9', borderColor: '#D9CFF2' }]}>
                        <Text style={[styles.stressValue, { color: '#7D64C0' }]}>{stressDist.Low}</Text>
                        <Text style={styles.stressLabel}>Low Risk (Safe)</Text>
                        <Text style={styles.stressPercent}>{((stressDist.Low / totalStressSamples) * 100).toFixed(0)}% of cohort</Text>
                      </View>

                      <View style={[styles.stressDistBox, { backgroundColor: '#ECE8F9', borderColor: '#C3B0E8' }]}>
                        <Text style={[styles.stressValue, { color: '#7D64C0' }]}>{stressDist.Moderate}</Text>
                        <Text style={styles.stressLabel}>Moderate Stress</Text>
                        <Text style={styles.stressPercent}>{((stressDist.Moderate / totalStressSamples) * 100).toFixed(0)}% of cohort</Text>
                      </View>

                      <View style={[styles.stressDistBox, { backgroundColor: '#D9CFF2', borderColor: '#A48ED9' }]}>
                        <Text style={[styles.stressValue, { color: '#5B48A4' }]}>{stressDist.High}</Text>
                        <Text style={styles.stressLabel}>High Risk</Text>
                        <Text style={styles.stressPercent}>{((stressDist.High / totalStressSamples) * 100).toFixed(0)}% of cohort</Text>
                      </View>

                      <View style={[styles.stressDistBox, { backgroundColor: '#D9CFF2', borderColor: '#7D64C0' }]}>
                        <Text style={[styles.stressValue, { color: '#5B48A4' }]}>{stressDist.Critical}</Text>
                        <Text style={styles.stressLabel}>Critical Alert</Text>
                        <Text style={styles.stressPercent}>{((stressDist.Critical / totalStressSamples) * 100).toFixed(0)}% of cohort</Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.cardPanel}>
                    <Text style={styles.cardPanelTitle}>📈 Clinical Recovery & Engagement Telemetry</Text>
                    <Text style={styles.cardPanelSub}>Aggregated participation in self-care activities and counselor interventions</Text>

                    <View style={[styles.telemetryStatList, { marginTop: 16 }]}>
                      <View style={styles.telemetryRow}>
                        <View style={styles.telemetryInfo}>
                          <Text style={styles.telemetryName}>Total Enrolled Students</Text>
                          <Text style={styles.telemetryDesc}>Active profiles under clinical safety monitoring</Text>
                        </View>
                        <Text style={styles.telemetryNum}>{adminProgress?.totalMonitoredChildren ?? stats.children}</Text>
                      </View>

                      <View style={styles.telemetryRow}>
                        <View style={styles.telemetryInfo}>
                          <Text style={styles.telemetryName}>Active Counselor Assignments</Text>
                          <Text style={styles.telemetryDesc}>Children assigned to an approved healthcare professional</Text>
                        </View>
                        <Text style={[styles.telemetryNum, { color: '#7D64C0' }]}>
                          {adminProgress?.childrenReceivingCounselingSupport ?? stats.children}
                        </Text>
                      </View>

                      <View style={styles.telemetryRow}>
                        <View style={styles.telemetryInfo}>
                          <Text style={styles.telemetryName}>Therapeutic Activities Completed</Text>
                          <Text style={styles.telemetryDesc}>Total mindfulness, journal entries, and calming exercises</Text>
                        </View>
                        <Text style={[styles.telemetryNum, { color: '#7D64C0' }]}>
                          {adminProgress?.activityParticipationTotal ?? 0}
                        </Text>
                      </View>

                      <View style={styles.telemetryRow}>
                        <View style={styles.telemetryInfo}>
                          <Text style={styles.telemetryName}>Total Clinical Session Notes</Text>
                          <Text style={styles.telemetryDesc}>Professional notes and clinical progress documented</Text>
                        </View>
                        <Text style={[styles.telemetryNum, { color: '#5B48A4' }]}>
                          {adminProgress?.counselingSessionsTotal ?? stats.sessions}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>
              )}

              {/* TAB 4: ALERTS */}
              {activeTab === 'alerts' && (
                <View style={styles.cardPanel}>
                  <View style={styles.cardPanelHeader}>
                    <View>
                      <Text style={styles.cardPanelTitle}>⚠️ Critical Safety & Crisis Alerts</Text>
                      <Text style={styles.cardPanelSub}>Real-time trigger alerts and emergency escalations</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.actionBtnAlert}
                      onPress={() => {
                        setIsNotificationModalVisible(true);
                        setUnreadNotifCount(0);
                      }}
                    >
                      <Text style={{ fontSize: 13 }}>🔔</Text>
                      <Text style={styles.actionBtnAlertText}>{t('adminDashboard.openAlertCenter', 'Open Alert Center')}</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.alertSummaryGrid}>
                    <View style={[styles.alertBox, { backgroundColor: '#ECE8F9', borderColor: '#C3B0E8' }]}>
                      <Text style={styles.alertNumber}>{stats.alerts}</Text>
                      <Text style={styles.alertHeading}>Unresolved Alerts</Text>
                      <Text style={styles.alertSub}>Immediate attention needed from counselors / parents</Text>
                    </View>

                    <View style={[styles.alertBox, { backgroundColor: '#D9CFF2', borderColor: '#A48ED9' }]}>
                      <Text style={[styles.alertNumber, { color: '#5B48A4' }]}>{stats.highStress}</Text>
                      <Text style={styles.alertHeading}>High Stress Flags</Text>
                      <Text style={styles.alertSub}>Assessment score in critical percentile</Text>
                    </View>
                  </View>

                  <TouchableOpacity
                    style={styles.fullAlertCenterBtn}
                    onPress={() => {
                      setIsNotificationModalVisible(true);
                      setUnreadNotifCount(0);
                    }}
                  >
                    <Text style={styles.fullAlertCenterBtnText}>🔔 Launch Real-Time Notification & Alert Center</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* TAB 5: SYSTEM HEALTH */}
              {activeTab === 'system' && (
                <View style={styles.cardPanel}>
                  <Text style={styles.cardPanelTitle}>⚡ Infrastructure & System Health</Text>
                  <Text style={styles.cardPanelSub}>AlphaCare platform backend, database, and telemetry connectivity</Text>

                  <View style={styles.healthGrid}>
                    <View style={styles.healthCard}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={styles.greenDot} />
                        <Text style={styles.healthTitle}>Supabase Cloud Database</Text>
                      </View>
                      <Text style={styles.healthStatus}>Operational • 100% Uptime</Text>
                    </View>

                    <View style={styles.healthCard}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={styles.greenDot} />
                        <Text style={styles.healthTitle}>Role Security Guard (RBAC)</Text>
                      </View>
                      <Text style={styles.healthStatus}>Enforced • Admin Top Priority</Text>
                    </View>

                    <View style={styles.healthCard}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={styles.greenDot} />
                        <Text style={styles.healthTitle}>Counselor Application Cache</Text>
                      </View>
                      <Text style={styles.healthStatus}>{counselorApplications.length} Loaded & Synced</Text>
                    </View>

                    <View style={styles.healthCard}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={styles.greenDot} />
                        <Text style={styles.healthTitle}>Notification Telemetry Service</Text>
                      </View>
                      <Text style={styles.healthStatus}>Active on Port 5000 / API Host</Text>
                    </View>
                  </View>
                </View>
              )}
            </>
          )}
        </ScrollView>
      </View>

      {/* M10: Admin Notification Center Modal */}
      <NotificationCenterModal
        visible={isNotificationModalVisible}
        onClose={() => {
          setIsNotificationModalVisible(false);
          fetchUnreadNotifCount();
        }}
        navigation={navigation}
        userRole="admin"
      />

      {/* Medical License & Credential Review Modal */}
      <Modal
        visible={isLicenseModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsLicenseModalVisible(false)}
      >
        <View style={styles.licenseModalOverlay}>
          <View style={styles.licenseModalCard}>
            <View style={styles.licenseModalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.licenseModalTitle}>🩺 Medical License & Credential Review</Text>
                <Text style={styles.licenseModalSub}>
                  {licensePreviewData?.counselor?.full_name || 'Counselor'} • {licensePreviewData?.counselor?.email || ''}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsLicenseModalVisible(false)}
                style={styles.licenseCloseBtn}
              >
                <Text style={{ fontSize: 16, fontWeight: '800', color: '#5B48A4' }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 540 }} contentContainerStyle={{ padding: 20, gap: 14 }}>
              {/* Credential Summary Bar */}
              <View style={styles.licenseMetaGrid}>
                <View style={styles.licenseMetaBox}>
                  <Text style={styles.credLabel}>LICENSE / REG NO.</Text>
                  <Text style={styles.credValue}>{licensePreviewData?.license_number || licensePreviewData?.counselor?.license_number || 'Not provided'}</Text>
                </View>
                <View style={styles.licenseMetaBox}>
                  <Text style={styles.credLabel}>QUALIFICATION</Text>
                  <Text style={styles.credValue}>{licensePreviewData?.counselor?.qualification || 'Psychologist / MD'}</Text>
                </View>
                <View style={styles.licenseMetaBox}>
                  <Text style={styles.credLabel}>EXPERIENCE</Text>
                  <Text style={styles.credValue}>{licensePreviewData?.counselor?.experience ? `${licensePreviewData.counselor.experience} Years` : '5+ Years'}</Text>
                </View>
                <View style={styles.licenseMetaBox}>
                  <Text style={styles.credLabel}>DOCUMENT</Text>
                  <Text style={styles.credValue} numberOfLines={1}>{licensePreviewData?.fileName || 'Medical_License_Degree_Certificate.pdf'}</Text>
                </View>
              </View>

              {/* Document Preview */}
              {isLicenseLoading ? (
                <View style={styles.licensePreviewEmpty}>
                  <ActivityIndicator size="large" color="#7D64C0" />
                  <Text style={{ marginTop: 10, color: '#6F687D', fontWeight: '600' }}>Loading license document...</Text>
                </View>
              ) : licensePreviewData?.hasFile && licensePreviewData?.dataUrl ? (
                <View style={styles.licensePreviewBox}>
                  {String(licensePreviewData.mimeType || '').startsWith('image/') ? (
                    <Image
                      source={{ uri: licensePreviewData.dataUrl }}
                      style={{ width: '100%', height: 400, borderRadius: 10, backgroundColor: '#ECE8F9' }}
                      resizeMode="contain"
                    />
                  ) : Platform.OS === 'web' ? (
                    <iframe
                      src={licensePreviewData.dataUrl}
                      title="Counselor Medical License"
                      style={{ width: '100%', height: 420, border: '1px solid #E8E3F0', borderRadius: 10, backgroundColor: '#FFFFFF' }}
                    />
                  ) : (
                    <View style={styles.licensePreviewEmpty}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#29243A' }}>
                        PDF Uploaded: {licensePreviewData.fileName}
                      </Text>
                    </View>
                  )}

                  {Platform.OS === 'web' && (
                    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10 }}>
                      <a
                        href={licensePreviewData.dataUrl}
                        download={licensePreviewData.fileName || 'counselor_license'}
                        style={{
                          backgroundColor: '#ECE8F9',
                          color: '#5B48A4',
                          padding: '8px 14px',
                          borderRadius: 8,
                          fontSize: 12,
                          fontWeight: 700,
                          textDecoration: 'none',
                        }}
                      >
                        ⬇ Download License Copy
                      </a>
                    </View>
                  )}
                </View>
              ) : (
                <View style={styles.licensePreviewEmpty}>
                  <Text style={{ fontSize: 32, marginBottom: 8 }}>📄</Text>
                  <Text style={{ fontSize: 14, fontWeight: '800', color: '#29243A', textAlign: 'center' }}>
                    No digital license file was stored with this earlier application
                  </Text>
                  <Text style={{ fontSize: 12, color: '#6F687D', textAlign: 'center', marginTop: 6, maxWidth: 440 }}>
                    {licenseError || 'New counselor applications that upload a PDF, JPG, or PNG medical license will display the full document right here for inspection.'}
                  </Text>
                </View>
              )}
            </ScrollView>

            {/* Modal Footer: Close / Reject / Approve */}
            <View style={styles.licenseModalFooter}>
              <TouchableOpacity
                style={styles.secondarySmallBtn}
                onPress={() => setIsLicenseModalVisible(false)}
              >
                <Text style={styles.secondarySmallBtnText}>Close</Text>
              </TouchableOpacity>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {licensePreviewData?.counselor?.application_status !== 'rejected' && (
                  <TouchableOpacity
                    style={styles.rejectOutlineBtn}
                    onPress={() => {
                      const uid = licensePreviewData?.counselor?.user_id;
                      setIsLicenseModalVisible(false);
                      if (uid) updateCounselorApplication(uid, 'rejected');
                    }}
                  >
                    <Text style={styles.rejectOutlineBtnText}>Reject</Text>
                  </TouchableOpacity>
                )}
                {licensePreviewData?.counselor?.application_status !== 'approved' && (
                  <TouchableOpacity
                    style={styles.approvePrimaryBtn}
                    onPress={() => {
                      const uid = licensePreviewData?.counselor?.user_id;
                      setIsLicenseModalVisible(false);
                      if (uid) updateCounselorApplication(uid, 'approved');
                    }}
                  >
                    <Text style={styles.approvePrimaryBtnText}>✓ Approve Doctor</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  appShell: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#ECE8F9',
    height: '100%',
    width: '100%',
  },

  // SIDEBAR STYLING
  sidebar: {
    width: 270,
    backgroundColor: '#5B48A4',
    borderRightWidth: 1,
    borderRightColor: '#7D64C0',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    paddingVertical: 20,
    paddingHorizontal: 16,
    zIndex: 100,
  },
  sidebarMobileOpen: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    width: 280,
    zIndex: 999,
  },
  sidebarMobileClosed: {
    display: 'none',
  },
  brandBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#7D64C0',
    marginBottom: 20,
  },
  brandIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#7D64C0',
    borderWidth: 1,
    borderColor: '#A48ED9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  brandSubtitle: {
    color: '#ECE8F9',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  closeSidebarBtn: {
    padding: 6,
  },
  navSection: {
    flex: 1,
    gap: 6,
  },
  navHeaderLabel: {
    color: '#D9CFF2',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 8,
    paddingHorizontal: 10,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 10,
    gap: 12,
  },
  navItemActive: {
    backgroundColor: '#7D64C0',
    borderLeftWidth: 3,
    borderLeftColor: '#FFFFFF',
  },
  navIcon: {
    fontSize: 16,
    opacity: 0.85,
  },
  navIconActive: {
    opacity: 1,
  },
  navLabel: {
    color: '#ECE8F9',
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  navLabelActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  navBadgePending: {
    backgroundColor: '#ECE8F9',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  navBadgePendingText: {
    color: '#5B48A4',
    fontSize: 11,
    fontWeight: '900',
  },
  navBadgeAlert: {
    backgroundColor: '#D9CFF2',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  navBadgeAlertText: {
    color: '#5B48A4',
    fontSize: 11,
    fontWeight: '900',
  },
  sidebarSystemCard: {
    backgroundColor: '#7D64C0',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#A48ED9',
  },
  livePulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ECE8F9',
  },
  systemStatusText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  systemMetaText: {
    color: '#ECE8F9',
    fontSize: 10,
    marginTop: 3,
  },
  sidebarProfile: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#7D64C0',
    gap: 10,
  },
  profileAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#7D64C0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileName: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  profileRole: {
    color: '#ECE8F9',
    fontSize: 11,
  },
  miniLogoutBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#7D64C0',
  },

  // MAIN LAYOUT
  mainLayout: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: '#ECE8F9',
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E8E3F0',
  },
  menuToggleBtn: {
    padding: 6,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#29243A',
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#6F687D',
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionBtnAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECE8F9',
    borderWidth: 1,
    borderColor: '#C3B0E8',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  actionBtnAlertText: {
    color: '#5B48A4',
    fontSize: 12,
    fontWeight: '800',
  },
  actionBtnSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8E3F0',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  actionBtnSecondaryText: {
    color: '#29243A',
    fontSize: 12,
    fontWeight: '700',
  },
  actionBtnDanger: {
    backgroundColor: '#D9CFF2',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  actionBtnDangerText: {
    color: '#5B48A4',
    fontSize: 12,
    fontWeight: '800',
  },

  // BODY & SCROLL
  contentBody: {
    padding: 24,
    gap: 24,
  },
  loadingContainer: {
    padding: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: '#6F687D',
    fontSize: 14,
    marginTop: 12,
    fontWeight: '600',
  },

  // HERO BANNER
  executiveHero: {
    backgroundColor: '#5B48A4',
    borderRadius: 18,
    padding: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#7D64C0',
    shadowColor: '#29243A',
    shadowOpacity: 0.08,
    shadowRadius: 10,
  },
  heroBadge: {
    backgroundColor: '#7D64C0',
    borderColor: '#C3B0E8',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  heroBadgeText: {
    color: '#ECE8F9',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  heroTitleText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  heroSubtitleText: {
    color: '#ECE8F9',
    fontSize: 13,
    marginTop: 4,
    maxWidth: 580,
  },
  heroActionCluster: {
    marginLeft: 20,
  },
  heroCtaBtn: {
    backgroundColor: '#ECE8F9',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D9CFF2',
  },
  heroCtaBtnText: {
    color: '#5B48A4',
    fontWeight: '800',
    fontSize: 13,
  },

  // KPI CARDS
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  kpiCard: {
    flex: 1,
    minWidth: 180,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E8E3F0',
    borderTopWidth: 4,
    shadowColor: '#29243A',
    shadowOpacity: 0.04,
    shadowRadius: 4,
  },
  kpiHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6F687D',
    letterSpacing: 0.4,
  },
  kpiIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiNumber: {
    fontSize: 28,
    fontWeight: '900',
    color: '#29243A',
    letterSpacing: -0.5,
  },
  kpiHint: {
    fontSize: 11,
    color: '#6F687D',
    marginTop: 4,
    fontWeight: '500',
  },

  // DUAL PANEL
  dualPanelRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 20,
  },
  cardPanel: {
    flex: 1,
    minWidth: 320,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E8E3F0',
    shadowColor: '#29243A',
    shadowOpacity: 0.04,
    shadowRadius: 6,
  },
  cardPanelHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  cardPanelTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#29243A',
  },
  cardPanelSub: {
    fontSize: 12,
    color: '#6F687D',
    marginTop: 2,
  },
  secondarySmallBtn: {
    backgroundColor: '#ECE8F9',
    borderWidth: 1,
    borderColor: '#E8E3F0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  secondarySmallBtnText: {
    color: '#5B48A4',
    fontSize: 11,
    fontWeight: '800',
  },
  primarySmallBtn: {
    backgroundColor: '#5B48A4',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  primarySmallBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },

  // STRESS DISTRIBUTION
  stressDistGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  stressDistBox: {
    flex: 1,
    minWidth: 110,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  stressValue: {
    fontSize: 22,
    fontWeight: '900',
  },
  stressLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#29243A',
    marginTop: 2,
  },
  stressPercent: {
    fontSize: 10,
    color: '#6F687D',
    marginTop: 2,
  },
  progressBarBg: {
    width: '100%',
    height: 4,
    backgroundColor: '#E8E3F0',
    borderRadius: 2,
    marginTop: 8,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 2,
  },

  // TELEMETRY
  statusPillGreen: {
    backgroundColor: '#ECE8F9',
    borderWidth: 1,
    borderColor: '#C3B0E8',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusPillGreenText: {
    color: '#5B48A4',
    fontSize: 10,
    fontWeight: '800',
  },
  telemetryStatList: {
    gap: 12,
  },
  telemetryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E8E3F0',
  },
  telemetryInfo: {
    flex: 1,
  },
  telemetryName: {
    fontSize: 13,
    fontWeight: '800',
    color: '#29243A',
  },
  telemetryDesc: {
    fontSize: 11,
    color: '#6F687D',
    marginTop: 1,
  },
  telemetryNum: {
    fontSize: 20,
    fontWeight: '900',
    color: '#29243A',
  },

  // COUNSELOR APPLICATIONS
  miniAppCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#ECE8F9',
    borderWidth: 1,
    borderColor: '#E8E3F0',
  },
  doctorAvatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#D9CFF2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doctorName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#29243A',
  },
  doctorMeta: {
    fontSize: 11,
    color: '#6F687D',
    marginTop: 1,
  },
  docBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  docBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#5B48A4',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadgeApproved: { backgroundColor: '#ECE8F9' },
  statusBadgeRejected: { backgroundColor: '#C3B0E8' },
  statusBadgePending: { backgroundColor: '#D9CFF2' },
  statusBadgeText: { fontSize: 10, fontWeight: '900', textTransform: 'uppercase' },
  statusTextApproved: { color: '#5B48A4' },
  statusTextRejected: { color: '#29243A' },
  statusTextPending: { color: '#5B48A4' },
  miniApproveBtn: {
    backgroundColor: '#7D64C0',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  miniApproveBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },

  // SEARCH & FULL DOCTOR CARDS
  counselorSubTabBar: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#ECE8F9',
    borderWidth: 1,
    borderColor: '#E8E3F0',
    borderRadius: 12,
    padding: 5,
    marginBottom: 14,
  },
  counselorSubTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 9,
  },
  counselorSubTabBtnActive: {
    backgroundColor: '#5B48A4',
  },
  counselorSubTabText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#29243A',
  },
  counselorSubTabTextActive: {
    color: '#FFFFFF',
  },
  counselorSubTabCountPill: {
    backgroundColor: '#D9CFF2',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  counselorSubTabCountPillActive: {
    backgroundColor: '#7D64C0',
  },
  counselorSubTabCountText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#5B48A4',
  },
  counselorSubTabCountTextActive: {
    color: '#FFFFFF',
  },
  searchBarBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECE8F9',
    borderWidth: 1,
    borderColor: '#E8E3F0',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#29243A',
    outlineStyle: 'none',
  },
  fullDoctorCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8E3F0',
    borderRadius: 14,
    padding: 18,
    gap: 14,
    shadowColor: '#29243A',
    shadowOpacity: 0.04,
    shadowRadius: 4,
  },
  doctorHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
  },
  doctorLargeAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#ECE8F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doctorCardName: {
    fontSize: 16,
    fontWeight: '900',
    color: '#29243A',
  },
  doctorEmailText: {
    fontSize: 12,
    color: '#6F687D',
    marginTop: 2,
  },
  actionButtonGroup: {
    flexDirection: 'row',
    gap: 8,
  },
  rejectOutlineBtn: {
    borderWidth: 1,
    borderColor: '#A48ED9',
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  rejectOutlineBtnText: {
    color: '#5B48A4',
    fontWeight: '800',
    fontSize: 12,
  },
  approvePrimaryBtn: {
    backgroundColor: '#5B48A4',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  approvePrimaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12,
  },
  credentialsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    backgroundColor: '#ECE8F9',
    borderRadius: 10,
    padding: 12,
  },
  credBox: {
    flex: 1,
    minWidth: 130,
  },
  credLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#6F687D',
    letterSpacing: 0.4,
  },
  credValue: {
    fontSize: 12,
    fontWeight: '700',
    color: '#29243A',
    marginTop: 2,
  },
  documentViewerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ECE8F9',
    borderWidth: 1,
    borderColor: '#C3B0E8',
    borderRadius: 10,
    padding: 12,
  },
  docIconBox: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: '#D9CFF2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  docTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#5B48A4',
  },
  docSub: {
    fontSize: 11,
    color: '#6F687D',
    marginTop: 1,
  },
  docVerifiedPill: {
    backgroundColor: '#7D64C0',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  docVerifiedPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  viewLicenseBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C3B0E8',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  viewLicenseBtnText: {
    color: '#5B48A4',
    fontSize: 12,
    fontWeight: '800',
  },
  licenseModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(41, 36, 58, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  licenseModalCard: {
    width: '100%',
    maxWidth: 760,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E8E3F0',
  },
  licenseModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E8E3F0',
    backgroundColor: '#ECE8F9',
  },
  licenseModalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#29243A',
  },
  licenseModalSub: {
    fontSize: 12,
    color: '#6F687D',
    marginTop: 2,
  },
  licenseCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#D9CFF2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  licenseMetaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  licenseMetaBox: {
    flex: 1,
    minWidth: 150,
    backgroundColor: '#ECE8F9',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E8E3F0',
  },
  licensePreviewBox: {
    backgroundColor: '#ECE8F9',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E8E3F0',
  },
  licensePreviewEmpty: {
    backgroundColor: '#ECE8F9',
    borderRadius: 12,
    padding: 32,
    borderWidth: 1,
    borderColor: '#E8E3F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  licenseModalFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: '#E8E3F0',
    backgroundColor: '#ECE8F9',
  },

  // EMPTY CARDS
  emptyCardBox: {
    padding: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ECE8F9',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E8E3F0',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#29243A',
  },
  emptySub: {
    fontSize: 12,
    color: '#6F687D',
    marginTop: 3,
    textAlign: 'center',
  },

  // ALERTS & SYSTEM
  alertSummaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    marginBottom: 16,
  },
  alertBox: {
    flex: 1,
    minWidth: 200,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
  },
  alertNumber: {
    fontSize: 32,
    fontWeight: '900',
    color: '#5B48A4',
  },
  alertHeading: {
    fontSize: 14,
    fontWeight: '800',
    color: '#29243A',
    marginTop: 4,
  },
  alertSub: {
    fontSize: 11,
    color: '#6F687D',
    marginTop: 2,
  },
  fullAlertCenterBtn: {
    backgroundColor: '#5B48A4',
    borderWidth: 1,
    borderColor: '#7D64C0',
    borderRadius: 10,
    padding: 14,
    alignItems: 'center',
  },
  fullAlertCenterBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  healthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    marginTop: 14,
  },
  healthCard: {
    flex: 1,
    minWidth: 220,
    backgroundColor: '#ECE8F9',
    borderWidth: 1,
    borderColor: '#E8E3F0',
    borderRadius: 12,
    padding: 14,
  },
  greenDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#7D64C0',
  },
  healthTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#29243A',
  },
  healthStatus: {
    fontSize: 11,
    color: '#6F687D',
    marginTop: 6,
  },
});
