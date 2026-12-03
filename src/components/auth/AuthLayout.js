import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { LanguageDropdown } from '../LanguageDropdown';
import { AlphaCareLogo } from '../AlphaCareLogo';
import { THEME } from '../../constants/theme';

/**
 * Universal Single-Card Auth Layout (Module 1 Consistent Design)
 * 
 * Rules:
 * - Single centered card (max-width 440px, padding 32px, radius 24px)
 * - Header: AlphaCare Logo on left, Language dropdown on right
 * - Portal title appears once with subtle role badge
 * - "← Back" sits centered at the BOTTOM of the card
 * - Lavender palette (#7C4DFF, #EDE7F6, #F8F9FE, white card)
 */
export const AuthLayout = ({
  children,
  navigation,
  roleTitle = 'AlphaCare',
  roleBadge = '',
  roleBadgeColor = THEME.colors.roles.parent.primary,
  roleBadgeBg = THEME.colors.roles.parent.light,
  subtitle = '',
  showBack = true,
  onBack,
}) => {
  const { t } = useTranslation();

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (navigation && typeof navigation.canGoBack === 'function' && navigation.canGoBack()) {
      navigation.goBack();
    } else if (navigation && typeof navigation.navigate === 'function') {
      navigation.navigate('RoleSelection');
    }
  };

  return (
    <View style={styles.root}>
      {/* Background lavender gradient */}
      <LinearGradient
        colors={['#F8F9FE', '#EDE7F6', '#F8F9FE']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Centered Single Card Container (max-width 440px) */}
        <View style={styles.card}>
          {/* Top Header: Logo on left, Language dropdown on right */}
          <View style={styles.topHeaderRow}>
            <View style={styles.brandRow}>
              <AlphaCareLogo size="md" />
              <Text style={styles.brandTitle}>AlphaCare</Text>
            </View>
            <View style={styles.langWrapper}>
              <LanguageDropdown variant="compact" />
            </View>
          </View>

          {/* Role Chip and Portal Title */}
          <View style={styles.headerSection}>
            {roleBadge ? (
              <View style={[styles.badge, { backgroundColor: roleBadgeBg }]}>
                <Text style={[styles.badgeText, { color: roleBadgeColor }]}>
                  {roleBadge.toUpperCase()}
                </Text>
              </View>
            ) : null}

            {roleTitle ? <Text style={styles.title}>{roleTitle}</Text> : null}
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>

          {/* Form Content */}
          <View style={styles.formContent}>
            {children}
          </View>

          {/* Centered "← Back" at the bottom of the card */}
          {showBack && (
            <View style={styles.bottomBackContainer}>
              <TouchableOpacity
                style={styles.bottomBackBtn}
                onPress={handleBack}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={t('common.back', 'Back')}
              >
                <Text style={styles.bottomBackText}>
                  ← {t('common.backToRoles', 'Back')}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Subtle Privacy & Clinical Safety note */}
        <View style={styles.footerNoteWrap}>
          <Text style={styles.footerNoteText}>
            {t('dashboard.safetyPrivacyNotice', 'Protected under confidential wellness & safety standards.')}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#F8F9FE',
  },
  scrollView: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 16,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 32,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.9)',
    shadowColor: '#7C4DFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  topHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    marginBottom: 20,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#1E1B4B',
    letterSpacing: -0.3,
  },
  langWrapper: {
    alignItems: 'flex-end',
  },
  headerSection: {
    alignItems: 'center',
    marginBottom: 24,
  },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 8,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
  formContent: {
    width: '100%',
  },
  bottomBackContainer: {
    width: '100%',
    alignItems: 'center',
    marginTop: 24,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  bottomBackBtn: {
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  bottomBackText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#64748B',
    textAlign: 'center',
  },
  footerNoteWrap: {
    marginTop: 16,
    alignItems: 'center',
  },
  footerNoteText: {
    fontSize: 11.5,
    color: '#94A3B8',
    textAlign: 'center',
    maxWidth: 440,
  },
});
