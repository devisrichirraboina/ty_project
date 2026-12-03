import React, { useRef } from 'react';
import {
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Animated,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

export const PrimaryButton = ({
  title,
  onPress,
  loading = false,
  disabled = false,
  gradientColors = ['#7C4DFF', '#651FFF'],
  solidColor,
  textColor = '#FFFFFF',
  style,
  testID,
}) => {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scaleAnim, {
      toValue: 0.98,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scaleAnim, {
      toValue: 1,
      friction: 4,
      tension: 40,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  };

  const isBtnDisabled = disabled || loading;

  const content = (
    <Animated.View style={[{ transform: [{ scale: scaleAnim }], width: '100%' }]}>
      {solidColor ? (
        <TouchableOpacity
          onPress={onPress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          disabled={isBtnDisabled}
          activeOpacity={0.85}
          style={[
            styles.buttonBase,
            { backgroundColor: solidColor },
            isBtnDisabled && styles.disabled,
            style,
          ]}
          accessibilityRole="button"
          testID={testID}
        >
          {loading ? (
            <ActivityIndicator color={textColor} size="small" />
          ) : (
            <Text style={[styles.title, { color: textColor }]}>{title}</Text>
          )}
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          onPress={onPress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          disabled={isBtnDisabled}
          activeOpacity={0.85}
          style={[styles.touchWrapper, isBtnDisabled && styles.disabled, style]}
          accessibilityRole="button"
          testID={testID}
        >
          <LinearGradient
            colors={gradientColors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.buttonBase}
          >
            {loading ? (
              <ActivityIndicator color={textColor} size="small" />
            ) : (
              <Text style={[styles.title, { color: textColor }]}>{title}</Text>
            )}
          </LinearGradient>
        </TouchableOpacity>
      )}
    </Animated.View>
  );

  return content;
};

const styles = StyleSheet.create({
  touchWrapper: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
  },
  buttonBase: {
    width: '100%',
    height: 52,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#7C4DFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  title: {
    fontSize: 15.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  disabled: {
    opacity: 0.65,
  },
});

