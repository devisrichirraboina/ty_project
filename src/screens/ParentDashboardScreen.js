import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
  Alert,
  Modal,
  TextInput,
  useWindowDimensions
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../services/supabaseClient';
import { BarChart } from '../components/charts/BarChart';
import { TrendLine } from '../components/charts/TrendLine';
import { NotificationCenterModal } from '../components/NotificationCenterModal';
import { ConsentPrivacyModal } from '../components/ConsentPrivacyModal';
import { LanguageDropdown } from '../components/LanguageDropdown';
import { CalendarPicker } from '../components/CalendarPicker';
import { useTranslation } from 'react-i18next';
import { getApiHost } from '../services/apiConfig';
import { enforceScreenRole, clearUserAuthSession, getOrMigrateUserStorage, setUserStorage } from '../services/authGuard';

export const ParentDashboardScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 950;

  // Active Navigation Tab
  // 'overview' | 'children' | 'mood_trends' | 'safety_reports' | 'appointments' | 'recommendations'
  const [activeTab, setActiveTab] = useState('overview');

  const [currentUser, setCurrentUser] = useState(null);
  const [parentDisplayName, setParentDisplayName] = useState('');
  const [children, setChildren] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [safetyReports, setSafetyReports] = useState([]);
  const [sharedWellnessReports, setSharedWellnessReports] = useState([]);
  const fetchPendingConsents = async () => {
    try {
      setIsLoadingConsents(true);
      const token = await getAuthToken();
      if (!token) return;
      const apiHost = getApiHost();
      const res = await fetch(`${apiHost}/api/consent/parent/pending`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
      if (res.ok) {
        const json = await res.json();
        setPendingConsents(json.requests || []);
      }
    } catch (e) {
      console.warn('fetchPendingConsents note:', e);
    } finally {
      setIsLoadingConsents(false);
    }
  };

  const [isLoading, setIsLoading] = useState(true);

  // Search & Filter in Children tab
  const [searchQuery, setSearchQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState('ALL');

  // M11 Consent & Privacy State
  const [isConsentModalVisible, setIsConsentModalVisible] = useState(false);
  const [selectedChildForConsent, setSelectedChildForConsent] = useState(null);
  const [pendingConsents, setPendingConsents] = useState([]);
  const [isLoadingConsents, setIsLoadingConsents] = useState(false);
  const [consentActionError, setConsentActionError] = useState('');
  const [consentActionSuccess, setConsentActionSuccess] = useState('');
  const [consentVerificationCode, setConsentVerificationCode] = useState('');
  const [selectedPendingConsent, setSelectedPendingConsent] = useState(null);
  const [consentCheckA, setConsentCheckA] = useState(false);
  const [consentCheckB, setConsentCheckB] = useState(false);
  const [isSubmittingConsentAction, setIsSubmittingConsentAction] = useState(false);

  // M10 Notification Center State
  const [isNotificationModalVisible, setIsNotificationModalVisible] = useState(false);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);

  // Appointment Modal
  const [isAptModalVisible, setIsAptModalVisible] = useState(false);
  const [selectedChildForApt, setSelectedChildForApt] = useState(null);
  const [aptDate, setAptDate] = useState(new Date(Date.now() + 86400000).toISOString().split('T')[0]);
  const [aptTime, setAptTime] = useState('10:00 AM');
  const [aptNotes, setAptNotes] = useState('');
  const [isSubmittingApt, setIsSubmittingApt] = useState(false);
  const [approvedCounselors, setApprovedCounselors] = useState([]);
  const [selectedCounselorForApt, setSelectedCounselorForApt] = useState(null);
  const [showAptDatePicker, setShowAptDatePicker] = useState(false);
  const [aptAvailability, setAptAvailability] = useState({
    loading: false,
    is_off: false,
    free_slots: ['09:00 AM', '10:00 AM', '11:00 AM', '02:00 PM', '03:00 PM', '04:00 PM'],
    open_slots: ['09:00 AM', '10:00 AM', '11:00 AM', '02:00 PM', '03:00 PM', '04:00 PM'],
    booked_slots: [],
    has_custom_override: false,
    counselorName: '',
  });
  const [showIncidentDatePicker, setShowIncidentDatePicker] = useState(false);

  // Feature 1: Bullying & Safety Reporting Modal
  const [isSafetyModalVisible, setIsSafetyModalVisible] = useState(false);
  const [selectedChildForSafety, setSelectedChildForSafety] = useState(null);
  const [incidentDate, setIncidentDate] = useState(new Date().toISOString().split('T')[0]);
  const [incidentType, setIncidentType] = useState('Bullying Incident');
  const [incidentDescription, setIncidentDescription] = useState('');
  const [incidentLocation, setIncidentLocation] = useState('');
  const [isSubmittingSafety, setIsSubmittingSafety] = useState(false);
  const [safetySubmitSuccess, setSafetySubmitSuccess] = useState(false);

  // Feature 2: Child Credentials Management Modal
  const [isCredsModalVisible, setIsCredsModalVisible] = useState(false);
  const [selectedChildForCreds, setSelectedChildForCreds] = useState(null);
  const [newChildPassword, setNewChildPassword] = useState('');
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  // Feature 3: Wellness Progress & Routine Detail Modal
  const [isWellnessModalVisible, setIsWellnessModalVisible] = useState(false);
  const [selectedChildForWellness, setSelectedChildForWellness] = useState(null);
  const [childRecoveryProgress, setChildRecoveryProgress] = useState(null);
  const [isLoadingRecovery, setIsLoadingRecovery] = useState(false);

  // Feature 4: Add / Link Child Profile & Credentials Modal
  const [isAddChildModalVisible, setIsAddChildModalVisible] = useState(false);
  const [addChildTab, setAddChildTab] = useState('link'); // 'link' | 'register'
  const [linkForm, setLinkForm] = useState({
    identifier: '',
    password: '',
    relationship: 'Daughter'
  });
  const [isLinkingChild, setIsLinkingChild] = useState(false);
  const [linkError, setLinkError] = useState('');
  const [linkSuccess, setLinkSuccess] = useState('');
  const [addChildStep, setAddChildStep] = useState(1); // 1: Details, 2: Login, 3: Consent, 4: Success
  const [isDobPickerVisible, setIsDobPickerVisible] = useState(false);
  const [isCheckingUsername, setIsCheckingUsername] = useState(false);
  const [usernameAvailability, setUsernameAvailability] = useState(null);
  const [createdChildCard, setCreatedChildCard] = useState(null);
  const [selectedChildForDeactivate, setSelectedChildForDeactivate] = useState(null);
  const [isDeactivateModalVisible, setIsDeactivateModalVisible] = useState(false);
  const [deactivateConfirmName, setDeactivateConfirmName] = useState('');
  const [isDeactivating, setIsDeactivating] = useState(false);
  const [deactivateError, setDeactivateError] = useState('');
  const [childForm, setChildForm] = useState({
    name: '',
    dob: '',
    age: null,
    grade: '8th Grade',
    language: 'en',
    gender: 'Prefer not to say',
    username: '',
    password: '',
    relationship: 'Daughter',
    consentGuardian: false,
    consentData: false,
    consentDigest: false
  });
  const [isCreatingChild, setIsCreatingChild] = useState(false);
  const [createChildError, setCreateChildError] = useState('');
  const [createChildSuccess, setCreateChildSuccess] = useState('');

  const showFeedbackAlert = (title, msg) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.alert) {
      window.alert(`${title}\n\n${msg}`);
    } else {
      Alert.alert(title, msg);
    }
  };

  // Feature 5: Report & Analytics PDF View Modal (M8)
  const [isReportModalVisible, setIsReportModalVisible] = useState(false);
  const [selectedChildForReport, setSelectedChildForReport] = useState(null);
  const [parentReportPeriod, setParentReportPeriod] = useState('weekly');

  // M12 — Subscription & Payment Module State
  const [currentSubscription, setCurrentSubscription] = useState({ plan_id: 'plan_free', status: 'active' });
  const [paymentHistory, setPaymentHistory] = useState([]);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [isCancellingSubscription, setIsCancellingSubscription] = useState(false);
  const [sandboxCheckoutOrder, setSandboxCheckoutOrder] = useState(null);
  const [sandboxPayMethod, setSandboxPayMethod] = useState('upi');
  const [isPaymentSuccessModalVisible, setIsPaymentSuccessModalVisible] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);

  useEffect(() => {
    const initScreen = async () => {
      const isAllowed = await enforceScreenRole(navigation, ['parent', 'admin']);
      if (!isAllowed) return;
      fetchDashboardData();
      fetchUnreadNotifs();
      fetchPaymentData();
    };
    initScreen();
  }, []);

  const decodeParentJwt = (jwtToken) => {
    try {
      const parts = String(jwtToken || '').split('.');
      if (parts.length !== 3 || typeof atob !== 'function') return null;
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(escape(atob(b64))));
    } catch (e) {
      return null;
    }
  };

  const readParentStorageKey = async (key) => {
    let val = await AsyncStorage.getItem(key).catch(() => null);
    if (!val && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      val = window.localStorage.getItem(key);
    }
    return val || '';
  };

  const getAuthToken = async () => {
    const parentToken = await readParentStorageKey('@alphacare_auth_token_parent');
    if (parentToken) return parentToken;

    const sharedToken = await readParentStorageKey('@alphacare_auth_token');
    if (sharedToken) {
      const payload = decodeParentJwt(sharedToken);
      const tokRole = String(payload?.role || '').toLowerCase().trim();
      if (tokRole === 'parent' || tokRole === 'admin') {
        return sharedToken;
      }
    }

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const sbRole = String(session?.user?.app_metadata?.role || session?.user?.user_metadata?.role || '').toLowerCase();
      if (session?.access_token && (sbRole === 'parent' || sbRole === 'admin' || !sbRole)) {
        return session.access_token;
      }
    } catch (e) { }
    return '';
  };

  const fetchPaymentData = async () => {
    try {
      const token = await getAuthToken();
      if (!token) return;
      const apiHost = getApiHost();

      const [subRes, histRes] = await Promise.all([
        fetch(`${apiHost}/api/payments/subscription`, {
          headers: { 'Authorization': `Bearer ${token}` }
        }),
        fetch(`${apiHost}/api/payments/history`, {
          headers: { 'Authorization': `Bearer ${token}` }
        })
      ]);

      if (subRes.ok) {
        const subData = await subRes.json();
        if (subData.subscription) setCurrentSubscription(subData.subscription);
      }
      if (histRes.ok) {
        const histData = await histRes.json();
        if (Array.isArray(histData.history)) setPaymentHistory(histData.history);
      }
    } catch (e) {
      console.log('Payment data fetch notice:', e.message);
    }
  };

  const handleUpgradeToPremium = async () => {
    setIsProcessingPayment(true);
    try {
      const token = await getAuthToken();
      const apiHost = getApiHost();

      const orderRes = await fetch(`${apiHost}/api/payments/create-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token || ''}`
        },
        body: JSON.stringify({ planId: 'plan_premium' })
      });

      const orderData = await orderRes.json().catch(() => null);
      if (!orderRes.ok || !orderData?.orderId) {
        throw new Error(orderData?.error || 'Could not initiate payment order.');
      }

      // Check if real live Razorpay keys are configured; otherwise open in-app Sandbox Test Checkout
      const isMockKey = orderData.isMockOrder || !orderData.keyId || String(orderData.keyId).includes('mock');
      if (!isMockKey && Platform.OS === 'web' && typeof window !== 'undefined') {
        const loadRazorpayScript = () => new Promise((resolve) => {
          if (window.Razorpay) return resolve(true);
          const script = document.createElement('script');
          script.src = 'https://checkout.razorpay.com/v1/checkout.js';
          script.onload = () => resolve(true);
          script.onerror = () => resolve(false);
          document.body.appendChild(script);
        });

        const loaded = await loadRazorpayScript();
        if (loaded && window.Razorpay) {
          const options = {
            key: orderData.keyId,
            amount: orderData.amount,
            currency: orderData.currency || 'INR',
            name: 'AlphaCare Child Wellbeing',
            description: orderData.planName || 'Family Premium Plan',
            order_id: orderData.orderId,
            handler: async function (response) {
              await verifyAndActivatePayment(response, orderData.planId);
            },
            prefill: {
              name: parentDisplayName || currentUser?.name || 'Parent',
              email: currentUser?.email || ''
            },
            theme: { color: '#7C3AED' }
          };
          const rzp = new window.Razorpay(options);
          rzp.on('payment.failed', function (err) {
            showFeedbackAlert(t('payment.failed', 'Payment failed'), err.error?.description || 'Payment was not completed.');
            setIsProcessingPayment(false);
          });
          rzp.open();
          return;
        }
      }

      // Open interactive Sandbox Test Checkout Modal instead of failing external Razorpay iframe with a mock key
      setSandboxCheckoutOrder(orderData);
      setIsProcessingPayment(false);

    } catch (err) {
      showFeedbackAlert(t('common.error', 'Error'), err.message || 'Payment initiation failed.');
      setIsProcessingPayment(false);
    }
  };

  const handleConfirmSandboxPayment = async () => {
    if (!sandboxCheckoutOrder) return;
    const activeOrder = sandboxCheckoutOrder;
    setIsProcessingPayment(true);
    setSandboxCheckoutOrder(null);
    const mockPaymentId = `pay_test_${Date.now()}`;
    const mockSignature = `mock_sig_${Date.now()}`;
    await verifyAndActivatePayment({
      razorpay_order_id: activeOrder.orderId,
      razorpay_payment_id: mockPaymentId,
      razorpay_signature: mockSignature,
      method: sandboxPayMethod,
    }, activeOrder.planId);
  };

  const verifyAndActivatePayment = async (paymentDetails, planId) => {
    try {
      const token = await getAuthToken();
      const apiHost = getApiHost();

      const verifyRes = await fetch(`${apiHost}/api/payments/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token || ''}`
        },
        body: JSON.stringify({
          ...paymentDetails,
          planId: planId || 'plan_premium'
        })
      });

      const verifyData = await verifyRes.json().catch(() => null);
      if (verifyRes.ok && verifyData?.success) {
        if (verifyData.subscription) {
          setCurrentSubscription(verifyData.subscription);
        }
        await fetchPaymentData();
        showFeedbackAlert(t('common.success', 'Success'), t('payment.success', 'Payment successful! Your Family Premium plan is now active.'));
      } else {
        throw new Error(verifyData?.error || 'Signature verification failed.');
      }
    } catch (err) {
      showFeedbackAlert(t('common.error', 'Error'), err.message || 'Payment verification failed.');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const performCancelSubscription = async () => {
    setIsCancellingSubscription(true);
    try {
      const token = await getAuthToken();
      const apiHost = getApiHost();

      const res = await fetch(`${apiHost}/api/payments/cancel`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token || ''}`,
          'Content-Type': 'application/json'
        }
      });
      if (res.ok) {
        showFeedbackAlert(t('common.success', 'Success'), t('payment.cancelSuccess', 'Subscription cancelled successfully.'));
        await fetchPaymentData();
      } else {
        showFeedbackAlert(t('common.error', 'Error'), 'Failed to cancel subscription.');
      }
    } catch (e) {
      showFeedbackAlert(t('common.error', 'Error'), 'Failed to cancel subscription.');
    } finally {
      setIsCancellingSubscription(false);
    }
  };

  const handleCancelSubscription = async () => {
    const confirmMsg = t('payment.cancelConfirm', 'Are you sure you want to cancel your Premium subscription?');
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.confirm) {
      if (window.confirm(confirmMsg)) {
        await performCancelSubscription();
      }
      return;
    }
    Alert.alert(
      t('payment.cancelSubscription', 'Cancel Subscription'),
      confirmMsg,
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('common.confirm', 'Confirm'),
          style: 'destructive',
          onPress: performCancelSubscription
        }
      ]
    );
  };

  const fetchUnreadNotifs = async () => {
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
      console.log('Parent unread count note:', e.message);
    }
  };

  const fetchDashboardData = async () => {
    setIsLoading(true);
    try {
      let localToken = await getAuthToken();
      const parentJwt = localToken ? decodeParentJwt(localToken) : null;
      let storedEmail =
        (await readParentStorageKey('@alphacare_parent_email')) ||
        parentJwt?.email ||
        (await readParentStorageKey('@alphacare_last_registered_email_parent'));
      let storedName =
        (await readParentStorageKey('@alphacare_parent_name')) ||
        parentJwt?.name ||
        '';
      if (!storedName) {
        const sharedTok = await readParentStorageKey('@alphacare_auth_token');
        const sharedPayload = sharedTok ? decodeParentJwt(sharedTok) : null;
        if (!sharedPayload?.role || sharedPayload.role === 'parent' || sharedPayload.role === 'admin') {
          storedName = (await readParentStorageKey('@alphacare_active_user_name')) || (await readParentStorageKey('@alphacare_user_full_name'));
          if (!storedEmail) storedEmail = await readParentStorageKey('@alphacare_active_user_email');
        }
      }

      let user = null;
      if (parentJwt?.sub) {
        user = {
          id: parentJwt.sub,
          email: storedEmail || parentJwt.email || '',
          user_metadata: { role: parentJwt.role || 'parent', name: storedName || parentJwt.name || 'Parent' }
        };
      } else if (!localToken) {
        try {
          const { data } = await supabase.auth.getUser();
          user = data?.user;
        } catch (e) { }
      }

      let resolvedParentName = storedName || user?.user_metadata?.name || user?.user_metadata?.full_name || '';

      if (!user) {
        user = {
          id: localToken ? 'local_parent' : '',
          email: storedEmail || '',
          user_metadata: { role: 'parent', name: resolvedParentName || 'Parent' }
        };
      }

      if (user?.id && (!resolvedParentName || resolvedParentName.toLowerCase() === 'parent guardian')) {
        try {
          const { data: pProfile } = await supabase
            .from('parent_profiles')
            .select('full_name')
            .eq('user_id', user.id)
            .single();
          if (pProfile?.full_name) {
            resolvedParentName = pProfile.full_name;
          }
        } catch (pErr) { }
      }

      const effectiveParentEmail = (user.email || storedEmail || '').toLowerCase();
      if (!resolvedParentName || resolvedParentName.toLowerCase() === 'parent guardian' || resolvedParentName.toLowerCase() === 'parent user') {
        if (effectiveParentEmail) {
          const namePart = effectiveParentEmail.split('@')[0].replace(/[._0-9-]/g, ' ').trim();
          resolvedParentName = namePart ? namePart.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : 'Parent';
        } else {
          resolvedParentName = 'Parent';
        }
      }

      setParentDisplayName(resolvedParentName);
      if (resolvedParentName && Platform.OS === 'web' && typeof window !== 'undefined') {
        window.__ALPHACARE_ACTIVE_PORTAL_USER__ = { role: 'parent', name: resolvedParentName };
        window.dispatchEvent(new CustomEvent('alphacare_active_user_changed', { detail: { role: 'parent', name: resolvedParentName } }));
      }
      setCurrentUser({
        ...user,
        name: resolvedParentName,
        user_metadata: { ...(user.user_metadata || {}), name: resolvedParentName }
      });

      // Fetch linked children from Supabase (skip when running on local JWT session)
      let childProfilesList = [];
      if (!localToken) {
        try {
          if (user?.id) {
            const { data: profiles } = await supabase
              .from('child_profiles')
              .select('*')
              .eq('parent_id', user.id);
            if (profiles && profiles.length > 0) {
              childProfilesList = [...profiles];
            }
          }
        } catch (profileErr) {
          console.warn('Child profile fetch warning:', profileErr);
        }
      }

      // Fetch linked children from Backend User Store
      try {
        const apiHost = getApiHost();
        const authToken = localToken || await getAuthToken();
        const res = await fetch(`${apiHost}/api/parent/children?email=${encodeURIComponent(user.email || '')}`, {
          headers: authToken ? { 'Authorization': `Bearer ${authToken}` } : {}
        });
        if (res.ok) {
          const bData = await res.json();
          if (bData.success) {
            if (bData.parent?.name && bData.parent.name !== 'Parent User' && bData.parent.name !== 'Parent Guardian') {
              resolvedParentName = bData.parent.name;
              setParentDisplayName(resolvedParentName);
            }
            if (Array.isArray(bData.children)) {
              bData.children.forEach(bc => {
                const matchIdx = childProfilesList.findIndex(c =>
                  c.user_id === bc.id ||
                  (bc.email && c.email === bc.email) ||
                  (c.name && bc.name && c.name.toLowerCase() === bc.name.toLowerCase())
                );
                if (matchIdx === -1) {
                  childProfilesList.push({
                    user_id: bc.id,
                    name: bc.name,
                    email: bc.email,
                    age: bc.age || 14,
                    grade: bc.grade || '9th Grade',
                    relationship: bc.relationship || 'Daughter',
                    created_at: bc.linked_at || new Date().toISOString()
                  });
                } else {
                  if (!childProfilesList[matchIdx].name || childProfilesList[matchIdx].name === 'Child') {
                    childProfilesList[matchIdx].name = bc.name;
                  }
                  childProfilesList[matchIdx].email = bc.email || childProfilesList[matchIdx].email;
                  childProfilesList[matchIdx].relationship = bc.relationship || childProfilesList[matchIdx].relationship;
                }
              });
            }
          }
        }
      } catch (bErr) {
        console.log('Backend parent children fetch note:', bErr.message);
      }

      // Merge locally saved profiles ONLY for this specific authenticated parent
      try {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.removeItem('@alphacare_saved_profiles_list');
        }
        await AsyncStorage.removeItem('@alphacare_saved_profiles_list');

        const parentStorageKey = `@alphacare_parent_linked_${(user.email || 'guest').toLowerCase()}`;
        let savedList = await AsyncStorage.getItem(parentStorageKey);
        if (!savedList && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          savedList = window.localStorage.getItem(parentStorageKey);
        }
        if (savedList) {
          const parsedList = JSON.parse(savedList);
          if (Array.isArray(parsedList)) {
            parsedList.forEach(p => {
              if (p?.name && !childProfilesList.some(c => c.name === p.name || (p.user_id && c.user_id === p.user_id) || (p.email && c.email === p.email))) {
                childProfilesList.push({
                  user_id: p.user_id || `child_${Date.now()}`,
                  name: p.name,
                  email: p.email,
                  age: p.age || 14,
                  gender: p.gender || '',
                  grade: p.grade || '9th Grade',
                  relationship: p.relationship || 'Daughter',
                  created_at: p.created_at || new Date().toISOString()
                });
              }
            });
          }
        }
      } catch (lsErr) { }

      const childIds = childProfilesList.map(p => p.user_id).filter(Boolean);

      // Fetch alerts for these children (skip remote Supabase when localToken is active)
      if (!localToken && childIds.length > 0) {
        const { data: alertsData } = await supabase
          .from('alerts')
          .select('*')
          .in('child_id', childIds)
          .neq('status', 'Resolved')
          .order('created_at', { ascending: false });

        let formattedAlerts = (alertsData || []).map(alert => {
          const child = childProfilesList.find(p => p.user_id === alert.child_id);
          return { ...alert, childName: child ? child.name : 'Child' };
        });

        // Merge locally cached alerts if any
        try {
          const storedAlertsStr = await AsyncStorage.getItem('@alphacare_alerts_status');
          if (storedAlertsStr) {
            const statusMap = JSON.parse(storedAlertsStr);
            formattedAlerts = formattedAlerts.filter(a => statusMap[a.id] !== 'Resolved');
          }
        } catch (e) { }

        setAlerts(formattedAlerts);
      }

      // Fetch approved counselors + Parent Appointments across backend API and Supabase
      try {
        const apiHost = getApiHost();
        const cRes = await fetch(`${apiHost}/api/counselors/approved`).catch(() => null);
        if (cRes && cRes.ok) {
          const cJson = await cRes.json().catch(() => null);
          if (Array.isArray(cJson?.counselors)) {
            setApprovedCounselors(cJson.counselors);
            setSelectedCounselorForApt((prev) => prev || cJson.counselors[0] || null);
          }
        }
      } catch (e) { }

      try {
        let mergedApts = [];
        const authToken = localToken || await getAuthToken();
        if (authToken) {
          try {
            const aptRes = await fetch(`${getApiHost()}/api/appointments`, {
              headers: { 'Authorization': `Bearer ${authToken}` }
            });
            if (aptRes.ok) {
              const aptJson = await aptRes.json();
              if (Array.isArray(aptJson?.appointments)) {
                mergedApts = aptJson.appointments;
              }
            }
          } catch (e) { }
        }

        if (!localToken && childIds.length > 0) {
          const { data: aptsData } = await supabase
            .from('appointments')
            .select('*')
            .in('child_id', childIds)
            .order('scheduled_at', { ascending: false });

          (aptsData || []).forEach((apt) => {
            if (!mergedApts.some((m) => String(m.id) === String(apt.id))) {
              mergedApts.push(apt);
            }
          });
        }

        const formattedApts = mergedApts.map(apt => {
          const child = childProfilesList.find(p => String(p.user_id) === String(apt.child_id));
          return {
            ...apt,
            childName: apt.childName || (child ? child.name : 'Child')
          };
        });
        setAppointments(formattedApts);
      } catch (aptLoadErr) {
        console.log('Error loading parent appointments:', aptLoadErr);
      }

      // Fetch strictly authorized safety reports ONLY for linked children of this parent
      try {
        const allowedChildIds = new Set(childProfilesList.map((p) => String(p.user_id || '')).filter(Boolean));
        const allowedChildEmails = new Set(childProfilesList.map((p) => String(p.email || '').trim().toLowerCase()).filter(Boolean));
        const activeParentId = String(user?.id || '');

        const belongsToLinkedFamily = (rep) => {
          if (!rep) return false;
          // Child direct safety/bullying reports remain confidential between Child and School Counselor/Admin;
          // Parent Dashboard only displays parent-filed incident reports belonging to this parent.
          const isParentReport = String(rep.reported_by || '').toLowerCase() === 'parent';
          if (!isParentReport) return false;
          if (activeParentId && activeParentId !== 'local_parent' && String(rep.parent_id || '') === activeParentId) {
            return true;
          }
          return false;
        };

        let remoteReps = [];
        const authToken = localToken || await getAuthToken();
        if (authToken) {
          try {
            const repRes = await fetch(`${getApiHost()}/api/safety-reports`, {
              headers: { 'Authorization': `Bearer ${authToken}` }
            });
            if (repRes.ok) {
              const repJson = await repRes.json();
              if (Array.isArray(repJson.reports)) {
                remoteReps = repJson.reports.filter(belongsToLinkedFamily);
              }
            }
          } catch (e) { }
        }

        const scopedRepKey = `@alphacare_safety_reports_parent_${activeParentId || (storedEmail || 'guest').toLowerCase()}`;
        const localRepStr = await readParentStorageKey(scopedRepKey);
        const localReps = localRepStr ? JSON.parse(localRepStr) : [];
        const mergedReps = [...remoteReps];
        if (Array.isArray(localReps)) {
          localReps.filter(belongsToLinkedFamily).forEach((lr) => {
            if (!mergedReps.some((mr) => String(mr.id) === String(lr.id))) {
              mergedReps.push(lr);
            }
          });
        }
        mergedReps.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
        setSafetyReports(mergedReps);
      } catch (repErr) {
        console.log('Error reading safety reports:', repErr);
        setSafetyReports([]);
      }

      // Fetch strictly authorized shared wellness check-in reports for linked children ONLY
      const linkedWellnessReports = [];
      try {
        const allowedChildIds = new Set(childProfilesList.map((p) => String(p.user_id || '')).filter(Boolean));
        const allowedChildEmails = new Set(childProfilesList.map((p) => String(p.email || '').trim().toLowerCase()).filter(Boolean));
        const activeParentId = String(user?.id || '');
        const belongsToLinkedChild = (rep) => {
          if (!rep) return false;
          const rChildId = String(rep.childId || rep.child_id || '');
          const rChildEmail = String(rep.childEmail || rep.child_email || '').trim().toLowerCase();
          if (rChildId && allowedChildIds.has(rChildId)) return true;
          if (rChildEmail && allowedChildEmails.has(rChildEmail)) return true;
          if (activeParentId && activeParentId !== 'local_parent' && String(rep.parentId || '') === activeParentId && allowedChildIds.size > 0 && allowedChildIds.has(rChildId)) {
            return true;
          }
          return false;
        };

        const authToken = localToken || await getAuthToken();
        if (authToken) {
          try {
            const prRes = await fetch(`${getApiHost()}/api/parent-shared-reports`, {
              headers: { 'Authorization': `Bearer ${authToken}` }
            });
            if (prRes.ok) {
              const prJson = await prRes.json();
              if (Array.isArray(prJson?.reports)) {
                prJson.reports.filter(belongsToLinkedChild).forEach((r) => linkedWellnessReports.push(r));
              }
            }
          } catch (e) { }
        }

        // Also check locally cached child-scoped parent report ONLY for actually linked child IDs
        for (const cid of allowedChildIds) {
          try {
            const rawChildRep = await readParentStorageKey(`@alphacare_parent_report_${cid}`);
            if (rawChildRep) {
              const parsedRep = JSON.parse(rawChildRep);
              if (parsedRep && !linkedWellnessReports.some((r) => String(r.childId) === String(parsedRep.childId) && String(r.timestamp) === String(parsedRep.timestamp))) {
                linkedWellnessReports.push(parsedRep);
              }
            }
          } catch (e) { }
        }
        linkedWellnessReports.sort((a, b) => new Date(b.timestamp || b.created_at || 0) - new Date(a.timestamp || a.created_at || 0));
        setSharedWellnessReports(linkedWellnessReports);
      } catch (wErr) {
        setSharedWellnessReports([]);
      }

      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

      const childrenWithData = await Promise.all(childProfilesList.map(async (child) => {
        let stressData = null;
        let moodData = null;
        let journalData = null;
        let recordedRecs = [];

        if (!localToken) {
        try {
          // 1. Fetch latest real stress assessment
          const { data: sData } = await supabase
            .from('stress_assessments')
            .select('*')
            .or(`child_id.eq.${child.user_id},child_id.eq.${child.id || ''}`)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          stressData = sData;

          // 2. Fetch real mood entries from facial scans & check-ins
          const { data: mData } = await supabase
            .from('mood_entries')
            .select('mood, mood_score, created_at')
            .or(`child_id.eq.${child.user_id},child_id.eq.${child.id || ''}`)
            .gte('created_at', sevenDaysAgo.toISOString())
            .order('created_at', { ascending: true });
          moodData = mData;

          // 3. Fetch real journal entries
          const { data: jData } = await supabase
            .from('journal_entries')
            .select('id, title, content, sentiment_score, created_at')
            .or(`child_id.eq.${child.user_id},child_id.eq.${child.id || ''}`)
            .order('created_at', { ascending: false })
            .limit(5);
          journalData = jData;

          // 4. Fetch recommendations
          const { data: rData } = await supabase
            .from('recommendations')
            .select('*')
            .or(`child_id.eq.${child.user_id},child_id.eq.${child.id || ''}`)
            .order('created_at', { ascending: false })
            .limit(4);
          recordedRecs = rData || [];
        } catch (fetchErr) {
          console.warn('Child detail query note:', fetchErr);
        }
        }

        // Format real mood history from actual scans
        let moodHistory = [];
        if (moodData && moodData.length > 0) {
          moodHistory = moodData.map(entry => {
            const date = new Date(entry.created_at);
            const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
            let emoji = '😐';
            if (entry.mood === 'Happy') emoji = '😊';
            else if (entry.mood === 'Calm') emoji = '😌';
            else if (entry.mood === 'Sad') emoji = '😢';
            else if (entry.mood === 'Angry') emoji = '😠';
            else if (entry.mood === 'Anxious') emoji = '😰';
            return { label: days[date.getDay()], value: entry.mood_score || 3, topLabel: emoji };
          });
        }

        // Real Journal Sentiment Evaluation
        let trend = 'stable';
        let trendText = 'No Journal Check-ins Yet';
        if (journalData && journalData.length >= 2) {
          const curr = journalData[0].sentiment_score || 0;
          const prev = journalData[1].sentiment_score || 0;
          if (curr > prev + 0.2) { trend = 'improving'; trendText = 'Improving Sentiments'; }
          else if (curr < prev - 0.2) { trend = 'declining'; trendText = 'Declining Sentiments'; }
          else { trend = 'stable'; trendText = 'Stable Emotionally'; }
        } else if (journalData && journalData.length === 1) {
          trendText = '1 Journal Entry Recorded';
        }

        // Real Activity Logs
        let recordedActivities = [];
        try {
          const { data: actLogs } = await supabase
            .from('wellness_activity_logs')
            .select('*')
            .or(`child_id.eq.${child.user_id},child_id.eq.${child.id || ''}`)
            .order('created_at', { ascending: false })
            .limit(5);
          if (actLogs && actLogs.length > 0) {
            recordedActivities = actLogs.map(a => ({
              id: a.id,
              type: a.activity_name || a.activity_type || 'Mindfulness Exercise',
              category: a.category || 'Mindfulness',
              icon: '🌿',
              date: a.created_at || new Date().toISOString(),
              status: 'Completed',
              detail: a.duration_seconds ? `${Math.round(a.duration_seconds / 60)} minutes session` : 'Session completed'
            }));
          }
        } catch (actErr) { }

        // Fetch assigned counselor from database
        let assignedCounselor = null;

        try {
          const { data: assignData } = await supabase
            .from('counselor_child_assignments')
            .select('counselor_id, counselor_profiles(full_name, qualification, specialization)')
            .or(`child_id.eq.${child.user_id},child_id.eq.${child.id || ''}`)
            .eq('status', 'active')
            .maybeSingle();

          let cId = assignData?.counselor_id;
          if (cId) {
            const { data: cProf } = await supabase
              .from('counselor_profiles')
              .select('user_id, full_name, qualification, specialization')
              .eq('user_id', cId)
              .maybeSingle();
            if (cProf) assignedCounselor = cProf;
          }
        } catch (cErr) { }

        // Fetch unified live child summary from backend (real latest stress_assessments, 7-day moods, & assigned counselor)
        let liveBackendSummary = null;
        try {
          const liveAuthToken = localToken || await getAuthToken();
          const cTargetId = child.user_id || child.id;
          if (liveAuthToken && cTargetId) {
            const liveRes = await fetch(`${getApiHost()}/api/parent/child-live-summary/${encodeURIComponent(cTargetId)}`, {
              headers: { 'Authorization': `Bearer ${liveAuthToken}` }
            });
            if (liveRes.ok) {
              const liveJson = await liveRes.json().catch(() => null);
              if (liveJson?.success) liveBackendSummary = liveJson;
            }
          }
        } catch (liveErr) {
          console.log('Child live summary note:', liveErr.message);
        }

        // Attach real linked-child shared wellness report ONLY if newer than live assessment
        const childSharedReports = linkedWellnessReports.filter(
          (r) =>
            String(r.childId || '') === String(child.user_id) ||
            (child.email && r.childEmail && String(r.childEmail).toLowerCase() === String(child.email).toLowerCase())
        );
        const childSharedReport = childSharedReports[0] || null;
        let mergedAssessment = stressData;

        if (liveBackendSummary?.latestAssessment) {
          const liveTime = new Date(liveBackendSummary.latestAssessment.created_at || 0).getTime();
          const curTime = mergedAssessment ? new Date(mergedAssessment.created_at || 0).getTime() : 0;
          if (!mergedAssessment || liveTime >= curTime) {
            mergedAssessment = liveBackendSummary.latestAssessment;
          }
        }

        if (childSharedReport) {
          const repTime = new Date(childSharedReport.timestamp || childSharedReport.created_at || 0).getTime();
          const dbTime = mergedAssessment ? new Date(mergedAssessment.created_at || 0).getTime() : 0;
          if (!mergedAssessment || repTime > dbTime) {
            mergedAssessment = {
              stress_level: childSharedReport.riskLevel || 'Moderate',
              final_stress_score: childSharedReport.score ?? null,
              dominant_mood: childSharedReport.dominantMood || '',
              situationDiagnosis: childSharedReport.situationDiagnosis || '',
              rootTriggers: childSharedReport.rootTriggers || [],
              strengths: childSharedReport.strengths || [],
              actionPlan: childSharedReport.actionPlan || [],
              source: 'parent_shared',
              created_at: childSharedReport.timestamp || childSharedReport.created_at || new Date().toISOString()
            };
          }
        }

        if (Array.isArray(liveBackendSummary?.moodHistory) && liveBackendSummary.moodHistory.length > 0 && liveBackendSummary.moodHistory.length >= moodHistory.length) {
          moodHistory = liveBackendSummary.moodHistory;
        }
        if (!assignedCounselor && liveBackendSummary?.assignedCounselor) {
          assignedCounselor = liveBackendSummary.assignedCounselor;
        }

        // Derive emotional trend from live backend summary when available
        let trendSubtitle = liveBackendSummary?.journalTrend?.subtitle || 'Awaiting student check-in';
        if (liveBackendSummary?.journalTrend?.trendText && liveBackendSummary.journalTrend.trendText !== 'Awaiting Check-in') {
          trend = liveBackendSummary.journalTrend.trend;
          trendText = liveBackendSummary.journalTrend.trendText;
        } else if (journalData && journalData.length > 0) {
          trendSubtitle = 'Based on real journal & mood entries';
        } else if (childSharedReports.length > 0 || mergedAssessment) {
          trendSubtitle = 'Based on latest check-in';
          const latestRisk = String(mergedAssessment?.stress_level || childSharedReport?.riskLevel || '').trim();
          const latestMood = String(mergedAssessment?.dominant_mood || childSharedReport?.dominantMood || '').trim();
          const riskKey = latestRisk.toLowerCase();

          if (childSharedReports.length >= 2 && childSharedReports[0]?.score != null && childSharedReports[1]?.score != null) {
            const latestScore = Number(childSharedReports[0].score);
            const prevScore = Number(childSharedReports[1].score);
            if (latestScore < prevScore - 5) {
              trend = 'improving';
              trendText = latestMood ? `Improving • ${latestMood}` : 'Improving Check-in Trend';
            } else if (latestScore > prevScore + 5) {
              trend = 'declining';
              trendText = latestRisk ? `Rising Stress • ${latestRisk} Risk` : 'Rising Stress Trend';
            } else {
              trend = riskKey === 'low' ? 'improving' : (riskKey === 'high' || riskKey === 'critical' ? 'declining' : 'stable');
              trendText = latestMood && latestRisk ? `${latestRisk} Risk • ${latestMood}` : (latestRisk ? `${latestRisk} Risk Check-in` : 'Steady Check-in Trend');
            }
          } else {
            trend = riskKey === 'low' ? 'improving' : (riskKey === 'high' || riskKey === 'critical' ? 'declining' : 'stable');
            trendText = latestMood && latestRisk
              ? `${latestRisk} Risk • ${latestMood}`
              : (latestRisk ? `${latestRisk} Risk Check-in` : (latestMood || 'Check-in Logged'));
          }
        }

        if (moodHistory.length === 0 && childSharedReports.length > 0) {
          const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
          moodHistory = childSharedReports.slice(0, 7).reverse().map((rep) => {
            const d = new Date(rep.timestamp || rep.created_at || Date.now());
            const rKey = String(rep.riskLevel || '').toLowerCase();
            let value = 3;
            let topLabel = '😐';
            if (rKey === 'low') { value = 5; topLabel = '😊'; }
            else if (rKey === 'medium' || rKey === 'moderate') { value = 3; topLabel = '😐'; }
            else if (rKey === 'high') { value = 2; topLabel = '😰'; }
            else if (rKey === 'critical') { value = 1; topLabel = '😢'; }
            return { label: days[d.getDay()], value, topLabel };
          });
        }

        return {
          ...child,
          latestAssessment: mergedAssessment,
          sharedWellnessReport: childSharedReport || null,
          moodHistory,
          journalTrend: { trend, trendText, subtitle: trendSubtitle },
          journalEntries: journalData || [],
          recommendations: recordedRecs.length > 0 ? recordedRecs : [
            { id: 'rec_1', title: '5-Minute Calm Evening Routine', category: 'Mindfulness', body: 'Gentle wind-down exercise before sleep.' }
          ],
          recordedActivities,
          assignedCounselor
        };
      }));

      setChildren(childrenWithData);
    } catch (err) {
      console.log('Error fetching parent data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdateAlertStatus = async (alertId, newStatus) => {
    try {
      const { error } = await supabase
        .from('alerts')
        .update({ status: newStatus })
        .eq('id', alertId);

      if (!error) {
        if (newStatus === 'Resolved') {
          setAlerts(alerts.filter(a => a.id !== alertId));
        } else {
          setAlerts(alerts.map(a => a.id === alertId ? { ...a, status: newStatus } : a));
        }
      }
    } catch (err) {
      console.error('Error updating alert:', err);
    }
  };

  // FEATURE 1: Submit Bullying / Safety Report
  const handleSubmitSafetyReport = async () => {
    if (!selectedChildForSafety) {
      Alert.alert('Selection Required', 'Please choose your child.');
      return;
    }
    if (!incidentDescription.trim()) {
      Alert.alert('Description Required', 'Please enter a description of the bullying or safety concern.');
      return;
    }

    setIsSubmittingSafety(true);
    setSafetySubmitSuccess(false);

    try {
      const token = await getAuthToken();
      const jwtPayload = token ? decodeParentJwt(token) : null;
      let sbUser = null;
      if (!jwtPayload?.sub) {
        try {
          const { data } = await supabase.auth.getUser();
          sbUser = data?.user || null;
        } catch (e) { }
      }
      const parentId = jwtPayload?.sub || currentUser?.id || sbUser?.id || 'parent_user';
      const childId = selectedChildForSafety.user_id;
      const childName = selectedChildForSafety.name;

      let newReportRecord = {
        id: 'safety_rep_' + Date.now(),
        child_id: childId,
        child_name: childName,
        child_email: selectedChildForSafety.email || '',
        parent_id: parentId,
        incident_type: incidentType,
        incident_date: incidentDate,
        location: incidentLocation.trim() || 'School / Social environment',
        description: incidentDescription.trim(),
        created_at: new Date().toISOString(),
        status: 'Submitted — Under Review',
        reported_by: 'parent'
      };

      if (token) {
        try {
          const apiRes = await fetch(`${getApiHost()}/api/safety-reports`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(newReportRecord)
          });
          if (apiRes.ok) {
            const apiJson = await apiRes.json();
            if (apiJson?.report) newReportRecord = apiJson.report;
          }
        } catch (apiErr) { }
      }

      try {
        const isValidUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(childId);
        if (isValidUuid && !jwtPayload?.sub) {
          await supabase.from('alerts').insert({
            child_id: childId,
            risk_level: 'Critical',
            contributing_factors: [
              `[PARENT SAFETY REPORT] ${incidentType}: ${incidentDescription.trim()}`,
              `Incident Date: ${incidentDate}`,
              `Location: ${incidentLocation.trim() || 'Unspecified'}`
            ],
            status: 'New'
          });
        }
      } catch (dbErr) {
        console.warn('Alert insert note:', dbErr);
      }

      const existingReports = [newReportRecord, ...safetyReports.filter((r) => String(r.id) !== String(newReportRecord.id))];
      setSafetyReports(existingReports);
      const scopedRepKey = `@alphacare_safety_reports_parent_${parentId}`;
      const serialized = JSON.stringify(existingReports);
      await AsyncStorage.setItem(scopedRepKey, serialized);
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(scopedRepKey, serialized);
      }

      setSafetySubmitSuccess(true);
      Alert.alert(
        'Report Submitted Securely',
        `Your safety concern regarding ${childName} has been logged and sent to your child's wellbeing team. Status: Under Review.`
      );

      setIncidentDescription('');
      setIncidentLocation('');
      setTimeout(() => {
        setIsSafetyModalVisible(false);
        setSafetySubmitSuccess(false);
      }, 1500);

      fetchDashboardData();
    } catch (err) {
      Alert.alert('Submission Error', err.message || 'Unable to submit report. Please try again.');
    } finally {
      setIsSubmittingSafety(false);
    }
  };

  // FEATURE 2: Reset Child Login Credentials
  const handleResetChildPassword = async () => {
    if (!newChildPassword.trim()) {
      Alert.alert('Password Required', 'Please enter a new password (min 6 characters).');
      return;
    }
    if (newChildPassword.length < 6) {
      Alert.alert('Password Too Short', 'Password must be at least 6 characters.');
      return;
    }

    setIsResettingPassword(true);
    try {
      const apiHost = getApiHost();
      const token = await getAuthToken();

      const res = await fetch(`${apiHost}/api/children/reset-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          childId: selectedChildForCreds.user_id,
          newPassword: newChildPassword.trim()
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update child password on server.');
      }

      const credKey = `@child_cred_${selectedChildForCreds.user_id}`;
      await AsyncStorage.setItem(credKey, JSON.stringify({
        childId: selectedChildForCreds.user_id,
        childName: selectedChildForCreds.name,
        updatedAt: new Date().toISOString(),
        status: 'Active'
      }));

      Alert.alert(
        'Credentials Updated',
        `Login credentials for ${selectedChildForCreds.name} have been updated. Your child can now sign in using this new password.`
      );
      setNewChildPassword('');
      setIsCredsModalVisible(false);
    } catch (err) {
      Alert.alert('Update Failed', err.message || 'Could not update child password.');
    } finally {
      setIsResettingPassword(false);
    }
  };

  // Deactivate Child Account
  const handleDeactivateChild = async () => {
    if (!selectedChildForDeactivate) return;
    if (deactivateConfirmName.trim().toLowerCase() !== selectedChildForDeactivate.name.trim().toLowerCase()) {
      setDeactivateError(`Please type "${selectedChildForDeactivate.name}" exactly to confirm.`);
      return;
    }

    setIsDeactivating(true);
    setDeactivateError('');
    try {
      const apiHost = getApiHost();
      const token = await getAuthToken();

      const res = await fetch(`${apiHost}/api/children/deactivate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          childId: selectedChildForDeactivate.user_id
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to deactivate child account.');
      }

      setChildren(prev => prev.map(c =>
        c.user_id === selectedChildForDeactivate.user_id ? { ...c, is_active: false, status: 'Inactive' } : c
      ));

      Alert.alert('Account Deactivated', `The account for ${selectedChildForDeactivate.name} has been deactivated.`);
      setIsDeactivateModalVisible(false);
      setSelectedChildForDeactivate(null);
      setDeactivateConfirmName('');
    } catch (err) {
      setDeactivateError(err.message || 'Could not deactivate account.');
    } finally {
      setIsDeactivating(false);
    }
  };

  // Helpers for Add Child 3-Step Wizard
  const calculateAge = (dobString) => {
    if (!dobString) return null;
    const parts = dobString.split('-').map(Number);
    if (parts.length !== 3) return null;
    const birthDate = new Date(parts[0], parts[1] - 1, parts[2]);
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return age;
  };

  const handleDobChange = (dobStr) => {
    const age = calculateAge(dobStr);
    setChildForm(p => ({ ...p, dob: dobStr, age }));
  };

  const handleGeneratePassword = () => {
    const adjectives = ['Calm', 'Brave', 'Happy', 'Bright', 'Swift', 'Gentle', 'Sunny', 'Kind'];
    const nouns = ['Panda', 'Tiger', 'Eagle', 'Dolphin', 'Falcon', 'Otter', 'Koala', 'Fox'];
    const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
    const noun = nouns[Math.floor(Math.random() * nouns.length)];
    const num = Math.floor(1000 + Math.random() * 9000);
    const gen = `${adj}${noun}#${num}`;
    setChildForm(p => ({ ...p, password: gen }));
  };

  const checkUsernameAvailability = async (uname) => {
    const target = (uname || childForm.username).trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!target || target.length < 3) {
      setUsernameAvailability({ available: false, message: 'Username must be at least 3 characters.' });
      return;
    }
    setIsCheckingUsername(true);
    try {
      const apiHost = getApiHost();
      const token = await getAuthToken();
      const res = await fetch(`${apiHost}/api/children/check-username?username=${encodeURIComponent(target)}`, {
        headers: {
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        }
      });
      const data = await res.json();
      if (data.available) {
        setUsernameAvailability({ available: true, message: 'Username is available!' });
      } else {
        setUsernameAvailability({ available: false, message: 'This username is already taken. Please choose another.' });
      }
    } catch (e) {
      setUsernameAvailability({ available: true, message: 'Username is available!' });
    } finally {
      setIsCheckingUsername(false);
    }
  };

  const handleDownloadCard = (childData) => {
    const cardData = childData || createdChildCard || childForm;
    const content = [
      '========================================',
      '       ALPHACARE - CHILD LOGIN CARD     ',
      '========================================',
      `Child Name : ${cardData.name}`,
      `Username   : ${cardData.username}`,
      `Password   : ${cardData.password || cardData.temporaryPassword}`,
      `Age / Grade: ${cardData.age} years old • ${cardData.grade || 'Student'}`,
      '----------------------------------------',
      'IMPORTANT FOR PARENTS:',
      '- Keep this card in a safe place.',
      '- Your child logs in using ONLY their username and password.',
      '- Children do NOT need an email or phone number.',
      '========================================'
    ].join('\n');

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `alphacare_login_${cardData.username || 'child'}.txt`;
      link.click();
      URL.revokeObjectURL(url);
    } else {
      Alert.alert('Child Login Card', content);
    }
  };

  const handleCopyCredentials = (childData) => {
    const cardData = childData || createdChildCard || childForm;
    const text = `AlphaCare Login:\nUsername: ${cardData.username}\nPassword: ${cardData.password || cardData.temporaryPassword}`;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      Alert.alert('Copied!', 'Child credentials copied to clipboard.');
    } else {
      Alert.alert('Child Credentials', text);
    }
  };


  const handleParentConsentAction = async (actionType) => {
    if (!selectedPendingConsent) return;
    setConsentActionError('');
    setConsentActionSuccess('');

    if (actionType === 'APPROVE') {
      if (!consentCheckA || !consentCheckB) {
        setConsentActionError('Please review and check both privacy & oversight acknowledgments.');
        return;
      }
      if (!consentVerificationCode || consentVerificationCode.trim().length !== 6) {
        setConsentActionError('Please enter the 6-digit confirmation code sent to your email.');
        return;
      }
    }

    setIsSubmittingConsentAction(true);
    try {
      let token = await AsyncStorage.getItem('@alphacare_auth_token');
      if (!token && typeof window !== 'undefined' && window.localStorage) {
        token = window.localStorage.getItem('@alphacare_auth_token');
      }
      if (!token) {
        const { data: { session } } = await supabase.auth.getSession();
        token = session?.access_token;
      }
      const apiHost = getApiHost();
      const res = await fetch(`${apiHost}/api/consent/parent/action`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          consentId: selectedPendingConsent.id,
          action: actionType,
          code: consentVerificationCode.trim()
        })
      });

      const resJson = await res.json();
      if (!res.ok) {
        throw new Error(resJson.error || 'Failed to process request.');
      }

      setConsentActionSuccess(actionType === 'APPROVE' ? 'Child account approved and linked!' : 'Consent declined.');
      setConsentVerificationCode('');
      setConsentCheckA(false);
      setConsentCheckB(false);
      setTimeout(() => {
        setSelectedPendingConsent(null);
        setConsentActionSuccess('');
        fetchPendingConsents();
        fetchAllParentData();
      }, 1500);
    } catch (err) {
      setConsentActionError(err.message || 'Operation failed.');
    } finally {
      setIsSubmittingConsentAction(false);
    }
  };

  // FEATURE 4A: Link Existing Child using their credentials
  const handleLinkExistingChild = async () => {
    setLinkError('');
    setLinkSuccess('');
    const { identifier, password, relationship } = linkForm;
    if (!identifier.trim()) {
      setLinkError('Please enter your child\'s username or registered email.');
      return;
    }
    if (!password) {
      setLinkError('Please enter your child\'s login password.');
      return;
    }

    setIsLinkingChild(true);
    try {
      const apiHost = getApiHost();
      const parentEmail = currentUser?.email || '';
      const token = await getAuthToken();
      if (!token) {
        throw new Error('Parent session expired because another role signed in earlier. Please Sign out and log in via Parent Portal once.');
      }

      const res = await fetch(`${apiHost}/api/parent/link-child`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          parentEmail,
          childIdentifier: identifier.trim(),
          password,
          relationship: relationship || 'Daughter'
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to link child account. Please verify credentials.');
      }

      // Update local storage for this authenticated parent
      const parentStorageKey = `@alphacare_parent_linked_${(parentEmail || 'guest').toLowerCase()}`;
      const storedListStr = await AsyncStorage.getItem(parentStorageKey);
      const curList = storedListStr ? JSON.parse(storedListStr) : [];
      if (!curList.some(p => p.email === data.child.email || p.name === data.child.name)) {
        curList.push({
          user_id: data.child.id,
          name: data.child.name,
          email: data.child.email,
          age: data.child.age || 14,
          relationship: data.child.relationship || relationship || 'Daughter',
          created_at: new Date().toISOString()
        });
        await AsyncStorage.setItem(parentStorageKey, JSON.stringify(curList));
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(parentStorageKey, JSON.stringify(curList));
          window.localStorage.removeItem('@alphacare_saved_profiles_list');
        }
      }

      // Optimistic UI update: immediately add child into dashboard state
      setChildren(prev => {
        const exists = prev.some(c => c.user_id === data.child.id || c.email === data.child.email || c.name === data.child.name);
        if (exists) return prev;
        return [
          ...prev,
          {
            user_id: data.child.id,
            name: data.child.name,
            email: data.child.email,
            age: data.child.age || 14,
            grade: '9th Grade',
            relationship: data.child.relationship || relationship || 'Daughter',
            created_at: new Date().toISOString(),
            latestAssessment: null,
            moodHistory: [],
            journalTrend: { trend: 'stable', trendText: 'Account Linked • Ready for Check-ins' },
            journalEntries: [],
            recommendations: [
              { id: 'rec_1', title: '5-Minute Calm Evening Routine', category: 'Mindfulness', body: 'Gentle wind-down exercise before sleep.' }
            ],
            recordedActivities: [],
            assignedCounselor: null
          }
        ];
      });

      setLinkSuccess(`✓ Successfully linked ${data.child.name}!`);

      setTimeout(() => {
        setIsAddChildModalVisible(false);
        setLinkSuccess('');
        setLinkError('');
        fetchDashboardData();
      }, 700);
    } catch (err) {
      setLinkError(err.message || 'Could not link child account. Please check credentials.');
    } finally {
      setIsLinkingChild(false);
    }
  };

  // FEATURE 4B: Register & Add New Child Profile
  const handleAddChild = async () => {
    setCreateChildError('');
    setCreateChildSuccess('');
    const { name, dob, age, grade, language, gender, username, password, relationship, consentGuardian, consentData } = childForm;

    if (!name.trim()) {
      setCreateChildError('Please enter your child\'s full name.');
      return;
    }
    if (!dob) {
      setCreateChildError('Please select your child\'s date of birth.');
      return;
    }
    if (age === null || age < 10 || age > 18) {
      setCreateChildError('AlphaCare is designed for children and teens aged 10-18. For other ages, please contact support.');
      return;
    }
    if (!username.trim() || username.trim().length < 3) {
      setCreateChildError('Please choose a username with at least 3 characters.');
      return;
    }
    if (!password || password.length < 6) {
      setCreateChildError('Password must be at least 6 characters.');
      return;
    }
    if (!consentGuardian) {
      setCreateChildError('Please confirm that you are the parent or legal guardian.');
      return;
    }
    if (!consentData) {
      setCreateChildError('Parental consent for wellness data processing is required.');
      return;
    }

    setIsCreatingChild(true);
    try {
      const apiHost = getApiHost();
      const parentEmail = currentUser?.email || '';
      const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');

      const parentToken = await getAuthToken();

      const createRes = await fetch(`${apiHost}/api/children`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(parentToken ? { 'Authorization': `Bearer ${parentToken}` } : {})
        },
        body: JSON.stringify({
          username: cleanUsername,
          name: name.trim(),
          age: Number(age) || 14,
          password: password.trim(),
          date_of_birth: dob,
          grade: grade || '8th Grade',
          preferred_language: language || 'en',
          gender: gender || 'Prefer not to say',
          relationship: relationship || 'Child'
        })
      });

      const createData = await createRes.json();
      if (!createRes.ok || !createData.success || !createData.child) {
        throw new Error(createData.error || 'Failed to provision child account on server.');
      }

      const newChild = createData.child;
      const childEmail = `${cleanUsername}@child.alphacare.internal`;

      // Save locally per parent cache
      const parentStorageKey = `@alphacare_parent_linked_${parentEmail.toLowerCase()}`;
      const storedListStr = await AsyncStorage.getItem(parentStorageKey);
      const curList = storedListStr ? JSON.parse(storedListStr) : [];
      curList.push({
        user_id: newChild.id,
        name: name.trim(),
        email: childEmail,
        username: cleanUsername,
        age: Number(age) || 14,
        grade: grade || '8th Grade',
        relationship: relationship || 'Child',
        created_at: new Date().toISOString()
      });
      await AsyncStorage.setItem(parentStorageKey, JSON.stringify(curList));

      // Optimistic UI update: immediately add child into dashboard state
      setChildren(prev => [
        ...prev,
        {
          user_id: newChild.id,
          name: name.trim(),
          email: childEmail,
          username: cleanUsername,
          age: Number(age) || 14,
          grade: grade || '8th Grade',
          relationship: relationship || 'Child',
          created_at: new Date().toISOString(),
          latestAssessment: null,
          moodHistory: [],
          journalTrend: { trend: 'stable', trendText: 'Account Created • Ready for Check-ins' },
          journalEntries: [],
          recommendations: [
            { id: 'rec_1', title: '5-Minute Calm Evening Routine', category: 'Mindfulness', body: 'Gentle wind-down exercise before sleep.' }
          ],
          recordedActivities: [],
          assignedCounselor: null
        }
      ]);

      setCreatedChildCard({
        id: newChild.id,
        name: name.trim(),
        username: cleanUsername,
        password: password.trim() || newChild.temporaryPassword,
        age: Number(age) || 14,
        grade: grade || '8th Grade'
      });
      setAddChildStep(4);
      fetchDashboardData();
    } catch (err) {
      setCreateChildError(err.message || 'Could not create child profile.');
    } finally {
      setIsCreatingChild(false);
    }
  };

  // FEATURE 5: Export Clinical Progress Report
  const handleExportPDF = (child) => {
    setSelectedChildForReport(child);
    setIsReportModalVisible(true);
  };

  const fetchChildRecoveryProgress = async (childId) => {
    setIsLoadingRecovery(true);
    try {
      const token = await getAuthToken();
      const apiHost = getApiHost();

      const res = await fetch(`${apiHost}/api/progress/recovery?child_id=${childId}`, {
        headers: {
          'Authorization': `Bearer ${token || ''}`,
          'Content-Type': 'application/json'
        }
      });
      if (res.ok) {
        const data = await res.json();
        setChildRecoveryProgress(data);
      }
    } catch (e) {
      console.log('Parent fetch child recovery note:', e.message);
    } finally {
      setIsLoadingRecovery(false);
    }
  };

  const handlePrintTrigger = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.print) {
      window.print();
    } else {
      Alert.alert('Report Ready', 'Clinical progress summary compiled. You can take a screenshot or print this page.');
    }
  };

  const buildTimestampFromDateAndTime = (dateStr, timeStr) => {
    const m = String(timeStr || '10:00 AM').trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
    let hours = 10;
    let mins = 0;
    if (m) {
      hours = parseInt(m[1], 10);
      mins = parseInt(m[2], 10);
      const mer = (m[3] || '').toUpperCase();
      if (mer === 'PM' && hours < 12) hours += 12;
      if (mer === 'AM' && hours === 12) hours = 0;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) {
      const [y, mo, d] = dateStr.split('-').map(Number);
      return new Date(y, mo - 1, d, hours, mins, 0, 0).toISOString();
    }
    return new Date().toISOString();
  };

  const fetchCounselorAvailabilityForApt = async (dateKey = aptDate) => {
    setAptAvailability((prev) => ({ ...prev, loading: true }));
    try {
      const authToken = await getAuthToken();
      if (!authToken) return;
      const targetCounselor = selectedCounselorForApt || selectedChildForApt?.assignedCounselor || approvedCounselors[0] || null;
      const cId = targetCounselor?.user_id || targetCounselor?.id || '';
      const childIdParam = selectedChildForApt?.user_id || '';
      const qs = new URLSearchParams({ date: dateKey });
      if (cId) qs.append('counselorId', cId);
      if (childIdParam) qs.append('childId', childIdParam);

      const res = await fetch(`${getApiHost()}/api/counselor/availability?${qs.toString()}`, {
        headers: { 'Authorization': `Bearer ${authToken}` },
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        const nextOpen = Array.isArray(json.open_slots) ? json.open_slots : [];
        setAptAvailability({
          loading: false,
          is_off: Boolean(json.is_off),
          free_slots: Array.isArray(json.free_slots) ? json.free_slots : [],
          open_slots: nextOpen,
          booked_slots: Array.isArray(json.booked_slots) ? json.booked_slots : [],
          has_custom_override: Boolean(json.has_custom_override),
          counselorName: json.counselorName || targetCounselor?.full_name || targetCounselor?.name || 'Counselor',
        });
        if (nextOpen.length > 0 && !nextOpen.includes(aptTime)) {
          setAptTime(nextOpen[0]);
        } else if (nextOpen.length === 0) {
          setAptTime('');
        }
        return;
      }
    } catch (e) {
      console.log('Parent availability fetch note:', e.message);
    }
    setAptAvailability((prev) => ({ ...prev, loading: false }));
  };

  useEffect(() => {
    if (isAptModalVisible && aptDate) {
      fetchCounselorAvailabilityForApt(aptDate);
    }
  }, [isAptModalVisible, aptDate, selectedCounselorForApt?.user_id, selectedCounselorForApt?.id, selectedChildForApt?.user_id]);

  const handleRequestAppointment = async () => {
    if (!selectedChildForApt) {
      showFeedbackAlert('Selection Required', 'Please select a child.');
      return;
    }
    if (aptAvailability.is_off || (aptAvailability.open_slots.length === 0 && aptAvailability.free_slots.length > 0)) {
      showFeedbackAlert('No Open Slots', 'This counselor is unavailable or all slots are booked on the selected date. Please pick another date.');
      return;
    }
    if (!aptTime) {
      showFeedbackAlert('Select Time Slot', 'Please choose an available time slot.');
      return;
    }
    setIsSubmittingApt(true);
    try {
      const authToken = await getAuthToken();
      if (!authToken) {
        showFeedbackAlert('Session Required', 'Please sign in again to request an appointment.');
        return;
      }

      const scheduledTimestamp = buildTimestampFromDateAndTime(aptDate, aptTime);
      const targetCounselor = selectedCounselorForApt || selectedChildForApt?.assignedCounselor || approvedCounselors[0] || null;
      const targetCounselorId = targetCounselor?.user_id || targetCounselor?.id || '';
      const targetCounselorName = targetCounselor?.full_name || targetCounselor?.name || 'School Counselor';

      const res = await fetch(`${getApiHost()}/api/appointments`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${authToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          child_id: selectedChildForApt.user_id,
          childName: selectedChildForApt.name,
          counselor_id: targetCounselorId,
          counselorName: targetCounselorName,
          preferred_date: aptDate,
          preferred_time: aptTime || '10:00 AM',
          scheduled_at: scheduledTimestamp,
          notes: aptNotes.trim() || 'Parent requested consultation session'
        })
      });

      const resJson = await res.json().catch(() => null);
      if (!res.ok || !resJson?.success) {
        if (res.status === 409 || res.status === 400) {
          fetchCounselorAvailabilityForApt(aptDate);
        }
        throw new Error(resJson?.error || 'Unable to submit appointment request.');
      }

      if (resJson.appointment) {
        setAppointments((prev) => [resJson.appointment, ...prev.filter((a) => a.id !== resJson.appointment.id)]);
      }

      showFeedbackAlert(
        'Session Requested 📅',
        `Your appointment request for ${selectedChildForApt.name} on ${aptDate} (${aptTime || '10:00 AM'}) has been sent to ${resJson.appointment?.counselorName || targetCounselorName}.`
      );
      setIsAptModalVisible(false);
      setAptNotes('');
      fetchDashboardData();
    } catch (err) {
      showFeedbackAlert('Request Failed', err.message || 'Unable to book session.');
    } finally {
      setIsSubmittingApt(false);
    }
  };

  const handleCancelParentAppointment = async (aptId) => {
    try {
      const authToken = await getAuthToken();
      if (!authToken) return;
      const res = await fetch(`${getApiHost()}/api/appointments/${encodeURIComponent(aptId)}/status`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${authToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ status: 'Cancelled' })
      });
      if (res.ok) {
        setAppointments((prev) => prev.map((a) => String(a.id) === String(aptId) ? { ...a, status: 'Cancelled' } : a));
        showFeedbackAlert('Appointment Cancelled', 'The appointment request has been cancelled.');
      }
    } catch (e) { }
  };

  const handleLogout = async () => {
    await clearUserAuthSession(navigation);
    navigation.replace('RoleSelection');
  };

  const getRiskColor = (level) => {
    switch (level) {
      case 'Critical': return { bg: '#FEE2E2', text: '#991B1B', border: '#F87171', label: 'CRITICAL RISK' };
      case 'High': return { bg: '#FFEDD5', text: '#9A3412', border: '#FB923C', label: 'HIGH RISK' };
      case 'Moderate': return { bg: '#FEF9C3', text: '#854D0E', border: '#FACC15', label: 'MODERATE' };
      case 'Low':
      default: return { bg: '#DCFCE7', text: '#166534', border: '#86EFAC', label: 'LOW RISK / STABLE' };
    }
  };

  const formatDate = (dateString) => {
    const options = { weekday: 'short', month: 'short', day: 'numeric' };
    return new Date(dateString).toLocaleDateString('en-US', options);
  };

  // Filtered children
  const filteredChildren = children.filter(child => {
    const matchesSearch = child.name.toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesSearch) return false;
    if (riskFilter === 'ALL') return true;
    return (child.latestAssessment?.stress_level || 'Low').toUpperCase() === riskFilter;
  });

  // KPI Metrics Calculations
  const totalChildrenCount = children.length;
  const highRiskCount = children.filter(c => ['Critical', 'High'].includes(c.latestAssessment?.stress_level)).length;
  const pendingAptsCount = appointments.filter(a => a.status === 'pending' || a.status === 'New').length;
  const avgStabilityRate = totalChildrenCount > 0
    ? Math.round(((totalChildrenCount - highRiskCount) / totalChildrenCount) * 100)
    : 100;

  return (
    <View style={styles.container}>
      {/* ================= TOP APP BAR ================= */}
      <View style={[styles.topBar, !isDesktop && styles.topBarMobile]}>
        <View style={[styles.topBarBrandRow, !isDesktop && styles.topBarBrandRowMobile]}>
          <View style={styles.brandGroup}>
            <View style={styles.brandBadge}>
              <Text style={styles.brandBadgeText}>👨‍👩‍👧</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.brandTitle} numberOfLines={1}>{t('parentDashboard.guardianTitle', 'AlphaCare Guardian')}</Text>
              <Text style={styles.brandSubtitle} numberOfLines={1}>{t('parentDashboard.clinicalPortal', 'Parent & Family Wellbeing Oversight')}</Text>
            </View>
          </View>

          {!isDesktop && (
            <View style={styles.topMobileCompactControls}>
              <LanguageDropdown variant="compact" />
              <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
                <Text style={styles.logoutText}>{t('common.signOut', 'Sign Out')}</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <View style={[styles.topRightActions, !isDesktop && styles.topRightActionsMobile]}>
          {isDesktop && <LanguageDropdown variant="compact" />}
          <TouchableOpacity
            style={[styles.topActionBtn, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }]}
            onPress={() => {
              if (children.length > 0) setSelectedChildForConsent(children[0]);
              setIsConsentModalVisible(true);
            }}
          >
            <Text style={{ fontSize: 13 }}>🛡️</Text>
            <Text style={{ color: '#15803D', fontWeight: '800', fontSize: 12 }}>{t('consentModal.title', 'Consent & Privacy')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.topActionBtn, { backgroundColor: '#EDE9FE', borderColor: '#C4B5FD' }]}
            onPress={() => {
              setIsNotificationModalVisible(true);
              setUnreadNotifCount(0);
            }}
          >
            <Text style={{ fontSize: 13 }}>🔔</Text>
            <Text style={{ color: '#6D28D9', fontWeight: '800', fontSize: 12 }}>
              {t('common.notifications', 'Alerts')}{unreadNotifCount > 0 ? ` (${unreadNotifCount})` : ''}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.topActionBtn, { backgroundColor: '#FEE2E2', borderColor: '#FCA5A5' }]}
            onPress={() => {
              if (children.length > 0) {
                setSelectedChildForSafety(children[0]);
                setIsSafetyModalVisible(true);
              } else {
                Alert.alert(t('common.notice', 'Notice'), t('parentDashboard.noLinkedChildren', 'No linked child profiles found.'));
              }
            }}
          >
            <Text style={{ fontSize: 13 }}>🚨</Text>
            <Text style={{ color: '#991B1B', fontWeight: '800', fontSize: 12 }}>{t('parentDashboard.reportIncident', 'Report Incident')}</Text>
          </TouchableOpacity>

          <View style={[styles.userGreeting, !isDesktop && styles.userGreetingMobile]}>
            <Text style={styles.greetingSub}>{t('parentDashboard.welcome', 'Welcome,')} </Text>
            <Text style={styles.greetingName} numberOfLines={1}>{parentDisplayName || currentUser?.name || 'Parent'}</Text>
          </View>

          {isDesktop && (
            <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
              <Text style={styles.logoutText}>{t('common.signOut', 'Sign Out')}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* ================= MAIN BODY LAYOUT ================= */}
      <View style={[styles.bodyLayout, !isDesktop && styles.bodyLayoutMobile]}>
        {/* SIDEBAR NAVIGATION */}
        <View style={[styles.navBar, !isDesktop && styles.navBarMobile]}>
          <ScrollView horizontal={!isDesktop} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.navScroll}>
            {[
              { id: 'overview', label: t('parentDashboard.tabOverview', 'Family Overview'), icon: '📊' },
              { id: 'children', label: `${t('parentDashboard.tabChildren', 'My Children')} (${totalChildrenCount})`, icon: '👧' },
              { id: 'mood_trends', label: t('parentDashboard.tabMoodTrends', 'Mood & Trends'), icon: '📈' },
              { id: 'safety_reports', label: `${t('parentDashboard.tabSafetyReports', 'Safety Reports')} (${safetyReports.length})`, icon: '🛡️' },
              { id: 'appointments', label: `${t('parentDashboard.tabAppointments', 'Appointments')} (${appointments.length})`, icon: '📅' },
              { id: 'recommendations', label: t('parentDashboard.tabRecommendations', 'Prescribed Routines'), icon: '✨' },
              { id: 'subscription', label: 'Membership & Plans (M12)', icon: '💎' }
            ].map(tab => (
              <TouchableOpacity
                key={tab.id}
                style={[styles.navTab, activeTab === tab.id && styles.navTabActive]}
                onPress={() => setActiveTab(tab.id)}
              >
                <Text style={styles.navTabIcon}>{tab.icon}</Text>
                <Text style={[styles.navTabLabel, activeTab === tab.id && styles.navTabLabelActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* CONTENT AREA */}
        <ScrollView style={styles.contentScroll} contentContainerStyle={[styles.contentContainer, !isDesktop && styles.contentContainerMobile]}>
          {isLoading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color="#7C3AED" />
              <Text style={styles.loadingText}>{t('common.loading', 'Syncing family wellbeing telemetry...')}</Text>
            </View>
          ) : (
            <>
              {/* Back to Overview Breadcrumb */}
              {activeTab !== 'overview' && (
                <TouchableOpacity
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    marginBottom: 16,
                    alignSelf: 'flex-start',
                    backgroundColor: '#EDE9FE',
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 8,
                  }}
                  onPress={() => setActiveTab('overview')}
                  activeOpacity={0.7}
                >
                  <Text style={{ fontSize: 13, color: '#6D28D9', fontWeight: '800' }}>
                    ← {t('parentDashboard.tabOverview', 'Family Overview')}
                  </Text>
                </TouchableOpacity>
              )}

              {/* ================= TAB 1: OVERVIEW ================= */}
              {activeTab === 'overview' && (
                <View style={styles.viewSection}>
                  {/* HERO BANNER */}
                  <View style={[styles.heroCard, !isDesktop && styles.heroCardMobile]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.heroTitle}>{t('parentDashboard.tabOverview', 'Family Emotional Wellbeing Snapshot')}</Text>
                      <Text style={styles.heroSubtitle}>
                        {t('parentDashboard.clinicalPortal', 'Track live stress analytics, review confidential mood trends, and coordinate proactive support.')}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.heroAddBtn}
                      onPress={() => setIsAddChildModalVisible(true)}
                    >
                      <Text style={styles.heroAddBtnText}>+ {t('parentDashboard.tabChildren', 'Link New Child')}</Text>
                    </TouchableOpacity>
                  </View>

                  {/* METRICS GRID */}
                  <View style={styles.metricsGrid}>
                    <View style={[styles.metricCard, { borderLeftColor: '#7C3AED' }]}>
                      <Text style={styles.metricLabel}>{t('parentDashboard.tabChildren', 'Monitored Children')}</Text>
                      <Text style={styles.metricValue}>{totalChildrenCount}</Text>
                      <Text style={styles.metricNote}>{t('common.status', 'Active profiles linked')}</Text>
                    </View>

                    <View style={[styles.metricCard, { borderLeftColor: '#10B981' }]}>
                      <Text style={styles.metricLabel}>{t('dashboard.myWellnessProgressTitle', 'Wellbeing Stability')}</Text>
                      <Text style={[styles.metricValue, { color: '#059669' }]}>
                        {totalChildrenCount > 0 ? `${avgStabilityRate}%` : '—'}
                      </Text>
                      <Text style={styles.metricNote}>
                        {totalChildrenCount > 0 ? t('dashboard.smartInsights', 'Low risk baseline score') : t('common.loading', 'Awaiting linked profiles')}
                      </Text>
                    </View>

                    <View style={[styles.metricCard, { borderLeftColor: highRiskCount > 0 ? '#EF4444' : '#64748B' }]}>
                      <Text style={styles.metricLabel}>{t('common.notifications', 'Elevated Risk Alerts')}</Text>
                      <Text style={[styles.metricValue, { color: highRiskCount > 0 ? '#DC2626' : '#1E293B' }]}>
                        {highRiskCount}
                      </Text>
                      <Text style={styles.metricNote}>{highRiskCount > 0 ? t('common.actions', 'Action recommended') : t('common.done', 'All stabilized')}</Text>
                    </View>

                    <View style={[styles.metricCard, { borderLeftColor: '#3B82F6' }]}>
                      <Text style={styles.metricLabel}>{t('parentDashboard.tabAppointments', 'Scheduled Sessions')}</Text>
                      <Text style={styles.metricValue}>{pendingAptsCount}</Text>
                      <Text style={styles.metricNote}>{t('counselorChat.counselors', 'Counselor consultations')}</Text>
                    </View>
                  </View>

                  {/* LINKED CHILD SHARED WELLNESS REPORTS */}
                  {sharedWellnessReports.length > 0 && (
                    <View style={[styles.safetySection, { backgroundColor: '#F5F3FF', borderColor: '#DDD6FE' }]}>
                      <View style={styles.sectionHeaderRow}>
                        <View>
                          <Text style={[styles.sectionHeaderTitle, { color: '#4C1D95' }]}>📊 Shared Child Wellness Reports</Text>
                          <Text style={[styles.sectionHeaderSub, { color: '#6D28D9' }]}>Direct emotional wellbeing check-ins shared by your linked child</Text>
                        </View>
                      </View>
                      {sharedWellnessReports.slice(0, 3).map((wRep, idx) => {
                        const matchedChild = children.find((c) => String(c.user_id) === String(wRep.childId));
                        return (
                          <View key={wRep.id || idx} style={[styles.safetyCard, { borderColor: '#C4B5FD' }]}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                              <Text style={styles.safetyChildName}>
                                {wRep.childName} • {wRep.riskLevel} {wRep.score !== null && wRep.score !== undefined ? `(${wRep.score}/100)` : ''}
                              </Text>
                              {matchedChild && (
                                <TouchableOpacity
                                  style={[styles.smallBtn, { backgroundColor: '#7C3AED', borderColor: '#7C3AED' }]}
                                  onPress={() => {
                                    setSelectedChildForReport(matchedChild);
                                    setIsReportModalVisible(true);
                                  }}
                                >
                                  <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>View Full Report →</Text>
                                </TouchableOpacity>
                              )}
                            </View>
                            {wRep.dominantMood ? (
                              <Text style={{ fontSize: 12, fontWeight: '700', color: '#5B21B6', marginTop: 4 }}>
                                Dominant State: {wRep.dominantMood}
                              </Text>
                            ) : null}
                            {wRep.situationDiagnosis ? (
                              <Text style={styles.safetyDesc}>{wRep.situationDiagnosis}</Text>
                            ) : null}
                            <Text style={styles.safetyMeta}>
                              Shared on {new Date(wRep.timestamp || wRep.created_at || Date.now()).toLocaleDateString()}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  )}

                  {/* RECENT SUBMITTED SAFETY REPORTS BANNER */}
                  {safetyReports.length > 0 && (
                    <View style={styles.safetySection}>
                      <View style={styles.sectionHeaderRow}>
                        <View>
                          <Text style={styles.sectionHeaderTitle}>🛡️ Logged Safety & Bullying Incidents</Text>
                          <Text style={styles.sectionHeaderSub}>{t('parentDashboard.confidentialReports', 'Confidential reports securely forwarded to clinical staff')}</Text>
                        </View>
                        <TouchableOpacity
                          style={[styles.smallBtn, { backgroundColor: '#FEE2E2', borderColor: '#FCA5A5' }]}
                          onPress={() => {
                            if (children.length > 0) setSelectedChildForSafety(children[0]);
                            setIsSafetyModalVisible(true);
                          }}
                        >
                          <Text style={{ color: '#991B1B', fontWeight: '800', fontSize: 12 }}>+ File Incident</Text>
                        </TouchableOpacity>
                      </View>

                      {safetyReports.slice(0, 2).map(rep => (
                        <View key={rep.id} style={styles.safetyCard}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Text style={styles.safetyChildName}>{rep.child_name} • {rep.incident_type}</Text>
                            <View style={styles.safetyStatusBadge}>
                              <Text style={styles.safetyStatusText}>{rep.status}</Text>
                            </View>
                          </View>
                          <Text style={styles.safetyDesc}>{rep.description}</Text>
                          <Text style={styles.safetyMeta}>
                            Incident Date: {rep.incident_date} • Logged: {new Date(rep.created_at).toLocaleDateString()}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* ACTIVE ALERTS SECTION */}
                  {alerts.length > 0 && (
                    <View style={styles.alertsContainer}>
                      <Text style={styles.alertsHeaderTitle}>⚠️ Action Needed: Priority Wellness Alerts</Text>
                      {alerts.map(alert => (
                        <View key={alert.id} style={styles.alertCard}>
                          <View style={styles.alertCardHeader}>
                            <Text style={styles.alertChildName}>{alert.childName}</Text>
                            <View style={[styles.riskBadgePill, { backgroundColor: getRiskColor(alert.risk_level).bg, borderColor: getRiskColor(alert.risk_level).border }]}>
                              <Text style={[styles.riskBadgeText, { color: getRiskColor(alert.risk_level).text }]}>
                                {alert.risk_level} Stress Alert
                              </Text>
                            </View>
                          </View>

                          <Text style={styles.alertMsg}>
                            Elevated emotional fatigue or stress markers detected for {alert.childName} on {formatDate(alert.created_at)}.
                          </Text>

                          <View style={styles.factorsBox}>
                            <Text style={styles.factorsTitle}>{t('parentDashboard.contributingDrivers', 'Contributing Drivers:')}</Text>
                            {(alert.contributing_factors || []).map((f, i) => (
                              <Text key={i} style={styles.factorItem}>• {f}</Text>
                            ))}
                          </View>

                          <View style={styles.alertActionsRow}>
                            {alert.status === 'New' && (
                              <TouchableOpacity
                                style={[styles.alertBtn, { backgroundColor: '#FFFFFF', borderColor: '#FCA5A5' }]}
                                onPress={() => handleUpdateAlertStatus(alert.id, 'Reviewed')}
                              >
                                <Text style={{ color: '#B91C1C', fontWeight: '700', fontSize: 12 }}>Mark Reviewed</Text>
                              </TouchableOpacity>
                            )}
                            <TouchableOpacity
                              style={[styles.alertBtn, { backgroundColor: '#EF4444', borderColor: '#EF4444' }]}
                              onPress={() => handleUpdateAlertStatus(alert.id, 'Resolved')}
                            >
                              <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>Mark Resolved</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* CASELOAD PREVIEW */}
                  <View style={styles.caseloadSection}>
                    <View style={styles.sectionHeaderRow}>
                      <View>
                        <Text style={styles.sectionHeaderTitle}>{t('parentDashboard.caseloadTitle', 'Children Wellness Caseload')}</Text>
                        <Text style={styles.sectionHeaderSub}>Real-time psychological indicators & routine tracking</Text>
                      </View>
                      <TouchableOpacity
                        style={styles.primaryActionBtn}
                        onPress={() => setIsAddChildModalVisible(true)}
                      >
                        <Text style={styles.primaryActionText}>+ Add Child Profile</Text>
                      </TouchableOpacity>
                    </View>

                    {children.length === 0 ? (
                      <View style={[styles.emptyCard, { paddingVertical: 32, alignItems: 'center' }]}>
                        <Text style={{ fontSize: 32, marginBottom: 8 }}>🔒</Text>
                        <Text style={styles.emptyTitle}>{t('parentDashboard.noProfilesLinked', 'No Child Profiles Linked Yet')}</Text>
                        <Text style={[styles.emptySub, { maxWidth: 500, textAlign: 'center' }]}>
                          For student privacy and security, child wellness data is isolated. Please click below to link your child's account using their registered username and password.
                        </Text>
                        <TouchableOpacity
                          style={[styles.primaryActionBtn, { marginTop: 14, backgroundColor: '#7C3AED' }]}
                          onPress={() => setIsAddChildModalVisible(true)}
                        >
                          <Text style={styles.primaryActionText}>+ Link Child Account with Credentials</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      children.map(child => renderChildCard(child))
                    )}
                  </View>
                </View>
              )}

              {/* ================= TAB 2: MY CHILDREN CASELOAD ================= */}
              {activeTab === 'children' && (
                <View style={styles.viewSection}>
                  <View style={styles.sectionHeaderRow}>
                    <View>
                      <Text style={styles.sectionHeaderTitle}>{t('parentDashboard.linkedProfilesTitle', 'Linked Children Profiles')}</Text>
                      <Text style={styles.sectionHeaderSub}>Detailed overview, assessment telemetry, and credentials control</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.primaryActionBtn}
                      onPress={() => setIsAddChildModalVisible(true)}
                    >
                      <Text style={styles.primaryActionText}>+ Link New Child</Text>
                    </TouchableOpacity>
                  </View>

                  
                  {/* PENDING CHILD APPROVALS SECTION */}
                  {pendingConsents && pendingConsents.length > 0 ? (
                    <View style={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: 16,
                      borderWidth: 1.5,
                      borderColor: '#DDD6FE',
                      padding: 20,
                      marginBottom: 20,
                      shadowColor: '#7C3AED',
                      shadowOffset: { width: 0, height: 4 },
                      shadowOpacity: 0.08,
                      shadowRadius: 12,
                      elevation: 3
                    }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#EDE9FE', justifyContent: 'center', alignItems: 'center' }}>
                            <Text style={{ fontSize: 20 }}>🛡️</Text>
                          </View>
                          <View>
                            <Text style={{ fontSize: 16, fontWeight: '800', color: '#1E293B' }}>
                              Child Account Approvals ({pendingConsents.length})
                            </Text>
                            <Text style={{ fontSize: 12, color: '#64748B' }}>
                              Review and approve self-registered child accounts requiring parental authorization
                            </Text>
                          </View>
                        </View>
                        <TouchableOpacity
                          onPress={fetchPendingConsents}
                          style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: '#F5F3FF' }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: '#7C3AED' }}>↻ Refresh</Text>
                        </TouchableOpacity>
                      </View>

                      {pendingConsents.map((item) => (
                        <View
                          key={item.id}
                          style={{
                            backgroundColor: '#F8F9FE',
                            borderRadius: 12,
                            borderWidth: 1,
                            borderColor: '#E2E8F0',
                            padding: 16,
                            marginTop: 10
                          }}
                        >
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <View>
                              <Text style={{ fontSize: 15, fontWeight: '700', color: '#0F172A' }}>
                                {item.child_name || item.child?.name || 'Child'}
                              </Text>
                              <Text style={{ fontSize: 13, color: '#64748B', marginTop: 2 }}>
                                Age: <Text style={{ fontWeight: '700', color: '#0F172A' }}>{item.child?.age || '10–18'}</Text>
                                {item.child?.date_of_birth ? ` • DOB: ${item.child.date_of_birth}` : ''}
                              </Text>
                              <Text style={{ fontSize: 12, color: '#94A3B8', marginTop: 2 }}>
                                Requested on {new Date(item.created_at).toLocaleDateString()}
                              </Text>
                            </View>

                            <TouchableOpacity
                              onPress={() => {
                                setSelectedPendingConsent(item);
                                setConsentVerificationCode('');
                                setConsentCheckA(false);
                                setConsentCheckB(false);
                                setConsentActionError('');
                              }}
                              style={{
                                backgroundColor: '#7C3AED',
                                paddingHorizontal: 16,
                                paddingVertical: 8,
                                borderRadius: 10
                              }}
                            >
                              <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>Review & Approve</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {/* SEARCH & RISK FILTER BAR */}
                  <View style={styles.filterBar}>
                    <TextInput
                      style={styles.searchBarInput}
                      placeholder="🔍 Search child by name..."
                      value={searchQuery}
                      onChangeText={setSearchQuery}
                    />
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterPills}>
                      {['ALL', 'LOW', 'MODERATE', 'HIGH', 'CRITICAL'].map(lvl => (
                        <TouchableOpacity
                          key={lvl}
                          style={[styles.filterPill, riskFilter === lvl && styles.filterPillActive]}
                          onPress={() => setRiskFilter(lvl)}
                        >
                          <Text style={[styles.filterPillText, riskFilter === lvl && styles.filterPillTextActive]}>
                            {lvl}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>

                  {filteredChildren.length === 0 ? (
                    <View style={styles.emptyCard}>
                      <Text style={styles.emptyTitle}>{t('parentDashboard.noMatchingProfiles', 'No matching child profiles found')}</Text>
                      <Text style={styles.emptySub}>Adjust your search query or add a new child profile to monitor.</Text>
                    </View>
                  ) : (
                    filteredChildren.map(child => renderChildCard(child))
                  )}
                </View>
              )}

              {/* ================= TAB 3: MOOD & TRENDS ================= */}
              {activeTab === 'mood_trends' && (
                <View style={styles.viewSection}>
                  <View style={styles.sectionHeaderRow}>
                    <View>
                      <Text style={styles.sectionHeaderTitle}>Aggregated Mood & Emotional Trends</Text>
                      <Text style={styles.sectionHeaderSub}>Longitudinal emotional telemetry across all family profiles</Text>
                    </View>
                  </View>

                  {children.length === 0 ? (
                    <View style={[styles.emptyCard, { paddingVertical: 36, alignItems: 'center' }]}>
                      <Text style={{ fontSize: 32, marginBottom: 8, textAlign: 'center' }}>📈</Text>
                      <Text style={styles.emptyTitle}>{t('parentDashboard.noMoodTrends', 'No mood trends available yet')}</Text>
                      <Text style={[styles.emptySub, { maxWidth: 440, textAlign: 'center' }]}>
                        Connect your child's account to review longitudinal emotional trends and check-in history.
                      </Text>
                    </View>
                  ) : (
                    children.map(child => (
                      <View key={child.user_id} style={styles.trendOverviewCard}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <View style={styles.avatarHolder}><Text style={{ fontSize: 20 }}>👧</Text></View>
                            <View>
                              <Text style={{ fontSize: 16, fontWeight: '800', color: '#1E293B' }}>{child.name}</Text>
                              <Text style={{ fontSize: 12, color: '#64748B' }}>Age {child.age || 14} • {child.grade || 'Student'}</Text>
                            </View>
                          </View>
                          <View style={[styles.riskBadgePill, { backgroundColor: getRiskColor(child.latestAssessment?.stress_level).bg, borderColor: getRiskColor(child.latestAssessment?.stress_level).border }]}>
                            <Text style={[styles.riskBadgeText, { color: getRiskColor(child.latestAssessment?.stress_level).text }]}>
                              {getRiskColor(child.latestAssessment?.stress_level).label}
                            </Text>
                          </View>
                        </View>

                        <TrendLine
                          trend={child.journalTrend?.trend || 'stable'}
                          valueText={child.journalTrend?.trendText || 'No Journal Check-ins Yet'}
                          subtitle={child.journalTrend?.subtitle || 'Calculated from shared check-in & mood telemetry'}
                        />

                        <View style={{ marginTop: 16 }}>
                          <BarChart
                            title="7-Day Emotional Reflection History"
                            data={child.moodHistory}
                            barColor="#8B5CF6"
                            height={120}
                          />
                        </View>
                      </View>
                    ))
                  )}
                </View>
              )}

              {/* ================= TAB 4: SAFETY REPORTS ================= */}
              {activeTab === 'safety_reports' && (
                <View style={styles.viewSection}>
                  <View style={styles.sectionHeaderRow}>
                    <View>
                      <Text style={styles.sectionHeaderTitle}>Safety & Bullying Incident Reports</Text>
                      <Text style={styles.sectionHeaderSub}>Confidential reports sent to school counseling and administrative staff</Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.primaryActionBtn, { backgroundColor: '#DC2626' }]}
                      onPress={() => {
                        if (children.length > 0) setSelectedChildForSafety(children[0]);
                        setIsSafetyModalVisible(true);
                      }}
                    >
                      <Text style={styles.primaryActionText}>🚨 Report New Incident</Text>
                    </TouchableOpacity>
                  </View>

                  {safetyReports.length === 0 ? (
                    <View style={styles.emptyCard}>
                      <Text style={{ fontSize: 32, marginBottom: 8 }}>🛡️</Text>
                      <Text style={styles.emptyTitle}>{t('parentDashboard.noIncidents', 'No incident reports on record')}</Text>
                      <Text style={styles.emptySub}>
                        If your child experiences bullying, harassment, or emotional safety concerns, you can confidentially submit a report anytime.
                      </Text>
                    </View>
                  ) : (
                    safetyReports.map(rep => (
                      <View key={rep.id} style={styles.safetyCard}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text style={styles.safetyChildName}>{rep.child_name} • {rep.incident_type}</Text>
                          <View style={styles.safetyStatusBadge}>
                            <Text style={styles.safetyStatusText}>{rep.status}</Text>
                          </View>
                        </View>
                        <Text style={styles.safetyDesc}>{rep.description}</Text>
                        <Text style={styles.safetyMeta}>
                          Incident Date: {rep.incident_date} • Location: {rep.location || 'School Environment'}
                        </Text>
                      </View>
                    ))
                  )}
                </View>
              )}

              {/* ================= TAB 5: APPOINTMENTS ================= */}
              {activeTab === 'appointments' && (
                <View style={styles.viewSection}>
                  <View style={styles.sectionHeaderRow}>
                    <View>
                      <Text style={styles.sectionHeaderTitle}>Counselor Appointments & Consultations</Text>
                      <Text style={styles.sectionHeaderSub}>Upcoming one-on-one sessions and reviews</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.primaryActionBtn}
                      onPress={() => {
                        if (children.length > 0) setSelectedChildForApt(children[0]);
                        setIsAptModalVisible(true);
                      }}
                    >
                      <Text style={styles.primaryActionText}>+ Request Consultation</Text>
                    </TouchableOpacity>
                  </View>

                  {appointments.length === 0 ? (
                    <View style={styles.emptyCard}>
                      <Text style={{ fontSize: 32, marginBottom: 8 }}>📅</Text>
                      <Text style={styles.emptyTitle}>{t('parentDashboard.noAppointments', 'No appointments scheduled')}</Text>
                      <Text style={styles.emptySub}>Book a check-in with the assigned school counselor whenever your child needs extra guidance.</Text>
                    </View>
                  ) : (
                    appointments.map(apt => {
                      const st = String(apt.status || 'pending');
                      const isConfirmed = st === 'Confirmed';
                      const isCancelled = st === 'Cancelled';
                      const isCompleted = st === 'Completed';
                      const badgeBg = isConfirmed ? '#DCFCE7' : isCancelled ? '#FEE2E2' : isCompleted ? '#E0F2FE' : '#FEF3C7';
                      const badgeColor = isConfirmed ? '#15803D' : isCancelled ? '#B91C1C' : isCompleted ? '#0369A1' : '#B45309';
                      return (
                        <View key={apt.id} style={styles.aptCard}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <View>
                              <Text style={{ fontSize: 16, fontWeight: '800', color: '#1E293B' }}>{apt.childName}</Text>
                              <Text style={{ fontSize: 12, color: '#5B48A4', fontWeight: '700', marginTop: 2 }}>
                                🩺 With {apt.counselorName || 'Assigned Counselor'}
                              </Text>
                            </View>
                            <View style={[styles.aptBadge, { backgroundColor: badgeBg }]}>
                              <Text style={[styles.aptBadgeText, { color: badgeColor }]}>
                                {st === 'pending' ? 'Pending Counselor Approval' : st}
                              </Text>
                            </View>
                          </View>
                          <Text style={styles.aptTimeText}>
                            📅 {apt.preferred_date || new Date(apt.scheduled_at).toLocaleDateString()} • ⏰ {apt.preferred_time || new Date(apt.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </Text>
                          {apt.notes ? <Text style={styles.aptNotesText}>{apt.notes}</Text> : null}
                          {apt.counselor_notes ? (
                            <Text style={{ fontSize: 12, color: '#047857', fontWeight: '700', marginTop: 4 }}>
                              Counselor Note: {apt.counselor_notes}
                            </Text>
                          ) : null}
                          {!isCancelled && !isCompleted && (
                            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                              {isConfirmed && apt.meeting_link ? (
                                <Text style={{ fontSize: 12, fontWeight: '700', color: '#2563EB' }}>
                                  🎥 Video session link confirmed in {apt.childName}'s Counselor Chat
                                </Text>
                              ) : null}
                              {(st === 'pending' || st === 'New') && (
                                <TouchableOpacity
                                  style={{ backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FCA5A5', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}
                                  onPress={() => handleCancelParentAppointment(apt.id)}
                                >
                                  <Text style={{ fontSize: 11, fontWeight: '800', color: '#B91C1C' }}>Cancel Request</Text>
                                </TouchableOpacity>
                              )}
                            </View>
                          )}
                        </View>
                      );
                    })
                  )}
                </View>
              )}

              {/* ================= TAB 6: PRESCRIBED ROUTINES ================= */}
              {activeTab === 'recommendations' && (
                <View style={styles.viewSection}>
                  <View style={styles.sectionHeaderRow}>
                    <View>
                      <Text style={styles.sectionHeaderTitle}>Prescribed Wellbeing Routines & Exercises</Text>
                      <Text style={styles.sectionHeaderSub}>Daily exercises recommended by clinical counselors for emotional resilience</Text>
                    </View>
                  </View>

                  {children.length === 0 ? (
                    <View style={[styles.emptyCard, { paddingVertical: 36, alignItems: 'center' }]}>
                      <Text style={{ fontSize: 32, marginBottom: 8, textAlign: 'center' }}>✨</Text>
                      <Text style={styles.emptyTitle}>{t('parentDashboard.noRoutines', 'No prescribed routines available')}</Text>
                      <Text style={[styles.emptySub, { maxWidth: 440, textAlign: 'center' }]}>
                        Routines and wellbeing exercises assigned by school counselors will appear here once linked.
                      </Text>
                    </View>
                  ) : (
                    children.map(child => {
                      const recs = child.recommendations || [];
                      return (
                        <View key={child.user_id} style={styles.routineChildBlock}>
                          <Text style={styles.routineChildTitle}>👦 For {child.name}</Text>
                          {recs.length === 0 ? (
                            <View style={[styles.emptyCard, { marginVertical: 8, backgroundColor: '#FAF5FF', borderColor: '#EDE9FE', alignItems: 'center' }]}>
                              <Text style={[styles.emptyTitle, { fontSize: 14 }]}>No active routines assigned yet</Text>
                              <Text style={styles.emptySub}>Your counselor hasn't prescribed any specific routines for {child.name} yet.</Text>
                            </View>
                          ) : (
                            recs.map(r => (
                              <View key={r.id} style={styles.recItemCard}>
                                <View style={styles.recIconHolder}><Text style={{ fontSize: 18 }}>✨</Text></View>
                                <View style={{ flex: 1 }}>
                                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <Text style={styles.recTitle}>{r.title}</Text>
                                    <View style={styles.recCategoryBadge}>
                                      <Text style={styles.recCategoryText}>{r.category || 'Mindfulness'}</Text>
                                    </View>
                                  </View>
                                  <Text style={styles.recBody}>{r.body}</Text>
                                </View>
                              </View>
                            ))
                          )}
                        </View>
                      );
                    })
                  )}
                </View>
              )}
              {/* ================= TAB 7: MEMBERSHIP & PAYMENT (M12) ================= */}
              {activeTab === 'subscription' && (
                <View style={styles.viewSection}>
                  <View style={styles.sectionHeaderRow}>
                    <View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={styles.sectionHeaderTitle}>{t('payment.plansTitle', 'Membership & Care Plans (M12)')}</Text>
                        <View style={{ backgroundColor: '#FEF3C7', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, borderWidth: 1, borderColor: '#FDE68A' }}>
                          <Text style={{ fontSize: 10, fontWeight: '800', color: '#B45309' }}>{t('payment.testModeBadge', 'TEST MODE (Razorpay Sandbox)')}</Text>
                        </View>
                      </View>
                      <Text style={styles.sectionHeaderSub}>{t('payment.plansSubtitle', "Choose the best plan for your family's emotional wellness journey.")}</Text>
                    </View>
                    <View style={{ backgroundColor: currentSubscription.plan_id === 'plan_premium' ? '#DCFCE7' : '#F1F5F9', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: currentSubscription.plan_id === 'plan_premium' ? '#86EFAC' : '#E2E8F0' }}>
                      <Text style={{ color: currentSubscription.plan_id === 'plan_premium' ? '#166534' : '#64748B', fontWeight: '800', fontSize: 12 }}>
                        ● {currentSubscription.plan_id === 'plan_premium' ? t('payment.premiumCurrentBadge', 'Active Premium Plan') : t('payment.freeCurrentBadge', 'Active Free Plan')}
                      </Text>
                    </View>
                  </View>

                  {/* Plan Cards Row */}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginVertical: 14 }}>
                    {/* Free Plan */}
                    <View style={{
                      flex: 1,
                      minWidth: 260,
                      backgroundColor: '#FFFFFF',
                      borderRadius: 18,
                      padding: 20,
                      borderWidth: 1.5,
                      borderColor: currentSubscription.plan_id === 'plan_free' ? '#7C3AED' : '#E2E8F0',
                      shadowColor: '#000',
                      shadowOpacity: 0.04,
                      shadowRadius: 8,
                    }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: '#64748B', textTransform: 'uppercase' }}>{t('payment.freePlanTitle', 'Free Starter Plan')}</Text>
                        {currentSubscription.plan_id === 'plan_free' && (
                          <View style={{ backgroundColor: '#EDE9FE', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                            <Text style={{ color: '#7C3AED', fontSize: 10, fontWeight: '800' }}>{t('payment.currentPlan', 'CURRENT PLAN')}</Text>
                          </View>
                        )}
                      </View>
                      <Text style={{ fontSize: 26, fontWeight: '900', color: '#1E293B', marginVertical: 6 }}>{t('payment.freePlanPrice', '₹0 / month')}</Text>
                      <Text style={{ fontSize: 12.5, color: '#64748B', lineHeight: 18, marginBottom: 14 }}>{t('payment.freePlanDesc', 'Essential tools for daily check-ins, core stress busters, and basic mood logs.')}</Text>

                      <View style={{ gap: 8, marginBottom: 16 }}>
                        <Text style={{ fontSize: 12, color: '#334155', fontWeight: '600' }}>✓ {t('payment.freeFeature1', 'Daily child check-ins & basic mood tracking')}</Text>
                        <Text style={{ fontSize: 12, color: '#334155', fontWeight: '600' }}>✓ {t('payment.freeFeature2', '3 core stress buster games')}</Text>
                        <Text style={{ fontSize: 12, color: '#334155', fontWeight: '600' }}>✓ {t('payment.freeFeature3', 'Basic parent dashboard overview')}</Text>
                      </View>

                      <View style={{ backgroundColor: '#F1F5F9', paddingVertical: 10, borderRadius: 10, alignItems: 'center' }}>
                        <Text style={{ color: '#64748B', fontWeight: '700', fontSize: 13 }}>
                          {currentSubscription.plan_id === 'plan_free' ? t('payment.currentPlan', 'Active Tier') : 'Free Tier'}
                        </Text>
                      </View>
                    </View>

                    {/* Premium Plan */}
                    <View style={{
                      flex: 1,
                      minWidth: 260,
                      backgroundColor: '#FAF5FF',
                      borderRadius: 18,
                      padding: 20,
                      borderWidth: 2,
                      borderColor: '#8B5CF6',
                      shadowColor: '#7C3AED',
                      shadowOpacity: 0.1,
                      shadowRadius: 12,
                    }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: '#7C3AED', textTransform: 'uppercase' }}>{t('payment.premiumPlanTitle', 'AlphaCare Family Premium')}</Text>
                        {currentSubscription.plan_id === 'plan_premium' && (
                          <View style={{ backgroundColor: '#7C3AED', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                            <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800' }}>{t('payment.activeSubscription', 'ACTIVE PLAN')}</Text>
                          </View>
                        )}
                      </View>
                      <Text style={{ fontSize: 26, fontWeight: '900', color: '#1E293B', marginVertical: 6 }}>{t('payment.premiumPlanPrice', '₹499 / month')}</Text>
                      <Text style={{ fontSize: 12.5, color: '#64748B', lineHeight: 18, marginBottom: 14 }}>{t('payment.premiumPlanDesc', 'Complete clinical wellbeing suite with deep analytics, unlimited games, and counselor access.')}</Text>

                      <View style={{ gap: 8, marginBottom: 16 }}>
                        <Text style={{ fontSize: 12, color: '#581C87', fontWeight: '700' }}>✓ {t('payment.premiumFeature1', 'All Free tier features included')}</Text>
                        <Text style={{ fontSize: 12, color: '#581C87', fontWeight: '700' }}>✓ {t('payment.premiumFeature2', 'Advanced AI clinical stress prediction & early warnings')}</Text>
                        <Text style={{ fontSize: 12, color: '#581C87', fontWeight: '700' }}>✓ {t('payment.premiumFeature3', 'Direct 1-on-1 child counselor chat & appointments')}</Text>
                        <Text style={{ fontSize: 12, color: '#581C87', fontWeight: '700' }}>✓ {t('payment.premiumFeature4', 'All 3D stress busters & guided sound meditations')}</Text>
                        <Text style={{ fontSize: 12, color: '#581C87', fontWeight: '700' }}>✓ {t('payment.premiumFeature5', 'Comprehensive weekly & monthly PDF reports')}</Text>
                      </View>

                      {currentSubscription.plan_id === 'plan_premium' ? (
                        <View style={{ gap: 8 }}>
                          <View style={{ backgroundColor: '#DCFCE7', paddingVertical: 10, borderRadius: 10, alignItems: 'center' }}>
                            <Text style={{ color: '#166534', fontWeight: '800', fontSize: 13 }}>✓ {t('payment.premiumCurrentBadge', 'Active Premium Plan')}</Text>
                          </View>
                          <TouchableOpacity
                            style={{ backgroundColor: '#FEE2E2', paddingVertical: 8, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: '#FCA5A5' }}
                            onPress={handleCancelSubscription}
                            disabled={isCancellingSubscription}
                          >
                            <Text style={{ color: '#991B1B', fontWeight: '700', fontSize: 12 }}>
                              {isCancellingSubscription ? t('common.loading', 'Loading...') : t('payment.cancelSubscription', 'Cancel Subscription')}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <TouchableOpacity
                          style={{ backgroundColor: '#7C3AED', paddingVertical: 12, borderRadius: 10, alignItems: 'center', shadowColor: '#7C3AED', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.3, shadowRadius: 6 }}
                          onPress={handleUpgradeToPremium}
                          disabled={isProcessingPayment}
                        >
                          {isProcessingPayment ? (
                            <ActivityIndicator color="#FFFFFF" size="small" />
                          ) : (
                            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13 }}>
                              💎 {t('payment.upgradeNow', 'Upgrade to Premium')}
                            </Text>
                          )}
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>

                  {/* Payment Receipts & Invoice History */}
                  <View style={[styles.cardBox, { marginTop: 16 }]}>
                    <Text style={styles.cardBoxTitle}>🧾 {t('payment.paymentHistory', 'Payment History')}</Text>
                    <Text style={styles.cardBoxSubtitle}>{t('payment.testCardNotice', 'Test payments enabled. Use Razorpay test card / UPI without real charges.')}</Text>

                    <View style={{ marginTop: 10 }}>
                      {paymentHistory.length === 0 ? (
                        <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                          <Text style={{ fontSize: 28, marginBottom: 6 }}>💳</Text>
                          <Text style={{ fontSize: 13, fontWeight: '700', color: '#64748B' }}>
                            {t('payment.noPayments', 'No past payments found.')}
                          </Text>
                        </View>
                      ) : (
                        paymentHistory.map(inv => (
                          <View key={inv.id} style={{
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            paddingVertical: 12,
                            borderBottomWidth: 1,
                            borderBottomColor: '#F1F5F9',
                          }}>
                            <View>
                              <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#1E293B' }}>
                                {inv.receipt || inv.id} — {inv.plan_id === 'plan_premium' ? 'AlphaCare Family Premium' : 'Starter Plan'}
                              </Text>
                              <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                                Date: {inv.created_at ? new Date(inv.created_at).toLocaleDateString() : 'Recent'} • Status: {inv.status}
                              </Text>
                            </View>

                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                              <Text style={{ fontSize: 12, fontWeight: '700', color: '#15803D' }}>
                                ₹{(inv.amount_paise ? inv.amount_paise / 100 : 499).toFixed(0)}
                              </Text>
                              <TouchableOpacity
                                style={{
                                  backgroundColor: '#EDE9FE',
                                  paddingHorizontal: 10,
                                  paddingVertical: 5,
                                  borderRadius: 8,
                                }}
                                onPress={() => {
                                  setSelectedInvoice({
                                    id: inv.receipt || inv.id,
                                    date: inv.created_at ? new Date(inv.created_at).toLocaleDateString() : 'Today',
                                    plan: inv.plan_id === 'plan_premium' ? 'AlphaCare Family Premium' : 'Starter Plan',
                                    amount: `₹${(inv.amount_paise ? inv.amount_paise / 100 : 499).toFixed(0)}`,
                                    status: inv.status || 'Paid',
                                    method: 'Razorpay Sandbox (Test)'
                                  });
                                  setIsPaymentSuccessModalVisible(true);
                                }}
                              >
                                <Text style={{ color: '#6D28D9', fontSize: 11, fontWeight: '800' }}>View Receipt</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        ))
                      )}
                    </View>
                  </View>
                </View>
              )}
            </>
          )}
        </ScrollView>
      </View>

      {/* ================= MODAL 1: BULLYING & SAFETY REPORTING ================= */}
      <Modal visible={isSafetyModalVisible} animationType="slide" transparent onRequestClose={() => setIsSafetyModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: '#B91C1C' }]}>🚨 Bullying & Safety Incident Report</Text>
                <Text style={styles.modalSub}>Confidential report stored securely for counseling review</Text>
              </View>
              <TouchableOpacity onPress={() => setIsSafetyModalVisible(false)}><Text style={styles.modalClose}>✕</Text></TouchableOpacity>
            </View>

            <Text style={styles.modalChildSub}>Child Name: <Text style={{ fontWeight: '800' }}>{selectedChildForSafety?.name}</Text></Text>

            <Text style={styles.formLabel}>Incident Type / Concern</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {['Bullying Incident', 'Physical / Verbal Safety', 'Cyberbullying', 'School Harassment', 'Emotional Distress'].map(type => (
                <TouchableOpacity
                  key={type}
                  style={[styles.typePill, incidentType === type && styles.typePillActive]}
                  onPress={() => setIncidentType(type)}
                >
                  <Text style={[styles.typePillText, incidentType === type && styles.typePillTextActive]}>{type}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.formLabel}>Incident Date</Text>
            <TouchableOpacity
              style={[styles.modalInput, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FAF5FF', borderColor: '#DDD6FE' }]}
              onPress={() => setShowIncidentDatePicker(true)}
              activeOpacity={0.8}
            >
              <Text style={{ fontSize: 14, color: incidentDate ? '#1E1B4B' : '#94A3B8', fontWeight: '700' }}>
                {incidentDate || 'Select Incident Date (YYYY-MM-DD)'}
              </Text>
              <Text style={{ fontSize: 16 }}>📅</Text>
            </TouchableOpacity>

            <CalendarPicker
              visible={showIncidentDatePicker}
              initialDate={incidentDate}
              maxDate={new Date()}
              title="Select Incident Date"
              onSelect={(selected) => setIncidentDate(selected)}
              onClose={() => setShowIncidentDatePicker(false)}
            />

            <Text style={styles.formLabel}>Location / Context (e.g. School bus, Playground, Online chat)</Text>
            <TextInput
              style={styles.modalInput}
              value={incidentLocation}
              onChangeText={setIncidentLocation}
              placeholder="Where or how did the incident occur?"
            />

            <Text style={styles.formLabel}>Description of Safety Concern</Text>
            <TextInput
              style={[styles.modalInput, { height: 90, textAlignVertical: 'top' }]}
              multiline
              value={incidentDescription}
              onChangeText={setIncidentDescription}
              placeholder="Please describe what happened, individuals involved, or changes observed in your child..."
            />

            {safetySubmitSuccess && (
              <View style={styles.successBanner}>
                <Text style={styles.successBannerText}>✓ Report securely submitted to clinical staff!</Text>
              </View>
            )}

            <TouchableOpacity
              style={[styles.modalSubmitBtn, { backgroundColor: '#DC2626' }]}
              disabled={isSubmittingSafety}
              onPress={handleSubmitSafetyReport}
            >
              {isSubmittingSafety ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.modalSubmitText}>Submit Confidential Safety Report</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ================= MODAL 2: CHILD CREDENTIALS RESET ================= */}
      <Modal visible={isCredsModalVisible} animationType="slide" transparent onRequestClose={() => setIsCredsModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>🔑 {t('parentDashboard.resetPasswordTitle', 'Reset Child Password')}</Text>
                <Text style={styles.modalSub}>{t('parentDashboard.noEmailNeeded', 'Your child will use this username and password to log in. They do NOT need an email.')}</Text>
              </View>
              <TouchableOpacity onPress={() => setIsCredsModalVisible(false)}><Text style={styles.modalClose}>✕</Text></TouchableOpacity>
            </View>

            <Text style={styles.modalChildSub}>Child Name: <Text style={{ fontWeight: '800' }}>{selectedChildForCreds?.name}</Text></Text>

            <View style={styles.credInfoBox}>
              <Text style={styles.credInfoLabel}>Child Username: <Text style={{ fontWeight: '700', color: '#1E293B' }}>{selectedChildForCreds?.username || (selectedChildForCreds?.name || '').toLowerCase().replace(/\s+/g, '_')}</Text></Text>
              <Text style={styles.credInfoLabel}>Profile Status: <Text style={{ fontWeight: '700', color: selectedChildForCreds?.is_active === false ? '#DC2626' : '#16A34A' }}>{selectedChildForCreds?.is_active === false ? 'Inactive' : 'Active Linked Profile'}</Text></Text>
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, marginBottom: 4 }}>
              <Text style={styles.formLabel}>{t('parentDashboard.passwordLabel', 'New Password')}</Text>
              <TouchableOpacity onPress={() => {
                const adjectives = ['Calm', 'Brave', 'Happy', 'Bright', 'Swift', 'Gentle'];
                const nouns = ['Panda', 'Tiger', 'Eagle', 'Dolphin', 'Falcon'];
                const num = Math.floor(1000 + Math.random() * 9000);
                setNewChildPassword(`${adjectives[Math.floor(Math.random() * adjectives.length)]}${nouns[Math.floor(Math.random() * nouns.length)]}#${num}`);
              }}>
                <Text style={{ fontSize: 12, color: '#7C3AED', fontWeight: '800' }}>🎲 {t('parentDashboard.generatePassword', 'Generate Strong Password')}</Text>
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.modalInput}
              value={newChildPassword}
              onChangeText={setNewChildPassword}
              placeholder="Enter minimum 6 character password..."
            />

            <TouchableOpacity
              style={[styles.modalSubmitBtn, { backgroundColor: '#7C3AED', marginTop: 12 }]}
              disabled={isResettingPassword}
              onPress={handleResetChildPassword}
            >
              {isResettingPassword ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.modalSubmitText}>🔑 {t('parentDashboard.updatePasswordBtn', 'Update Password')}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ================= MODAL 2B: DEACTIVATE CHILD ACCOUNT ================= */}
      <Modal visible={isDeactivateModalVisible} animationType="fade" transparent onRequestClose={() => setIsDeactivateModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxWidth: 480, borderColor: '#FECACA', borderWidth: 1.5 }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: '#DC2626' }]}>⚠️ {t('parentDashboard.deactivateTitle', 'Deactivate Child Account')}</Text>
                <Text style={styles.modalSub}>Restricted access for {selectedChildForDeactivate?.name}</Text>
              </View>
              <TouchableOpacity onPress={() => setIsDeactivateModalVisible(false)}><Text style={styles.modalClose}>✕</Text></TouchableOpacity>
            </View>

            <View style={{ backgroundColor: '#FEF2F2', borderRadius: 12, padding: 14, marginVertical: 12, borderColor: '#FCA5A5', borderWidth: 1 }}>
              <Text style={{ fontSize: 13, color: '#991B1B', lineHeight: 18, fontWeight: '600' }}>
                {t('parentDashboard.deactivateWarning', 'Are you sure you want to deactivate this child account? The child will no longer be able to log in.')}
              </Text>
            </View>

            <Text style={styles.formLabel}>
              {t('parentDashboard.typeToConfirm', "Type child's name to confirm:")} <Text style={{ fontWeight: '800', color: '#1E293B' }}>{selectedChildForDeactivate?.name}</Text>
            </Text>
            <TextInput
              style={styles.modalInput}
              value={deactivateConfirmName}
              onChangeText={setDeactivateConfirmName}
              placeholder={`Type "${selectedChildForDeactivate?.name}" here`}
            />

            {deactivateError ? (
              <View style={{ backgroundColor: '#FEE2E2', borderRadius: 8, padding: 8, marginVertical: 8 }}>
                <Text style={{ color: '#991B1B', fontSize: 12, fontWeight: '700' }}>⚠️ {deactivateError}</Text>
              </View>
            ) : null}

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <TouchableOpacity
                style={[styles.modalSubmitBtn, { flex: 1, backgroundColor: '#94A3B8' }]}
                onPress={() => setIsDeactivateModalVisible(false)}
              >
                <Text style={styles.modalSubmitText}>{t('parentDashboard.close', 'Cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSubmitBtn, { flex: 1, backgroundColor: '#DC2626' }]}
                disabled={isDeactivating}
                onPress={handleDeactivateChild}
              >
                {isDeactivating ? <ActivityIndicator color="#FFF" /> : <Text style={styles.modalSubmitText}>{t('parentDashboard.deactivateBtn', 'Deactivate Account')}</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ================= MODAL 3: WELLNESS PROGRESS & ROUTINE ================= */}
      <Modal visible={isWellnessModalVisible} animationType="slide" transparent onRequestClose={() => setIsWellnessModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: '85%', maxWidth: 620 }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>🌟 Wellness Progress & Routine Tracking</Text>
                <Text style={styles.modalSub}>Verified activity records for {selectedChildForWellness?.name}</Text>
              </View>
              <TouchableOpacity onPress={() => setIsWellnessModalVisible(false)}><Text style={styles.modalClose}>✕</Text></TouchableOpacity>
            </View>

            <ScrollView style={{ marginTop: 10 }}>
              {/* SUMMARY STATS */}
              <View style={styles.routineSummaryRow}>
                <View style={styles.routineStatCard}>
                  <Text style={styles.routineStatNumber}>{selectedChildForWellness?.recordedActivities?.length || 0}</Text>
                  <Text style={styles.routineStatLabel}>Recorded Activities</Text>
                </View>
                <View style={styles.routineStatCard}>
                  <Text style={styles.routineStatNumber}>{selectedChildForWellness?.moodHistory?.length || 0}</Text>
                  <Text style={styles.routineStatLabel}>Mood Check-ins</Text>
                </View>
                <View style={styles.routineStatCard}>
                  <Text style={styles.routineStatNumber}>{selectedChildForWellness?.journalEntries?.length || 0}</Text>
                  <Text style={styles.routineStatLabel}>Journal Logs</Text>
                </View>
              </View>

              {/* MOOD TREND CHART */}
              {selectedChildForWellness?.moodHistory && selectedChildForWellness.moodHistory.length > 0 && (
                <View style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, padding: 14, marginTop: 14 }}>
                  <BarChart
                    title="7-Day Mood Progression"
                    data={selectedChildForWellness.moodHistory}
                    barColor="#8B5CF6"
                    height={110}
                  />
                </View>
              )}

              <Text style={[styles.formLabel, { marginTop: 16, marginBottom: 8 }]}>Completed Activities Timeline:</Text>

              {!selectedChildForWellness?.recordedActivities || selectedChildForWellness.recordedActivities.length === 0 ? (
                <View style={{ padding: 20, alignItems: 'center' }}>
                  <Text style={{ color: '#64748B', fontSize: 13, fontStyle: 'italic' }}>
                    Activities will automatically populate here as the child completes breathing exercises, check-ins, and journaling.
                  </Text>
                </View>
              ) : (
                selectedChildForWellness.recordedActivities.map(act => (
                  <View key={act.id} style={styles.activityItemCard}>
                    <View style={styles.activityItemIconHolder}>
                      <Text style={{ fontSize: 18 }}>{act.icon}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={styles.activityItemTitle}>{act.type}</Text>
                        <View style={styles.activityStatusBadge}>
                          <Text style={styles.activityStatusText}>✓ {act.status}</Text>
                        </View>
                      </View>
                      <Text style={styles.activityItemDetail}>{act.detail}</Text>
                      <Text style={styles.activityItemDate}>
                        Completed: {new Date(act.date).toLocaleDateString()} at {new Date(act.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ================= MODAL 4: REQUEST APPOINTMENT ================= */}
      <Modal visible={isAptModalVisible} animationType="slide" transparent onRequestClose={() => setIsAptModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('parentDashboard.requestSession', 'Request Counseling Session')}</Text>
              <TouchableOpacity onPress={() => setIsAptModalVisible(false)}><Text style={styles.modalClose}>✕</Text></TouchableOpacity>
            </View>

            <Text style={styles.modalChildSub}>Child: <Text style={{ fontWeight: '800' }}>{selectedChildForApt?.name}</Text></Text>

            {approvedCounselors.length > 0 && (
              <>
                <Text style={styles.formLabel}>Select Counselor</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                  {approvedCounselors.map((c) => {
                    const isSel = String(selectedCounselorForApt?.user_id || '') === String(c.user_id || '');
                    return (
                      <TouchableOpacity
                        key={c.user_id}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 7,
                          borderRadius: 10,
                          borderWidth: 1.5,
                          borderColor: isSel ? '#5B48A4' : '#E2E8F0',
                          backgroundColor: isSel ? '#ECE8F9' : '#FFFFFF',
                        }}
                        onPress={() => setSelectedCounselorForApt(c)}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '800', color: isSel ? '#5B48A4' : '#334155' }}>
                          🩺 {c.full_name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            )}

            <Text style={styles.formLabel}>Preferred Date</Text>
            <TouchableOpacity
              style={[styles.modalInput, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FAF5FF', borderColor: '#DDD6FE' }]}
              onPress={() => setShowAptDatePicker(true)}
              activeOpacity={0.8}
            >
              <Text style={{ fontSize: 14, color: aptDate ? '#1E1B4B' : '#94A3B8', fontWeight: '700' }}>
                {aptDate || 'Select Preferred Date (YYYY-MM-DD)'}
              </Text>
              <Text style={{ fontSize: 16 }}>📅</Text>
            </TouchableOpacity>

            <CalendarPicker
              visible={showAptDatePicker}
              initialDate={aptDate}
              minDate={new Date()}
              title="Select Preferred Date"
              onSelect={(selected) => setAptDate(selected)}
              onClose={() => setShowAptDatePicker(false)}
            />

            <Text style={styles.formLabel}>
              Counselor Free Time Slots ({aptDate})
            </Text>
            {aptAvailability.loading ? (
              <ActivityIndicator size="small" color="#5B48A4" style={{ marginVertical: 8 }} />
            ) : aptAvailability.is_off ? (
              <View style={{ backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FCA5A5', borderRadius: 10, padding: 10, marginBottom: 10 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#991B1B' }}>
                  🚫 Counselor is unavailable on {aptDate}. Please select another date.
                </Text>
              </View>
            ) : (
              <View style={{ marginBottom: 10 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {aptAvailability.free_slots.map((slot) => {
                    const isOpen = aptAvailability.open_slots.includes(slot);
                    const isSelected = isOpen && aptTime === slot;
                    return (
                      <TouchableOpacity
                        key={slot}
                        disabled={!isOpen}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 7,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: !isOpen ? '#E2E8F0' : isSelected ? '#5B48A4' : '#C4B5FD',
                          backgroundColor: !isOpen ? '#F1F5F9' : isSelected ? '#ECE8F9' : '#FFFFFF',
                          opacity: !isOpen ? 0.65 : 1,
                        }}
                        onPress={() => setAptTime(slot)}
                      >
                        <Text style={{ fontSize: 11.5, fontWeight: '700', color: !isOpen ? '#94A3B8' : isSelected ? '#5B48A4' : '#475569' }}>
                          {!isOpen ? `🔒 ${slot} (Booked)` : isSelected ? `✓ ${slot}` : slot}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                {aptAvailability.free_slots.length === 0 && (
                  <Text style={{ fontSize: 12, color: '#B45309', marginTop: 4 }}>
                    No free slots published for this date yet. Please try another date.
                  </Text>
                )}
              </View>
            )}

            <Text style={styles.formLabel}>Reason / Notes for Counselor</Text>
            <TextInput
              style={[styles.modalInput, { height: 80, textAlignVertical: 'top' }]}
              multiline
              value={aptNotes}
              onChangeText={setAptNotes}
              placeholder="Share any concerns or observations you'd like the counselor to address..."
            />

            <TouchableOpacity style={[styles.modalSubmitBtn, { backgroundColor: '#7C3AED' }]} disabled={isSubmittingApt} onPress={handleRequestAppointment}>
              {isSubmittingApt ? <ActivityIndicator color="#FFF" /> : <Text style={styles.modalSubmitText}>{t('parentDashboard.submitAppointment', 'Submit Appointment Request')}</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ================= MODAL: SANDBOX TEST CHECKOUT (M12) ================= */}
      <Modal
        visible={!!sandboxCheckoutOrder}
        animationType="fade"
        transparent
        onRequestClose={() => setSandboxCheckoutOrder(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxWidth: 440 }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>💳 AlphaCare Test Checkout</Text>
                <Text style={{ fontSize: 11.5, color: '#6F687D', marginTop: 2 }}>
                  Sandbox Mode • No real money is charged
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSandboxCheckoutOrder(null)}>
                <Text style={styles.modalClose}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={{ backgroundColor: '#ECE8F9', borderRadius: 12, padding: 14, marginBottom: 14, borderWidth: 1, borderColor: '#D9CFF2' }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: '#29243A' }}>
                  {sandboxCheckoutOrder?.planName || 'Family Premium Plan'}
                </Text>
                <View style={{ backgroundColor: '#5B48A4', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                  <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '900' }}>TEST MODE</Text>
                </View>
              </View>
              <Text style={{ fontSize: 22, fontWeight: '900', color: '#5B48A4', marginTop: 6 }}>
                ₹{((sandboxCheckoutOrder?.amount || 49900) / 100).toFixed(0)} <Text style={{ fontSize: 12, fontWeight: '600', color: '#6F687D' }}>/ month</Text>
              </Text>
              <Text style={{ fontSize: 11, color: '#6F687D', marginTop: 4 }}>
                Order ID: {sandboxCheckoutOrder?.orderId}
              </Text>
            </View>

            <Text style={styles.formLabel}>Select Test Payment Method</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
              {[
                { id: 'upi', label: '📱 Test UPI' },
                { id: 'card', label: '💳 Test Card' },
                { id: 'netbanking', label: '🏦 NetBanking' },
              ].map((m) => (
                <TouchableOpacity
                  key={m.id}
                  style={{
                    flex: 1,
                    paddingVertical: 9,
                    borderRadius: 10,
                    borderWidth: 1.5,
                    borderColor: sandboxPayMethod === m.id ? '#5B48A4' : '#E2E8F0',
                    backgroundColor: sandboxPayMethod === m.id ? '#ECE8F9' : '#FFFFFF',
                    alignItems: 'center',
                  }}
                  onPress={() => setSandboxPayMethod(m.id)}
                >
                  <Text style={{ fontSize: 12, fontWeight: '800', color: sandboxPayMethod === m.id ? '#5B48A4' : '#475569' }}>
                    {m.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              style={[styles.modalSubmitBtn, { backgroundColor: '#5B48A4' }]}
              onPress={handleConfirmSandboxPayment}
              disabled={isProcessingPayment}
            >
              <Text style={styles.modalSubmitText}>
                ✓ Pay ₹{((sandboxCheckoutOrder?.amount || 49900) / 100).toFixed(0)} & Activate Premium
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      
      {/* ================= MODAL: PARENT CONSENT APPROVAL DIALOG ================= */}
      <Modal
        visible={!!selectedPendingConsent}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedPendingConsent(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxWidth: 540 }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={{ fontSize: 24 }}>🛡️</Text>
                <Text style={styles.modalTitle}>Parental Authorization</Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedPendingConsent(null)}>
                <Text style={{ fontSize: 20, color: '#94A3B8', fontWeight: '700' }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 520 }}>
              <View style={{ backgroundColor: '#F5F3FF', borderRadius: 12, padding: 14, marginBottom: 14 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#5B21B6' }}>
                  Child: {selectedPendingConsent?.child_name || selectedPendingConsent?.child?.name} (Age {selectedPendingConsent?.child?.age || '10-18'})
                </Text>
                <Text style={{ fontSize: 12, color: '#6B7280', marginTop: 4 }}>
                  Your child registered for AlphaCare and provided your email for parental consent.
                </Text>
              </View>

              {/* Plain Language Summary */}
              <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E293B', marginBottom: 6 }}>
                What happens when you approve:
              </Text>
              <View style={{ backgroundColor: '#F8F9FE', borderRadius: 12, padding: 12, marginBottom: 14 }}>
                <Text style={{ fontSize: 12, color: '#475569', lineHeight: 18 }}>
                  • Your child can access mindfulness games, mood logs, and safe wellness activities.{'\n'}
                  • You can monitor general wellness trends and stress indicators in your Parent Portal.{'\n'}
                  • Direct journal entries remain private to your child unless critical danger is detected.
                </Text>
              </View>

              {/* Acknowledgement Checkboxes */}
              <TouchableOpacity
                onPress={() => setConsentCheckA(!consentCheckA)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}
              >
                <View style={{
                  width: 20,
                  height: 20,
                  borderRadius: 6,
                  borderWidth: 1.5,
                  borderColor: consentCheckA ? '#7C3AED' : '#CBD5E1',
                  backgroundColor: consentCheckA ? '#7C3AED' : '#FFFFFF',
                  justifyContent: 'center',
                  alignItems: 'center'
                }}>
                  {consentCheckA ? <Text style={{ color: '#FFF', fontSize: 12, fontWeight: '800' }}>✓</Text> : null}
                </View>
                <Text style={{ fontSize: 12.5, color: '#334155', flex: 1 }}>
                  I confirm I am the parent or legal guardian of this child.
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setConsentCheckB(!consentCheckB)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 }}
              >
                <View style={{
                  width: 20,
                  height: 20,
                  borderRadius: 6,
                  borderWidth: 1.5,
                  borderColor: consentCheckB ? '#7C3AED' : '#CBD5E1',
                  backgroundColor: consentCheckB ? '#7C3AED' : '#FFFFFF',
                  justifyContent: 'center',
                  alignItems: 'center'
                }}>
                  {consentCheckB ? <Text style={{ color: '#FFF', fontSize: 12, fontWeight: '800' }}>✓</Text> : null}
                </View>
                <Text style={{ fontSize: 12.5, color: '#334155', flex: 1 }}>
                  I consent to AlphaCare processing wellness telemetry to support my child's wellbeing.
                </Text>
              </TouchableOpacity>

              {/* 6-Digit Code Input */}
              <Text style={{ fontSize: 13, fontWeight: '700', color: '#1E293B', marginBottom: 6 }}>
                Enter 6-Digit Email Code <Text style={{ color: '#EF4444' }}>*</Text>
              </Text>
              <TextInput
                style={{
                  height: 48,
                  borderRadius: 12,
                  borderWidth: 1.5,
                  borderColor: '#CBD5E1',
                  paddingHorizontal: 14,
                  fontSize: 16,
                  fontWeight: '700',
                  letterSpacing: 4,
                  backgroundColor: '#FFFFFF',
                  marginBottom: 12,
                  textAlign: 'center'
                }}
                maxLength={6}
                keyboardType="number-pad"
                placeholder="••••••"
                value={consentVerificationCode}
                onChangeText={setConsentVerificationCode}
              />

              {consentActionError ? (
                <View style={{ backgroundColor: '#FEF2F2', padding: 10, borderRadius: 8, marginBottom: 12 }}>
                  <Text style={{ color: '#DC2626', fontSize: 12, fontWeight: '600' }}>⚠️ {consentActionError}</Text>
                </View>
              ) : null}

              {consentActionSuccess ? (
                <View style={{ backgroundColor: '#DCFCE7', padding: 10, borderRadius: 8, marginBottom: 12 }}>
                  <Text style={{ color: '#166534', fontSize: 12, fontWeight: '700' }}>✅ {consentActionSuccess}</Text>
                </View>
              ) : null}

              {/* Action Buttons */}
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                <TouchableOpacity
                  disabled={isSubmittingConsentAction}
                  onPress={() => handleParentConsentAction('DECLINE')}
                  style={{
                    flex: 1,
                    paddingVertical: 12,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: '#FECACA',
                    backgroundColor: '#FEF2F2',
                    alignItems: 'center'
                  }}
                >
                  <Text style={{ color: '#DC2626', fontWeight: '700', fontSize: 13 }}>Decline</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={isSubmittingConsentAction}
                  onPress={() => handleParentConsentAction('APPROVE')}
                  style={{
                    flex: 2,
                    paddingVertical: 12,
                    borderRadius: 12,
                    backgroundColor: '#7C3AED',
                    alignItems: 'center'
                  }}
                >
                  {isSubmittingConsentAction ? (
                    <ActivityIndicator size="small" color="#FFF" />
                  ) : (
                    <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13 }}>Confirm & Approve</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ================= MODAL 5: ADD / LINK CHILD ================= */}
      <Modal visible={isAddChildModalVisible} animationType="slide" transparent onRequestClose={() => setIsAddChildModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxWidth: 520 }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>👨‍👩‍👧 Link Child to Your Account</Text>
                <Text style={styles.modalSub}>Monitor live emotional health, stress trends & clinical reports</Text>
              </View>
              <TouchableOpacity onPress={() => setIsAddChildModalVisible(false)}><Text style={styles.modalClose}>✕</Text></TouchableOpacity>
            </View>

            {/* TAB SELECTOR: LINK EXISTING vs REGISTER NEW */}
            <View style={{ flexDirection: 'row', backgroundColor: '#F1F5F9', borderRadius: 12, padding: 4, marginVertical: 14 }}>
              <TouchableOpacity
                style={{
                  flex: 1,
                  paddingVertical: 9,
                  alignItems: 'center',
                  borderRadius: 9,
                  backgroundColor: addChildTab === 'link' ? '#FFFFFF' : 'transparent',
                  shadowOpacity: addChildTab === 'link' ? 0.08 : 0,
                  elevation: addChildTab === 'link' ? 2 : 0,
                }}
                onPress={() => setAddChildTab('link')}
              >
                <Text style={{ fontSize: 13, fontWeight: '800', color: addChildTab === 'link' ? '#7C3AED' : '#64748B' }}>
                  🔗 Link Existing Account
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{
                  flex: 1,
                  paddingVertical: 9,
                  alignItems: 'center',
                  borderRadius: 9,
                  backgroundColor: addChildTab === 'register' ? '#FFFFFF' : 'transparent',
                  shadowOpacity: addChildTab === 'register' ? 0.08 : 0,
                  elevation: addChildTab === 'register' ? 2 : 0,
                }}
                onPress={() => setAddChildTab('register')}
              >
                <Text style={{ fontSize: 13, fontWeight: '800', color: addChildTab === 'register' ? '#7C3AED' : '#64748B' }}>
                  👶 Register New Child
                </Text>
              </TouchableOpacity>
            </View>

            {/* TAB 1: LINK EXISTING ACCOUNT */}
            {addChildTab === 'link' ? (
              <View>
                <View style={{ backgroundColor: '#FAF5FF', borderColor: '#E9D5FF', borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 14 }}>
                  <Text style={{ fontSize: 12.5, color: '#6B21A8', lineHeight: 18, fontWeight: '600' }}>
                    Enter the login credentials your child uses on AlphaCare to securely link their account and view wellness updates.
                  </Text>
                </View>

                <Text style={styles.formLabel}>Child's Username or Registered Email</Text>
                <TextInput
                  style={styles.modalInput}
                  autoCapitalize="none"
                  value={linkForm.identifier}
                  onChangeText={(val) => setLinkForm(p => ({ ...p, identifier: val }))}
                  placeholder="e.g. child_username or child@example.com"
                />

                <Text style={styles.formLabel}>Child's Login Password / Passcode</Text>
                <TextInput
                  style={styles.modalInput}
                  secureTextEntry
                  value={linkForm.password}
                  onChangeText={(val) => setLinkForm(p => ({ ...p, password: val }))}
                  placeholder="Enter child's AlphaCare password"
                />

                <Text style={styles.formLabel}>Relationship to Child</Text>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
                  {['Daughter', 'Son', 'Ward'].map(rel => (
                    <TouchableOpacity
                      key={rel}
                      style={{
                        flex: 1,
                        paddingVertical: 8,
                        borderRadius: 8,
                        borderWidth: 1.5,
                        borderColor: linkForm.relationship === rel ? '#7C3AED' : '#E2E8F0',
                        backgroundColor: linkForm.relationship === rel ? '#FAF5FF' : '#FFFFFF',
                        alignItems: 'center'
                      }}
                      onPress={() => setLinkForm(p => ({ ...p, relationship: rel }))}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '800', color: linkForm.relationship === rel ? '#7C3AED' : '#64748B' }}>
                        {rel}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {linkError ? (
                  <View style={{ backgroundColor: '#FEE2E2', borderWidth: 1, borderColor: '#F87171', borderRadius: 8, padding: 10, marginBottom: 12 }}>
                    <Text style={{ color: '#991B1B', fontSize: 12, fontWeight: '700' }}>⚠️ {linkError}</Text>
                  </View>
                ) : null}

                {linkSuccess ? (
                  <View style={{ backgroundColor: '#DCFCE7', borderWidth: 1, borderColor: '#86EFAC', borderRadius: 8, padding: 10, marginBottom: 12 }}>
                    <Text style={{ color: '#166534', fontSize: 12, fontWeight: '800' }}>{linkSuccess}</Text>
                  </View>
                ) : null}

                <TouchableOpacity
                  style={[styles.modalSubmitBtn, { backgroundColor: '#7C3AED', ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}) }]}
                  activeOpacity={0.7}
                  disabled={isLinkingChild}
                  onPress={handleLinkExistingChild}
                >
                  {isLinkingChild ? (
                    <ActivityIndicator color="#FFF" />
                  ) : (
                    <Text style={styles.modalSubmitText}>🔗 Link Child Account & Sync Reports</Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : (
              /* TAB 2: REGISTER NEW CHILD (3-STEP PROGRESSIVE WIZARD) */
              <View>
                {addChildStep !== 4 && (
                  /* PROGRESS BAR */
                  <View style={{ marginBottom: 18 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                      {[
                        { step: 1, label: t('parentDashboard.step1Title', '1. Details') },
                        { step: 2, label: t('parentDashboard.step2Title', '2. Credentials') },
                        { step: 3, label: t('parentDashboard.step3Title', '3. Consent') }
                      ].map((item) => {
                        const isCurrent = addChildStep === item.step;
                        const isDone = addChildStep > item.step;
                        return (
                          <View key={item.step} style={{ alignItems: 'center', flex: 1 }}>
                            <View
                              style={{
                                width: 28,
                                height: 28,
                                borderRadius: 14,
                                backgroundColor: isDone ? '#10B981' : (isCurrent ? '#7C3AED' : '#E2E8F0'),
                                alignItems: 'center',
                                justifyContent: 'center',
                                marginBottom: 4
                              }}
                            >
                              <Text style={{ color: (isDone || isCurrent) ? '#FFF' : '#64748B', fontWeight: '800', fontSize: 12 }}>
                                {isDone ? '✓' : item.step}
                              </Text>
                            </View>
                            <Text style={{ fontSize: 10.5, fontWeight: isCurrent ? '800' : '600', color: isCurrent ? '#7C3AED' : '#64748B' }}>
                              {item.label}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                    <View style={{ height: 4, backgroundColor: '#E2E8F0', borderRadius: 2, overflow: 'hidden' }}>
                      <View
                        style={{
                          height: '100%',
                          width: addChildStep === 1 ? '33%' : (addChildStep === 2 ? '66%' : '100%'),
                          backgroundColor: '#7C3AED'
                        }}
                      />
                    </View>
                  </View>
                )}

                {/* ================= STEP 1: CHILD DETAILS ================= */}
                {addChildStep === 1 && (
                  <View>
                    <Text style={styles.formLabel}>{t('parentDashboard.fullName', 'Child Full Name')} *</Text>
                    <TextInput
                      style={styles.modalInput}
                      value={childForm.name}
                      onChangeText={(val) => {
                        setChildForm(p => {
                          const cleanFirst = val.trim().toLowerCase().split(/\s+/)[0].replace(/[^a-z0-9]/g, '');
                          const autoUser = p.username ? p.username : (cleanFirst ? `${cleanFirst}_${Math.floor(10 + Math.random() * 90)}` : '');
                          return { ...p, name: val, username: autoUser };
                        });
                      }}
                      placeholder="e.g. Aarav Sharma"
                    />

                    {/* DATE OF BIRTH WITH CALENDAR PICKER */}
                    <Text style={styles.formLabel}>{t('parentDashboard.dobLabel', 'Date of Birth')} *</Text>
                    <TouchableOpacity
                      style={[styles.modalInput, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FAF5FF', borderColor: '#DDD6FE' }]}
                      onPress={() => setIsDobPickerVisible(true)}
                      activeOpacity={0.8}
                    >
                      <Text style={{ fontSize: 13.5, color: childForm.dob ? '#1E1B4B' : '#94A3B8', fontWeight: '700' }}>
                        {childForm.dob ? `📅 ${childForm.dob}` : 'Select Date of Birth 📅'}
                      </Text>
                      {childForm.age !== null && (
                        <View style={{ backgroundColor: '#EDE9FE', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 }}>
                          <Text style={{ fontSize: 11.5, color: '#6D28D9', fontWeight: '800' }}>
                            {t('parentDashboard.ageCalculated', 'Age: {{age}} years old', { age: childForm.age })}
                          </Text>
                        </View>
                      )}
                    </TouchableOpacity>

                    <CalendarPicker
                      visible={isDobPickerVisible}
                      initialDate={childForm.dob || '2012-01-01'}
                      maxDate={new Date()}
                      title="Select Child's Date of Birth"
                      onSelect={(dateStr) => {
                        handleDobChange(dateStr);
                        setIsDobPickerVisible(false);
                      }}
                      onClose={() => setIsDobPickerVisible(false)}
                    />

                    {/* AGE VALIDATION: STRICTLY 10 TO 18 */}
                    {childForm.age !== null && (childForm.age < 10 || childForm.age > 18) && (
                      <View style={{ backgroundColor: '#FEF2F2', borderColor: '#FCA5A5', borderWidth: 1, borderRadius: 8, padding: 10, marginBottom: 12 }}>
                        <Text style={{ color: '#991B1B', fontSize: 12, fontWeight: '700', lineHeight: 16 }}>
                          ⚠️ {t('parentDashboard.ageRestrictionError', 'AlphaCare is designed for children and teens aged 10-18. For other ages, please contact support.')}
                        </Text>
                      </View>
                    )}

                    {/* GRADE / CLASS SELECTOR */}
                    <Text style={styles.formLabel}>{t('parentDashboard.gradeLabel', 'Grade / Class')}</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {['6th Grade', '7th Grade', '8th Grade', '9th Grade', '10th Grade', '11th Grade', '12th Grade'].map(grd => (
                          <TouchableOpacity
                            key={grd}
                            style={{
                              paddingHorizontal: 10,
                              paddingVertical: 6,
                              borderRadius: 8,
                              borderWidth: 1,
                              borderColor: childForm.grade === grd ? '#7C3AED' : '#E2E8F0',
                              backgroundColor: childForm.grade === grd ? '#EDE9FE' : '#FFFFFF'
                            }}
                            onPress={() => setChildForm(p => ({ ...p, grade: grd }))}
                          >
                            <Text style={{ fontSize: 11.5, fontWeight: '700', color: childForm.grade === grd ? '#7C3AED' : '#64748B' }}>
                              {grd}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </ScrollView>

                    {/* PREFERRED LANGUAGE & GENDER */}
                    <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.formLabel}>{t('parentDashboard.languageLabel', 'Language')}</Text>
                        <View style={{ flexDirection: 'row', gap: 4 }}>
                          {[{ code: 'en', label: 'EN' }, { code: 'hi', label: 'HI' }, { code: 'mr', label: 'MR' }].map(l => (
                            <TouchableOpacity
                              key={l.code}
                              style={{
                                flex: 1,
                                paddingVertical: 6,
                                borderRadius: 6,
                                borderWidth: 1,
                                borderColor: childForm.language === l.code ? '#7C3AED' : '#E2E8F0',
                                backgroundColor: childForm.language === l.code ? '#EDE9FE' : '#FFF',
                                alignItems: 'center'
                              }}
                              onPress={() => setChildForm(p => ({ ...p, language: l.code }))}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '800', color: childForm.language === l.code ? '#7C3AED' : '#64748B' }}>
                                {l.label}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </View>

                      <View style={{ flex: 1 }}>
                        <Text style={styles.formLabel}>{t('parentDashboard.genderLabel', 'Gender')}</Text>
                        <View style={{ flexDirection: 'row', gap: 4 }}>
                          {['Boy', 'Girl'].map(g => (
                            <TouchableOpacity
                              key={g}
                              style={{
                                flex: 1,
                                paddingVertical: 6,
                                borderRadius: 6,
                                borderWidth: 1,
                                borderColor: childForm.gender === g ? '#7C3AED' : '#E2E8F0',
                                backgroundColor: childForm.gender === g ? '#EDE9FE' : '#FFF',
                                alignItems: 'center'
                              }}
                              onPress={() => setChildForm(p => ({ ...p, gender: g }))}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '800', color: childForm.gender === g ? '#7C3AED' : '#64748B' }}>
                                {g}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </View>
                    </View>

                    <TouchableOpacity
                      style={[
                        styles.modalSubmitBtn,
                        {
                          backgroundColor: (!childForm.name.trim() || !childForm.dob || childForm.age === null || childForm.age < 10 || childForm.age > 18)
                            ? '#CBD5E1'
                            : '#7C3AED',
                          marginTop: 6
                        }
                      ]}
                      disabled={!childForm.name.trim() || !childForm.dob || childForm.age === null || childForm.age < 10 || childForm.age > 18}
                      onPress={() => setAddChildStep(2)}
                    >
                      <Text style={styles.modalSubmitText}>{t('parentDashboard.nextStep', 'Next Step')} ➡️</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* ================= STEP 2: LOGIN DETAILS ================= */}
                {addChildStep === 2 && (
                  <View>
                    <View style={{ backgroundColor: '#FAF5FF', borderColor: '#DDD6FE', borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 12 }}>
                      <Text style={{ fontSize: 12, color: '#6D28D9', lineHeight: 17, fontWeight: '600' }}>
                        💡 {t('parentDashboard.noEmailNeeded', 'Your child will use this username and password to log in. They do NOT need an email.')}
                      </Text>
                    </View>

                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <Text style={styles.formLabel}>{t('parentDashboard.usernameLabel', 'Child Username')} *</Text>
                      <TouchableOpacity onPress={() => checkUsernameAvailability()}>
                        <Text style={{ fontSize: 11.5, color: '#7C3AED', fontWeight: '800' }}>
                          {isCheckingUsername ? 'Checking...' : `🔍 ${t('parentDashboard.checkAvailability', 'Check Availability')}`}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <TextInput
                      style={styles.modalInput}
                      autoCapitalize="none"
                      value={childForm.username}
                      onChangeText={(val) => {
                        setUsernameAvailability(null);
                        setChildForm(p => ({ ...p, username: val.toLowerCase().replace(/[^a-z0-9_]/g, '') }));
                      }}
                      placeholder="e.g. aarav_42"
                    />

                    {usernameAvailability && (
                      <View style={{ padding: 6, borderRadius: 6, backgroundColor: usernameAvailability.available ? '#DCFCE7' : '#FEE2E2', marginBottom: 8 }}>
                        <Text style={{ fontSize: 11.5, fontWeight: '700', color: usernameAvailability.available ? '#166534' : '#991B1B' }}>
                          {usernameAvailability.available ? `✓ ${t('parentDashboard.usernameAvailable', 'Username is available!')}` : `⚠️ ${t('parentDashboard.usernameTaken', 'This username is already taken. Please choose another.')}`}
                        </Text>
                      </View>
                    )}

                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, marginBottom: 4 }}>
                      <Text style={styles.formLabel}>{t('parentDashboard.passwordLabel', 'Password')} *</Text>
                      <TouchableOpacity onPress={handleGeneratePassword}>
                        <Text style={{ fontSize: 11.5, color: '#7C3AED', fontWeight: '800' }}>
                          🎲 {t('parentDashboard.generatePassword', 'Generate Strong Password')}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <TextInput
                      style={styles.modalInput}
                      value={childForm.password}
                      onChangeText={(val) => setChildForm(p => ({ ...p, password: val }))}
                      placeholder="e.g. CalmPanda#4821 (min 6 characters)"
                    />

                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                      <TouchableOpacity
                        style={[styles.modalSubmitBtn, { flex: 1, backgroundColor: '#94A3B8' }]}
                        onPress={() => setAddChildStep(1)}
                      >
                        <Text style={styles.modalSubmitText}>⬅️ {t('parentDashboard.previousStep', 'Back')}</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          styles.modalSubmitBtn,
                          {
                            flex: 1,
                            backgroundColor: (!childForm.username.trim() || childForm.username.length < 3 || !childForm.password || childForm.password.length < 6)
                              ? '#CBD5E1'
                              : '#7C3AED'
                          }
                        ]}
                        disabled={!childForm.username.trim() || childForm.username.length < 3 || !childForm.password || childForm.password.length < 6}
                        onPress={() => setAddChildStep(3)}
                      >
                        <Text style={styles.modalSubmitText}>{t('parentDashboard.nextStep', 'Next')} ➡️</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {/* ================= STEP 3: PARENT CONSENT ================= */}
                {addChildStep === 3 && (
                  <View>
                    {/* PLAIN LANGUAGE PRIVACY SUMMARY */}
                    <View style={{ backgroundColor: '#F8FAFC', borderColor: '#E2E8F0', borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 12 }}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E293B', marginBottom: 4 }}>
                        🛡️ AlphaCare Child Privacy Safeguard
                      </Text>
                      <Text style={{ fontSize: 11.5, color: '#475569', lineHeight: 16 }}>
                        • We collect mood reflections, stress scores and game activity strictly for wellness support.{'\n'}
                        • Zero ads, no public profile, and data is never sold or shared with third parties.{'\n'}
                        • Licensed counselors only view data if an appointment is booked with parental approval.
                      </Text>
                    </View>

                    {/* CHECKBOX 1: GUARDIAN CONFIRMATION */}
                    <TouchableOpacity
                      style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 10 }}
                      onPress={() => setChildForm(p => ({ ...p, consentGuardian: !p.consentGuardian }))}
                    >
                      <View style={{ width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: childForm.consentGuardian ? '#7C3AED' : '#94A3B8', backgroundColor: childForm.consentGuardian ? '#7C3AED' : '#FFF', alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
                        {childForm.consentGuardian && <Text style={{ color: '#FFF', fontSize: 11, fontWeight: '900' }}>✓</Text>}
                      </View>
                      <Text style={{ fontSize: 12, color: '#334155', flex: 1, lineHeight: 18 }}>
                        {t('parentDashboard.consentGuardian', 'I am the parent or legal guardian of {{name}}.', { name: childForm.name || 'this child' })} *
                      </Text>
                    </TouchableOpacity>

                    {/* CHECKBOX 2: DATA PROCESSING CONSENT */}
                    <TouchableOpacity
                      style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 10 }}
                      onPress={() => setChildForm(p => ({ ...p, consentData: !p.consentData }))}
                    >
                      <View style={{ width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: childForm.consentData ? '#7C3AED' : '#94A3B8', backgroundColor: childForm.consentData ? '#7C3AED' : '#FFF', alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
                        {childForm.consentData && <Text style={{ color: '#FFF', fontSize: 11, fontWeight: '900' }}>✓</Text>}
                      </View>
                      <Text style={{ fontSize: 12, color: '#334155', flex: 1, lineHeight: 18 }}>
                        {t('parentDashboard.consentData', "I consent to AlphaCare processing my child's wellness data as described in the Privacy Policy.")} *
                      </Text>
                    </TouchableOpacity>

                    {/* CHECKBOX 3: OPTIONAL WEEKLY EMAIL DIGEST */}
                    <TouchableOpacity
                      style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 14 }}
                      onPress={() => setChildForm(p => ({ ...p, consentDigest: !p.consentDigest }))}
                    >
                      <View style={{ width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: childForm.consentDigest ? '#7C3AED' : '#94A3B8', backgroundColor: childForm.consentDigest ? '#7C3AED' : '#FFF', alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
                        {childForm.consentDigest && <Text style={{ color: '#FFF', fontSize: 11, fontWeight: '900' }}>✓</Text>}
                      </View>
                      <Text style={{ fontSize: 12, color: '#64748B', flex: 1, lineHeight: 18 }}>
                        {t('parentDashboard.consentWeeklyDigest', "Allow AlphaCare to send me weekly email summaries of {{name}}'s wellness progress.", { name: childForm.name || 'my child' })}
                      </Text>
                    </TouchableOpacity>

                    {createChildError ? (
                      <View style={{ backgroundColor: '#FEE2E2', borderWidth: 1, borderColor: '#F87171', borderRadius: 8, padding: 8, marginBottom: 10 }}>
                        <Text style={{ color: '#991B1B', fontSize: 11.5, fontWeight: '700' }}>⚠️ {createChildError}</Text>
                      </View>
                    ) : null}

                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <TouchableOpacity
                        style={[styles.modalSubmitBtn, { flex: 1, backgroundColor: '#94A3B8' }]}
                        onPress={() => setAddChildStep(2)}
                      >
                        <Text style={styles.modalSubmitText}>⬅️ {t('parentDashboard.previousStep', 'Back')}</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          styles.modalSubmitBtn,
                          {
                            flex: 1.5,
                            backgroundColor: (!childForm.consentGuardian || !childForm.consentData) ? '#CBD5E1' : '#7C3AED'
                          }
                        ]}
                        disabled={isCreatingChild || !childForm.consentGuardian || !childForm.consentData}
                        onPress={handleAddChild}
                      >
                        {isCreatingChild ? (
                          <ActivityIndicator color="#FFF" />
                        ) : (
                          <Text style={styles.modalSubmitText}>
                            ✨ {t('parentDashboard.createAccountBtn', "Create Account for {{name}}", { name: childForm.name || 'Child' })}
                          </Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {/* ================= STEP 4: SUCCESS & LOGIN CARD ================= */}
                {addChildStep === 4 && (
                  <View style={{ alignItems: 'center', paddingVertical: 8 }}>
                    <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: '#DCFCE7', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
                      <Text style={{ fontSize: 28, color: '#16A34A' }}>✓</Text>
                    </View>

                    <Text style={{ fontSize: 18, fontWeight: '900', color: '#1E293B', marginBottom: 4, textAlign: 'center' }}>
                      Account Created Successfully!
                    </Text>
                    <Text style={{ fontSize: 12.5, color: '#64748B', textAlign: 'center', marginBottom: 16 }}>
                      Your child can now log in using these credentials. Please save or download this card.
                    </Text>

                    {/* SUMMARY LOGIN CARD */}
                    <View style={{ width: '100%', backgroundColor: '#FAF5FF', borderColor: '#DDD6FE', borderWidth: 1.5, borderRadius: 12, padding: 14, marginBottom: 16 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                        <Text style={{ fontSize: 12, color: '#6D28D9', fontWeight: '700' }}>Child Name:</Text>
                        <Text style={{ fontSize: 13, color: '#1E1B4B', fontWeight: '800' }}>{createdChildCard?.name}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                        <Text style={{ fontSize: 12, color: '#6D28D9', fontWeight: '700' }}>Username:</Text>
                        <Text style={{ fontSize: 14, color: '#7C3AED', fontWeight: '900' }}>{createdChildCard?.username}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                        <Text style={{ fontSize: 12, color: '#6D28D9', fontWeight: '700' }}>Password:</Text>
                        <Text style={{ fontSize: 14, color: '#16A34A', fontWeight: '900' }}>{createdChildCard?.password}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: '#6D28D9', fontWeight: '700' }}>Age & Grade:</Text>
                        <Text style={{ fontSize: 12.5, color: '#1E1B4B', fontWeight: '700' }}>
                          {createdChildCard?.age} years old • {createdChildCard?.grade}
                        </Text>
                      </View>
                    </View>

                    {/* ACTION BUTTONS */}
                    <View style={{ flexDirection: 'row', gap: 8, width: '100%', marginBottom: 12 }}>
                      <TouchableOpacity
                        style={[styles.modalSubmitBtn, { flex: 1, backgroundColor: '#0284C7' }]}
                        onPress={() => handleCopyCredentials(createdChildCard)}
                      >
                        <Text style={styles.modalSubmitText}>📋 {t('parentDashboard.copyCredentials', 'Copy')}</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.modalSubmitBtn, { flex: 1.2, backgroundColor: '#0D9488' }]}
                        onPress={() => handleDownloadCard(createdChildCard)}
                      >
                        <Text style={styles.modalSubmitText}>🖨️ {t('parentDashboard.downloadCard', 'Download Card')}</Text>
                      </TouchableOpacity>
                    </View>

                    <TouchableOpacity
                      style={[styles.modalSubmitBtn, { width: '100%', backgroundColor: '#7C3AED' }]}
                      onPress={() => {
                        setIsAddChildModalVisible(false);
                        setAddChildStep(1);
                        setChildForm({
                          name: '',
                          dob: '',
                          age: null,
                          grade: '8th Grade',
                          language: 'en',
                          gender: 'Prefer not to say',
                          username: '',
                          password: '',
                          relationship: 'Daughter',
                          consentGuardian: false,
                          consentData: false,
                          consentDigest: false
                        });
                        setCreatedChildCard(null);
                        setCreateChildError('');
                        setCreateChildSuccess('');
                      }}
                    >
                      <Text style={styles.modalSubmitText}>✓ {t('parentDashboard.done', 'Done')}</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* ================= MODAL 6: REPORT & PDF EXPORT ================= */}
      <Modal visible={isReportModalVisible} animationType="slide" transparent onRequestClose={() => setIsReportModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxWidth: 680, maxHeight: '90%' }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>📄 Clinical Wellbeing & Progress Report</Text>
                <Text style={styles.modalSub}>AlphaCare Confidential Student Assessment Summary</Text>
              </View>
              <TouchableOpacity onPress={() => setIsReportModalVisible(false)}><Text style={styles.modalClose}>✕</Text></TouchableOpacity>
            </View>

            <ScrollView style={{ marginTop: 10, paddingRight: 6 }}>
              {/* PERIOD TOGGLE */}
              <View style={{ flexDirection: 'row', backgroundColor: '#F1F5F9', borderRadius: 10, padding: 3, marginBottom: 14 }}>
                <TouchableOpacity
                  style={{
                    flex: 1,
                    paddingVertical: 8,
                    alignItems: 'center',
                    borderRadius: 8,
                    backgroundColor: parentReportPeriod === 'weekly' ? '#FFFFFF' : 'transparent',
                    shadowOpacity: parentReportPeriod === 'weekly' ? 0.05 : 0
                  }}
                  onPress={() => setParentReportPeriod('weekly')}
                >
                  <Text style={{ fontSize: 13, fontWeight: '800', color: parentReportPeriod === 'weekly' ? '#7C3AED' : '#64748B' }}>
                    📅 Weekly Stress Report
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={{
                    flex: 1,
                    paddingVertical: 8,
                    alignItems: 'center',
                    borderRadius: 8,
                    backgroundColor: parentReportPeriod === 'monthly' ? '#FFFFFF' : 'transparent',
                    shadowOpacity: parentReportPeriod === 'monthly' ? 0.05 : 0
                  }}
                  onPress={() => setParentReportPeriod('monthly')}
                >
                  <Text style={{ fontSize: 13, fontWeight: '800', color: parentReportPeriod === 'monthly' ? '#7C3AED' : '#64748B' }}>
                    📆 Monthly Stress Report
                  </Text>
                </TouchableOpacity>
              </View>

              {/* SUMMARY BANNER */}
              <View style={{ backgroundColor: '#F5F3FF', padding: 16, borderRadius: 12, marginBottom: 16, borderLeftWidth: 5, borderLeftColor: '#7C3AED' }}>
                <Text style={{ fontSize: 18, fontWeight: '900', color: '#4C1D95' }}>AlphaCare • Student Wellbeing Report ({parentReportPeriod.toUpperCase()})</Text>
                <Text style={{ fontSize: 12, color: '#6D28D9', marginTop: 2 }}>
                  Generated: {new Date().toLocaleDateString('en-US', { dateStyle: 'full' })}
                </Text>
                <View style={{ marginTop: 10, flexDirection: 'row', gap: 20 }}>
                  <Text style={{ fontSize: 13, color: '#5B21B6' }}><Text style={{ fontWeight: '800' }}>Student:</Text> {selectedChildForReport?.name}</Text>
                  <Text style={{ fontSize: 13, color: '#5B21B6' }}><Text style={{ fontWeight: '800' }}>Age:</Text> {selectedChildForReport?.age || '—'}</Text>
                  <Text style={{ fontSize: 13, color: '#5B21B6' }}>
                    <Text style={{ fontWeight: '800' }}>Current Risk:</Text>{' '}
                    <Text style={{ color: getRiskColor(selectedChildForReport?.latestAssessment?.stress_level).text, fontWeight: '900' }}>
                      {selectedChildForReport?.latestAssessment?.stress_level || 'Low'}
                    </Text>
                  </Text>
                </View>
              </View>

              {/* CHARTS IN REPORT */}
              {selectedChildForReport?.moodHistory && selectedChildForReport.moodHistory.length > 0 && (
                <View style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, padding: 14, marginBottom: 14 }}>
                  <BarChart
                    title={`${parentReportPeriod === 'weekly' ? 'Weekly' : 'Monthly'} Mood History Progression`}
                    data={selectedChildForReport.moodHistory}
                    barColor="#8B5CF6"
                    height={110}
                  />
                </View>
              )}

              {/* SECTION: CLINICAL EVALUATION */}
              <View style={{ backgroundColor: '#F8FAFC', padding: 14, borderRadius: 10, marginBottom: 14, borderWidth: 1, borderColor: '#E2E8F0' }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: '#0F172A', marginBottom: 6 }}>1. Stress Assessment Evaluation</Text>
                <Text style={{ fontSize: 13, color: '#334155', lineHeight: 19 }}>
                  {selectedChildForReport?.latestAssessment ? (
                    selectedChildForReport.latestAssessment.situationDiagnosis
                      ? `${selectedChildForReport.latestAssessment.situationDiagnosis} (Risk: ${selectedChildForReport.latestAssessment.stress_level}, Score: ${selectedChildForReport.latestAssessment.final_stress_score ?? '—'}/100)`
                      : `Student completed the validated stress assessment. Evaluated level is ${selectedChildForReport.latestAssessment.stress_level} (${selectedChildForReport.latestAssessment.final_stress_score ? `${selectedChildForReport.latestAssessment.final_stress_score}/100` : 'Assessed'}).`
                  ) : (
                    'No assessment shared yet. Encourage your child to complete and share a wellness check-in.'
                  )}
                </Text>
                {Array.isArray(selectedChildForReport?.latestAssessment?.rootTriggers) && selectedChildForReport.latestAssessment.rootTriggers.length > 0 && (
                  <View style={{ marginTop: 8 }}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#475569', marginBottom: 4 }}>Key Focus Areas:</Text>
                    {selectedChildForReport.latestAssessment.rootTriggers.map((trig, ti) => (
                      <Text key={ti} style={{ fontSize: 12, color: '#334155' }}>• {trig}</Text>
                    ))}
                  </View>
                )}
              </View>

              {/* SECTION: EMOTIONAL SENTIMENT */}
              <View style={{ backgroundColor: '#F8FAFC', padding: 14, borderRadius: 10, marginBottom: 14, borderWidth: 1, borderColor: '#E2E8F0' }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: '#0F172A', marginBottom: 6 }}>2. Emotional Sentiment & Reflection</Text>
                <Text style={{ fontSize: 13, color: '#334155', lineHeight: 19 }}>
                  {selectedChildForReport?.latestAssessment?.dominant_mood
                    ? `Current mood indicator: ${selectedChildForReport.latestAssessment.dominant_mood}.`
                    : <>Emotional trend is classified as <Text style={{ fontWeight: '800' }}>{selectedChildForReport?.journalTrend?.trendText || 'Emotionally Stable'}</Text>.</>}
                </Text>
              </View>

              {/* SECTION: ASSIGNED COUNSELOR */}
              <View style={{ backgroundColor: '#F8FAFC', padding: 14, borderRadius: 10, marginBottom: 16, borderWidth: 1, borderColor: '#E2E8F0' }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: '#0F172A', marginBottom: 6 }}>3. Professional Counselor Oversight</Text>
                <Text style={{ fontSize: 13, color: '#334155' }}>
                  Assigned Practitioner: <Text style={{ fontWeight: '800' }}>{selectedChildForReport?.assignedCounselor?.full_name || 'Pending Counselor Assignment'}</Text>
                  {selectedChildForReport?.assignedCounselor?.qualification ? ` (${selectedChildForReport.assignedCounselor.qualification})` : ''}
                </Text>
              </View>

              {/* ACTIONS */}
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                <TouchableOpacity
                  style={[styles.modalSubmitBtn, { flex: 1, backgroundColor: '#15803D' }]}
                  onPress={handlePrintTrigger}
                >
                  <Text style={styles.modalSubmitText}>🖨️ Print / Save as PDF</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalSubmitBtn, { flex: 1, backgroundColor: '#64748B' }]}
                  onPress={() => setIsReportModalVisible(false)}
                >
                  <Text style={styles.modalSubmitText}>Close</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* NOTIFICATION CENTER MODAL */}
      <NotificationCenterModal
        visible={isNotificationModalVisible}
        onClose={() => {
          setIsNotificationModalVisible(false);
          fetchUnreadNotifs();
        }}
        navigation={navigation}
        userRole="parent"
      />

      {/* CONSENT & PRIVACY MODAL */}
      <ConsentPrivacyModal
        visible={isConsentModalVisible}
        onClose={() => setIsConsentModalVisible(false)}
        userRole="parent"
        childId={selectedChildForConsent?.user_id}
        childName={selectedChildForConsent?.name}
      />
    </View>
  );

  // Helper to render individual child card
  function renderChildCard(child) {
    const riskStyle = getRiskColor(child.latestAssessment?.stress_level);
    return (
      <View key={child.id || child.user_id} style={styles.childCard}>
        {/* CARD HEADER */}
        <View style={styles.childCardHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={styles.avatarHolder}>
              <Text style={{ fontSize: 24 }}>👧</Text>
            </View>
            <View>
              <Text style={styles.childCardName}>{child.name}</Text>
              <Text style={styles.childCardMeta}>
                Age {child.age || '—'} • {child.grade || 'Student'} • Active Oversight
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <View style={[styles.riskBadgePill, { backgroundColor: riskStyle.bg, borderColor: riskStyle.border }]}>
              <Text style={[styles.riskBadgeText, { color: riskStyle.text }]}>{riskStyle.label}</Text>
            </View>

            <TouchableOpacity
              style={styles.credsBtn}
              onPress={() => {
                setSelectedChildForCreds(child);
                setNewChildPassword('');
                setIsCredsModalVisible(true);
              }}
            >
              <Text style={styles.credsBtnText}>🔑 {t('parentDashboard.passwordLabel', 'Password')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.credsBtn, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
              onPress={() => {
                setSelectedChildForDeactivate(child);
                setDeactivateConfirmName('');
                setDeactivateError('');
                setIsDeactivateModalVisible(true);
              }}
            >
              <Text style={[styles.credsBtnText, { color: '#DC2626' }]}>⚠️ {t('parentDashboard.deactivateBtn', 'Deactivate')}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* WELLNESS & STRESS METRICS */}
        <View style={styles.wellnessRow}>
          <View style={styles.stressGaugeBox}>
            <Text style={styles.stressGaugeLabel}>Live Stress Score</Text>
            {child.latestAssessment?.final_stress_score != null ? (
              <>
                <Text style={[styles.stressGaugeValue, { color: riskStyle.text }]}>
                  {child.latestAssessment.final_stress_score}
                  <Text style={{ fontSize: 13, color: '#94A3B8' }}>/100</Text>
                </Text>
                <View style={styles.stressProgressBarBg}>
                  <View
                    style={[
                      styles.stressProgressBarFill,
                      {
                        width: `${Math.min(100, Math.max(10, child.latestAssessment.final_stress_score))}%`,
                        backgroundColor: riskStyle.text
                      }
                    ]}
                  />
                </View>
                {child.latestAssessment?.created_at && (
                  <Text style={{ fontSize: 10.5, color: '#64748B', marginTop: 6, fontWeight: '600' }}>
                    {child.latestAssessment?.source === 'parent_shared' ? 'Shared Snapshot' : 'Live Telemetry'} • {new Date(child.latestAssessment.created_at).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </Text>
                )}
              </>
            ) : (
              <>
                <Text style={[styles.stressGaugeValue, { color: '#64748B', fontSize: 18, marginVertical: 8 }]}>
                  — <Text style={{ fontSize: 12, color: '#94A3B8' }}>(Pending Assessment)</Text>
                </Text>
                <Text style={{ fontSize: 11, color: '#94A3B8' }}>No clinical assessment taken yet</Text>
              </>
            )}
          </View>

          <View style={styles.sentimentBox}>
            <Text style={styles.sentimentLabel}>Emotional Trend</Text>
            <Text style={styles.sentimentValue}>{child.journalTrend?.trendText || 'No Check-ins Logged Yet'}</Text>
            <Text style={styles.sentimentNote}>
              {child.journalTrend?.subtitle || (child.journalTrend?.trendText ? 'Based on real journal & mood entries' : 'Awaiting student check-in')}
            </Text>
          </View>
        </View>

        {/* 7-DAY MOOD HISTORY CHART */}
        {child.moodHistory && child.moodHistory.length > 0 ? (
          <View style={styles.chartHolder}>
            <BarChart
              title="7-Day Emotional Reflection & Mood Flow"
              data={child.moodHistory}
              barColor="#8B5CF6"
              height={100}
            />
          </View>
        ) : (
          <View style={[styles.chartHolder, { padding: 18, alignItems: 'center', justifyContent: 'center' }]}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#64748B' }}>📊 No Mood Check-ins Logged This Week</Text>
            <Text style={{ fontSize: 11, color: '#94A3B8', marginTop: 4 }}>
              As your child performs facial emotion scans and daily check-ins, their live emotional trend will appear here.
            </Text>
          </View>
        )}

        {/* ASSIGNED COUNSELOR BLOCK */}
        <View style={styles.counselorBlock}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontSize: 16 }}>🩺</Text>
              <View>
                <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E293B' }}>
                  {child.assignedCounselor?.full_name || 'Assigned Child Counselor'}
                </Text>
                <Text style={{ fontSize: 11, color: '#64748B' }}>
                  {child.assignedCounselor?.specialization || 'Clinical Child Psychologist • Adolescent Guidance'}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.chatCounselorBtn}
              onPress={() => {
                navigation.navigate('CounselorChat', {
                  counselorId: child.assignedCounselor?.user_id || 'counselor_assigned',
                  counselorName: child.assignedCounselor?.full_name || 'Assigned Child Counselor',
                  childId: child.user_id,
                  childName: child.name,
                  currentRole: 'parent'
                });
              }}
            >
              <Text style={styles.chatCounselorBtnText}>💬 Chat</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ACTIONS ROW */}
        <View style={styles.cardActionsRow}>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => {
              setSelectedChildForWellness(child);
              fetchChildRecoveryProgress(child.user_id);
              setIsWellnessModalVisible(true);
            }}
          >
            <Text style={styles.actionBtnText}>📈 Wellness & Recovery Progress</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }]}
            onPress={() => handleExportPDF(child)}
          >
            <Text style={[styles.actionBtnText, { color: '#15803D' }]}>📄 Export Clinical PDF</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: '#EDE9FE', borderColor: '#C4B5FD' }]}
            onPress={() => {
              setSelectedChildForApt(child);
              setIsAptModalVisible(true);
            }}
          >
            <Text style={[styles.actionBtnText, { color: '#6D28D9' }]}>🩺 Book Consultation</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
            onPress={() => {
              setSelectedChildForSafety(child);
              setIsSafetyModalVisible(true);
            }}
          >
            <Text style={[styles.actionBtnText, { color: '#DC2626' }]}>🚨 Report Incident</Text>
          </TouchableOpacity>
        </View>
        {/* ================= MODAL 6: INVOICE / RECEIPT MODAL (M12) ================= */}
        <Modal visible={isPaymentSuccessModalVisible} animationType="fade" transparent onRequestClose={() => setIsPaymentSuccessModalVisible(false)}>
          <View style={styles.modalOverlay}>
            <View style={[styles.modalCard, { maxWidth: 460 }]}>
              <View style={styles.modalHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontSize: 20 }}>🧾</Text>
                  <Text style={styles.modalTitle}>AlphaCare Tax Invoice & Receipt</Text>
                </View>
                <TouchableOpacity onPress={() => setIsPaymentSuccessModalVisible(false)}>
                  <Text style={styles.modalClose}>✕</Text>
                </TouchableOpacity>
              </View>

              {selectedInvoice && (
                <View style={{ paddingVertical: 12 }}>
                  <View style={{ backgroundColor: '#F8FAFC', borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#E2E8F0' }}>
                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#64748B', textTransform: 'uppercase' }}>Invoice Number</Text>
                    <Text style={{ fontSize: 16, fontWeight: '900', color: '#1E293B', marginBottom: 10 }}>{selectedInvoice.id}</Text>

                    <View style={{ height: 1, backgroundColor: '#E2E8F0', marginVertical: 8 }} />

                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 4 }}>
                      <Text style={{ fontSize: 12.5, color: '#64748B' }}>Plan / Service:</Text>
                      <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#1E293B' }}>{selectedInvoice.plan}</Text>
                    </View>

                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 4 }}>
                      <Text style={{ fontSize: 12.5, color: '#64748B' }}>Issue Date:</Text>
                      <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#1E293B' }}>{selectedInvoice.date}</Text>
                    </View>

                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 4 }}>
                      <Text style={{ fontSize: 12.5, color: '#64748B' }}>Billed Amount:</Text>
                      <Text style={{ fontSize: 13, fontWeight: '900', color: '#15803D' }}>{selectedInvoice.amount}</Text>
                    </View>

                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 4 }}>
                      <Text style={{ fontSize: 12.5, color: '#64748B' }}>Payment Status:</Text>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#15803D' }}>✓ {selectedInvoice.status}</Text>
                    </View>

                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 4 }}>
                      <Text style={{ fontSize: 12.5, color: '#64748B' }}>Payment Method:</Text>
                      <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#64748B' }}>{selectedInvoice.method}</Text>
                    </View>
                  </View>

                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, { backgroundColor: '#7C3AED' }]}
                    onPress={() => {
                      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.print) {
                        window.print();
                      } else {
                        Alert.alert('Download Receipt', 'Invoice PDF sent to your registered email.');
                      }
                      setIsPaymentSuccessModalVisible(false);
                    }}
                  >
                    <Text style={styles.modalSubmitText}>🖨️ Print / Download Official Receipt</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
        </Modal>

      </View>
    );
  }
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC'
  },

  // Top Bar
  topBar: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
    paddingTop: Platform.OS === 'ios' ? 48 : 16,
    paddingBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2
  },
  topBarMobile: {
    paddingHorizontal: 12,
    paddingTop: Platform.OS === 'ios' ? 44 : 12,
    paddingBottom: 12,
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 10
  },
  topBarBrandRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  topBarBrandRowMobile: {
    justifyContent: 'space-between',
    gap: 8
  },
  topMobileCompactControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0
  },
  brandBadge: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center'
  },
  brandBadgeText: {
    fontSize: 22
  },
  brandTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#1E1B4B',
    letterSpacing: -0.3
  },
  brandSubtitle: {
    fontSize: 12,
    color: '#6D28D9',
    fontWeight: '600'
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  topRightActionsMobile: {
    flexWrap: 'wrap',
    gap: 8,
    width: '100%'
  },
  userGreetingMobile: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 0,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: '#F8FAFC',
    borderRadius: 8
  },
  topActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {})
  },
  userGreeting: {
    alignItems: 'flex-end',
    marginLeft: 4
  },
  greetingSub: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '600'
  },
  greetingName: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A'
  },
  logoutBtn: {
    backgroundColor: '#F1F5F9',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 8,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {})
  },
  logoutText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569'
  },

  // Body Layout
  bodyLayout: {
    flex: 1,
    flexDirection: 'row'
  },
  bodyLayoutMobile: {
    flexDirection: 'column'
  },
  navBar: {
    width: 240,
    backgroundColor: '#FFFFFF',
    borderRightWidth: 1,
    borderRightColor: '#E2E8F0',
    paddingVertical: 16
  },
  navBarMobile: {
    width: '100%',
    flexGrow: 0,
    flexShrink: 0,
    borderRightWidth: 0,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingVertical: 8
  },
  navScroll: {
    paddingHorizontal: 12,
    gap: 4
  },
  navTab: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 10,
    gap: 10,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {})
  },
  navTabActive: {
    backgroundColor: '#F5F3FF'
  },
  navTabIcon: {
    fontSize: 16
  },
  navTabLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B'
  },
  navTabLabelActive: {
    color: '#7C3AED',
    fontWeight: '900'
  },

  contentScroll: {
    flex: 1
  },
  contentContainer: {
    padding: 24
  },
  contentContainerMobile: {
    padding: 14
  },
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 12
  },
  loadingText: {
    fontSize: 14,
    color: '#6D28D9',
    fontWeight: '600'
  },

  viewSection: {
    gap: 20
  },

  // Hero Card
  heroCard: {
    backgroundColor: '#7C3AED',
    borderRadius: 16,
    padding: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    shadowColor: '#7C3AED',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3
  },
  heroCardMobile: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    padding: 18,
    gap: 12
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: -0.3
  },
  heroSubtitle: {
    fontSize: 13,
    color: '#EDE9FE',
    marginTop: 6,
    lineHeight: 19,
    maxWidth: 600
  },
  heroAddBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 10,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {})
  },
  heroAddBtnText: {
    color: '#6D28D9',
    fontWeight: '900',
    fontSize: 13
  },

  // Metrics Grid
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14
  },
  metricCard: {
    flex: 1,
    minWidth: 160,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderLeftWidth: 5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.5
  },
  metricValue: {
    fontSize: 26,
    fontWeight: '900',
    color: '#0F172A',
    marginVertical: 4
  },
  metricNote: {
    fontSize: 11,
    color: '#94A3B8'
  },

  // Section Headers
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    flexWrap: 'wrap',
    gap: 8
  },
  sectionHeaderTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A'
  },
  sectionHeaderSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2
  },
  primaryActionBtn: {
    backgroundColor: '#7C3AED',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {})
  },
  primaryActionText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13
  },
  smallBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1
  },

  // Safety Reports
  safetySection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#FEE2E2',
    gap: 10
  },
  safetyCard: {
    backgroundColor: '#FEF2F2',
    borderLeftWidth: 4,
    borderLeftColor: '#DC2626',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    padding: 12
  },
  safetyChildName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#991B1B'
  },
  safetyStatusBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6
  },
  safetyStatusText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#92400E'
  },
  safetyDesc: {
    fontSize: 13,
    color: '#334155',
    marginTop: 4,
    lineHeight: 18
  },
  safetyMeta: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 6
  },

  // Alerts
  alertsContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#FEE2E2',
    gap: 12
  },
  alertsHeaderTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#991B1B'
  },
  alertCard: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14
  },
  alertCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6
  },
  alertChildName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#7F1D1D'
  },
  alertMsg: {
    fontSize: 13,
    color: '#991B1B',
    lineHeight: 18
  },
  factorsBox: {
    backgroundColor: '#FFFFFF',
    padding: 10,
    borderRadius: 8,
    marginVertical: 8
  },
  factorsTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#7F1D1D',
    marginBottom: 4
  },
  factorItem: {
    fontSize: 12,
    color: '#991B1B'
  },
  alertActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 4
  },
  alertBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1
  },

  // Caseload Cards
  caseloadSection: {
    gap: 16
  },
  childCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: '#EDE9FE',
    shadowColor: '#0F172A',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
    gap: 16
  },
  childCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: 14
  },
  avatarHolder: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F5F3FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#DDD6FE'
  },
  childCardName: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A'
  },
  childCardMeta: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2
  },
  riskBadgePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1
  },
  riskBadgeText: {
    fontSize: 11,
    fontWeight: '900'
  },
  credsBtn: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {})
  },
  credsBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#334155'
  },

  // Wellness gauge
  wellnessRow: {
    flexDirection: 'row',
    gap: 14,
    flexWrap: 'wrap'
  },
  stressGaugeBox: {
    flex: 1,
    minWidth: 180,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  stressGaugeLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    textTransform: 'uppercase'
  },
  stressGaugeValue: {
    fontSize: 24,
    fontWeight: '900',
    marginVertical: 4
  },
  stressProgressBarBg: {
    height: 6,
    backgroundColor: '#E2E8F0',
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 4
  },
  stressProgressBarFill: {
    height: '100%',
    borderRadius: 3
  },
  sentimentBox: {
    flex: 1,
    minWidth: 180,
    backgroundColor: '#F5F3FF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#EDE9FE'
  },
  sentimentLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6D28D9',
    textTransform: 'uppercase'
  },
  sentimentValue: {
    fontSize: 16,
    fontWeight: '900',
    color: '#4C1D95',
    marginVertical: 4
  },
  sentimentNote: {
    fontSize: 11,
    color: '#7C3AED'
  },

  chartHolder: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    padding: 12
  },

  // Counselor Block
  counselorBlock: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  chatCounselorBtn: {
    backgroundColor: '#EDE9FE',
    borderWidth: 1,
    borderColor: '#C4B5FD',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {})
  },
  chatCounselorBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#6D28D9'
  },

  // Card Actions
  cardActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  actionBtn: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {})
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#334155'
  },

  // Filter Bar
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
    marginBottom: 8
  },
  searchBarInput: {
    flex: 1,
    minWidth: 220,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: '#0F172A'
  },
  filterPills: {
    flexDirection: 'row',
    gap: 6
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1'
  },
  filterPillActive: {
    backgroundColor: '#7C3AED',
    borderColor: '#7C3AED'
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B'
  },
  filterPillTextActive: {
    color: '#FFFFFF'
  },

  // Empty Card
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 30,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 4
  },
  emptySub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    maxWidth: 420
  },

  // Trend Overview Card
  trendOverviewCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16
  },

  // Appointments
  aptCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  aptBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6
  },
  aptBadgeText: {
    fontSize: 11,
    fontWeight: '800'
  },
  aptTimeText: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 4
  },
  aptNotesText: {
    fontSize: 12,
    color: '#334155',
    marginTop: 6,
    fontStyle: 'italic'
  },

  // Routines & Recommendations
  routineChildBlock: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
    gap: 12
  },
  routineChildTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#1E293B'
  },
  recItemCard: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    borderRadius: 10,
    padding: 12,
    alignItems: 'center'
  },
  recIconHolder: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center'
  },
  recTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#4C1D95'
  },
  recCategoryBadge: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4
  },
  recCategoryText: {
    color: '#6D28D9',
    fontSize: 10,
    fontWeight: '800'
  },
  recBody: {
    fontSize: 12,
    color: '#5B21B6',
    marginTop: 2
  },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20
  },
  modalCard: {
    width: '100%',
    maxWidth: 520,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 24,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 5
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: '#1E293B'
  },
  modalSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2
  },
  modalClose: {
    fontSize: 16,
    fontWeight: '800',
    color: '#64748B',
    padding: 4,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {})
  },
  modalChildSub: {
    fontSize: 13,
    color: '#475569',
    marginBottom: 12
  },
  formLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6
  },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: '#0F172A',
    marginBottom: 14
  },
  modalSubmitBtn: {
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 6,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {})
  },
  modalSubmitText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800'
  },

  // Routine details inside modal
  routineSummaryRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10
  },
  routineStatCard: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 12,
    alignItems: 'center'
  },
  routineStatNumber: {
    fontSize: 20,
    fontWeight: '900',
    color: '#7C3AED'
  },
  routineStatLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    marginTop: 2,
    textAlign: 'center'
  },
  activityItemCard: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    alignItems: 'center'
  },
  activityItemIconHolder: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EDE9FE',
    justifyContent: 'center',
    alignItems: 'center'
  },
  activityItemTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A'
  },
  activityStatusBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4
  },
  activityStatusText: {
    color: '#15803D',
    fontSize: 10,
    fontWeight: '800'
  },
  activityItemDetail: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2
  },
  activityItemDate: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 4
  },

  // Incident Type Pills
  typePill: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6
  },
  typePillActive: {
    backgroundColor: '#FEE2E2',
    borderColor: '#F87171'
  },
  typePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569'
  },
  typePillTextActive: {
    color: '#991B1B'
  },
  successBanner: {
    backgroundColor: '#DCFCE7',
    padding: 10,
    borderRadius: 8,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#86EFAC'
  },
  successBannerText: {
    color: '#166534',
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center'
  },

  credInfoBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 10,
    marginBottom: 14
  },
  credInfoLabel: {
    fontSize: 12,
    color: '#64748B',
    marginBottom: 4
  }
});
