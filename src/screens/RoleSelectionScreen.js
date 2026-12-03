import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { supabase } from '../services/supabaseClient';
import { ROLE_DASHBOARDS, storeUserRole } from '../services/authGuard';
import { LanguageDropdown } from '../components/LanguageDropdown';

export const RoleSelectionScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [hoveredId, setHoveredId] = useState(null);

  const isDesktop = windowWidth >= 920;

  const handleSelectRole = (role) => {
    // Unconditional dedicated navigation: Each card opens its own screen
    // Child -> ChildLogin, Parent -> ParentAuth, Counselor -> CounselorAuth
    const targetRoute = role.route || (role.id === 'child' ? 'ChildLogin' : role.id === 'parent' ? 'ParentAuth' : 'CounselorAuth');
    navigation.navigate(targetRoute, { role: role.id });
  };

  const roles = [
    {
      id: 'child',
      title: t('auth.childRoleTitle', 'Child'),
      desc: t('auth.childRoleDesc', 'Fun mood check-ins, calming games & AI buddy'),
      avatar: '🧸',
      primaryColor: '#7C4DFF',
      accentColor: '#FFB74D',
      gradientColors: ['#7C4DFF', '#FFB74D'],
      cardBg: '#FFFFFF',
      badgeBg: '#FFF7ED',
      route: 'ChildLogin',
    },
    {
      id: 'parent',
      title: t('auth.parentRoleTitle', 'Parent'),
      desc: t('auth.parentRoleDesc', 'Understand emotional growth, tips & clinical reports'),
      avatar: '👨‍👩‍👧',
      primaryColor: '#7C4DFF',
      accentColor: '#F06292',
      gradientColors: ['#7C4DFF', '#F06292'],
      cardBg: '#FFFFFF',
      badgeBg: '#FDF2F8',
      route: 'ParentAuth',
    },
    {
      id: 'counselor',
      title: t('auth.counselorRoleTitle', 'Counselor'),
      desc: t('auth.counselorRoleDesc', 'Clinical insights, safe chats & student assessments'),
      avatar: '🧑‍⚕️',
      primaryColor: '#0D9488',
      accentColor: '#4FA99A',
      gradientColors: ['#0D9488', '#4FA99A'],
      cardBg: '#FFFFFF',
      badgeBg: '#F0FDF4',
      route: 'CounselorAuth',
    },
  ];

  return (
    <LinearGradient
      colors={['#F8F9FE', '#EDE7F6', '#F3F4F6']}
      style={styles.container}
    >
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { minHeight: Math.max(windowHeight, 680) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.mainWrapper}>
          {/* Top Bar with Language Dropdown */}
          <View style={styles.topBar}>
            <View style={styles.brandRow}>
              <Text style={styles.brandText}>AlphaCare</Text>
            </View>
            <LanguageDropdown variant="pill" />
          </View>

          {/* Heading */}
          <View style={styles.headerSection}>
            <Text style={styles.mainHeading}>
              {t('auth.chooseRole', 'Choose Your Role')}
            </Text>
            <Text style={styles.subHeading}>
              {t('common.tagline', 'Smaller Worries, Brighter Tomorrows')}
            </Text>
          </View>

          {/* Three Equal-Size Cards in One Aligned Row (Stacked on Mobile) */}
          <View style={[styles.cardsContainer, isDesktop ? styles.cardsRow : styles.cardsColumn]}>
            {roles.map((role) => {
              const isHovered = hoveredId === role.id;

              return (
                <TouchableOpacity
                  key={role.id}
                  style={[
                    styles.roleCard,
                    isDesktop && styles.roleCardDesktop,
                    isHovered && styles.roleCardHovered,
                  ]}
                  activeOpacity={0.88}
                  onPress={() => handleSelectRole(role)}
                  {...(Platform.OS === 'web'
                    ? {
                      onMouseEnter: () => setHoveredId(role.id),
                      onMouseLeave: () => setHoveredId(null),
                    }
                    : {})}
                  accessibilityRole="button"
                  accessibilityLabel={`${role.title} Portal`}
                >
                  {/* Color Accent Top Bar */}
                  <LinearGradient
                    colors={role.gradientColors}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.accentTopBar}
                  />

                  {/* Card Content */}
                  <View style={styles.cardBody}>
                    <View style={[styles.iconCircle, { backgroundColor: role.badgeBg }]}>
                      <Text style={styles.avatarEmoji}>{role.avatar}</Text>
                    </View>

                    <Text style={styles.roleTitle}>{role.title}</Text>
                    <Text style={styles.roleDesc} numberOfLines={2}>
                      {role.desc}
                    </Text>

                    {/* Arrow Action Button */}
                    <View style={[styles.arrowBtn, { backgroundColor: role.primaryColor }]}>
                      <Text style={styles.arrowText}>→</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Staff Sign-In: Small text link at bottom (NOT a pill) */}
          <View style={styles.bottomSection}>
            <TouchableOpacity
              style={styles.staffLinkBtn}
              activeOpacity={0.7}
              onPress={() => navigation.navigate('StaffLogin')}
              accessibilityRole="link"
            >
              <Text style={styles.staffLinkText}>
                🔒 {t('auth.adminLogin', 'Staff sign-in')}
              </Text>
            </TouchableOpacity>
          </View>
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
  scrollView: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 20,
  },
  mainWrapper: {
    width: '100%',
    maxWidth: 1060,
    alignItems: 'center',
  },
  topBar: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 28,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#EDE7F6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  brandText: {
    fontSize: 20,
    fontWeight: '900',
    color: '#2E1065',
    letterSpacing: -0.5,
  },
  headerSection: {
    alignItems: 'center',
    marginBottom: 36,
  },
  mainHeading: {
    fontSize: 32,
    fontWeight: '900',
    color: '#1E1B4B',
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  subHeading: {
    fontSize: 15,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    fontWeight: '500',
  },
  cardsContainer: {
    width: '100%',
    justifyContent: 'center',
    alignItems: 'stretch',
    gap: 24,
  },
  cardsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  cardsColumn: {
    flexDirection: 'column',
    maxWidth: 420,
  },
  roleCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    overflow: 'hidden',
    shadowColor: '#7C4DFF',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 3,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  roleCardDesktop: {
    flex: 1,
    minHeight: 280,
  },
  roleCardHovered: {
    transform: [{ translateY: -4 }],
    shadowOpacity: 0.16,
    borderColor: '#DDD6FE',
  },
  accentTopBar: {
    height: 6,
    width: '100%',
  },
  cardBody: {
    padding: 28,
    alignItems: 'center',
    justifyContent: 'space-between',
    flex: 1,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  avatarEmoji: {
    fontSize: 34,
  },
  roleTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 8,
  },
  roleDesc: {
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  arrowBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  arrowText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },
  bottomSection: {
    marginTop: 40,
    alignItems: 'center',
  },
  staffLinkBtn: {
    minHeight: 48,
    paddingVertical: 10,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  staffLinkText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
    textDecorationLine: 'underline',
  },
});
