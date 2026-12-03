import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { LanguageDropdown } from '../LanguageDropdown';
import { THEME } from '../../constants/theme';

/**
 * Shared Auth Top Navigation Bar
 * Aligned to match the auth card's width across all login & signup screens.
 * Contains: "← Back" on the left, Language Selector on the right.
 */
export const AuthHeader = ({
  onBack,
  backLabel,
  showBack = true,
  maxWidth = THEME.dimensions.cardMaxWidth,
  style,
}) => {
  const { t } = useTranslation();
  const label = backLabel || t('common.back', 'Back');

  return (
    <View style={[styles.wrapper, { maxWidth }, style]}>
      {showBack && onBack ? (
        <TouchableOpacity
          style={styles.backButton}
          onPress={onBack}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={label}
        >
          <Text style={styles.backArrow}>←</Text>
          <Text style={styles.backText}>{label}</Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.placeholder} />
      )}

      <View style={styles.langWrapper}>
        <LanguageDropdown variant="compact" />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: THEME.radii.sm,
  },
  backArrow: {
    fontSize: 16,
    color: THEME.colors.textSecondary,
    fontWeight: '700',
    marginRight: 6,
  },
  backText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: THEME.colors.textSecondary,
  },
  placeholder: {
    width: 60,
  },
  langWrapper: {
    alignItems: 'flex-end',
  },
});

