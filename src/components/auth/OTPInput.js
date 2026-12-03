import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useTranslation } from 'react-i18next';

export const OTPInput = ({
  value,
  onChange,
  onComplete,
  onResend,
  isResending = false,
  error,
  resendSeconds = 60,
  accentColor = '#7C4DFF',
}) => {
  const { t } = useTranslation();
  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [timer, setTimer] = useState(resendSeconds);
  const inputRefs = [useRef(), useRef(), useRef(), useRef(), useRef(), useRef()];

  // Sync internal digits if value is passed from parent
  useEffect(() => {
    if (typeof value === 'string') {
      const valArr = value.slice(0, 6).split('');
      const newD = ['', '', '', '', '', ''];
      valArr.forEach((c, i) => { newD[i] = c; });
      setDigits(newD);
    }
  }, [value]);

  useEffect(() => {
    const interval = setInterval(() => {
      setTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleChange = (text, index) => {
    const clean = text.replace(/[^0-9]/g, '');

    // Handle multi-character paste (e.g. user pasted 6-digit code)
    if (clean.length > 1) {
      const pasted = clean.slice(0, 6).split('');
      const newDigits = [...digits];
      pasted.forEach((d, idx) => {
        newDigits[idx] = d;
      });
      setDigits(newDigits);
      const codeStr = newDigits.join('');
      if (onChange) onChange(codeStr);
      if (pasted.length === 6 && onComplete) {
        onComplete(codeStr);
      }
      return;
    }

    const newDigits = [...digits];
    newDigits[index] = clean;
    setDigits(newDigits);
    const codeStr = newDigits.join('');
    if (onChange) onChange(codeStr);

    // Auto-advance
    if (clean && index < 5) {
      inputRefs[index + 1]?.current?.focus();
    }

    // Auto-submit when all 6 filled
    if (clean && index === 5) {
      if (codeStr.length === 6 && onComplete) {
        onComplete(codeStr);
      }
    }
  };

  const handleKeyPress = (e, index) => {
    if (e.nativeEvent.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs[index - 1]?.current?.focus();
    }
  };

  const handleResendClick = async () => {
    if (timer > 0 || isResending) return;
    setDigits(['', '', '', '', '', '']);
    setTimer(resendSeconds);
    if (onResend) await onResend();
    inputRefs[0]?.current?.focus();
  };

  return (
    <View style={styles.container}>
      <View style={styles.boxesRow}>
        {digits.map((digit, idx) => (
          <TextInput
            key={idx}
            ref={inputRefs[idx]}
            style={[
              styles.box,
              digit ? [styles.boxFilled, { borderColor: accentColor }] : null,
              error ? styles.boxError : null,
            ]}
            value={digit}
            onChangeText={(txt) => handleChange(txt, idx)}
            onKeyPress={(e) => handleKeyPress(e, idx)}
            keyboardType="numeric"
            maxLength={6} // allow paste
            selectTextOnFocus
            accessibilityLabel={`Digit ${idx + 1}`}
          />
        ))}
      </View>

      {error ? <Text style={styles.errorText}>⚠ {error}</Text> : null}

      {/* Resend Block with 60s countdown */}
      <View style={styles.resendRow}>
        <Text style={styles.resendHint}>{t('auth.didntGetEmail', "Didn't receive the email? Check spam or ")}</Text>
        <TouchableOpacity
          onPress={handleResendClick}
          disabled={timer > 0 || isResending}
          style={styles.resendTouch}
          accessibilityRole="button"
        >
          {isResending ? (
            <ActivityIndicator size="small" color={accentColor} />
          ) : (
            <Text
              style={[
                styles.resendText,
                { color: accentColor },
                timer > 0 && styles.resendDisabled,
              ]}
            >
              {timer > 0
                ? `${t('auth.resendOtp', 'Resend code')} (${timer}s)`
                : t('auth.resendOtp', 'Resend code')}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    marginVertical: 12,
  },
  boxesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 360,
    gap: 8,
  },
  box: {
    flex: 1,
    height: 52,
    minWidth: 44,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '800',
    color: '#1E293B',
  },
  boxFilled: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    shadowColor: '#7C4DFF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  boxError: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  errorText: {
    color: '#DC2626',
    fontSize: 12,
    marginTop: 8,
    fontWeight: '600',
  },
  resendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    marginTop: 18,
  },
  resendHint: {
    fontSize: 13,
    color: '#64748B',
  },
  resendTouch: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  resendText: {
    fontSize: 13,
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
  resendDisabled: {
    color: '#94A3B8',
    textDecorationLine: 'none',
    fontWeight: '600',
  },
});

