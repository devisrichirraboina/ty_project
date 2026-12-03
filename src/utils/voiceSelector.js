/**
 * Shared female TTS voice selector for Web Speech Synthesis.
 * Ensures Aura & AI Buddy consistently pick natural female voices across EN, HI, MR.
 */

const FEMALE_VOICE_HINTS = [
  'aarohi', 'swara', 'neerja', 'kalpana', 'heera', 'lekha', 'veena',
  'raveena', 'aditi', 'kajal', 'ananya', 'nisha', 'priya', 'shruti',
  'zira', 'samantha', 'aria', 'jenny', 'sonia', 'libby', 'hazel',
  'susan', 'ava', 'emma', 'olivia', 'natasha', 'clara', 'mei',
  'google uk english female', 'google हिन्दी', 'female', 'woman', 'girl',
];

const MALE_VOICE_HINTS = [
  'prabhat', 'madhur', 'manohar', 'hemant', 'ravi', 'rishi',
  'david', 'mark', 'george', 'guy', 'ryan', 'daniel', 'alex',
  'richard', 'chris', 'eric', 'steffan', 'roger', 'google uk english male',
  'male', 'man',
];

let cachedVoices = [];

export const preloadSpeechVoices = () => {
  if (typeof window === 'undefined' || !window.speechSynthesis) return [];
  const load = () => {
    try {
      const list = window.speechSynthesis.getVoices() || [];
      if (list.length > 0) cachedVoices = list;
    } catch (e) { }
  };
  load();
  try {
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', load);
    } else {
      window.speechSynthesis.onvoiceschanged = load;
    }
  } catch (e) { }
  return cachedVoices;
};

const scoreVoice = (voice, targetLocale) => {
  const name = String(voice?.name || '').toLowerCase();
  const lang = String(voice?.lang || '').toLowerCase();
  const target = String(targetLocale || 'en-IN').toLowerCase();
  const langPrefix = target.slice(0, 2);

  let score = 0;
  if (lang === target) score += 25;
  else if (lang.startsWith(langPrefix)) score += 10;

  if (FEMALE_VOICE_HINTS.some((hint) => name.includes(hint))) {
    score += 120;
  }
  if (MALE_VOICE_HINTS.some((hint) => new RegExp(`\\b${hint}\\b`, 'i').test(name))) {
    score -= 120;
  }
  if (name.includes('natural') || name.includes('online')) {
    score += 12;
  }
  if (name.includes('google us english') && langPrefix === 'en') {
    score += 40;
  }
  return score;
};

export const pickPreferredFemaleVoice = (targetLocale = 'en-IN') => {
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    return { voice: null, pitch: 1.16 };
  }
  let voices = [];
  try {
    voices = window.speechSynthesis.getVoices() || [];
  } catch (e) { }
  if ((!voices || voices.length === 0) && cachedVoices.length > 0) {
    voices = cachedVoices;
  }

  const langPrefix = String(targetLocale || 'en-IN').toLowerCase().slice(0, 2);
  let candidates = voices.filter((v) =>
    String(v.lang || '').toLowerCase().startsWith(langPrefix)
  );

  // If no candidates in target language prefix, fall back to any female English voice
  if (candidates.length === 0 && langPrefix !== 'en') {
    candidates = voices.filter((v) =>
      String(v.lang || '').toLowerCase().startsWith('en')
    );
  }

  if (candidates.length === 0) {
    return { voice: null, pitch: 1.2 };
  }

  candidates.sort((a, b) => scoreVoice(b, targetLocale) - scoreVoice(a, targetLocale));
  const best = candidates[0];
  const bestScore = scoreVoice(best, targetLocale);
  const isConfirmedFemale = bestScore >= 100;

  return {
    voice: best,
    pitch: isConfirmedFemale ? 1.15 : 1.32,
  };
};
