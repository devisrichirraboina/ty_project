import 'react-native-gesture-handler';
import React from 'react';
import { registerRootComponent } from 'expo';
import { NavigationContainer } from '@react-navigation/native';
import { StyleSheet, View, Platform } from 'react-native';

import { AppNavigator } from './src/navigation/AppNavigator';
import { Toast } from './src/components/Toast';
import { FloatingGuideAssistant } from './src/components/FloatingGuideAssistant';

// ─── WEB-ONLY: Fix React Native Web's default overflow:hidden & Scrollbars ──
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const applyStyles = () => {
    if (!document.head || document.getElementById('alphacare-scroll-fix')) return;
    const style = document.createElement('style');
    style.id = 'alphacare-scroll-fix';
  style.innerHTML = `
    @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;500;600;700;800;900&display=swap');

    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow-x: hidden;
      overflow-y: auto;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans Devanagari', sans-serif;
    }
    * {
      font-family: inherit;
    }
    #root {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
    }
    /* Universal visible scrollbar for all scrollable views */
    * {
      scrollbar-width: thin !important;
      scrollbar-color: #8B5CF6 #F3E8FF !important;
    }
    ::-webkit-scrollbar {
      width: 10px !important;
      height: 10px !important;
      display: block !important;
    }
    ::-webkit-scrollbar-track {
      background: #F3E8FF !important;
      border-radius: 8px !important;
    }
    ::-webkit-scrollbar-thumb {
      background-color: #8B5CF6 !important;
      border-radius: 8px !important;
      border: 2px solid #F3E8FF !important;
    }
    ::-webkit-scrollbar-thumb:hover {
      background-color: #6D28D9 !important;
    }
  `;
    document.head.appendChild(style);
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyStyles);
  } else {
    applyStyles();
  }
}
// ──────────────────────────────────────────────────────────────────────────────

const NAV_STATE_KEY = '@alphacare_nav_state_v1';

const PUBLIC_ROUTES = new Set([
  'Splash',
  'RoleSelection',
  'ChildRegistration',
  'ParentAuth',
  'CounselorAuth',
  'Login',
  'ChildLogin',
  'StaffLogin',
  'OTP',
]);

const hasAnyLocalSession = () => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    if (window.localStorage.getItem('@alphacare_auth_token')) return true;
    if (window.localStorage.getItem('@alphacare_user_role')) return true;
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token') && window.localStorage.getItem(k)) {
        return true;
      }
    }
  } catch (e) { }
  return false;
};

const getInitialNavState = () => {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.sessionStorage) {
    return undefined;
  }
  try {
    const saved = window.sessionStorage.getItem(NAV_STATE_KEY);
    if (!saved) return undefined;
    const parsed = JSON.parse(saved);
    const routes = parsed?.routes;
    if (!Array.isArray(routes) || routes.length === 0) return undefined;
    const activeRoute = routes[parsed.index ?? routes.length - 1];
    if (!activeRoute || activeRoute.name === 'Splash') return undefined;
    if (!PUBLIC_ROUTES.has(activeRoute.name) && !hasAnyLocalSession()) {
      window.sessionStorage.removeItem(NAV_STATE_KEY);
      return undefined;
    }
    return parsed;
  } catch (e) {
    return undefined;
  }
};

function App() {
  const [initialState] = React.useState(getInitialNavState);
  const [navStateInfo, setNavStateInfo] = React.useState(() => {
    const routes = Array.isArray(initialState?.routes) ? initialState.routes : [];
    const active = routes.length > 0 ? routes[initialState.index ?? routes.length - 1] : null;
    return {
      routeName: active?.name || 'Splash',
      routeParams: active?.params || {},
      routes,
    };
  });

  return (
    <View style={styles.root}>
      <NavigationContainer
        initialState={initialState}
        onStateChange={(state) => {
          if (state) {
            const routes = state.routes || [];
            const activeRoute = routes[state.index ?? routes.length - 1];
            if (activeRoute?.name) {
              setNavStateInfo({
                routeName: activeRoute.name,
                routeParams: activeRoute.params || {},
                routes,
              });
            }
            if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
              try {
                if (activeRoute && activeRoute.name !== 'Splash') {
                  window.sessionStorage.setItem(NAV_STATE_KEY, JSON.stringify(state));
                }
              } catch (e) {}
            }
          }
        }}
      >
        <AppNavigator />
      </NavigationContainer>
      <FloatingGuideAssistant
        currentRouteName={navStateInfo.routeName}
        currentRouteParams={navStateInfo.routeParams}
        navRoutes={navStateInfo.routes}
      />
      <Toast />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    // On web, explicit height is REQUIRED for ScrollView to work.
    // Without this, React Native Web's ScrollView has no bounded height to scroll within.
    height: Platform.OS === 'web' ? '100vh' : '100%',
  },
});

registerRootComponent(App);