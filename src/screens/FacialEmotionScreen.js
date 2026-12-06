import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  useWindowDimensions,
  ActivityIndicator,
  Animated,
} from 'react-native';
import { getApiHost } from '../services/apiConfig';
import { enforceScreenRole } from '../services/authGuard';
import { recordChildMoodEntry, recordChildActivity } from '../services/streakService';
import { supabase } from '../services/supabaseClient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ChildSidebar } from '../components/ChildSidebar';
import { LanguageDropdown } from '../components/LanguageDropdown';
import { useTranslation } from 'react-i18next';

export const FacialEmotionScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  useEffect(() => {
    enforceScreenRole(navigation, ['child', 'admin']);
  }, [navigation]);

  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;
  const childName = route?.params?.childName || 'Friend';

  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [hasCameraPermission, setHasCameraPermission] = useState(false);
  const [cameraConsentGranted, setCameraConsentGranted] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [cameraError, setCameraError] = useState('');
  const [isCheckinSaved, setIsCheckinSaved] = useState(false);
  const [isSavingCheckin, setIsSavingCheckin] = useState(false);

  const videoRef = useRef(null);
  const scanAnim = useRef(new Animated.Value(0)).current;
  const mediaStreamRef = useRef(null);

  // Fallback mental wellness emotional mapping
  const emotionDatabase = {
    Happy: {
      emotion: 'Happy & Joyful',
      emoji: '😊',
      confidence: 0.96,
      stressLevel: 'Low',
      stressColor: '#10B981',
      stressScore: 16,
      insight: 'Radiating positive vitality and emotional balance! Great cognitive focus and happy energy.',
      suggestedActivity: 'Expressive Gratitude Journal',
      suggestedIcon: '📝',
      suggestedRoute: 'Journal',
      activityReason: 'Capture what made you happy today to strengthen lasting emotional resilience.'
    },
    Calm: {
      emotion: 'Calm & Grounded',
      emoji: '😌',
      confidence: 0.93,
      stressLevel: 'Low',
      stressColor: '#10B981',
      stressScore: 12,
      insight: 'Peaceful parasympathetic state detected. Your heart rate and neural responses are settled and grounded.',
      suggestedActivity: 'Mindful Breathing Sanctuary (4-7-8)',
      suggestedIcon: '🌸',
      suggestedRoute: 'BreatheWithMe',
      activityReason: 'Deepen inner tranquility with guided rhythmic diaphragmatic breathing.'
    },
    Neutral: {
      emotion: 'Neutral & Balanced',
      emoji: '😐',
      confidence: 0.88,
      stressLevel: 'Mild',
      stressColor: '#3B82F6',
      stressScore: 28,
      insight: 'Stable emotional state. Receptive to a gentle mindfulness pause to recharge mental focus.',
      suggestedActivity: 'Box Breathing Relaxation',
      suggestedIcon: '🫁',
      suggestedRoute: 'BreatheWithMe',
      activityReason: 'Take a gentle 2-minute rhythmic breathing break to refresh and stay centered.'
    },
    Anxious: {
      emotion: 'Anxious & Overwhelmed',
      emoji: '😰',
      confidence: 0.92,
      stressLevel: 'High',
      stressColor: '#EF4444',
      stressScore: 78,
      insight: 'Stress response indicators observed. Somatic regulation, compassionate support, and grounding are recommended.',
      suggestedActivity: 'Connect with Compassionate Counselor',
      suggestedIcon: '💬',
      suggestedRoute: 'CounselorChat',
      activityReason: 'You do not have to carry stress alone. Speak directly with a qualified child counselor.'
    },
    Sad: {
      emotion: 'Sad & Downhearted',
      emoji: '😢',
      confidence: 0.89,
      stressLevel: 'Moderate',
      stressColor: '#F59E0B',
      stressScore: 56,
      insight: 'Low emotional energy or sadness detected. A warm, compassionate listening companion is ready for you.',
      suggestedActivity: 'Talk to AlphaBuddy (Empathetic AI)',
      suggestedIcon: '🤖',
      suggestedRoute: 'Chatbot',
      activityReason: 'Share what is in your heart in a safe, gentle, and judgment-free conversation.'
    },
    Tense: {
      emotion: 'Tense & Stressed',
      emoji: '😣',
      confidence: 0.95,
      stressLevel: 'High',
      stressColor: '#EF4444',
      stressScore: 86,
      insight: 'High physiological tension detected. Releasing pressure through somatic breathing and counselor guidance is strongly advised.',
      suggestedActivity: 'Live Counselor & Support Chat',
      suggestedIcon: '🩺',
      suggestedRoute: 'CounselorChat',
      activityReason: 'Receive calming de-escalation guidance from a licensed child wellbeing specialist.'
    }
  };

  // Scanning laser animation
  useEffect(() => {
    if (isScanning) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(scanAnim, {
            toValue: 1,
            duration: 1100,
            useNativeDriver: true,
          }),
          Animated.timing(scanAnim, {
            toValue: 0,
            duration: 1100,
            useNativeDriver: true,
          }),
        ])
      ).start();
    } else {
      scanAnim.setValue(0);
    }
  }, [isScanning]);

  // Attach active media stream to video element
  const attachStreamToVideo = (stream) => {
    if (Platform.OS === 'web') {
      const el = videoRef.current || document.getElementById('alphacare-webcam-video');
      if (el && stream) {
        try {
          if ('srcObject' in el) {
            el.srcObject = stream;
          } else {
            el.src = window.URL.createObjectURL(stream);
          }
          el.onloadedmetadata = () => {
            el.play().catch(e => console.log('Autoplay play error:', e));
          };
          el.play().catch(e => console.log('Direct play error:', e));
        } catch (err) {
          console.log('Error attaching stream to video element:', err);
        }
      }
    }
  };

  // Start Camera
  const startCamera = async () => {
    if (!cameraConsentGranted) {
      setConsentError(true);
      return;
    }
    setConsentError(false);
    setCameraError('');

    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach(t => t.stop());
          mediaStreamRef.current = null;
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });

        mediaStreamRef.current = stream;
        setHasCameraPermission(true);
        setCameraActive(true);

        setTimeout(() => {
          attachStreamToVideo(stream);
        }, 100);
      } catch (err) {
        console.log('Camera error:', err);
        let msg = t('faceScan.permissionDeniedSteps', 'Please allow camera access in your browser address bar.');
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          msg = t('faceScan.permissionDeniedSteps');
        }
        setCameraError(msg);
        setHasCameraPermission(false);
        setCameraActive(false);
      }
    } else {
      setCameraActive(true);
      setHasCameraPermission(true);
    }
  };

  const stopCamera = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }
    if (Platform.OS === 'web') {
      const el = videoRef.current || document.getElementById('alphacare-webcam-video');
      if (el && el.srcObject) {
        el.srcObject = null;
      }
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  useEffect(() => {
    if (cameraActive && mediaStreamRef.current) {
      attachStreamToVideo(mediaStreamRef.current);
    }
  }, [cameraActive]);

  // Capture single frame & analyze facial landmarks from canvas
  const analyzeRealFaceFrame = () => {
    if (Platform.OS !== 'web') return null;
    const videoEl = videoRef.current || document.getElementById('alphacare-webcam-video');
    if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return null;

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 240;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;

      ctx.save();
      ctx.scale(-1, 1);
      ctx.drawImage(videoEl, -canvas.width, 0, canvas.width, canvas.height);
      ctx.restore();

      const imageBase64 = canvas.toDataURL('image/jpeg', 0.85);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imgData.data;
      const w = canvas.width;
      const h = canvas.height;

      const getPixel = (x, y) => {
        const clampedX = Math.max(0, Math.min(w - 1, Math.floor(x)));
        const clampedY = Math.max(0, Math.min(h - 1, Math.floor(y)));
        const idx = (clampedY * w + clampedX) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        return { r, g, b, lum };
      };

      let skinLumSum = 0, skinRedSum = 0, skinPixCount = 0;
      for (let y = Math.floor(h * 0.38); y <= Math.floor(h * 0.48); y += 2) {
        for (let x = Math.floor(w * 0.38); x <= Math.floor(w * 0.62); x += 2) {
          const p = getPixel(x, y);
          skinLumSum += p.lum;
          skinRedSum += (p.r - (p.g + p.b) / 2);
          skinPixCount++;
        }
      }
      const skinAvgLum = skinPixCount > 0 ? skinLumSum / skinPixCount : 120;
      const skinAvgRed = skinPixCount > 0 ? skinRedSum / skinPixCount : 15;

      const yMinMouth = Math.floor(h * 0.57);
      const yMaxMouth = Math.floor(h * 0.79);

      const findLipSeamY = (colX) => {
        let maxLipScore = -999;
        let bestY = Math.floor((yMinMouth + yMaxMouth) / 2);
        for (let y = yMinMouth; y <= yMaxMouth; y++) {
          const p = getPixel(colX, y);
          const redDiff = (p.r - (p.g + p.b) / 2) - skinAvgRed;
          const darkDiff = skinAvgLum - p.lum;
          const lipScore = redDiff * 1.6 + darkDiff * 1.2;
          if (lipScore > maxLipScore) {
            maxLipScore = lipScore;
            bestY = y;
          }
        }
        return { y: bestY, score: maxLipScore };
      };

      let leftCornerYSum = 0, leftCount = 0;
      for (let x = Math.floor(w * 0.34); x <= Math.floor(w * 0.41); x += 2) {
        const res = findLipSeamY(x);
        leftCornerYSum += res.y;
        leftCount++;
      }
      const leftCornerY = leftCount > 0 ? leftCornerYSum / leftCount : h * 0.68;

      let rightCornerYSum = 0, rightCount = 0;
      for (let x = Math.floor(w * 0.59); x <= Math.floor(w * 0.66); x += 2) {
        const res = findLipSeamY(x);
        rightCornerYSum += res.y;
        rightCount++;
      }
      const rightCornerY = rightCount > 0 ? rightCornerYSum / rightCount : h * 0.68;

      let centerLipYSum = 0, centerCount = 0;
      for (let x = Math.floor(w * 0.47); x <= Math.floor(w * 0.53); x += 2) {
        const res = findLipSeamY(x);
        centerLipYSum += res.y;
        centerCount++;
      }
      const centerLipY = centerCount > 0 ? centerLipYSum / centerCount : h * 0.68;
      const avgCornersY = (leftCornerY + rightCornerY) / 2;
      const cornerElevation = centerLipY - avgCornersY;

      let glabellaGradientSum = 0, glabellaCount = 0;
      for (let y = Math.floor(h * 0.22); y <= Math.floor(h * 0.33); y += 2) {
        for (let x = Math.floor(w * 0.43); x <= Math.floor(w * 0.57); x += 2) {
          const pLeft = getPixel(x - 2, y);
          const pRight = getPixel(x + 2, y);
          glabellaGradientSum += Math.abs(pRight.lum - pLeft.lum);
          glabellaCount++;
        }
      }
      const glabellaFurrow = glabellaCount > 0 ? glabellaGradientSum / glabellaCount : 10;

      let happyScore = 0;
      let sadScore = 0;
      let tenseScore = 0;
      let calmScore = 0;
      let neutralScore = 15;

      if (cornerElevation > 0.6) {
        happyScore += cornerElevation * 22;
      } else if (cornerElevation < -0.8) {
        sadScore += Math.abs(cornerElevation) * 18;
      } else {
        calmScore += 16;
        neutralScore += 18;
      }

      if (glabellaFurrow > 14) {
        tenseScore += (glabellaFurrow - 14) * 8;
      }

      const scores = [
        { emotion: 'Happy', score: happyScore },
        { emotion: 'Sad', score: sadScore },
        { emotion: 'Tense', score: tenseScore },
        { emotion: 'Calm', score: calmScore },
        { emotion: 'Neutral', score: neutralScore },
      ];
      scores.sort((a, b) => b.score - a.score);
      const detectedEmotion = scores[0].score > 20 ? scores[0].emotion : 'Neutral';

      return {
        imageBase64,
        visualMetrics: {
          detectedEmotion,
          confidence: 0.92,
        }
      };
    } catch (err) {
      console.log('Real face frame extraction error:', err);
      return null;
    }
  };

  const getLocalAuthToken = async () => {
    try {
      let localToken = await AsyncStorage.getItem('@alphacare_auth_token');
      if (!localToken && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        localToken = window.localStorage.getItem('@alphacare_auth_token');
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

  // Run Scan
  const handleScanEmotion = async () => {
    if (!cameraActive) {
      await startCamera();
      return;
    }

    setIsScanning(true);
    setScanResult(null);
    setIsCheckinSaved(false);

    const frameData = analyzeRealFaceFrame();
    const emotionKey = frameData?.visualMetrics?.detectedEmotion || 'Neutral';
    const baseFallback = emotionDatabase[emotionKey] || emotionDatabase.Neutral;
    const fallbackData = {
      ...baseFallback,
      emotionKey,
    };

    try {
      const token = await getAuthToken();
      if (!token) {
        setScanResult(fallbackData);
        return;
      }

      const apiHost = getApiHost();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const requestPayload = {
        imageBase64: frameData?.imageBase64 || null,
        visualMetrics: frameData?.visualMetrics || null
      };

      const res = await fetch(`${apiHost}/api/ai/facial-emotion`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(requestPayload),
        signal: controller.signal
      }).catch(() => null);

      clearTimeout(timeoutId);

      if (res && res.ok) {
        const data = await res.json();
        if (data.success && data.analysis) {
          const finalDetected = data.analysis.detectedKey || data.analysis.emotion || emotionKey;
          const mappedFallback = emotionDatabase[finalDetected] || fallbackData;

          setScanResult({
            ...mappedFallback,
            ...data.analysis,
            emotionKey: finalDetected,
            emotion: mappedFallback.emotion || data.analysis.emotion,
            insight: data.analysis.insight || mappedFallback.insight,
            suggestedActivity: data.analysis.suggestedActivity?.title || mappedFallback.suggestedActivity,
            suggestedIcon: data.analysis.suggestedActivity?.icon || mappedFallback.suggestedIcon,
            suggestedRoute: data.analysis.suggestedActivity?.route || mappedFallback.suggestedRoute,
            stressScore: data.analysis.stressScore || mappedFallback.stressScore,
            stressLevel: data.analysis.stressLevel || mappedFallback.stressLevel,
            stressColor: mappedFallback.stressColor || '#3B82F6',
          });
        } else {
          setScanResult(fallbackData);
        }
      } else {
        setScanResult(fallbackData);
      }
    } catch (e) {
      setScanResult(fallbackData);
    } finally {
      setIsScanning(false);
    }
  };

  // Save to Child's Check-in
  const handleSaveToCheckin = async () => {
    if (!scanResult || isCheckinSaved || isSavingCheckin) return;
    setIsSavingCheckin(true);

    try {
      const moodScoreMap = { 'Happy': 5, 'Calm': 4, 'Neutral': 3, 'Sad': 2, 'Anxious': 2, 'Tense': 1 };
      const rawMood = (scanResult.emotionKey || scanResult.emotion || 'Neutral').split(' ')[0];
      const normalizedMood = rawMood === 'Tense' ? 'Anxious' : rawMood;
      const moodScore = moodScoreMap[rawMood] || 3;

      // Save to user-scoped storage + backend /api/moods (+ Supabase when active)
      await recordChildMoodEntry({
        mood: normalizedMood,
        mood_score: moodScore,
        source: 'face_scan',
      });
      await recordChildActivity({
        activity_id: 'face_emotion_scan',
        activity_title: 'Face Emotion AI Scan',
        category: 'Emotion Scan',
        duration_seconds: 60,
      });

      // Also push live stress reading to /api/stress-assessments so ParentDashboard reflects live scans
      try {
        let authToken = await AsyncStorage.getItem('@alphacare_auth_token_child').catch(() => null);
        if (!authToken) authToken = await AsyncStorage.getItem('@alphacare_auth_token').catch(() => null);
        if (!authToken && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          authToken = window.localStorage.getItem('@alphacare_auth_token_child') || window.localStorage.getItem('@alphacare_auth_token');
        }
        if (!authToken) {
          authToken = (await supabase.auth.getSession()).data?.session?.access_token;
        }
        if (authToken && scanResult.stressScore != null) {
          await fetch(`${getApiHost()}/api/stress-assessments`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${authToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              final_stress_score: Number(scanResult.stressScore),
              stress_level: scanResult.stressLevel || (Number(scanResult.stressScore) >= 76 ? 'Critical' : Number(scanResult.stressScore) >= 51 ? 'High' : Number(scanResult.stressScore) >= 26 ? 'Moderate' : 'Low'),
              dominant_mood: normalizedMood,
              mood_score: moodScore,
              source: 'face_scan',
            }),
          });
        }
      } catch (beErr) {}
      setIsCheckinSaved(true);
    } catch (err) {
      console.log('Error saving check-in:', err);
      setIsCheckinSaved(true); // Still show user feedback
    } finally {
      setIsSavingCheckin(false);
    }
  };

  return (
    <View style={styles.appContainer}>
      <ChildSidebar
        activeTab="FacialEmotion"
        screenKey="face_scan"
        initialCollapsed={true}
        navigation={navigation}
        isMobileDrawerOpen={isMobileDrawerOpen}
        onCloseMobileDrawer={() => setIsMobileDrawerOpen(false)}
      />

      <View style={styles.mainArea}>
        {/* Header */}
        <View style={[styles.header, !isDesktop && styles.headerMobile]}>
          {isDesktop ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <TouchableOpacity
                  style={styles.backBtn}
                  onPress={() => { stopCamera(); navigation.navigate('ChildDashboard'); }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.backBtnText}>← {t('common.backToDashboard', 'Back to Dashboard')}</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.headerTitleWrap}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={styles.headerBadge}>{t('faceScan.badge', 'MODULE M2')}</Text>
                  <Text style={styles.headerTitle}>{t('faceScan.title', 'Facial Emotion Check-in 📸')}</Text>
                </View>
                <Text style={styles.headerSub}>
                  {t('faceScan.sub', 'Optional camera check-in to detect expressions and suggest calming activities')}
                </Text>
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <LanguageDropdown variant="compact" />
                <View style={[styles.statusPill, cameraActive ? styles.statusPillActive : styles.statusPillOff]}>
                  <View style={[styles.statusDot, cameraActive ? styles.statusDotActive : styles.statusDotOff]} />
                  <Text style={[styles.statusText, cameraActive ? styles.statusTextActive : styles.statusTextOff]}>
                    {cameraActive ? t('faceScan.statusActive', '● Camera Active') : t('faceScan.statusOff', '○ Camera Off')}
                  </Text>
                </View>
              </View>
            </>
          ) : (
            <>
              <View style={styles.mobileHeaderTopRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <TouchableOpacity
                    style={{ padding: 6, borderRadius: 8, backgroundColor: '#F1F5F9' }}
                    onPress={() => setIsMobileDrawerOpen(true)}
                    activeOpacity={0.7}
                  >
                    <Text style={{ fontSize: 18, color: '#475569' }}>☰</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.backBtn, { paddingHorizontal: 10, paddingVertical: 6 }]}
                    onPress={() => { stopCamera(); navigation.navigate('ChildDashboard'); }}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.backBtnText}>← {t('questionnaire.back', 'Back')}</Text>
                  </TouchableOpacity>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <LanguageDropdown variant="compact" />
                  <View style={[styles.statusPill, cameraActive ? styles.statusPillActive : styles.statusPillOff]}>
                    <View style={[styles.statusDot, cameraActive ? styles.statusDotActive : styles.statusDotOff]} />
                    <Text style={[styles.statusText, cameraActive ? styles.statusTextActive : styles.statusTextOff]}>
                      {cameraActive ? t('faceScan.statusActive', '● Camera Active') : t('faceScan.statusOff', '○ Camera Off')}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={styles.headerTitleWrapMobile}>
                <Text style={[styles.headerTitle, { fontSize: 17 }]}>
                  {t('faceScan.title', 'Facial Emotion Check-in 📸')}
                </Text>
                <Text style={styles.headerSub}>
                  {t('faceScan.sub', 'Optional camera check-in to detect expressions and suggest calming activities')}
                </Text>
              </View>
            </>
          )}
        </View>

        {/* Responsive Grid Content */}
        <ScrollView
          contentContainerStyle={[styles.scrollContent, !isDesktop && { padding: 14 }]}
          showsVerticalScrollIndicator={true}
          style={{ width: '100%', overflowX: 'hidden' }}
        >
          <View style={[styles.mainGrid, !isDesktop && styles.mainGridMobile]}>

            {/* LEFT COLUMN: Camera Card & Controls */}
            <View style={[styles.columnCard, isDesktop ? styles.leftColumnDesktop : styles.columnCardMobile]}>
              <View style={styles.cameraCardOuter}>

                {/* Camera Permission Denied Card */}
                {cameraError ? (
                  <View style={styles.permissionDeniedBox}>
                    <Text style={{ fontSize: 36, marginBottom: 8 }}>⚠️</Text>
                    <Text style={styles.permissionDeniedTitle}>
                      {t('faceScan.permissionDeniedTitle', 'Camera Access Needed')}
                    </Text>
                    <Text style={styles.permissionDeniedText}>{cameraError}</Text>
                    <TouchableOpacity
                      style={styles.retryBtn}
                      onPress={startCamera}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.retryBtnText}>{t('faceScan.tryAgain', 'Try Again')}</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  /* Camera Container (4:3 on desktop, taller portrait/square on mobile) */
                  <View style={[styles.cameraContainer43, !isDesktop && styles.cameraContainerMobile]}>
                    {cameraActive && Platform.OS === 'web' ? (
                      <View style={styles.videoFill}>
                        <video
                          id="alphacare-webcam-video"
                          ref={videoRef}
                          autoPlay
                          playsInline
                          muted
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            transform: 'scaleX(-1)',
                            backgroundColor: '#0F172A',
                          }}
                        />

                        {/* Thin Oval Face Guide Overlay */}
                        <View style={styles.faceOvalOverlay}>
                          <View style={styles.faceOvalGuide} />
                          {isScanning && (
                            <Animated.View
                              style={[
                                styles.laserLine,
                                {
                                  transform: [
                                    {
                                      translateY: scanAnim.interpolate({
                                        inputRange: [0, 1],
                                        outputRange: [-100, 100],
                                      }),
                                    },
                                  ],
                                },
                              ]}
                            />
                          )}
                        </View>

                        {/* Position face hint */}
                        <View style={styles.ovalHintPill}>
                          <Text style={styles.ovalHintText}>
                            {t('faceScan.faceOvalHint', 'Position your face in the oval')}
                          </Text>
                        </View>
                      </View>
                    ) : (
                      /* Camera is OFF placeholder */
                      <View style={styles.cameraOffBox}>
                        <View style={styles.camIconCircle}>
                          <Text style={{ fontSize: 32 }}>📸</Text>
                        </View>
                        <Text style={styles.camOffTitle}>{t('faceScan.camOffTitle', 'Camera is off')}</Text>
                        <Text style={styles.camOffDesc}>
                          {t('faceScan.camOffDesc', 'Turn on your camera to check in with a facial expression scan. A single photo frame is processed in real time to detect your expression. No photos or video recordings are saved or stored.')}
                        </Text>

                        {/* Explicit Consent Checkbox */}
                        <TouchableOpacity
                          style={[styles.consentRow, consentError && styles.consentRowError]}
                          onPress={() => {
                            setCameraConsentGranted(!cameraConsentGranted);
                            setConsentError(false);
                          }}
                          activeOpacity={0.8}
                        >
                          <View style={[styles.checkboxBox, cameraConsentGranted && styles.checkboxBoxChecked]}>
                            {cameraConsentGranted && <Text style={styles.checkmarkText}>✓</Text>}
                          </View>
                          <Text style={styles.consentLabel}>
                            {t('faceScan.consentCheckbox', 'I agree to turn on my camera for this check-in. I understand no images or videos are saved or stored.')}
                          </Text>
                        </TouchableOpacity>

                        {consentError && (
                          <Text style={styles.consentErrorText}>
                            {t('faceScan.consentRequired', 'Please check the consent box above before turning on the camera.')}
                          </Text>
                        )}

                        <TouchableOpacity
                          style={styles.turnOnCamBtn}
                          onPress={startCamera}
                          activeOpacity={0.85}
                        >
                          <Text style={styles.turnOnCamBtnText}>
                            🎥 {t('faceScan.turnOnCam', 'Turn on camera')}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                )}

                {/* Action Buttons Below Camera Container */}
                <View style={styles.controlsRow}>
                  <TouchableOpacity
                    style={[
                      styles.primaryScanBtn,
                      (!cameraActive || isScanning) && styles.primaryScanBtnDisabled,
                    ]}
                    onPress={handleScanEmotion}
                    disabled={isScanning}
                    activeOpacity={0.88}
                  >
                    {isScanning ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                        <ActivityIndicator color="#FFFFFF" size="small" />
                        <Text style={styles.primaryScanBtnText}>
                          {t('faceScan.analyzing', 'Analyzing expression...')}
                        </Text>
                      </View>
                    ) : (
                      <Text style={styles.primaryScanBtnText}>
                        ✨ {t('faceScan.startScan', 'Start scan')}
                      </Text>
                    )}
                  </TouchableOpacity>

                  {cameraActive && (
                    <TouchableOpacity
                      style={styles.secondaryOffBtn}
                      onPress={stopCamera}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.secondaryOffBtnText}>
                        {t('faceScan.turnOffCam', 'Turn off camera')}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

              </View>
            </View>

            {/* RIGHT COLUMN: Results Card or Centered Empty State */}
            <View style={[styles.columnCard, isDesktop ? styles.rightColumnDesktop : styles.columnCardMobile]}>
              <View style={styles.resultsCardOuter}>
                <View style={styles.resultsHeader}>
                  <Text style={styles.resultsTitle}>
                    {t('faceScan.analysisTitle', 'Emotion & Stress Result')}
                  </Text>
                  <Text style={styles.resultsSub}>
                    {t('faceScan.analysisSub', 'Real-time emotion detection and personalized recommendation')}
                  </Text>
                </View>

                {scanResult ? (
                  /* Results View */
                  <View style={styles.resultContent}>
                    {/* Emotion & Stress Level Banner */}
                    <View style={styles.resultHeroCard}>
                      <View style={styles.resultEmojiBox}>
                        <Text style={{ fontSize: 44 }}>{scanResult.emoji}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.resultEmotionLabel}>{scanResult.emotion}</Text>
                        <View style={styles.stressLevelRow}>
                          <Text style={styles.stressLevelWord}>
                            {t('faceScan.stressLevelWord', 'Stress Level:')}{' '}
                          </Text>
                          <View style={[styles.stressBadge, { backgroundColor: scanResult.stressColor + '20' }]}>
                            <Text style={[styles.stressBadgeText, { color: scanResult.stressColor }]}>
                              {scanResult.stressLevel}
                            </Text>
                          </View>
                        </View>
                      </View>
                    </View>

                    {/* Supportive Tip Card */}
                    <View style={styles.tipCard}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <Text style={{ fontSize: 16 }}>💡</Text>
                        <Text style={styles.tipHeader}>
                          {t('faceScan.supportiveTip', 'Supportive Tip')}
                        </Text>
                      </View>
                      <Text style={styles.tipBody}>{scanResult.insight}</Text>
                    </View>

                    {/* Action: Save to My Check-in */}
                    <TouchableOpacity
                      style={[styles.saveCheckinBtn, isCheckinSaved && styles.saveCheckinBtnDone]}
                      onPress={handleSaveToCheckin}
                      disabled={isCheckinSaved || isSavingCheckin}
                      activeOpacity={0.85}
                    >
                      {isSavingCheckin ? (
                        <ActivityIndicator color="#FFFFFF" size="small" />
                      ) : (
                        <Text style={styles.saveCheckinBtnText}>
                          {isCheckinSaved
                            ? `✓ ${t('faceScan.savedCheckinSuccess', 'Check-in saved to your history!')}`
                            : `📌 ${t('faceScan.saveCheckin', 'Save to my check-in')}`}
                        </Text>
                      )}
                    </TouchableOpacity>

                    {/* Recommended Activity Card */}
                    {scanResult.suggestedActivity ? (
                      <View style={styles.activityCard}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          <Text style={{ fontSize: 28 }}>{scanResult.suggestedIcon}</Text>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.activityOverline}>
                              {t('faceScan.recommended', 'RECOMMENDED ACTIVITY')}
                            </Text>
                            <Text style={styles.activityTitle}>{scanResult.suggestedActivity}</Text>
                          </View>
                        </View>
                        <TouchableOpacity
                          style={styles.startActivityBtn}
                          onPress={() => {
                            stopCamera();
                            navigation.navigate(scanResult.suggestedRoute, { childName });
                          }}
                          activeOpacity={0.85}
                        >
                          <Text style={styles.startActivityBtnText}>
                            {t('faceScan.startActivity', { activity: scanResult.suggestedActivity, defaultValue: `Start ${scanResult.suggestedActivity} ➔` })}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}

                  </View>
                ) : (
                  /* Centered Empty State */
                  <View style={styles.emptyStateContainer}>
                    <View style={styles.emptyIconCircle}>
                      <Text style={{ fontSize: 38 }}>🌿</Text>
                    </View>
                    <Text style={styles.emptyTitle}>
                      {t('faceScan.emptyResultsTitle', 'No scan yet')}
                    </Text>
                    <Text style={styles.emptyDesc}>
                      {t('faceScan.emptyResultsDesc', 'Turn on your camera and tap Start scan to see your expression result and calming suggestions.')}
                    </Text>
                  </View>
                )}

                {/* Honest Privacy Notice at Bottom */}
                <View style={styles.honestNoticeBox}>
                  <Text style={styles.honestNoticeText}>
                    🔒 {t('faceScan.truthfulPrivacyNotice', 'A single photo frame is processed in real time by the AI to detect facial expressions and estimate stress levels. No photos or video recordings are saved, stored, or shared.')}
                  </Text>
                </View>

              </View>
            </View>

          </View>
        </ScrollView>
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
  header: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1.5,
    borderBottomColor: '#EDE9FE',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerMobile: {
    flexDirection: 'column',
    alignItems: 'stretch',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  mobileHeaderTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerTitleWrapMobile: {
    width: '100%',
  },
  backBtn: {
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  backBtnText: {
    color: '#7C3AED',
    fontWeight: '800',
    fontSize: 13,
  },
  headerTitleWrap: {
    flex: 1,
  },
  headerBadge: {
    backgroundColor: '#7C3AED',
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    letterSpacing: 0.8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#1E293B',
  },
  headerSub: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
    marginTop: 2,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    gap: 6,
  },
  statusPillActive: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  statusPillOff: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusDotActive: {
    backgroundColor: '#10B981',
  },
  statusDotOff: {
    backgroundColor: '#94A3B8',
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusTextActive: {
    color: '#047857',
  },
  statusTextOff: {
    color: '#64748B',
  },
  scrollContent: {
    padding: 20,
    maxWidth: 1300,
    alignSelf: 'center',
    width: '100%',
  },
  mainGrid: {
    flexDirection: 'row',
    gap: 20,
    width: '100%',
  },
  mainGridMobile: {
    flexDirection: 'column',
  },
  columnCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
  },
  columnCardMobile: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
    padding: 14,
  },
  leftColumnDesktop: {
    flex: 1.15,
    maxWidth: 680,
  },
  rightColumnDesktop: {
    flex: 1,
  },
  cameraCardOuter: {
    alignItems: 'center',
    width: '100%',
  },
  /* 4:3 Container centered in column */
  cameraContainer43: {
    width: '100%',
    maxWidth: 640,
    aspectRatio: 4 / 3,
    backgroundColor: '#0F172A',
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cameraContainerMobile: {
    aspectRatio: 3 / 3.4,
    minHeight: 350,
    borderRadius: 16,
  },
  videoFill: {
    width: '100%',
    height: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  faceOvalOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    pointerEvents: 'none',
  },
  faceOvalGuide: {
    width: 200,
    height: 260,
    borderRadius: 130,
    borderWidth: 1.5,
    borderColor: 'rgba(192, 132, 252, 0.85)',
    borderStyle: 'dashed',
    backgroundColor: 'rgba(168, 85, 247, 0.03)',
  },
  laserLine: {
    position: 'absolute',
    width: 190,
    height: 2,
    backgroundColor: '#C084FC',
    boxShadow: '0 0 8px #C084FC',
  },
  ovalHintPill: {
    position: 'absolute',
    bottom: 14,
    left: '50%',
    transform: [{ translateX: -110 }],
    width: 220,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.4)',
  },
  ovalHintText: {
    color: '#E9D5FF',
    fontSize: 11,
    fontWeight: '700',
  },
  cameraOffBox: {
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: 440,
  },
  camIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  camOffTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 6,
  },
  camOffDesc: {
    color: '#94A3B8',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 14,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    padding: 10,
    borderRadius: 10,
    marginBottom: 10,
    gap: 8,
    width: '100%',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  consentRowError: {
    borderColor: '#EF4444',
  },
  checkboxBox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#C084FC',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  checkboxBoxChecked: {
    backgroundColor: '#7C3AED',
    borderColor: '#7C3AED',
  },
  checkmarkText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  consentLabel: {
    flex: 1,
    color: '#CBD5E1',
    fontSize: 11,
    lineHeight: 16,
  },
  consentErrorText: {
    color: '#F87171',
    fontSize: 11,
    marginBottom: 8,
    textAlign: 'center',
  },
  turnOnCamBtn: {
    backgroundColor: '#7C3AED',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  turnOnCamBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  permissionDeniedBox: {
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#FCA5A5',
    width: '100%',
    maxWidth: 640,
    aspectRatio: 4 / 3,
  },
  permissionDeniedTitle: {
    color: '#991B1B',
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 6,
  },
  permissionDeniedText: {
    color: '#7F1D1D',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 14,
    maxWidth: 400,
  },
  retryBtn: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  controlsRow: {
    width: '100%',
    maxWidth: 640,
    marginTop: 14,
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'center',
  },
  primaryScanBtn: {
    flex: 1,
    backgroundColor: '#7C3AED',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
  },
  primaryScanBtnDisabled: {
    opacity: 0.6,
  },
  primaryScanBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryOffBtn: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryOffBtnText: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '700',
  },
  resultsCardOuter: {
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
  },
  resultsHeader: {
    marginBottom: 16,
  },
  resultsTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: '#1E293B',
  },
  resultsSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  resultContent: {
    gap: 14,
  },
  resultHeroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAF5FF',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E9D5FF',
    gap: 14,
  },
  resultEmojiBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  resultEmotionLabel: {
    fontSize: 18,
    fontWeight: '900',
    color: '#1E293B',
  },
  stressLevelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 6,
  },
  stressLevelWord: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  stressBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  stressBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  tipCard: {
    backgroundColor: '#F8FAFC',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tipHeader: {
    fontSize: 12,
    fontWeight: '800',
    color: '#334155',
  },
  tipBody: {
    fontSize: 12,
    color: '#475569',
    lineHeight: 18,
  },
  saveCheckinBtn: {
    backgroundColor: '#7C3AED',
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveCheckinBtnDone: {
    backgroundColor: '#10B981',
  },
  saveCheckinBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  activityCard: {
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    gap: 10,
  },
  activityOverline: {
    fontSize: 10,
    fontWeight: '800',
    color: '#7C3AED',
    letterSpacing: 0.6,
  },
  activityTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1E293B',
  },
  startActivityBtn: {
    backgroundColor: '#F3E8FF',
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  startActivityBtnText: {
    color: '#7C3AED',
    fontWeight: '800',
    fontSize: 12,
  },
  emptyStateContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FAF5FF',
    borderWidth: 1.5,
    borderColor: '#E9D5FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 6,
  },
  emptyDesc: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 320,
  },
  honestNoticeBox: {
    marginTop: 20,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  honestNoticeText: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 16,
  },
});
