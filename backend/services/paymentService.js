const crypto = require('crypto');

// Server-side plans catalog (in Paise: 1 INR = 100 paise)
const PLANS_CATALOG = {
  plan_free: {
    id: 'plan_free',
    name: 'Free Starter Plan',
    price_inr: 0,
    amount_paise: 0,
    interval: 'forever',
    features: [
      'daily_checkins',
      'core_stress_busters',
      'basic_parent_overview'
    ]
  },
  plan_premium: {
    id: 'plan_premium',
    name: 'AlphaCare Family Premium',
    price_inr: 499,
    amount_paise: 49900,
    interval: 'month',
    features: [
      'daily_checkins',
      'core_stress_busters',
      'basic_parent_overview',
      'ai_stress_prediction',
      'counselor_1on1_chat',
      'unlimited_stress_busters',
      'guided_sound_meditations',
      'pdf_wellness_reports'
    ]
  }
};

/**
 * Verify Razorpay HMAC-SHA256 Payment Signature
 * expected = hmac_sha256(order_id + "|" + payment_id, secret)
 */
function verifyPaymentSignature(orderId, paymentId, signature, secret) {
  if (!orderId || !paymentId || !signature || !secret) {
    return false;
  }
  try {
    const data = `${orderId}|${paymentId}`;
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(data)
      .digest('hex');

    const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
    const providedBuffer = Buffer.from(signature, 'utf8');

    if (expectedBuffer.length !== providedBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuffer, providedBuffer);
  } catch (err) {
    return false;
  }
}

/**
 * Verify Razorpay Webhook Signature
 */
function verifyWebhookSignature(rawBody, signature, secret) {
  if (!rawBody || !signature || !secret) {
    return false;
  }
  try {
    const expected = crypto
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('hex');

    const expectedBuffer = Buffer.from(expected, 'utf8');
    const providedBuffer = Buffer.from(signature, 'utf8');

    if (expectedBuffer.length !== providedBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuffer, providedBuffer);
  } catch (err) {
    return false;
  }
}

/**
 * Get plan details strictly from server-side configuration
 */
function getPlanDetails(planId) {
  return PLANS_CATALOG[planId] || null;
}

/**
 * Check if a user has access to a particular feature
 * If PAYMENTS_ENABLED flag is false, all features are granted (test/free tier preview)
 */
async function hasFeature(userId, feature, supabaseClient, paymentsEnabled = false) {
  if (!paymentsEnabled) {
    return true; // Preview mode: full access
  }

  if (!userId || !supabaseClient) {
    return false;
  }

  try {
    const { data: sub, error } = await supabaseClient
      .from('subscriptions')
      .select('plan_id, status, current_period_end')
      .eq('user_id', userId)
      .eq('status', 'active')
      .single();

    if (error || !sub) {
      // Fallback: check free plan features
      const freePlan = PLANS_CATALOG.plan_free;
      return freePlan.features.includes(feature);
    }

    // Verify subscription period is active
    if (new Date(sub.current_period_end) < new Date()) {
      return false;
    }

    const plan = PLANS_CATALOG[sub.plan_id];
    if (!plan) return false;

    return plan.features.includes(feature);
  } catch (err) {
    return false;
  }
}

/**
 * Process incoming Razorpay webhook event with idempotency
 */
async function processWebhookEvent(eventPayload, supabaseClient) {
  if (!eventPayload || !eventPayload.event) {
    return { success: false, reason: 'Invalid payload' };
  }

  const eventType = eventPayload.event;
  const paymentEntity = eventPayload.payload?.payment?.entity;
  const orderId = paymentEntity?.order_id;
  const paymentId = paymentEntity?.id;

  if (supabaseClient) {
    // 1. Idempotency check: see if this event has already been recorded
    const { data: existingLog } = await supabaseClient
      .from('payment_audit_logs')
      .select('id')
      .eq('event_type', eventType)
      .eq('payment_id', paymentId || '')
      .maybeSingle();

    if (existingLog) {
      return { success: true, alreadyProcessed: true };
    }

    // 2. Audit log entry
    await supabaseClient.from('payment_audit_logs').insert({
      event_type: eventType,
      order_id: orderId || null,
      payment_id: paymentId || null,
      payload: eventPayload,
    });

    // 3. Update payment status
    if (eventType === 'payment.captured' && orderId) {
      await supabaseClient
        .from('payments')
        .update({ status: 'captured', razorpay_payment_id: paymentId })
        .eq('razorpay_order_id', orderId);
    } else if (eventType === 'payment.failed' && orderId) {
      await supabaseClient
        .from('payments')
        .update({ status: 'failed', razorpay_payment_id: paymentId })
        .eq('razorpay_order_id', orderId);
    } else if (eventType === 'refund.processed' && paymentId) {
      await supabaseClient
        .from('payments')
        .update({ status: 'refunded' })
        .eq('razorpay_payment_id', paymentId);
    }
  }

  return { success: true, processed: true, eventType };
}

module.exports = {
  PLANS_CATALOG,
  verifyPaymentSignature,
  verifyWebhookSignature,
  getPlanDetails,
  hasFeature,
  processWebhookEvent
};

