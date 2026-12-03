const test = require('node:test');
const assert = require('node:assert/strict');
const {
  detectGuideLanguage,
  matchAuraGuideResponse,
  getSmartAuraFallback,
} = require('../services/auraGuideEngine');

test('detectGuideLanguage handles English, Hinglish, Hindi, Minglish, Marathi', () => {
  assert.equal(detectGuideLanguage('explain counselor chat', 'en'), 'en');
  assert.equal(detectGuideLanguage('counselor chat samjhao', 'en'), 'hi');
  assert.equal(detectGuideLanguage('काउंसलर चैट क्या है', 'en'), 'hi');
  assert.equal(detectGuideLanguage('counselor chat baddal sang', 'en'), 'mr');
  assert.equal(detectGuideLanguage('काउंसलर चॅट समजावून सांग', 'en'), 'mr');
});

test('Aura explains Counselor Chat accurately across languages and typos', () => {
  const enRes = matchAuraGuideResponse({ message: 'Explain counselor chat', language: 'en' });
  assert.equal(enRes.matched, true);
  assert.equal(enRes.topic, 'counselor_chat');
  assert.equal(enRes.detectedLanguage, 'en');
  assert.match(enRes.response, /Link and Start Chat/i);

  const hinglishRes = matchAuraGuideResponse({ message: 'councelor chat samjhao', language: 'en' });
  assert.equal(hinglishRes.matched, true);
  assert.equal(hinglishRes.topic, 'counselor_chat');
  assert.equal(hinglishRes.detectedLanguage, 'hi');
  assert.match(hinglishRes.response, /काउंसलर चैट/);

  const mrRes = matchAuraGuideResponse({ message: 'काउंसलर चॅट कसे वापरायचे ते सांग', language: 'mr' });
  assert.equal(mrRes.matched, true);
  assert.equal(mrRes.topic, 'counselor_chat');
  assert.equal(mrRes.detectedLanguage, 'mr');
  assert.match(mrRes.response, /काउंसलर चॅट/);
});

test('Aura covers every AlphaCare feature without markdown formatting', () => {
  const queries = [
    ['How does mood check-in work?', 'mood_checkin'],
    ['Explain wellness questionnaire', 'questionnaire'],
    ['What is face emotion scan?', 'face_scan'],
    ['Tell me about Stress Busters', 'stress_busters'],
    ['How do I play Zen Pebble Garden?', 'stress_busters_games'],
    ['What is AlphaBuddy AI Assistant?', 'ai_buddy'],
    ['Difference between counselor chat and AI assistant', 'counselor_vs_ai'],
    ['How to do video call in counselor chat?', 'counselor_chat_meeting'],
    ['Explain My Journal and Memory Wall', 'journal'],
    ['How do I report bullying?', 'safety_report'],
    ['Where are wellness progress and PDF reports?', 'reports_progress'],
    ['What can parents do in Parent Portal?', 'parent_portal'],
    ['Explain Counselor Dashboard', 'counselor_portal'],
    ['How does Admin approve counselors?', 'admin_portal'],
    ['How do I login with OTP?', 'auth_roles'],
    ['How to change language and privacy settings?', 'privacy_language'],
    ['Who are you and what can you explain?', 'aura_overview'],
  ];

  for (const [q, expectedTopic] of queries) {
    const res = matchAuraGuideResponse({ message: q, language: 'en' });
    assert.equal(res.matched, true, `Expected match for: ${q}`);
    assert.equal(res.topic, expectedTopic, `Unexpected topic for: ${q}`);
    assert.equal(/\*\*|#/.test(res.response), false, `Markdown found in response for: ${q}`);
  }
});

test('Aura handles current screen questions and multi-turn follow-ups', () => {
  const screenRes = matchAuraGuideResponse({
    message: 'What do I do on this screen?',
    language: 'en',
    currentScreen: 'CounselorChat',
  });
  assert.equal(screenRes.matched, true);
  assert.equal(screenRes.topic, 'current_screen');
  assert.match(screenRes.response, /Counselor Chat/i);

  const followUpRes = matchAuraGuideResponse({
    message: 'kaise use kare step by step',
    language: 'en',
    history: [{ role: 'user', text: 'Stress Busters kya hai?' }],
  });
  assert.equal(followUpRes.matched, true);
  assert.equal(followUpRes.topic, 'stress_busters');
  assert.equal(followUpRes.detectedLanguage, 'hi');
  assert.match(followUpRes.response, /स्ट्रेस बस्टर्स/);
});

test('Smart fallback stays in Aura Guide persona', () => {
  const hiFallback = getSmartAuraFallback({ effectiveName: 'Aarav', effectiveLang: 'hi', currentScreen: 'ChildDashboard' });
  assert.match(hiFallback, /ऑरा/);
  assert.match(hiFallback, /काउंसलर चैट/);
});

test('Aura addresses logged-in user by name in guide responses', () => {
  const enNamed = matchAuraGuideResponse({
    message: 'Explain counselor chat',
    language: 'en',
    userName: 'Saarah',
  });
  assert.equal(enNamed.matched, true);
  assert.match(enNamed.response, /^Hi Saarah!/);

  const hiNamed = matchAuraGuideResponse({
    message: 'counselor chat samjhao',
    language: 'en',
    userName: 'Saarah',
  });
  assert.equal(hiNamed.matched, true);
  assert.match(hiNamed.response, /^नमस्ते Saarah!/);
});
