import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  StyleSheet,
  Platform,
  TouchableWithoutFeedback,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, changeAppLanguage } from '../services/i18n';

export const LanguageDropdown = ({
  variant = 'pill', // 'pill' | 'compact' | 'menuItem'
  customStyle = null,
}) => {
  const { i18n, t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);

  const currentLangCode = i18n.language || 'en';
  const currentLang =
    SUPPORTED_LANGUAGES.find((l) => l.code === currentLangCode) || SUPPORTED_LANGUAGES[0];

  const handleSelectLanguage = async (code) => {
    setIsOpen(false);
    await changeAppLanguage(code);
  };

  if (variant === 'menuItem') {
    return (
      <>
        <TouchableOpacity
          style={[styles.menuItemBtn, customStyle]}
          onPress={() => setIsOpen(true)}
          activeOpacity={0.7}
        >
          <Text style={styles.menuItemText}>
            🌐 {currentLang.nativeName}
          </Text>
        </TouchableOpacity>

        {renderModal()}
      </>
    );
  }

  function renderModal() {
    return (
      <Modal
        visible={isOpen}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsOpen(false)}
      >
        <TouchableWithoutFeedback onPress={() => setIsOpen(false)}>
          <View style={styles.modalOverlay}>
            <TouchableWithoutFeedback>
              <View style={styles.dropdownCard}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>🌐 Select Language / भाषा निवडा</Text>
                  <TouchableOpacity
                    onPress={() => setIsOpen(false)}
                    style={styles.closeBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.closeBtnText}>✕</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.languageList}>
                  {SUPPORTED_LANGUAGES.map((lang) => {
                    const isSelected = lang.code === currentLangCode;
                    return (
                      <TouchableOpacity
                        key={lang.code}
                        style={[
                          styles.languageOption,
                          isSelected && styles.languageOptionActive,
                        ]}
                        onPress={() => handleSelectLanguage(lang.code)}
                        activeOpacity={0.7}
                      >
                        <View style={styles.langLeft}>
                          <Text style={styles.langFlag}>{lang.flag}</Text>
                          <View>
                            <Text
                              style={[
                                styles.langNative,
                                isSelected && styles.langTextActive,
                              ]}
                            >
                              {lang.nativeName}
                            </Text>
                            <Text style={styles.langLabel}>{lang.label}</Text>
                          </View>
                        </View>
                        {isSelected && <Text style={styles.checkmark}>✓</Text>}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    );
  }

  return (
    <>
      <TouchableOpacity
        style={[
          styles.pillBtn,
          variant === 'compact' && styles.compactPill,
          customStyle,
        ]}
        onPress={() => setIsOpen(true)}
        activeOpacity={0.8}
        accessibilityLabel="Select application language"
      >
        <Text style={styles.globeIcon}>🌐</Text>
        <Text style={styles.pillText}>{currentLang.nativeName}</Text>
        <Text style={styles.chevron}>▾</Text>
      </TouchableOpacity>

      {renderModal()}
    </>
  );
};

const styles = StyleSheet.create({
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    gap: 6,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  compactPill: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 14,
  },
  menuItemBtn: {
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: '#F8F9FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuItemText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4B5563',
  },
  globeIcon: {
    fontSize: 14,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  chevron: {
    fontSize: 10,
    color: '#64748B',
    marginTop: -2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  dropdownCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    width: '100%',
    maxWidth: 320,
    padding: 16,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  closeBtn: {
    padding: 4,
  },
  closeBtnText: {
    fontSize: 14,
    color: '#94A3B8',
    fontWeight: '700',
  },
  languageList: {
    gap: 8,
  },
  languageOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  languageOptionActive: {
    backgroundColor: '#F5F3FF',
    borderColor: '#C4B5FD',
  },
  langLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  langFlag: {
    fontSize: 20,
  },
  langNative: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  langTextActive: {
    color: '#7C3AED',
  },
  langLabel: {
    fontSize: 11,
    color: '#64748B',
  },
  checkmark: {
    fontSize: 16,
    fontWeight: '800',
    color: '#7C3AED',
  },
});

