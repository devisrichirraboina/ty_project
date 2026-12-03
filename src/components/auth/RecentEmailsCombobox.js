import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';

/**
 * Opt-in Recent Emails Combobox
 * Displays stored emails (max 5) on email input focus / typing.
 * Each item has an avatar circle, email string, and an X button to remove.
 * Never stores passwords. Can be cleared by "Forget this device".
 */
export const RecentEmailsCombobox = ({
  storageKey,
  visible,
  currentInput = '',
  onSelectEmail,
  onDismiss,
  accentColor = '#7C4DFF',
}) => {
  const [emails, setEmails] = useState([]);

  const loadEmails = async () => {
    try {
      let raw = await AsyncStorage.getItem(storageKey);
      if (!raw && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        raw = window.localStorage.getItem(storageKey);
      }
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setEmails(parsed.slice(0, 5));
        }
      }
    } catch (e) {
      setEmails([]);
    }
  };

  useEffect(() => {
    loadEmails();
  }, [visible, storageKey]);

  if (!visible || !emails.length) return null;

  const filtered = emails.filter((em) =>
    !currentInput || em.toLowerCase().includes(currentInput.toLowerCase())
  );

  if (!filtered.length) return null;

  const handleRemove = async (emailToRemove) => {
    try {
      const updated = emails.filter((em) => em !== emailToRemove);
      setEmails(updated);
      const str = JSON.stringify(updated);
      await AsyncStorage.setItem(storageKey, str);
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(storageKey, str);
      }
    } catch (e) { }
  };

  const handleForgetDevice = async () => {
    try {
      setEmails([]);
      await AsyncStorage.removeItem(storageKey);
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(storageKey);
      }
      if (onDismiss) onDismiss();
    } catch (e) { }
  };

  return (
    <View style={styles.dropdownContainer}>
      <View style={styles.headerRow}>
        <Text style={styles.headerTitle}>Remembered accounts</Text>
        <TouchableOpacity onPress={handleForgetDevice} style={styles.forgetTouch}>
          <Text style={styles.forgetText}>Forget this device</Text>
        </TouchableOpacity>
      </View>

      {filtered.map((item) => {
        const initial = item.charAt(0).toUpperCase();

        return (
          <View key={item} style={styles.itemRow}>
            <TouchableOpacity
              style={styles.itemContent}
              activeOpacity={0.7}
              onPress={() => {
                onSelectEmail(item);
                if (onDismiss) onDismiss();
              }}
            >
              <View style={[styles.avatarCircle, { backgroundColor: `${accentColor}18` }]}>
                <Text style={[styles.avatarText, { color: accentColor }]}>{initial}</Text>
              </View>
              <Text style={styles.emailText} numberOfLines={1}>{item}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => handleRemove(item)}
              style={styles.removeTouch}
              accessibilityLabel={`Remove ${item}`}
            >
              <Ionicons name="close" size={16} color="#94A3B8" />
            </TouchableOpacity>
          </View>
        );
      })}
    </View>
  );
};

export const saveRememberedEmail = async (storageKey, email) => {
  if (!email || !email.includes('@')) return;
  const clean = email.trim().toLowerCase();
  try {
    let raw = await AsyncStorage.getItem(storageKey);
    if (!raw && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      raw = window.localStorage.getItem(storageKey);
    }
    let list = [];
    if (raw) {
      try { list = JSON.parse(raw); } catch (e) { }
    }
    if (!Array.isArray(list)) list = [];
    list = [clean, ...list.filter((em) => em.toLowerCase() !== clean)].slice(0, 5);
    const serialized = JSON.stringify(list);
    await AsyncStorage.setItem(storageKey, serialized);
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(storageKey, serialized);
    }
  } catch (e) { }
};

const styles = StyleSheet.create({
  dropdownContainer: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    marginTop: -8,
    marginBottom: 16,
    padding: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 4,
    zIndex: 99,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    marginBottom: 4,
  },
  headerTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
  },
  forgetTouch: {
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  forgetText: {
    fontSize: 11.5,
    color: '#EF4444',
    fontWeight: '700',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  itemContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatarCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 13,
    fontWeight: '800',
  },
  emailText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1E293B',
  },
  removeTouch: {
    padding: 6,
    borderRadius: 12,
  },
});

