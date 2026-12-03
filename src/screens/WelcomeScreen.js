import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { LanguageDropdown } from '../components/LanguageDropdown';
import { COLORS } from '../constants/colors';

export const WelcomeScreen = ({ navigation }) => {
  const { t } = useTranslation();

  return (
    <LinearGradient
      colors={['#F5F3FF', '#EDE9FE', '#F3F4F6']}
      style={styles.container}
    >
      <ScrollView
        style={styles.scrollOuter}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={true}
      >
        <View style={{ width: '100%', maxWidth: 600, alignItems: 'flex-end', marginBottom: 12 }}>
          <LanguageDropdown variant="compact" />
        </View>

        <View style={styles.card}>
          <View style={styles.pillBadge}>
            <Text style={styles.pillBadgeText}>💜 {t('auth.welcomeSafeSpace', 'Your safe space')}</Text>
          </View>

          <Text style={styles.mainHeading}>
            {t('common.welcome', 'Welcome to')} <Text style={styles.brandAccent}>{t('common.appName', 'AlphaCare')}</Text>
          </Text>
          <Text style={styles.subHeading}>
            {t('common.tagline', 'A friendly companion designed to help children understand feelings and manage stress.')}
          </Text>

          <View style={styles.heroBox}>
            <Text style={styles.heroEmoji}>🧸</Text>
            <View style={styles.heroTextWrap}>
              <Text style={styles.heroTitle}>{t('auth.youAreNeverAlone', "You're never alone.")}</Text>
              <Text style={styles.heroSub}>
                {t('dashboard.counselorFallbackDesc', 'Share how you feel, explore your emotions, and discover little ways to take care of yourself.')}
              </Text>
            </View>
          </View>

          <View style={styles.featureGrid}>
            <View style={styles.featureItem}>
              <Text style={styles.featureIcon}>🧠</Text>
              <Text style={styles.featureLabel}>{t('auth.understandFeelings', 'Understand Feelings')}</Text>
            </View>
            <View style={styles.featureItem}>
              <Text style={styles.featureIcon}>🌱</Text>
              <Text style={styles.featureLabel}>{t('auth.buildWellness', 'Build Wellness')}</Text>
            </View>
            <View style={styles.featureItem}>
              <Text style={styles.featureIcon}>🤖</Text>
              <Text style={styles.featureLabel}>{t('auth.aiSupport', 'AI Support')}</Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() => navigation.navigate('RoleSelection')}
            activeOpacity={0.88}
          >
            <Text style={styles.primaryButtonText}>{t('common.getStarted', 'Get Started')} →</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  scrollOuter: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 24,
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  card: {
    width: '100%',
    maxWidth: 580,
    backgroundColor: '#FFFFFF',
    padding: 38,
    borderRadius: 32,
    alignItems: 'center',
    shadowColor: '#2D1B69',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.08,
    shadowRadius: 28,
    elevation: 4,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  pillBadge: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  pillBadgeText: {
    color: '#7C3AED',
    fontWeight: '800',
    fontSize: 13,
  },
  mainHeading: {
    fontSize: 32,
    fontWeight: '900',
    color: '#1E1B4B',
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  brandAccent: {
    color: '#7C3AED',
  },
  subHeading: {
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 24,
    lineHeight: 20,
    maxWidth: 440,
  },
  heroBox: {
    flexDirection: 'row',
    backgroundColor: '#FAF5FF',
    padding: 20,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    alignItems: 'center',
    marginBottom: 18,
    width: '100%',
  },
  heroEmoji: {
    fontSize: 44,
    marginRight: 16,
  },
  heroTextWrap: {
    flex: 1,
  },
  heroTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1E1B4B',
  },
  heroSub: {
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 4,
    lineHeight: 18,
  },
  featureGrid: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    marginBottom: 28,
  },
  featureItem: {
    flex: 1,
    backgroundColor: '#FAF5FF',
    padding: 16,
    borderRadius: 20,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
  },
  featureIcon: {
    fontSize: 26,
    marginBottom: 8,
  },
  featureLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#334155',
    textAlign: 'center',
  },
  primaryButton: {
    backgroundColor: '#7C3AED',
    width: '100%',
    paddingVertical: 16,
    borderRadius: 18,
    alignItems: 'center',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 6,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
});
