/**
 * Tests for PayloadNormalizer service
 */

import { PayloadNormalizer } from '../src/services/payloadNormalizer';

describe('PayloadNormalizer', () => {
  describe('normalize', () => {
    describe('Stripe normalization', () => {
      test('should normalize Stripe webhook payload', () => {
        const payload = {
          id: 'evt_123456789',
          type: 'customer.created',
          created: 1705312800,
          api_version: '2023-10-16',
          livemode: false,
          data: {
            object: {
              id: 'cus_123',
              email: 'test@example.com',
            },
          },
        };

        const result = PayloadNormalizer.normalize(payload, 'stripe');

        expect(result.event_id).toBe('evt_123456789');
        expect(result.event_type).toBe('customer.created');
        expect(result.source_service).toBe('stripe');
        expect(result.data).toEqual({ id: 'cus_123', email: 'test@example.com' });
        expect(result.metadata?.api_version).toBe('2023-10-16');
        expect(result.metadata?.livemode).toBe(false);
      });

      test('should handle Stripe payload without nested data.object', () => {
        const payload = {
          id: 'evt_789',
          type: 'account.updated',
          created: 1705312800,
          data: { some: 'data' },
        };

        const result = PayloadNormalizer.normalize(payload, 'stripe');

        expect(result.event_id).toBe('evt_789');
        expect(result.data).toEqual({ some: 'data' });
      });
    });

    describe('GitHub normalization', () => {
      test('should normalize GitHub webhook payload', () => {
        const payload = {
          action: 'opened',
          issue: { number: 42 },
          repository: {
            full_name: 'user/repo',
            updated_at: '2024-01-15T10:00:00Z',
          },
          sender: { login: 'testuser' },
        };

        const result = PayloadNormalizer.normalize(payload, 'github');

        expect(result.event_type).toBe('opened_42');
        expect(result.source_service).toBe('github');
        expect(result.metadata?.repository).toBe('user/repo');
        expect(result.metadata?.sender).toBe('testuser');
      });

      test('should handle GitHub push event', () => {
        const payload = {
          ref: 'refs/heads/main',
          action: 'pushed',
          repository: { full_name: 'user/repo' },
        };

        const result = PayloadNormalizer.normalize(payload, 'github');

        expect(result.event_type).toBe('pushed_refs/heads/main');
      });
    });

    describe('Shopify normalization', () => {
      test('should normalize Shopify webhook payload', () => {
        const payload = {
          id: 12345678,
          event: 'orders/create',
          created_at: '2024-01-15T10:00:00Z',
          shop_domain: 'myshop.myshopify.com',
        };

        const result = PayloadNormalizer.normalize(payload, 'shopify');

        expect(result.event_id).toBe('12345678');
        expect(result.event_type).toBe('orders/create');
        expect(result.source_service).toBe('shopify');
        expect(result.metadata?.shop_domain).toBe('myshop.myshopify.com');
      });
    });

    describe('SendGrid normalization', () => {
      test('should normalize SendGrid webhook payload', () => {
        const payload = {
          sg_event_id: 'sendgrid_evt_123',
          event: 'delivered',
          email: 'recipient@example.com',
          category: ['marketing'],
          timestamp: '1705312800',
        };

        const result = PayloadNormalizer.normalize(payload, 'sendgrid');

        expect(result.event_id).toBe('sendgrid_evt_123');
        expect(result.event_type).toBe('delivered');
        expect(result.source_service).toBe('sendgrid');
        expect(result.metadata?.email).toBe('recipient@example.com');
      });

      test('should handle SendGrid array payload', () => {
        const payload = [
          {
            sg_event_id: 'first_event',
            event: 'open',
            email: 'test@example.com',
          },
          {
            sg_event_id: 'second_event',
            event: 'click',
          },
        ];

        const result = PayloadNormalizer.normalize(payload, 'sendgrid');

        // Should normalize first event in array
        expect(result.event_id).toBe('first_event');
        expect(result.event_type).toBe('open');
      });
    });

    describe('Twilio normalization', () => {
      test('should normalize Twilio SMS webhook payload', () => {
        const payload = {
          MessageSid: 'SM123456789',
          AccountSid: 'AC123',
          EventType: 'message.delivered',
        };

        const result = PayloadNormalizer.normalize(payload, 'twilio');

        expect(result.event_id).toBe('SM123456789');
        expect(result.event_type).toBe('message.delivered');
        expect(result.source_service).toBe('twilio');
        expect(result.metadata?.account_sid).toBe('AC123');
      });

      test('should normalize Twilio call webhook payload', () => {
        const payload = {
          CallSid: 'CA987654321',
          AccountSid: 'AC123',
          CallStatus: 'completed',
        };

        const result = PayloadNormalizer.normalize(payload, 'twilio');

        expect(result.event_id).toBe('CA987654321');
        expect(result.event_type).toBe('completed');
      });
    });

    describe('Default normalization', () => {
      test('should normalize unknown service with default logic', () => {
        const payload = {
          id: 'custom_123',
          type: 'custom.event',
          data: { foo: 'bar' },
          timestamp: '2024-01-15T10:00:00Z',
        };

        const result = PayloadNormalizer.normalize(payload, 'custom-service');

        expect(result.event_id).toBe('custom_123');
        expect(result.event_type).toBe('custom.event');
        expect(result.source_service).toBe('custom-service');
        expect(result.data).toEqual({ foo: 'bar' });
      });

      test('should handle payload with event_id field', () => {
        const payload = {
          event_id: 'evt_abc123',
          event_type: 'user.created',
        };

        const result = PayloadNormalizer.normalize(payload, 'unknown');

        expect(result.event_id).toBe('evt_abc123');
        expect(result.event_type).toBe('user.created');
      });

      test('should generate event_id when missing', () => {
        const payload = {
          type: 'some.event',
          data: {},
        };

        const result = PayloadNormalizer.normalize(payload, 'unknown');

        expect(result.event_id).toMatch(/^evt_\d+_[a-z0-9]+$/);
      });

      test('should use "unknown" type when event type is missing', () => {
        const payload = {
          id: 'test_123',
          data: { some: 'data' },
        };

        const result = PayloadNormalizer.normalize(payload, 'unknown');

        expect(result.event_type).toBe('unknown');
      });

      test('should include metadata with normalized_at timestamp', () => {
        const payload = { id: 'test' };

        const result = PayloadNormalizer.normalize(payload, 'unknown');

        expect(result.metadata?.normalized_at).toBeDefined();
        expect(new Date(result.metadata!.normalized_at!)).toBeInstanceOf(Date);
      });
    });

    describe('Case insensitivity', () => {
      test('should handle uppercase service names', () => {
        const payload = {
          id: 'evt_123',
          type: 'test.event',
          created: 1705312800,
        };

        const result = PayloadNormalizer.normalize(payload, 'STRIPE');

        expect(result.source_service).toBe('stripe');
      });

      test('should handle mixed case service names', () => {
        const payload = {
          action: 'opened',
          repository: { full_name: 'user/repo' },
        };

        const result = PayloadNormalizer.normalize(payload, 'GitHub');

        expect(result.source_service).toBe('github');
      });
    });
  });
});

