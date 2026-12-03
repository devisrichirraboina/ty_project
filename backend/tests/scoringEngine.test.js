const test = require('node:test');
const assert = require('node:assert');
const { calculateRisk } = require('../services/scoringEngine');
const { authenticateUser } = require('../middleware/authMiddleware');

test('Scoring Engine - Low Risk Calculation', () => {
  // Array of healthy answers
  const answers = [];
  for (let q = 1; q <= 51; q++) {
    answers.push({ q, frequency: 'Never' });
  }

  const result = calculateRisk(answers);
  assert.ok(result);
  assert.ok(result.raw_total !== undefined);
  assert.ok(result.final_risk_level !== undefined);
  assert.strictEqual(result.override_triggered, false);
});

test('Scoring Engine - Critical Flag Triggers', () => {
  // Q47: hopelessness indicator with frequency: 'Almost Always' (val: 3 >= 2)
  const answers = [
    { q: 47, frequency: 'Almost Always' }
  ];

  const result = calculateRisk(answers);
  assert.ok(result);
  assert.strictEqual(result.override_triggered, true);
  assert.strictEqual(result.final_risk_level, 'Critical');
  assert.strictEqual(result.requires_human_review, true);
});

test('Auth Middleware - Rejects missing Authorization header', async () => {
  const req = {
    headers: {}
  };
  let statusCode = null;
  let jsonResponse = null;
  const res = {
    status: (code) => {
      statusCode = code;
      return {
        json: (data) => {
          jsonResponse = data;
        }
      };
    }
  };
  let nextCalled = false;
  const next = () => { nextCalled = true; };

  await authenticateUser(req, res, next);
  assert.strictEqual(statusCode, 401);
  assert.strictEqual(nextCalled, false);
  assert.ok(jsonResponse.error.includes('Missing or malformed'));
});

test('Auth Middleware - Rejects invalid or empty Bearer token', async () => {
  const req = {
    headers: {
      authorization: 'Bearer '
    }
  };
  let statusCode = null;
  let jsonResponse = null;
  const res = {
    status: (code) => {
      statusCode = code;
      return {
        json: (data) => {
          jsonResponse = data;
        }
      };
    }
  };
  let nextCalled = false;
  const next = () => { nextCalled = true; };

  await authenticateUser(req, res, next);
  assert.strictEqual(statusCode, 401);
  assert.strictEqual(nextCalled, false);
});

test('Questionnaire Score API Calculation Logic verification', () => {
  // Simulate POST /api/questionnaire/score payload
  const reqBody = {
    answers: [
      { q: 1, frequency: 1 },
      { q: 2, frequency: 1 },
      { q: 8, frequency: 0 },
      { q: 29, frequency: 2 } // Triggers bullying critical flag
    ]
  };

  const scoreResult = calculateRisk(reqBody.answers);
  assert.ok(scoreResult);
  assert.strictEqual(scoreResult.override_triggered, true);
  assert.strictEqual(scoreResult.final_risk_level, 'Critical');
  assert.ok(scoreResult.flagged_questions.some(f => f.q === 29));
});
