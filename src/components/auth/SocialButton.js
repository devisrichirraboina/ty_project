import React from 'react';
import {
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';

export const isGoogleAuthEnabled = () => {
  return process.env.EXPO_PUBLIC_GOOGLE_AUTH_ENABLED === 'true';
};

export const SocialButton = ({
  onPress,
  loading = false,
  disabled = false,
  title,
  testID,
}) => {
  const { t } = useTranslation();
  if (!isGoogleAuthEnabled()) {
    return null;
  }
  const displayTitle = title || t('auth.continueWithGoogle', 'Continue with Google');

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.8}
      style={[styles.button, (disabled || loading) && styles.disabled]}
      accessibilityRole="button"
      accessibilityLabel={displayTitle}
      testID={testID}
    >
      {loading ? (
        <ActivityIndicator color="#475569" size="small" />
      ) : (
        <View style={styles.contentRow}>
          <Text style={styles.googleIcon}>G</Text>
          <Text style={styles.title}>{displayTitle}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    width: '100%',
    height: 50,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  googleIcon: {
    fontSize: 16,
    fontWeight: '900',
    color: '#4285F4',
  },
  title: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#334155',
  },
  disabled: {
    opacity: 0.65,
  },
});

