import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  TextInput,
  Animated,
  Easing,
  Image,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { getApiHost } from '../services/apiConfig';
import { preloadSpeechVoices, pickPreferredFemaleVoice } from '../utils/voiceSelector';

const GUIDE_TORSO = require('../../assets/guide_portrait_torso.png');
const GUIDE_ARM_LEFT = require('../../assets/guide_arm_left.png');
const GUIDE_ARM_RIGHT = require('../../assets/guide_arm_right.png');
const GUIDE_HOLO_RING = require('../../assets/guide_holo_ring.png');

// Portrait canvas is 560 x 600 (scaled cleanly to STAGE_W x STAGE_H)
const STAGE_W = 308;
const STAGE_H = 330;

// Shoulder pivots relative to center of 308 x 330 box
const LEFT_SHOULDER_DX = -0.225 * STAGE_W;
const LEFT_SHOULDER_DY = 0.167 * STAGE_H;
const RIGHT_SHOULDER_DX = 0.182 * STAGE_W;
const RIGHT_SHOULDER_DY = 0.172 * STAGE_H;

const SPEECH_LOCALE_MAP = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
};

const MIC_LANGUAGE_CHOICES = [
  { code: 'en', label: 'EN' },
  { code: 'hi', label: 'हिंदी' },
  { code: 'mr', label: 'मराठी' },
];

export const FloatingGuideAssistant = ({ currentRouteName = 'Home', currentRouteParams = {}, navRoutes = [] }) => {
  const { i18n } = useTranslation();
  const appLang = (i18n.language || 'en').slice(0, 2);

  const [isOpen, setIsOpen] = useState(false);
  const [voiceLang, setVoiceLang] = useState(appLang === 'hi' || appLang === 'mr' ? appLang : 'en');
  const [showTextInput, setShowTextInput] = useState(false);
  const [queryText, setQueryText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [statusNotice, setStatusNotice] = useState('');
  const [userName, setUserName] = useState('Friend');
  const [history, setHistory] = useState([]);
  const [lastSpoken, setLastSpoken] = useState({ text: '', lang: 'en' });

  // Floating bottom-right Orb animations (ChatGPT Voice style + live waving mini 3D girl)
  const orbRotate = useRef(new Animated.Value(0)).current;
  const orbCounterRotate = useRef(new Animated.Value(0)).current;
  const orbBreathe = useRef(new Animated.Value(1)).current;
  const orbHaloPulse = useRef(new Animated.Value(0)).current;
  const orbGirlBob = useRef(new Animated.Value(0)).current;
  const orbGirlSway = useRef(new Animated.Value(0)).current;
  const orbGirlWave = useRef(new Animated.Value(0)).current;
  const orbGirlRing = useRef(new Animated.Value(0)).current;

  // Articulated 3D Portrait animations: body/head, blinking, eyebrows, lip-sync, left & right hand gestures, floating ring
  const bodyBob = useRef(new Animated.Value(0)).current;
  const headTilt = useRef(new Animated.Value(0)).current;
  const bodyBreath = useRef(new Animated.Value(1)).current;
  const blinkAnim = useRef(new Animated.Value(0)).current;
  const browRaise = useRef(new Animated.Value(0)).current;
  const mouthOpen = useRef(new Animated.Value(0)).current;
  const leftArmAngle = useRef(new Animated.Value(0)).current;
  const rightArmAngle = useRef(new Animated.Value(0)).current;
  const rightArmLift = useRef(new Animated.Value(0)).current;
  const ringFloat = useRef(new Animated.Value(0)).current;
  const speakAuraScale = useRef(new Animated.Value(1)).current;

  const lipTimerRef = useRef(null);
  const gestureLoopRef = useRef(null);
  const recognitionRef = useRef(null);

  useEffect(() => {
    setVoiceLang(appLang === 'hi' || appLang === 'mr' ? appLang : 'en');
  }, [appLang]);

  useEffect(() => {
    preloadSpeechVoices();
  }, []);

  // Continuous fluid bottom-right Orb animation
  useEffect(() => {
    const spinLoop = Animated.loop(
      Animated.timing(orbRotate, { toValue: 1, duration: 7500, easing: Easing.linear, useNativeDriver: true })
    );
    const counterLoop = Animated.loop(
      Animated.timing(orbCounterRotate, { toValue: 1, duration: 5500, easing: Easing.linear, useNativeDriver: true })
    );
    const breatheLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(orbBreathe, { toValue: 1.08, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(orbBreathe, { toValue: 0.96, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    const haloLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(orbHaloPulse, { toValue: 1, duration: 2200, easing: Easing.out(Easing.ease), useNativeDriver: true }),
        Animated.timing(orbHaloPulse, { toValue: 0, duration: 150, useNativeDriver: true }),
      ])
    );
    const girlBobLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(orbGirlBob, { toValue: -3, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(orbGirlBob, { toValue: 2, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    const girlSwayLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(orbGirlSway, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(orbGirlSway, { toValue: -1, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    const girlWaveLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(orbGirlWave, { toValue: -10, duration: 750, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(orbGirlWave, { toValue: 6, duration: 750, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(orbGirlWave, { toValue: -7, duration: 650, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(orbGirlWave, { toValue: 0, duration: 1000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    const girlRingLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(orbGirlRing, { toValue: -3, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(orbGirlRing, { toValue: 2, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );

    spinLoop.start();
    counterLoop.start();
    breatheLoop.start();
    haloLoop.start();
    girlBobLoop.start();
    girlSwayLoop.start();
    girlWaveLoop.start();
    girlRingLoop.start();

    return () => {
      spinLoop.stop();
      counterLoop.stop();
      breatheLoop.stop();
      haloLoop.stop();
      girlBobLoop.stop();
      girlSwayLoop.stop();
      girlWaveLoop.stop();
      girlRingLoop.stop();
    };
  }, []);

  const isGenericGuideName = (val) => {
    const clean = String(val || '').trim().toLowerCase();
    return !clean || ['friend', 'user', 'student', 'counselor', 'alphacare counselor', 'child user', 'parent user'].includes(clean);
  };

  const resolveActiveGuideUserName = async () => {
    const readKey = async (key) => {
      try {
        let v = await AsyncStorage.getItem(key);
        if (!v && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          v = window.localStorage.getItem(key);
        }
        return v || '';
      } catch (e) {
        return '';
      }
    };

    const decodeTokenPayload = (jwtToken) => {
      try {
        const parts = String(jwtToken || '').split('.');
        if (parts.length !== 3 || typeof atob !== 'function') return null;
        const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        return JSON.parse(decodeURIComponent(escape(atob(b64))));
      } catch (e) {
        return null;
      }
    };

    const route = String(currentRouteName || 'Home');
    const authRoutes = new Set(['Splash', 'Welcome', 'RoleSelection', 'Login', 'RoleAuth', 'ChildRegistration', 'StaffLogin']);
    if (authRoutes.has(route)) {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.__ALPHACARE_ACTIVE_PORTAL_USER__ = null;
      }
      return 'Friend';
    }

    const portalRole =
      route === 'CounselorDashboard' ? 'counselor'
      : route === 'ParentDashboard' ? 'parent'
      : route === 'AdminDashboard' ? 'admin'
      : route === 'CounselorChat'
        ? (String(currentRouteParams?.currentRole || '').toLowerCase() === 'counselor' ? 'counselor' : 'child')
        : 'child';

    // Strict in-tab screen-synced identity (set by the active tab's rendered Sidebar/Dashboard)
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.__ALPHACARE_ACTIVE_PORTAL_USER__) {
      const activePortalUser = window.__ALPHACARE_ACTIVE_PORTAL_USER__;
      if (activePortalUser?.role === portalRole && !isGenericGuideName(activePortalUser.name)) {
        return String(activePortalUser.name).trim();
      }
    }

    const readSessionKey = (key) => {
      try {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
          return window.sessionStorage.getItem(key) || '';
        }
      } catch (e) { }
      return '';
    };

    const resolveFromNavStack = (targetRole) => {
      try {
        let stack = Array.isArray(navRoutes) && navRoutes.length > 0 ? navRoutes : [];
        if (stack.length === 0 && Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
          const saved = window.sessionStorage.getItem('@alphacare_nav_state_v1');
          const parsed = saved ? JSON.parse(saved) : null;
          if (Array.isArray(parsed?.routes)) stack = parsed.routes;
        }
        const entries = [{ name: route, params: currentRouteParams || {} }, ...[...stack].reverse()];
        for (const r of entries) {
          const p = r?.params || {};
          if (targetRole === 'counselor') {
            if (r?.name === 'CounselorDashboard' || p.currentRole === 'counselor') {
              const cn = p.counselorName || p.fullName || p.name;
              if (!isGenericGuideName(cn)) return String(cn).trim();
            }
          } else if (targetRole === 'parent') {
            if (r?.name === 'ParentDashboard' || p.currentRole === 'parent') {
              const pn = p.parentName || p.name;
              if (!isGenericGuideName(pn)) return String(pn).trim();
            }
          } else if (targetRole === 'child') {
            const isChildRoute = r?.name && !new Set(['CounselorDashboard', 'ParentDashboard', 'AdminDashboard', 'RoleSelection', 'Login', 'RoleAuth', 'StaffLogin', 'ChildRegistration', 'Splash', 'Welcome']).has(r.name);
            if (isChildRoute && p.currentRole !== 'counselor' && p.currentRole !== 'parent') {
              const uid = p.userId || p.childId;
              const ch = p.childName || (r?.name === 'ChildDashboard' ? p.name : '');
              if (!isGenericGuideName(ch)) return String(ch).trim();
              if (uid) {
                const scopedNick = readSessionKey(`@alphacare_child_nickname_${uid}`);
                if (!isGenericGuideName(scopedNick)) return scopedNick.trim();
              }
            }
          }
        }
      } catch (e) { }
      return '';
    };

    const resolveFromToken = async (rawTok, expectedRole = null) => {
      const payload = rawTok ? decodeTokenPayload(rawTok) : null;
      if (!payload) return '';
      const tokRole = String(payload.role || '').toLowerCase();
      if (expectedRole && tokRole && tokRole !== expectedRole && tokRole !== 'admin') return '';
      if (tokRole === 'child' && payload.sub) {
        const nick = readSessionKey(`@alphacare_child_nickname_${payload.sub}`) || await readKey(`@alphacare_child_nickname_${payload.sub}`);
        if (!isGenericGuideName(nick)) return nick.trim();
      }
      return payload.name || payload.username || '';
    };

    const resolveFromTokenKey = async (tokKey, expectedRole = null) => {
      const tok = await readKey(tokKey);
      return resolveFromToken(tok, expectedRole);
    };

    const candidates = [];
    if (route === 'CounselorDashboard') {
      candidates.push(resolveFromNavStack('counselor'));
      candidates.push(readSessionKey('@alphacare_tab_counselor_name'));
      candidates.push(await resolveFromToken(readSessionKey('@alphacare_tab_auth_token_counselor'), 'counselor'));
      candidates.push(await resolveFromTokenKey('@alphacare_auth_token_counselor', 'counselor'));
      candidates.push(await readKey('@alphacare_counselor_name'));
      candidates.push(await resolveFromTokenKey('@alphacare_auth_token', 'counselor'));
    } else if (route === 'ParentDashboard') {
      candidates.push(resolveFromNavStack('parent'));
      candidates.push(readSessionKey('@alphacare_tab_parent_name'));
      candidates.push(await resolveFromToken(readSessionKey('@alphacare_tab_auth_token_parent'), 'parent'));
      candidates.push(await resolveFromTokenKey('@alphacare_auth_token_parent', 'parent'));
      candidates.push(await readKey('@alphacare_parent_name'));
      candidates.push(await resolveFromTokenKey('@alphacare_auth_token', 'parent'));
    } else if (route === 'AdminDashboard') {
      candidates.push(await resolveFromTokenKey('@alphacare_auth_token_admin', 'admin'));
      candidates.push(await resolveFromTokenKey('@alphacare_auth_token', 'admin'));
    } else if (route === 'CounselorChat') {
      const chatRole = String(currentRouteParams?.currentRole || readSessionKey('@alphacare_tab_role') || await readKey('@alphacare_user_role') || '').toLowerCase();
      if (chatRole === 'counselor') {
        candidates.push(resolveFromNavStack('counselor'));
        candidates.push(readSessionKey('@alphacare_tab_counselor_name'));
        candidates.push(await resolveFromTokenKey('@alphacare_auth_token_counselor', 'counselor'));
        candidates.push(await readKey('@alphacare_counselor_name'));
      } else {
        candidates.push(resolveFromNavStack('child'));
        candidates.push(readSessionKey('@alphacare_tab_child_name'));
        candidates.push(await resolveFromToken(readSessionKey('@alphacare_tab_auth_token_child'), 'child'));
        candidates.push(await resolveFromTokenKey('@alphacare_auth_token_child', 'child'));
        candidates.push(await readKey('@alphacare_child_name'));
        candidates.push(await resolveFromTokenKey('@alphacare_auth_token', 'child'));
      }
    } else {
      // All Child Portal routes: prioritize strictly per-tab identity (sessionStorage & tab nav stack) over shared localStorage
      candidates.push(resolveFromNavStack('child'));
      candidates.push(readSessionKey('@alphacare_tab_child_name'));
      candidates.push(await resolveFromToken(readSessionKey('@alphacare_tab_auth_token_child'), 'child'));
      candidates.push(await resolveFromTokenKey('@alphacare_auth_token_child', 'child'));
      candidates.push(await readKey('@alphacare_child_name'));
      candidates.push(await resolveFromTokenKey('@alphacare_auth_token', 'child'));
    }

    const picked = candidates.find((c) => !isGenericGuideName(c));
    return picked ? picked.trim() : 'Friend';
  };

  // Load user name whenever route changes or active portal screen broadcasts user change
  useEffect(() => {
    (async () => {
      const resolved = await resolveActiveGuideUserName();
      setUserName(resolved);
    })();
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const onActiveUserChanged = async () => {
        const updated = await resolveActiveGuideUserName();
        setUserName(updated);
      };
      window.addEventListener('alphacare_active_user_changed', onActiveUserChanged);
      return () => window.removeEventListener('alphacare_active_user_changed', onActiveUserChanged);
    }
  }, [isOpen, currentRouteName]);

  useEffect(() => {
    if (!isOpen) return;

    const bobLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bodyBob, { toValue: -4, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bodyBob, { toValue: 3, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    const breathLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bodyBreath, { toValue: 1.018, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(bodyBreath, { toValue: 1.0, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    const ringLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(ringFloat, { toValue: -7, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(ringFloat, { toValue: 4, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );

    bobLoop.start();
    breathLoop.start();
    ringLoop.start();

    // Natural eye blinking every ~3.4s
    const blinkInterval = setInterval(() => {
      Animated.sequence([
        Animated.timing(blinkAnim, { toValue: 1, duration: 75, useNativeDriver: false }),
        Animated.timing(blinkAnim, { toValue: 0, duration: 95, useNativeDriver: false }),
      ]).start();
    }, 3400);

    return () => {
      bobLoop.stop();
      breathLoop.stop();
      ringLoop.stop();
      clearInterval(blinkInterval);
    };
  }, [isOpen]);

  // Dynamic hand gestures & facial expressions driven by state (idle vs listening vs speaking)
  useEffect(() => {
    if (!isOpen) return;
    if (gestureLoopRef.current) {
      gestureLoopRef.current.stop();
      gestureLoopRef.current = null;
    }

    if (isSpeaking) {
      // Expressive conversational gestures: alternating left/right hands, subtle head nods, eyebrow lift, pulsing aura
      const speakingAnim = Animated.loop(
        Animated.sequence([
          Animated.parallel([
            Animated.timing(rightArmAngle, { toValue: -8, duration: 360, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(rightArmLift, { toValue: -6, duration: 360, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(leftArmAngle, { toValue: 9, duration: 360, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(headTilt, { toValue: 1.8, duration: 360, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(browRaise, { toValue: 1, duration: 360, useNativeDriver: true }),
            Animated.timing(speakAuraScale, { toValue: 1.14, duration: 360, useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(rightArmAngle, { toValue: 7, duration: 420, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(rightArmLift, { toValue: 2, duration: 420, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(leftArmAngle, { toValue: -3, duration: 420, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(headTilt, { toValue: -1.5, duration: 420, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(browRaise, { toValue: 0.2, duration: 420, useNativeDriver: true }),
            Animated.timing(speakAuraScale, { toValue: 1.03, duration: 420, useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(rightArmAngle, { toValue: -5, duration: 380, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(rightArmLift, { toValue: -4, duration: 380, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(leftArmAngle, { toValue: 12, duration: 380, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(headTilt, { toValue: 0.8, duration: 380, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(browRaise, { toValue: 0.8, duration: 380, useNativeDriver: true }),
            Animated.timing(speakAuraScale, { toValue: 1.11, duration: 380, useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(rightArmAngle, { toValue: 3, duration: 400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(rightArmLift, { toValue: 0, duration: 400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(leftArmAngle, { toValue: 2, duration: 400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(headTilt, { toValue: -0.6, duration: 400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(browRaise, { toValue: 0, duration: 400, useNativeDriver: true }),
            Animated.timing(speakAuraScale, { toValue: 1.0, duration: 400, useNativeDriver: true }),
          ]),
        ])
      );
      gestureLoopRef.current = speakingAnim;
      speakingAnim.start();
    } else if (isListening) {
      // Attentive curious lean + lifted brows + soft hand readiness
      Animated.parallel([
        Animated.timing(headTilt, { toValue: 2.2, duration: 350, useNativeDriver: true }),
        Animated.timing(browRaise, { toValue: 1, duration: 300, useNativeDriver: true }),
        Animated.timing(rightArmAngle, { toValue: -4, duration: 350, useNativeDriver: true }),
        Animated.timing(leftArmAngle, { toValue: 5, duration: 350, useNativeDriver: true }),
        Animated.timing(speakAuraScale, { toValue: 1.18, duration: 400, useNativeDriver: true }),
      ]).start();
    } else {
      // Gentle relaxed welcoming wave idle
      const idleGesture = Animated.loop(
        Animated.sequence([
          Animated.parallel([
            Animated.timing(rightArmAngle, { toValue: -4, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(rightArmLift, { toValue: -3, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(leftArmAngle, { toValue: 3, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(headTilt, { toValue: 0.9, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(browRaise, { toValue: 0.2, duration: 1500, useNativeDriver: true }),
            Animated.timing(speakAuraScale, { toValue: 1.02, duration: 1500, useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(rightArmAngle, { toValue: 3, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(rightArmLift, { toValue: 2, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(leftArmAngle, { toValue: -1, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(headTilt, { toValue: -0.9, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(browRaise, { toValue: 0, duration: 1500, useNativeDriver: true }),
            Animated.timing(speakAuraScale, { toValue: 0.98, duration: 1500, useNativeDriver: true }),
          ]),
        ])
      );
      gestureLoopRef.current = idleGesture;
      idleGesture.start();
    }

    return () => {
      if (gestureLoopRef.current) {
        gestureLoopRef.current.stop();
        gestureLoopRef.current = null;
      }
    };
  }, [isOpen, isSpeaking, isListening]);

  // Synchronized Lip Movement while speaking
  const startLipMovement = () => {
    if (lipTimerRef.current) clearInterval(lipTimerRef.current);
    const pulseSyllable = () => {
      const targetOpen = 0.4 + Math.random() * 0.6;
      Animated.sequence([
        Animated.timing(mouthOpen, {
          toValue: targetOpen,
          duration: 60,
          easing: Easing.out(Easing.quad),
          useNativeDriver: false,
        }),
        Animated.timing(mouthOpen, {
          toValue: 0.14 + Math.random() * 0.28,
          duration: 75,
          easing: Easing.in(Easing.quad),
          useNativeDriver: false,
        }),
      ]).start();
    };
    pulseSyllable();
    lipTimerRef.current = setInterval(pulseSyllable, 140);
  };

  const triggerBoundaryMouthHit = () => {
    Animated.sequence([
      Animated.timing(mouthOpen, { toValue: 0.65 + Math.random() * 0.35, duration: 45, useNativeDriver: false }),
      Animated.timing(mouthOpen, { toValue: 0.18, duration: 65, useNativeDriver: false }),
    ]).start();
  };

  const stopLipMovement = () => {
    if (lipTimerRef.current) {
      clearInterval(lipTimerRef.current);
      lipTimerRef.current = null;
    }
    Animated.timing(mouthOpen, { toValue: 0, duration: 110, useNativeDriver: false }).start();
  };

  const stopSpeaking = () => {
    stopLipMovement();
    setIsSpeaking(false);
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch (e) { }
    } else {
      try {
        const Speech = require('expo-speech');
        Speech.stop();
      } catch (e) { }
    }
  };

  const cleanTextForSpeech = (raw = '') =>
    String(raw || '')
      .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
      .replace(/[*_`#]/g, '')
      .trim();

  const detectSpeechLocale = (text = '', detectedLang = '') => {
    if (detectedLang === 'mr') return 'mr-IN';
    if (detectedLang === 'hi') return 'hi-IN';
    if (/[\u0900-\u097F]/.test(text)) {
      return /[\u0933]|आहे|नाही|मला|तुला|माझ|काय|आवड|छान/.test(text) ? 'mr-IN' : 'hi-IN';
    }
    return SPEECH_LOCALE_MAP[voiceLang] || SPEECH_LOCALE_MAP[appLang] || 'en-IN';
  };

  const speakWithLipSync = (replyText, detectedLang = '') => {
    const speakable = cleanTextForSpeech(replyText);
    if (!speakable) return;
    stopSpeaking();

    const targetLocale = detectSpeechLocale(replyText, detectedLang);

    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        const utterance = new SpeechSynthesisUtterance(speakable);
        const { voice, pitch } = pickPreferredFemaleVoice(targetLocale);
        utterance.lang = voice?.lang || targetLocale;
        utterance.rate = 0.98;
        utterance.pitch = pitch;
        if (voice) utterance.voice = voice;

        utterance.onstart = () => {
          setIsSpeaking(true);
          startLipMovement();
        };
        utterance.onboundary = () => {
          triggerBoundaryMouthHit();
        };
        utterance.onend = () => {
          setIsSpeaking(false);
          stopLipMovement();
        };
        utterance.onerror = () => {
          setIsSpeaking(false);
          stopLipMovement();
        };

        setIsSpeaking(true);
        startLipMovement();
        window.speechSynthesis.speak(utterance);
      } catch (e) {
        setIsSpeaking(false);
        stopLipMovement();
      }
    } else {
      try {
        const Speech = require('expo-speech');
        setIsSpeaking(true);
        startLipMovement();
        Speech.speak(speakable, {
          language: targetLocale,
          pitch: 1.08,
          rate: 0.95,
          onDone: () => {
            setIsSpeaking(false);
            stopLipMovement();
          },
          onError: () => {
            setIsSpeaking(false);
            stopLipMovement();
          },
        });
      } catch (e) {
        setIsSpeaking(false);
        stopLipMovement();
      }
    }
  };

  const handleAskGuide = async (overrideText) => {
    const cleanQ = String(overrideText !== undefined ? overrideText : queryText).trim();
    if (!cleanQ || isThinking) return;

    stopSpeaking();
    setQueryText('');
    setShowTextInput(false);
    setStatusNotice('');

    const nextHistory = [...history, { role: 'user', text: cleanQ }];
    setHistory(nextHistory);
    setIsThinking(true);

    try {
      const latestUserName = await resolveActiveGuideUserName();
      if (latestUserName !== userName) setUserName(latestUserName);

      const response = await fetch(`${getApiHost()}/api/guide-chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: cleanQ,
          userName: latestUserName,
          language: voiceLang || appLang || 'en',
          currentScreen: currentRouteName || 'Home',
          history: nextHistory.slice(-8),
        }),
      });
      const data = await response.json().catch(() => ({}));
      const reply =
        data?.response ||
        "I'm right here with you! Ask me anything about AlphaCare or how you're feeling.";

      setHistory((prev) => [...prev, { role: 'assistant', text: reply }]);
      setLastSpoken({ text: reply, lang: data?.detectedLanguage || voiceLang });
      speakWithLipSync(reply, data?.detectedLanguage);
    } catch (err) {
      const fallbackMsg = "I'm having trouble connecting right now, please try asking again in a moment.";
      setLastSpoken({ text: fallbackMsg, lang: 'en' });
      speakWithLipSync(fallbackMsg, 'en');
    } finally {
      setIsThinking(false);
    }
  };

  const toggleVoiceMic = () => {
    if (isListening) {
      try { recognitionRef.current?.stop?.(); } catch (e) { }
      setIsListening(false);
      return;
    }

    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      setStatusNotice('Tap the keyboard button to type in any language.');
      setShowTextInput(true);
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setStatusNotice('Voice mic requires Chrome/Edge; use keyboard icon to type in any language.');
      setShowTextInput(true);
      return;
    }

    stopSpeaking();
    setStatusNotice('');

    try {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.abort();
        } catch (e) { }
      }
      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = SPEECH_LOCALE_MAP[voiceLang] || 'en-IN';

      let finalTranscript = '';

      recognition.onstart = () => setIsListening(true);
      recognition.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0].transcript;
        }
        finalTranscript = combined.trim();
        setQueryText(combined);
      };
      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error === 'not-allowed' || event.error === 'permission-denied') {
          setStatusNotice('Allow microphone access in your browser to speak.');
        } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
          setStatusNotice(`Mic note: ${event.error}`);
        }
      };
      recognition.onend = () => {
        setIsListening(false);
        if (finalTranscript) {
          handleAskGuide(finalTranscript);
        }
      };

      recognition.start();
    } catch (e) {
      setIsListening(false);
      setStatusNotice('Could not start microphone.');
    }
  };

  const handleOpenModal = async () => {
    const resolved = await resolveActiveGuideUserName();
    setUserName(resolved);
    setIsOpen(true);

    if (history.length === 0 && !isGenericGuideName(resolved)) {
      const targetLang = voiceLang || appLang || 'en';
      const greeting = targetLang === 'hi'
        ? `नमस्ते ${resolved}, मैं ऑरा हूँ! बताइए आज मैं आपकी क्या मदद कर सकती हूँ?`
        : targetLang === 'mr'
          ? `नमस्कार ${resolved}, मी ऑरा आहे! सांगा आज मी तुम्हाला कशी मदत करू शकते?`
          : `Hi ${resolved}, I am Aura! How can I help you today?`;
      setLastSpoken({ text: greeting, lang: targetLang });
      speakWithLipSync(greeting, targetLang);
    }
  };

  const handleCloseModal = () => {
    try { recognitionRef.current?.abort?.(); } catch (e) { }
    setIsListening(false);
    stopSpeaking();
    setIsOpen(false);
  };

  if (currentRouteName === 'Splash') {
    return null;
  }

  const spinDeg = orbRotate.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const counterSpinDeg = orbCounterRotate.interpolate({ inputRange: [0, 1], outputRange: ['360deg', '0deg'] });
  const haloScale = orbHaloPulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] });
  const haloOpacity = orbHaloPulse.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.45, 0.15, 0] });
  const orbSwayDeg = orbGirlSway.interpolate({ inputRange: [-1, 1], outputRange: ['-2.5deg', '2.5deg'] });
  const orbWaveDeg = orbGirlWave.interpolate({ inputRange: [-12, 12], outputRange: ['-12deg', '12deg'] });

  const headTiltDeg = headTilt.interpolate({ inputRange: [-3, 3], outputRange: ['-3deg', '3deg'] });
  const leftArmDeg = leftArmAngle.interpolate({ inputRange: [-25, 25], outputRange: ['-25deg', '25deg'] });
  const rightArmDeg = rightArmAngle.interpolate({ inputRange: [-25, 25], outputRange: ['-25deg', '25deg'] });
  const browTranslateY = browRaise.interpolate({ inputRange: [0, 1], outputRange: [0, -2.5] });

  // Clear visible lip sync cavity + lip contour (mouth center is x=47.86%, y=47.17% in 560x600 waist-up frame)
  const mouthHeight = mouthOpen.interpolate({ inputRange: [0, 1], outputRange: [0, 12] });
  const mouthWidth = mouthOpen.interpolate({ inputRange: [0, 1], outputRange: [20, 27] });
  const mouthOpacity = mouthOpen.interpolate({ inputRange: [0, 0.06, 1], outputRange: [0, 0.98, 1] });

  // Eye blink upper eyelid drop (eyes at x=39.6% & x=56.8%, y=35.3% in 560x600 waist-up frame)
  const eyelidHeight = blinkAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 18] });
  const eyelidOpacity = blinkAnim.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 0.96, 1] });

  return (
    <>
      {/* FLOATING BOTTOM-RIGHT CHATGPT-VOICE-STYLE ANIMATED ORB */}
      {!isOpen && (
        <View
          style={[
            styles.floatingCornerWrap,
            currentRouteName === 'Chatbot' && { bottom: 88 },
          ]}
          pointerEvents="box-none"
        >
          <Animated.View
            style={[styles.orbHaloRing, { transform: [{ scale: haloScale }], opacity: haloOpacity }]}
            pointerEvents="none"
          />
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleOpenModal}
            accessibilityRole="button"
            accessibilityLabel="Open AlphaCare 3D Guide Assistant"
            style={styles.orbTouchable}
          >
            <Animated.View style={[styles.orbSphere, { transform: [{ scale: orbBreathe }] }]}>
              <LinearGradient
                colors={['#F5F3FF', '#FDE7F3', '#E0F2FE']}
                start={{ x: 0.1, y: 0.05 }}
                end={{ x: 0.9, y: 0.95 }}
                style={StyleSheet.absoluteFill}
              />
              <Animated.View style={[styles.orbSwirlLayer, { transform: [{ rotate: spinDeg }] }]}>
                <LinearGradient
                  colors={['rgba(167,139,250,0.45)', 'rgba(255,255,255,0.65)', 'rgba(244,114,182,0.45)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.orbCloudBlobTop}
                />
              </Animated.View>
              <Animated.View style={[styles.orbSwirlLayer, { transform: [{ rotate: counterSpinDeg }] }]}>
                <LinearGradient
                  colors={['rgba(255,255,255,0.7)', 'rgba(56,189,248,0.35)', 'rgba(240,98,146,0.4)']}
                  start={{ x: 0.5, y: 0.2 }}
                  end={{ x: 0.5, y: 1 }}
                  style={styles.orbCloudBlobBottom}
                />
              </Animated.View>

              {/* Animated mini 3D Girl inside the Orb waving to invite exploration */}
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.orbMiniRig,
                  {
                    transform: [
                      { translateY: orbGirlBob },
                      { rotate: orbSwayDeg },
                    ],
                  },
                ]}
              >
                <Image source={GUIDE_TORSO} style={styles.orbMiniImg} resizeMode="contain" />
                <Image source={GUIDE_ARM_LEFT} style={styles.orbMiniImgAbs} resizeMode="contain" />
                <Animated.View
                  style={[
                    styles.orbMiniImgWrap,
                    {
                      transform: [
                        { translateX: 0.182 * 76 },
                        { translateY: 0.172 * 81 },
                        { rotate: orbWaveDeg },
                        { translateX: -0.182 * 76 },
                        { translateY: -0.172 * 81 },
                      ],
                    },
                  ]}
                >
                  <Image source={GUIDE_ARM_RIGHT} style={styles.orbMiniImg} resizeMode="contain" />
                </Animated.View>
                <Animated.View
                  style={[
                    styles.orbMiniImgWrap,
                    { transform: [{ translateY: orbGirlRing }] },
                  ]}
                >
                  <Image source={GUIDE_HOLO_RING} style={styles.orbMiniImg} resizeMode="contain" />
                </Animated.View>
              </Animated.View>

              <View style={styles.orbInnerHighlight} />
            </Animated.View>

            <View style={styles.orbPromptBadge}>
              <Text style={styles.orbPromptText}>Ask Aura ✨</Text>
            </View>
          </TouchableOpacity>
        </View>
      )}

      {/* PURE VOICE-FIRST 3D WAIST-UP PORTRAIT GUIDE MODAL (NO CHAT LOG CLUTTER) */}
      <Modal
        visible={isOpen}
        transparent
        animationType="fade"
        onRequestClose={handleCloseModal}
      >
        <View style={styles.modalBackdrop}>
          <LinearGradient
            colors={['#FFFFFF', '#F8F5FF', '#FDF2F8']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.voiceStageCard}
          >
            {/* Minimal Header: Status + Language Switch + Close */}
            <View style={styles.cardHeader}>
              <View style={styles.headerBadge}>
                <View
                  style={[
                    styles.statusDot,
                    isSpeaking && styles.statusDotSpeaking,
                    isListening && styles.statusDotListening,
                  ]}
                />
                <Text style={styles.headerBadgeText}>
                  {isListening
                    ? 'Listening...'
                    : isThinking
                      ? 'Thinking...'
                      : isSpeaking
                        ? 'Aura is speaking...'
                        : 'Aura • Voice Guide'}
                </Text>
              </View>

              <View style={styles.headerRight}>
                <View style={styles.langPillGroup}>
                  {MIC_LANGUAGE_CHOICES.map((opt) => (
                    <TouchableOpacity
                      key={opt.code}
                      onPress={() => setVoiceLang(opt.code)}
                      style={[styles.langPill, voiceLang === opt.code && styles.langPillActive]}
                    >
                      <Text style={[styles.langPillText, voiceLang === opt.code && styles.langPillTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity onPress={handleCloseModal} style={styles.closeBtn} activeOpacity={0.75}>
                  <Ionicons name="close" size={18} color="#334155" />
                </TouchableOpacity>
              </View>
            </View>

            {/* MAIN FOCUS: Waist-Up Close-Up 3D Girl with Articulated Hand Gestures, Blink, Brows & Lip-Sync */}
            <View style={styles.stageCenter}>
              {/* Reactive ChatGPT-style soft pastel aura behind portrait */}
              <Animated.View
                style={[
                  styles.stageAuraRing,
                  {
                    transform: [{ rotate: spinDeg }, { scale: speakAuraScale }],
                    opacity: isSpeaking || isListening ? 0.9 : 0.5,
                  },
                ]}
              >
                <LinearGradient
                  colors={['rgba(124,77,255,0.28)', 'rgba(240,98,146,0.25)', 'rgba(56,189,248,0.24)']}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>

              <Animated.View
                style={[
                  styles.portraitRig,
                  {
                    transform: [
                      { translateY: bodyBob },
                      { scale: bodyBreath },
                      { rotate: headTiltDeg },
                    ],
                  },
                ]}
              >
                {/* Layer 1: Waist-Up Torso & Expressive Head */}
                <Image source={GUIDE_TORSO} style={styles.rigLayerImg} resizeMode="contain" />

                {/* Layer 2: Viewer's Left Arm (pivots from Left Shoulder Socket) */}
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.rigLayerWrap,
                    {
                      transform: [
                        { translateX: LEFT_SHOULDER_DX },
                        { translateY: LEFT_SHOULDER_DY },
                        { rotate: leftArmDeg },
                        { translateX: -LEFT_SHOULDER_DX },
                        { translateY: -LEFT_SHOULDER_DY },
                      ],
                    },
                  ]}
                >
                  <Image source={GUIDE_ARM_LEFT} style={styles.rigLayerImg} resizeMode="contain" />
                </Animated.View>

                {/* Layer 3: Viewer's Right Explaining/Waving Arm (pivots from Right Shoulder + lifts subtly) */}
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.rigLayerWrap,
                    {
                      transform: [
                        { translateY: rightArmLift },
                        { translateX: RIGHT_SHOULDER_DX },
                        { translateY: RIGHT_SHOULDER_DY },
                        { rotate: rightArmDeg },
                        { translateX: -RIGHT_SHOULDER_DX },
                        { translateY: -RIGHT_SHOULDER_DY },
                      ],
                    },
                  ]}
                >
                  <Image source={GUIDE_ARM_RIGHT} style={styles.rigLayerImg} resizeMode="contain" />
                </Animated.View>

                {/* Layer 4: Floating Holographic Ring above her palm */}
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.rigLayerWrap,
                    { transform: [{ translateY: ringFloat }, { translateY: rightArmLift }] },
                  ]}
                >
                  <Image source={GUIDE_HOLO_RING} style={styles.rigLayerImg} resizeMode="contain" />
                </Animated.View>

                {/* Eyebrow Micro-Expression Accents */}
                <Animated.View
                  pointerEvents="none"
                  style={[styles.browLeft, { transform: [{ translateY: browTranslateY }] }]}
                />
                <Animated.View
                  pointerEvents="none"
                  style={[styles.browRight, { transform: [{ translateY: browTranslateY }] }]}
                />

                {/* Natural Eye Blink Eyelids */}
                <Animated.View
                  pointerEvents="none"
                  style={[styles.eyelidLeft, { height: eyelidHeight, opacity: eyelidOpacity }]}
                />
                <Animated.View
                  pointerEvents="none"
                  style={[styles.eyelidRight, { height: eyelidHeight, opacity: eyelidOpacity }]}
                />

                {/* Real-Time Lip-Sync Mouth Overlay (x=47.86%, y=47.17%) */}
                <Animated.View
                  pointerEvents="none"
                  style={[styles.lipOverlayWrap, { opacity: mouthOpacity }]}
                >
                  <Animated.View
                    style={[
                      styles.lipCavity,
                      { height: mouthHeight, width: mouthWidth },
                    ]}
                  >
                    <View style={styles.teethHighlight} />
                    <View style={styles.tongueShade} />
                  </Animated.View>
                </Animated.View>
              </Animated.View>
            </View>

            {/* Minimal Status Prompt + Optional Single-Line Type Drawer */}
            <View style={styles.bottomDeck}>
              {statusNotice ? (
                <Text style={styles.noticeText}>{statusNotice}</Text>
              ) : isThinking ? (
                <View style={styles.statusRow}>
                  <ActivityIndicator size="small" color="#7C4DFF" />
                  <Text style={styles.statusHint}>Thinking in your language...</Text>
                </View>
              ) : (
                <Text style={styles.statusHint}>
                  {isListening
                    ? (queryText ? `"${queryText}"` : 'Listening... speak in any language')
                    : isSpeaking
                      ? 'Explaining with voice...'
                      : (!isGenericGuideName(userName)
                        ? `Hi ${userName}! Tap the mic and ask anything in any language`
                        : 'Tap the mic and ask anything in any language')}
                </Text>
              )}

              {showTextInput && (
                <View style={styles.typeBar}>
                  <TextInput
                    style={styles.textInput}
                    value={queryText}
                    onChangeText={setQueryText}
                    placeholder="Type in English, हिंदी, मराठी..."
                    placeholderTextColor="#94A3B8"
                    onSubmitEditing={() => handleAskGuide()}
                    returnKeyType="send"
                    autoFocus
                  />
                  <TouchableOpacity
                    onPress={() => handleAskGuide()}
                    disabled={!queryText.trim() || isThinking}
                    style={[styles.sendBtn, (!queryText.trim() || isThinking) && styles.sendBtnDisabled]}
                  >
                    <Ionicons name="send" size={16} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              )}

              {/* ChatGPT-Voice Bottom Dock: [Replay/Stop]  [BIG MIC ORB]  [Keyboard Toggle] */}
              <View style={styles.voiceDock}>
                <TouchableOpacity
                  onPress={() => {
                    if (isSpeaking) stopSpeaking();
                    else if (lastSpoken.text) speakWithLipSync(lastSpoken.text, lastSpoken.lang);
                  }}
                  disabled={!isSpeaking && !lastSpoken.text}
                  style={[
                    styles.sideCircleBtn,
                    (!isSpeaking && !lastSpoken.text) && styles.sideCircleBtnDisabled,
                  ]}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={isSpeaking ? 'stop' : 'volume-high'}
                    size={20}
                    color={isSpeaking ? '#DC2626' : '#6D28D9'}
                  />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={toggleVoiceMic}
                  activeOpacity={0.85}
                  style={styles.mainMicTouch}
                >
                  <LinearGradient
                    colors={isListening ? ['#EC4899', '#EF4444'] : ['#7C4DFF', '#F06292']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={[styles.mainMicCircle, isListening && styles.mainMicCircleActive]}
                  >
                    <Ionicons name={isListening ? 'mic' : 'mic-outline'} size={28} color="#FFFFFF" />
                  </LinearGradient>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setShowTextInput((prev) => !prev)}
                  style={[styles.sideCircleBtn, showTextInput && styles.sideCircleBtnActive]}
                  activeOpacity={0.8}
                >
                  <Ionicons name="keypad-outline" size={19} color={showTextInput ? '#FFFFFF' : '#475569'} />
                </TouchableOpacity>
              </View>
            </View>
          </LinearGradient>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  floatingCornerWrap: {
    position: Platform.OS === 'web' ? 'fixed' : 'absolute',
    bottom: 22,
    right: 20,
    zIndex: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbHaloRing: {
    position: 'absolute',
    top: -4,
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: 'rgba(192, 132, 252, 0.45)',
  },
  orbTouchable: {
    alignItems: 'center',
    shadowColor: '#7C4DFF',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 8,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  orbSphere: {
    width: 70,
    height: 70,
    borderRadius: 35,
    overflow: 'hidden',
    borderWidth: 2.5,
    borderColor: '#C4B5FD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbMiniRig: {
    width: 76,
    height: 81,
    marginTop: 12,
    position: 'relative',
  },
  orbMiniImgWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 76,
    height: 81,
  },
  orbMiniImg: {
    width: 76,
    height: 81,
  },
  orbMiniImgAbs: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 76,
    height: 81,
  },
  orbPromptBadge: {
    marginTop: -10,
    backgroundColor: '#7C4DFF',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    shadowColor: '#4C1D95',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 4,
  },
  orbPromptText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  orbSwirlLayer: {
    position: 'absolute',
    width: 84,
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbCloudBlobTop: {
    width: 72,
    height: 44,
    borderRadius: 28,
    marginBottom: 14,
  },
  orbCloudBlobBottom: {
    width: 76,
    height: 46,
    borderRadius: 30,
    marginTop: 18,
  },
  orbInnerHighlight: {
    position: 'absolute',
    top: 4,
    left: 10,
    width: 24,
    height: 10,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.45)',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  voiceStageCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    shadowColor: '#4C1D95',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.28,
    shadowRadius: 30,
    elevation: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
    gap: 8,
  },
  headerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  statusDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#10B981',
  },
  statusDotListening: {
    backgroundColor: '#EC4899',
  },
  statusDotSpeaking: {
    backgroundColor: '#7C4DFF',
  },
  headerBadgeText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E1B4B',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  langPillGroup: {
    flexDirection: 'row',
    backgroundColor: 'rgba(241,245,249,0.9)',
    borderRadius: 10,
    padding: 2,
    gap: 2,
  },
  langPill: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 8,
  },
  langPillActive: {
    backgroundColor: '#7C4DFF',
  },
  langPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
  },
  langPillTextActive: {
    color: '#FFFFFF',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageCenter: {
    height: 344,
    alignItems: 'center',
    justifyContent: 'flex-end',
    position: 'relative',
    overflow: 'hidden',
    paddingBottom: 4,
  },
  stageAuraRing: {
    position: 'absolute',
    top: 24,
    width: 280,
    height: 280,
    borderRadius: 140,
    overflow: 'hidden',
  },
  portraitRig: {
    width: STAGE_W,
    height: STAGE_H,
    position: 'relative',
  },
  rigLayerWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: STAGE_W,
    height: STAGE_H,
  },
  rigLayerImg: {
    width: STAGE_W,
    height: STAGE_H,
  },
  browLeft: {
    position: 'absolute',
    top: '28.5%',
    left: '35.5%',
    width: 22,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: 'rgba(42, 48, 84, 0.32)',
  },
  browRight: {
    position: 'absolute',
    top: '28.5%',
    left: '53.5%',
    width: 22,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: 'rgba(42, 48, 84, 0.32)',
  },
  eyelidLeft: {
    position: 'absolute',
    top: '33.6%',
    left: '35.0%',
    width: 28,
    backgroundColor: '#E8BCAE',
    borderBottomWidth: 2,
    borderBottomColor: '#2B3258',
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
  },
  eyelidRight: {
    position: 'absolute',
    top: '33.6%',
    left: '52.2%',
    width: 28,
    backgroundColor: '#E8BCAE',
    borderBottomWidth: 2,
    borderBottomColor: '#2B3258',
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
  },
  lipOverlayWrap: {
    position: 'absolute',
    top: '47.2%',
    left: '47.9%',
    width: 30,
    height: 16,
    marginLeft: -15,
    marginTop: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lipCavity: {
    backgroundColor: '#782B23',
    borderRadius: 12,
    borderBottomWidth: 2,
    borderBottomColor: '#C86D5A',
    borderTopWidth: 1.5,
    borderTopColor: '#DEAA9D',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  teethHighlight: {
    width: '74%',
    height: 2.5,
    backgroundColor: '#FFF5F2',
    borderRadius: 2,
  },
  tongueShade: {
    width: '56%',
    height: 3,
    backgroundColor: '#D97B72',
    borderRadius: 2,
  },
  bottomDeck: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 18,
    alignItems: 'center',
    gap: 10,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusHint: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#64748B',
    textAlign: 'center',
  },
  noticeText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#DC2626',
    textAlign: 'center',
  },
  typeBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  textInput: {
    flex: 1,
    minWidth: 0,
    height: 40,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#DDD6FE',
    borderRadius: 20,
    paddingHorizontal: 14,
    fontSize: 13,
    color: '#0F172A',
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#7C4DFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: '#CBD5E1',
  },
  voiceDock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    marginTop: 2,
  },
  sideCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideCircleBtnActive: {
    backgroundColor: '#7C4DFF',
  },
  sideCircleBtnDisabled: {
    opacity: 0.4,
  },
  mainMicTouch: {
    borderRadius: 34,
    shadowColor: '#7C4DFF',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 8,
  },
  mainMicCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  mainMicCircleActive: {
    transform: [{ scale: 1.08 }],
  },
});
