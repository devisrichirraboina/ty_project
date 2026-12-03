const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const {
  PLANS_CATALOG,
  verifyPaymentSignature,
  verifyWebhookSignature,
  getPlanDetails,
  hasFeature,
  processWebhookEvent
} = require('../services/paymentService');

const TEST_SECRET = 'test_razorpay_secret_key_12345';

test('Payment Service - Valid HMAC-SHA256 signature verification succeeds', () => {
  const orderId = 'order_9A33XWu170gUtm';
  const paymentId = 'pay_29Ae07wUrAGwFc';

  // Compute expected HMAC
  const expectedSignature = crypto
    .createHmac('sha256', TEST_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const isValid = verifyPaymentSignature(orderId, paymentId, expectedSignature, TEST_SECRET);
  assert.strictEqual(isValid, true, 'Valid signature should verify successfully');
});

test('Payment Service - Tampered signature is rejected', () => {
  const orderId = 'order_9A33XWu170gUtm';
  const paymentId = 'pay_29Ae07wUrAGwFc';
  const tamperedSignature = 'a'.repeat(64);

  const isValid = verifyPaymentSignature(orderId, paymentId, tamperedSignature, TEST_SECRET);
  assert.strictEqual(isValid, false, 'Tampered signature must be rejected');
});

test('Payment Service - Missing or empty parameters safely return false without throwing', () => {
  assert.strictEqual(verifyPaymentSignature(null, 'pay_123', 'sig', TEST_SECRET), false);
  assert.strictEqual(verifyPaymentSignature('ord_123', null, 'sig', TEST_SECRET), false);
  assert.strictEqual(verifyPaymentSignature('ord_123', 'pay_123', '', TEST_SECRET), false);
  assert.strictEqual(verifyPaymentSignature('ord_123', 'pay_123', 'sig', null), false);
});

test('Payment Service - Webhook signature verification succeeds with correct secret', () => {
  const webhookBody = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: 'pay_test_999', order_id: 'order_test_999' } } }
  });

  const validWebhookSig = crypto
    .createHmac('sha256', TEST_SECRET)
    .update(webhookBody)
    .digest('hex');

  const isVerified = verifyWebhookSignature(webhookBody, validWebhookSig, TEST_SECRET);
  assert.strictEqual(isVerified, true);

  const isTampered = verifyWebhookSignature(webhookBody, 'invalid_sig', TEST_SECRET);
  assert.strictEqual(isTampered, false);
});

test('Payment Service - Server-side pricing integrity: plan prices cannot be overridden', () => {
  const freePlan = getPlanDetails('plan_free');
  assert.ok(freePlan);
  assert.strictEqual(freePlan.price_inr, 0);
  assert.strictEqual(freePlan.amount_paise, 0);

  const premiumPlan = getPlanDetails('plan_premium');
  assert.ok(premiumPlan);
  assert.strictEqual(premiumPlan.price_inr, 499);
  assert.strictEqual(premiumPlan.amount_paise, 49900);

  // Non-existent plan returns null
  assert.strictEqual(getPlanDetails('fake_hacked_plan'), null);
});

test('Payment Service - Idempotent webhook handling with mock client', async () => {
  const recordedLogs = [];
  const updatedPayments = [];

  const mockSupabase = {
    from: (table) => {
      if (table === 'payment_audit_logs') {
        return {
          select: () => ({
            eq: (col1, val1) => ({
              eq: (col2, val2) => ({
                maybeSingle: async () => {
                  const found = recordedLogs.find(l => l.event_type === val1 && l.payment_id === val2);
                  return { data: found || null };
                }
              })
            })
          }),
          insert: async (data) => {
            recordedLogs.push(data);
            return { error: null };
          }
        };
      }
      if (table === 'payments') {
        return {
          update: (fields) => ({
            eq: (col, val) => {
              updatedPayments.push({ ...fields, matchedCol: col, matchedVal: val });
              return Promise.resolve({ error: null });
            }
          })
        };
      }
      return {};
    }
  };

  const sampleEvent = {
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_idempotent_test_001',
          order_id: 'order_idempotent_test_001'
        }
      }
    }
  };

  // First execution: should process
  const firstRun = await processWebhookEvent(sampleEvent, mockSupabase);
  assert.strictEqual(firstRun.success, true);
  assert.strictEqual(firstRun.processed, true);
  assert.strictEqual(recordedLogs.length, 1);
  assert.strictEqual(updatedPayments.length, 1);
  assert.strictEqual(updatedPayments[0].status, 'captured');

  // Second execution with identical event: should detect alreadyProcessed
  const secondRun = await processWebhookEvent(sampleEvent, mockSupabase);
  assert.strictEqual(secondRun.success, true);
  assert.strictEqual(secondRun.alreadyProcessed, true);
  // Logs and updates should NOT be duplicated
  assert.strictEqual(recordedLogs.length, 1);
  assert.strictEqual(updatedPayments.length, 1);
});

test('Payment Service - hasFeature grants preview access when PAYMENTS_ENABLED is false', async () => {
  const hasCounselor = await hasFeature('user_123', 'counselor_1on1_chat', null, false);
  assert.strictEqual(hasCounselor, true, 'When payments are disabled, preview access is granted');
});

