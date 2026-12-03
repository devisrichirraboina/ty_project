import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Platform,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppIcon } from './icons/AppIcon';

const LANG_CODE_MAP = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
};

/**
 * Reusable VoiceInput component for Web SpeechRecognition + mobile fallback.
 * Works seamlessly with both ChatbotScreen and JournalScreen.
 */
export const VoiceInput = ({
  value = '',
  onChangeText,
  language = 'en',
  onAutoSend,
  autoSendEnabled = false,
  containerStyle,
}) => {
  const { t } = useTranslation();
  const [isRecording, setIsRecording] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Refs for tracking recognition session state safely across events
  const recognitionRef = useRef(null);
  const isUserRecordingRef = useRef(false);
  const baseTextRef = useRef('');
  const accumulatedFinalRef = useRef('');
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const pulseLoopRef = useRef(null);

  // Animated wave dots
  const dot1Anim = useRef(new Animated.Value(0.3)).current;
  const dot2Anim = useRef(new Animated.Value(0.3)).current;
  const dot3Anim = useRef(new Animated.Value(0.3)).current;

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopVoiceRecording(false);
    };
  }, []);

  // Pulsing animation control
  useEffect(() => {
    if (isRecording) {
      pulseLoopRef.current = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.25,
            duration: 500,
            useNativeDriver: Platform.OS !== 'web',
          }),
          Animated.timing(pulseAnim, {
            toValue: 1.0,
            duration: 500,
            useNativeDriver: Platform.OS !== 'web',
          }),
        ])
      );
      pulseLoopRef.current.start();

      // Wave dots loop
      Animated.loop(
        Animated.stagger(150, [
          Animated.sequence([
            Animated.timing(dot1Anim, { toValue: 1, duration: 300, useNativeDriver: Platform.OS !== 'web' }),
            Animated.timing(dot1Anim, { toValue: 0.3, duration: 300, useNativeDriver: Platform.OS !== 'web' }),
          ]),
          Animated.sequence([
            Animated.timing(dot2Anim, { toValue: 1, duration: 300, useNativeDriver: Platform.OS !== 'web' }),
            Animated.timing(dot2Anim, { toValue: 0.3, duration: 300, useNativeDriver: Platform.OS !== 'web' }),
          ]),
          Animated.sequence([
            Animated.timing(dot3Anim, { toValue: 1, duration: 300, useNativeDriver: Platform.OS !== 'web' }),
            Animated.timing(dot3Anim, { toValue: 0.3, duration: 300, useNativeDriver: Platform.OS !== 'web' }),
          ]),
        ])
      ).start();
    } else {
      if (pulseLoopRef.current) {
        pulseLoopRef.current.stop();
        pulseLoopRef.current = null;
      }
      pulseAnim.setValue(1);
    }
  }, [isRecording]);

  const startVoiceRecording = () => {
    setErrorMessage('');

    if (Platform.OS !== 'web') {
      setErrorMessage(
        'Voice input on native mobile requires a custom development build (expo-speech-recognition), not supported in Expo Go.'
      );
      setTimeout(() => setErrorMessage(''), 6000);
      return;
    }

    const SpeechRecognition =
      typeof window !== 'undefined'
        ? window.SpeechRecognition || window.webkitSpeechRecognition
        : null;

    if (!SpeechRecognition) {
      setErrorMessage(
        t('chat.voiceErrorUnsupported', 'Speech recognition is not supported in this browser. Try Chrome or Edge.')
      );
      setTimeout(() => setErrorMessage(''), 6000);
      return;
    }

    try {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch (e) { }
      }

      baseTextRef.current = value || '';
      accumulatedFinalRef.current = '';
      isUserRecordingRef.current = true;

      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = LANG_CODE_MAP[language] || 'en-IN';

      console.log('[VoiceInput] Initializing SpeechRecognition:', {
        lang: recognition.lang,
        continuous: recognition.continuous,
        interimResults: recognition.interimResults,
      });

      recognition.onstart = () => {
        console.log('[VoiceInput] Speech recognition started.');
        setIsRecording(true);
      };

      recognition.onresult = (event) => {
        console.log('[VoiceInput] onresult event fired. resultCount:', event.results.length);
        let currentInterim = '';
        let newlyFinalized = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const res = event.results[i];
          if (res.isFinal) {
            newlyFinalized += res[0].transcript;
          } else {
            currentInterim += res[0].transcript;
          }
        }

        if (newlyFinalized) {
          const trimmed = newlyFinalized.trim();
          if (trimmed) {
            accumulatedFinalRef.current = accumulatedFinalRef.current
              ? `${accumulatedFinalRef.current} ${trimmed}`
              : trimmed;
          }
        }

        const liveTranscript = (
          accumulatedFinalRef.current +
          (currentInterim ? ` ${currentInterim.trim()}` : '')
        ).trim();

        const combinedText = baseTextRef.current
          ? `${baseTextRef.current} ${liveTranscript}`
          : liveTranscript;

        console.log('[VoiceInput] Live text produced:', combinedText);
        if (onChangeText) {
          onChangeText(combinedText);
        }
      };

      recognition.onerror = (event) => {
        console.warn('[VoiceInput] Recognition error:', event.error);
        if (event.error === 'not-allowed' || event.error === 'permission-denied') {
          isUserRecordingRef.current = false;
          setIsRecording(false);
          setErrorMessage(
            t(
              'chat.voiceErrorNotAllowed',
              'Microphone access was denied. Please allow microphone permission in browser settings.'
            )
          );
        } else if (event.error === 'no-speech') {
          // Normal pause in speaking, do not terminate session
          console.log('[VoiceInput] No speech detected in chunk.');
        } else if (event.error === 'audio-capture') {
          isUserRecordingRef.current = false;
          setIsRecording(false);
          setErrorMessage(
            t('chat.voiceErrorAudio', 'No microphone was found on your device.')
          );
        } else if (event.error === 'network') {
          isUserRecordingRef.current = false;
          setIsRecording(false);
          setErrorMessage(
            t('chat.voiceErrorNetwork', 'Network error during speech recognition. Please check your connection.')
          );
        } else if (event.error === 'language-not-supported') {
          isUserRecordingRef.current = false;
          setIsRecording(false);
          setErrorMessage(
            t('chat.voiceErrorUnsupported', 'Language not supported for speech on this system.')
          );
        } else {
          setErrorMessage(`Microphone notice: ${event.error}`);
        }

        if (event.error !== 'no-speech') {
          setTimeout(() => setErrorMessage(''), 6000);
        }
      };

      recognition.onend = () => {
        console.log('[VoiceInput] onend triggered. isUserRecording:', isUserRecordingRef.current);
        // Chrome browser quirk: onend fires prematurely during pauses.
        // If user hasn't explicitly stopped recording, auto-restart.
        if (isUserRecordingRef.current) {
          try {
            console.log('[VoiceInput] Auto-restarting recognition session...');
            recognition.start();
          } catch (restartErr) {
            console.log('[VoiceInput] Auto-restart note:', restartErr.message);
            isUserRecordingRef.current = false;
            setIsRecording(false);
          }
        } else {
          setIsRecording(false);
        }
      };

      recognition.start();
    } catch (startErr) {
      console.error('[VoiceInput] Failed to start recognition:', startErr);
      isUserRecordingRef.current = false;
      setIsRecording(false);
      setErrorMessage(t('chat.voiceErrorStart', 'Could not open microphone. Please try again.'));
      setTimeout(() => setErrorMessage(''), 5000);
    }
  };

  const stopVoiceRecording = (keepText = true) => {
    isUserRecordingRef.current = false;
    setIsRecording(false);

    if (recognitionRef.current) {
      try {
        if (keepText) {
          recognitionRef.current.stop();
        } else {
          recognitionRef.current.abort();
        }
      } catch (e) { }
    }

    if (!keepText) {
      // User cancelled speech: restore original base text
      if (onChangeText) {
        onChangeText(baseTextRef.current);
      }
    } else if (autoSendEnabled && onAutoSend && accumulatedFinalRef.current) {
      setTimeout(() => {
        onAutoSend();
      }, 400);
    }
  };

  return (
    <View style={[styles.wrapper, containerStyle]}>
      {/* ERROR / NOTICE BANNER */}
      {errorMessage ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>⚠ {errorMessage}</Text>
          <TouchableOpacity onPress={() => setErrorMessage('')} style={styles.dismissBtn}>
            <Text style={styles.dismissBtnText}>✕</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* LIVE "LISTENING..." TOOLBAR WHEN RECORDING */}
      {isRecording && (
        <View style={styles.listeningBar}>
          <View style={styles.listeningLeft}>
            <View style={styles.liveDot} />
            <Text style={styles.listeningText}>
              {t('chat.recording', 'Listening...')} ({language.toUpperCase()})
            </Text>
            {/* Animated Waveform Dots */}
            <View style={styles.waveDotsRow}>
              <Animated.View style={[styles.waveDot, { opacity: dot1Anim }]} />
              <Animated.View style={[styles.waveDot, { opacity: dot2Anim }]} />
              <Animated.View style={[styles.waveDot, { opacity: dot3Anim }]} />
            </View>
          </View>

          <View style={styles.listeningActions}>
            {/* Cancel Button (X): Discards speech */}
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => stopVoiceRecording(false)}
              accessibilityLabel={t('chat.cancelRecording', 'Cancel voice recording')}
              activeOpacity={0.8}
            >
              <Text style={styles.cancelBtnText}>✕ {t('chat.discardSpeech', 'Cancel')}</Text>
            </TouchableOpacity>

            {/* Done / Keep Button (✓): Finishes recording and keeps text */}
            <TouchableOpacity
              style={styles.doneBtn}
              onPress={() => stopVoiceRecording(true)}
              accessibilityLabel={t('chat.doneRecording', 'Confirm voice recording')}
              activeOpacity={0.8}
            >
              <Text style={styles.doneBtnText}>✓ {t('chat.keepSpeech', 'Done')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* MIC BUTTON */}
      <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
        <TouchableOpacity
          style={[styles.micButton, isRecording && styles.micButtonActive]}
          onPress={isRecording ? () => stopVoiceRecording(true) : startVoiceRecording}
          accessibilityLabel={isRecording ? t('chat.stopRecording', 'Stop voice recording') : t('chat.startRecording', 'Start voice recording')}
          activeOpacity={0.85}
        >
          <AppIcon
            name="mic"
            size={18}
            color={isRecording ? '#FFFFFF' : '#7C3AED'}
            strokeWidth={2.2}
          />
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
  },
  micButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  micButtonActive: {
    backgroundColor: '#EF4444',
    borderColor: '#DC2626',
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 4,
  },
  listeningBar: {
    position: 'absolute',
    bottom: 46,
    left: -200,
    right: 0,
    minWidth: 260,
    backgroundColor: '#1E1B4B',
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 9999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 8,
  },
  listeningLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  listeningText: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
  },
  waveDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  waveDot: {
    width: 4,
    height: 12,
    borderRadius: 2,
    backgroundColor: '#A78BFA',
  },
  listeningActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cancelBtn: {
    backgroundColor: '#374151',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  cancelBtnText: {
    color: '#F87171',
    fontSize: 11,
    fontWeight: '700',
  },
  doneBtn: {
    backgroundColor: '#7C3AED',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  doneBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  errorBanner: {
    position: 'absolute',
    bottom: 46,
    right: 0,
    minWidth: 240,
    maxWidth: 320,
    backgroundColor: '#FEF2F2',
    borderColor: '#FECDD3',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 9999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  errorBannerText: {
    color: '#991B1B',
    fontSize: 11,
    fontWeight: '600',
    flex: 1,
    marginRight: 6,
  },
  dismissBtn: {
    padding: 2,
  },
  dismissBtnText: {
    color: '#991B1B',
    fontSize: 12,
    fontWeight: '800',
  },
});

