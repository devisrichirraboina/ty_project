import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  Animated,
  useWindowDimensions,
  Modal,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../services/supabaseClient';
import { clearUserAuthSession } from '../services/authGuard';
import { AppIcon } from './icons/AppIcon';
import { LanguageDropdown } from './LanguageDropdown';

const isPlaceholderChildName = (val) => {
  if (!val || typeof val !== 'string') return true;
  const n = val.trim().toLowerCase();
  return (
    !n ||
    n === 'friend' ||
    n === 'student' ||
    n === 'child' ||
    n === 'user' ||
    n.includes('veda') ||
    n.includes('siddi')
  );
};

const readStorageItem = async (key) => {
  try {
    let val = await AsyncStorage.getItem(key);
    if (!val && Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      val = window.localStorage.getItem(key);
    }
    return val;
  } catch (e) {
    return null;
  }
};

const decodeJwtPayload = (token) => {
  try {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    if (typeof atob === 'function') {
      const jsonStr = decodeURIComponent(
        atob(base64)
          .split('')
          .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join('')
      );
      return JSON.parse(jsonStr);
    }
  } catch (e) { }
  return null;
};

export const ChildSidebar = ({
  activeTab = 'Home',
  navigation,
  userName = 'Friend',
  onTabPress,
  screenKey = 'dashboard', // 'dashboard' | 'questionnaire' | 'face_scan' | 'stress_busters'
  initialCollapsed = false,
  isMobileDrawerOpen = false,
  onCloseMobileDrawer,
}) => {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;

  // Screen-specific default collapsed state: focus screens start collapsed
  const isFocusScreen =
    screenKey === 'questionnaire' ||
    screenKey === 'face_scan' ||
    screenKey === 'stress_busters';

  const defaultCollapsed = isFocusScreen ? true : initialCollapsed;
  const [isCollapsed, setIsCollapsed] = useState(defaultCollapsed);

  // Animated width for desktop smooth transition (200ms)
  const widthAnim = useRef(new Animated.Value(defaultCollapsed ? 72 : 240)).current;

  // Drawer slide animation for mobile
  const slideAnim = useRef(new Animated.Value(-280)).current;

  // Load remembered choice per screen from AsyncStorage
  useEffect(() => {
    (async () => {
      try {
        const savedChoice = await AsyncStorage.getItem(`@alphacare_sidebar_collapsed_${screenKey}`);
        if (savedChoice !== null) {
          const parsed = JSON.parse(savedChoice);
          setIsCollapsed(parsed);
          widthAnim.setValue(parsed ? 72 : 240);
        } else {
          setIsCollapsed(defaultCollapsed);
          widthAnim.setValue(defaultCollapsed ? 72 : 240);
        }
      } catch (e) { }
    })();
  }, [screenKey]);

  // Mobile drawer slide animation
  useEffect(() => {
    if (!isDesktop) {
      Animated.timing(slideAnim, {
        toValue: isMobileDrawerOpen ? 0 : -280,
        duration: 200,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    }
  }, [isMobileDrawerOpen, isDesktop]);

  const toggleCollapse = async () => {
    const nextState = !isCollapsed;
    setIsCollapsed(nextState);

    Animated.timing(widthAnim, {
      toValue: nextState ? 72 : 240,
      duration: 200,
      useNativeDriver: false,
    }).start();

    try {
      await AsyncStorage.setItem(
        `@alphacare_sidebar_collapsed_${screenKey}`,
        JSON.stringify(nextState)
      );
    } catch (e) { }
  };

  const [storedChildName, setStoredChildName] = useState('');

  useEffect(() => {
    let isMounted = true;
    if (!isPlaceholderChildName(userName)) {
      setStoredChildName(userName.trim());
      return () => { isMounted = false; };
    }

    (async () => {
      try {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
          const tabChildName = window.sessionStorage.getItem('@alphacare_tab_child_name');
          if (!isPlaceholderChildName(tabChildName)) {
            if (isMounted) setStoredChildName(tabChildName.trim());
            return;
          }
        }

        // 1. Verified child JWT token is the highest-priority source of truth
        const sessionChildTok = (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage)
          ? window.sessionStorage.getItem('@alphacare_tab_auth_token_child')
          : null;
        const localToken = sessionChildTok || (await readStorageItem('@alphacare_auth_token_child')) || (await readStorageItem('@alphacare_auth_token'));
        const payload = localToken ? decodeJwtPayload(localToken) : null;
        if (payload?.role && String(payload.role).toLowerCase() === 'child') {
          let scopedNick = null;
          if (payload.sub) {
            scopedNick = await readStorageItem(`@alphacare_child_nickname_${payload.sub}`);
          }
          const tokenName = scopedNick || payload.name || payload.username;
          if (!isPlaceholderChildName(tokenName)) {
            if (isMounted) setStoredChildName(String(tokenName).trim());
            return;
          }
        }

        const activeEmail = await readStorageItem('@alphacare_active_user_email');
        const profileRaw = await readStorageItem('@alphacare_child_profile_settings');
        if (profileRaw) {
          try {
            const parsed = JSON.parse(profileRaw);
            const emailMatches = !activeEmail || !parsed.email || parsed.email.toLowerCase() === activeEmail.toLowerCase();
            if (emailMatches && !isPlaceholderChildName(parsed.name)) {
              if (isMounted) setStoredChildName(parsed.name.trim());
              return;
            }
          } catch (e) { }
        }

        const activeName = await readStorageItem('@alphacare_active_user_name');
        if (!isPlaceholderChildName(activeName)) {
          if (isMounted) setStoredChildName(activeName.trim());
          return;
        }

        if (!localToken) {
          const { data } = await supabase.auth.getUser().catch(() => ({ data: null }));
          const user = data?.user;
          const userRole = (user?.app_metadata?.role || user?.user_metadata?.role || '').toLowerCase();
          if (user && userRole !== 'counselor' && userRole !== 'parent' && userRole !== 'admin') {
            const meta = user.user_metadata || {};
            const sbName = meta.nickname || meta.name || meta.full_name || meta.username || user.email?.split('@')[0];
            if (!isPlaceholderChildName(sbName)) {
              if (isMounted) setStoredChildName(String(sbName).trim());
              return;
            }
          }
        }

        if (activeEmail && activeEmail.includes('@')) {
          const prefix = activeEmail.split('@')[0];
          if (!isPlaceholderChildName(prefix)) {
            if (isMounted) setStoredChildName(prefix);
          }
        }
      } catch (e) { }
    })();

    return () => { isMounted = false; };
  }, [userName]);

  // Never allow counselor names or generic placeholders to hide the user's real name/nickname
  const safeUserName = !isPlaceholderChildName(userName)
    ? userName.trim()
    : (!isPlaceholderChildName(storedChildName) ? storedChildName.trim() : undefined);

  useEffect(() => {
    if (safeUserName && Platform.OS === 'web' && typeof window !== 'undefined') {
      window.__ALPHACARE_ACTIVE_PORTAL_USER__ = { role: 'child', name: safeUserName };
      try {
        if (window.sessionStorage) {
          window.sessionStorage.setItem('@alphacare_tab_child_name', safeUserName);
        }
        window.dispatchEvent(new CustomEvent('alphacare_active_user_changed', { detail: { role: 'child', name: safeUserName } }));
      } catch (e) {}
    }
  }, [safeUserName]);

  const sidebarItems = [
    { iconName: 'home', key: 'home', label: t('common.home', 'Home'), route: 'ChildDashboard' },
    { iconName: 'check-in', key: 'checkin', label: t('common.checkin', 'Wellness Check-in'), route: 'Questionnaire' },
    { iconName: 'camera', key: 'faceScan', label: t('common.faceScan', 'Face Emotion Scan'), route: 'FacialEmotion' },
    { iconName: 'chat', key: 'counselorChat', label: t('common.counselorChat', 'Counselor Chat'), route: 'CounselorChat' },
    { iconName: 'journal', key: 'journal', label: t('common.journal', 'My Journal'), route: 'Journal' },
    { iconName: 'games', key: 'stressBusters', label: t('common.stressBusters', 'Stress Busters'), route: 'StressBusters' },
    { iconName: 'bot', key: 'aiAssistant', label: t('common.aiAssistant', 'AI Assistant'), route: 'Chatbot' },
    { iconName: 'progress', key: 'progress', label: t('common.progress', 'Wellness Progress'), action: 'open_progress' },
    { iconName: 'reports', key: 'reports', label: t('common.reports', 'Wellness Reports'), action: 'open_reports' },
  ];

  const handlePress = async (item) => {
    if (!isDesktop && onCloseMobileDrawer) {
      onCloseMobileDrawer();
    }

    if (onTabPress) {
      const handled = onTabPress(item);
      if (handled) return;
    }

    if (item.key === 'logout' || item.label === 'Log Out' || item.route === 'Login') {
      try {
        await clearUserAuthSession(navigation);
      } catch (err) {
        console.log('Logout error:', err);
      }
      return;
    }

    if (!navigation) return;

    if (item.key === 'home' || item.route === 'ChildDashboard') {
      navigation.navigate('ChildDashboard', { initialTab: 'Home', childName: safeUserName });
      return;
    }

    if (item.action === 'open_privacy' || item.key === 'profilePrivacy') {
      navigation.navigate('ChildDashboard', { initialTab: 'Profile & Privacy', childName: safeUserName });
      return;
    }

    if (item.action === 'open_reports') {
      navigation.navigate('ChildDashboard', { openAction: 'report', childName: safeUserName });
      return;
    }

    if (item.action === 'open_progress') {
      navigation.navigate('ChildDashboard', { openAction: 'progress', childName: safeUserName });
      return;
    }

    if (item.action === 'open_notifications') {
      navigation.navigate('ChildDashboard', { openAction: 'notifications', childName: safeUserName });
      return;
    }

    if (item.route === 'CounselorChat') {
      navigation.navigate('CounselorChat', { childName: safeUserName, currentRole: 'child' });
      return;
    }

    if (item.route) {
      navigation.navigate(item.route, { childName: safeUserName });
    }
  };

  const renderContent = () => (
    <View style={styles.sidebarInner}>
      {/* HEADER ROW WITH LOGO AND COLLAPSE CHEVRON TOGGLE */}
      <View style={[styles.headerRow, isCollapsed && styles.headerRowCollapsed]}>
        <TouchableOpacity
          style={styles.logoTouch}
          onPress={() =>
            navigation &&
            navigation.navigate('ChildDashboard', { initialTab: 'Home', childName: safeUserName })
          }
          activeOpacity={0.8}
        >
          <View style={styles.logoIconCircle}>
            <AppIcon name="heart" size={20} color="#7C3AED" fill="#8B5CF6" strokeWidth={1.5} />
          </View>
          {!isCollapsed && (
            <View style={{ flex: 1 }}>
              <Text style={styles.logoText}>{t('common.appName', 'AlphaCare')}</Text>
              <Text style={styles.logoSubtext} numberOfLines={1}>
                {t('common.tagline', 'Smaller Worries, Brighter Tomorrows')}
              </Text>
            </View>
          )}
        </TouchableOpacity>

        {/* CHEVRON TOGGLE BUTTON AT EDGE (DESKTOP) */}
        {isDesktop && (
          <TouchableOpacity
            style={[styles.toggleBtn, isCollapsed && styles.toggleBtnCollapsed]}
            onPress={toggleCollapse}
            activeOpacity={0.7}
            accessibilityLabel={
              isCollapsed ? t('common.expandMenu', 'Expand sidebar') : t('common.collapseMenu', 'Collapse sidebar')
            }
          >
            <Text style={styles.toggleBtnText}>{isCollapsed ? '›' : '‹'}</Text>
          </TouchableOpacity>
        )}

        {/* MOBILE CLOSE BUTTON (DRAWER) */}
        {!isDesktop && (
          <TouchableOpacity
            style={styles.mobileCloseBtn}
            onPress={onCloseMobileDrawer}
            activeOpacity={0.7}
          >
            <Text style={styles.mobileCloseBtnText}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* NAVIGATION ITEMS */}
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={true}
        contentContainerStyle={[styles.navContainer, isCollapsed && styles.navContainerCollapsed]}
      >
        {sidebarItems.map((item) => {
          const isActive =
            activeTab === item.label ||
            activeTab === item.key ||
            (activeTab === 'FacialEmotion' && item.route === 'FacialEmotion') ||
            (activeTab === 'Journal' && item.route === 'Journal') ||
            (activeTab === 'Chatbot' && item.route === 'Chatbot') ||
            (activeTab === 'StressBusters' && item.route === 'StressBusters') ||
            (activeTab === 'Questionnaire' && item.route === 'Questionnaire') ||
            (activeTab === 'CounselorChat' && item.route === 'CounselorChat');

          return (
            <TouchableOpacity
              key={item.key || item.label}
              style={[
                styles.navItem,
                isCollapsed && styles.navItemCollapsed,
                isActive && styles.navItemActive,
              ]}
              onPress={() => handlePress(item)}
              activeOpacity={0.8}
              // HTML title tooltip for desktop web browsers on hover
              {...(Platform.OS === 'web' ? { title: item.label } : {})}
            >
              <View
                style={[
                  styles.navIconBox,
                  isCollapsed && styles.navIconBoxCollapsed,
                  isActive && styles.navIconBoxActive,
                ]}
              >
                <AppIcon
                  name={item.iconName}
                  size={19}
                  color={isActive ? '#7C3AED' : '#64748B'}
                  strokeWidth={isActive ? 2.4 : 1.8}
                />
              </View>

              {!isCollapsed && (
                <Text
                  style={[styles.navText, isActive && styles.navTextActive]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* SIDEBAR BOTTOM: COMPACT USER FOOTER */}
      <View style={[styles.sidebarBottom, isCollapsed && styles.sidebarBottomCollapsed]}>
        {!isDesktop && (
          <View style={{ marginBottom: 8 }}>
            <LanguageDropdown variant="compact" />
          </View>
        )}
        {!isCollapsed ? (
          <View style={styles.profileCard}>
            <View style={styles.profileCardTop}>
              <TouchableOpacity
                style={styles.profileFooterTouch}
                onPress={() => handlePress({ label: 'Profile & Privacy', action: 'open_privacy' })}
                activeOpacity={0.75}
              >
                <View style={styles.profileAvatarCircle}>
                  <Text style={styles.profileAvatarText}>
                    {safeUserName ? safeUserName.charAt(0).toUpperCase() : 'S'}
                  </Text>
                </View>
                <View style={styles.profileInfoCol}>
                  <Text style={styles.profileNameText} numberOfLines={1}>
                    {safeUserName || 'Student'}
                  </Text>
                  <Text style={styles.profileRoleText} numberOfLines={1}>
                    {t('common.profilePrivacy', 'Profile & Privacy')}
                  </Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.footerLogoutBtn}
                onPress={() => handlePress({ key: 'logout', label: 'Log Out', route: 'Login' })}
                activeOpacity={0.75}
                accessibilityLabel={t('common.logout', 'Log Out')}
                {...(Platform.OS === 'web' ? { title: t('common.logout', 'Log Out') } : {})}
              >
                <AppIcon name="logout" size={16} color="#E11D48" strokeWidth={2} />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <TouchableOpacity
            style={styles.profileAvatarCircleCollapsed}
            onPress={toggleCollapse}
            activeOpacity={0.8}
            {...(Platform.OS === 'web' ? { title: `${safeUserName || 'Student'} (Click to expand)` } : {})}
          >
            <Text style={styles.profileAvatarText}>
              {safeUserName ? safeUserName.charAt(0).toUpperCase() : 'S'}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  // DESKTOP: In-flow Animated Sidebar
  if (isDesktop) {
    return (
      <Animated.View style={[styles.desktopSidebar, { width: widthAnim }]}>
        {renderContent()}
      </Animated.View>
    );
  }

  // MOBILE: Overlay Drawer Modal
  return (
    <Modal
      visible={isMobileDrawerOpen}
      transparent
      animationType="none"
      onRequestClose={onCloseMobileDrawer}
    >
      <View style={styles.mobileOverlay}>
        <TouchableOpacity
          style={styles.mobileBackdrop}
          onPress={onCloseMobileDrawer}
          activeOpacity={1}
        />
        <Animated.View style={[styles.mobileDrawer, { transform: [{ translateX: slideAnim }] }]}>
          {renderContent()}
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  desktopSidebar: {
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderRightWidth: 1,
    borderRightColor: '#F0EEF9',
    overflow: 'hidden',
    zIndex: 100,
  },
  sidebarInner: {
    flex: 1,
    paddingVertical: 18,
    display: 'flex',
    flexDirection: 'column',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
    paddingHorizontal: 16,
  },
  headerRowCollapsed: {
    flexDirection: 'column',
    gap: 8,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  logoTouch: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  logoIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    shadowColor: '#7C3AED',
    shadowOpacity: 0.15,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  logoText: {
    fontSize: 18,
    fontWeight: '900',
    color: '#26345D',
  },
  logoSubtext: {
    fontSize: 9,
    color: '#6B7280',
    fontWeight: '600',
  },
  toggleBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  toggleBtnCollapsed: {
    marginTop: 4,
  },
  toggleBtnText: {
    color: '#7C3AED',
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 20,
  },
  mobileCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mobileCloseBtnText: {
    color: '#64748B',
    fontSize: 14,
    fontWeight: '800',
  },
  navContainer: {
    paddingHorizontal: 12,
  },
  navContainerCollapsed: {
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 12,
    marginBottom: 2,
  },
  navItemCollapsed: {
    width: 52,
    height: 40,
    paddingHorizontal: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  navItemActive: {
    backgroundColor: '#F3E8FF',
  },
  navIconBox: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  navIconBoxCollapsed: {
    marginRight: 0,
  },
  navIconBoxActive: {},
  navText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
    flex: 1,
  },
  navTextActive: {
    color: '#7C3AED',
    fontWeight: '800',
  },
  sidebarBottom: {
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  sidebarBottomCollapsed: {
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  profileCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  profileCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  profileFooterTouch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
  },
  footerLogoutBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileAvatarCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  profileAvatarCircleCollapsed: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#7C3AED',
  },
  profileAvatarText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#7C3AED',
  },
  profileInfoCol: {
    flex: 1,
  },
  profileNameText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1E293B',
  },
  profileRoleText: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '600',
  },
  profileMenuRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
  },
  profileMenuBtn: {
    flex: 1,
    paddingVertical: 4,
    paddingHorizontal: 3,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  profileMenuBtnText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
  },
  profileSignoutBtn: {
    backgroundColor: '#FFF1F2',
    borderColor: '#FECDD3',
  },
  profileSignoutBtnText: {
    color: '#E11D48',
  },
  // Mobile drawer styling
  mobileOverlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  mobileBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  mobileDrawer: {
    width: 270,
    height: '100%',
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 16,
    zIndex: 1000,
  },
});
