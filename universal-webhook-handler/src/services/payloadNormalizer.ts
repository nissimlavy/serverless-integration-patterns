import { NormalizedWebhookPayload, WebhookConfig } from '../types';

export class PayloadNormalizer {
  /**
   * Normalizes webhook payloads from various services to internal format
   */
  static normalize(
    rawPayload: Record<string, any>,
    sourceService: string,
    config?: WebhookConfig
  ): NormalizedWebhookPayload {
    // Use service-specific normalizers if available
    const normalizer = this.getNormalizer(sourceService);
    
    if (normalizer) {
      return normalizer(rawPayload);
    }
    
    // Default normalization - try to extract common fields
    return this.defaultNormalize(rawPayload, sourceService);
  }

  /**
   * Gets service-specific normalizer
   */
  private static getNormalizer(sourceService: string): ((payload: Record<string, any>) => NormalizedWebhookPayload) | null {
    const normalizers: Record<string, (payload: Record<string, any>) => NormalizedWebhookPayload> = {
      stripe: this.normalizeStripe,
      github: this.normalizeGithub,
      shopify: this.normalizeShopify,
      sendgrid: this.normalizeSendgrid,
      twilio: this.normalizeTwilio,
    };
    
    return normalizers[sourceService.toLowerCase()] || null;
  }

  /**
   * Default normalization - extracts common fields
   */
  private static defaultNormalize(
    payload: Record<string, any>,
    sourceService: string
  ): NormalizedWebhookPayload {
    return {
      event_id: payload.id || payload.event_id || payload.eventId || this.generateEventId(),
      event_type: payload.type || payload.event_type || payload.eventType || payload.event || 'unknown',
      source_service: sourceService,
      timestamp: payload.timestamp || payload.created_at || payload.createdAt || new Date().toISOString(),
      data: payload.data || payload.payload || payload,
      metadata: {
        original_type: payload.type || payload.event_type,
        normalized_at: new Date().toISOString(),
      },
    };
  }

  /**
   * Stripe webhook normalization
   */
  private static normalizeStripe(payload: Record<string, any>): NormalizedWebhookPayload {
    return {
      event_id: payload.id,
      event_type: payload.type,
      source_service: 'stripe',
      timestamp: new Date(payload.created * 1000).toISOString(),
      data: payload.data?.object || payload.data || payload,
      metadata: {
        api_version: payload.api_version,
        livemode: payload.livemode,
      },
    };
  }

  /**
   * GitHub webhook normalization
   */
  private static normalizeGithub(payload: Record<string, any>): NormalizedWebhookPayload {
    return {
      event_id: payload.zen || PayloadNormalizer.generateEventId(),
      event_type: payload.action ? `${payload.action}_${payload.ref || payload.issue?.number || 'event'}` : 'webhook',
      source_service: 'github',
      timestamp: payload.repository?.updated_at || new Date().toISOString(),
      data: payload,
      metadata: {
        repository: payload.repository?.full_name,
        sender: payload.sender?.login,
      },
    };
  }

  /**
   * Shopify webhook normalization
   */
  private static normalizeShopify(payload: Record<string, any>): NormalizedWebhookPayload {
    return {
      event_id: payload.id?.toString() || PayloadNormalizer.generateEventId(),
      event_type: payload.event || 'shopify_event',
      source_service: 'shopify',
      timestamp: payload.created_at || payload.updated_at || new Date().toISOString(),
      data: payload,
      metadata: {
        shop_domain: payload.shop_domain || payload.shop,
      },
    };
  }

  /**
   * SendGrid webhook normalization
   */
  private static normalizeSendgrid(payload: Record<string, any>): NormalizedWebhookPayload {
    // SendGrid sends arrays of events
    if (Array.isArray(payload)) {
      return PayloadNormalizer.normalizeSendgrid(payload[0]);
    }
    
    return {
      event_id: payload.sg_event_id || payload.sg_message_id || PayloadNormalizer.generateEventId(),
      event_type: payload.event || 'email_event',
      source_service: 'sendgrid',
      timestamp: payload.timestamp?.toString() || new Date().toISOString(),
      data: payload,
      metadata: {
        email: payload.email,
        category: payload.category,
      },
    };
  }

  /**
   * Twilio webhook normalization
   */
  private static normalizeTwilio(payload: Record<string, any>): NormalizedWebhookPayload {
    return {
      event_id: payload.MessageSid || payload.CallSid || PayloadNormalizer.generateEventId(),
      event_type: payload.EventType || payload.CallStatus || 'twilio_event',
      source_service: 'twilio',
      timestamp: new Date().toISOString(),
      data: payload,
      metadata: {
        account_sid: payload.AccountSid,
      },
    };
  }

  /**
   * Generates a unique event ID
   */
  private static generateEventId(): string {
    return `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}

