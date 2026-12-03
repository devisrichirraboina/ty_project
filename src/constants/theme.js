/**
 * AlphaCare Shared Design Tokens
 * Centralized theme tokens for consistent typography, radii, shadows, spacing, and portal accents.
 */
import { Platform } from 'react-native';

export const THEME = {
  colors: {
    // Backgrounds
    background: '#F8F9FE',
    backgroundAlt: '#FFFFFF',
    surface: '#FFFFFF',
    overlay: 'rgba(15, 23, 42, 0.45)',

    // Gradients (pastel soft wellness theme)
    gradientLight: ['#F8F9FE', '#EDE7F6', '#F3E8FF', '#F8F9FE'],
    gradientHero: ['#7C4DFF', '#651FFF'],

    // Text
    textPrimary: '#0F172A',
    textSecondary: '#64748B',
    textMuted: '#94A3B8',
    textInverse: '#FFFFFF',

    // Borders & Dividers
    border: '#E2E8F0',
    borderLight: '#F1F5F9',
    borderFocus: '#7C4DFF',

    // Status
    error: '#DC2626',
    errorBg: '#FEF2F2',
    errorBorder: '#FCA5A5',
    success: '#16A34A',
    successBg: '#DCFCE7',
    successBorder: '#86EFAC',
    warning: '#D97706',
    warningBg: '#FEF3C7',

    // Role-specific Accents (Only for Primary CTA, Active Tab, Role Badge)
    roles: {
      parent: {
        primary: '#7C4DFF',
        primaryDark: '#6D28D9',
        light: '#EDE7F6',
        badgeBg: '#F3E8FF',
        badgeText: '#6D28D9',
      },
      counselor: {
        primary: '#0D9488',
        primaryDark: '#0F766E',
        light: '#CCFBF1',
        badgeBg: '#E6FFFA',
        badgeText: '#0D9488',
      },
      staff: {
        primary: '#4338CA',
        primaryDark: '#3730A3',
        light: '#E0E7FF',
        badgeBg: '#EEF2FF',
        badgeText: '#4338CA',
      },
      child: {
        primary: '#8B5CF6',
        primaryDark: '#7C3AED',
        light: '#F5F3FF',
        badgeBg: '#EDE9FE',
        badgeText: '#7C3AED',
      },
    },
  },

  radii: {
    sm: 8,
    md: 12,
    input: 14,
    button: 16,
    card: 20,
    full: 9999,
  },

  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 24,
    cardPadding: 24,
  },

  dimensions: {
    cardMaxWidth: 480,
    inputHeight: 52,
    buttonHeight: 52,
  },

  typography: {
    brandTitle: {
      fontSize: 22,
      fontWeight: '800',
      letterSpacing: -0.3,
      color: '#0F172A',
    },
    cardHeading: {
      fontSize: 20,
      fontWeight: '800',
      color: '#0F172A',
    },
    cardSubheading: {
      fontSize: 13.5,
      fontWeight: '500',
      color: '#64748B',
      lineHeight: 19,
    },
    label: {
      fontSize: 13.5,
      fontWeight: '700',
      color: '#334155',
    },
    input: {
      fontSize: 15,
      color: '#0F172A',
    },
  },

  shadows: {
    card: Platform.select({
      web: {
        boxShadow: '0 4px 20px -2px rgba(15, 23, 42, 0.07), 0 2px 6px -1px rgba(15, 23, 42, 0.04)',
      },
      default: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.06,
        shadowRadius: 16,
        elevation: 3,
      },
    }),
    button: Platform.select({
      web: {
        boxShadow: '0 4px 12px rgba(124, 77, 255, 0.25)',
      },
      default: {
        shadowColor: '#7C4DFF',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.22,
        shadowRadius: 8,
        elevation: 3,
      },
    }),
  },
};

