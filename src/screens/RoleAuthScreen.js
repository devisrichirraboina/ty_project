import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  useWindowDimensions,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../services/supabaseClient';
import { getApiHost } from '../services/apiConfig';
import { clearAllStaleSessionData, purgeStoredPasswords, storeUserRole } from '../services/authGuard';
import { startGoogleSignIn } from '../services/googleAuth';
import { validatePasswordPolicy } from '../utils/passwordPolicy';
import {
  AuthLayout,
  AuthTabs,
  TextField,
  PasswordField,
  OTPInput,
  PrimaryButton,
  SocialButton,
  InlineError,
} from '../components/auth';

export const ParentAuthScreen = (props) => <ParentAuthComponent {...props} />;
export const CounselorAuthScreen = (props) => <CounselorAuthComponent {...props} />;

const persistLocalAuthSession = async ({ token, role, email, name }) => {
  const normalizedRole = String(role || 'parent').toLowerCase().trim();
  if (token) {
    await AsyncStorage.setItem('@alphacare_auth_token', token);
    await AsyncStorage.setItem(`@alphacare_auth_token_${normalizedRole}`, token);
  }
  if (email) {
    await AsyncStorage.setItem('@alphacare_active_user_email', email);
    await AsyncStorage.setItem(`@alphacare_${normalizedRole}_email`, email);
  }
  if (name) {
    await AsyncStorage.setItem('@alphacare_active_user_name', name);
    await AsyncStorage.setItem(`@alphacare_${normalizedRole}_name`, name);
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    if (token) {
      window.localStorage.setItem('@alphacare_auth_token', token);
      window.localStorage.setItem(`@alphacare_auth_token_${normalizedRole}`, token);
    }
    if (email) {
      window.localStorage.setItem('@alphacare_active_user_email', email);
      window.localStorage.setItem(`@alphacare_${normalizedRole}_email`, email);
    }
    if (name) {
      window.localStorage.setItem('@alphacare_active_user_name', name);
      window.localStorage.setItem(`@alphacare_${normalizedRole}_name`, name);
    }
  }
  await storeUserRole(normalizedRole);
};

// ═════════════════════════════════════════════════════════════════════════
// 1. PARENT AUTHENTICATION (Warm, Trustworthy, Purple + Pink Accent)
// ═════════════════════════════════════════════════════════════════════════
const ParentAuthComponent = ({ navigation }) => {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 960;

  const [tab, setTab] = useState('login'); // 'login' | 'signup'
  const [signupStep, setSignupStep] = useState(1); // 1: Details, 2: OTP Verify
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  // Form Fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberEmail, setRememberEmail] = useState(false); // OFF by default
  const [agreedTerms, setAgreedTerms] = useState(false);

  // OTP state for Step 2
  const [otpCode, setOtpCode] = useState('');
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [otpSuccess, setOtpSuccess] = useState(false);

  // Clear any stale legacy remembered emails (e.g. leena@..., sarah@...)
  useEffect(() => {
    (async () => {
      try {
        await purgeStoredPasswords();
        const staleKeys = [
          '@alphacare_last_registered_password',
          '@alphacare_last_registered_email_parent',
        ];
        // Check if there are stale hardcoded emails in storage
        for (const k of staleKeys) {
          const val = await AsyncStorage.getItem(k);
          if (val && (val.includes('leena') || val.includes('sarah') || val.includes('test'))) {
            await AsyncStorage.removeItem(k);
          }
        }
      } catch (e) { }
    })();
  }, []);

  const maskEmail = (str) => {
    if (!str || !str.includes('@')) return str;
    const [user, domain] = str.split('@');
    if (user.length <= 2) return `${user}***@${domain}`;
    return `${user.slice(0, 2)}***${user.slice(-1)}@${domain}`;
  };

  const handleLogin = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setError('Email and password are required.');
      return;
    }

    setIsLoading(true);
    setError('');
    setStatusMessage('');

    try {
      const response = await fetch(`${getApiHost()}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      const resData = await response.json().catch(() => ({}));

      if (!response.ok || !resData?.token) {
        const msg = (resData?.error || '').toLowerCase();
        if (msg.includes('invalid login credentials') || msg.includes('wrong password') || msg.includes('invalid credential')) {
          throw new Error('Wrong password or invalid credentials. Please check your credentials and try again.');
        } else if (msg.includes('email not confirmed')) {
          throw new Error('Email address has not been confirmed yet. Please verify your email.');
        }
        throw new Error(resData?.error || 'Email or password is incorrect.');
      }

      const verifiedRole = String(resData.user?.role || '').toLowerCase().trim();
      if (verifiedRole && verifiedRole !== 'parent' && verifiedRole !== 'admin') {
        throw new Error('This account is not a parent account.');
      }

      // Remember email ONLY if explicitly opted in
      if (rememberEmail) {
        await AsyncStorage.setItem('@alphacare_last_registered_email_parent', cleanEmail);
      } else {
        await AsyncStorage.removeItem('@alphacare_last_registered_email_parent');
      }

      await persistLocalAuthSession({
        token: resData.token,
        role: verifiedRole === 'admin' ? 'admin' : 'parent',
        email: cleanEmail,
        name: resData.user?.name || cleanEmail.split('@')[0],
      });
      navigation.replace('ParentDashboard');
    } catch (err) {
      setError(err.message || 'Login failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDetailsSubmit = async () => {
    setError('');
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();

    if (!cleanName) {
      setError('Please enter your full name.');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    // Phone validation (optional, +91 default, 10-digit validation if provided)
    const digitsOnly = phone.replace(/\D/g, '');
    const national = digitsOnly.length === 12 && digitsOnly.startsWith('91') ? digitsOnly.slice(2) : digitsOnly;
    if (national && national.length !== 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }

    const passwordPolicy = validatePasswordPolicy(password);
    if (!passwordPolicy.isValid) {
      setError(passwordPolicy.message);
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!agreedTerms) {
      setError('Please agree to the Terms of Service and Privacy Policy to continue.');
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch(`${getApiHost()}/api/auth/send-registration-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          password,
          name: cleanName,
          role: 'parent',
          phone: national || '',
        }),
      });
      const resData = await response.json().catch(() => ({}));

      if (!response.ok || !resData?.success) {
        const errMsg = resData?.error || '';
        if (errMsg.toLowerCase().includes('already registered') || errMsg.toLowerCase().includes('already exists')) {
          throw new Error('This email is already registered. Please log in instead.');
        }
        throw new Error(errMsg || 'Could not send verification code.');
      }

      setOtpCode('');
      setOtpSuccess(false);
      setStatusMessage(`We sent a 6-digit OTP to ${cleanEmail}. Check your Gmail inbox (or Spam).`);
      setSignupStep(2);
    } catch (err) {
      setError(err.message || 'Unable to complete registration.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async (codeToVerify) => {
    const code = codeToVerify || otpCode;
    if (!code || code.length < 6) {
      setError('Please enter all 6 digits.');
      return;
    }

    setIsVerifyingOtp(true);
    setError('');

    try {
      const cleanEmail = email.trim().toLowerCase();
      const response = await fetch(`${getApiHost()}/api/auth/verify-registration-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          otp: code.trim(),
        }),
      });
      const resData = await response.json().catch(() => ({}));

      if (!response.ok || !resData?.token) {
        throw new Error(resData?.error || 'Incorrect verification code. Please check your email and try again.');
      }

      await persistLocalAuthSession({
        token: resData.token,
        role: 'parent',
        email: cleanEmail,
        name: resData.user?.name || name.trim(),
      });

      // Verification succeeded!
      setOtpSuccess(true);
      setTimeout(() => {
        navigation.replace('ParentDashboard');
      }, 900);
    } catch (err) {
      setError(err.message || 'Verification failed. Please try again.');
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    setError('');
    setIsLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = name.trim();
      const digitsOnly = phone.replace(/\D/g, '');
      const national = digitsOnly.length === 12 && digitsOnly.startsWith('91') ? digitsOnly.slice(2) : digitsOnly;
      const response = await fetch(`${getApiHost()}/api/auth/send-registration-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          password,
          name: cleanName,
          role: 'parent',
          phone: national || '',
        }),
      });
      const resData = await response.json().catch(() => ({}));
      if (!response.ok || !resData?.success) {
        throw new Error(resData?.error || 'Could not resend code. Please try again.');
      }
      setStatusMessage('✓ A fresh 6-digit code has been sent to your Gmail.');
    } catch (err) {
      setError(err.message || 'Could not resend code. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setError('Enter your email address first, then click Forgot password.');
      return;
    }
    setError('');
    setStatusMessage('');
    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail);
      if (resetErr) throw resetErr;
      setStatusMessage('If an account exists with this email, a password reset code has been sent.');
    } catch (err) {
      setError(err.message || 'Could not send reset link.');
    }
  };

  const handleGoogle = async () => {
    setError('');
    setIsLoading(true);
    try {
      await startGoogleSignIn('parent');
    } catch (err) {
      setError(err.message || 'Google sign-in unavailable.');
    } finally {
      setIsLoading(false);
    }
  };

  // Friendly Family Illustration for Left Column (Desktop)
  const familyIllustration = (
    <View style={parentStyles.illustrationCard}>
      <LinearGradient
        colors={['#FAF5FF', '#FDF2F8', '#EDE7F6']}
        style={parentStyles.illustrationBg}
      >
        <View style={parentStyles.illustrationIconWrap}>
          <Text style={{ fontSize: 64 }}>👨‍👩‍👧</Text>
        </View>
        <Text style={parentStyles.illustrationTitle}>Parent Portal</Text>
        <Text style={parentStyles.illustrationSub}>
          Nurturing confidence, understanding emotional waves, and standing together through every milestone.
        </Text>
        <View style={parentStyles.featureList}>
          <View style={parentStyles.featureRow}>
            <Text style={parentStyles.featureCheck}>✓</Text>
            <Text style={parentStyles.featureText}>Real-time psychological insights & trends</Text>
          </View>
          <View style={parentStyles.featureRow}>
            <Text style={parentStyles.featureCheck}>✓</Text>
            <Text style={parentStyles.featureText}>Parent-managed child accounts & safety</Text>
          </View>
          <View style={parentStyles.featureRow}>
            <Text style={parentStyles.featureCheck}>✓</Text>
            <Text style={parentStyles.featureText}>Verified counselor support when needed</Text>
          </View>
        </View>
      </LinearGradient>
    </View>
  );

  return (
    <AuthLayout
      navigation={navigation}
      roleTitle="Parent Portal"
      roleBadge="PARENT PORTAL"
      roleBadgeColor="#7C4DFF"
      roleBadgeBg="#F3E8FF"
      subtitle={tab === 'login' ? 'Sign in to review and support your child’s emotional wellness.' : 'Create your parent account to begin.'}
      illustration={familyIllustration}
    >
      {/* Tabs */}
      <AuthTabs
        activeTab={tab}
        onChangeTab={(t) => {
          setTab(t);
          setError('');
          setStatusMessage('');
        }}
        accentColor="#7C4DFF"
      />

      <InlineError message={error} />
      {statusMessage ? (
        <View style={parentStyles.statusBanner}>
          <Text style={parentStyles.statusText}>{statusMessage}</Text>
        </View>
      ) : null}

      {/* ─────────────────────────────────────────────────────────────
          LOGIN VIEW
      ───────────────────────────────────────────────────────────── */}
      {tab === 'login' && (
        <View style={{ width: '100%' }}>
          <TextField
            label={t('auth.email', 'Email Address')}
            value={email}
            onChangeText={(txt) => {
              setEmail(txt);
              setError('');
            }}
            placeholder="parent@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            required
            accentColor="#7C4DFF"
          />

          <PasswordField
            label={t('auth.password', 'Password')}
            value={password}
            onChangeText={(txt) => {
              setPassword(txt);
              setError('');
            }}
            placeholder="••••••••"
            required
            accentColor="#7C4DFF"
            onSubmitEditing={handleLogin}
          />

          {/* Remember my email + Forgot password row */}
          <View style={parentStyles.metaRow}>
            <TouchableOpacity
              style={parentStyles.rememberRow}
              onPress={() => setRememberEmail(!rememberEmail)}
              activeOpacity={0.7}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: rememberEmail }}
            >
              <View style={[parentStyles.checkbox, rememberEmail && parentStyles.checkboxChecked]}>
                {rememberEmail ? <Text style={parentStyles.checkMark}>✓</Text> : null}
              </View>
              <Text style={parentStyles.rememberLabel}>{t('auth.rememberMyEmail', 'Remember my email')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleForgotPassword}
              activeOpacity={0.7}
              style={{ minHeight: 48, justifyContent: 'center' }}
            >
              <Text style={parentStyles.forgotText}>{t('auth.forgotPassword', 'Forgot password?')}</Text>
            </TouchableOpacity>
          </View>

          <PrimaryButton
            title={isLoading ? t('common.loading', 'Signing in...') : `${t('auth.logIn', 'Log in')} →`}
            onPress={handleLogin}
            loading={isLoading}
            gradientColors={['#7C4DFF', '#F06292']}
            style={{ marginTop: 8 }}
          />

          <View style={parentStyles.dividerRow}>
            <View style={parentStyles.dividerLine} />
            <Text style={parentStyles.dividerText}>{t('auth.or', 'or')}</Text>
            <View style={parentStyles.dividerLine} />
          </View>

          <SocialButton onPress={handleGoogle} loading={isLoading} />
        </View>
      )}

      {/* ─────────────────────────────────────────────────────────────
          CREATE ACCOUNT (2 STEPS)
      ───────────────────────────────────────────────────────────── */}
      {tab === 'signup' && signupStep === 1 && (
        <View style={{ width: '100%' }}>
          <TextField
            label={t('auth.fullName', 'Full Name')}
            value={name}
            onChangeText={(txt) => {
              setName(txt);
              setError('');
            }}
            placeholder="e.g. Priya Sharma"
            required
            accentColor="#7C4DFF"
          />

          <TextField
            label={t('auth.email', 'Email Address')}
            value={email}
            onChangeText={(txt) => {
              setEmail(txt);
              setError('');
            }}
            placeholder="priya@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            required
            accentColor="#7C4DFF"
          />

          <TextField
            label={t('auth.phone', 'Mobile Number (Optional)')}
            value={phone}
            onChangeText={(txt) => {
              setPhone(txt);
              setError('');
            }}
            placeholder="+91 98765 43210"
            keyboardType="phone-pad"
            accentColor="#7C4DFF"
          />

          <PasswordField
            label={t('auth.password', 'Password')}
            value={password}
            onChangeText={(txt) => {
              setPassword(txt);
              setError('');
            }}
            placeholder="At least 8 characters"
            required
            showStrengthMeter
            accentColor="#7C4DFF"
          />

          <PasswordField
            label={t('auth.confirmPassword', 'Confirm Password')}
            value={confirmPassword}
            onChangeText={(txt) => {
              setConfirmPassword(txt);
              setError('');
            }}
            placeholder="Re-enter password"
            required
            accentColor="#7C4DFF"
          />

          {/* Terms Agreement Checkbox */}
          <TouchableOpacity
            style={parentStyles.termsRow}
            onPress={() => setAgreedTerms(!agreedTerms)}
            activeOpacity={0.8}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreedTerms }}
          >
            <View style={[parentStyles.checkbox, agreedTerms && parentStyles.checkboxChecked]}>
              {agreedTerms ? <Text style={parentStyles.checkMark}>✓</Text> : null}
            </View>
            <Text style={parentStyles.termsText}>
              {t('auth.termsConsent', 'I am the parent/guardian and I agree to the Terms and Privacy Policy')}
            </Text>
          </TouchableOpacity>

          <PrimaryButton
            title={isLoading ? t('common.loading', 'Sending OTP...') : 'Continue to verification →'}
            onPress={handleDetailsSubmit}
            loading={isLoading}
            gradientColors={['#7C4DFF', '#F06292']}
            style={{ marginTop: 12 }}
          />
        </View>
      )}

      {/* Step 2: OTP Verification */}
      {tab === 'signup' && signupStep === 2 && (
        <View style={{ width: '100%', alignItems: 'center' }}>
          <View style={parentStyles.verifyHeader}>
            <Text style={parentStyles.verifyTitle}>Verify Your Email</Text>
            <Text style={parentStyles.verifySub}>
              We sent a 6-digit code to <Text style={{ fontWeight: '800', color: '#1E1B4B' }}>{maskEmail(email)}</Text>
            </Text>
            <TouchableOpacity
              onPress={() => setSignupStep(1)}
              style={parentStyles.changeEmailBtn}
            >
              <Text style={parentStyles.changeEmailText}>✏️ {t('auth.changeEmail', 'Change email')}</Text>
            </TouchableOpacity>
          </View>

          {otpSuccess ? (
            <View style={parentStyles.successBanner}>
              <Text style={{ fontSize: 24, marginBottom: 4 }}>🎉</Text>
              <Text style={parentStyles.successTitle}>Account Ready!</Text>
              <Text style={parentStyles.successSub}>Opening your Parent Dashboard...</Text>
            </View>
          ) : (
            <OTPInput
              value={otpCode}
              onChange={(code) => {
                setOtpCode(code);
                if (error) setError('');
              }}
              onComplete={handleVerifyOtp}
              onResend={handleResendOtp}
              isResending={isLoading}
              resendSeconds={60}
              accentColor="#7C4DFF"
            />
          )}

          {!otpSuccess && (
            <PrimaryButton
              title={isVerifyingOtp ? t('common.loading', 'Verifying...') : `${t('common.submit', 'Verify & Proceed')} →`}
              onPress={() => handleVerifyOtp()}
              loading={isVerifyingOtp}
              gradientColors={['#7C4DFF', '#F06292']}
              style={{ marginTop: 16 }}
            />
          )}
        </View>
      )}
    </AuthLayout>
  );
};

// ═════════════════════════════════════════════════════════════════════════
// 2. COUNSELOR AUTHENTICATION (Calm, Professional, Teal-Green Accent)
// ═════════════════════════════════════════════════════════════════════════
const CounselorAuthComponent = ({ navigation }) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState('login'); // 'login' | 'signup'
  const [applyStep, setApplyStep] = useState(1); // 1: Account, 2: Professional, 3: Documents, 4: Status
  const [applicationStatus, setApplicationStatus] = useState(null); // 'submitted' | 'rejected' | 'approved'
  const [rejectionNotice, setRejectionNotice] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  // Step 1: Account
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberEmail, setRememberEmail] = useState(false);

  // Step 2: Professional Details (all empty with placeholders by default, all required)
  const QUALIFICATION_CHOICES = [
    'Psychiatrist',
    'Clinical Psychologist',
    'Counseling Psychologist',
    'Psychiatric Social Worker',
    'Other',
  ];
  const [qualification, setQualification] = useState('');
  const [regNumber, setRegNumber] = useState('');
  const [yearsExperience, setYearsExperience] = useState('');
  const SPECIALIZATION_TAGS = [
    'Youth Anxiety & Stress',
    'Academic Pressure',
    'Depression & Mood',
    'ADHD & Focus',
    'Family Counseling',
    'Cyberbullying Coping',
  ];
  const [selectedSpecializations, setSelectedSpecializations] = useState([]);
  const [languagesSpoken, setLanguagesSpoken] = useState('');

  // Step 3: Documents
  const [uploadedDoc, setUploadedDoc] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Clear legacy prefilled data
  useEffect(() => {
    (async () => {
      try {
        await purgeStoredPasswords();
        const staleKeys = ['@alphacare_last_registered_email_counselor'];
        for (const k of staleKeys) {
          const val = await AsyncStorage.getItem(k);
          if (val && (val.includes('leena') || val.includes('sarah') || val.includes('test'))) {
            await AsyncStorage.removeItem(k);
          }
        }
      } catch (e) { }
    })();
  }, []);

  const toggleSpecialization = (tag) => {
    if (selectedSpecializations.includes(tag)) {
      setSelectedSpecializations(selectedSpecializations.filter((t) => t !== tag));
    } else {
      setSelectedSpecializations([...selectedSpecializations, tag]);
    }
  };

  const handleDocumentPick = (e) => {
    if (Platform.OS === 'web' && e?.target?.files?.[0]) {
      const file = e.target.files[0];
      if (file.size > 10 * 1024 * 1024) {
        setError('Document must be under 10MB.');
        return;
      }
      const basicDoc = {
        name: file.name,
        size: (file.size / 1024).toFixed(1) + ' KB',
        type: file.type || 'application/octet-stream',
      };
      setUploadedDoc(basicDoc);
      setUploadProgress(50);
      setError('');

      if (typeof FileReader !== 'undefined') {
        const reader = new FileReader();
        reader.onload = () => {
          setUploadedDoc({
            ...basicDoc,
            dataUrl: typeof reader.result === 'string' ? reader.result : '',
          });
          setUploadProgress(100);
        };
        reader.onerror = () => {
          setUploadProgress(100);
        };
        reader.readAsDataURL(file);
      } else {
        setUploadProgress(100);
      }
    } else {
      setUploadedDoc({
        name: 'Medical_Council_License.pdf',
        size: '1.8 MB',
        type: 'application/pdf',
      });
      setUploadProgress(100);
      setError('');
    }
  };

  const handleLogin = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setError('Email and password are required.');
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const response = await fetch(`${getApiHost()}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      const resData = await response.json().catch(() => ({}));

      if (!response.ok || !resData?.token) {
        throw new Error(resData?.error || 'Email or password is incorrect.');
      }

      const verifiedRole = String(resData.user?.role || '').toLowerCase().trim();
      if (verifiedRole && verifiedRole !== 'counselor' && verifiedRole !== 'admin') {
        throw new Error('This account is not a counselor account.');
      }

      const appStatus = resData.user?.application_status || 'pending';

      if (appStatus === 'rejected') {
        const msg = resData.user?.status_message || 'Admin has rejected your application, so you cannot access the AlphaCare app.';
        setRejectionNotice(msg);
        setError(msg);
        setApplicationStatus('rejected');
        setApplyStep(4);
        return;
      }

      if (appStatus !== 'approved') {
        setApplicationStatus('submitted');
        setApplyStep(4);
        return;
      }

      // If approved
      if (rememberEmail) {
        await AsyncStorage.setItem('@alphacare_last_registered_email_counselor', cleanEmail);
      }
      await persistLocalAuthSession({
        token: resData.token,
        role: verifiedRole === 'admin' ? 'admin' : 'counselor',
        email: cleanEmail,
        name: resData.user?.name || cleanEmail.split('@')[0],
      });
      navigation.replace('CounselorDashboard');
    } catch (err) {
      setError(err.message || 'Login failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleStep1Submit = () => {
    setError('');
    if (!name.trim()) return setError('Please enter your full name.');
    if (!email.trim() || !email.includes('@')) return setError('Please enter a valid email address.');
    const passwordPolicy = validatePasswordPolicy(password);
    if (!passwordPolicy.isValid) return setError(passwordPolicy.message);
    if (password !== confirmPassword) return setError('Passwords do not match.');
    setApplyStep(2);
  };

  const handleStep2Submit = () => {
    setError('');
    if (!qualification) return setError('Please select your qualification.');
    if (!regNumber.trim()) return setError('Please enter your registration or license number.');
    if (!yearsExperience.trim()) return setError('Please enter your years of experience.');
    if (selectedSpecializations.length === 0) return setError('Please select at least one specialization.');
    if (!languagesSpoken.trim()) return setError('Please enter languages spoken.');
    setApplyStep(3);
  };

  const handleApplicationSubmit = async () => {
    setError('');
    if (!uploadedDoc) {
      return setError('Please upload your Medical License or Degree Certificate.');
    }

    setIsLoading(true);
    const cleanEmail = email.trim().toLowerCase();

    try {
      const response = await fetch(`${getApiHost()}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          password,
          name: name.trim(),
          role: 'counselor',
          qualification,
          specialization: selectedSpecializations.join(', '),
          experience: yearsExperience,
          license_number: regNumber.trim(),
          document: uploadedDoc ? {
            name: uploadedDoc.name,
            size: uploadedDoc.size,
            type: uploadedDoc.type,
            dataUrl: uploadedDoc.dataUrl || '',
          } : null,
        }),
      });
      const resData = await response.json().catch(() => ({}));
      if (!response.ok || !resData?.success) {
        throw new Error(resData?.error || 'Could not submit application.');
      }

      setApplicationStatus('submitted');
      setApplyStep(4);
    } catch (err) {
      setError(err.message || 'Could not submit application.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout
      navigation={navigation}
      roleTitle="Counselor Portal"
      roleBadge="COUNSELOR PORTAL"
      roleBadgeColor="#0D9488"
      roleBadgeBg="#CCFBF1"
      subtitle="Join our verified network of professionals."
    >
      <AuthTabs
        activeTab={tab}
        onChangeTab={(t) => {
          setTab(t);
          setError('');
          setApplyStep(1);
        }}
        createLabel={t('auth.tabApply', 'Apply')}
        accentColor="#0D9488"
      />

      <InlineError message={error} />

      {/* ─────────────────────────────────────────────────────────────
          LOGIN VIEW
      ───────────────────────────────────────────────────────────── */}
      {tab === 'login' && applyStep !== 4 && (
        <View style={{ width: '100%' }}>
          <TextField
            label={t('auth.email', 'Professional Email')}
            value={email}
            onChangeText={(txt) => {
              setEmail(txt);
              setError('');
            }}
            placeholder="counselor@hospital.org"
            keyboardType="email-address"
            autoCapitalize="none"
            required
            accentColor="#0D9488"
          />

          <PasswordField
            label={t('auth.password', 'Password')}
            value={password}
            onChangeText={(txt) => {
              setPassword(txt);
              setError('');
            }}
            placeholder="••••••••"
            required
            accentColor="#0D9488"
            onSubmitEditing={handleLogin}
          />

          <View style={parentStyles.metaRow}>
            <TouchableOpacity
              style={parentStyles.rememberRow}
              onPress={() => setRememberEmail(!rememberEmail)}
              activeOpacity={0.7}
              accessibilityRole="checkbox"
            >
              <View style={[parentStyles.checkbox, rememberEmail && { backgroundColor: '#0D9488', borderColor: '#0D9488' }]}>
                {rememberEmail ? <Text style={parentStyles.checkMark}>✓</Text> : null}
              </View>
              <Text style={parentStyles.rememberLabel}>{t('auth.rememberMyEmail', 'Remember my email')}</Text>
            </TouchableOpacity>
          </View>

          <PrimaryButton
            title={isLoading ? t('common.loading', 'Signing in...') : `${t('auth.logIn', 'Log in')} →`}
            onPress={handleLogin}
            loading={isLoading}
            solidColor="#0D9488"
            style={{ marginTop: 8 }}
          />
        </View>
      )}

      {/* ─────────────────────────────────────────────────────────────
          APPLY VIEW (3 STEPS)
      ───────────────────────────────────────────────────────────── */}
      {tab === 'signup' && applyStep === 1 && (
        <View style={{ width: '100%' }}>
          <Text style={counselorStyles.stepIndicator}>Step 1 of 3: Account Credentials</Text>

          <TextField
            label={t('auth.fullName', 'Full Legal Name')}
            value={name}
            onChangeText={(txt) => {
              setName(txt);
              setError('');
            }}
            placeholder="Dr. / Counselor Name"
            required
            accentColor="#0D9488"
          />

          <TextField
            label={t('auth.email', 'Email Address')}
            value={email}
            onChangeText={(txt) => {
              setEmail(txt);
              setError('');
            }}
            placeholder="counselor@hospital.org"
            keyboardType="email-address"
            autoCapitalize="none"
            required
            accentColor="#0D9488"
          />

          <TextField
            label={t('auth.phone', 'Phone Number (Optional)')}
            value={phone}
            onChangeText={(txt) => {
              setPhone(txt);
              setError('');
            }}
            placeholder="+91 98765 43210"
            keyboardType="phone-pad"
            accentColor="#0D9488"
          />

          <PasswordField
            label={t('auth.password', 'Password')}
            value={password}
            onChangeText={(txt) => {
              setPassword(txt);
              setError('');
            }}
            placeholder="At least 8 characters"
            required
            showStrengthMeter
            accentColor="#0D9488"
          />

          <PasswordField
            label={t('auth.confirmPassword', 'Confirm Password')}
            value={confirmPassword}
            onChangeText={(txt) => {
              setConfirmPassword(txt);
              setError('');
            }}
            placeholder="Re-enter password"
            required
            accentColor="#0D9488"
          />

          <PrimaryButton
            title="Next: Professional Details →"
            onPress={handleStep1Submit}
            solidColor="#0D9488"
            style={{ marginTop: 12 }}
          />
        </View>
      )}

      {tab === 'signup' && applyStep === 2 && (
        <View style={{ width: '100%' }}>
          <Text style={counselorStyles.stepIndicator}>Step 2 of 3: Professional Credentials</Text>

          {/* Qualification Dropdown / Choice (Empty by default) */}
          <Text style={counselorStyles.fieldLabel}>Qualification *</Text>
          <View style={counselorStyles.qualChoiceContainer}>
            {QUALIFICATION_CHOICES.map((q) => (
              <TouchableOpacity
                key={q}
                style={[
                  counselorStyles.qualChip,
                  qualification === q && counselorStyles.qualChipActive,
                ]}
                onPress={() => {
                  setQualification(q);
                  setError('');
                }}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    counselorStyles.qualChipText,
                    qualification === q && counselorStyles.qualChipTextActive,
                  ]}
                >
                  {q}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <TextField
            label={t('auth.regLicenceNumber', 'Registration / License Number')}
            value={regNumber}
            onChangeText={(txt) => {
              setRegNumber(txt);
              setError('');
            }}
            placeholder="e.g. RCI / NMC Registration ID"
            required
            accentColor="#0D9488"
          />

          <TextField
            label={t('auth.yearsExperience', 'Years of Experience')}
            value={yearsExperience}
            onChangeText={(txt) => {
              setYearsExperience(txt);
              setError('');
            }}
            placeholder="e.g. 5"
            keyboardType="numeric"
            required
            accentColor="#0D9488"
          />

          {/* Specialization Multi-Select Chips */}
          <Text style={counselorStyles.fieldLabel}>{t('auth.specialization', 'Specialization')} *</Text>
          <View style={counselorStyles.chipsGrid}>
            {SPECIALIZATION_TAGS.map((tag) => {
              const isSelected = selectedSpecializations.includes(tag);
              return (
                <TouchableOpacity
                  key={tag}
                  style={[
                    counselorStyles.specChip,
                    isSelected && counselorStyles.specChipActive,
                  ]}
                  onPress={() => toggleSpecialization(tag)}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      counselorStyles.specChipText,
                      isSelected && counselorStyles.specChipTextActive,
                    ]}
                  >
                    {isSelected ? '✓ ' : '+ '}{tag}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TextField
            label={t('auth.languagesSpoken', 'Languages Spoken')}
            value={languagesSpoken}
            onChangeText={(txt) => {
              setLanguagesSpoken(txt);
              setError('');
            }}
            placeholder="e.g. English, Hindi, Marathi"
            required
            accentColor="#0D9488"
          />

          <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
            <TouchableOpacity
              onPress={() => setApplyStep(1)}
              style={counselorStyles.backStepBtn}
            >
              <Text style={counselorStyles.backStepText}>← Back</Text>
            </TouchableOpacity>

            <View style={{ flex: 1 }}>
              <PrimaryButton
                title="Next: Documents →"
                onPress={handleStep2Submit}
                solidColor="#0D9488"
              />
            </View>
          </View>
        </View>
      )}

      {tab === 'signup' && applyStep === 3 && (
        <View style={{ width: '100%' }}>
          <Text style={counselorStyles.stepIndicator}>Step 3 of 3: Document Verification</Text>

          <Text style={counselorStyles.docNotice}>
            {t('auth.uploadDegreeNotice', 'Upload Medical License / Degree Certificate (PDF/JPG/PNG up to 10MB)')}
          </Text>

          {/* Upload Area */}
          {Platform.OS === 'web' ? (
            <label style={{ width: '100%', cursor: 'pointer' }}>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                style={{ display: 'none' }}
                onChange={handleDocumentPick}
              />
              <View style={counselorStyles.dropZone}>
                <Text style={{ fontSize: 32, marginBottom: 8 }}>📎</Text>
                <Text style={counselorStyles.dropZoneTitle}>
                  {uploadedDoc ? uploadedDoc.name : 'Click or Drag & Drop to Upload'}
                </Text>
                <Text style={counselorStyles.dropZoneSub}>
                  {uploadedDoc ? `Size: ${uploadedDoc.size} • Ready` : 'PDF, JPG or PNG up to 10MB'}
                </Text>
              </View>
            </label>
          ) : (
            <TouchableOpacity
              style={counselorStyles.dropZone}
              onPress={handleDocumentPick}
            >
              <Text style={{ fontSize: 32, marginBottom: 8 }}>📎</Text>
              <Text style={counselorStyles.dropZoneTitle}>
                {uploadedDoc ? uploadedDoc.name : 'Select Verification Document'}
              </Text>
              <Text style={counselorStyles.dropZoneSub}>
                {uploadedDoc ? `Size: ${uploadedDoc.size} • Ready` : 'PDF, JPG or PNG up to 10MB'}
              </Text>
            </TouchableOpacity>
          )}

          {uploadedDoc ? (
            <View style={counselorStyles.filePreview}>
              <View style={{ flex: 1 }}>
                <Text style={counselorStyles.fileName} numberOfLines={1}>📄 {uploadedDoc.name}</Text>
                <View style={counselorStyles.progressBar}>
                  <View style={[counselorStyles.progressFill, { width: `${uploadProgress}%` }]} />
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setUploadedDoc(null)}
                style={counselorStyles.removeDocBtn}
              >
                <Text style={{ color: '#EF4444', fontWeight: '800', fontSize: 13 }}>Remove</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Private Storage Note */}
          <View style={counselorStyles.privateNoteBox}>
            <Text style={counselorStyles.privateNoteText}>
              {t('auth.privateStorageNote', '🔒 Secure encrypted document storage. Documents are used solely for professional credential verification.')}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', gap: 12, marginTop: 16 }}>
            <TouchableOpacity
              onPress={() => setApplyStep(2)}
              style={counselorStyles.backStepBtn}
            >
              <Text style={counselorStyles.backStepText}>← Back</Text>
            </TouchableOpacity>

            <View style={{ flex: 1 }}>
              <PrimaryButton
                title={isLoading ? t('common.loading', 'Submitting...') : 'Submit Application →'}
                onPress={handleApplicationSubmit}
                loading={isLoading}
                solidColor="#0D9488"
              />
            </View>
          </View>
        </View>
      )}

      {/* ─────────────────────────────────────────────────────────────
          STATUS VIEWS (Application Received / Rejected / Approved)
      ───────────────────────────────────────────────────────────── */}
      {applyStep === 4 && (
        <View style={counselorStyles.statusCard}>
          {applicationStatus === 'submitted' && (
            <View style={{ alignItems: 'center' }}>
              <View style={[counselorStyles.statusIconCircle, { backgroundColor: '#CCFBF1' }]}>
                <Text style={{ fontSize: 36 }}>🩺</Text>
              </View>
              <Text style={counselorStyles.statusHeading}>
                {t('auth.applicationReceived', 'Application Received 🩺')}
              </Text>
              <Text style={counselorStyles.statusDesc}>
                {t('auth.applicationReceivedDesc', 'We verify every counselor before they can talk to children. You will receive an email once your credentials are reviewed.')}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setTab('login');
                  setApplyStep(1);
                }}
                style={counselorStyles.statusActionBtn}
              >
                <Text style={counselorStyles.statusActionText}>← Return to Login</Text>
              </TouchableOpacity>
            </View>
          )}

          {applicationStatus === 'rejected' && (
            <View style={{ alignItems: 'center' }}>
              <View style={[counselorStyles.statusIconCircle, { backgroundColor: '#FEE2E2' }]}>
                <Text style={{ fontSize: 36 }}>🚫</Text>
              </View>
              <Text style={[counselorStyles.statusHeading, { color: '#B91C1C' }]}>
                {t('auth.applicationRejected', 'Application Rejected by Admin')}
              </Text>
              <Text style={counselorStyles.statusDesc}>
                {rejectionNotice || t('auth.applicationRejectedDesc', 'Admin has rejected your application, so you cannot access the AlphaCare app.')}
              </Text>
              <PrimaryButton
                title={t('auth.reapply', 'Re-apply with Updated Credentials')}
                onPress={() => {
                  setError('');
                  setRejectionNotice('');
                  setTab('signup');
                  setApplyStep(1);
                }}
                solidColor="#0D9488"
                style={{ marginTop: 16 }}
              />
              <TouchableOpacity
                onPress={() => {
                  setError('');
                  setTab('login');
                  setApplyStep(1);
                }}
                style={counselorStyles.statusActionBtn}
              >
                <Text style={counselorStyles.statusActionText}>← Return to Login</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}
    </AuthLayout>
  );
};

// ═════════════════════════════════════════════════════════════════════════
// STYLES
// ═════════════════════════════════════════════════════════════════════════
const parentStyles = StyleSheet.create({
  illustrationCard: {
    width: '100%',
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: '#7C4DFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 3,
  },
  illustrationBg: {
    padding: 24,
    alignItems: 'center',
  },
  illustrationIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
    shadowColor: '#7C4DFF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
  },
  illustrationTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#1E1B4B',
    marginBottom: 6,
    letterSpacing: -0.4,
  },
  illustrationSub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  featureList: {
    width: '100%',
    gap: 8,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  featureCheck: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#8B5CF6',
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
    textAlign: 'center',
    lineHeight: 22,
  },
  featureText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#334155',
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#94A3B8',
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxChecked: {
    backgroundColor: '#7C4DFF',
    borderColor: '#7C4DFF',
  },
  checkMark: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  rememberLabel: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '600',
  },
  forgotText: {
    fontSize: 13,
    color: '#7C4DFF',
    fontWeight: '700',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 18,
    gap: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  dividerText: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '600',
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginVertical: 12,
  },
  termsText: {
    flex: 1,
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 18,
  },
  verifyHeader: {
    alignItems: 'center',
    marginBottom: 16,
  },
  verifyTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#1E1B4B',
  },
  verifySub: {
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
  },
  changeEmailBtn: {
    marginTop: 8,
    padding: 6,
  },
  changeEmailText: {
    fontSize: 12.5,
    color: '#7C4DFF',
    fontWeight: '700',
  },
  successBanner: {
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#F0FDF4',
    borderRadius: 16,
    width: '100%',
    marginVertical: 12,
  },
  successTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#166534',
    marginBottom: 4,
  },
  successSub: {
    fontSize: 13,
    color: '#15803D',
  },
  statusBanner: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 12,
    padding: 10,
    marginBottom: 14,
    width: '100%',
  },
  statusText: {
    fontSize: 12.5,
    color: '#166534',
    fontWeight: '700',
    textAlign: 'center',
  },
});

const counselorStyles = StyleSheet.create({
  stepIndicator: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0D9488',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 8,
  },
  qualChoiceContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  qualChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  qualChipActive: {
    backgroundColor: '#CCFBF1',
    borderColor: '#0D9488',
  },
  qualChipText: {
    fontSize: 12.5,
    color: '#475569',
    fontWeight: '600',
  },
  qualChipTextActive: {
    color: '#0D9488',
    fontWeight: '800',
  },
  chipsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  specChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  specChipActive: {
    backgroundColor: '#0D9488',
    borderColor: '#0D9488',
  },
  specChipText: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '600',
  },
  specChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  backStepBtn: {
    minHeight: 52,
    paddingHorizontal: 18,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    justifyContent: 'center',
    alignItems: 'center',
  },
  backStepText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  docNotice: {
    fontSize: 13,
    color: '#475569',
    marginBottom: 12,
    lineHeight: 18,
  },
  dropZone: {
    width: '100%',
    padding: 24,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#0D9488',
    borderStyle: 'dashed',
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  dropZoneTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F766E',
    textAlign: 'center',
  },
  dropZoneSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 4,
  },
  filePreview: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    gap: 12,
  },
  fileName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 4,
  },
  progressBar: {
    width: '100%',
    height: 4,
    backgroundColor: '#E2E8F0',
    borderRadius: 2,
  },
  progressFill: {
    height: 4,
    backgroundColor: '#0D9488',
    borderRadius: 2,
  },
  removeDocBtn: {
    padding: 6,
  },
  privateNoteBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 8,
  },
  privateNoteText: {
    fontSize: 11.5,
    color: '#64748B',
    lineHeight: 16,
  },
  statusCard: {
    width: '100%',
    paddingVertical: 16,
    alignItems: 'center',
  },
  statusIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  statusHeading: {
    fontSize: 20,
    fontWeight: '900',
    color: '#1E1B4B',
    textAlign: 'center',
    marginBottom: 8,
  },
  statusDesc: {
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
    paddingHorizontal: 12,
  },
  statusActionBtn: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  statusActionText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0D9488',
  },
});
