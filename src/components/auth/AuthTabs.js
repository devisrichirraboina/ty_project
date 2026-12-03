import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

export const AuthTabs = ({
  activeTab = 'login', // 'login' | 'signup'
  onChangeTab,
  loginLabel,
  createLabel,
  accentColor = '#7C4DFF',
}) => {
  const { t } = useTranslation();

  const tab1Label = loginLabel || t('auth.tabLogin', 'Log in');
  const tab2Label = createLabel || t('auth.tabCreateAccount', 'Create account');

  return (
    <View style={styles.tabContainer}>
      <TouchableOpacity
        style={[
          styles.tabButton,
          activeTab === 'login' && [styles.activeTab, { borderBottomColor: accentColor }],
        ]}
        onPress={() => onChangeTab('login')}
        activeOpacity={0.8}
        accessibilityRole="tab"
        accessibilityState={{ selected: activeTab === 'login' }}
      >
        <Text
          style={[
            styles.tabText,
            activeTab === 'login' && [styles.activeTabText, { color: accentColor }],
          ]}
        >
          {tab1Label}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[
          styles.tabButton,
          activeTab === 'signup' && [styles.activeTab, { borderBottomColor: accentColor }],
        ]}
        onPress={() => onChangeTab('signup')}
        activeOpacity={0.8}
        accessibilityRole="tab"
        accessibilityState={{ selected: activeTab === 'signup' }}
      >
        <Text
          style={[
            styles.tabText,
            activeTab === 'signup' && [styles.activeTabText, { color: accentColor }],
          ]}
        >
          {tab2Label}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  tabContainer: {
    flexDirection: 'row',
    borderBottomWidth: 1.5,
    borderBottomColor: '#E2E8F0',
    marginBottom: 18,
    width: '100%',
  },
  tabButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
    marginBottom: -1.5,
  },
  activeTab: {
    borderBottomWidth: 2.5,
  },
  tabText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#64748B',
  },
  activeTabText: {
    fontWeight: '800',
  },
});

