/**
 * Checkout Session Completed Handler
 * 
 * Processes checkout.session.completed events from Stripe.
 * This fires when a customer successfully completes checkout.
 */

/**
 * Handles checkout session completion events
 * 
 * @param {import('stripe').Stripe.Event} event - The Stripe event
 * @param {Object} context - Execution context from router
 * @returns {Promise<Object>} Processing result
 */
export async function handleCheckoutCompleted(event, context) {
  const session = event.data.object;
  
  console.log(`[CheckoutCompleted] Processing session ${session.id}`, {
    ...context,
    sessionId: session.id,
    customerId: session.customer,
    customerEmail: session.customer_email || session.customer_details?.email,
    paymentStatus: session.payment_status,
    mode: session.mode,
    amountTotal: session.amount_total,
    currency: session.currency,
  });

  // Handle different checkout modes
  switch (session.mode) {
    case 'subscription':
      return await handleSubscriptionCheckout(session, context);
    case 'payment':
      return await handleOneTimePayment(session, context);
    case 'setup':
      return await handleSetupMode(session, context);
    default:
      console.warn(`[CheckoutCompleted] Unknown checkout mode: ${session.mode}`);
      return { action: 'unknown_mode', mode: session.mode };
  }
}

/**
 * Handles subscription checkout completions
 */
async function handleSubscriptionCheckout(session, context) {
  const {
    id: sessionId,
    customer,
    customer_email,
    customer_details,
    subscription,
    metadata,
  } = session;

  const customerEmail = customer_email || customer_details?.email;

  console.log(`[CheckoutCompleted] Subscription checkout completed`, {
    sessionId,
    customerId: customer,
    email: customerEmail,
    subscriptionId: subscription,
  });

  // ============================================
  // 🔧 INTEGRATION POINT: Database Update
  // ============================================
  // In a real application, you would:
  // 1. Look up user by email or Stripe customer ID
  // 2. Create/update subscription record in your database
  // 3. Provision access to your service
  // 4. Send welcome/confirmation email
  //
  // Example:
  // await db.users.update({
  //   where: { email: customerEmail },
  //   data: {
  //     stripeCustomerId: customer,
  //     subscriptionId: subscription,
  //     subscriptionStatus: 'active',
  //     planId: metadata?.planId,
  //   }
  // });
  //
  // await emailService.send({
  //   to: customerEmail,
  //   template: 'subscription-welcome',
  //   data: { planName: metadata?.planName }
  // });
  // ============================================

  // Simulated database update (for demo purposes)
  const dbUpdate = {
    table: 'users',
    operation: 'update',
    query: { email: customerEmail },
    data: {
      stripe_customer_id: customer,
      subscription_id: subscription,
      subscription_status: 'active',
      plan_id: metadata?.plan_id || 'default',
      updated_at: new Date().toISOString(),
    },
  };

  console.log(`[CheckoutCompleted] Simulated DB update:`, dbUpdate);

  return {
    action: 'subscription_activated',
    customerId: customer,
    email: customerEmail,
    subscriptionId: subscription,
    dbUpdate,
  };
}

/**
 * Handles one-time payment checkout completions
 */
async function handleOneTimePayment(session, context) {
  const {
    id: sessionId,
    customer,
    customer_email,
    customer_details,
    payment_intent,
    amount_total,
    currency,
    metadata,
  } = session;

  const customerEmail = customer_email || customer_details?.email;
  const amountFormatted = formatAmount(amount_total, currency);

  console.log(`[CheckoutCompleted] One-time payment completed`, {
    sessionId,
    customerId: customer,
    email: customerEmail,
    paymentIntent: payment_intent,
    amount: amountFormatted,
  });

  // ============================================
  // 🔧 INTEGRATION POINT: Order Fulfillment
  // ============================================
  // In a real application, you would:
  // 1. Create order record in your database
  // 2. Trigger fulfillment (digital delivery, shipping, etc.)
  // 3. Send receipt/confirmation email
  //
  // Example:
  // const order = await db.orders.create({
  //   customerId: customer,
  //   email: customerEmail,
  //   paymentIntentId: payment_intent,
  //   amount: amount_total,
  //   currency,
  //   status: 'paid',
  //   items: metadata?.items ? JSON.parse(metadata.items) : [],
  // });
  //
  // await fulfillmentService.fulfill(order);
  // ============================================

  // Simulated order creation
  const order = {
    id: `order_${Date.now()}`,
    customer_id: customer,
    email: customerEmail,
    payment_intent_id: payment_intent,
    amount: amount_total,
    currency,
    status: 'paid',
    created_at: new Date().toISOString(),
  };

  console.log(`[CheckoutCompleted] Created order:`, order);

  return {
    action: 'payment_completed',
    customerId: customer,
    email: customerEmail,
    paymentIntent: payment_intent,
    amount: amountFormatted,
    order,
  };
}

/**
 * Handles setup mode checkout completions (saving payment method)
 */
async function handleSetupMode(session, context) {
  const {
    id: sessionId,
    customer,
    customer_email,
    customer_details,
    setup_intent,
  } = session;

  const customerEmail = customer_email || customer_details?.email;

  console.log(`[CheckoutCompleted] Setup mode completed - payment method saved`, {
    sessionId,
    customerId: customer,
    email: customerEmail,
    setupIntent: setup_intent,
  });

  // ============================================
  // 🔧 INTEGRATION POINT: Payment Method Saved
  // ============================================
  // In a real application, you would:
  // 1. Update customer record with saved payment method
  // 2. Enable features that require saved payment (e.g., usage-based billing)
  // ============================================

  return {
    action: 'payment_method_saved',
    customerId: customer,
    email: customerEmail,
    setupIntent: setup_intent,
  };
}

/**
 * Formats amount with currency symbol
 */
function formatAmount(amount, currency) {
  const formatter = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency?.toUpperCase() || 'USD',
  });
  return formatter.format(amount / 100);
}

