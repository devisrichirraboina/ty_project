import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { supabase } from '../services/supabaseClient';
import { getApiHost } from '../services/apiConfig';
import { TextField, PasswordField, PrimaryButton, InlineError, AuthHeader } from '../components/auth';
import { THEME } from '../constants/theme';
import { storeUserRole } from '../services/authGuard';

export const StaffLoginScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  // 5-minute lockout security
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutTimer, setLockoutTimer] = useState(0);

  useEffect(() => {
    let interval = null;
    if (lockoutTimer > 0) {
      interval = setInterval(() => {
        setLockoutTimer((prev) => {
          if (prev <= 1) {
            setFailedAttempts(0);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [lockoutTimer]);

  const handleSignIn = async () => {
    if (lockoutTimer > 0) {
      const mins = Math.floor(lockoutTimer / 60);
      const secs = lockoutTimer % 60;
      setError(`Account temporarily locked for security. Please retry in ${mins}m ${secs}s.`);
      return;
    }

    if (!email.trim() || !password) {
      setError(t('auth.errors.allFieldsRequired', 'Please enter your administrative email and password.'));
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const cleanEmail = email.trim().toLowerCase();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (signInError || !data?.user) {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);

        if (nextAttempts >= 5) {
          setLockoutTimer(300); // 5 minutes = 300 seconds
          throw new Error('Too many failed attempts. Staff portal locked for 5 minutes.');
        } else {
          throw new Error(
            `Invalid administrative credentials. (${5 - nextAttempts} attempt${5 - nextAttempts === 1 ? '' : 's'} remaining)`
          );
        }
      }

      // Strict role check: app_metadata.role must equal 'admin'
      const role = (data.user.app_metadata?.role || '').toLowerCase();
      if (role !== 'admin') {
        await supabase.auth.signOut().catch(() => {});
        throw new Error('Access denied: This portal is strictly restricted to AlphaCare administrators.');
      }

      // Persist role-scoped admin token so other portal tabs never overwrite admin auth
      let adminJwt = data.session?.access_token || '';
      try {
        const beRes = await fetch(`${getApiHost()}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, password }),
        });
        const beJson = await beRes.json().catch(() => null);
        if (beRes.ok && beJson?.token) {
          adminJwt = beJson.token;
        } else if (data.session?.access_token) {
          const refRes = await fetch(`${getApiHost()}/api/auth/refresh`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${data.session.access_token}` },
          });
          const refJson = await refRes.json().catch(() => null);
          if (refRes.ok && refJson?.token) {
            adminJwt = refJson.token;
          }
        }
      } catch (e) { }

      if (adminJwt) {
        await AsyncStorage.setItem('@alphacare_auth_token_admin', adminJwt);
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem('@alphacare_auth_token_admin', adminJwt);
        }
      }

      // Persist role & route to Admin Dashboard
      await storeUserRole('admin');
      setFailedAttempts(0);
      setLockoutTimer(0);
      navigation.replace('AdminDashboard');
    } catch (err) {
      setError(err.message || 'Administrative authentication failed.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      {/* Light unified wellness gradient */}
      <LinearGradient
        colors={['#F8F9FE', '#EDE7F6', '#F8F9FE']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <AuthHeader
          onBack={() => navigation.navigate('RoleSelection')}
          backLabel={t('common.back', 'Back to selection')}
          maxWidth={THEME.dimensions.cardMaxWidth}
        />

        {/* Minimal Professional Card */}
        <View style={styles.card}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.logoRow}>
              <Text style={styles.brandTitle}>AlphaCare</Text>
            </View>

            {/* Staff Access Role Chip */}
            <View style={styles.roleChip}>
              <Text style={styles.roleChipText}>
                🛡️ {t('auth.staffAccess', 'Staff Access')}
              </Text>
            </View>

            <Text style={styles.title}>System Administration</Text>
            <Text style={styles.subtitle}>
              Sign in with your verified administrative credentials.
            </Text>
          </View>

          {/* Form */}
          <View style={styles.form}>
            <InlineError message={error} />

            <TextField
              label={t('auth.email', 'Administrative Email')}
              value={email}
              onChangeText={(txt) => {
                setEmail(txt);
                setError('');
              }}
              placeholder="admin@alphacare.internal"
              keyboardType="email-address"
              autoCapitalize="none"
              required
              accentColor={THEME.colors.roles.staff.primary}
            />

            <PasswordField
              label={t('auth.password', 'Password')}
              value={password}
              onChangeText={(txt) => {
                setPassword(txt);
                setError('');
              }}
              placeholder="••••••••••••"
              required
              accentColor={THEME.colors.roles.staff.primary}
              onSubmitEditing={handleSignIn}
            />

            {/* 2-Step Verification Coming Soon Placeholder */}
            <View style={styles.twoStepBox}>
              <Text style={styles.twoStepText}>
                🔐 {t('auth.twoStepComingSoon', 'Two-step verification coming soon')}
              </Text>
            </View>

            {/* Sign in Button */}
            <PrimaryButton
              title={isLoading ? t('common.loading', 'Authenticating...') : 'Sign in securely →'}
              onPress={handleSignIn}
              loading={isLoading}
              disabled={lockoutTimer > 0}
              solidColor={THEME.colors.roles.staff.primary}
              style={{ marginTop: 6 }}
            />
          </View>

          {/* Activity Logged Notice */}
          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>
              ⚖️ {t('auth.staffNotice', 'Authorized personnel only. Activity is logged.')}
            </Text>
          </View>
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
    backgroundColor: THEME.colors.background,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'flex-start',
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  card: {
    width: '100%',
    maxWidth: THEME.dimensions.cardMaxWidth,
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radii.card,
    paddingHorizontal: THEME.spacing.cardPadding,
    paddingVertical: 24,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.8)',
    ...THEME.shadows.card,
  },
  header: {
    alignItems: 'center',
    marginBottom: 16,
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  brandTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#1E1B4B',
    letterSpacing: -0.4,
  },
  roleChip: {
    backgroundColor: THEME.colors.roles.staff.badgeBg,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: THEME.radii.full,
    marginBottom: 8,
  },
  roleChipText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: THEME.colors.roles.staff.badgeText,
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
    paddingHorizontal: 8,
  },
  form: {
    width: '100%',
  },
  twoStepBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: THEME.radii.sm,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 14,
    alignItems: 'center',
  },
  twoStepText: {
    fontSize: 11.5,
    color: THEME.colors.textSecondary,
    fontWeight: '600',
  },
  noticeBox: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    alignItems: 'center',
  },
  noticeText: {
    fontSize: 11.5,
    color: THEME.colors.textMuted,
    textAlign: 'center',
    lineHeight: 16,
  },
});
