import React, { useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  Easing,
  StatusBar,
  ImageBackground,
  Text,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../services/supabaseClient';
import { ROLE_DASHBOARDS, purgeStoredPasswords, storeUserRole, clearAllStaleSessionData } from '../services/authGuard';
import { consumeGoogleOAuthRole } from '../services/googleAuth';
import { getApiHost } from '../services/apiConfig';

export const SplashScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const contentFade = useRef(new Animated.Value(0)).current;
  const { width } = useWindowDimensions();

  useEffect(() => {
    let isMounted = true;
    let hasRouted = false;

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (hasRouted && (event === 'SIGNED_OUT' || !session)) {
        navigation.replace('RoleSelection');
      }
    });


    // Startup check: verify backend server connectivity
    (async () => {
      try {
        const res = await fetch(`${getApiHost()}/health`, { method: 'GET' }).catch(() => null);
        if (!res || !res.ok) {
          console.warn('[Startup] Could not reach the server at', getApiHost());
        }
      } catch (e) { }
    })();

    const openInitialRoute = async () => {
      try {
        await purgeStoredPasswords();
      } catch (error) {
        console.error('[Auth] Could not remove previously stored plaintext passwords:', error);
      }

      try {
        // Check local backend JWT session first so active local users are not wiped
        let localToken = await AsyncStorage.getItem('@alphacare_auth_token').catch(() => null);
        let localRole = await AsyncStorage.getItem('@alphacare_user_role').catch(() => null);
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
          if (!localToken) localToken = window.localStorage.getItem('@alphacare_auth_token');
          if (!localRole) localRole = window.localStorage.getItem('@alphacare_user_role');
        }
        if (localToken && localRole && ROLE_DASHBOARDS[localRole.toLowerCase().trim()]) {
          const normalizedRole = localRole.toLowerCase().trim();
          const storedName = await AsyncStorage.getItem('@alphacare_active_user_name').catch(() => null);
          const storedEmail = await AsyncStorage.getItem('@alphacare_active_user_email').catch(() => null);
          if (isMounted) {
            hasRouted = true;
            if (normalizedRole === 'child') {
              navigation.replace('ChildDashboard', {
                name: storedName || 'Friend',
                childName: storedName || 'Friend',
                email: storedEmail || '',
              });
            } else {
              navigation.replace(ROLE_DASHBOARDS[normalizedRole]);
            }
          }
          return;
        }

        // Startup server-side check with getUser() (verifies token with Supabase Auth server)
        const { data: userData, error: userError } = await supabase.auth.getUser();

        if (userError || !userData?.user) {
          // Stale, deleted or invalid session: clear all caches and route to RoleSelection
          await clearAllStaleSessionData();
          if (isMounted) {
            hasRouted = true;
            navigation.replace('RoleSelection');
          }
          return;
        }

        if (userData?.user && isMounted) {
          const user = userData.user;
          const requestedRole = await consumeGoogleOAuthRole();
          let role = '';
          let userStatus = 'active';
          let welcomeName = '';

          // Source of truth for role, name, and status: public.profiles table
          try {
            const { data: prof } = await supabase
              .from('profiles')
              .select('role, full_name, status')
              .eq('id', user.id)
              .maybeSingle();
            if (prof?.role) role = String(prof.role).toLowerCase().trim();
            if (prof?.full_name) welcomeName = prof.full_name;
            if (prof?.status) userStatus = prof.status;
          } catch (profErr) { }

          // Fallback to app_metadata role or user_metadata role
          if (!role && user.app_metadata?.role) {
            role = String(user.app_metadata.role).toLowerCase().trim();
          }
          if (!role && user.user_metadata?.role) {
            role = String(user.user_metadata.role).toLowerCase().trim();
          }

          // Consume Google OAuth requested role if applicable
          if (!role && requestedRole === 'parent') {
            const { data: updated, error: updateError } = await supabase.auth.updateUser({
              data: { role: 'parent' },
            });
            if (!updateError && updated?.user) {
              role = 'parent';
            }
          }

          // Fallback checks in role-specific profile tables
          if (!role) {
            try {
              const { data: pData } = await supabase
                .from('parent_profiles')
                .select('user_id, full_name')
                .eq('user_id', user.id)
                .maybeSingle();
              if (pData?.user_id) {
                role = 'parent';
                if (!welcomeName && pData.full_name) welcomeName = pData.full_name;
              }
            } catch (pErr) { }
          }

          if (!role) {
            try {
              const { data: cData } = await supabase
                .from('counselor_profiles')
                .select('user_id, full_name, application_status')
                .eq('user_id', user.id)
                .maybeSingle();
              if (cData?.user_id) {
                role = 'counselor';
                if (!welcomeName && cData.full_name) welcomeName = cData.full_name;
                if (cData.application_status) userStatus = cData.application_status;
              }
            } catch (cErr) { }
          }

          // If role is still unknown after profile lookup, ask user to pick role via RoleSelection
          if (!role) {
            hasRouted = true;
            navigation.replace('RoleSelection');
            return;
          }

          // Check counselor approval status: If pending, send to CounselorAuth review screen
          if (role === 'counselor' && (userStatus === 'pending' || userStatus === 'submitted')) {
            hasRouted = true;
            navigation.replace('CounselorAuth', { pendingStatus: true });
            return;
          }

          await storeUserRole(role);
          hasRouted = true;

          // Ensure profile row exists for known role
          if (role === 'child') {
            const userMeta = user.user_metadata || {};
            let resolvedChildName = welcomeName || userMeta.full_name || userMeta.name || userMeta.username || (user.email ? user.email.split('@')[0] : 'Friend');
            let resolvedAge = userMeta.age || 14;

            try {
              const { data: childProfile } = await supabase
                .from('child_profiles')
                .select('name, age')
                .eq('user_id', user.id)
                .maybeSingle();

              if (!childProfile) {
                // Create missing profile row
                await supabase.from('child_profiles').upsert({
                  user_id: user.id,
                  name: resolvedChildName,
                  age: resolvedAge,
                }, { onConflict: 'user_id' });
              } else {
                resolvedChildName = childProfile.name || resolvedChildName;
                if (childProfile.age) resolvedAge = childProfile.age;
              }
            } catch (cpErr) {
              console.warn('[SplashScreen] child_profiles lookup note:', cpErr);
            }

            try {
              await AsyncStorage.setItem('@alphacare_active_user_email', user.email || '');
              await AsyncStorage.setItem('@alphacare_active_user_name', resolvedChildName);
              await AsyncStorage.setItem('@alphacare_active_user_id', user.id);
            } catch (storageErr) { }

            navigation.replace('ChildDashboard', {
              name: resolvedChildName,
              childName: resolvedChildName,
              username: userMeta.username || (user.email ? user.email.split('@')[0] : ''),
              email: user.email || '',
              userId: user.id,
              age: resolvedAge,
            });
            return;
          }

          navigation.replace(ROLE_DASHBOARDS[role] || 'RoleSelection');
          return;
        }

        await consumeGoogleOAuthRole();
        hasRouted = true;
        navigation.replace('RoleSelection');
      } catch (error) {
        console.error('[Auth] Startup session check failed:', error);
        await clearAllStaleSessionData();
        hasRouted = true;
        navigation.replace('RoleSelection');
      }
    };

    // Fade in background and branding
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 900,
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(contentFade, {
        toValue: 1,
        duration: 1100,
        delay: 300,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start();

    // Smooth loading progress
    Animated.timing(progress, {
      toValue: 1,
      duration: Platform.OS === 'web' ? 1200 : 2500,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    }).start(async ({ finished }) => {
      if (finished) {
        await openInitialRoute();
      }
    });

    return () => {
      isMounted = false;
      authListener?.subscription?.unsubscribe();
    };
  }, [navigation, fadeAnim, progress, contentFade]);

  const loaderWidth = Math.min(width * 0.5, 320);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      <Animated.View style={[styles.animatedContainer, { opacity: fadeAnim }]}>
        <ImageBackground
          source={require('../../assets/splash-bg.png')}
          style={styles.backgroundImage}
          resizeMode="cover"
        >
          {/* Subtle warm ambient overlay */}
          <View style={styles.overlay}>
            {/* Center Branded Card & Progress Bar */}
            <Animated.View
              style={[
                styles.centerContent,
                {
                  opacity: contentFade,
                  transform: [
                    {
                      translateY: contentFade.interpolate({
                        inputRange: [0, 1],
                        outputRange: [16, 0],
                      }),
                    },
                  ],
                },
              ]}
            >
              {/* App Brand Badge */}
              <View style={styles.brandCard}>
                <View style={styles.logoRow}>
                  <Text style={styles.logoSparkle}>✨</Text>
                  <Text style={styles.brandName}>{t('common.appName', 'AlphaCare')}</Text>
                </View>
                <Text style={styles.tagline}>
                  {t('common.tagline', 'Smaller Worries, Brighter Tomorrows')} 💜
                </Text>
              </View>

              {/* Progress Bar Container */}
              <View style={[styles.progressWrapper, { width: loaderWidth }]}>
                <View style={styles.progressTrack}>
                  <Animated.View
                    style={[
                      styles.progressFill,
                      {
                        width: progress.interpolate({
                          inputRange: [0, 1],
                          outputRange: ['0%', '100%'],
                        }),
                      },
                    ]}
                  />
                </View>
                <Text style={styles.loadingText}>{t('auth.openingSafeSpace', 'Opening safe space...')}</Text>
              </View>
            </Animated.View>
          </View>
        </ImageBackground>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F3FC',
  },
  animatedContainer: {
    flex: 1,
  },
  backgroundImage: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  centerContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandCard: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    paddingHorizontal: 28,
    paddingVertical: 18,
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    shadowColor: '#2D1B4E',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 6,
    marginBottom: 24,
    ...(Platform.OS === 'web'
      ? {
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
      }
      : {}),
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  logoSparkle: {
    fontSize: 22,
    marginRight: 8,
  },
  brandName: {
    fontSize: 32,
    fontWeight: '900',
    color: '#342352',
    letterSpacing: -0.5,
  },
  tagline: {
    fontSize: 13,
    fontWeight: '700',
    color: '#735F92',
    letterSpacing: 0.2,
  },
  progressWrapper: {
    alignItems: 'center',
  },
  progressTrack: {
    width: '100%',
    height: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(224, 214, 245, 0.8)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
    marginBottom: 10,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#8B5CF6',
    borderRadius: 8,
  },
  loadingText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#5C4878',
    letterSpacing: 0.4,
  },
});
