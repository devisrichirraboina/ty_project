import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Modal,
  Alert,
  Platform,
  useWindowDimensions,
  KeyboardAvoidingView
} from 'react-native';
import { useTranslation } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../services/supabaseClient';
import { getApiHost } from '../services/apiConfig';
import { enforceScreenRole, getActiveUserRole } from '../services/authGuard';
import { ChildSidebar } from '../components/ChildSidebar';
import { AppIcon } from '../components/icons/AppIcon';
import { LanguageDropdown } from '../components/LanguageDropdown';
import { CalendarPicker } from '../components/CalendarPicker';

export const CounselorChatScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' ? width >= 600 : width >= 768;
  const isSplitDesktop = width >= 900;

  const {
    counselorId,
    counselorName = 'Counselor',
    childId: propChildId,
    childName: propChildName = 'Student',
    initialReport = null,
    currentRole: propRole
  } = route.params || {};

  const [currentUser, setCurrentUser] = useState(null);
  const [userRole, setUserRole] = useState(propRole || 'child'); // 'child' | 'counselor'
  const [childId, setChildId] = useState(propChildId || '');
  const [resolvedChildName, setResolvedChildName] = useState(propChildName);
  const [targetCounselor, setTargetCounselor] = useState({
    id: counselorId,
    name: counselorName,
    qualification: '',
    experience: '',
    specialization: ''
  });

  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Approved Counselors Directory state
  const [approvedCounselors, setApprovedCounselors] = useState([]);
  const [isLoadingApproved, setIsLoadingApproved] = useState(false);
  const [showCounselorDirectory, setShowCounselorDirectory] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isMeetingsModalVisible, setIsMeetingsModalVisible] = useState(false);

  const parseMsgMeta = (msg) => {
    try {
      if (!msg?.metadata) return {};
      return typeof msg.metadata === 'string' ? JSON.parse(msg.metadata || '{}') : (msg.metadata || {});
    } catch (e) {
      return {};
    }
  };

  const openMeetingLink = (raw) => {
    const rawLink = (raw || '').trim();
    let finalUrl = rawLink;
    if (!rawLink || rawLink.includes('alphacare-session') || !rawLink.startsWith('http')) {
      finalUrl = 'https://meet.jit.si/AlphaCare-Counseling-Session';
    }
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(finalUrl, '_blank', 'noopener,noreferrer');
    } else {
      Alert.alert('Join Meeting', `Opening consultation meeting room:\n${finalUrl}`);
    }
  };

  const getMeetingScheduleState = (dateStr, timeStr) => {
    const dm = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!dm) {
      return { phase: 'upcoming', badgeLabel: 'Scheduled', actionLabel: `Scheduled: ${dateStr || 'TBD'} ${timeStr || ''}`.trim(), canJoin: false };
    }
    const tm = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    let hours = tm ? parseInt(tm[1], 10) : 11;
    const mins = tm ? parseInt(tm[2], 10) : 0;
    const ampm = tm?.[3]?.toUpperCase();
    if (ampm === 'PM' && hours < 12) hours += 12;
    if (ampm === 'AM' && hours === 12) hours = 0;

    const start = new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), hours, mins, 0, 0);
    const startMs = start.getTime();
    const openMs = startMs - 15 * 60 * 1000;
    const endMs = startMs + 60 * 60 * 1000;
    const now = new Date();
    const nowMs = now.getTime();

    if (nowMs > endMs) {
      return {
        phase: 'completed',
        badgeLabel: 'Completed',
        actionLabel: '✓ Session Completed (Past)',
        canJoin: false,
      };
    }

    if (nowMs >= openMs && nowMs <= endMs) {
      return {
        phase: 'live',
        badgeLabel: 'Live / Starting',
        actionLabel: '📹 Join Video Call Now',
        canJoin: true,
      };
    }

    const isToday = start.toDateString() === now.toDateString();
    return {
      phase: 'upcoming',
      badgeLabel: 'Upcoming',
      actionLabel: isToday
        ? `⏰ Opens 15 min before ${timeStr || 'session'}`
        : `🔒 Scheduled for ${dateStr} • ${timeStr || '11:00 AM'}`,
      canJoin: false,
    };
  };

  const scheduledMeetings = (messages || [])
    .map((msg, idx) => {
      const meta = parseMsgMeta(msg);
      if (msg?.message_type !== 'meeting_invite' && !meta?.date) return null;
      return {
        id: msg.id || `meet_${idx}`,
        topic: meta.topic || t('counselorChat.sessionScheduled', 'Wellness & Report Review Session'),
        date: meta.date || (msg.created_at ? new Date(msg.created_at).toISOString().split('T')[0] : 'Scheduled'),
        time: meta.time || '11:00 AM',
        link: meta.link || 'https://meet.jit.si/AlphaCare-Counseling-Session',
        createdAt: msg.created_at || '',
        arrangedBy: targetCounselor.name || 'Counselor',
      };
    })
    .filter(Boolean)
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

  const renderMeetingSideCard = (item) => {
    const mState = getMeetingScheduleState(item.date, item.time);
    const statusPillStyle = mState.phase === 'completed'
      ? styles.meetingStatusCompletedPill
      : mState.phase === 'live'
        ? styles.meetingStatusLivePill
        : styles.meetingSideStatusPill;
    const statusTextStyle = mState.phase === 'completed'
      ? styles.meetingStatusCompletedText
      : mState.phase === 'live'
        ? styles.meetingStatusLiveText
        : styles.meetingSideStatusText;

    return (
      <View key={item.id} style={[styles.meetingSideCard, mState.phase === 'completed' && styles.meetingSideCardPast]}>
        <View style={styles.meetingSideTopRow}>
          <View style={styles.meetingDateChip}>
            <Text style={styles.meetingDateChipText}>📅 {item.date}</Text>
          </View>
          <View style={styles.meetingTimeChip}>
            <Text style={styles.meetingTimeChipText}>⏰ {item.time}</Text>
          </View>
        </View>
        <Text style={styles.meetingSideTopic}>{item.topic}</Text>
        <View style={styles.meetingSideMetaRow}>
          <Text style={styles.meetingSideBy}>With {item.arrangedBy}</Text>
          <View style={statusPillStyle}>
            <Text style={statusTextStyle}>{mState.badgeLabel}</Text>
          </View>
        </View>
        {item.link && mState.canJoin ? (
          <TouchableOpacity
            style={styles.meetingSideJoinBtn}
            onPress={() => openMeetingLink(item.link)}
            activeOpacity={0.85}
          >
            <Text style={styles.meetingSideJoinBtnText}>{mState.actionLabel}</Text>
          </TouchableOpacity>
        ) : (
          <View style={mState.phase === 'completed' ? styles.meetingPastNoteBox : styles.meetingLockedNoteBox}>
            <Text style={mState.phase === 'completed' ? styles.meetingPastNoteText : styles.meetingLockedNoteText}>
              {mState.actionLabel}
            </Text>
          </View>
        )}
      </View>
    );
  };

  const decodeJwtPayload = (jwtToken) => {
    try {
      const parts = String(jwtToken || '').split('.');
      if (parts.length !== 3 || typeof atob !== 'function') return null;
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(escape(atob(b64))));
    } catch (e) {
      return null;
    }
  };

  const getLocalAuthToken = async () => {
    try {
      const readKey = async (k) => {
        let val = await AsyncStorage.getItem(k);
        if (!val && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          val = window.localStorage.getItem(k);
        }
        return val || null;
      };
      const expectedRole = propRole === 'counselor' ? 'counselor' : (propRole === 'child' ? 'child' : null);
      if (expectedRole === 'counselor') {
        const cTok = await readKey('@alphacare_auth_token_counselor');
        if (cTok) return cTok;
      } else if (expectedRole === 'child') {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
          const tabTok = window.sessionStorage.getItem('@alphacare_tab_auth_token_child');
          if (tabTok) return tabTok;
        }
        const chTok = await readKey('@alphacare_auth_token_child');
        if (chTok) return chTok;
      } else {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
          const tabTok = window.sessionStorage.getItem('@alphacare_tab_auth_token_child');
          if (tabTok) return tabTok;
        }
        const chTok = await readKey('@alphacare_auth_token_child');
        if (chTok) return chTok;
      }
      const genericTok = await readKey('@alphacare_auth_token');
      if (genericTok && expectedRole) {
        const payload = decodeJwtPayload(genericTok);
        const tokRole = String(payload?.role || '').toLowerCase();
        if (tokRole && tokRole !== expectedRole && tokRole !== 'admin') {
          return null;
        }
      }
      return genericTok || null;
    } catch (e) {
      return null;
    }
  };

  const purgeLegacyPollutedChatKeys = async (sId = null) => {
    const legacyKeys = ['@alphacare_active_counselor_chat', '@alphacare_counselor_messages'];
    if (sId) legacyKeys.push(`@alphacare_counselor_messages_${sId}`);
    for (const k of legacyKeys) {
      try { await AsyncStorage.removeItem(k); } catch (e) { }
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        try { window.localStorage.removeItem(k); } catch (e) { }
      }
    }
  };

  const belongsToConversationPair = (msg, activeCounselorId, activeChildId) => {
    if (!msg || (!msg.message && !msg.message_type)) return false;
    if (msg.counselor_id && String(msg.counselor_id) !== String(activeCounselorId)) return false;
    if (msg.child_id && String(msg.child_id) !== String(activeChildId)) return false;
    if (String(msg.id || '').startsWith('welcome_') && msg.sender_id && String(msg.sender_id) !== String(activeCounselorId)) {
      return false;
    }
    return true;
  };

  // Helper to ensure child names are never counselor/placeholders
  const isInvalidChildName = (name) => {
    if (!name || typeof name !== 'string') return true;
    const n = name.trim().toLowerCase();
    return (
      n === 'friend' ||
      n === 'student' ||
      n === 'child' ||
      n === 'patient' ||
      n.includes('veda') ||
      n.includes('siddi') ||
      n.includes('counselor') ||
      n.includes('parent') ||
      n.includes('dr.')
    );
  };

  // Meeting schedule modal state
  const [isMeetingModalVisible, setIsMeetingModalVisible] = useState(false);
  const [meetingDate, setMeetingDate] = useState(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString().split('T')[0];
  });
  const [meetingTime, setMeetingTime] = useState('11:00 AM');
  const [meetingTopic, setMeetingTopic] = useState('Wellness & Report Review Session');
  const [meetingLink, setMeetingLink] = useState(() => `https://meet.jit.si/AlphaCare-Session-${Math.floor(100000 + Math.random() * 900000)}`);
  const [isSchedulingMeeting, setIsSchedulingMeeting] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [chatMeetingAvail, setChatMeetingAvail] = useState({
    loading: false,
    is_off: false,
    free_slots: ['09:00 AM', '10:00 AM', '11:00 AM', '02:00 PM', '03:00 PM', '04:00 PM'],
    open_slots: ['09:00 AM', '10:00 AM', '11:00 AM', '02:00 PM', '03:00 PM', '04:00 PM'],
    booked_slots: [],
  });

  const parseMeetingMinutes = (timeStr) => {
    const m = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    const mer = (m[3] || '').toUpperCase();
    if (mer === 'PM' && h < 12) h += 12;
    if (mer === 'AM' && h === 12) h = 0;
    return h * 60 + min;
  };

  const buildMeetingIso = (dateStr, timeStr) => {
    const mins = parseMeetingMinutes(timeStr);
    const h = mins !== null ? Math.floor(mins / 60) : 11;
    const min = mins !== null ? mins % 60 : 0;
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) {
      const [y, mo, d] = dateStr.split('-').map(Number);
      return new Date(y, mo - 1, d, h, min, 0, 0).toISOString();
    }
    return new Date().toISOString();
  };

  const fetchChatMeetingAvailability = async (dateStr = meetingDate) => {
    if (!dateStr) return;
    setChatMeetingAvail((prev) => ({ ...prev, loading: true }));
    try {
      const localToken = await getLocalAuthToken();
      const token = localToken || (await supabase.auth.getSession()).data?.session?.access_token;
      if (!token) return;
      const cId = targetCounselor?.id || currentUser?.id || '';
      const qs = new URLSearchParams({ date: dateStr });
      if (cId) qs.append('counselorId', cId);
      const res = await fetch(`${getApiHost()}/api/counselor/availability?${qs.toString()}`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setChatMeetingAvail({
          loading: false,
          is_off: Boolean(json.is_off),
          free_slots: Array.isArray(json.free_slots) ? json.free_slots : [],
          open_slots: Array.isArray(json.open_slots) ? json.open_slots : [],
          booked_slots: Array.isArray(json.booked_slots) ? json.booked_slots : [],
        });
        return;
      }
    } catch (e) {
      console.log('Chat availability check note:', e.message);
    }
    setChatMeetingAvail((prev) => ({ ...prev, loading: false }));
  };

  useEffect(() => {
    if (isMeetingModalVisible && meetingDate) {
      fetchChatMeetingAvailability(meetingDate);
    }
  }, [isMeetingModalVisible, meetingDate]);

  const scrollViewRef = useRef(null);

  // Fetch only counselors that have been verified & approved by Admin
  const fetchApprovedCounselors = async () => {
    setIsLoadingApproved(true);
    try {
      let allApps = [];
      try {
        const beRes = await fetch(`${getApiHost()}/api/counselors/approved`).catch(() => null);
        if (beRes && beRes.ok) {
          const beData = await beRes.json().catch(() => null);
          if (Array.isArray(beData?.counselors)) {
            allApps = [...beData.counselors];
          }
        }
      } catch (beErr) { }

      const localToken = await getLocalAuthToken();
      if (!localToken) {
        try {
          const { data } = await supabase
            .from('counselor_profiles')
            .select('*')
            .order('created_at', { ascending: false });
          if (data && data.length > 0) {
            const existingIds = new Set(allApps.map(a => a.user_id));
            allApps = [...allApps, ...data.filter(d => !existingIds.has(d.user_id))];
          }
        } catch (dbErr) {
          console.log('Counselor profiles fetch note:', dbErr);
        }
      }

      // Check local storage for additional/offline applications
      try {
        const stored = await AsyncStorage.getItem('@alphacare_counselor_applications');
        let localApps = stored ? JSON.parse(stored) : [];
        if (!Array.isArray(localApps) && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          const browserStored = window.localStorage.getItem('@alphacare_counselor_applications');
          localApps = browserStored ? JSON.parse(browserStored) : [];
        }
        if (Array.isArray(localApps)) {
          const existingIds = new Set(allApps.map(a => a.user_id));
          allApps = [...allApps, ...localApps.filter(a => !existingIds.has(a.user_id))];
        }
      } catch (e) { }

      // Check admin approved list from @alphacare_approved_counselors
      let localApproved = [];
      try {
        const stored = await AsyncStorage.getItem('@alphacare_approved_counselors');
        let parsed = stored ? JSON.parse(stored) : [];
        if (!Array.isArray(parsed) && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          const browserStored = window.localStorage.getItem('@alphacare_approved_counselors');
          parsed = browserStored ? JSON.parse(browserStored) : [];
        }
        if (Array.isArray(parsed)) localApproved = parsed;
      } catch (e) { }

      const counselorMap = new Map();

      // Filter from all applications — ONLY INCLUDE ADMIN-APPROVED COUNSELORS!
      allApps.forEach(c => {
        const key = c.user_id || c.email?.toLowerCase();
        if (!key) return;

        const isApproved =
          c.application_status === 'approved' ||
          localApproved.some(item => {
            if (typeof item === 'string') return item === c.user_id;
            return item?.userId === c.user_id || (item?.email && c.email && item.email.toLowerCase() === c.email.toLowerCase());
          });

        if (isApproved) {
          counselorMap.set(key, {
            user_id: c.user_id || key,
            name: c.full_name || c.name || 'Approved Counselor',
            full_name: c.full_name || c.name || 'Approved Counselor',
            qualification: c.qualification || 'Licensed Child Psychologist',
            specialization: c.specialization || 'Child & Adolescent Mental Wellbeing',
            experience: c.experience ? (String(c.experience).includes('year') ? c.experience : `${c.experience} years`) : '5+ years',
            application_status: 'approved',
            email: c.email || '',
            avatar: '🧑‍⚕️'
          });
        }
      });

      setApprovedCounselors(Array.from(counselorMap.values()));
    } catch (err) {
      console.log('Error fetching approved counselors:', err);
    } finally {
      setIsLoadingApproved(false);
    }
  };

  // Link selected counselor for this child
  const handleLinkCounselor = async (counselor) => {
    try {
      const activeChildId = childId || currentUser?.id || 'child_user';
      const counselorObj = {
        id: counselor.user_id,
        name: counselor.full_name || counselor.name,
        qualification: counselor.qualification || 'Certified Clinical Counselor',
        experience: counselor.experience || 'Licensed Practitioner',
        specialization: counselor.specialization || 'Child & Adolescent Emotional Wellbeing'
      };

      setTargetCounselor(counselorObj);
      setShowCounselorDirectory(false);

      // Persist the link strictly per-child (never share unscoped across different students)
      const linkKey = `@alphacare_linked_counselor_${activeChildId}`;
      await AsyncStorage.setItem(linkKey, JSON.stringify(counselorObj));
      await AsyncStorage.removeItem('@alphacare_linked_counselor').catch(() => {});
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(linkKey, JSON.stringify(counselorObj));
        window.localStorage.removeItem('@alphacare_linked_counselor');
      }

      // Upsert in Supabase counselor_child_assignments when using Supabase session
      const localToken = await getLocalAuthToken();
      if (!localToken) {
        try {
          if (currentUser?.id && counselor.user_id) {
            await supabase.from('counselor_child_assignments').upsert(
              {
                counselor_id: counselor.user_id,
                child_id: currentUser.id,
                status: 'active'
              },
              { onConflict: 'counselor_id,child_id' }
            );
          }
        } catch (dbErr) {
          console.log('Assignment upsert note:', dbErr);
        }
      }

      // Clear legacy unscoped chat keys & reset UI before loading this counselor's isolated thread
      await purgeLegacyPollutedChatKeys(activeChildId);
      setMessages([]);

      // Load or initialize pair-scoped chat messages with this counselor
      const specificKey = `@chat_${counselor.user_id}_${activeChildId}`;
      let cached = await AsyncStorage.getItem(specificKey);
      if (!cached && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        cached = window.localStorage.getItem(specificKey);
      }
      let localMsgs = cached ? JSON.parse(cached) : [];
      localMsgs = Array.isArray(localMsgs)
        ? localMsgs.filter((m) => belongsToConversationPair(m, counselor.user_id, activeChildId))
        : [];

      // Check backend pair history before generating welcome message
      let backendMsgs = [];
      try {
        const authTok = localToken || (await supabase.auth.getSession()).data?.session?.access_token;
        if (authTok) {
          const histRes = await fetch(
            `${getApiHost()}/api/counselor-chat/messages?counselorId=${encodeURIComponent(counselor.user_id)}&childId=${encodeURIComponent(activeChildId)}`,
            { headers: { 'Authorization': `Bearer ${authTok}`, 'Content-Type': 'application/json' } }
          );
          if (histRes.ok) {
            const histJson = await histRes.json();
            if (Array.isArray(histJson?.messages)) {
              backendMsgs = histJson.messages;
            }
          }
        }
      } catch (beErr) { }

      if (localMsgs.length === 0 && backendMsgs.length === 0) {
        const displayNameForWelcome =
          (currentUser?.user_metadata?.full_name && !isInvalidChildName(currentUser.user_metadata.full_name) ? currentUser.user_metadata.full_name : '') ||
          (!isInvalidChildName(resolvedChildName) ? resolvedChildName : 'there');
        const welcomeMsg = {
          id: `welcome_${counselor.user_id}_${activeChildId}_${Date.now()}`,
          counselor_id: counselor.user_id,
          child_id: activeChildId,
          sender_id: counselor.user_id,
          sender_role: 'counselor',
          message_type: 'text',
          message: `Hello ${displayNameForWelcome}! I am ${counselorObj.name}, your verified counselor approved by AlphaCare Admin. I am here to support you in a safe, confidential space. How can I help you today?`,
          created_at: new Date().toISOString()
        };
        localMsgs = [welcomeMsg];
        await saveMessagesAcrossKeys(localMsgs, specificKey, counselor.user_id, activeChildId);
      } else if (backendMsgs.length > localMsgs.length) {
        localMsgs = backendMsgs;
      }

      setMessages(localMsgs);
      await fetchMessages(false, localMsgs, counselor.user_id, activeChildId);
    } catch (err) {
      console.log('Error linking counselor:', err);
    }
  };

  // Strict pair-scoped storage key generation (never shares history across counselors or students)
  const getCandidateChatKeys = (cId, sId) => {
    const cleanCId = cId || targetCounselor.id || counselorId || '';
    const cleanSId = sId || childId || '';
    if (!cleanCId || !cleanSId) return [];
    return [
      `@chat_${cleanCId}_${cleanSId}`,
      `@chat_${cleanSId}_${cleanCId}`,
    ];
  };

  useEffect(() => {
    fetchApprovedCounselors();
    initChat();
  }, []);

  useEffect(() => {
    // 1. Real-time background polling interval
    const interval = setInterval(() => {
      fetchMessages(false);
    }, 2000);

    // 2. Instant cross-tab real-time sync on Web via storage and custom events
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const handleWebSync = (e) => {
        if (!e?.key || e.key.includes('@chat') || e.key.includes('@alphacare_chat') || e.key.includes('@alphacare_counselor')) {
          fetchMessages(false);
        }
      };
      window.addEventListener('storage', handleWebSync);
      window.addEventListener('alphacare_chat_sync', handleWebSync);
      return () => {
        clearInterval(interval);
        window.removeEventListener('storage', handleWebSync);
        window.removeEventListener('alphacare_chat_sync', handleWebSync);
      };
    }

    return () => clearInterval(interval);
  }, [childId, targetCounselor.id, counselorId]);

  useEffect(() => {
    scrollViewRef.current?.scrollToEnd({ animated: true });
  }, [messages]);

  const initChat = async () => {
    try {
      const isAllowed = await enforceScreenRole(navigation, ['child', 'counselor', 'admin']);
      if (!isAllowed) return;

      setIsLoading(true);

      // Resolve authenticated or session user safely
      const localToken = await getLocalAuthToken();
      let user = null;
      if (localToken) {
        const payload = decodeJwtPayload(localToken);
        if (payload?.sub) {
          user = {
            id: payload.sub,
            email: payload.email || '',
            user_metadata: {
              role: payload.role || propRole || 'child',
              full_name: payload.name || ''
            }
          };
        }
      }
      if (!user) {
        try {
          const { data } = await supabase.auth.getUser();
          user = data?.user;
        } catch (authErr) { }
      }

      const activeRole = await getActiveUserRole();
      const detectedRole = propRole || (activeRole === 'child' ? 'child' : (user?.user_metadata?.role || (user?.id === counselorId ? 'counselor' : (activeRole || 'child'))));
      setUserRole(detectedRole);

      if (!user) {
        const isCounselor = detectedRole === 'counselor';
        let activeName = isCounselor ? 'Counselor' : (propChildName || 'Child');
        let activeEmail = '';
        if (!isCounselor) {
          activeName = (await AsyncStorage.getItem('@alphacare_active_user_name').catch(() => null)) || activeName;
          activeEmail = (await AsyncStorage.getItem('@alphacare_active_user_email').catch(() => null)) || '';
        }
        user = {
          id: isCounselor ? (counselorId || 'counselor_local') : (propChildId || activeEmail || 'child_local'),
          email: activeEmail,
          user_metadata: {
            role: isCounselor ? 'counselor' : 'child',
            full_name: activeName
          }
        };
      }
      setCurrentUser(user);
      await purgeLegacyPollutedChatKeys(propChildId || user.id);

      let effectiveChildId = propChildId;
      if (detectedRole === 'child') {
        effectiveChildId = user.id;
        setChildId(user.id);

        // Resolve real child name strictly from verified identity / user-scoped cache (never leak prior user cache)
        const meta = user?.user_metadata || {};
        const verifiedTokenName = [meta.nickname, meta.full_name, meta.name, meta.username]
          .find((n) => n && !isInvalidChildName(n));

        let scopedNickname = null;
        try {
          if (user?.id) {
            scopedNickname = await AsyncStorage.getItem(`@alphacare_child_nickname_${user.id}`);
            if (!scopedNickname && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
              scopedNickname = window.localStorage.getItem(`@alphacare_child_nickname_${user.id}`);
            }
          }
        } catch (nickErr) { }

        let childRealName = (propChildName && !isInvalidChildName(propChildName))
          ? propChildName
          : (scopedNickname && !isInvalidChildName(scopedNickname))
            ? scopedNickname
            : verifiedTokenName || null;

        if (!childRealName && user?.email && !String(user.email).toLowerCase().endsWith('@child.alphacare.internal')) {
          const emailPrefix = String(user.email).split('@')[0];
          if (emailPrefix && !isInvalidChildName(emailPrefix)) childRealName = emailPrefix;
        }

        if (!childRealName) {
          try {
            const childProf = await AsyncStorage.getItem('@alphacare_child_profile_settings');
            if (childProf) {
              const cp = JSON.parse(childProf);
              const matchesUser = (cp.userId && String(cp.userId) === String(user.id)) ||
                (user?.email && cp.email && String(cp.email).toLowerCase() === String(user.email).toLowerCase());
              if (matchesUser && cp.name && !isInvalidChildName(cp.name)) {
                childRealName = cp.name;
              }
            }
          } catch (nameErr) { }
        }

        const finalChildName = childRealName || 'Student';
        setResolvedChildName(finalChildName);

        // Check strictly per-child linked counselor (never inherit another child's unscoped counselor)
        let linkedCounselor = null;
        try {
          let storedLink = await AsyncStorage.getItem(`@alphacare_linked_counselor_${user.id}`);
          if (!storedLink && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
            storedLink = window.localStorage.getItem(`@alphacare_linked_counselor_${user.id}`);
          }
          if (storedLink) {
            const parsed = JSON.parse(storedLink);
            if (parsed?.id && parsed?.name) {
              linkedCounselor = parsed;
            }
          }

          // If route explicitly passed a counselor, persist strictly under this child's key
          if (!linkedCounselor && counselorId && counselorName && counselorName !== 'Counselor') {
            linkedCounselor = {
              id: counselorId,
              name: counselorName,
              qualification: 'Certified Clinical Counselor',
              experience: 'Licensed Practitioner',
              specialization: 'Child & Adolescent Emotional Wellbeing'
            };
          }

          // Check Supabase active assignment only when using Supabase session
          if (!linkedCounselor && !localToken) {
            try {
              const { data: assignment } = await supabase
                .from('counselor_child_assignments')
                .select('counselor_id, status')
                .eq('child_id', user.id)
                .eq('status', 'active')
                .maybeSingle();

              if (assignment?.counselor_id) {
                const { data: profile } = await supabase
                  .from('counselor_profiles')
                  .select('*')
                  .eq('user_id', assignment.counselor_id)
                  .maybeSingle();

                if (profile) {
                  linkedCounselor = {
                    id: profile.user_id,
                    name: profile.full_name || 'Assigned Counselor',
                    qualification: profile.qualification || 'Certified Clinical Counselor',
                    experience: profile.experience || 'Licensed Practitioner',
                    specialization: profile.specialization || 'Child & Adolescent Emotional Wellbeing'
                  };
                }
              }
            } catch (assignErr) { }
          }
        } catch (linkErr) {
          console.log('Error checking linked counselor:', linkErr);
        }

        if (linkedCounselor) {
          setTargetCounselor(linkedCounselor);
          setShowCounselorDirectory(false);
          const loadedMsgs = await fetchMessages(false, null, linkedCounselor.id, user.id, finalChildName);
          if (!loadedMsgs || loadedMsgs.length === 0) {
            const freshWelcome = {
              id: `welcome_${linkedCounselor.id}_${user.id}_${Date.now()}`,
              counselor_id: linkedCounselor.id,
              child_id: user.id,
              sender_id: linkedCounselor.id,
              sender_role: 'counselor',
              message_type: 'text',
              message: `Hello ${finalChildName}! I am ${linkedCounselor.name}, your verified counselor approved by AlphaCare Admin. I am here to support you in a safe, confidential space. How can I help you today?`,
              created_at: new Date().toISOString()
            };
            setMessages([freshWelcome]);
            await saveMessagesAcrossKeys([freshWelcome], `@chat_${linkedCounselor.id}_${user.id}`, linkedCounselor.id, user.id);
          }
        } else {
          // NO COUNSELOR LINKED YET: Show the Approved Counselors Directory immediately!
          setTargetCounselor({ id: null, name: '', qualification: '', experience: '', specialization: '' });
          setShowCounselorDirectory(true);
          await fetchApprovedCounselors();
        }
      } else {
        // Counselor viewing — resolve child name & counselor identity cleanly
        effectiveChildId = effectiveChildId || 'student_case';
        setChildId(effectiveChildId);

        const foundName = (propChildName && !isInvalidChildName(propChildName)) ? propChildName : null;
        const finalFoundName = foundName || 'Student';
        setResolvedChildName(finalFoundName);

        // Prepopulate counselor's targetCounselor with verified profile info
        const counselorObj = {
          id: counselorId || user?.id || 'counselor_assigned',
          name: counselorName || user?.user_metadata?.full_name || 'Approved Child Counselor',
          qualification: 'Clinical Psychologist',
          experience: 'Certified',
          specialization: 'Youth Wellbeing & Mindfulness'
        };
        setTargetCounselor(counselorObj);

        await fetchMessages(false, null, counselorObj.id, effectiveChildId, finalFoundName);
      }
    } catch (e) {
      console.log('Error initializing chat:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const saveMessagesAcrossKeys = async (msgs, specificKeyOverride = null, cIdOverride = null, sIdOverride = null) => {
    try {
      const activeChild = sIdOverride || childId || currentUser?.id || '';
      const activeCounselor = cIdOverride || targetCounselor.id || counselorId || '';
      if (!activeChild || !activeCounselor) return;

      const scopedMsgs = (Array.isArray(msgs) ? msgs : []).filter((m) =>
        belongsToConversationPair(m, activeCounselor, activeChild)
      );
      const candidateKeys = getCandidateChatKeys(activeCounselor, activeChild);
      if (specificKeyOverride && !candidateKeys.includes(specificKeyOverride)) {
        candidateKeys.push(specificKeyOverride);
      }

      const jsonStr = JSON.stringify(scopedMsgs);
      for (const key of candidateKeys) {
        await AsyncStorage.setItem(key, jsonStr);
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(key, jsonStr);
        }
      }

      // Web cross-tab real-time sync notification
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        try {
          window.dispatchEvent(new CustomEvent('alphacare_chat_sync', { detail: { msgs: scopedMsgs, counselorId: activeCounselor, childId: activeChild } }));
          window.localStorage.setItem('@alphacare_chat_sync_ping', String(Date.now()));
        } catch (we) { }
      }
    } catch (err) {
      console.log('Error caching messages:', err);
    }
  };

  const fetchMessages = async (showLoading = false, fallbackMsgs = null, cId = null, sId = null, overrideChildName = null) => {
    if (showLoading) setIsLoading(true);
    const activeCounselorId = cId || targetCounselor.id || counselorId || '';
    const activeChildId = sId || childId || '';

    if (!activeCounselorId || !activeChildId) {
      if (showLoading) setIsLoading(false);
      return;
    }

    try {
      const msgMap = new Map();
      const candidateKeys = getCandidateChatKeys(activeCounselorId, activeChildId);

      // Gather strictly pair-scoped messages from candidate keys (never scan other counselors' keys)
      for (const key of candidateKeys) {
        let cached = await AsyncStorage.getItem(key);
        if (!cached && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          cached = window.localStorage.getItem(key);
        }
        if (cached) {
          try {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed)) {
              parsed.forEach(m => {
                if (belongsToConversationPair(m, activeCounselorId, activeChildId)) {
                  const uniqueKey = m.id || `${m.created_at}_${m.message}`;
                  if (!msgMap.has(uniqueKey)) {
                    msgMap.set(uniqueKey, m);
                  }
                }
              });
            }
          } catch (pe) { }
        }
      }

      // Include fallback messages if they belong to this exact pair
      if (fallbackMsgs && Array.isArray(fallbackMsgs)) {
        fallbackMsgs.forEach(m => {
          if (belongsToConversationPair(m, activeCounselorId, activeChildId)) {
            const uniqueKey = m.id || `${m.created_at}_${m.message}`;
            if (!msgMap.has(uniqueKey)) msgMap.set(uniqueKey, m);
          }
        });
      }

      // Fetch pair-scoped conversation from backend (syncs cleanly across Child & Counselor tabs/devices)
      const localToken = await getLocalAuthToken();
      let authToken = localToken;
      if (!authToken) {
        try {
          authToken = (await supabase.auth.getSession()).data?.session?.access_token || null;
        } catch (se) { }
      }

      if (authToken) {
        try {
          const apiRes = await fetch(
            `${getApiHost()}/api/counselor-chat/messages?counselorId=${encodeURIComponent(activeCounselorId)}&childId=${encodeURIComponent(activeChildId)}`,
            {
              headers: {
                'Authorization': `Bearer ${authToken}`,
                'Content-Type': 'application/json'
              }
            }
          );
          if (apiRes.ok) {
            const apiJson = await apiRes.json();
            if (Array.isArray(apiJson?.messages)) {
              apiJson.messages.forEach(bm => {
                if (belongsToConversationPair(bm, activeCounselorId, activeChildId)) {
                  const uniqueKey = bm.id || `${bm.created_at}_${bm.message}`;
                  msgMap.set(uniqueKey, bm);
                }
              });
            }
          }
        } catch (apiErr) { }
      }

      // Query Supabase directly only when using Supabase UUID session
      const isUuid = (val) => /^[0-9a-f-]{36}$/i.test(String(val || ''));
      if (!localToken && isUuid(activeCounselorId) && isUuid(activeChildId)) {
        try {
          const { data, error } = await supabase
            .from('counselor_messages')
            .select('*')
            .eq('counselor_id', activeCounselorId)
            .eq('child_id', activeChildId)
            .order('created_at', { ascending: true });
          if (!error && data && data.length > 0) {
            data.forEach(dbm => {
              if (belongsToConversationPair(dbm, activeCounselorId, activeChildId)) {
                const uniqueKey = dbm.id || `${dbm.created_at}_${dbm.message}`;
                msgMap.set(uniqueKey, dbm);
              }
            });
          }
        } catch (dbErr) { }
      }

      const activeNameForWelcome = (overrideChildName && !isInvalidChildName(overrideChildName))
        ? overrideChildName
        : (!isInvalidChildName(resolvedChildName) ? resolvedChildName : null);

      const combined = Array.from(msgMap.values()).map((msg) => {
        if (
          activeNameForWelcome &&
          String(msg?.id || '').startsWith('welcome_') &&
          typeof msg?.message === 'string' &&
          /^Hello\s+[^!]+!\s+I am\s+/i.test(msg.message)
        ) {
          return {
            ...msg,
            message: msg.message.replace(/^Hello\s+[^!]+!/i, `Hello ${activeNameForWelcome}!`),
          };
        }
        return msg;
      });
      combined.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      setMessages(combined);
      return combined;
    } catch (e) {
      console.log('Error fetching messages:', e);
      return [];
    } finally {
      if (showLoading) setIsLoading(false);
    }
  };

  const handleSendMessage = async () => {
    const trimmed = inputMessage.trim();
    if (!trimmed || isSending) return;

    setIsSending(true);
    setInputMessage('');

    const activeCounselorId = userRole === 'counselor' ? (counselorId || targetCounselor.id) : targetCounselor.id;
    const activeChildId = userRole === 'child' ? (currentUser?.id || childId) : childId;
    if (!activeCounselorId || !activeChildId) {
      setIsSending(false);
      return;
    }

    const newMsg = {
      id: 'msg_' + Date.now(),
      counselor_id: activeCounselorId,
      child_id: activeChildId,
      sender_id: currentUser?.id || (userRole === 'counselor' ? activeCounselorId : activeChildId),
      sender_role: userRole,
      message_type: 'text',
      message: trimmed,
      created_at: new Date().toISOString()
    };

    // Optimistic UI update across pair-scoped storage keys
    const updated = [...messages, newMsg];
    setMessages(updated);
    await saveMessagesAcrossKeys(updated, null, activeCounselorId, activeChildId);

    try {
      const localToken = await getLocalAuthToken();
      const token = localToken || (await supabase.auth.getSession()).data?.session?.access_token;

      if (token) {
        const apiHost = getApiHost();
        await fetch(`${apiHost}/api/counselor-chat/messages`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(newMsg)
        });
      }

      if (!localToken && /^[0-9a-f-]{36}$/i.test(String(activeCounselorId)) && /^[0-9a-f-]{36}$/i.test(String(activeChildId))) {
        await supabase.from('counselor_messages').insert({
          counselor_id: newMsg.counselor_id,
          child_id: newMsg.child_id,
          sender_id: newMsg.sender_id,
          sender_role: newMsg.sender_role,
          message_type: 'text',
          message: newMsg.message,
          created_at: newMsg.created_at
        });
      }

      // M10: Dispatch in-app notification to the message recipient
      const recipientId = userRole === 'child' ? newMsg.counselor_id : newMsg.child_id;
      if (token) {
        const apiHost = getApiHost();
        await fetch(`${apiHost}/api/notifications/trigger-alert`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            event_type: userRole === 'child' ? 'child_message' : 'counselor_message',
            details: {
              recipient_id: recipientId,
              sender_role: userRole,
              sender_name: userRole === 'child' ? resolvedChildName : (targetCounselor.name || 'Counselor')
            }
          })
        });
      }
    } catch (err) {
      console.log('Saved to local storage, db insert note:', err);
    } finally {
      setIsSending(false);
    }
  };

  const handleScheduleMeeting = async () => {
    if (!meetingDate) {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.alert('Date Required: Please choose a date for the meeting.');
      } else {
        Alert.alert('Date Required', 'Please choose a date for the meeting.');
      }
      return;
    }

    setIsSchedulingMeeting(true);
    try {
      const currentMeetingTopic = meetingTopic || 'Wellness & Report Review Session';
      const currentMeetingTime = meetingTime || '11:00 AM';
      const currentMeetingLink = meetingLink || 'https://meet.google.com/alphacare-session';
      const scheduledDateTime = buildMeetingIso(meetingDate, currentMeetingTime);
      const requestedMins = parseMeetingMinutes(currentMeetingTime);

      // Client-side overlap guard against known booked slots & chat invites
      const bookedConflict = (chatMeetingAvail.booked_slots || []).find((b) => {
        const bMins = parseMeetingMinutes(b.time);
        return requestedMins !== null && bMins !== null && Math.abs(requestedMins - bMins) < 60;
      });
      if (bookedConflict) {
        const conflictMsg = `Time overlap! ${meetingDate} at ${bookedConflict.time} is already booked (${bookedConflict.childName}). Please select an open time slot.`;
        if (Platform.OS === 'web' && typeof window !== 'undefined') window.alert(conflictMsg);
        else Alert.alert('Time Overlap', conflictMsg);
        setIsSchedulingMeeting(false);
        return;
      }

      const meetingMsg = {
        id: 'meet_' + Date.now(),
        counselor_id: targetCounselor.id || currentUser?.id,
        child_id: childId,
        sender_id: currentUser?.id,
        sender_role: userRole,
        message_type: 'meeting_invite',
        message: `🗓️ Counselor arranged a session for you: ${currentMeetingTopic}`,
        metadata: {
          topic: currentMeetingTopic,
          date: meetingDate,
          time: currentMeetingTime,
          link: currentMeetingLink
        },
        created_at: new Date().toISOString()
      };

      const localToken = await getLocalAuthToken();
      const token = localToken || (await supabase.auth.getSession()).data?.session?.access_token;

      // Validate & persist on backend FIRST so 409 overlaps abort before local save
      if (token) {
        try {
          const beRes = await fetch(`${getApiHost()}/api/counselor-chat/messages`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(meetingMsg)
          });
          const beJson = await beRes.json().catch(() => null);
          if (!beRes.ok) {
            const errMsg = beJson?.error || 'Could not schedule meeting due to a time conflict.';
            if (Platform.OS === 'web' && typeof window !== 'undefined') window.alert(errMsg);
            else Alert.alert('Schedule Conflict', errMsg);
            fetchChatMeetingAvailability(meetingDate);
            setIsSchedulingMeeting(false);
            return;
          }
        } catch (beErr) { }
      }

      // Insert into appointments local & Supabase cache
      const aptRecord = {
        id: 'apt_' + Date.now(),
        child_id: childId,
        childName: resolvedChildName,
        counselor_id: targetCounselor.id || currentUser?.id,
        preferred_date: meetingDate,
        preferred_time: currentMeetingTime,
        scheduled_at: scheduledDateTime,
        status: 'Confirmed',
        notes: `${currentMeetingTopic} at ${currentMeetingTime}. Link: ${currentMeetingLink}`
      };

      try {
        const storedAptsStr = await AsyncStorage.getItem('@alphacare_appointments');
        let storedApts = storedAptsStr ? JSON.parse(storedAptsStr) : [];
        storedApts.unshift(aptRecord);
        await AsyncStorage.setItem('@alphacare_appointments', JSON.stringify(storedApts));
      } catch (localAptErr) {
        console.log('Local appointments storage error:', localAptErr);
      }

      try {
        await supabase.from('appointments').insert({
          child_id: childId,
          counselor_id: targetCounselor.id || currentUser?.id,
          scheduled_at: scheduledDateTime,
          status: 'Confirmed',
          notes: `${currentMeetingTopic} at ${currentMeetingTime}. Link: ${currentMeetingLink}`
        });
      } catch (aptErr) {
        console.log('Appointments table insert note:', aptErr);
      }

      const updated = [...messages, meetingMsg];
      setMessages(updated);
      await saveMessagesAcrossKeys(updated, null, meetingMsg.counselor_id, meetingMsg.child_id);

      try {
        if (!localToken && /^[0-9a-f-]{36}$/i.test(String(meetingMsg.counselor_id || '')) && /^[0-9a-f-]{36}$/i.test(String(meetingMsg.child_id || ''))) {
          await supabase.from('counselor_messages').insert({
            counselor_id: meetingMsg.counselor_id,
            child_id: meetingMsg.child_id,
            sender_id: meetingMsg.sender_id,
            sender_role: meetingMsg.sender_role,
            message_type: 'meeting_invite',
            message: meetingMsg.message,
            metadata: JSON.stringify(meetingMsg.metadata),
            created_at: meetingMsg.created_at
          });
        }
      } catch (e) {
        console.log('Saved meeting card locally:', e);
      }

      // M10: Dispatch meeting invitation notification to student
      try {
        const apiHost = getApiHost();
        if (token) {
          await fetch(`${apiHost}/api/notifications/trigger-alert`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              event_type: 'meeting_invite',
              details: {
                target_child_id: childId,
                topic: currentMeetingTopic,
                date: meetingDate,
                time: currentMeetingTime
              }
            })
          });
        }
      } catch (notifErr) {
        console.warn('Meeting notification dispatch note:', notifErr.message);
      }

      setIsMeetingModalVisible(false);
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.alert(`Meeting Scheduled! 🗓️\nSession is scheduled for ${meetingDate} at ${currentMeetingTime}. The invite card is posted in your chat.`);
      } else {
        Alert.alert('Meeting Scheduled! 🗓️', `Session is scheduled for ${meetingDate} at ${currentMeetingTime}. The invite card is posted in your chat.`);
      }
    } catch (e) {
      console.log('Schedule meeting error:', e);
      setIsMeetingModalVisible(false);
    } finally {
      setIsSchedulingMeeting(false);
    }
  };

  const otherPersonName = userRole === 'counselor' ? resolvedChildName : (targetCounselor.name || 'Counselor');

  const isShowingDirectory = userRole === 'child' && (!targetCounselor.id || showCounselorDirectory);

  return (
    <View style={styles.appContainer}>
      {userRole === 'child' && (
        <ChildSidebar
          activeTab="Counselor Chat"
          navigation={navigation}
          userName={resolvedChildName}
          isMobileDrawerOpen={isMobileDrawerOpen}
          onCloseMobileDrawer={() => setIsMobileDrawerOpen(false)}
        />
      )}

      <View style={styles.mainArea}>
        <KeyboardAvoidingView
          style={styles.container}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* HEADER BAR */}
          <View style={[styles.header, !isDesktop && styles.headerMobile]}>
            {isDesktop ? (
              <>
                <TouchableOpacity
                  style={styles.backButton}
                  onPress={() => navigation.goBack()}
                >
                  <Text style={styles.backButtonText}>← {t('counselorChat.back', 'Back')}</Text>
                </TouchableOpacity>

                <View style={styles.headerTitleContainer}>
                  <View style={styles.avatarCircle}>
                    <AppIcon name={userRole === 'counselor' ? 'user' : 'counselor'} size={22} color="#7C3AED" strokeWidth={2.2} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.headerTitle} numberOfLines={1}>{otherPersonName}</Text>
                    <Text style={styles.headerSubtitle} numberOfLines={1}>
                      {userRole === 'counselor'
                        ? `${resolvedChildName} • ${t('counselorChat.safeChat', 'AlphaCare Safe Chat')}`
                        : `${targetCounselor.qualification || t('counselorChat.approvedCounselor', 'Approved Counselor')} • ${t('common.appName', 'AlphaCare')}`}
                    </Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <LanguageDropdown variant="compact" />

                  {userRole === 'counselor' ? (
                    <TouchableOpacity
                      style={styles.scheduleBtn}
                      onPress={() => setIsMeetingModalVisible(true)}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <AppIcon name="calendar" size={15} color="#FFFFFF" strokeWidth={2.2} />
                        <Text style={styles.scheduleBtnText}>{t('counselorChat.arrangeMeeting', 'Arrange Meeting')}</Text>
                      </View>
                    </TouchableOpacity>
                  ) : (
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <TouchableOpacity
                        style={{
                          backgroundColor: '#FEE2E2',
                          borderWidth: 1,
                          borderColor: '#FCA5A5',
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 10,
                          flexDirection: 'row',
                          alignItems: 'center',
                        }}
                        onPress={() => {
                          navigation.navigate('ChildDashboard');
                        }}
                        activeOpacity={0.8}
                      >
                        <Text style={{ color: '#991B1B', fontSize: 11, fontWeight: '800' }}>🛡️ Report Concern</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.switchCounselorHeaderBtn}
                        onPress={() => {
                          fetchApprovedCounselors();
                          setShowCounselorDirectory(prev => !prev);
                        }}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.switchCounselorHeaderBtnText}>
                          {showCounselorDirectory && targetCounselor.id ? t('counselorChat.returnToChat', '← Return to Chat') : t('counselorChat.counselors', 'Counselors')}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              </>
            ) : (
              <>
                <View style={styles.mobileHeaderTopRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    {userRole === 'child' && (
                      <TouchableOpacity
                        style={styles.mobileMenuBtn}
                        onPress={() => setIsMobileDrawerOpen(true)}
                        activeOpacity={0.75}
                      >
                        <AppIcon name="menu" size={18} color="#1E293B" strokeWidth={2.2} />
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={[styles.backButton, { paddingHorizontal: 10, paddingVertical: 6 }]}
                      onPress={() => navigation.goBack()}
                    >
                      <Text style={styles.backButtonText}>← {t('counselorChat.back', 'Back')}</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <LanguageDropdown variant="compact" />
                    {!isShowingDirectory && !isSplitDesktop && (
                      <TouchableOpacity
                        style={styles.mobileMeetingsPillBtn}
                        onPress={() => setIsMeetingsModalVisible(true)}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.mobileMeetingsPillText}>📅 {scheduledMeetings.length}</Text>
                      </TouchableOpacity>
                    )}
                    {userRole === 'counselor' ? (
                      <TouchableOpacity
                        style={styles.scheduleBtn}
                        onPress={() => setIsMeetingModalVisible(true)}
                      >
                        <AppIcon name="calendar" size={15} color="#FFFFFF" strokeWidth={2.2} />
                      </TouchableOpacity>
                    ) : (
                      <>
                        <TouchableOpacity
                          style={styles.mobileReportIconBtn}
                          onPress={() => navigation.navigate('ChildDashboard')}
                          activeOpacity={0.8}
                          accessibilityLabel="Report Concern"
                        >
                          <AppIcon name="shield" size={15} color="#B91C1C" strokeWidth={2.2} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.switchCounselorHeaderBtn}
                          onPress={() => {
                            fetchApprovedCounselors();
                            setShowCounselorDirectory(prev => !prev);
                          }}
                          activeOpacity={0.8}
                        >
                          <Text style={styles.switchCounselorHeaderBtnText}>
                            {showCounselorDirectory && targetCounselor.id ? t('counselorChat.returnToChat', '← Chat') : t('counselorChat.counselors', 'Counselors')}
                          </Text>
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                </View>

                {!isShowingDirectory && (
                  <View style={styles.headerTitleContainerMobile}>
                    <View style={styles.avatarCircle}>
                      <AppIcon name={userRole === 'counselor' ? 'user' : 'counselor'} size={20} color="#7C3AED" strokeWidth={2.2} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.headerTitle} numberOfLines={1}>{otherPersonName}</Text>
                      <Text style={styles.headerSubtitle} numberOfLines={1}>
                        {userRole === 'counselor'
                          ? `${resolvedChildName} • ${t('counselorChat.safeChat', 'AlphaCare Safe Chat')}`
                          : `${targetCounselor.qualification || t('counselorChat.approvedCounselor', 'Approved Counselor')} • ${t('common.appName', 'AlphaCare')}`}
                      </Text>
                    </View>
                  </View>
                )}
              </>
            )}
          </View>

          {/* VIEW 1: APPROVED COUNSELORS DIRECTORY (When child needs to link or wants to switch) */}
          {userRole === 'child' && (!targetCounselor.id || showCounselorDirectory) ? (
            <ScrollView style={styles.directoryScroll} contentContainerStyle={styles.directoryContainer}>
              <View style={styles.directoryHeaderBox}>
                <View style={styles.directoryIconWrap}>
                  <Text style={{ fontSize: 36 }}>🩺</Text>
                </View>
                <Text style={styles.directoryMainTitle}>{t('counselorChat.availableCounselors', 'Available Approved Counselors')}</Text>
                <Text style={styles.directorySubTitle}>
                  {t('counselorChat.directorySub', 'Select a verified child counselor to start confidential 1-on-1 support.')}
                </Text>
                <View style={styles.adminVerifiedPill}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <AppIcon name="shield" size={14} color="#059669" strokeWidth={2.2} />
                    <Text style={styles.adminVerifiedPillText}>{t('counselorChat.adminVerified', 'Admin Verified & Real Counselors')}</Text>
                  </View>
                </View>

                {targetCounselor.id ? (
                  <TouchableOpacity
                    style={styles.cancelSwitchBtn}
                    onPress={() => setShowCounselorDirectory(false)}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.cancelSwitchBtnText}>{t('counselorChat.returnToChatWith', { name: targetCounselor.name, defaultValue: `← Return to Chat with ${targetCounselor.name}` })}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {isLoadingApproved ? (
                <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                  <ActivityIndicator size="large" color="#4F46E5" />
                  <Text style={{ marginTop: 12, color: '#64748B', fontSize: 14 }}>
                    {t('counselorChat.loadingCounselors', 'Loading approved counselors...')}
                  </Text>
                </View>
              ) : (
                <View style={styles.directoryCardsList}>
                  {approvedCounselors.map((counselor, idx) => {
                    const isCurrentlyLinked = targetCounselor.id === counselor.user_id;
                    return (
                      <View key={counselor.user_id || idx} style={[styles.directoryItemCard, isCurrentlyLinked && styles.directoryItemCardLinked]}>
                        <View style={styles.directoryCardTopRow}>
                          <View style={styles.directoryAvatarCircle}>
                            <AppIcon name="counselor" size={32} color="#7C3AED" strokeWidth={2} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={styles.directoryNameRow}>
                              <Text style={styles.directoryCounselorName}>{counselor.full_name || counselor.name}</Text>
                              <View style={styles.approvedPill}>
                                <Text style={styles.approvedPillText}>{t('counselorChat.adminApproved', '✓ Admin Approved')}</Text>
                              </View>
                            </View>
                            <Text style={styles.directoryCounselorQual}>{counselor.qualification}</Text>
                            <Text style={styles.directoryCounselorSpec}>{t('counselorChat.specialization', { spec: counselor.specialization, defaultValue: `🎯 Specialization: ${counselor.specialization}` })}</Text>
                            <Text style={styles.directoryCounselorExp}>{t('counselorChat.clinicalExp', { exp: counselor.experience, defaultValue: `⭐ ${counselor.experience} clinical experience` })}</Text>
                          </View>
                        </View>

                        <View style={styles.directoryCardBottomRow}>
                          <View style={styles.liveStatusRow}>
                            <View style={styles.greenDot} />
                            <Text style={styles.liveStatusText}>
                              {isCurrentlyLinked ? t('counselorChat.currentlyLinked', 'Currently Linked with you') : t('counselorChat.availableForChat', 'Available for 1-on-1 Safe Chat')}
                            </Text>
                          </View>
                          <TouchableOpacity
                            style={[styles.linkCounselorBtn, isCurrentlyLinked && styles.linkCounselorBtnActive]}
                            onPress={() => handleLinkCounselor(counselor)}
                            activeOpacity={0.85}
                          >
                            <Text style={styles.linkCounselorBtnText}>
                              {isCurrentlyLinked ? t('counselorChat.connectedOpenChat', '✓ Connected (Open Chat) →') : t('counselorChat.linkStartChat', '🔗 Link & Start Chat →')}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}

                  {approvedCounselors.length === 0 && (
                    <View style={{ padding: 40, alignItems: 'center' }}>
                      <Text style={{ fontSize: 15, color: '#64748B', textAlign: 'center' }}>
                        {t('counselorChat.noCounselorsFound', 'No approved counselors found at the moment. Please check back shortly.')}
                      </Text>
                    </View>
                  )}
                </View>
              )}
            </ScrollView>
          ) : (
            <View style={isSplitDesktop ? styles.chatSplitRow : styles.chatColumn}>
              {/* LEFT / MAIN CHAT COLUMN */}
              <View style={styles.chatColumn}>
              {/* COUNSELOR QUICK PROFILE BANNER (Visible for Student) */}
              {userRole === 'child' && (
                <View style={styles.profileBanner}>
                  {targetCounselor.id ? (
                    <>
                      <View style={styles.counselorHeroCard}>
                        <View style={styles.counselorHeroAvatarBox}>
                          <AppIcon name="counselor" size={30} color="#7C3AED" strokeWidth={2} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                            <Text style={styles.counselorHeroName}>{targetCounselor.name}</Text>
                            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                              <View style={styles.verifiedTag}>
                                <Text style={styles.verifiedTagText}>{t('counselorChat.adminApproved', '✓ Admin Approved')}</Text>
                              </View>
                              <TouchableOpacity
                                style={styles.switchCounselorSmallBtn}
                                onPress={() => {
                                  fetchApprovedCounselors();
                                  setShowCounselorDirectory(true);
                                }}
                                activeOpacity={0.8}
                              >
                                <Text style={styles.switchCounselorSmallBtnText}>{t('counselorChat.change', 'Change')}</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                          <Text style={styles.counselorHeroQual}>
                            {targetCounselor.qualification || 'Certified Clinical Counselor'}
                          </Text>
                          <View style={styles.counselorHeroMetaRow}>
                            <Text style={styles.counselorHeroExp}>{t('counselorChat.clinicalExp', { exp: targetCounselor.experience || 'Licensed Practitioner', defaultValue: `⭐ ${targetCounselor.experience || 'Licensed Practitioner'}` })}</Text>
                            <Text style={styles.counselorHeroDot}>•</Text>
                            <Text style={styles.counselorHeroSpec}>{targetCounselor.specialization || 'Child & Adolescent Emotional Wellbeing'}</Text>
                          </View>
                        </View>
                      </View>
                      <View style={styles.counselorHeroTipBox}>
                        <Text style={styles.counselorHeroTipText}>
                          <Text style={{ fontWeight: '800' }}>{t('counselorChat.directSupport', 'Direct Support Channel:')}</Text> {t('counselorChat.directSupportDesc', { name: targetCounselor.name, defaultValue: `${targetCounselor.name} is available here for confidential guidance and video consultation.` })}
                        </Text>
                      </View>
                    </>
                  ) : (
                    <View style={[styles.counselorHeroCard, { backgroundColor: '#FAF5FF', borderColor: '#DDD6FE' }]}>
                      <View style={[styles.counselorHeroAvatarBox, { backgroundColor: '#EDE9FE' }]}>
                        <AppIcon name="counselor" size={30} color="#7C3AED" strokeWidth={2} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                          <Text style={[styles.counselorHeroName, { color: '#4338CA' }]}>{t('counselorChat.noCounselorLinked', 'No Counselor Linked Yet')}</Text>
                          <View style={styles.verifiedTag}>
                            <Text style={styles.verifiedTagText}>{t('counselorChat.linkRequired', 'Link Required')}</Text>
                          </View>
                        </View>
                        <Text style={[styles.counselorHeroQual, { color: '#64748B', marginTop: 2 }]}>
                          {t('counselorChat.chooseCounselorPrompt', 'Please select an admin-approved counselor from the list below to begin your confidential chat.')}
                        </Text>
                        <TouchableOpacity
                          style={styles.linkBannerBtn}
                          onPress={() => {
                            fetchApprovedCounselors();
                            setShowCounselorDirectory(true);
                          }}
                          activeOpacity={0.85}
                        >
                          <Text style={styles.linkBannerBtnText}>{t('counselorChat.chooseCounselorBelow', '🔗 Choose an Approved Counselor Below ↓')}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>
              )}

              {/* MESSAGES LIST */}
              <ScrollView
                ref={scrollViewRef}
                style={styles.messagesScroll}
                contentContainerStyle={styles.messagesContainer}
              >
                {isLoading ? (
                  <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color="#6E56D6" />
                    <Text style={styles.loadingText}>{t('counselorChat.loadingChat', 'Loading secure chat...')}</Text>
                  </View>
                ) : messages.length === 0 ? (
                  userRole === 'child' && !targetCounselor.id ? (
                    <View style={styles.availableInlineSection}>
                      <View style={styles.availableInlineHeader}>
                        <View>
                          <Text style={styles.availableInlineTitle}>{t('counselorChat.availableCounselors', 'Available Approved Counselors')} 🩺</Text>
                          <Text style={styles.availableInlineSub}>
                            {t('counselorChat.chooseCounselorPrompt', 'Please select an admin-approved counselor from the list below to begin your confidential chat.')}
                          </Text>
                        </View>
                        <View style={styles.inlineAdminBadge}>
                          <Text style={styles.inlineAdminBadgeText}>🛡️ {t('counselorChat.adminApproved', 'Admin Verified')}</Text>
                        </View>
                      </View>

                      {isLoadingApproved ? (
                        <View style={{ paddingVertical: 30, alignItems: 'center' }}>
                          <ActivityIndicator size="large" color="#4F46E5" />
                          <Text style={{ marginTop: 10, color: '#64748B', fontSize: 13 }}>{t('counselorChat.loadingCounselors', 'Loading approved counselors...')}</Text>
                        </View>
                      ) : (
                        <View style={styles.inlineCardsList}>
                          {approvedCounselors.map((counselor, idx) => (
                            <View key={counselor.user_id || idx} style={styles.inlineCounselorCard}>
                              <View style={styles.inlineCounselorTopRow}>
                                <View style={styles.inlineAvatarCircle}>
                                  <AppIcon name="counselor" size={28} color="#7C3AED" strokeWidth={2} />
                                </View>
                                <View style={{ flex: 1 }}>
                                  <View style={styles.inlineNameRow}>
                                    <Text style={styles.inlineCounselorName}>{counselor.full_name || counselor.name}</Text>
                                    <View style={styles.approvedPillSmall}>
                                      <Text style={styles.approvedPillSmallText}>{t('counselorChat.adminApproved', '✓ Admin Approved')}</Text>
                                    </View>
                                  </View>
                                  <Text style={styles.inlineCounselorQual}>{counselor.qualification}</Text>
                                  <Text style={styles.inlineCounselorSpec}>{t('counselorChat.specialization', { spec: counselor.specialization, defaultValue: `🎯 Specialization: ${counselor.specialization}` })}</Text>
                                  <Text style={styles.inlineCounselorExp}>{t('counselorChat.clinicalExp', { exp: counselor.experience, defaultValue: `⭐ ${counselor.experience} clinical experience` })}</Text>
                                </View>
                              </View>

                              <View style={styles.inlineCardBottomRow}>
                                <View style={styles.liveStatusRow}>
                                  <View style={styles.greenDot} />
                                  <Text style={styles.liveStatusText}>{t('counselorChat.availableForChat', 'Available for Safe Chat')}</Text>
                                </View>
                                <TouchableOpacity
                                  style={styles.inlineLinkBtn}
                                  onPress={() => handleLinkCounselor(counselor)}
                                  activeOpacity={0.85}
                                >
                                  <Text style={styles.inlineLinkBtnText}>{t('counselorChat.linkStartChat', '🔗 Link & Start Chat →')}</Text>
                                </TouchableOpacity>
                              </View>
                            </View>
                          ))}

                          {approvedCounselors.length === 0 && (
                            <View style={{ padding: 24, alignItems: 'center' }}>
                              <Text style={{ fontSize: 14, color: '#64748B' }}>{t('counselorChat.loadingCounselors', 'Loading verified counselors list...')}</Text>
                            </View>
                          )}
                        </View>
                      )}
                    </View>
                  ) : (
                    <View style={styles.emptyState}>
                      <View style={{ marginBottom: 12 }}><AppIcon name="chat" size={44} color="#C4B5FD" strokeWidth={1.8} /></View>
                      <Text style={styles.emptyTitle}>{t('counselorChat.emptyTitle', 'Start your confidential conversation')}</Text>
                      <Text style={styles.emptySub}>
                        {userRole === 'child'
                          ? t('counselorChat.emptyChildSub', 'Your counselor can view your shared report and offer tailored guidance or arrange a video meeting.')
                          : t('counselorChat.emptyCounselorSub', 'Greet the student, review their shared check-in, and provide caring mental health support.')}
                      </Text>
                    </View>
                  )
                ) : (
                  messages.map((msg, idx) => {
                    const isMe = msg.sender_role === userRole;
                    const parsedMeta = typeof msg.metadata === 'string' ? JSON.parse(msg.metadata || '{}') : (msg.metadata || {});

                    if (msg.message_type === 'report_share' || msg.reportData || parsedMeta.reportData) {
                      const rep = msg.reportData || parsedMeta.reportData || {};
                      return (
                        <View key={msg.id || idx} style={styles.reportCardBubble}>
                          <View style={styles.reportCardHeader}>
                            <Text style={styles.reportCardBadge}>{t('counselorChat.sharedWellnessReport', '📊 SHARED WELLNESS REPORT')}</Text>
                            <Text style={styles.reportCardDate}>
                              {new Date(msg.created_at).toLocaleDateString()}
                            </Text>
                          </View>
                          <Text style={styles.reportLevelText}>{rep.level || 'Assessment Result'}</Text>
                          <Text style={styles.reportScoreText}>{t('counselorChat.overallStressScore', { score: rep.score || '—', defaultValue: `Overall Stress Score: ${rep.score || '—'}/60` })}</Text>
                          <Text style={styles.reportDescText}>{rep.description || t('counselorChat.checkinSharedDesc', 'Check-in shared with counselor for guidance.')}</Text>
                          <View style={styles.reportTipsBox}>
                            <Text style={styles.reportTipsTitle}>{t('counselorChat.autoInsights', 'Auto-generated Insights:')}</Text>
                            {(rep.tips || [
                              'Routine check-in completed',
                              'Counselor support requested'
                            ]).slice(0, 2).map((tip, i) => (
                              <Text key={i} style={styles.reportTipItem}>• {tip}</Text>
                            ))}
                          </View>
                          <Text style={styles.reportSentBy}>
                            {t('counselorChat.sharedBy', { name: resolvedChildName, defaultValue: `Shared by ${resolvedChildName}` })}
                          </Text>
                        </View>
                      );
                    }

                    if (msg.message_type === 'meeting_invite' || parsedMeta.date) {
                      const mState = getMeetingScheduleState(parsedMeta.date, parsedMeta.time);
                      return (
                        <View key={msg.id || idx} style={styles.meetingCardBubble}>
                          <View style={styles.meetingCardHeader}>
                            <Text style={styles.meetingIcon}>🗓️</Text>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.meetingCardTitle}>{parsedMeta.topic || t('counselorChat.sessionScheduled', 'Counseling Session Scheduled')}</Text>
                              <Text style={styles.meetingCardSub}>{t('counselorChat.guidedConsultation', 'One-on-One Guided Consultation')}</Text>
                            </View>
                            <View style={[styles.confirmedPill, mState.phase === 'completed' && { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}>
                              <Text style={[styles.confirmedPillText, mState.phase === 'completed' && { color: '#475569' }]}>{mState.badgeLabel}</Text>
                            </View>
                          </View>

                          <View style={styles.meetingDetailsBox}>
                            <Text style={styles.meetingDetailRow}>
                              📅 <Text style={{ fontWeight: '800' }}>{t('counselorChat.dateLabel', 'Date:')}</Text> {parsedMeta.date || 'Tomorrow'}
                            </Text>
                            <Text style={styles.meetingDetailRow}>
                              ⏰ <Text style={{ fontWeight: '800' }}>{t('counselorChat.timeLabel', 'Time:')}</Text> {parsedMeta.time || '11:00 AM'}
                            </Text>
                            {parsedMeta.link && mState.canJoin ? (
                              <TouchableOpacity
                                style={{ backgroundColor: '#2563EB', paddingVertical: 11, paddingHorizontal: 18, borderRadius: 10, marginTop: 12, alignItems: 'center' }}
                                onPress={() => openMeetingLink(parsedMeta.link)}
                              >
                                <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>{mState.actionLabel}</Text>
                              </TouchableOpacity>
                            ) : (
                              <View style={[mState.phase === 'completed' ? styles.meetingPastNoteBox : styles.meetingLockedNoteBox, { marginTop: 10 }]}>
                                <Text style={mState.phase === 'completed' ? styles.meetingPastNoteText : styles.meetingLockedNoteText}>
                                  {mState.actionLabel}
                                </Text>
                              </View>
                            )}
                          </View>

                          <Text style={styles.meetingCardFooter}>
                            {t('counselorChat.arrangedBy', { name: targetCounselor.name, defaultValue: `Arranged by Counselor ${targetCounselor.name}` })}
                          </Text>
                        </View>
                      );
                    }

                    // Normal text message
                    return (
                      <View
                        key={msg.id || idx}
                        style={[
                          styles.messageBubble,
                          isMe ? styles.myBubble : styles.otherBubble
                        ]}
                      >
                        <Text style={[styles.bubbleSenderLabel, isMe && { color: '#EDE9FE' }]}>
                          {isMe ? t('counselorChat.you', 'You') : otherPersonName}
                        </Text>
                        <Text style={[styles.messageText, isMe ? styles.myMessageText : styles.otherMessageText]}>
                          {msg.message}
                        </Text>
                        <Text style={[styles.messageTime, isMe ? styles.myMessageTime : styles.otherMessageTime]}>
                          {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </Text>
                      </View>
                    );
                  })
                )}
              </ScrollView>

              {/* INPUT AREA */}
              <View style={styles.inputArea}>
                {userRole === 'counselor' && (
                  <TouchableOpacity
                    style={styles.quickMeetingBtn}
                    onPress={() => setIsMeetingModalVisible(true)}
                    title={t('counselorChat.arrangeMeeting', 'Arrange Meeting')}
                  >
                    <AppIcon name="calendar" size={18} color="#7C3AED" strokeWidth={2.2} />
                  </TouchableOpacity>
                )}
                <TextInput
                  style={styles.textInput}
                  placeholder={userRole === 'child' && !targetCounselor.id ? t('counselorChat.linkFirstPrompt', 'Please link an approved counselor above first...') : t('counselorChat.messagePlaceholder', { name: otherPersonName, defaultValue: `Message ${otherPersonName}...` })}
                  placeholderTextColor="#94A3B8"
                  value={inputMessage}
                  onChangeText={setInputMessage}
                  onSubmitEditing={handleSendMessage}
                />
                <TouchableOpacity
                  style={[styles.sendBtn, (!inputMessage.trim() || isSending) && styles.sendBtnDisabled]}
                  disabled={!inputMessage.trim() || isSending}
                  onPress={handleSendMessage}
                >
                  {isSending ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <AppIcon name="send" size={16} color="#FFFFFF" strokeWidth={2.2} />
                  )}
                </TouchableOpacity>
              </View>
              </View>

              {/* RIGHT SIDE PANEL: MEETINGS DATE & TIME SCHEDULE (Desktop Split) */}
              {isSplitDesktop && (
                <View style={styles.meetingsSidePanel}>
                  <View style={styles.meetingsSideHeader}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <AppIcon name="calendar" size={16} color="#6E56D6" strokeWidth={2.2} />
                        <Text style={styles.meetingsSideTitle}>Meetings History</Text>
                        <View style={styles.meetingsCountBadge}>
                          <Text style={styles.meetingsCountBadgeText}>{scheduledMeetings.length}</Text>
                        </View>
                      </View>
                      <Text style={styles.meetingsSideSub} numberOfLines={1}>
                        Date & time schedule with {otherPersonName}
                      </Text>
                    </View>
                    {userRole === 'counselor' && (
                      <TouchableOpacity
                        style={styles.meetingsMiniAddBtn}
                        onPress={() => setIsMeetingModalVisible(true)}
                      >
                        <Text style={styles.meetingsMiniAddText}>+ New</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  <ScrollView style={styles.meetingsSideScroll} contentContainerStyle={styles.meetingsSideList}>
                    {scheduledMeetings.length === 0 ? (
                      <View style={styles.meetingsEmptyCard}>
                        <Text style={{ fontSize: 28, marginBottom: 6 }}>🗓️</Text>
                        <Text style={styles.meetingsEmptyTitle}>No meetings scheduled yet</Text>
                        <Text style={styles.meetingsEmptySub}>
                          {userRole === 'counselor'
                            ? 'Arrange a 1-on-1 session to track upcoming and past meeting dates & times here.'
                            : 'Scheduled video meetings with your counselor will appear here with exact date & time.'}
                        </Text>
                        {userRole === 'counselor' && (
                          <TouchableOpacity
                            style={styles.meetingsEmptyBtn}
                            onPress={() => setIsMeetingModalVisible(true)}
                          >
                            <Text style={styles.meetingsEmptyBtnText}>+ Arrange Meeting</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    ) : (
                      scheduledMeetings.map((item) => renderMeetingSideCard(item))
                    )}
                  </ScrollView>
                </View>
              )}
            </View>
          )}

          {/* MOBILE MEETINGS SCHEDULE MODAL */}
          <Modal
            visible={isMeetingsModalVisible}
            transparent
            animationType="slide"
            onRequestClose={() => setIsMeetingsModalVisible(false)}
          >
            <View style={styles.modalOverlay}>
              <View style={styles.modalBox}>
                <View style={styles.modalHeader}>
                  <View>
                    <Text style={styles.modalTitle}>📅 Meetings History ({scheduledMeetings.length})</Text>
                    <Text style={styles.modalSub}>Scheduled sessions with {otherPersonName}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setIsMeetingsModalVisible(false)}>
                    <Text style={styles.modalClose}>✕</Text>
                  </TouchableOpacity>
                </View>
                <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ padding: 16, gap: 12 }}>
                  {scheduledMeetings.length === 0 ? (
                    <Text style={{ color: '#64748B', fontSize: 13, textAlign: 'center', paddingVertical: 20 }}>
                      No meetings scheduled yet.
                    </Text>
                  ) : (
                    scheduledMeetings.map((item) => renderMeetingSideCard(item))
                  )}
                </ScrollView>
              </View>
            </View>
          </Modal>

          {/* ARRANGE MEETING MODAL (FOR COUNSELOR) */}
          <Modal
            visible={isMeetingModalVisible}
            transparent
            animationType="slide"
            onRequestClose={() => setIsMeetingModalVisible(false)}
          >
            <View style={styles.modalOverlay}>
              <View style={styles.modalBox}>
                <View style={styles.modalHeader}>
                  <View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <AppIcon name="calendar" size={20} color="#6366F1" strokeWidth={2.2} />
                      <Text style={styles.modalTitle}>{t('counselorChat.scheduleSessionTitle', 'Arrange Counseling Session')}</Text>
                    </View>
                    <Text style={styles.modalSub}>{t('counselorChat.withPatient', { name: resolvedChildName, defaultValue: `With patient ${resolvedChildName}` })}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setIsMeetingModalVisible(false)}>
                    <Text style={styles.modalClose}>✕</Text>
                  </TouchableOpacity>
                </View>

                <ScrollView contentContainerStyle={styles.modalBody}>
                  <Text style={styles.formLabel}>{t('counselorChat.sessionTopic', 'Session Topic')}</Text>
                  <TextInput
                    style={styles.formInput}
                    value={meetingTopic}
                    onChangeText={setMeetingTopic}
                    placeholder={t('counselorChat.sessionTopicPlaceholder', 'e.g. Wellness check-in & stress coping')}
                  />

                  <Text style={styles.formLabel}>{t('counselorChat.dateField', 'Session Date')}</Text>
                  <TouchableOpacity
                    style={[styles.formInput, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FAF5FF', borderColor: '#DDD6FE' }]}
                    onPress={() => setShowDatePicker(true)}
                    activeOpacity={0.8}
                  >
                    <Text style={{ fontSize: 14, color: meetingDate ? '#1E1B4B' : '#94A3B8', fontWeight: '700' }}>
                      {meetingDate || 'Select session date (YYYY-MM-DD)'}
                    </Text>
                    <Text style={{ fontSize: 16 }}>📅</Text>
                  </TouchableOpacity>

                  <CalendarPicker
                    visible={showDatePicker}
                    initialDate={meetingDate}
                    minDate={new Date()}
                    title={t('counselorChat.selectSessionDate', 'Select Session Date')}
                    onSelect={(selected) => setMeetingDate(selected)}
                    onClose={() => setShowDatePicker(false)}
                  />

                  <Text style={styles.formLabel}>{t('counselorChat.timeField', 'Time (Conflict-Protected Slots)')}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                    {(chatMeetingAvail.free_slots.length > 0 ? chatMeetingAvail.free_slots : ['09:00 AM', '10:00 AM', '11:00 AM', '02:00 PM', '03:00 PM', '04:00 PM']).map((slot) => {
                      const isBooked = (chatMeetingAvail.booked_slots || []).some((b) => {
                        const bMin = parseMeetingMinutes(b.time);
                        const sMin = parseMeetingMinutes(slot);
                        return bMin !== null && sMin !== null && Math.abs(bMin - sMin) < 60;
                      });
                      const selected = !isBooked && meetingTime === slot;
                      return (
                        <TouchableOpacity
                          key={slot}
                          disabled={isBooked}
                          onPress={() => setMeetingTime(slot)}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 6,
                            borderRadius: 8,
                            borderWidth: 1,
                            borderColor: isBooked ? '#FCA5A5' : selected ? '#16A34A' : '#CBD5E1',
                            backgroundColor: isBooked ? '#FEF2F2' : selected ? '#DCFCE7' : '#F8FAFC',
                            opacity: isBooked ? 0.75 : 1,
                          }}
                        >
                          <Text style={{ fontSize: 11.5, fontWeight: '700', color: isBooked ? '#B91C1C' : selected ? '#15803D' : '#475569' }}>
                            {isBooked ? `🔒 ${slot} (Booked)` : slot}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <TextInput
                    style={styles.formInput}
                    value={meetingTime}
                    onChangeText={setMeetingTime}
                    placeholder="11:00 AM"
                  />

                  <Text style={styles.formLabel}>{t('counselorChat.meetLinkField', 'Google Meet / Room Link')}</Text>
                  <TextInput
                    style={styles.formInput}
                    value={meetingLink}
                    onChangeText={setMeetingLink}
                    placeholder="https://meet.google.com/..."
                  />

                  <TouchableOpacity
                    style={[styles.confirmMeetingBtn, isSchedulingMeeting && { opacity: 0.7 }]}
                    disabled={isSchedulingMeeting}
                    onPress={handleScheduleMeeting}
                  >
                    {isSchedulingMeeting ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.confirmMeetingBtnText}>{t('counselorChat.confirmSchedule', 'Confirm & Post In Chat')}</Text>
                    )}
                  </TouchableOpacity>
                </ScrollView>
              </View>
            </View>
          </Modal>
        </KeyboardAvoidingView>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  appContainer: {
    flex: 1,
    width: '100%',
    height: Platform.OS === 'web' ? '100vh' : '100%',
    flexDirection: 'row',
    backgroundColor: '#FDFBFF',
    overflow: 'hidden',
  },
  mainArea: {
    flex: 1,
    height: '100%',
    backgroundColor: '#FDFBFF',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  container: {
    flex: 1,
    backgroundColor: '#F8F7FF',
    height: '100%',
  },
  // INLINE COUNSELORS LIST (WHEN NOT YET LINKED)
  linkBannerBtn: {
    backgroundColor: '#4F46E5',
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 10,
    marginTop: 10,
    alignSelf: 'flex-start',
  },
  linkBannerBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  availableInlineSection: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    paddingVertical: 12,
  },
  availableInlineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    flexWrap: 'wrap',
    gap: 8,
  },
  availableInlineTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A',
  },
  availableInlineSub: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  inlineAdminBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  inlineAdminBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#15803D',
  },
  inlineCardsList: {
    gap: 14,
  },
  inlineCounselorCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    shadowColor: '#4338CA',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  inlineCounselorTopRow: {
    flexDirection: 'row',
    gap: 14,
    alignItems: 'flex-start',
  },
  inlineAvatarCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 3,
  },
  inlineCounselorName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1E1B4B',
  },
  approvedPillSmall: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  approvedPillSmallText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#15803D',
  },
  inlineCounselorQual: {
    fontSize: 13,
    color: '#4F46E5',
    fontWeight: '700',
    marginBottom: 2,
  },
  inlineCounselorSpec: {
    fontSize: 12.5,
    color: '#475569',
    fontWeight: '500',
    marginBottom: 2,
  },
  inlineCounselorExp: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  inlineCardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    flexWrap: 'wrap',
    gap: 10,
  },
  inlineLinkBtn: {
    backgroundColor: '#4F46E5',
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 11,
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 2,
  },
  inlineLinkBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },

  // DIRECTORY STYLES (AVAILABLE APPROVED COUNSELORS)
  directoryScroll: {
    flex: 1,
    width: '100%',
  },
  directoryContainer: {
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 60,
    maxWidth: 780,
    width: '100%',
    alignSelf: 'center',
  },
  directoryHeaderBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    marginBottom: 24,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    shadowColor: '#4338CA',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 18,
    elevation: 2,
  },
  directoryIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  directoryMainTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 6,
  },
  directorySubTitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 21,
    maxWidth: 520,
    marginBottom: 14,
  },
  adminVerifiedPill: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  adminVerifiedPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#059669',
    letterSpacing: 0.3,
  },
  cancelSwitchBtn: {
    marginTop: 14,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  cancelSwitchBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  directoryCardsList: {
    gap: 16,
  },
  directoryItemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 22,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 2,
  },
  directoryItemCardLinked: {
    borderColor: '#818CF8',
    backgroundColor: '#FAF5FF',
  },
  directoryCardTopRow: {
    flexDirection: 'row',
    gap: 16,
    alignItems: 'flex-start',
  },
  directoryAvatarCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  directoryNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  directoryCounselorName: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1E1B4B',
  },
  approvedPill: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  approvedPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#15803D',
  },
  directoryCounselorQual: {
    fontSize: 13.5,
    color: '#4F46E5',
    fontWeight: '700',
    marginBottom: 4,
  },
  directoryCounselorSpec: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '500',
    marginBottom: 2,
  },
  directoryCounselorExp: {
    fontSize: 12.5,
    color: '#64748B',
    fontWeight: '600',
  },
  directoryCardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    flexWrap: 'wrap',
    gap: 12,
  },
  liveStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  greenDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  liveStatusText: {
    fontSize: 12.5,
    color: '#059669',
    fontWeight: '700',
  },
  linkCounselorBtn: {
    backgroundColor: '#4F46E5',
    paddingVertical: 11,
    paddingHorizontal: 20,
    borderRadius: 12,
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  linkCounselorBtnActive: {
    backgroundColor: '#059669',
  },
  linkCounselorBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
  switchCounselorHeaderBtn: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  switchCounselorHeaderBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#4338CA',
  },
  switchCounselorSmallBtn: {
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  switchCounselorSmallBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4338CA',
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 2
  },
  headerMobile: {
    flexDirection: 'column',
    alignItems: 'stretch',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  mobileHeaderTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  mobileMenuBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mobileReportIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleContainerMobile: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
  },
  backButton: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#F1F5F9'
  },
  backButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569'
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginLeft: 14
  },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10
  },
  avatarEmoji: {
    fontSize: 22
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1E1B4B'
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 1
  },
  scheduleBtn: {
    backgroundColor: '#059669',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10
  },
  scheduleBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800'
  },
  verifiedBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A7F3D0'
  },
  verifiedText: {
    color: '#047857',
    fontSize: 11,
    fontWeight: '800'
  },
  profileBanner: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#C4B5FD',
    shadowColor: '#7C3AED',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3
  },
  counselorHeroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14
  },
  counselorHeroAvatarBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#DDD6FE'
  },
  counselorHeroName: {
    fontSize: 17,
    fontWeight: '900',
    color: '#1E1B4B'
  },
  verifiedTag: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#A7F3D0'
  },
  verifiedTagText: {
    color: '#059669',
    fontSize: 11,
    fontWeight: '800'
  },
  counselorHeroQual: {
    fontSize: 12,
    color: '#6D28D9',
    fontWeight: '700',
    marginTop: 2
  },
  counselorHeroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4
  },
  counselorHeroExp: {
    fontSize: 11,
    color: '#047857',
    fontWeight: '800'
  },
  counselorHeroDot: {
    color: '#9CA3AF',
    fontSize: 10
  },
  counselorHeroSpec: {
    fontSize: 11,
    color: '#6B7280',
    fontWeight: '600'
  },
  counselorHeroTipBox: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3E8FF'
  },
  counselorHeroTipText: {
    fontSize: 12,
    color: '#4B5563',
    lineHeight: 18
  },
  messagesScroll: {
    flex: 1
  },
  messagesContainer: {
    padding: 16,
    paddingBottom: 24,
    gap: 12,
    width: '100%',
    maxWidth: 820,
    alignSelf: 'center',
  },
  chatSplitRow: {
    flex: 1,
    flexDirection: 'row',
    minHeight: 0,
  },
  chatColumn: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
  },
  mobileMeetingsPillBtn: {
    backgroundColor: '#EDE9FE',
    borderWidth: 1,
    borderColor: '#C4B5FD',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  mobileMeetingsPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#5B21B6',
  },
  meetingsSidePanel: {
    width: 330,
    backgroundColor: '#FFFFFF',
    borderLeftWidth: 1,
    borderLeftColor: '#E2E8F0',
    flexDirection: 'column',
  },
  meetingsSideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FAF5FF',
  },
  meetingsSideTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: '#1E1B4B',
  },
  meetingsCountBadge: {
    backgroundColor: '#6E56D6',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  meetingsCountBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  meetingsSideSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  meetingsMiniAddBtn: {
    backgroundColor: '#059669',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  meetingsMiniAddText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  meetingsSideScroll: {
    flex: 1,
  },
  meetingsSideList: {
    padding: 14,
    gap: 12,
  },
  meetingsEmptyCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
  },
  meetingsEmptyTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E293B',
  },
  meetingsEmptySub: {
    fontSize: 11.5,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 17,
  },
  meetingsEmptyBtn: {
    marginTop: 12,
    backgroundColor: '#6E56D6',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  meetingsEmptyBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  meetingSideCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#DDD6FE',
    borderRadius: 14,
    padding: 12,
    gap: 8,
    shadowColor: '#6E56D6',
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 1,
  },
  meetingSideTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  meetingDateChip: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
  },
  meetingDateChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#5B21B6',
  },
  meetingTimeChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
  },
  meetingTimeChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#334155',
  },
  meetingSideTopic: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E1B4B',
  },
  meetingSideMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  meetingSideBy: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  meetingSideStatusPill: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  meetingSideStatusText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#047857',
  },
  meetingSideJoinBtn: {
    backgroundColor: '#2563EB',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 2,
  },
  meetingSideJoinBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  meetingSideCardPast: {
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    opacity: 0.9,
  },
  meetingStatusCompletedPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  meetingStatusCompletedText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#475569',
  },
  meetingStatusLivePill: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#4ADE80',
  },
  meetingStatusLiveText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#166534',
  },
  meetingPastNoteBox: {
    backgroundColor: '#F1F5F9',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  meetingPastNoteText: {
    color: '#64748B',
    fontSize: 11.5,
    fontWeight: '700',
  },
  meetingLockedNoteBox: {
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  meetingLockedNoteText: {
    color: '#5B21B6',
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  loadingContainer: {
    paddingVertical: 50,
    alignItems: 'center',
    justifyContent: 'center'
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
    color: '#6B7280',
    fontWeight: '600'
  },
  emptyState: {
    paddingVertical: 60,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30
  },
  emptyEmoji: {
    fontSize: 48,
    marginBottom: 10
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1E1B4B',
    textAlign: 'center'
  },
  emptySub: {
    fontSize: 13,
    color: '#6B7280',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19
  },
  messageBubble: {
    maxWidth: '75%',
    padding: 12,
    borderRadius: 16
  },
  myBubble: {
    alignSelf: 'flex-end',
    backgroundColor: '#6E56D6',
    borderBottomRightRadius: 4
  },
  otherBubble: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  bubbleSenderLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    marginBottom: 4
  },
  messageText: {
    fontSize: 14,
    lineHeight: 20
  },
  myMessageText: {
    color: '#FFFFFF'
  },
  otherMessageText: {
    color: '#1E293B'
  },
  messageTime: {
    fontSize: 10,
    marginTop: 4,
    alignSelf: 'flex-end'
  },
  myMessageTime: {
    color: '#DDD6FE'
  },
  otherMessageTime: {
    color: '#94A3B8'
  },
  reportCardBubble: {
    width: '100%',
    maxWidth: 550,
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 2,
    borderColor: '#8B5CF6',
    shadowColor: '#8B5CF6',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    marginVertical: 8
  },
  reportCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#F3E8FF',
    paddingBottom: 8,
    marginBottom: 10
  },
  reportCardBadge: {
    fontSize: 11,
    fontWeight: '900',
    color: '#7C3AED'
  },
  reportCardDate: {
    fontSize: 11,
    color: '#94A3B8'
  },
  reportLevelText: {
    fontSize: 18,
    fontWeight: '900',
    color: '#1E1B4B'
  },
  reportScoreText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#4F46E5',
    marginTop: 2
  },
  reportDescText: {
    fontSize: 12,
    color: '#4B5563',
    lineHeight: 18,
    marginTop: 6
  },
  reportTipsBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    marginTop: 10
  },
  reportTipsTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#334155',
    marginBottom: 4
  },
  reportTipItem: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 16
  },
  reportSentBy: {
    fontSize: 11,
    color: '#7C3AED',
    fontWeight: '700',
    marginTop: 10,
    textAlign: 'right'
  },
  meetingCardBubble: {
    width: '100%',
    maxWidth: 550,
    alignSelf: 'center',
    backgroundColor: '#ECFDF5',
    borderRadius: 16,
    padding: 16,
    borderWidth: 2,
    borderColor: '#10B981',
    shadowColor: '#059669',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    marginVertical: 8
  },
  meetingCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#D1FAE5',
    paddingBottom: 10,
    marginBottom: 10
  },
  meetingIcon: {
    fontSize: 28,
    marginRight: 10
  },
  meetingCardTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: '#064E3B'
  },
  meetingCardSub: {
    fontSize: 11,
    color: '#047857',
    marginTop: 2
  },
  confirmedPill: {
    backgroundColor: '#059669',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6
  },
  confirmedPillText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800'
  },
  meetingDetailsBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 12,
    gap: 6
  },
  meetingDetailRow: {
    fontSize: 12,
    color: '#1F2937'
  },
  meetingCardFooter: {
    fontSize: 11,
    color: '#065F46',
    fontWeight: '700',
    marginTop: 8,
    textAlign: 'right'
  },
  inputArea: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 10
  },
  quickMeetingBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    alignItems: 'center',
    justifyContent: 'center'
  },
  quickMeetingBtnText: {
    fontSize: 20
  },
  textInput: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A'
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#6E56D6',
    alignItems: 'center',
    justifyContent: 'center'
  },
  sendBtnDisabled: {
    opacity: 0.5
  },
  sendBtnText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900'
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16
  },
  modalBox: {
    width: '100%',
    maxWidth: 500,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    overflow: 'hidden',
    maxHeight: '90%'
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#F8FAFC'
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0F172A'
  },
  modalSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2
  },
  modalClose: {
    fontSize: 18,
    color: '#64748B',
    fontWeight: '800'
  },
  modalBody: {
    padding: 18,
    gap: 12
  },
  formLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#334155'
  },
  formInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
    color: '#0F172A'
  },
  confirmMeetingBtn: {
    backgroundColor: '#059669',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8
  },
  confirmMeetingBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900'
  }
});
