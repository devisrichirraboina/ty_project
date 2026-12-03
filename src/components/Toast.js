import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Animated, TouchableOpacity, Platform } from 'react-native';

let toastListeners = [];

export const showToast = (message, type = 'info', duration = 3500) => {
  toastListeners.forEach(listener => listener({ message, type, duration, id: Date.now() }));
};

export const Toast = () => {
  const [toast, setToast] = useState(null);
  const [fadeAnim] = useState(new Animated.Value(0));

  useEffect(() => {
    const handleToast = (newToast) => {
      setToast(newToast);
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: Platform.OS !== 'web',
      }).start();

      setTimeout(() => {
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: 250,
          useNativeDriver: Platform.OS !== 'web',
        }).start(() => setToast(null));
      }, newToast.duration || 3500);
    };

    toastListeners.push(handleToast);
    return () => {
      toastListeners = toastListeners.filter(l => l !== handleToast);
    };
  }, []);

  if (!toast) return null;

  const bgColors = {
    success: '#10B981',
    error: '#EF4444',
    info: '#6366F1',
    warning: '#F59E0B',
  };

  const icons = {
    success: '✓',
    error: '✕',
    info: 'ℹ',
    warning: '⚠',
  };

  return (
    <Animated.View style={[styles.container, { opacity: fadeAnim, backgroundColor: bgColors[toast.type] || bgColors.info }]}>
      <Text style={styles.icon}>{icons[toast.type] || icons.info}</Text>
      <Text style={styles.text}>{toast.message}</Text>
      <TouchableOpacity onPress={() => setToast(null)} style={styles.closeBtn}>
        <Text style={styles.closeText}>×</Text>
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: Platform.OS === 'web' ? 24 : 50,
    alignSelf: 'center',
    maxWidth: '90%',
    minWidth: 280,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 6,
    zIndex: 999999,
  },
  icon: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
    marginRight: 10,
  },
  text: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
  },
  closeBtn: {
    marginLeft: 10,
    padding: 4,
  },
  closeText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
});

