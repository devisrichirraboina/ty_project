import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  useWindowDimensions,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../services/supabaseClient';
import { storeUserRole } from '../services/authGuard';
import { getApiHost } from '../services/apiConfig';
import { startGoogleSignIn } from '../services/googleAuth';
import { LanguageDropdown } from '../components/LanguageDropdown';

// Child accounts must be created by Parents via the Parent Portal (Synopsis M1 Rule)
const CHILD_SELF_REGISTRATION = false;

export const ChildRegistrationScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const role = route?.params?.role || 'child';
  const { width } = useWindowDimensions();
  const isDesktop = width >= 860;

  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    name: '',
    age: '',
    phone: '',
    otp: '',
    email: '',
    parentEmail: '',
    username: '',
    password: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [focusedField, setFocusedField] = useState(null);

  // Helper for password strength calculation (Weak / Medium / Strong)
  const getPasswordStrength = (pwd) => {
    if (!pwd) return { score: 0, label: '', color: '#E2E8F0' };
    let score = 0;
    if (pwd.length >= 8) score++;
    if (/[0-9]/.test(pwd) && /[a-zA-Z]/.test(pwd)) score++;
    if (/[^A-Za-z0-9]/.test(pwd) || pwd.length >= 10) score++;
    if (score <= 1) return { score: 1, label: t('auth.strengthWeak', 'Weak'), color: '#EF4444' };
    if (score === 2) return { score: 2, label: t('auth.strengthMedium', 'Good'), color: '#F59E0B' };
    return { score: 3, label: t('auth.strengthStrong', 'Strong'), color: '#10B981' };
  };
  const pwdStrength = getPasswordStrength(formData.password);

  // OTP codes are created and verified by the backend, never stored on the device.
  const [otpSent, setOtpSent] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpTimer, setOtpTimer] = useState(0);
  const [otpSentMessage, setOtpSentMessage] = useState('');
  const [smsUnavailable, setSmsUnavailable] = useState(false);
  const [serverNotice, setServerNotice] = useState('');

  // Saved accounts list for 1-tap switching (Mansi, Sneha, Sejal, etc.)
  const [savedAccounts, setSavedAccounts] = useState([]);
  const [showAccountPicker, setShowAccountPicker] = useState(false);

  // Load previously created accounts from storage

  // Startup check: show friendly message if backend is unreachable
  React.useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${getApiHost()}/health`).catch(() => null);
        if (!res || !res.ok) {
          setServerNotice('Could not reach the server, please try again.');
        }
      } catch (e) {
        setServerNotice('Could not reach the server, please try again.');
      }
    })();
  }, []);

  React.useEffect(() => {
    (async () => {
      try {
        let raw = await AsyncStorage.getItem('@alphacare_saved_profiles_list');
        if (!raw && typeof window !== 'undefined' && window.localStorage) {
          raw = window.localStorage.getItem('@alphacare_saved_profiles_list');
        }
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const safeAccounts = parsed.map(({ password: _password, ...account }) => account);
            setSavedAccounts(safeAccounts);
            await AsyncStorage.setItem('@alphacare_saved_profiles_list', JSON.stringify(safeAccounts));
            if (typeof window !== 'undefined' && window.localStorage) {
              window.localStorage.setItem('@alphacare_saved_profiles_list', JSON.stringify(safeAccounts));
            }
          }
        }
      } catch (storageError) {
        console.error('[Auth] Could not restore saved account metadata:', storageError);
      }
    })();
  }, []);

  const selectSavedAccount = (acc) => {
    setFormData((prev) => ({
      ...prev,
      name: acc.name || '',
      email: acc.email || '',
      age: acc.age ? String(acc.age) : prev.age,
      username: acc.username || '',
      phone: acc.phone || '',
    }));
    setShowAccountPicker(false);
  };

  const handleGoogleSignIn = async () => {
    setErrors({});
    setIsSubmitting(true);
    try {
      const started = await startGoogleSignIn('child');
      if (started && Platform.OS !== 'web') navigation.replace('Splash');
    } catch (googleError) {
      setErrors({ general: googleError.message || 'Google sign-in is unavailable. Please try again.' });
      setIsSubmitting(false);
    }
  };

  const updateField = (field, value) => {
    if (field === 'email' && value !== formData.email) {
      setOtpSent(false);
      setOtpTimer(0);
      setOtpSentMessage('');
      setFormData((prev) => ({ ...prev, email: value, otp: '' }));
      setErrors((previous) => ({ ...previous, email: '', otp: '' }));
    } else {
      setFormData((prev) => ({ ...prev, [field]: value }));
    }
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: '' }));
    if (field === 'email' && errors.emailExists) setErrors((prev) => ({ ...prev, emailExists: '' }));
  };

  const handleSendEmailOtp = async () => {
    const email = formData.email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      setErrors((previous) => ({ ...previous, email: 'Please enter a valid email address.' }));
      return;
    }

    setOtpSending(true);
    setOtpSentMessage('');
    try {
      const response = await fetch(`${getApiHost()}/api/send-email-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      }).catch(() => null);

      if (!response) {
        setErrors((previous) => ({ ...previous, email: 'Could not reach the server, please try again.' }));
        return;
      }

      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        setErrors((previous) => ({ ...previous, email: result.error || 'Could not send verification code.' }));
        return;
      }

      setOtpSent(true);
      setOtpSentMessage(`✓ Verification code sent to ${email}.`);
      setOtpTimer(45);
      setErrors((previous) => ({ ...previous, email: '', otp: '' }));
      const interval = setInterval(() => {
        setOtpTimer((timer) => {
          if (timer <= 1) {
            clearInterval(interval);
            return 0;
          }
          return timer - 1;
        });
      }, 1000);
    } catch (error) {
      setErrors((previous) => ({ ...previous, email: 'Could not reach the server, please try again.' }));
    } finally {
      setOtpSending(false);
    }
  };

  const validateStep1 = () => {
    const newErrors = {};
    const name = formData.name.trim();
    if (!name) newErrors.name = 'Please enter your full name.';
    else if (name.length < 2) newErrors.name = 'Name must contain at least 2 characters.';

    if (role === 'child') {
      const age = Number(formData.age);
      if (!formData.age.trim()) newErrors.age = 'Please enter your age.';
      else if (Number.isNaN(age)) newErrors.age = 'Please enter a valid age.';
      else if (age < 10 || age > 18) newErrors.age = 'AlphaCare is for children aged 10–18.';
      if (formData.parentEmail && formData.parentEmail.trim()) {
        const pEmail = formData.parentEmail.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pEmail)) {
          newErrors.parentEmail = 'Please enter a valid parent email address.';
        }
      }
    }

    const email = formData.email.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email) newErrors.email = 'Please enter your email address.';
    else if (!emailRegex.test(email)) newErrors.email = 'Please enter a valid email address.';

    if (!otpSent) {
      newErrors.otp = 'Please request an email verification code first.';
    } else if (!formData.otp.trim() || formData.otp.trim().length !== 6) {
      newErrors.otp = 'Please enter the 6-digit code sent to your email.';
    }

    // Phone is optional
    if (formData.phone && formData.phone.trim()) {
      const cleanPhone = formData.phone.replace(/\D/g, '');
      if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
        newErrors.phone = 'Enter a valid 10-digit Indian mobile number.';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleContinueToAccount = async () => {
    if (!validateStep1()) return;

    const email = formData.email.trim().toLowerCase();
    const enteredCode = formData.otp.trim();
    try {
      const response = await fetch(`${getApiHost()}/api/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email,
          otp: enteredCode,
        }),
      }).catch(() => null);

      if (!response) {
        setErrors({ otp: 'Could not reach the server, please try again.' });
        return;
      }

      const result = await response.json().catch(() => ({}));
      if (response.ok && result.success && result.verified) {
        setErrors({});
        setStep(2);
        return;
      }
      setErrors({ otp: result.error || 'The verification code is incorrect or expired.' });
    } catch (error) {
      setErrors({ otp: 'Could not reach the server, please try again.' });
    }
  };

  const validateStep2 = () => {
    const newErrors = {};
    const username = formData.username.trim();
    if (!username) newErrors.username = 'Please choose a username.';
    else if (username.length < 3) newErrors.username = 'Username must be at least 3 characters.';

    if (!formData.password) newErrors.password = 'Please create a password.';
    else if (formData.password.length < 8) newErrors.password = 'Password must be at least 8 characters.';

    if (!formData.confirmPassword) newErrors.confirmPassword = 'Please confirm your password.';
    else if (formData.password !== formData.confirmPassword) newErrors.confirmPassword = 'Passwords do not match.';

    if (!agreed) newErrors.agreed = 'Please agree to the guidelines.';

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleCreateAccount = async () => {
    if (!validateStep2()) return;
    const email = formData.email.trim().toLowerCase();
    setIsSubmitting(true);

    try {
      console.log('[Registration] Step 1: Calling supabase.auth.signUp for email:', email);
      const { data, error } = await supabase.auth.signUp({
        email: email,
        password: formData.password,
        options: {
          data: {
            name: formData.name.trim(),
            age: role === 'child' ? Number(formData.age) : null,
            phone: formData.phone.trim(),
            username: formData.username.trim(),
            role: role,
          },
        },
      });

      if (error) {
        console.log('[Registration] Step 1 FAILED - signUp error:', error.message);
        if (
          error.message &&
          (error.message.toLowerCase().includes('already registered') ||
            error.message.toLowerCase().includes('already exists') ||
            error.message.toLowerCase().includes('user already registered'))
        ) {
          setErrors({ general: 'This email is already registered. Please login with your password or use Login screen.' });
          setIsSubmitting(false);
          return;
        }
        setErrors({ general: error.message });
        setIsSubmitting(false);
        return;
      }

      // Check if user already exists (Supabase returns empty identities array when user exists)
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        console.log('[Registration] Step 1 FAILED - email already exists (empty identities array)');
        setErrors({ general: 'This email is already registered. Please login with your password or use Login screen.' });
        setIsSubmitting(false);
        return;
      }

      console.log('[Registration] Step 1 SUCCESS: User created with ID:', data?.user?.id);
      const createdUser = data?.user;
      if (createdUser && role === 'child') {
        try {
          await supabase.from('child_profiles').upsert(
            {
              user_id: createdUser.id,
              name: formData.name.trim(),
              age: Number(formData.age) || 12,
              consent_status: Number(formData.age) < 18 ? 'pending' : 'consented',
              parent_email: formData.parentEmail ? formData.parentEmail.trim().toLowerCase() : null
            },
            { onConflict: 'user_id' }
          );

          const { data: approvedCounselors } = await supabase
            .from('counselor_profiles')
            .select('user_id')
            .eq('application_status', 'approved');

          if (approvedCounselors && approvedCounselors.length > 0) {
            for (const c of approvedCounselors) {
              await supabase.from('counselor_child_assignments').upsert(
                {
                  counselor_id: c.user_id,
                  child_id: createdUser.id,
                  status: 'active',
                },
                { onConflict: 'counselor_id,child_id' }
              );
            }
          }
        } catch (profileErr) {
          console.log('Child profile notice:', profileErr);
        }
      }

      // Auto-confirm user email via backend so they can log in seamlessly
      try {
        await fetch(`${getApiHost()}/api/auth/confirm-user`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        }).catch(() => null);
      } catch (confirmErr) {
        console.log('[Registration] Auto-confirm call notice:', confirmErr);
      }
      // Remember account details only; never persist passwords in device storage.
      try {
        await AsyncStorage.setItem('@alphacare_last_registered_email', email);
        await AsyncStorage.setItem('@alphacare_last_registered_email_child', email);
        await AsyncStorage.removeItem('@alphacare_last_registered_password');

        let existingList = [];
        const rawList = await AsyncStorage.getItem('@alphacare_saved_profiles_list');
        if (rawList) {
          const parsedList = JSON.parse(rawList);
          if (Array.isArray(parsedList)) {
            existingList = parsedList.map(({ password: _password, ...profile }) => profile);
          }
        }
        const newProfile = {
          name: formData.name.trim(),
          email: email,
          age: formData.age,
          username: formData.username.trim(),
          phone: formData.phone.trim(),
          created_at: new Date().toLocaleDateString(),
        };
        const updatedList = [newProfile, ...existingList.filter(p => p.email !== email)].slice(0, 10);
        const childName = formData.name.trim() || 'Friend';
        await AsyncStorage.setItem('@alphacare_saved_profiles_list', JSON.stringify(updatedList));
        await AsyncStorage.setItem('@alphacare_active_user_email', email);
        await AsyncStorage.setItem('@alphacare_active_user_name', childName);

        // Remove any old counselor cached profile
        try {
          await AsyncStorage.removeItem('@alphacare_child_profile_settings');
        } catch (storageError) {
          console.error('[Auth] Could not clear a stale child profile cache:', storageError);
        }

        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem('@alphacare_last_registered_email', email);
          window.localStorage.setItem('@alphacare_last_registered_email_child', email);
          window.localStorage.removeItem('@alphacare_last_registered_password');
          window.localStorage.setItem('@alphacare_saved_profiles_list', JSON.stringify(updatedList));
          window.localStorage.setItem('@alphacare_active_user_email', email);
          window.localStorage.setItem('@alphacare_active_user_name', childName);
          window.localStorage.removeItem('@alphacare_child_profile_settings');
        }
      } catch (saveError) {
        console.error('[Auth] Could not save account metadata:', saveError);
      }

      await storeUserRole('child');
      navigation.replace('ChildDashboard', {
        childName: formData.name.trim() || 'Friend',
        name: formData.name.trim() || 'Friend',
        email: email
      });
    } catch (error) {
      setErrors({ general: 'Something went wrong. Please try again.' });
      setIsSubmitting(false);
    }
  };

  return (
    <LinearGradient
      colors={['#F5F3FF', '#EDE9FE', '#F3F4F6']}
      style={styles.screenRoot}
    >
      <ScrollView
        style={styles.scrollOuter}
        contentContainerStyle={[
          styles.scrollCenter,
          isDesktop && styles.scrollCenterDesktop,
        ]}
        showsVerticalScrollIndicator={true}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.formWrapper, isDesktop && styles.formWrapperDesktop]}>
          <View style={{ alignSelf: 'flex-end', marginBottom: 8 }}>
            <LanguageDropdown variant="compact" />
          </View>
          {/* Header */}
          <View style={styles.headerGroup}>
            <Text style={styles.welcomeEyebrow}>{t('auth.welcomeSafeSpace', 'WELCOME TO YOUR SAFE SPACE')}</Text>
            <Text style={styles.mainTitle}>{t('auth.childRestrictionTitle', 'Parent-Managed Child Accounts')}</Text>
          </View>

          {/* Synopsis M1 Rule: Child accounts are created & managed by Parents */}
          <View style={styles.childRestrictionCard}>
            <View style={styles.restrictionIconBox}>
              <Text style={{ fontSize: 36 }}>👨‍👩‍👧</Text>
            </View>
            <Text style={styles.restrictionTitle}>
              {t('auth.childRestrictionTitle', 'Parent-Managed Child Accounts')}
            </Text>
            <Text style={styles.restrictionMessage}>
              {t('auth.childRestrictionNotice', 'Child accounts must be created by Parents via the Parent Portal.')}
            </Text>
            <Text style={styles.restrictionSubNotice}>
              {t('auth.childRestrictionSubNotice', 'Ask your parent or guardian to add you from their dashboard. Once created, you can log in below with your username and password.')}
            </Text>

            <TouchableOpacity
              style={styles.goToLoginBtn}
              onPress={() => navigation.navigate('Login', { defaultRole: 'child' })}
              activeOpacity={0.8}
            >
              <Text style={styles.goToLoginBtnText}>🔑 {t('auth.loginAsChild', 'Login as Child')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.backToRoleBtn}
              onPress={() => {
                if (navigation && typeof navigation.canGoBack === 'function' && navigation.canGoBack()) {
                  navigation.goBack();
                } else if (navigation && typeof navigation.navigate === 'function') {
                  navigation.navigate('RoleSelection');
                }
              }}
              activeOpacity={0.7}
            >
              <Text style={styles.backToRoleBtnText}>← {t('common.back', 'Back')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  scrollOuter: {
    flex: 1,
    width: '100%',
  },
  scrollCenter: {
    flexGrow: 1,
    paddingVertical: 36,
    paddingHorizontal: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollCenterDesktop: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 40,
  },
  formWrapper: {
    width: '100%',
    maxWidth: 490,
    backgroundColor: '#FFFFFF',
    borderRadius: 32,
    padding: 34,
    shadowColor: '#2D1B69',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.08,
    shadowRadius: 28,
    elevation: 4,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  formWrapperDesktop: {
    maxWidth: 500,
    alignSelf: 'center',
    padding: 38,
  },
  headerGroup: {
    alignItems: 'center',
    marginBottom: 22,
  },
  mascotHalo: {
    width: 68,
    height: 68,
    borderRadius: 26,
    backgroundColor: '#F3EEFF',
    borderWidth: 2,
    borderColor: '#D8B4FE',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
    position: 'relative',
    shadowColor: '#7656D6',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
  },
  mascotEmoji: {
    fontSize: 34,
  },
  mascotHeart: {
    position: 'absolute',
    right: 4,
    top: 3,
    color: '#F472B6',
    fontSize: 13,
    fontWeight: '900',
  },
  welcomeEyebrow: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#7656D6',
    letterSpacing: 1.6,
    marginBottom: 6,
  },
  mainTitle: {
    fontSize: 27,
    fontWeight: '900',
    color: '#26345D',
    textAlign: 'center',
    marginBottom: 6,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 13.5,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 380,
  },
  stepSection: {
    alignItems: 'center',
    marginBottom: 24,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stepCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  activeStepCircle: {
    backgroundColor: '#7656D6',
    shadowColor: '#7656D6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
  },
  stepNumber: {
    fontSize: 13,
    fontWeight: '800',
    color: '#94A3B8',
  },
  activeStepNumber: {
    color: '#FFFFFF',
  },
  stepLine: {
    width: 44,
    height: 3,
    backgroundColor: '#F1F5F9',
    marginHorizontal: 10,
    borderRadius: 2,
  },
  activeStepLine: {
    backgroundColor: '#7656D6',
  },
  stepLabelsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: 220,
    marginTop: 8,
  },
  stepTextLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
  },
  activeStepTextLabel: {
    color: '#475569',
  },
  fieldsContainer: {
    width: '100%',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#26345D',
  },
  savedAccountsBadgeBtn: {
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#D8B4FE',
  },
  savedAccountsBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#7E22CE',
  },
  savedAccountsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: '#E9D5FF',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
  },
  savedAccountsTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#6B21A8',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  savedAccountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAF5FF',
    padding: 9,
    borderRadius: 12,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#F3E8FF',
    gap: 8,
  },
  savedAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#EDE9FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  savedAccountName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  savedAccountEmail: {
    fontSize: 11,
    color: '#64748B',
  },
  savedSelectBtn: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#7C3AED',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  fieldBox: {
    marginBottom: 16,
  },
  labelSplitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 7,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 7,
  },
  required: {
    color: '#F43F5E',
  },
  labelSubText: {
    fontSize: 11,
    fontWeight: '500',
    color: '#94A3B8',
  },
  verifiedTag: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
  },
  optionalBadge: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
  },
  input: {
    backgroundColor: '#FAF5FF',
    borderWidth: 1.5,
    borderColor: '#E6DDF8',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 14.5,
    color: '#26345D',
    fontWeight: '600',
    outlineStyle: 'none',
  },
  inputFocused: {
    borderColor: '#7C3AED',
    backgroundColor: '#FAF5FF',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 2,
  },
  strengthContainer: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  strengthBarRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 4,
  },
  strengthSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  strengthLabelText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  matchStatusRow: {
    marginTop: 6,
  },
  matchStatusText: {
    fontSize: 12,
    fontWeight: '700',
  },
  inputError: {
    borderColor: '#F472B6',
    backgroundColor: '#FFF5F8',
  },
  inputWithActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  flexInput: {
    flex: 1,
  },
  otpActionButton: {
    backgroundColor: '#7656D6',
    paddingHorizontal: 18,
    height: 50,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#7656D6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
  },
  otpActionButtonDisabled: {
    backgroundColor: '#CBD5E1',
    shadowOpacity: 0,
  },
  otpActionBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  successBanner: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginTop: 6,
  },
  successBannerText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#065F46',
  },
  otpCardBox: {
    backgroundColor: '#F8F4FF',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#DDD6FE',
    padding: 14,
    marginBottom: 16,
  },
  otpSubHint: {
    fontSize: 11,
    fontWeight: '700',
    color: '#7656D6',
  },
  otpCenterInput: {
    backgroundColor: '#FFFFFF',
    borderColor: '#C4B5FD',
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 8,
    color: '#4C1D95',
  },
  otpTipText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 6,
    fontWeight: '500',
  },
  autoFillButton: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#C4B5FD',
  },
  autoFillButtonText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#6D28D9',
  },
  quickPasteBtn: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  quickPasteBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6D28D9',
  },
  magicLinkHelperBox: {
    backgroundColor: '#FAF5FF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E9D5FF',
    padding: 10,
    marginTop: 10,
    gap: 4,
  },
  magicLinkTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#5B21B6',
    marginBottom: 2,
  },
  magicLinkBullet: {
    fontSize: 11,
    color: '#475569',
    lineHeight: 16,
    fontWeight: '500',
  },
  phoneInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countryCodeBadge: {
    backgroundColor: '#EDE9FE',
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 50,
    borderWidth: 1.5,
    borderColor: '#DDD6FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  countryCodeText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#5B21B6',
  },
  phoneInput: {
    flex: 1,
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
  },
  eyeBtnInside: {
    position: 'absolute',
    right: 14,
    padding: 6,
  },
  errorText: {
    color: '#E11D48',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 5,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
    marginTop: 4,
    gap: 10,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#B9A7F5',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  checkboxActive: {
    backgroundColor: '#7656D6',
    borderColor: '#7656D6',
  },
  checkboxTick: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  checkboxLabel: {
    fontSize: 12.5,
    color: '#475569',
    fontWeight: '600',
    flex: 1,
  },
  linkText: {
    color: '#7656D6',
    fontWeight: '800',
  },
  generalErrorBox: {
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    borderRadius: 12,
    padding: 10,
    marginBottom: 14,
  },
  generalErrorText: {
    color: '#BE123C',
    fontSize: 12.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  submitBtn: {
    backgroundColor: '#7656D6',
    paddingVertical: 16,
    borderRadius: 18,
    alignItems: 'center',
    marginTop: 6,
    shadowColor: '#7656D6',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 6,
  },
  submitText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15.5,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  backBtn: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    paddingVertical: 16,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtnText: {
    color: '#475569',
    fontWeight: '800',
    fontSize: 15,
  },
  createBtn: {
    flex: 2,
    backgroundColor: '#7656D6',
    paddingVertical: 16,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#7656D6',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 6,
  },
  googleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    paddingVertical: 14,
    marginTop: 14,
    marginBottom: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  googleMark: {
    fontSize: 18,
    fontWeight: '900',
    color: '#4285F4',
    marginRight: 10,
  },
  googleButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#334155',
  },
  loginRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 22,
  },
  loginText: {
    color: '#6B7280',
    fontSize: 13.5,
    fontWeight: '600',
  },
  loginLink: {
    color: '#7656D6',
    fontSize: 13.5,
    fontWeight: '800',
  },
  childRestrictionCard: {
    backgroundColor: '#FAF5FF',
    borderWidth: 1.5,
    borderColor: '#D8B4FE',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    marginBottom: 24,
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
  },
  restrictionIconBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: '#C084FC',
  },
  restrictionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#581C87',
    marginBottom: 8,
    textAlign: 'center',
  },
  restrictionMessage: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#7E22CE',
    textAlign: 'center',
    marginBottom: 8,
    lineHeight: 20,
  },
  restrictionSubNotice: {
    fontSize: 13,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  goToLoginBtn: {
    backgroundColor: '#7C3AED',
    paddingVertical: 12,
    paddingHorizontal: 28,
    borderRadius: 14,
    marginBottom: 10,
    width: '100%',
    alignItems: 'center',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  goToLoginBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  backToRoleBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: '#EDE9FE',
    width: '100%',
    alignItems: 'center',
  },
  backToRoleBtnText: {
    color: '#6D28D9',
    fontSize: 13.5,
    fontWeight: '700',
  },
});