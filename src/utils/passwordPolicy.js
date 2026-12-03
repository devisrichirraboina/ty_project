/**
 * AlphaCare Security Password Policy (M1 Hardening)
 * 
 * Rules:
 * - Minimum 10 characters
 * - At least one uppercase letter (A-Z)
 * - At least one lowercase letter (a-z)
 * - At least one numeric digit (0-9)
 * - Not in top common passwords blocklist
 */

const COMMON_PASSWORDS_BLOCKLIST = new Set([
  'password', 'password123', '12345678', '123456789', '1234567890',
  'qwerty123', 'admin123', 'welcome123', 'iloveyou', 'sunshine1',
  'princess1', 'football1', 'monkey123', 'shadow123', 'dragon123',
  'master123', 'michael1', 'jennifer1', 'superman1', 'secret123',
  'alphacare', 'alphacare1', 'alphacare123', 'changeit1', 'trustno1',
  'letmein123', 'passw0rd1', 'p@ssword1', 'testing123', 'default123'
]);

export const validatePasswordPolicy = (password) => {
  if (!password || typeof password !== 'string') {
    return {
      isValid: false,
      message: 'Password is required.',
      score: 0,
      rules: { hasMinLength: false, hasUpper: false, hasLower: false, hasDigit: false, notCommon: true }
    };
  }

  const clean = password.trim();
  const hasMinLength = clean.length >= 10;
  const hasUpper = /[A-Z]/.test(clean);
  const hasLower = /[a-z]/.test(clean);
  const hasDigit = /[0-9]/.test(clean);
  const hasSpecial = /[^A-Za-z0-9]/.test(clean);
  const isCommon = COMMON_PASSWORDS_BLOCKLIST.has(clean.toLowerCase());

  let score = 0;
  if (clean.length >= 8) score++;
  if (hasMinLength) score++;
  if (hasUpper && hasLower) score++;
  if (hasDigit) score++;
  if (hasSpecial) score++;
  if (isCommon) score = Math.min(score, 1);

  if (!hasMinLength) {
    return {
      isValid: false,
      message: 'Password must be at least 10 characters long.',
      score,
      rules: { hasMinLength, hasUpper, hasLower, hasDigit, notCommon: !isCommon }
    };
  }

  if (!hasUpper) {
    return {
      isValid: false,
      message: 'Password must include at least one uppercase letter (A-Z).',
      score,
      rules: { hasMinLength, hasUpper, hasLower, hasDigit, notCommon: !isCommon }
    };
  }

  if (!hasLower) {
    return {
      isValid: false,
      message: 'Password must include at least one lowercase letter (a-z).',
      score,
      rules: { hasMinLength, hasUpper, hasLower, hasDigit, notCommon: !isCommon }
    };
  }

  if (!hasDigit) {
    return {
      isValid: false,
      message: 'Password must include at least one number (0-9).',
      score,
      rules: { hasMinLength, hasUpper, hasLower, hasDigit, notCommon: !isCommon }
    };
  }

  if (isCommon) {
    return {
      isValid: false,
      message: 'This password is too common. Please choose a more unique password.',
      score,
      rules: { hasMinLength, hasUpper, hasLower, hasDigit, notCommon: false }
    };
  }

  return {
    isValid: true,
    message: '',
    score,
    rules: { hasMinLength, hasUpper, hasLower, hasDigit, notCommon: true }
  };
};

export const getPasswordStrengthLabel = (score) => {
  if (score >= 4) return { label: 'Strong', color: '#10B981' };
  if (score >= 3) return { label: 'Good', color: '#3B82F6' };
  if (score >= 2) return { label: 'Moderate', color: '#F59E0B' };
  return { label: 'Weak', color: '#EF4444' };
};

