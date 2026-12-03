import React from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Rect, Path } from 'react-native-svg';

/**
 * AlphaCare Official Brand Logo (SVG)
 * Rounded square with purple/lavender gradient, housing a white heart with an embedded alpha symbol
 * Available in 3 sizes: 'sm' (28px), 'md' (40px), 'lg' (56px)
 */
export const AlphaCareLogo = ({ size = 'md', style }) => {
  const SIZES = {
    sm: { dimension: 28, radius: 7 },
    md: { dimension: 40, radius: 10 },
    lg: { dimension: 56, radius: 14 },
  };

  const current = SIZES[size] || SIZES.md;
  const dim = current.dimension;
  const rad = current.radius;

  return (
    <View style={[styles.container, { width: dim, height: dim }, style]}>
      <Svg width={dim} height={dim} viewBox="0 0 100 100" fill="none">
        <Defs>
          <LinearGradient id="alphaGradient" x1="0" y1="0" x2="100" y2="100" gradientUnits="userSpaceOnUse">
            <Stop offset="0%" stopColor="#7C4DFF" />
            <Stop offset="100%" stopColor="#9065FF" />
          </LinearGradient>
        </Defs>

        {/* Rounded square container */}
        <Rect width="100" height="100" rx={rad * 2.2} fill="url(#alphaGradient)" />

        {/* White Stylized Heart enclosing Alpha curve */}
        <Path
          d="M50 82 C25 65 14 50 14 34 C14 20 25 14 36 14 C44 14 48 18 50 22 C52 18 56 14 64 14 C75 14 86 20 86 34 C86 50 75 65 50 82 Z"
          fill="#FFFFFF"
          opacity={0.95}
        />

        {/* Embedded purple Greek Alpha (α) in center */}
        <Path
          d="M62 48 C62 40 55 35 47 35 C38 35 32 41 32 50 C32 58 38 64 47 64 C53 64 58 61 61 56 L66 63 C61 69 54 72 46 72 C33 72 24 63 24 50 C24 37 34 27 48 27 C57 27 64 32 68 39 L68 28 L74 28 L74 65 L68 65 L68 54 C66 52 64 50 62 48 Z"
          fill="#7C4DFF"
        />
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
});

