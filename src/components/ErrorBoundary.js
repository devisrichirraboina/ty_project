import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, Platform } from 'react-native';
import i18n from '../services/i18n';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.warn('[ErrorBoundary] Caught render error:', error?.message || error, errorInfo?.componentStack);
  }

  handleGoBack = () => {
    this.setState({ hasError: false, error: null });
    const { navigation } = this.props;
    if (navigation && typeof navigation.canGoBack === 'function' && navigation.canGoBack()) {
      navigation.goBack();
    } else if (navigation && typeof navigation.navigate === 'function') {
      navigation.navigate('ChildDashboard');
    } else if (Platform.OS === 'web' && typeof window !== 'undefined' && window.history) {
      window.history.back();
    }
  };

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <SafeAreaView style={styles.container}>
          <View style={styles.card}>
            <View style={styles.iconCircle}>
              <Text style={styles.iconText}>💜</Text>
            </View>
            <Text style={styles.title}>{i18n.t('common.somethingWentWrong', { defaultValue: 'Something went wrong' })}</Text>
            <Text style={styles.subtitle}>
              {i18n.t('common.errorSub', { defaultValue: 'We ran into a little hiccup loading this screen, but your account and data are completely safe.' })}
            </Text>

            <TouchableOpacity
              style={styles.primaryButton}
              onPress={this.handleGoBack}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Tap to go back"
            >
              <Text style={styles.primaryButtonText}>← {i18n.t('common.back', { defaultValue: 'Tap to go back' })}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={this.handleReset}
              activeOpacity={0.7}
            >
              <Text style={styles.secondaryButtonText}>{i18n.t('common.tryAgain', { defaultValue: 'Try again' })}</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      );
    }

    return this.props.children;
  }
}

/**
 * Higher-Order Component to wrap any Screen with ErrorBoundary
 */
export const withErrorBoundary = (Component, screenName) => {
  const WrappedScreen = (props) => (
    <ErrorBoundary navigation={props.navigation}>
      <Component {...props} />
    </ErrorBoundary>
  );
  WrappedScreen.displayName = `WithErrorBoundary(${screenName || Component.displayName || Component.name || 'Screen'})`;
  return WrappedScreen;
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    maxWidth: 440,
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 4,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#F5F3FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  iconText: {
    fontSize: 30,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#1E293B',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  primaryButton: {
    width: '100%',
    minHeight: 48,
    backgroundColor: '#7C3AED',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryButton: {
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  secondaryButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#7C3AED',
  },
});

