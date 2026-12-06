import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ImageBackground,
  Image,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../services/supabaseClient';
import { getApiHost } from '../services/apiConfig';
import { enforceScreenRole } from '../services/authGuard';
import { syncAndLoadChildMoods } from '../services/streakService';
import { ChildSidebar } from '../components/ChildSidebar';
import { AppIcon } from '../components/icons/AppIcon';
import { LanguageDropdown } from '../components/LanguageDropdown';
import { VoiceInput } from '../components/VoiceInput';
import { preloadSpeechVoices, pickPreferredFemaleVoice } from '../utils/voiceSelector';

// Master knowledge base using the exact 57 questionnaire questions
const QUESTIONNAIRE_QUESTIONS = [
  // Academic Stress
  { id: 1, category: 'Academic Stress', text: 'How have you been feeling about your schoolwork lately?' },
  { id: 2, category: 'Academic Stress', text: 'Do you often worry about your exams or your grades?' },
  { id: 3, category: 'Academic Stress', text: 'Is it hard for you to concentrate when you are studying?' },
  { id: 4, category: 'Academic Stress', text: 'Do you ever feel pressured to do really well in school?' },
  { id: 5, category: 'Academic Stress', text: 'Do homework or assignments sometimes make you feel overwhelmed?' },
  { id: 6, category: 'Academic Stress', text: 'Do you feel nervous before a test or presentation?' },
  { id: 7, category: 'Academic Stress', text: 'Have you ever avoided studying because it made you feel stressed?' },

  // Emotional Well-being
  { id: 8, category: 'Emotional Well-being', text: 'Do you sometimes feel sad without knowing why?' },
  { id: 9, category: 'Emotional Well-being', text: 'Have you been feeling nervous or anxious lately?' },
  { id: 10, category: 'Emotional Well-being', text: 'Do little things make you feel angry or irritated easily?' },
  { id: 11, category: 'Emotional Well-being', text: 'Do you ever feel lonely, even when other people are around?' },
  { id: 12, category: 'Emotional Well-being', text: 'Have you been feeling emotionally tired or drained?' },
  { id: 13, category: 'Emotional Well-being', text: 'Do you find yourself thinking too much about small problems?' },
  { id: 14, category: 'Emotional Well-being', text: 'Do you feel confident that you can handle your emotions?' },

  // Sleep & Physical Health
  { id: 15, category: 'Sleep & Physical Health', text: 'Do you have trouble falling asleep at night?' },
  { id: 16, category: 'Sleep & Physical Health', text: 'Do you wake up feeling tired most mornings?' },
  { id: 17, category: 'Sleep & Physical Health', text: 'Does stress make it difficult for you to sleep well?' },
  { id: 18, category: 'Sleep & Physical Health', text: 'When you are stressed, do you get headaches or stomach aches?' },
  { id: 19, category: 'Sleep & Physical Health', text: 'Do you usually feel energetic during the day?' },

  // Family & Friends
  { id: 20, category: 'Family & Friends', text: 'Can you easily talk to your parents or guardians when something is bothering you?' },
  { id: 21, category: 'Family & Friends', text: 'Do you feel supported by your family?' },
  { id: 22, category: 'Family & Friends', text: 'Do you enjoy spending time with your friends?' },
  { id: 23, category: 'Family & Friends', text: 'Have you ever felt left out by your classmates or friends?' },
  { id: 24, category: 'Family & Friends', text: 'Do you feel safe and comfortable at home?' },
  { id: 25, category: 'Family & Friends', text: 'Is there someone you trust when you need help?' },

  // School Environment
  { id: 26, category: 'School Environment', text: 'Do you feel comfortable and happy when you are at school?' },
  { id: 27, category: 'School Environment', text: 'Do you feel accepted by your classmates?' },
  { id: 28, category: 'School Environment', text: 'Do you ever worry about what other people think of you?' },
  { id: 29, category: 'School Environment', text: 'Has anyone at school ever bullied you, teased you, or made you feel bad?' },
  { id: 30, category: 'School Environment', text: 'If you are having a problem, do your teachers try to help and support you?' },

  // Coping Strategies
  { id: 31, category: 'Coping Strategies', text: 'When you are feeling stressed, do you spend a lot of time on your phone or social media?' },
  { id: 32, category: 'Coping Strategies', text: 'Do you like playing games to help you forget your worries?' },
  { id: 33, category: 'Coping Strategies', text: 'Do you listen to music when you want to relax?' },
  { id: 34, category: 'Coping Strategies', text: 'Do you play sports or exercise to help yourself feel better?' },
  { id: 35, category: 'Coping Strategies', text: 'Have you ever tried taking deep breaths or doing simple relaxation exercises when you are stressed?' },
  { id: 36, category: 'Coping Strategies', text: 'When you are upset, do you talk to someone you trust?' },
  { id: 37, category: 'Coping Strategies', text: 'Do you usually keep your feelings to yourself instead of telling someone?' },

  // Life Events
  { id: 38, category: 'Life Events', text: 'Has something really stressful happened to you in the last few months?' },
  { id: 39, category: 'Life Events', text: 'Has stress changed your daily routine or the things you usually do?' },
  { id: 40, category: 'Life Events', text: 'After something upsetting happens, do you find it hard to get back to your normal routine?' },
  { id: 41, category: 'Life Events', text: 'Do you avoid doing important things because you are feeling stressed?' },

  // Self-Esteem & Resilience
  { id: 42, category: 'Self-Esteem & Resilience', text: 'Do you believe you can solve difficult problems?' },
  { id: 43, category: 'Self-Esteem & Resilience', text: 'Are you proud of yourself and the things you do?' },
  { id: 44, category: 'Self-Esteem & Resilience', text: 'When something does not go your way, do you recover and move on quickly?' },
  { id: 45, category: 'Self-Esteem & Resilience', text: 'Do you feel hopeful and excited about your future?' },
  { id: 46, category: 'Self-Esteem & Resilience', text: 'Do you believe you can achieve your dreams and goals?' },
  { id: 47, category: 'Self-Esteem & Resilience', text: 'When things become difficult, do you ever feel like giving up?' },

  // Help-Seeking
  { id: 48, category: 'Help-Seeking', text: 'If you feel stressed or worried, do you know where you can get help?' },
  { id: 49, category: 'Help-Seeking', text: 'If you needed help, would you feel comfortable talking to a counselor or another trusted adult?' },
  { id: 50, category: 'Help-Seeking', text: 'Do you feel comfortable asking adults for support when you need it?' },
  { id: 51, category: 'Help-Seeking', text: 'Do you think taking care of your mental health is important?' },

  // AI Project Questions
  { id: 52, category: 'AI Project Questions', text: 'Would you like an app that lets you track your mood every day?' },
  { id: 53, category: 'AI Project Questions', text: 'Would you try simple breathing exercises if an app suggested them?' },
  { id: 54, category: 'AI Project Questions', text: 'Would you like gentle reminders to help you take care of your mental well-being?' },
  { id: 55, category: 'AI Project Questions', text: 'Would you feel comfortable answering questions about your mood honestly in an app?' },
  { id: 56, category: 'AI Project Questions', text: 'Do you think AI can help notice stress early and support children?' },
  { id: 57, category: 'AI Project Questions', text: 'If this app helped you feel better, would you recommend it to your friends?' },
];

export const ChatbotScreen = ({ navigation, route }) => {
  const { t, i18n } = useTranslation();
  const currentLangCode = i18n.language || 'en';
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);

  // Strict helper: a child's name must NEVER be a counselor, parent, or generic placeholder
  const isInvalidChildName = (name) => {
    if (!name || typeof name !== 'string') return true;
    const n = name.trim().toLowerCase();
    return (
      n === 'student' ||
      n === 'child' ||
      n === 'there' ||
      n.includes('counselor') ||
      n.includes('parent') ||
      n.includes('dr.')
    );
  };

  const initialParamName = route.params?.childName;
  const initialValidName = !isInvalidChildName(initialParamName) ? initialParamName : 'Friend';
  const [childName, setChildName] = useState(initialValidName);
  const [recentMood, setRecentMood] = useState(route.params?.initialMood || null);

  // Helper to generate truthful greeting based on real mood within 24h or neutral default
  const getInitialGreeting = (mood, name) => {
    const validName = !isInvalidChildName(name) ? name : 'Friend';
    if (mood) {
      return t('chat.greetingMoodObserved', {
        name: validName,
        mood: mood.toLowerCase(),
        defaultValue: `Hi ${validName}! I saw you marked feeling ${mood.toLowerCase()} today. I'm right here if you want to chat about it.`
      });
    }
    return t('chat.greetingNeutralDefault', {
      name: validName,
      defaultValue: `Hi ${validName}! How are you feeling today?`
    });
  };

  const [messages, setMessages] = useState([
    {
      id: '1',
      sender: 'ai',
      text: getInitialGreeting(route.params?.initialMood || null, initialValidName),
      time: t('time.justNow', 'Just now'),
    },
  ]);

  // Check for real mood entries logged in the last 24h
  useEffect(() => {
    (async () => {
      try {
        let detectedMood = route.params?.initialMood || null;
        if (!detectedMood) {
          const parsed = await syncAndLoadChildMoods().catch(() => []);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const latest = parsed[parsed.length - 1];
            const entryTime = new Date(latest.created_at || latest.date).getTime();
            // Only claim emotion if recorded within the last 24 hours
            if (Date.now() - entryTime <= 24 * 60 * 60 * 1000 && latest.mood) {
              detectedMood = latest.mood;
            }
          }
        }
        setRecentMood(detectedMood);
        setMessages(prev => {
          if (prev.length === 1 && prev[0].id === '1') {
            return [{
              ...prev[0],
              text: getInitialGreeting(detectedMood, childName),
            }];
          }
          return prev;
        });
      } catch (e) {
        console.warn('[Chatbot] Mood check note:', e.message);
      }
    })();
  }, []);

  // Reactive language switch: update greeting immediately if language changes
  useEffect(() => {
    setMessages(prev => {
      if (prev.length === 1 && prev[0].id === '1') {
        return [{
          ...prev[0],
          text: getInitialGreeting(recentMood, childName),
          time: t('time.justNow', 'Just now'),
        }];
      }
      return prev;
    });
  }, [currentLangCode, recentMood, childName]);

  const [inputText, setInputText] = useState('');
  const [pendingAttachment, setPendingAttachment] = useState(null);
  const [showHelpline, setShowHelpline] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [askedQuestionIds, setAskedQuestionIds] = useState([]);
  const scrollViewRef = useRef();

  // Voice Input (Speech Recognition) State
  const [isListening, setIsListening] = useState(false);
  const [speechNotice, setSpeechNotice] = useState('');
  const recognitionRef = useRef(null);

  // Voice Output (Speech Synthesis) State
  const [playingMsgId, setPlayingMsgId] = useState(null);

  const LANG_SPEECH_MAP = {
    en: 'en-IN',
    hi: 'hi-IN',
    mr: 'mr-IN',
  };

  const startListening = () => {
    if (Platform.OS === 'web') {
      const SpeechRecognition = typeof window !== 'undefined'
        ? (window.SpeechRecognition || window.webkitSpeechRecognition)
        : null;

      if (!SpeechRecognition) {
        setSpeechNotice(t('chat.micUnsupported', 'Voice recognition is supported in Google Chrome and Microsoft Edge on desktop.'));
        setTimeout(() => setSpeechNotice(''), 6000);
        return;
      }

      try {
        if (recognitionRef.current) {
          try { recognitionRef.current.abort(); } catch (e) { }
        }

        const recognition = new SpeechRecognition();
        recognitionRef.current = recognition;
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = LANG_SPEECH_MAP[currentLangCode] || 'en-IN';

        recognition.onstart = () => {
          setIsListening(true);
          setSpeechNotice('');
        };

        recognition.onresult = (event) => {
          let transcript = '';
          for (let i = 0; i < event.results.length; ++i) {
            transcript += event.results[i][0].transcript;
          }
          if (transcript) {
            setInputText(transcript);
          }
        };

        recognition.onerror = (event) => {
          console.error('[Voice Input] Error:', event.error);
          setIsListening(false);
          if (event.error === 'not-allowed' || event.error === 'permission-denied') {
            setSpeechNotice(t('chat.micDenied', 'Microphone access was denied. Please allow microphone permission in your browser settings.'));
          } else if (event.error !== 'no-speech') {
            setSpeechNotice(`Microphone error: ${event.error}`);
          }
          setTimeout(() => setSpeechNotice(''), 6000);
        };

        recognition.onend = () => {
          setIsListening(false);
        };

        recognition.start();
      } catch (err) {
        console.error('[Voice Input] Start error:', err);
        setIsListening(false);
        setSpeechNotice('Could not start microphone. Please try again.');
        setTimeout(() => setSpeechNotice(''), 5000);
      }
    } else {
      setSpeechNotice('Voice input on mobile requires a development build (expo-speech-recognition).');
      setTimeout(() => setSpeechNotice(''), 5000);
    }
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (e) { }
    }
    setIsListening(false);
  };

  const handleSpeak = (msgId, text) => {
    if (playingMsgId === msgId) {
      stopSpeaking();
      return;
    }

    stopSpeaking();

    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        preloadSpeechVoices();
        const utterance = new SpeechSynthesisUtterance(text);
        let targetLang = LANG_SPEECH_MAP[currentLangCode] || 'en-IN';
        if (/[\u0900-\u097F]/.test(text) && currentLangCode === 'en') {
          targetLang = /[\u0933]|आहे|नाही|मला|तुला|माझ|काय|आवड|छान/.test(text) ? 'mr-IN' : 'hi-IN';
        }
        const { voice, pitch } = pickPreferredFemaleVoice(targetLang);
        utterance.lang = voice?.lang || targetLang;
        utterance.rate = 0.96;
        utterance.pitch = pitch;

        if (voice) {
          utterance.voice = voice;
        } else if (currentLangCode !== 'en') {
          setSpeechNotice(t('chat.voiceNotInstalled', 'Voice synthesizer for this language is not installed on your system. Using default voice.'));
          setTimeout(() => setSpeechNotice(''), 5000);
        }

        utterance.onend = () => setPlayingMsgId(null);
        utterance.onerror = () => setPlayingMsgId(null);

        setPlayingMsgId(msgId);
        window.speechSynthesis.speak(utterance);
      } catch (e) {
        console.warn('[Voice Output] Speech error:', e);
        setPlayingMsgId(null);
      }
    } else {
      try {
        const Speech = require('expo-speech');
        setPlayingMsgId(msgId);
        Speech.speak(text, {
          language: LANG_SPEECH_MAP[currentLangCode] || 'en-IN',
          onDone: () => setPlayingMsgId(null),
          onError: () => setPlayingMsgId(null)
        });
      } catch (e) {
        setPlayingMsgId(null);
      }
    }
  };

  const stopSpeaking = () => {
    setPlayingMsgId(null);
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    try {
      const Speech = require('expo-speech');
      Speech.stop();
    } catch (e) { }
  };

  useEffect(() => {
    const checkAccessAndInit = async () => {
      const isAllowed = await enforceScreenRole(navigation, ['child', 'admin']);
      if (!isAllowed) return;

      let resolvedName = route.params?.childName;
      if (isInvalidChildName(resolvedName)) {
        resolvedName = null;
      }

      let hasLocalToken = false;
      try {
        let childToken = (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage)
          ? window.sessionStorage.getItem('@alphacare_tab_auth_token_child')
          : null;
        if (!childToken) childToken = await AsyncStorage.getItem('@alphacare_auth_token_child');
        if (!childToken && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          childToken = window.localStorage.getItem('@alphacare_auth_token_child');
        }
        if (!resolvedName && Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
          const tabName = window.sessionStorage.getItem('@alphacare_tab_child_name');
          if (tabName && !isInvalidChildName(tabName)) resolvedName = tabName.trim();
        }
        let localToken = childToken || await AsyncStorage.getItem('@alphacare_auth_token');
        if (!localToken && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          localToken = window.localStorage.getItem('@alphacare_auth_token');
        }
        hasLocalToken = Boolean(localToken);

        // Highest priority: verified child JWT token name / scoped nickname
        if (!resolvedName && childToken && typeof atob === 'function') {
          try {
            const p = String(childToken).split('.')[1];
            if (p) {
              const dec = JSON.parse(decodeURIComponent(escape(atob(p.replace(/-/g, '+').replace(/_/g, '/')))));
              const nickKey = dec?.sub ? `@alphacare_child_nickname_${dec.sub}` : null;
              const nick = nickKey ? (await AsyncStorage.getItem(nickKey).catch(() => null)) : null;
              const tName = nick || dec?.name || dec?.username;
              if (tName && !isInvalidChildName(tName)) resolvedName = String(tName).trim();
            }
          } catch (e) {}
        }
        if (!resolvedName) {
          let cName = await AsyncStorage.getItem('@alphacare_child_name').catch(() => null);
          if (!cName && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
            cName = window.localStorage.getItem('@alphacare_child_name');
          }
          if (cName && !isInvalidChildName(cName)) resolvedName = cName.trim();
        }

        let activeEmail = await AsyncStorage.getItem('@alphacare_child_email') || await AsyncStorage.getItem('@alphacare_active_user_email');
        let activeName = await AsyncStorage.getItem('@alphacare_active_user_name');
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          if (!activeEmail) activeEmail = window.localStorage.getItem('@alphacare_active_user_email');
          if (!activeName) activeName = window.localStorage.getItem('@alphacare_active_user_name');
        }

        // If stale counselor session leaked into active storage, purge it
        if (
          (activeEmail && (activeEmail.toLowerCase().includes('veda') || activeEmail.toLowerCase().includes('counselor'))) ||
          (activeName && (activeName.toLowerCase().includes('veda') || activeName.toLowerCase().includes('siddi')))
        ) {
          await AsyncStorage.removeItem('@alphacare_active_user_name');
          await AsyncStorage.removeItem('@alphacare_counselor_cached_profile');
          await AsyncStorage.removeItem('@alphacare_child_profile_settings');
          if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.removeItem('@alphacare_active_user_name');
            window.localStorage.removeItem('@alphacare_counselor_cached_profile');
            window.localStorage.removeItem('@alphacare_child_profile_settings');
          }
        } else if (!resolvedName && activeName && !isInvalidChildName(activeName)) {
          resolvedName = activeName;
        }

        // Check child profile settings only if it matches the active email (avoid stale other-user profile leak)
        if (!resolvedName) {
          const childProfileRaw = await AsyncStorage.getItem('@alphacare_child_profile_settings');
          if (childProfileRaw) {
            const cp = JSON.parse(childProfileRaw);
            const emailMatches = !activeEmail || !cp.email || cp.email.toLowerCase() === activeEmail.toLowerCase();
            if (emailMatches && cp.name && !isInvalidChildName(cp.name)) {
              resolvedName = cp.name;
            }
          }
        }

        // Fallback to active email prefix before touching older cached lists
        if (!resolvedName && activeEmail && activeEmail.includes('@')) {
          const prefix = activeEmail.split('@')[0];
          if (!isInvalidChildName(prefix)) {
            resolvedName = prefix.charAt(0).toUpperCase() + prefix.slice(1);
          }
        }

        // Check saved profile list only when no active local auth session exists
        if (!resolvedName && !hasLocalToken) {
          const savedProfilesRaw = await AsyncStorage.getItem('@alphacare_saved_profiles_list');
          if (savedProfilesRaw) {
            const list = JSON.parse(savedProfilesRaw);
            if (Array.isArray(list) && list.length > 0) {
              const lastChild = [...list].reverse().find(p => p.name && !isInvalidChildName(p.name));
              if (lastChild) resolvedName = lastChild.name;
            }
          }
        }

        // Check last registered email only when no active local auth session exists
        if (!resolvedName && !hasLocalToken) {
          const lastEmail = await AsyncStorage.getItem('@alphacare_last_registered_email');
          if (lastEmail) {
            const prefix = lastEmail.split('@')[0];
            resolvedName = prefix.charAt(0).toUpperCase() + prefix.slice(1);
          }
        }
      } catch (e) {
        console.log('Error checking child storage:', e);
      }

      // Supabase user check (skip when authenticated with local JWT session)
      if (!resolvedName && !hasLocalToken) {
        try {
          const { data: { user } } = await supabase.auth.getUser();
          if (user) {
            const role = user.app_metadata?.role || user.user_metadata?.role;
            if (role === 'child' || role === 'student' || !role) {
              const candidate =
                user.user_metadata?.name ||
                user.user_metadata?.full_name ||
                user.user_metadata?.username ||
                user.email?.split('@')[0];
              if (candidate && !isInvalidChildName(candidate)) {
                resolvedName = candidate;
              }
            }
          }
        } catch (e) {
          console.log('Error resolving child name from supabase:', e);
        }
      }

      const finalName = resolvedName && !isInvalidChildName(resolvedName) ? resolvedName : 'Friend';
      setChildName(finalName);
      setMessages(prev => {
        if (prev.length === 1 && prev[0].id === '1') {
          return [{
            ...prev[0],
            text: getInitialGreeting(route.params?.initialMood || recentMood || null, finalName),
            time: t('time.justNow', 'Just now'),
          }];
        }
        return prev;
      });
    };
    checkAccessAndInit();
  }, []);

  useEffect(() => {
    scrollViewRef.current?.scrollToEnd({ animated: true });
  }, [messages, isTyping]);

  // Select an unasked question from the exact questionnaire
  const getUnaskedQuestion = (ids) => {
    const available = QUESTIONNAIRE_QUESTIONS.filter(
      (q) => ids.includes(q.id) && !askedQuestionIds.includes(q.id)
    );
    if (available.length > 0) {
      const selected = available[0];
      setAskedQuestionIds((prev) => [...prev, selected.id]);
      return selected.text;
    }
    return null;
  };

  const generateAIResponse = (userText) => {
    const lower = userText.toLowerCase();

    // Respect user boundaries
    if (
      lower.includes("don't want to talk") ||
      lower.includes("dont want to talk") ||
      lower.includes("nothing") ||
      lower.includes("leave me alone") ||
      lower.includes("no")
    ) {
      return "No worries 💜 You don't have to talk about it right now. I'm still here whenever you feel ready.";
    }

    // Safety / Emergency Escalation
    if (
      lower.includes("hate myself") ||
      lower.includes("hurt") ||
      lower.includes("unsafe") ||
      lower.includes("scared")
    ) {
      const question = getUnaskedQuestion([49, 50, 25]);
      return `I hear you, ${childName}, and I want you to know that you are safe here 💜 Feeling hurt or scared is never your fault. ${question ? question : "Would you feel comfortable talking to a counselor or a trusted adult about this?"
        }`;
    }

    // Bullying / School Environment
    if (
      lower.includes("bullied") ||
      lower.includes("teased") ||
      lower.includes("mean") ||
      lower.includes("left out")
    ) {
      const question = getUnaskedQuestion([29, 23, 27, 30]);
      return `I'm so sorry to hear that 💙 Nobody deserves to be treated that way. ${question ? question : "Do you feel accepted and supported by your classmates or teachers?"
        }`;
    }

    // Academic Stress / Homework / Exams
    if (
      lower.includes("school") ||
      lower.includes("exam") ||
      lower.includes("study") ||
      lower.includes("homework") ||
      lower.includes("test") ||
      lower.includes("grades")
    ) {
      const question = getUnaskedQuestion([1, 2, 3, 5, 6]);
      return `Yeah, school can feel really overwhelming sometimes 💜 ${question ? question : "Do homework or assignments make you feel pressured lately?"
        }`;
    }

    // Sleep & Physical Health
    if (
      lower.includes("sleep") ||
      lower.includes("tired") ||
      lower.includes("headache") ||
      lower.includes("exhausted")
    ) {
      const question = getUnaskedQuestion([15, 16, 17, 18]);
      return `Getting good rest is so important for how we feel 🌿 ${question ? question : "Do you have trouble falling asleep when you feel stressed?"
        }`;
    }

    // Emotional Well-being / Sadness / Anxiety
    if (
      lower.includes("sad") ||
      lower.includes("lonely") ||
      lower.includes("worried") ||
      lower.includes("anxious")
    ) {
      const question = getUnaskedQuestion([8, 9, 11, 12, 13]);
      return `Thank you for sharing that with me 💜 It's completely valid to feel that way. ${question ? question : "Do you find yourself thinking too much about small problems?"
        }`;
    }

    // Coping & Positive Affirmation
    if (
      lower.includes("relax") ||
      lower.includes("music") ||
      lower.includes("game") ||
      lower.includes("better") ||
      lower.includes("happy")
    ) {
      const question = getUnaskedQuestion([33, 34, 35, 43, 45]);
      return `That sounds really helpful! 🌟 Taking time for yourself is a great coping strategy. ${question ? question : "Do you listen to music or try relaxation exercises when you want to unwind?"
        }`;
    }

    // Default Empathetic Fallback with Question
    const fallbackQ = getUnaskedQuestion([14, 21, 36, 42, 51]);
    return `I'm listening 💜 I'm always here to support you. ${fallbackQ ? fallbackQ : "Is there someone you trust that you like talking to when things feel heavy?"
      }`;
  };

  const API_BASE_URL = getApiHost();

  const formatAttachmentSize = (bytes) => {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handlePickAttachment = () => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = 'image/*,.pdf,.txt,.csv,.md,.doc,.docx';
      fileInput.onchange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) {
          Alert.alert('File Too Large', 'Please choose an image or file smaller than 5 MB.');
          return;
        }
        const sizeText = formatAttachmentSize(file.size);
        const isImg = String(file.type || '').startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(file.name || '');
        const isPlainText = String(file.type || '').startsWith('text/') || /\.(txt|md|csv)$/i.test(file.name || '');

        if (isImg) {
          const reader = new FileReader();
          reader.onload = (ev) => {
            setPendingAttachment({
              type: 'image',
              uri: ev.target?.result || '',
              fileName: file.name || 'image.png',
              mimeType: file.type || 'image/png',
              sizeText,
            });
          };
          reader.readAsDataURL(file);
        } else if (isPlainText) {
          const reader = new FileReader();
          reader.onload = (ev) => {
            const rawText = typeof ev.target?.result === 'string' ? ev.target.result : '';
            setPendingAttachment({
              type: 'file',
              fileName: file.name || 'document.txt',
              mimeType: file.type || 'text/plain',
              sizeText,
              textExcerpt: rawText.slice(0, 1200),
            });
          };
          reader.readAsText(file);
        } else {
          const reader = new FileReader();
          reader.onload = (ev) => {
            setPendingAttachment({
              type: 'file',
              uri: ev.target?.result || '',
              fileName: file.name || 'document.pdf',
              mimeType: file.type || 'application/octet-stream',
              sizeText,
              textExcerpt: '',
            });
          };
          reader.readAsDataURL(file);
        }
      };
      fileInput.click();
      return;
    }

    Alert.alert(
      'Upload Image or File',
      'File & image uploads from mobile browser/web work directly via the paperclip button.'
    );
  };

  const handleSend = async (textOverride) => {
    const rawText = typeof textOverride === 'string' ? textOverride : inputText;
    const attachmentToSend = typeof textOverride === 'string' ? null : pendingAttachment;
    if (!rawText.trim() && !attachmentToSend) return;

    const textToSend = rawText.trim() || (
      attachmentToSend?.type === 'image'
        ? `Shared an image: ${attachmentToSend.fileName}`
        : `Shared a file: ${attachmentToSend?.fileName || 'Document'}`
    );

    // Append child's message
    const userMsg = {
      id: Date.now().toString(),
      sender: 'user',
      text: textToSend,
      attachment: attachmentToSend,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    if (typeof textOverride !== 'string') {
      setInputText('');
      setPendingAttachment(null);
    }

    // High-risk safety keyword detection (India Mental Health Helplines)
    const riskKeywords = ['suicide', 'kill myself', 'hurt myself', 'end my life', 'want to die', 'harm myself'];
    const isHighRisk = riskKeywords.some(kw => textToSend.toLowerCase().includes(kw));
    if (isHighRisk) {
      setShowHelpline(true);
    }

    setIsTyping(true);

    const messageForApi = attachmentToSend
      ? `${textToSend}${attachmentToSend.textExcerpt ? `\n\n[Attached file "${attachmentToSend.fileName}" excerpt]: ${attachmentToSend.textExcerpt.slice(0, 600)}` : ` [Attached ${attachmentToSend.type}: ${attachmentToSend.fileName}]`}`
      : textToSend;

    try {
      let aiReplyText = attachmentToSend
        ? `Thank you for sharing ${attachmentToSend.type === 'image' ? 'this picture' : `"${attachmentToSend.fileName}"`} with me, ${childName || 'Friend'} 💜 Tell me a little bit about what's on your mind around it — I'm right here listening.`
        : generateAIResponse(textToSend);

      try {
        let token = await AsyncStorage.getItem('@alphacare_auth_token_child').catch(() => null);
        if (!token && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          token = window.localStorage.getItem('@alphacare_auth_token_child');
        }
        if (!token) {
          token = await AsyncStorage.getItem('@alphacare_auth_token').catch(() => null);
          if (!token && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
            token = window.localStorage.getItem('@alphacare_auth_token');
          }
        }
        if (!token) {
          const { data: { session } } = await supabase.auth.getSession();
          token = session?.access_token;
        }
        const response = await fetch(`${API_BASE_URL}/api/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token || ''}`
          },
          body: JSON.stringify({
            message: messageForApi,
            attachment: attachmentToSend
              ? {
                  type: attachmentToSend.type,
                  fileName: attachmentToSend.fileName,
                  mimeType: attachmentToSend.mimeType,
                  sizeText: attachmentToSend.sizeText,
                  dataUrl: attachmentToSend.type === 'image' ? attachmentToSend.uri : undefined,
                  textExcerpt: attachmentToSend.textExcerpt || undefined,
                }
              : null,
            childName: childName || 'Friend',
            language: currentLangCode,
            history: newMessages.slice(0, -1).map(m => ({ role: m.sender, text: m.text }))
          })
        });

        if (response.ok) {
          const data = await response.json();
          if (data.response) aiReplyText = data.response;
        }
      } catch (err) {
        console.log('Using local intelligent response generator:', err.message);
      }

      const aiMsg = {
        id: (Date.now() + 1).toString(),
        sender: 'ai',
        text: aiReplyText,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, aiMsg]);
    } finally {
      setIsTyping(false);
    }
  };

  const QUICK_CHIPS = [
    "I have exam stress 📚",
    "I feel overwhelmed 💭",
    "How do I calm down? 🌸",
    "Tell me a positive thought ☀️",
    "Can we do a breathing break? 🫁"
  ];

  return (
    <View style={styles.appContainer}>
      <ChildSidebar
        activeTab="AI Assistant"
        navigation={navigation}
        userName={childName}
        isMobileDrawerOpen={isMobileDrawerOpen}
        onCloseMobileDrawer={() => setIsMobileDrawerOpen(false)}
      />

      <View style={styles.mainArea}>
        <KeyboardAvoidingView
          style={styles.desktopShell}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.phoneCard, isDesktop && styles.desktopCard]}>
            {/* Top Header */}
            <View style={[styles.header, !isDesktop && styles.headerMobile]}>
              <View style={styles.headerLeftGroup}>
                {!isDesktop && (
                  <TouchableOpacity
                    style={[styles.circleIconBtn, styles.circleIconBtnMobile]}
                    onPress={() => setIsMobileDrawerOpen(true)}
                    activeOpacity={0.7}
                  >
                    <AppIcon name="menu" size={18} color="#334155" />
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[styles.circleIconBtn, !isDesktop && styles.circleIconBtnMobile]}
                  onPress={() => navigation.goBack()}
                  activeOpacity={0.7}
                >
                  <Text style={styles.backArrow}>←</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.headerCenter}>
                <Text style={styles.headerTitle}>{t('chat.title', 'AI Buddy')}</Text>
                <View style={styles.onlineRow}>
                  <View style={styles.onlineDot} />
                  <Text style={styles.onlineText}>{t('chat.statusOnline', 'Online')}</Text>
                </View>
                <Text style={styles.safeSpaceTagline}>{t('chat.safeSpace', 'Your safe space to talk, anytime 💜')}</Text>
                <View style={{ backgroundColor: '#F3E8FF', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, marginTop: 4 }}>
                  <Text style={{ fontSize: 11, color: '#6B21A8', fontWeight: '600', textAlign: 'center' }}>
                    ⚠️ {t('chat.companionNotice', 'Supportive companion only — not a medical or emergency service.')}
                  </Text>
                </View>
              </View>

              <LanguageDropdown variant="compact" />
            </View>

            {/* Scrollable Chat Area */}

            {showHelpline && (
              <View style={{ marginHorizontal: 16, marginVertical: 8, padding: 14, backgroundColor: '#FFF1F2', borderRadius: 16, borderWidth: 1, borderColor: '#FDA4AF' }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: '#9F1239', marginBottom: 4 }}>
                  🚨 Immediate Support & Emergency Resources
                </Text>
                <Text style={{ fontSize: 12, color: '#881337', marginBottom: 8 }}>
                  If you or someone you know is in distress, free 24/7 confidential help is available right now:
                </Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#BE123C' }}>• Tele-MANAS (Govt of India): 14416 or 1800-891-4416</Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#BE123C' }}>• Kiran Mental Health Helpline: 1800-599-0019</Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#BE123C' }}>• Childline India (Under 18): 1098</Text>
                <TouchableOpacity onPress={() => setShowHelpline(false)} style={{ alignSelf: 'flex-end', marginTop: 8 }}>
                  <Text style={{ fontSize: 12, color: '#4B5563', fontWeight: '600' }}>{t('common.dismiss', 'Dismiss')}</Text>
                </TouchableOpacity>
              </View>
            )}

            <ScrollView
              ref={scrollViewRef}
              contentContainerStyle={styles.chatScrollContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {/* AI Buddy Hero Welcome Card */}
              <View style={styles.welcomeHeroCard}>
                <View style={styles.heroAvatarContainer}>
                  <Image
                    source={require('../../assets/ai_buddy_avatar.jpg')}
                    style={styles.heroAvatarImg}
                    resizeMode="contain"
                  />
                </View>
                <View style={styles.heroTextContainer}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.heroGreeting}>Hi {childName}!</Text>
                    <AppIcon name="sparkles" size={18} color="#7C3AED" strokeWidth={2.2} />
                  </View>
                  <Text style={styles.heroSubText}>
                    I’m your AI Buddy. You can talk to me about your feelings, school, friends or anything on your mind. I’m here to listen, always.
                  </Text>
                </View>
              </View>

              {/* Messages Sequence */}
              {messages.map((m) => {
                const isUser = m.sender === 'user';
                return (
                  <View
                    key={m.id}
                    style={[styles.msgRow, isUser ? styles.userRow : styles.aiRow]}
                  >
                    {!isUser && (
                      <View style={styles.miniAvatar}>
                        <Image
                          source={require('../../assets/ai_buddy_avatar.jpg')}
                          style={styles.miniAvatarImg}
                          resizeMode="contain"
                        />
                      </View>
                    )}

                    <View style={styles.bubbleCol}>
                      <View
                        style={[
                          styles.bubble,
                          isUser ? styles.userBubble : styles.aiBubble,
                        ]}
                      >
                        {m.attachment && m.attachment.type === 'image' && m.attachment.uri ? (
                          <View style={styles.msgImageWrap}>
                            <Image
                              source={{ uri: m.attachment.uri }}
                              style={styles.msgAttachmentImage}
                              resizeMode="cover"
                            />
                          </View>
                        ) : null}
                        {m.attachment && m.attachment.type === 'file' ? (
                          <View style={[styles.msgFileChip, isUser ? styles.msgFileChipUser : styles.msgFileChipAi]}>
                            <Text style={{ fontSize: 14 }}>📄</Text>
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.msgFileName, isUser && { color: '#FFFFFF' }]} numberOfLines={1}>
                                {m.attachment.fileName}
                              </Text>
                              {m.attachment.sizeText ? (
                                <Text style={[styles.msgFileSize, isUser && { color: '#EDE9FE' }]}>
                                  {m.attachment.sizeText}
                                </Text>
                              ) : null}
                            </View>
                          </View>
                        ) : null}
                        <Text
                          style={[
                            styles.msgText,
                            isUser ? styles.userMsgText : styles.aiMsgText,
                          ]}
                        >
                          {m.text}
                        </Text>
                      </View>
                      <View style={[styles.timeRow, isUser ? { justifyContent: 'flex-end' } : { justifyContent: 'flex-start' }]}>
                        <Text style={styles.timeText}>{m.time === 'Just now' ? t('time.justNow', 'Just now') : m.time}</Text>
                        {isUser && <Text style={styles.checkmarks}> ✓✓</Text>}
                        {!isUser && (
                          <TouchableOpacity
                            style={styles.speakerBtn}
                            onPress={() => handleSpeak(m.id, m.text)}
                            activeOpacity={0.7}
                            accessibilityLabel={playingMsgId === m.id ? t('chat.stopVoice', 'Stop playback') : t('chat.playVoice', 'Play reply')}
                          >
                            <Text style={styles.speakerIcon}>{playingMsgId === m.id ? '⏹' : '🔊'}</Text>
                            <Text style={styles.speakerLabel}>{playingMsgId === m.id ? t('chat.stopVoice', 'Stop') : t('chat.playVoice', 'Listen')}</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  </View>
                );
              })}

              {/* Typing Indicator Bubble */}
              {isTyping && (
                <View style={[styles.msgRow, styles.aiRow]}>
                  <View style={styles.miniAvatar}>
                    <Image
                      source={require('../../assets/ai_buddy_avatar.jpg')}
                      style={styles.miniAvatarImg}
                      resizeMode="contain"
                    />
                  </View>
                  <View style={[styles.bubble, styles.aiBubble, styles.typingBubble]}>
                    <View style={styles.dotPulseRow}>
                      <View style={styles.typingDot} />
                      <View style={styles.typingDot} />
                      <View style={styles.typingDot} />
                    </View>
                  </View>
                </View>
              )}

              {/* Supportive footer badge without overlapping */}
              <View style={styles.cornerWatermark}>
                <AppIcon name="leaf" size={15} color="#10B981" strokeWidth={2} />
                <Text style={styles.watermarkText}>{t('chat.youGotThis', 'You got this')} ♡</Text>
              </View>
            </ScrollView>

            {/* Speech Notice or Status */}
            {speechNotice ? (
              <View style={styles.speechNoticeBanner}>
                <Text style={styles.speechNoticeText}>ℹ {speechNotice}</Text>
              </View>
            ) : null}

            {/* Pending Image / File Attachment Preview */}
            {pendingAttachment ? (
              <View style={styles.pendingAttachmentBanner}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                  {pendingAttachment.type === 'image' && pendingAttachment.uri ? (
                    <Image source={{ uri: pendingAttachment.uri }} style={styles.pendingThumbImg} />
                  ) : (
                    <View style={styles.pendingFileIconBox}>
                      <Text style={{ fontSize: 16 }}>📄</Text>
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pendingAttachmentText} numberOfLines={1}>
                      {pendingAttachment.fileName}
                    </Text>
                    <Text style={styles.pendingAttachmentSub}>
                      {pendingAttachment.type === 'image' ? 'Image ready to send' : 'File ready to send'}
                      {pendingAttachment.sizeText ? ` • ${pendingAttachment.sizeText}` : ''}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => setPendingAttachment(null)}
                  style={styles.removeAttachmentBtn}
                  accessibilityLabel="Remove attachment"
                >
                  <Text style={styles.removeAttachmentText}>✕</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Floating Capsule Input Bar with Reusable VoiceInput */}
            <View style={styles.inputContainer}>
              <TouchableOpacity
                style={styles.attachmentBtn}
                onPress={handlePickAttachment}
                activeOpacity={0.7}
                accessibilityLabel="Upload image or file"
              >
                <AppIcon name="paperclip" size={18} color="#7C3AED" strokeWidth={2.2} />
              </TouchableOpacity>

              <TextInput
                style={styles.inputField}
                value={inputText}
                onChangeText={setInputText}
                placeholder={t('chat.inputPlaceholder', 'Type how you feel, in any language...')}
                placeholderTextColor="#94A3B8"
                onSubmitEditing={() => handleSend()}
                returnKeyType="send"
              />

              <VoiceInput
                value={inputText}
                onChangeText={setInputText}
                language={currentLangCode}
                onAutoSend={() => handleSend()}
              />

              <TouchableOpacity
                style={[styles.sendCircleBtn, (!inputText.trim() && !pendingAttachment) && styles.sendCircleBtnDisabled]}
                onPress={() => {
                  if (isListening) stopListening();
                  handleSend();
                }}
                disabled={!inputText.trim() && !pendingAttachment && !isTyping}
                activeOpacity={0.85}
              >
                <AppIcon name="send" size={15} color="#FFFFFF" strokeWidth={2.2} />
              </TouchableOpacity>
            </View>
          </View>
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
  desktopShell: {
    flex: 1,
    backgroundColor: '#F8F9FE',
    width: '100%',
    alignItems: 'center',
    paddingVertical: Platform.OS === 'web' ? 24 : 0,
  },
  phoneCard: {
    width: '100%',
    maxWidth: 440,
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: Platform.OS === 'web' ? 36 : 0,
    overflow: 'hidden',
    borderWidth: Platform.OS === 'web' ? 1 : 0,
    borderColor: '#EFF2F8',
    shadowColor: '#6366F1',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 4,
    display: 'flex',
    flexDirection: 'column',
  },
  desktopCard: {
    maxWidth: 960,
    borderRadius: 32,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'ios' ? 44 : 20,
    paddingBottom: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
    gap: 8,
  },
  headerMobile: {
    paddingHorizontal: 12,
    paddingTop: Platform.OS === 'ios' ? 44 : 14,
    paddingBottom: 12,
    alignItems: 'flex-start',
  },
  headerLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  circleIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#F3F4F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  circleIconBtnMobile: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  backArrow: {
    fontSize: 20,
    color: '#334155',
    fontWeight: '700',
  },
  moreIcon: {
    fontSize: 16,
    color: '#334155',
    fontWeight: '900',
    letterSpacing: 2,
  },
  headerCenter: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1E1B4B',
  },
  onlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  onlineDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  onlineText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  safeSpaceTagline: {
    fontSize: 11.5,
    color: '#8B5CF6',
    fontWeight: '600',
    marginTop: 4,
  },
  chatScrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
  },
  welcomeHeroCard: {
    backgroundColor: '#FAF5FF',
    borderRadius: 24,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 22,
    borderWidth: 1,
    borderColor: '#F3E8FF',
  },
  heroAvatarContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#EDE9FE',
  },
  heroAvatarImg: {
    width: 75,
    height: 75,
  },
  heroTextContainer: {
    flex: 1,
  },
  heroGreeting: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1E1B4B',
    marginBottom: 4,
  },
  heroSubText: {
    fontSize: 12,
    color: '#475569',
    lineHeight: 18,
    fontWeight: '500',
  },
  msgRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  userRow: {
    justifyContent: 'flex-end',
  },
  aiRow: {
    justifyContent: 'flex-start',
  },
  miniAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3E8FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    marginTop: 2,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E9D5FF',
  },
  miniAvatarImg: {
    width: 34,
    height: 34,
  },
  bubbleCol: {
    maxWidth: '78%',
  },
  bubble: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 20,
  },
  userBubble: {
    backgroundColor: '#EDE9FE',
    borderBottomRightRadius: 4,
    alignSelf: 'flex-end',
  },
  aiBubble: {
    backgroundColor: '#FFFFFF',
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    shadowColor: '#64748B',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
  },
  msgText: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  userMsgText: {
    color: '#2E1065',
    fontWeight: '600',
  },
  aiMsgText: {
    color: '#1E293B',
    fontWeight: '500',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    paddingHorizontal: 4,
  },
  timeText: {
    fontSize: 10.5,
    color: '#94A3B8',
    fontWeight: '600',
  },
  checkmarks: {
    fontSize: 10,
    color: '#7C3AED',
    fontWeight: '700',
  },
  typingBubble: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  dotPulseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  typingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#8B5CF6',
  },
  cornerWatermark: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 18,
    marginBottom: 8,
    opacity: 0.75,
  },
  watermarkText: {
    fontSize: 12,
    color: '#8B5CF6',
    fontWeight: '700',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 30,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginHorizontal: 16,
    marginBottom: Platform.OS === 'ios' ? 24 : 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#64748B',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
  },
  attachmentBtn: {
    padding: 8,
  },
  attachmentIcon: {
    fontSize: 18,
  },
  inputField: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: '#1E293B',
  },
  micBtn: {
    padding: 8,
  },
  micIcon: {
    fontSize: 18,
  },
  sendCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#7C3AED',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 4,
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
  },
  sendCircleBtnDisabled: {
    opacity: 0.5,
  },
  sendArrowIcon: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    transform: [{ rotate: '0deg' }],
  },
  micBtnActive: {
    backgroundColor: '#FEE2E2',
    borderRadius: 18,
  },
  speakerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F5F3FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    marginLeft: 8,
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  speakerIcon: {
    fontSize: 12,
  },
  speakerLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#7C3AED',
  },
  speechNoticeBanner: {
    marginHorizontal: 16,
    marginBottom: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  speechNoticeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1E40AF',
    textAlign: 'center',
  },
  listeningBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 8,
    paddingVertical: 6,
    paddingHorizontal: 14,
    backgroundColor: '#FEF2F2',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#FECDD3',
  },
  recordingDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#DC2626',
    marginRight: 8,
  },
  listeningBadgeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#991B1B',
  },
  stopListeningBtn: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
  },
  stopListeningText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  pendingAttachmentBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#F5F3FF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#DDD6FE',
    gap: 10,
  },
  pendingThumbImg: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#EDE9FE',
  },
  pendingFileIconBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingAttachmentText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#5B21B6',
  },
  pendingAttachmentSub: {
    fontSize: 11,
    color: '#6D28D9',
    marginTop: 1,
  },
  removeAttachmentBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#DDD6FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeAttachmentText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#4C1D95',
  },
  msgImageWrap: {
    marginBottom: 8,
    borderRadius: 12,
    overflow: 'hidden',
  },
  msgAttachmentImage: {
    width: 220,
    height: 140,
    borderRadius: 10,
  },
  msgFileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    marginBottom: 8,
  },
  msgFileChipUser: {
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  msgFileChipAi: {
    backgroundColor: '#F1F5F9',
  },
  msgFileName: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1E293B',
  },
  msgFileSize: {
    fontSize: 10,
    color: '#64748B',
  },
});