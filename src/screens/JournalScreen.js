import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  Platform,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { supabase } from '../services/supabaseClient';
import { getApiHost } from '../services/apiConfig';
import { enforceScreenRole } from '../services/authGuard';
import { ChildSidebar } from '../components/ChildSidebar';
import { VoiceInput } from '../components/VoiceInput';
import { LanguageDropdown } from '../components/LanguageDropdown';
import { AppIcon } from '../components/icons/AppIcon';

const STORAGE_KEY = '@alphacare_journal_entries';
const MEMORY_WALL_KEY = '@alphacare_memory_wall_entries';

const PASTEL_COLORS = ['#FEF3C7', '#DCFCE7', '#E0E7FF', '#FCE7F3', '#F3E8FF', '#FFEDD5'];

export const JournalScreen = ({ navigation, route }) => {
  const { t, i18n } = useTranslation();
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' ? width >= 900 : width >= 900;
  const passedName = route?.params?.childName || 'Friend';

  // Main Section Tab: 'journal' | 'memoryWall'
  const [activeMainTab, setActiveMainTab] = useState('journal');

  const [entries, setEntries] = useState([]);
  const [entryTitle, setEntryTitle] = useState('');
  const [entryContent, setEntryContent] = useState('');
  const [editingEntryId, setEditingEntryId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [userId, setUserId] = useState(null);
  const [mobileTab, setMobileTab] = useState('write'); // 'write' | 'entries'
  const [saveSuccessMsg, setSaveSuccessMsg] = useState(null);

  // Memory Wall / Gratitude Board State
  const [memories, setMemories] = useState([]);
  const [newMemoryNote, setNewMemoryNote] = useState('');
  const [newMemoryCategory, setNewMemoryCategory] = useState('gratitude'); // 'gratitude', 'achievement', 'happy_moment'
  const [selectedColor, setSelectedColor] = useState(PASTEL_COLORS[0]);
  const [editingMemoryId, setEditingMemoryId] = useState(null);

  const decodeJwtPayload = (tok) => {
    try {
      const parts = String(tok || '').split('.');
      if (parts.length !== 3 || typeof atob !== 'function') return null;
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(escape(atob(b64))));
    } catch (e) {
      return null;
    }
  };

  const readStorage = async (key) => {
    let val = await AsyncStorage.getItem(key).catch(() => null);
    if (!val && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      val = window.localStorage.getItem(key);
    }
    return val;
  };

  const writeStorage = async (key, valueStr) => {
    await AsyncStorage.setItem(key, valueStr).catch(() => {});
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, valueStr);
    }
  };

  const removeStorage = async (key) => {
    await AsyncStorage.removeItem(key).catch(() => {});
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  };

  const resolveChildAuth = async () => {
    let token = await readStorage('@alphacare_auth_token_child');
    if (!token) token = await readStorage('@alphacare_auth_token');
    let uid = decodeJwtPayload(token)?.sub || null;
    let supabaseUser = null;

    try {
      const { data } = await supabase.auth.getUser();
      supabaseUser = data?.user || null;
      if (!uid && supabaseUser?.id) uid = supabaseUser.id;
      if (!token) {
        const { data: sessData } = await supabase.auth.getSession();
        token = sessData?.session?.access_token || null;
      }
    } catch (e) { }

    return { token, uid, supabaseUser };
  };

  const getScopedEntriesKey = (uid) => (uid ? `${STORAGE_KEY}_${uid}` : STORAGE_KEY);
  const getScopedMemoryKey = (uid) => (uid ? `${MEMORY_WALL_KEY}_${uid}` : MEMORY_WALL_KEY);

  useEffect(() => {
    loadJournal();
  }, []);

  const syncItemsToBackend = async (token, payload) => {
    if (!token) return null;
    try {
      const res = await fetch(`${getApiHost()}/api/journal`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        return await res.json().catch(() => null);
      }
    } catch (e) { }
    return null;
  };

  const handleSaveMemory = async () => {
    if (!newMemoryNote.trim()) return;
    try {
      const { token, uid } = await resolveChildAuth();
      const targetUid = uid || userId;
      const memKey = getScopedMemoryKey(targetUid);
      let updated;
      let targetItem = null;

      if (editingMemoryId) {
        updated = memories.map(m => {
          if (m.id === editingMemoryId) {
            targetItem = {
              ...m,
              itemType: 'memory',
              child_id: targetUid || m.child_id,
              text: newMemoryNote.trim(),
              category: newMemoryCategory,
              color: selectedColor,
            };
            return targetItem;
          }
          return m;
        });
        setEditingMemoryId(null);
      } else {
        targetItem = {
          id: 'mem_' + Date.now(),
          itemType: 'memory',
          child_id: targetUid || 'local_user',
          text: newMemoryNote.trim(),
          category: newMemoryCategory,
          color: selectedColor,
          pinned: false,
          created_at: new Date().toISOString(),
        };
        updated = [targetItem, ...memories];
      }
      setMemories(updated);
      setNewMemoryNote('');
      await writeStorage(memKey, JSON.stringify(updated));
      if (token && targetItem) {
        await syncItemsToBackend(token, targetItem);
      }
    } catch (e) {
      console.log('Error saving memory note:', e);
    }
  };

  const handleDeleteMemory = async (id) => {
    try {
      const { token, uid } = await resolveChildAuth();
      const memKey = getScopedMemoryKey(uid || userId);
      const updated = memories.filter(m => m.id !== id);
      setMemories(updated);
      await writeStorage(memKey, JSON.stringify(updated));
      if (token && id) {
        fetch(`${getApiHost()}/api/journal/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` },
        }).catch(() => {});
      }
    } catch (e) {
      console.log('Error deleting memory:', e);
    }
  };

  const handleTogglePinMemory = async (id) => {
    try {
      const { token, uid } = await resolveChildAuth();
      const memKey = getScopedMemoryKey(uid || userId);
      let targetItem = null;
      const updated = memories.map(m => {
        if (m.id === id) {
          targetItem = { ...m, itemType: 'memory', pinned: !m.pinned };
          return targetItem;
        }
        return m;
      });
      setMemories(updated);
      await writeStorage(memKey, JSON.stringify(updated));
      if (token && targetItem) {
        await syncItemsToBackend(token, targetItem);
      }
    } catch (e) {
      console.log('Error pinning memory:', e);
    }
  };

  const loadJournal = async () => {
    setIsLoading(true);
    setLoadError(null);

    const isAllowed = await enforceScreenRole(navigation, ['child', 'admin']);
    if (!isAllowed) {
      setIsLoading(false);
      return;
    }

    const { token, uid, supabaseUser } = await resolveChildAuth();
    if (uid) setUserId(uid);

    const entriesKey = getScopedEntriesKey(uid);
    const memoriesKey = getScopedMemoryKey(uid);

    let cachedEntries = [];
    let cachedMemories = [];

    try {
      const scopedEntriesRaw = await readStorage(entriesKey);
      if (scopedEntriesRaw) {
        const parsed = JSON.parse(scopedEntriesRaw);
        if (Array.isArray(parsed)) cachedEntries = parsed;
      }

      const scopedMemRaw = await readStorage(memoriesKey);
      if (scopedMemRaw) {
        const parsed = JSON.parse(scopedMemRaw);
        if (Array.isArray(parsed)) cachedMemories = parsed;
      }

      // Safely migrate legacy unscoped entries matching this child (or 'local_user') once
      if (uid) {
        const legacyEntriesRaw = await readStorage(STORAGE_KEY);
        if (legacyEntriesRaw) {
          const parsedLegacy = JSON.parse(legacyEntriesRaw);
          if (Array.isArray(parsedLegacy)) {
            const ownLegacy = parsedLegacy
              .filter((e) => !e.child_id || e.child_id === 'local_user' || String(e.child_id) === String(uid))
              .map((e) => ({ ...e, child_id: uid }));
            const eMap = new Map();
            [...cachedEntries, ...ownLegacy].forEach((e) => eMap.set(e.id || e.created_at, e));
            cachedEntries = Array.from(eMap.values()).sort(
              (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
            );
            if (ownLegacy.length > 0) {
              await writeStorage(entriesKey, JSON.stringify(cachedEntries));
            }
            const remainingOther = parsedLegacy.filter(
              (e) => e.child_id && e.child_id !== 'local_user' && String(e.child_id) !== String(uid)
            );
            if (remainingOther.length > 0) {
              await writeStorage(STORAGE_KEY, JSON.stringify(remainingOther));
            } else {
              await removeStorage(STORAGE_KEY);
            }
          }
        }

        const legacyMemRaw = await readStorage(MEMORY_WALL_KEY);
        if (legacyMemRaw) {
          const parsedLegacyMem = JSON.parse(legacyMemRaw);
          if (Array.isArray(parsedLegacyMem)) {
            const ownLegacyMem = parsedLegacyMem
              .filter((m) => !m.child_id || m.child_id === 'local_user' || String(m.child_id) === String(uid))
              .map((m) => ({ ...m, child_id: uid }));
            const mMap = new Map();
            [...cachedMemories, ...ownLegacyMem].forEach((m) => mMap.set(m.id || m.created_at, m));
            cachedMemories = Array.from(mMap.values()).sort(
              (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
            );
            if (ownLegacyMem.length > 0) {
              await writeStorage(memoriesKey, JSON.stringify(cachedMemories));
            }
            await removeStorage(MEMORY_WALL_KEY);
          }
        }
      }

      setEntries(cachedEntries);
      setMemories(cachedMemories);
    } catch (e) {
      console.log('Local journal read error:', e);
    }

    try {
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Network request timed out')), 15000)
      );

      const fetchPromise = (async () => {
        let remoteEntries = [];
        let remoteMemories = [];

        if (token) {
          try {
            const beRes = await fetch(`${getApiHost()}/api/journal`, {
              headers: { 'Authorization': `Bearer ${token}` },
            });
            if (beRes.ok) {
              const beJson = await beRes.json();
              if (Array.isArray(beJson.entries)) remoteEntries = beJson.entries;
              if (Array.isArray(beJson.memories)) remoteMemories = beJson.memories;
            }
          } catch (e) { }
        }

        if (supabaseUser?.id) {
          try {
            const { data, error } = await supabase
              .from('journal_entries')
              .select('*')
              .eq('child_id', supabaseUser.id)
              .order('created_at', { ascending: false });
            if (!error && Array.isArray(data)) {
              const sbMap = new Map();
              [...remoteEntries, ...data].forEach((item) => sbMap.set(item.id || item.created_at, item));
              remoteEntries = Array.from(sbMap.values());
            }
          } catch (e) { }
        }

        // Upload any cached entries/memories not yet stored on backend so notes survive across devices/logouts
        if (token) {
          const remoteIds = new Set([...remoteEntries, ...remoteMemories].map((i) => String(i.id)));
          const unsyncedEntries = cachedEntries.filter((e) => !remoteIds.has(String(e.id)));
          const unsyncedMemories = cachedMemories.filter((m) => !remoteIds.has(String(m.id)));
          if (unsyncedEntries.length > 0 || unsyncedMemories.length > 0) {
            await syncItemsToBackend(token, {
              entries: unsyncedEntries,
              memories: unsyncedMemories,
            });
          }
        }

        const mergedEntriesMap = new Map();
        [...remoteEntries, ...cachedEntries].forEach((item) => {
          mergedEntriesMap.set(item.id || item.created_at, item);
        });
        const mergedEntries = Array.from(mergedEntriesMap.values()).sort(
          (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
        );
        setEntries(mergedEntries);
        await writeStorage(entriesKey, JSON.stringify(mergedEntries));

        const mergedMemMap = new Map();
        [...remoteMemories, ...cachedMemories].forEach((item) => {
          mergedMemMap.set(item.id || item.created_at, item);
        });
        const mergedMemories = Array.from(mergedMemMap.values()).sort(
          (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
        );
        setMemories(mergedMemories);
        await writeStorage(memoriesKey, JSON.stringify(mergedMemories));
      })();

      await Promise.race([fetchPromise, timeoutPromise]);
    } catch (err) {
      console.warn('[Journal] Fetch error:', err.message);
      if (cachedEntries.length === 0) {
        setLoadError(err.message?.includes('timed out')
          ? t('journal.loadTimeout', 'Connection timed out. Check your internet connection.')
          : t('journal.loadFailed', 'Could not load journal entries.'));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const computeQuietSentiment = (text) => {
    if (!text) return 0;
    const lower = text.toLowerCase();
    const positiveWords = ['happy', 'glad', 'joy', 'excited', 'good', 'great', 'love', 'amazing', 'fun', 'smile', 'blessed', 'peace', 'calm', 'proud', 'accomplished'];
    const negativeWords = ['sad', 'crying', 'tears', 'hurt', 'lonely', 'depressed', 'down', 'scared', 'fear', 'afraid', 'stress', 'angry', 'mad', 'frustrated', 'exhausted', 'hate'];

    const pos = positiveWords.filter((w) => lower.includes(w)).length;
    const neg = negativeWords.filter((w) => lower.includes(w)).length;
    if (pos > neg) return Math.min(1.0, 0.3 + pos * 0.2);
    if (neg > pos) return Math.max(-1.0, -0.3 - neg * 0.2);
    return 0.1;
  };

  const handleSaveOrUpdate = async () => {
    const trimmedContent = entryContent.trim();
    const trimmedTitle = entryTitle.trim();

    if (!trimmedContent) {
      return;
    }

    setIsSaving(true);
    const sentimentScore = computeQuietSentiment(trimmedContent + ' ' + trimmedTitle);
    const { token, uid, supabaseUser } = await resolveChildAuth();
    const effectiveUid = uid || userId;
    if (effectiveUid && effectiveUid !== userId) setUserId(effectiveUid);
    const entriesKey = getScopedEntriesKey(effectiveUid);

    try {
      if (editingEntryId) {
        let updatedItem = null;
        const updatedEntries = entries.map((item) => {
          if (item.id === editingEntryId) {
            updatedItem = {
              ...item,
              itemType: 'journal',
              child_id: effectiveUid || item.child_id,
              title: trimmedTitle,
              content: trimmedContent,
              sentiment_score: sentimentScore,
              updated_at: new Date().toISOString(),
            };
            return updatedItem;
          }
          return item;
        });

        setEntries(updatedEntries);
        await writeStorage(entriesKey, JSON.stringify(updatedEntries));

        if (token && updatedItem) {
          await syncItemsToBackend(token, updatedItem);
        }

        if (supabaseUser?.id && (typeof editingEntryId !== 'string' || (!editingEntryId.startsWith('local_') && !editingEntryId.startsWith('journal_')))) {
          try {
            await supabase
              .from('journal_entries')
              .update({
                content: trimmedTitle ? `[${trimmedTitle}]\n${trimmedContent}` : trimmedContent,
                sentiment_score: sentimentScore,
              })
              .eq('id', editingEntryId);
          } catch (dbErr) {
            console.log('Supabase update note:', dbErr);
          }
        }

        setEditingEntryId(null);
        setEntryTitle('');
        setEntryContent('');
        setSaveSuccessMsg(t('journal.updatedSuccess', 'Updated!'));
        setTimeout(() => setSaveSuccessMsg(null), 3500);
      } else {
        const tempId = 'journal_' + Date.now();
        const newEntryItem = {
          id: tempId,
          itemType: 'journal',
          child_id: effectiveUid || 'local_user',
          title: trimmedTitle,
          content: trimmedContent,
          sentiment_score: sentimentScore,
          created_at: new Date().toISOString(),
        };

        let updatedEntries = [newEntryItem, ...entries];
        setEntries(updatedEntries);
        await writeStorage(entriesKey, JSON.stringify(updatedEntries));

        if (token) {
          await syncItemsToBackend(token, newEntryItem);
        }

        if (supabaseUser?.id) {
          try {
            const { data: insertedData } = await supabase
              .from('journal_entries')
              .insert({
                child_id: supabaseUser.id,
                content: trimmedTitle ? `[${trimmedTitle}]\n${trimmedContent}` : trimmedContent,
                sentiment_score: sentimentScore,
              })
              .select();

            if (insertedData && insertedData[0]) {
              const remapped = updatedEntries.map((e) =>
                e.id === tempId ? { ...insertedData[0], title: trimmedTitle, content: trimmedContent } : e
              );
              setEntries(remapped);
              await writeStorage(entriesKey, JSON.stringify(remapped));
            }
          } catch (dbErr) {
            console.log('Supabase insert note:', dbErr);
          }
        }

        setEntryTitle('');
        setEntryContent('');
        setSaveSuccessMsg(t('journal.savedSuccess', 'Saved!'));
        setTimeout(() => setSaveSuccessMsg(null), 3500);
      }
    } catch (err) {
      Alert.alert(t('common.error', 'Error'), t('journal.saveError', 'Unable to save your entry. Please try again.'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditEntry = (entry) => {
    setEditingEntryId(entry.id);
    let titleToSet = entry.title || '';
    let contentToSet = entry.content || '';

    // If title was formatted inside content as [Title]\nContent
    if (!titleToSet && contentToSet.startsWith('[')) {
      const match = contentToSet.match(/^\[(.*?)\]\n([\s\S]*)$/);
      if (match) {
        titleToSet = match[1];
        contentToSet = match[2];
      }
    }

    setEntryTitle(titleToSet);
    setEntryContent(contentToSet);
    if (!isDesktop) {
      setMobileTab('write');
    }
  };

  const handleCancelEdit = () => {
    setEditingEntryId(null);
    setEntryTitle('');
    setEntryContent('');
  };

  const handleDeleteEntry = (entryId) => {
    const confirmDelete = async () => {
      const { token, uid, supabaseUser } = await resolveChildAuth();
      const entriesKey = getScopedEntriesKey(uid || userId);
      const filtered = entries.filter((e) => e.id !== entryId);
      setEntries(filtered);
      await writeStorage(entriesKey, JSON.stringify(filtered));

      if (token && entryId) {
        fetch(`${getApiHost()}/api/journal/${encodeURIComponent(entryId)}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` },
        }).catch(() => {});
      }

      if (supabaseUser?.id && !String(entryId).startsWith('local_') && !String(entryId).startsWith('journal_')) {
        supabase
          .from('journal_entries')
          .delete()
          .eq('id', entryId)
          .catch((e) => console.log('Supabase delete error:', e));
      }

      if (editingEntryId === entryId) {
        handleCancelEdit();
      }
    };

    if (Platform.OS === 'web') {
      if (window.confirm(t('journal.deleteConfirmMsg', 'Are you sure you want to delete this journal entry? This cannot be undone.'))) {
        confirmDelete();
      }
    } else {
      Alert.alert(
        t('journal.deleteConfirmTitle', 'Delete Entry'),
        t('journal.deleteConfirmMsg', 'Are you sure you want to delete this journal entry? This cannot be undone.'),
        [
          { text: t('common.cancel', 'Cancel'), style: 'cancel' },
          { text: t('common.delete', 'Delete'), style: 'destructive', onPress: confirmDelete },
        ]
      );
    }
  };

  const handleApplyPrompt = (promptText) => {
    if (!entryContent.trim()) {
      setEntryContent(promptText + ' ');
    } else {
      setEntryContent((prev) => prev.trim() + '\n\n' + promptText + ' ');
    }
  };

  const formatDate = (dateString) => {
    try {
      const d = new Date(dateString);
      return d.toLocaleDateString(i18n.language === 'mr' ? 'mr-IN' : i18n.language === 'hi' ? 'hi-IN' : 'en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch (e) {
      return '';
    }
  };

  const formatTime = (dateString) => {
    try {
      const d = new Date(dateString);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return '';
    }
  };

  const getCleanEntryPreview = (entry) => {
    let text = entry.content || '';
    if (text.startsWith('[')) {
      const match = text.match(/^\[(.*?)\]\n([\s\S]*)$/);
      if (match) {
        text = match[2];
      }
    }
    return text;
  };

  const getCleanEntryTitle = (entry) => {
    if (entry.title) return entry.title;
    const text = entry.content || '';
    if (text.startsWith('[')) {
      const match = text.match(/^\[(.*?)\]\n([\s\S]*)$/);
      if (match) {
        return match[1];
      }
    }
    return null;
  };

  const filteredEntries = entries.filter((entry) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const c = (entry.content || '').toLowerCase();
    const t = (entry.title || '').toLowerCase();
    return c.includes(q) || t.includes(q);
  });

  const promptOptions = [
    { key: 'prompt1', text: t('journal.prompt1', 'Today I felt...') },
    { key: 'prompt2', text: t('journal.prompt2', 'I am grateful for...') },
    { key: 'prompt3', text: t('journal.prompt3', 'Something that worried me...') },
    { key: 'prompt4', text: t('journal.prompt4', "Something I'm proud of...") },
  ];

  return (
    <View style={styles.appContainer}>
      {isDesktop && (
        <ChildSidebar
          activeTab="My Journal"
          navigation={navigation}
          userName={passedName}
        />
      )}

      <View style={styles.mainArea}>
        {/* TOP BAR / PAGE HEADER */}
        <View style={styles.topHeader}>
          <View style={styles.topHeaderLeft}>
            <TouchableOpacity
              onPress={() => navigation.navigate('ChildDashboard')}
              style={styles.backBtn}
              activeOpacity={0.8}
            >
              <Text style={styles.backBtnText}>← {t('common.backToDashboard', 'Back to Dashboard')}</Text>
            </TouchableOpacity>
            <View style={styles.titleWrap}>
              <Text style={styles.pageTitle}>{t('journal.title', 'My Journal')}</Text>
              <Text style={styles.pageSubtitle}>
                {t('journal.headerHelper', 'Write freely about your thoughts, feelings, or day. Only you can read this.')}
              </Text>
            </View>
          </View>

          <View style={styles.topHeaderRight}>
            <View style={styles.privacyChip}>
              <AppIcon name="lock" size={14} color="#059669" strokeWidth={2.2} />
              <Text style={styles.privacyChipText}>{t('journal.privacyOnlyYou', 'Only you can read this')}</Text>
            </View>
            <LanguageDropdown variant="compact" customStyle={{ marginLeft: 8 }} />
          </View>
        </View>

        {/* PRIMARY MODE TABS: DAILY JOURNAL vs MEMORY WALL */}
        <View style={styles.primaryTabsContainer}>
          <TouchableOpacity
            style={[styles.primaryTabBtn, activeMainTab === 'journal' && styles.primaryTabBtnActive]}
            onPress={() => setActiveMainTab('journal')}
            activeOpacity={0.8}
          >
            <Text style={[styles.primaryTabBtnText, activeMainTab === 'journal' && styles.primaryTabBtnTextActive]}>
              📖 {t('journal.tabDaily', 'Daily Journal')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.primaryTabBtn, activeMainTab === 'memoryWall' && styles.primaryTabBtnActive]}
            onPress={() => setActiveMainTab('memoryWall')}
            activeOpacity={0.8}
          >
            <Text style={[styles.primaryTabBtnText, activeMainTab === 'memoryWall' && styles.primaryTabBtnTextActive]}>
              🌈 {t('journal.tabMemoryWall', 'Memory Wall & Gratitude Board')} ({memories.length})
            </Text>
          </TouchableOpacity>
        </View>

        {activeMainTab === 'memoryWall' ? (
          /* ================= TAB 2: MEMORY WALL / GRATITUDE BOARD ================= */
          <ScrollView
            style={styles.scrollContainer}
            contentContainerStyle={[styles.scrollContent, isDesktop && styles.scrollContentDesktop]}
            keyboardShouldPersistTaps="handled"
          >
            {/* Create Memory Sticky Note Card */}
            <View style={[styles.card, { padding: 20, marginBottom: 20, width: '100%', maxWidth: 1000, alignSelf: 'center' }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontSize: 22 }}>📌</Text>
                  <Text style={{ fontSize: 17, fontWeight: '800', color: '#26345D' }}>
                    {editingMemoryId ? t('journal.editMemoryNote', 'Edit Positive Memory') : t('journal.pinNewMemory', 'Pin a Positive Memory or Gratitude Note')}
                  </Text>
                </View>
                {editingMemoryId && (
                  <TouchableOpacity onPress={() => { setEditingMemoryId(null); setNewMemoryNote(''); }}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: '#EF4444' }}>{t('common.cancel', 'Cancel')}</Text>
                  </TouchableOpacity>
                )}
              </View>

              <TextInput
                style={{
                  backgroundColor: selectedColor,
                  borderWidth: 1.5,
                  borderColor: '#E2E8F0',
                  borderRadius: 16,
                  padding: 16,
                  fontSize: 15,
                  minHeight: 90,
                  color: '#1E293B',
                  textAlignVertical: 'top',
                  marginBottom: 14,
                }}
                multiline
                placeholder={t('journal.memoryPlaceholder', 'What made you smile today? Or what is something wonderful you are grateful for?')}
                placeholderTextColor="#64748B"
                value={newMemoryNote}
                onChangeText={setNewMemoryNote}
              />

              {/* Color & Category Selector Row */}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                {/* Pastel Color Swatches */}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#64748B' }}>Color:</Text>
                  {PASTEL_COLORS.map(c => (
                    <TouchableOpacity
                      key={c}
                      onPress={() => setSelectedColor(c)}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                        backgroundColor: c,
                        borderWidth: selectedColor === c ? 2.5 : 1,
                        borderColor: selectedColor === c ? '#7C3AED' : '#CBD5E1',
                      }}
                    />
                  ))}
                </View>

                {/* Submit Sticky Note Button */}
                <TouchableOpacity
                  style={{
                    backgroundColor: '#7C3AED',
                    paddingHorizontal: 20,
                    paddingVertical: 10,
                    borderRadius: 12,
                    shadowColor: '#7C3AED',
                    shadowOffset: { width: 0, height: 3 },
                    shadowOpacity: 0.2,
                    shadowRadius: 6,
                  }}
                  onPress={handleSaveMemory}
                  activeOpacity={0.8}
                >
                  <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13.5 }}>
                    {editingMemoryId ? t('common.save', 'Save Changes') : `✨ ${t('journal.pinNote', 'Pin to Wall')}`}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Pinned / Saved Sticky Notes Grid */}
            <View style={{ width: '100%', maxWidth: 1000, alignSelf: 'center' }}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: '#475569', marginBottom: 14 }}>
                🌟 {t('journal.savedMoments', 'Your Joyful Moments & Notes')} ({memories.length})
              </Text>

              {memories.length === 0 ? (
                <View style={[styles.emptyContainer, { padding: 40, backgroundColor: '#FFFFFF', borderRadius: 20 }]}>
                  <Text style={{ fontSize: 36, marginBottom: 8 }}>🌈</Text>
                  <Text style={styles.emptyTitle}>{t('journal.emptyMemoryWall', 'Your Memory Wall is fresh!')}</Text>
                  <Text style={styles.emptySub}>{t('journal.emptyMemorySub', 'Pin your first happy thought, compliment, or gratitude note above.')}</Text>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
                  {memories.map(mem => (
                    <View
                      key={mem.id}
                      style={{
                        backgroundColor: mem.color || '#FEF3C7',
                        borderRadius: 18,
                        padding: 18,
                        width: isDesktop ? '31.5%' : '100%',
                        minHeight: 140,
                        borderWidth: 1,
                        borderColor: '#E2E8F0',
                        shadowColor: '#000',
                        shadowOffset: { width: 0, height: 4 },
                        shadowOpacity: 0.06,
                        shadowRadius: 8,
                        justifyContent: 'space-between',
                      }}
                    >
                      <View>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                          <TouchableOpacity onPress={() => handleTogglePinMemory(mem.id)}>
                            <Text style={{ fontSize: 16 }}>{mem.pinned ? '📌' : '📍'}</Text>
                          </TouchableOpacity>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B' }}>
                            {formatDate(mem.created_at)}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 14, fontWeight: '600', color: '#1E293B', lineHeight: 20 }}>
                          {mem.text}
                        </Text>
                      </View>

                      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(0,0,0,0.06)', paddingTop: 8 }}>
                        <TouchableOpacity
                          onPress={() => {
                            setEditingMemoryId(mem.id);
                            setNewMemoryNote(mem.text);
                            setSelectedColor(mem.color || PASTEL_COLORS[0]);
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '800', color: '#7C3AED' }}>✏️ Edit</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => handleDeleteMemory(mem.id)}>
                          <Text style={{ fontSize: 12, fontWeight: '800', color: '#EF4444' }}>🗑️ Delete</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
            <View style={{ height: 40 }} />
          </ScrollView>
        ) : (
          /* ================= TAB 1: DAILY REFLECTION JOURNAL (PRESERVED) ================= */
          <>
            {/* MOBILE VIEW TABS */}
            {!isDesktop && (
              <View style={styles.mobileTabBar}>
                <TouchableOpacity
                  style={[styles.mobileTabBtn, mobileTab === 'write' && styles.mobileTabBtnActive]}
                  onPress={() => setMobileTab('write')}
                  activeOpacity={0.85}
                >
                  <AppIcon
                    name="pencil"
                    size={16}
                    color={mobileTab === 'write' ? '#7C3AED' : '#64748B'}
                    strokeWidth={2}
                  />
                  <Text style={[styles.mobileTabText, mobileTab === 'write' && styles.mobileTabTextActive]}>
                    {t('journal.tabWrite', 'Write')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.mobileTabBtn, mobileTab === 'entries' && styles.mobileTabBtnActive]}
                  onPress={() => setMobileTab('entries')}
                  activeOpacity={0.85}
                >
                  <AppIcon
                    name="journal"
                    size={16}
                    color={mobileTab === 'entries' ? '#7C3AED' : '#64748B'}
                    strokeWidth={2}
                  />
                  <Text style={[styles.mobileTabText, mobileTab === 'entries' && styles.mobileTabTextActive]}>
                    {t('journal.tabEntries', { count: entries.length })}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* MAIN BODY */}
            <ScrollView
              style={styles.scrollContainer}
              contentContainerStyle={[styles.scrollContent, isDesktop && styles.scrollContentDesktop]}
              keyboardShouldPersistTaps="handled"
            >
              <View style={[styles.layoutWrapper, isDesktop && styles.layoutWrapperDesktop]}>
                {/* WRITING CARD (Desktop: ~60% | Mobile: tab === 'write') */}
                {(isDesktop || mobileTab === 'write') && (
                  <View style={[styles.card, styles.writingCard, isDesktop && styles.writingCardDesktop]}>
                    {editingEntryId && (
                      <View style={styles.editingBanner}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                          <AppIcon name="edit" size={16} color="#B45309" strokeWidth={2} />
                          <Text style={styles.editingBannerText}>
                            {t('journal.editingNotice', 'Editing existing entry')}
                          </Text>
                        </View>
                        <TouchableOpacity onPress={handleCancelEdit} style={styles.cancelEditBtn}>
                          <Text style={styles.cancelEditBtnText}>{t('journal.cancelEdit', 'Cancel edit')}</Text>
                        </TouchableOpacity>
                      </View>
                    )}

                    {saveSuccessMsg && (
                      <View style={styles.successBanner}>
                        <AppIcon name="check" size={16} color="#059669" strokeWidth={2.5} />
                        <Text style={styles.successBannerText}>{saveSuccessMsg}</Text>
                      </View>
                    )}

                    {/* 1. Single Optional Title Field */}
                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>{t('journal.titleOptional', 'Title (optional)')}</Text>
                      <TextInput
                        style={styles.titleInput}
                        placeholder={t('journal.titlePlaceholder', 'e.g. My school day, A quiet evening...')}
                        placeholderTextColor="#94A3B8"
                        value={entryTitle}
                        onChangeText={setEntryTitle}
                        maxLength={100}
                        editable={!isSaving}
                      />
                    </View>

                    {/* 2. Gentle Prompt Chips */}
                    <View style={styles.promptsSection}>
                      <Text style={styles.promptsHeader}>
                        {t('journal.gentlePrompts', 'Need inspiration? Tap a prompt to start:')}
                      </Text>
                      <View style={styles.promptsRow}>
                        {promptOptions.map((p) => (
                          <TouchableOpacity
                            key={p.key}
                            style={styles.promptChip}
                            onPress={() => handleApplyPrompt(p.text)}
                            activeOpacity={0.75}
                          >
                            <Text style={styles.promptChipText}>{p.text}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>

                    {/* 3. Label above text area: "Your story" */}
                    <View style={styles.fieldGroup}>
                      <View style={styles.storyLabelRow}>
                        <Text style={styles.fieldLabel}>{t('journal.yourStory', 'Your story')}</Text>
                        <Text style={styles.charCountText}>
                          {t('journal.characters', { count: entryContent.length })}
                        </Text>
                      </View>

                      <TextInput
                        style={styles.storyTextArea}
                        multiline
                        placeholder={t(
                          'journal.storyPlaceholder',
                          'Dear Diary... Write freely about anything you want to share today.'
                        )}
                        placeholderTextColor="#94A3B8"
                        value={entryContent}
                        onChangeText={setEntryContent}
                        editable={!isSaving}
                        textAlignVertical="top"
                      />
                    </View>

                    {/* 4. Footer: Vector Mic Button ("Speak") & Primary Save Button */}
                    <View style={styles.cardFooter}>
                      <View style={styles.voiceWrapper}>
                        <VoiceInput
                          value={entryContent}
                          onChangeText={setEntryContent}
                          language={i18n.language || 'en'}
                        />
                      </View>

                      <View style={styles.footerButtons}>
                        {editingEntryId && (
                          <TouchableOpacity
                            style={styles.cancelButton}
                            onPress={handleCancelEdit}
                            disabled={isSaving}
                            activeOpacity={0.8}
                          >
                            <Text style={styles.cancelButtonText}>{t('common.cancel', 'Cancel')}</Text>
                          </TouchableOpacity>
                        )}

                        <TouchableOpacity
                          style={[
                            styles.primarySaveBtn,
                            (!entryContent.trim() || isSaving) && styles.primarySaveBtnDisabled,
                          ]}
                          onPress={handleSaveOrUpdate}
                          disabled={!entryContent.trim() || isSaving}
                          activeOpacity={0.85}
                        >
                          {isSaving ? (
                            <ActivityIndicator color="#FFFFFF" size="small" />
                          ) : (
                            <View style={styles.btnInnerRow}>
                              <AppIcon name="save" size={17} color="#FFFFFF" strokeWidth={2.2} />
                              <Text style={styles.primarySaveBtnText}>
                                {editingEntryId
                                  ? t('journal.updateEntry', 'Update entry')
                                  : t('journal.saveEntry', 'Save entry')}
                              </Text>
                            </View>
                          )}
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                )}

                {/* MY ENTRIES CARD (Desktop: ~40% | Mobile: tab === 'entries') */}
                {(isDesktop || mobileTab === 'entries') && (
                  <View style={[styles.card, styles.entriesCard, isDesktop && styles.entriesCardDesktop]}>
                    <View style={styles.entriesCardHeader}>
                      <View>
                        <Text style={styles.entriesHeaderTitle}>
                          {t('journal.pastEntriesTitle', 'My Past Entries')}
                        </Text>
                        <Text style={styles.entriesHeaderSub}>
                          {t('journal.entriesCount', { count: filteredEntries.length })}
                        </Text>
                      </View>
                    </View>

                    {/* Search Box */}
                    <View style={styles.searchBox}>
                      <AppIcon name="search" size={16} color="#94A3B8" strokeWidth={2} />
                      <TextInput
                        style={styles.searchInput}
                        placeholder={t('journal.searchPlaceholder', 'Search past entries...')}
                        placeholderTextColor="#94A3B8"
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                      />
                      {searchQuery.length > 0 && (
                        <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                          <AppIcon name="close" size={14} color="#94A3B8" strokeWidth={2} />
                        </TouchableOpacity>
                      )}
                    </View>

                    {/* List of Entries */}
                    {isLoading ? (
                      <View style={styles.loadingContainer}>
                        <ActivityIndicator size="small" color="#7C3AED" />
                        <Text style={styles.loadingText}>{t('common.loading', 'Loading...')}</Text>
                      </View>
                    ) : loadError ? (
                      <View style={[styles.emptyContainer, { paddingVertical: 28 }]}>
                        <Text style={{ fontSize: 24, marginBottom: 6 }}>⚠️</Text>
                        <Text style={[styles.emptyTitle, { color: '#DC2626', fontSize: 14 }]}>{loadError}</Text>
                        <TouchableOpacity
                          style={{
                            marginTop: 12,
                            paddingHorizontal: 16,
                            paddingVertical: 8,
                            backgroundColor: '#7C3AED',
                            borderRadius: 10,
                          }}
                          onPress={loadJournal}
                          activeOpacity={0.8}
                        >
                          <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13 }}>
                            ↻ {t('common.tryAgain', 'Try again')}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ) : filteredEntries.length === 0 ? (
                      <View style={styles.emptyContainer}>
                        <View style={styles.emptyIconCircle}>
                          <AppIcon name="journal" size={28} color="#A78BFA" strokeWidth={1.8} />
                        </View>
                        <Text style={styles.emptyTitle}>{t('journal.emptyTitle', 'No entries yet')}</Text>
                        <Text style={styles.emptySub}>
                          {searchQuery
                            ? t('dashboard.noResultsFound', 'No matching activity or tool found')
                            : t('journal.emptySub', 'Your first entry will show up here')}
                        </Text>
                      </View>
                    ) : (
                      <ScrollView
                        style={styles.entriesScroll}
                        contentContainerStyle={styles.entriesScrollContent}
                        showsVerticalScrollIndicator={true}
                      >
                        {filteredEntries.map((entry) => {
                          const cleanTitle = getCleanEntryTitle(entry);
                          const cleanPreview = getCleanEntryPreview(entry);
                          const isSelectedForEdit = editingEntryId === entry.id;

                          return (
                            <View
                              key={entry.id || entry.created_at}
                              style={[
                                styles.entryItemCard,
                                isSelectedForEdit && styles.entryItemCardSelected,
                              ]}
                            >
                              <View style={styles.entryItemTopRow}>
                                <View style={styles.dateBadge}>
                                  <Text style={styles.entryDateText}>{formatDate(entry.created_at)}</Text>
                                  <Text style={styles.entryTimeText}> • {formatTime(entry.created_at)}</Text>
                                </View>

                                <View style={styles.entryItemActions}>
                                  <TouchableOpacity
                                    style={styles.entryActionBtn}
                                    onPress={() => handleEditEntry(entry)}
                                    activeOpacity={0.7}
                                    accessibilityLabel={t('journal.editingNotice', 'Edit')}
                                  >
                                    <AppIcon name="edit" size={15} color="#7C3AED" strokeWidth={2} />
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    style={[styles.entryActionBtn, styles.entryDeleteBtn]}
                                    onPress={() => handleDeleteEntry(entry.id)}
                                    activeOpacity={0.7}
                                    accessibilityLabel={t('common.delete', 'Delete')}
                                  >
                                    <AppIcon name="trash" size={15} color="#EF4444" strokeWidth={2} />
                                  </TouchableOpacity>
                                </View>
                              </View>

                              {cleanTitle ? (
                                <Text style={styles.entryItemTitle} numberOfLines={1}>
                                  {cleanTitle}
                                </Text>
                              ) : null}

                              <Text style={styles.entryItemPreview} numberOfLines={2}>
                                {cleanPreview}
                              </Text>
                            </View>
                          );
                        })}
                      </ScrollView>
                    )}
                  </View>
                )}
              </View>
            </ScrollView>
          </>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  appContainer: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#FAF5FF',
  },
  mainArea: {
    flex: 1,
    flexDirection: 'column',
    backgroundColor: '#FAF5FF',
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    flexWrap: 'wrap',
    gap: 12,
  },
  primaryTabsContainer: {
    flexDirection: 'row',
    backgroundColor: '#EDE9FE',
    padding: 6,
    borderRadius: 14,
    marginHorizontal: 24,
    marginTop: 14,
    marginBottom: 8,
    gap: 8,
  },
  primaryTabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  primaryTabBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  primaryTabBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#6D28D9',
  },
  primaryTabBtnTextActive: {
    color: '#581C87',
    fontWeight: '800',
  },
  topHeaderLeft: {
    flex: 1,
    minWidth: 260,
  },
  backBtn: {
    marginBottom: 6,
    alignSelf: 'flex-start',
  },
  backBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#7C3AED',
  },
  titleWrap: {
    flexDirection: 'column',
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#1E293B',
    letterSpacing: -0.3,
  },
  pageSubtitle: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 18,
  },
  topHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  privacyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  privacyChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#065F46',
  },

  // Mobile Tabs
  mobileTabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingHorizontal: 16,
  },
  mobileTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  mobileTabBtnActive: {
    borderBottomColor: '#7C3AED',
  },
  mobileTabText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
  },
  mobileTabTextActive: {
    color: '#7C3AED',
  },

  // Scroll Container
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
  },
  scrollContentDesktop: {
    padding: 24,
    maxWidth: 1200,
    width: '100%',
    alignSelf: 'center',
  },
  layoutWrapper: {
    flexDirection: 'column',
    gap: 20,
  },
  layoutWrapperDesktop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 24,
  },

  // Cards Base
  card: {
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
  writingCard: {
    width: '100%',
  },
  writingCardDesktop: {
    flex: 6,
  },
  entriesCard: {
    width: '100%',
  },
  entriesCardDesktop: {
    flex: 4,
    maxHeight: 700,
  },

  // Banners
  editingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 16,
  },
  editingBannerText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
  },
  cancelEditBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#FDE68A',
  },
  cancelEditBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#78350F',
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 16,
  },
  successBannerText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#065F46',
  },

  // Fields
  fieldGroup: {
    marginBottom: 16,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
  },
  titleInput: {
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: '#1E293B',
    fontWeight: '600',
  },

  // Prompts
  promptsSection: {
    marginBottom: 16,
  },
  promptsHeader: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 8,
  },
  promptsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  promptChip: {
    backgroundColor: '#F3E8FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  promptChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#6B21A8',
  },

  // Story Text Area
  storyLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  charCountText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#94A3B8',
  },
  storyTextArea: {
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    borderRadius: 14,
    padding: 14,
    fontSize: 17,
    lineHeight: 27,
    color: '#1E293B',
    minHeight: 240,
  },

  // Footer
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#F8FAFC',
    flexWrap: 'wrap',
    gap: 12,
  },
  voiceWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  footerButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  cancelButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  primarySaveBtn: {
    backgroundColor: '#7C3AED',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#7C3AED',
    shadowOpacity: 0.25,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 6,
  },
  primarySaveBtnDisabled: {
    backgroundColor: '#CBD5E1',
    shadowOpacity: 0,
  },
  btnInnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primarySaveBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },

  // Entries Card
  entriesCardHeader: {
    marginBottom: 12,
  },
  entriesHeaderTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1E293B',
  },
  entriesHeaderSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 14,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#1E293B',
    padding: 0,
  },
  entriesScroll: {
    maxHeight: 560,
  },
  entriesScrollContent: {
    paddingBottom: 10,
  },
  entryItemCard: {
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
  },
  entryItemCardSelected: {
    borderColor: '#7C3AED',
    backgroundColor: '#F3E8FF',
  },
  entryItemTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  dateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  entryDateText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#7C3AED',
  },
  entryTimeText: {
    fontSize: 11,
    color: '#94A3B8',
  },
  entryItemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  entryActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryDeleteBtn: {
    backgroundColor: '#FEE2E2',
  },
  entryItemTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 4,
  },
  entryItemPreview: {
    fontSize: 13,
    lineHeight: 18,
    color: '#64748B',
  },
  loadingContainer: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 12,
    color: '#64748B',
  },
  emptyContainer: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FAF5FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 2,
  },
  emptySub: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
  },
});
