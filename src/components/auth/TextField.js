import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { THEME } from '../../constants/theme';

export const TextField = ({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  required = false,
  keyboardType = 'default',
  autoCapitalize = 'none',
  autoComplete,
  textContentType,
  name,
  editable = true,
  maxLength,
  onSubmitEditing,
  returnKeyType = 'done',
  accentColor = THEME.colors.roles.parent.primary,
  height = THEME.dimensions.inputHeight,
  helperText,
  onBlur,
  onFocus,
  rightElement,
  testID,
}) => {
  const [isFocused, setIsFocused] = useState(false);

  const handleFocus = (e) => {
    setIsFocused(true);
    if (onFocus) onFocus(e);
  };

  const handleBlur = (e) => {
    setIsFocused(false);
    if (onBlur) onBlur(e);
  };

  const resolvedAutoComplete = autoComplete || (keyboardType === 'email-address' ? 'username' : 'name');
  const resolvedContentType = textContentType || (keyboardType === 'email-address' ? 'username' : 'none');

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
          !editable && styles.inputDisabled,
        ]}
      >
        <TextInput
          style={[styles.input, { height }]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#94A3B8"
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoComplete={resolvedAutoComplete}
          textContentType={resolvedContentType}
          {...(Platform.OS === 'web' && name ? { name } : {})}
          editable={editable}
          maxLength={maxLength}
          onSubmitEditing={onSubmitEditing}
          returnKeyType={returnKeyType}
          onFocus={handleFocus}
          onBlur={handleBlur}
          testID={testID}
        />
        {rightElement ? <View style={styles.rightWrapper}>{rightElement}</View> : null}
      </View>

      {error ? (
        <Text style={styles.errorText}>⚠ {error}</Text>
      ) : helperText ? (
        <Text style={styles.helperText}>{helperText}</Text>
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
    paddingHorizontal: 16,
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
  inputDisabled: {
    backgroundColor: '#F1F5F9',
    opacity: 0.7,
  },
  rightWrapper: {
    marginLeft: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    color: '#DC2626',
    fontSize: 12,
    marginTop: 4,
    fontWeight: '600',
  },
  helperText: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 4,
  },
});

