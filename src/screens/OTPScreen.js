import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  useWindowDimensions,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import { LanguageDropdown } from '../components/LanguageDropdown';
import { supabase } from '../services/supabaseClient';
import { storeUserRole } from '../services/authGuard';

export const OTPScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;

  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [isResending, setIsResending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [resendTimer, setResendTimer] = useState(60);
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [isLocked, setIsLocked] = useState(false);

  const email = (route.params?.email || '').trim().toLowerCase();
  const name = route.params?.name || 'Friend';
  const role = route.params?.role || 'parent';
  const otpType = route.params?.type || 'signup'; // 'signup' | 'recovery' | 'magiclink'

  const inputRefs = [useRef(), useRef(), useRef(), useRef(), useRef(), useRef()];

  // Countdown timer for resend
  useEffect(() => {
    if (email) {
      setStatusMsg(`✓ Verification code sent to ${email}.`);
    } else {
      setStatusMsg('An email address is required to receive a verification code.');
    }
    const interval = setInterval(() => {
      setResendTimer((t) => (t > 0 ? t - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [email]);

  const mapOtpError = (err) => {
    const raw = String(err?.message || err || '').toLowerCase();
    if (raw.includes('over_email_send_rate_limit') || raw.includes('rate limit') || raw.includes('too many requests')) {
      return 'Too many code requests. Please wait a few moments before trying again.';
    }
    if (raw.includes('expired') || raw.includes('token has expired')) {
      return 'The verification code has expired. Please tap "Resend code" to get a fresh code.';
    }
    if (raw.includes('invalid') || raw.includes('token is invalid') || raw.includes('incorrect')) {
      return 'Incorrect verification code. Please check your email and try again.';
    }
    return err?.message || 'Unable to verify code. Please try again.';
  };

  const handleVerify = async () => {
    if (isLocked) {
      setError('Too many incorrect attempts. Please request a new code to unlock.');
      return;
    }

    const code = otp.join('').trim();
    if (code.length < 6) {
      setError('Please enter all 6 digits.');
      return;
    }

    setIsVerifying(true);
    setError('');

    try {
      // Supabase Auth verification
      const verifyPayload = {
        email,
        token: code,
        type: otpType === 'recovery' ? 'recovery' : 'signup',
      };

      const { data, error: verifyError } = await supabase.auth.verifyOtp(verifyPayload);

      if (verifyError) {
        const nextAttempts = wrongAttempts + 1;
        setWrongAttempts(nextAttempts);
        if (nextAttempts >= 5) {
          setIsLocked(true);
          throw new Error('Too many incorrect attempts. Please wait and request a new code.');
        }
        throw verifyError;
      }

      // Success! Role and navigation handling
      if (role) {
        await storeUserRole(role);
      }

      if (role === 'counselor') {
        navigation.replace('CounselorAuth', {
          email,
          statusMessage: 'Your email has been verified. Your application is awaiting administrator approval.',
        });
      } else if (role === 'parent') {
        navigation.replace('ParentDashboard', { email, name });
      } else if (role === 'child') {
        navigation.replace('ChildDashboard', { email, childName: name });
      } else {
        navigation.replace('RoleSelection');
      }
    } catch (verifyErr) {
      setError(mapOtpError(verifyErr));
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async () => {
    if (resendTimer > 0 || isResending) return;
    setIsResending(true);
    setOtp(['', '', '', '', '', '']);
    setError('');
    setStatusMsg('');

    try {
      if (otpType === 'recovery') {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email);
        if (resetErr) throw resetErr;
      } else {
        const { error: resendErr } = await supabase.auth.resend({
          type: otpType === 'signup' ? 'signup' : 'signup',
          email,
        });
        if (resendErr) throw resendErr;
      }

      setWrongAttempts(0);
      setIsLocked(false);
      setResendTimer(60);
      setStatusMsg(`✓ A fresh 6-digit verification code has been sent to ${email}.`);
    } catch (resendError) {
      setError(mapOtpError(resendError));
    } finally {
      setIsResending(false);
    }
  };

  const handleOtpChange = (text, index) => {
    setError('');
    const newOtp = [...otp];
    newOtp[index] = text.replace(/[^0-9]/g, '');
    setOtp(newOtp);

    if (text && index < 5) {
      inputRefs[index + 1].current.focus();
    }
  };

  const handleKeyPress = (e, index) => {
    if (e.nativeEvent.key === 'Backspace' && !otp[index] && index > 0) {
      inputRefs[index - 1].current.focus();
    }
  };

  return (
    <View style={styles.screenRoot}>
      <LinearGradient
        colors={['#F5F3FF', '#EDE9FE', '#F3F4F6']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <ScrollView
        style={styles.scrollOuter}
        contentContainerStyle={styles.scrollCenter}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ width: '100%', maxWidth: 480, alignItems: 'flex-end', marginBottom: 10 }}>
          <LanguageDropdown variant="compact" />
        </View>
        <View style={[styles.cardWrapper, isDesktop && styles.cardWrapperDesktop]}>
          <View style={styles.iconWrap}>
            <Text style={styles.iconEmoji}>📬</Text>
          </View>

          <Text style={styles.title}>{t('auth.checkYourEmail', 'Check Your Email')}</Text>
          <Text style={styles.subtitle}>
            Enter the 6-digit verification code sent to{'\n'}
            <Text style={styles.emailHighlight}>{email || phone || 'your contact'}</Text>
          </Text>

          {statusMsg ? (
            <View style={styles.statusBanner}>
              <Text style={styles.statusText}>{statusMsg}</Text>
            </View>
          ) : null}

          {/* 6-Digit PIN Boxes */}
          <View style={styles.otpBoxesRow}>
            {otp.map((digit, index) => (
              <TextInput
                key={index}
                ref={inputRefs[index]}
                style={[
                  styles.digitBox,
                  digit ? styles.digitBoxFilled : null,
                  error ? styles.digitBoxError : null,
                ]}
                value={digit}
                onChangeText={(text) => handleOtpChange(text, index)}
                onKeyPress={(e) => handleKeyPress(e, index)}
                keyboardType="numeric"
                maxLength={1}
                selectTextOnFocus
              />
            ))}
          </View>

          {error ? <Text style={styles.errorText}>⚠ {error}</Text> : null}

          <TouchableOpacity
            style={styles.verifyButton}
            onPress={handleVerify}
            disabled={isVerifying}
            activeOpacity={0.88}
          >
            <LinearGradient
              colors={['#7C3AED', '#6D28D9', '#4F46E5']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.btnGradient}
            >
              <Text style={styles.verifyButtonText}>
                {isVerifying ? t('common.loading', 'Verifying...') : `${t('common.submit', 'Verify & Proceed')} →`}
              </Text>
            </LinearGradient>
          </TouchableOpacity>

          <View style={styles.resendBlock}>
            <Text style={styles.resendHint}>{t('auth.didntGetEmail', "Didn't receive the email? Check your spam folder or ")}</Text>
            <TouchableOpacity
              onPress={handleResend}
              disabled={resendTimer > 0 || isResending}
            >
              {isResending ? (
                <ActivityIndicator size="small" color="#7C3AED" />
              ) : (
                <Text
                  style={[
                    styles.resendLink,
                    resendTimer > 0 && styles.resendLinkDisabled,
                  ]}
                >
                  {resendTimer > 0 ? `${t('auth.resendOtp', 'Resend code')} (${resendTimer}s)` : t('auth.resendOtp', 'Resend code')}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  screenRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#F5F3FF',
  },
  scrollOuter: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  scrollCenter: {
    flexGrow: 1,
    paddingVertical: 40,
    paddingHorizontal: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardWrapper: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#FFFFFF',
    borderRadius: 30,
    padding: 36,
    alignItems: 'center',
    shadowColor: '#2D1B69',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.08,
    shadowRadius: 28,
    elevation: 4,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  cardWrapperDesktop: {
    padding: 44,
  },
  iconWrap: {
    width: 68,
    height: 68,
    borderRadius: 24,
    backgroundColor: '#FAF5FF',
    borderWidth: 2,
    borderColor: '#DDD6FE',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 14,
  },
  iconEmoji: {
    fontSize: 34,
  },
  title: {
    fontSize: 26,
    fontWeight: '900',
    color: '#0F172A',
    marginBottom: 8,
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  emailHighlight: {
    fontWeight: '800',
    color: '#6D28D9',
  },
  statusBanner: {
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 20,
    width: '100%',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#065F46',
    textAlign: 'center',
  },
  otpBoxesRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 20,
    width: '100%',
  },
  digitBox: {
    width: 48,
    height: 58,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '900',
    color: '#0F172A',
    outlineStyle: 'none',
  },
  digitBoxFilled: {
    borderColor: '#7C3AED',
    backgroundColor: '#FAF5FF',
  },
  digitBoxError: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  errorText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 16,
    textAlign: 'center',
  },
  verifyButton: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 6,
    marginBottom: 20,
  },
  btnGradient: {
    height: 52,
    justifyContent: 'center',
    alignItems: 'center',
  },
  verifyButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
  },
  resendBlock: {
    flexDirection: 'column',
    alignItems: 'center',
    gap: 4,
  },
  resendHint: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
  },
  resendLink: {
    fontSize: 13,
    fontWeight: '800',
    color: '#7C3AED',
  },
  resendLinkDisabled: {
    color: '#94A3B8',
  },
});