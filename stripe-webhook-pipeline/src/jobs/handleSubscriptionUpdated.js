/**
 * Subscription Updated Handler
 * 
 * Processes subscription lifecycle events from Stripe.
 * Handles creation, updates, cancellation, and trial endings.
 */

/**
 * Handles subscription lifecycle events
 * 
 * @param {import('stripe').Stripe.Event} event - The Stripe event
 * @param {Object} context - Execution context from router
 * @returns {Promise<Object>} Processing result
 */
export async function handleSubscriptionUpdated(event, context) {
  const subscription = event.data.object;
  const previousAttributes = event.data.previous_attributes;
  
  console.log(`[SubscriptionUpdated] Processing ${event.type}`, {
    ...context,
    subscriptionId: subscription.id,
    customerId: subscription.customer,
    status: subscription.status,
    currentPeriodEnd: new Date(subscription.current_period_end * 1000).toISOString(),
  });

  // Route to specific handler based on event type
  switch (event.type) {
    case 'customer.subscription.created':
      return await handleSubscriptionCreated(subscription, context);
    
    case 'customer.subscription.updated':
      return await handleSubscriptionChange(subscription, previousAttributes, context);
    
    case 'customer.subscription.deleted':
      return await handleSubscriptionDeleted(subscription, context);
    
    case 'customer.subscription.paused':
      return await handleSubscriptionPaused(subscription, context);
    
    case 'customer.subscription.resumed':
      return await handleSubscriptionResumed(subscription, context);
    
    case 'customer.subscription.trial_will_end':
      return await handleTrialEnding(subscription, context);
    
    default:
      console.warn(`[SubscriptionUpdated] Unhandled event type: ${event.type}`);
      return { action: 'unhandled', eventType: event.type };
  }
}

/**
 * Handles new subscription creation
 */
async function handleSubscriptionCreated(subscription, context) {
  const { id, customer, status, items, metadata } = subscription;
  
  // Extract plan details from subscription items
  const plans = items.data.map(item => ({
    priceId: item.price.id,
    productId: item.price.product,
    quantity: item.quantity,
    interval: item.price.recurring?.interval,
  }));

  console.log(`[SubscriptionUpdated] New subscription created`, {
    subscriptionId: id,
    customerId: customer,
    status,
    plans,
  });

  // ============================================
  // 🔧 INTEGRATION POINT: Subscription Created
  // ============================================
  // await db.subscriptions.create({
  //   stripeSubscriptionId: id,
  //   stripeCustomerId: customer,
  //   status,
  //   plans,
  //   metadata,
  // });
  //
  // await provisioningService.enableAccess(customer, plans);
  // await emailService.sendWelcome(customer);
  // ============================================

  const dbRecord = {
    table: 'subscriptions',
    operation: 'insert',
    data: {
      stripe_subscription_id: id,
      stripe_customer_id: customer,
      status,
      plans: JSON.stringify(plans),
      created_at: new Date().toISOString(),
    },
  };

  console.log(`[SubscriptionUpdated] Simulated DB insert:`, dbRecord);

  return {
    action: 'subscription_created',
    subscriptionId: id,
    customerId: customer,
    status,
    plans,
    dbRecord,
  };
}

/**
 * Handles subscription updates (plan changes, status changes, etc.)
 */
async function handleSubscriptionChange(subscription, previousAttributes, context) {
  const { id, customer, status, cancel_at_period_end } = subscription;
  
  // Determine what changed
  const changes = [];
  
  if (previousAttributes?.status !== undefined) {
    changes.push({
      field: 'status',
      from: previousAttributes.status,
      to: status,
    });
  }
  
  if (previousAttributes?.cancel_at_period_end !== undefined) {
    changes.push({
      field: 'cancel_at_period_end',
      from: previousAttributes.cancel_at_period_end,
      to: cancel_at_period_end,
    });
  }
  
  if (previousAttributes?.items !== undefined) {
    changes.push({
      field: 'items',
      from: 'previous_items',
      to: 'new_items',
    });
  }

  console.log(`[SubscriptionUpdated] Subscription updated`, {
    subscriptionId: id,
    customerId: customer,
    currentStatus: status,
    changes,
  });

  // Handle specific status transitions
  if (status === 'past_due') {
    return await handlePastDue(subscription, context);
  }
  
  if (status === 'unpaid') {
    return await handleUnpaid(subscription, context);
  }
  
  if (cancel_at_period_end && !previousAttributes?.cancel_at_period_end) {
    return await handleCancellationScheduled(subscription, context);
  }

  // ============================================
  // 🔧 INTEGRATION POINT: Subscription Updated
  // ============================================
  // await db.subscriptions.update({
  //   where: { stripeSubscriptionId: id },
  //   data: { status, updatedAt: new Date() }
  // });
  // ============================================

  const dbUpdate = {
    table: 'subscriptions',
    operation: 'update',
    query: { stripe_subscription_id: id },
    data: {
      status,
      cancel_at_period_end,
      updated_at: new Date().toISOString(),
    },
  };

  console.log(`[SubscriptionUpdated] Simulated DB update:`, dbUpdate);

  return {
    action: 'subscription_updated',
    subscriptionId: id,
    customerId: customer,
    status,
    changes,
    dbUpdate,
  };
}

/**
 * Handles subscription deletion/cancellation
 */
async function handleSubscriptionDeleted(subscription, context) {
  const { id, customer, canceled_at } = subscription;

  console.log(`[SubscriptionUpdated] Subscription canceled`, {
    subscriptionId: id,
    customerId: customer,
    canceledAt: canceled_at ? new Date(canceled_at * 1000).toISOString() : null,
  });

  // ============================================
  // 🔧 INTEGRATION POINT: Subscription Canceled
  // ============================================
  // await db.subscriptions.update({
  //   where: { stripeSubscriptionId: id },
  //   data: { status: 'canceled', canceledAt: new Date() }
  // });
  //
  // await provisioningService.revokeAccess(customer);
  // await emailService.sendCancellationConfirmation(customer);
  // ============================================

  const dbUpdate = {
    table: 'subscriptions',
    operation: 'update',
    query: { stripe_subscription_id: id },
    data: {
      status: 'canceled',
      canceled_at: new Date().toISOString(),
    },
  };

  console.log(`[SubscriptionUpdated] Simulated DB update:`, dbUpdate);

  return {
    action: 'subscription_canceled',
    subscriptionId: id,
    customerId: customer,
    dbUpdate,
  };
}

/**
 * Handles subscription pause
 */
async function handleSubscriptionPaused(subscription, context) {
  const { id, customer, pause_collection } = subscription;

  console.log(`[SubscriptionUpdated] Subscription paused`, {
    subscriptionId: id,
    customerId: customer,
    pauseCollection: pause_collection,
  });

  return {
    action: 'subscription_paused',
    subscriptionId: id,
    customerId: customer,
    pauseCollection: pause_collection,
  };
}

/**
 * Handles subscription resume
 */
async function handleSubscriptionResumed(subscription, context) {
  const { id, customer, status } = subscription;

  console.log(`[SubscriptionUpdated] Subscription resumed`, {
    subscriptionId: id,
    customerId: customer,
    status,
  });

  return {
    action: 'subscription_resumed',
    subscriptionId: id,
    customerId: customer,
    status,
  };
}

/**
 * Handles trial ending notification (sent 3 days before trial ends)
 */
async function handleTrialEnding(subscription, context) {
  const { id, customer, trial_end } = subscription;
  
  const trialEndDate = new Date(trial_end * 1000);

  console.log(`[SubscriptionUpdated] Trial ending soon`, {
    subscriptionId: id,
    customerId: customer,
    trialEnd: trialEndDate.toISOString(),
  });

  // ============================================
  // 🔧 INTEGRATION POINT: Trial Ending
  // ============================================
  // This is a great time to send a reminder email
  // await emailService.sendTrialEndingReminder(customer, {
  //   trialEndDate,
  //   daysRemaining: 3,
  // });
  // ============================================

  return {
    action: 'trial_ending',
    subscriptionId: id,
    customerId: customer,
    trialEndDate: trialEndDate.toISOString(),
    daysRemaining: Math.ceil((trialEndDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
  };
}

/**
 * Handles past due subscriptions
 */
async function handlePastDue(subscription, context) {
  const { id, customer } = subscription;

  console.log(`[SubscriptionUpdated] Subscription is past due`, {
    subscriptionId: id,
    customerId: customer,
  });

  // ============================================
  // 🔧 INTEGRATION POINT: Payment Failed
  // ============================================
  // await emailService.sendPaymentFailedNotice(customer);
  // await db.subscriptions.update({
  //   where: { stripeSubscriptionId: id },
  //   data: { status: 'past_due', pastDueAt: new Date() }
  // });
  // ============================================

  return {
    action: 'subscription_past_due',
    subscriptionId: id,
    customerId: customer,
    requiresAction: true,
  };
}

/**
 * Handles unpaid subscriptions (final state before cancellation)
 */
async function handleUnpaid(subscription, context) {
  const { id, customer } = subscription;

  console.log(`[SubscriptionUpdated] Subscription is unpaid`, {
    subscriptionId: id,
    customerId: customer,
  });

  return {
    action: 'subscription_unpaid',
    subscriptionId: id,
    customerId: customer,
    requiresAction: true,
    willCancel: true,
  };
}

/**
 * Handles scheduled cancellation
 */
async function handleCancellationScheduled(subscription, context) {
  const { id, customer, cancel_at, current_period_end } = subscription;
  
  const cancelDate = new Date((cancel_at || current_period_end) * 1000);

  console.log(`[SubscriptionUpdated] Cancellation scheduled`, {
    subscriptionId: id,
    customerId: customer,
    cancelAt: cancelDate.toISOString(),
  });

  // ============================================
  // 🔧 INTEGRATION POINT: Cancellation Scheduled
  // ============================================
  // await emailService.sendCancellationScheduled(customer, {
  //   cancelDate,
  //   accessUntil: cancelDate,
  // });
  // ============================================

  return {
    action: 'cancellation_scheduled',
    subscriptionId: id,
    customerId: customer,
    cancelAt: cancelDate.toISOString(),
  };
}

