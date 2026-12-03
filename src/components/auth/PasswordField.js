import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../../constants/theme';
import { validatePasswordPolicy, getPasswordStrengthLabel } from '../../utils/passwordPolicy';

export const PasswordField = ({
  label,
  value,
  onChangeText,
  placeholder = '••••••••',
  error,
  required = true,
  onSubmitEditing,
  returnKeyType = 'done',
  accentColor = THEME.colors.roles.parent.primary,
  height = THEME.dimensions.inputHeight,
  showStrengthMeter = false,
  isNewPassword = false,
  onBlur,
  onFocus,
  testID,
}) => {
  const { t } = useTranslation();
  const [showPassword, setShowPassword] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const policy = validatePasswordPolicy(value);
  const strength = getPasswordStrengthLabel(policy.score);

  return (
    <View style={styles.container}>
      {label ? (
        <View style={styles.labelRow}>
          <Text style={styles.label}>
            {label}
            {required ? <Text style={styles.required}> *</Text> : null}
          </Text>
        </View>
      ) : null}

      <View
        style={[
          styles.inputWrapper,
          { height },
          isFocused && [
            styles.inputFocused,
            {
              borderColor: accentColor,
              shadowColor: accentColor,
              ...(Platform.OS === 'web'
                ? {
                  boxShadow: `0 0 0 3px ${accentColor}22`,
                }
                : {}),
            },
          ],
          error ? styles.inputError : null,
        ]}
      >
        <TextInput
          style={[styles.input, { height }]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#94A3B8"
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoComplete={isNewPassword ? 'new-password' : 'current-password'}
          textContentType={isNewPassword ? 'newPassword' : 'password'}
          onSubmitEditing={onSubmitEditing}
          returnKeyType={returnKeyType}
          onFocus={(e) => {
            setIsFocused(true);
            if (onFocus) onFocus(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            if (onBlur) onBlur(e);
          }}
          testID={testID}
        />

        <TouchableOpacity
          style={styles.eyeButton}
          onPress={() => setShowPassword(!showPassword)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
        >
          <Ionicons
            name={showPassword ? 'eye-off-outline' : 'eye-outline'}
            size={20}
            color="#64748B"
          />
        </TouchableOpacity>
      </View>

      {error ? <Text style={styles.errorText}>⚠ {error}</Text> : null}

      {/* Live Password Strength Meter & Rule Ticks */}
      {showStrengthMeter && value ? (
        <View style={styles.meterContainer}>
          <View style={styles.meterBarRow}>
            <View
              style={[
                styles.meterSegment,
                { backgroundColor: policy.score >= 1 ? strength.color : '#E2E8F0' },
              ]}
            />
            <View
              style={[
                styles.meterSegment,
                { backgroundColor: policy.score >= 2 ? strength.color : '#E2E8F0' },
              ]}
            />
            <View
              style={[
                styles.meterSegment,
                { backgroundColor: policy.score >= 3 ? strength.color : '#E2E8F0' },
              ]}
            />
            <View
              style={[
                styles.meterSegment,
                { backgroundColor: policy.score >= 4 ? strength.color : '#E2E8F0' },
              ]}
            />
          </View>
          <Text style={[styles.meterLabel, { color: strength.color }]}>
            {strength.label}
          </Text>

          {/* Rule checklist */}
          <View style={styles.rulesList}>
            <Text style={[styles.ruleItem, policy.rules.hasMinLength && styles.ruleMet]}>
              {policy.rules.hasMinLength ? '✓' : '○'} At least 10 characters
            </Text>
            <Text style={[styles.ruleItem, (policy.rules.hasUpper && policy.rules.hasLower) && styles.ruleMet]}>
              {(policy.rules.hasUpper && policy.rules.hasLower) ? '✓' : '○'} Upper & lower case letters
            </Text>
            <Text style={[styles.ruleItem, policy.rules.hasDigit && styles.ruleMet]}>
              {policy.rules.hasDigit ? '✓' : '○'} At least one number (0-9)
            </Text>
            <Text style={[styles.ruleItem, policy.rules.notCommon && styles.ruleMet]}>
              {policy.rules.notCommon ? '✓' : '○'} Unique password (not easily guessed)
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    marginBottom: 16,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  label: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#334155',
  },
  required: {
    color: '#EF4444',
  },
  inputWrapper: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: THEME.radii.input,
    paddingLeft: 16,
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
    paddingVertical: 0,
    backgroundColor: 'transparent',
    borderWidth: 0,
    ...Platform.select({
      web: {
        outlineStyle: 'none',
        outlineWidth: 0,
        boxShadow: 'none',
      },
    }),
  },
  inputFocused: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 2,
  },
  inputError: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  eyeButton: {
    minWidth: 48,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  eyeText: {
    fontSize: 18,
  },
  errorText: {
    color: '#DC2626',
    fontSize: 12,
    marginTop: 4,
    fontWeight: '600',
  },
  meterContainer: {
    marginTop: 8,
  },
  meterBarRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 4,
  },
  meterSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  meterLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  rulesList: {
    marginTop: 6,
    gap: 2,
  },
  ruleItem: {
    fontSize: 11.5,
    color: '#94A3B8',
  },
  ruleMet: {
    color: '#10B981',
    fontWeight: '700',
  },
});

