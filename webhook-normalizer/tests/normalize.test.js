/**
 * Tests for the webhook normalization engine
 */

import { jest } from '@jest/globals';
import { 
  normalize, 
  validate, 
  normalizePhone, 
  normalizeEmail,
  normalizeDate,
  registerMapper,
  getRegisteredMappers,
} from '../src/normalize.js';
import { detectType, registerType, getRegisteredTypes } from '../src/detectType.js';

describe('detectType', () => {
  describe('Type A (Stripe-style) detection', () => {
    test('should detect Stripe-style payload', () => {
      const payload = {
        id: 'evt_123',
        object: 'event',
        type: 'customer.created',
        data: {
          object: {
            id: 'cus_123',
            email: 'test@example.com',
          },
        },
      };

      const result = detectType(payload);
      expect(result.type).toBe('typeA');
      expect(result.confidence).toBeGreaterThan(50);
    });

    test('should have high confidence for complete Stripe payload', () => {
      const payload = {
        id: 'evt_1234567890',
        object: 'event',
        type: 'customer.subscription.created',
        created: 1705312800,
        livemode: false,
        data: {
          object: {
            id: 'sub_123',
          },
        },
      };

      const result = detectType(payload);
      expect(result.type).toBe('typeA');
      expect(result.confidence).toBeGreaterThanOrEqual(90);
    });
  });

  describe('Type B (HubSpot-style) detection', () => {
    test('should detect HubSpot-style payload', () => {
      const payload = {
        subscriptionType: 'contact.creation',
        portalId: 12345,
        objectId: 67890,
        properties: {
          email: { value: 'test@example.com' },
        },
      };

      const result = detectType(payload);
      expect(result.type).toBe('typeB');
      expect(result.confidence).toBeGreaterThan(50);
    });
  });

  describe('Type C (Generic) detection', () => {
    test('should detect generic flat payload', () => {
      const payload = {
        email: 'test@example.com',
        first_name: 'John',
        last_name: 'Doe',
      };

      const result = detectType(payload);
      expect(result.type).toBe('typeC');
      expect(result.confidence).toBeGreaterThan(30);
    });
  });

  describe('Unknown type detection', () => {
    test('should return unknown for unrecognized payload', () => {
      const payload = {
        foo: 'bar',
        baz: 123,
      };

      const result = detectType(payload);
      expect(result.confidence).toBeLessThan(50);
    });

    test('should return error for invalid payload', () => {
      const result = detectType(null);
      expect(result.type).toBeNull();
      expect(result.error).toBeDefined();
    });
  });

  describe('registerType', () => {
    test('should register custom type', () => {
      registerType('typeD', {
        requiredKeys: ['customField'],
        confidence: (payload) => payload.customField ? 100 : 0,
      });

      expect(getRegisteredTypes()).toContain('typeD');
    });
  });
});

describe('normalize', () => {
  describe('Type A normalization', () => {
    test('should normalize Stripe-style payload', () => {
      const payload = {
        id: 'evt_123',
        object: 'event',
        type: 'customer.created',
        created: 1705312800,
        data: {
          object: {
            id: 'cus_456',
            email: 'JOHN.DOE@EXAMPLE.COM',
            name: 'John Doe',
            phone: '+1-555-123-4567',
            created: 1705312800,
          },
        },
      };

      const result = normalize(payload);

      expect(result.success).toBe(true);
      expect(result.normalized.id).toBe('cus_456');
      expect(result.normalized.name).toBe('John Doe');
      expect(result.normalized.email).toBe('john.doe@example.com');
      expect(result.normalized.phone).toBe('15551234567');
      expect(result.normalized.source).toBe('stripe');
    });
  });

  describe('Type B normalization', () => {
    test('should normalize HubSpot-style payload', () => {
      const payload = {
        subscriptionType: 'contact.creation',
        portalId: 12345,
        objectId: 67890,
        occurredAt: 1705312800000,
        properties: {
          email: { value: 'jane.smith@example.com' },
          firstname: { value: 'Jane' },
          lastname: { value: 'Smith' },
          phone: { value: '555-987-6543' },
        },
      };

      const result = normalize(payload);

      expect(result.success).toBe(true);
      expect(result.normalized.id).toBe('67890');
      expect(result.normalized.name).toBe('Jane Smith');
      expect(result.normalized.email).toBe('jane.smith@example.com');
      expect(result.normalized.phone).toBe('5559876543');
      expect(result.normalized.source).toBe('hubspot');
    });
  });

  describe('Type C normalization', () => {
    test('should normalize generic flat payload', () => {
      const payload = {
        email: 'bob@example.com',
        first_name: 'Bob',
        last_name: 'Wilson',
        phone: '(555) 246-8135',
        created_at: '2024-01-15T14:30:00Z',
        tags: ['enterprise', 'demo'],
      };

      const result = normalize(payload);

      expect(result.success).toBe(true);
      expect(result.normalized.name).toBe('Bob Wilson');
      expect(result.normalized.email).toBe('bob@example.com');
      expect(result.normalized.phone).toBe('5552468135');
      expect(result.normalized.tags).toContain('enterprise');
    });
  });

  describe('Force type option', () => {
    test('should use forced type instead of detecting', () => {
      const payload = {
        email: 'test@example.com',
        first_name: 'Test',
      };

      const result = normalize(payload, { forceType: 'typeC' });

      expect(result.success).toBe(true);
      expect(result.type).toBe('typeC');
    });
  });

  describe('Invalid payloads', () => {
    test('should fail for unknown type', () => {
      const result = normalize({}, { forceType: 'typeXYZ' });

      expect(result.success).toBe(false);
      expect(result.error).toContain('No mapper found');
    });
  });
});

describe('validate', () => {
  test('should pass valid normalized payload', () => {
    const payload = {
      id: 'test_123',
      name: 'John Doe',
      email: 'john@example.com',
      phone: '5551234567',
      createdAt: '2024-01-15T10:00:00.000Z',
      tags: ['test'],
    };

    const result = validate(payload);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  test('should fail for missing required fields', () => {
    const payload = {
      id: 'test_123',
      // missing name and email
      createdAt: '2024-01-15T10:00:00.000Z',
    };

    const result = validate(payload);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.field === 'name')).toBe(true);
    expect(result.errors.some(e => e.field === 'email')).toBe(true);
  });

  test('should fail for invalid email format', () => {
    const payload = {
      id: 'test_123',
      name: 'John Doe',
      email: 'not-an-email',
      createdAt: '2024-01-15T10:00:00.000Z',
    };

    const result = validate(payload);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.field === 'email' && e.error === 'format')).toBe(true);
  });
});

describe('normalizePhone', () => {
  test('should remove all non-digit characters', () => {
    expect(normalizePhone('+1-555-123-4567')).toBe('15551234567');
    expect(normalizePhone('(555) 123-4567')).toBe('5551234567');
    expect(normalizePhone('555.123.4567')).toBe('5551234567');
  });

  test('should handle empty input', () => {
    expect(normalizePhone('')).toBe('');
    expect(normalizePhone(null)).toBe('');
    expect(normalizePhone(undefined)).toBe('');
  });
});

describe('normalizeEmail', () => {
  test('should lowercase and trim email', () => {
    expect(normalizeEmail('JOHN.DOE@EXAMPLE.COM')).toBe('john.doe@example.com');
    expect(normalizeEmail('  test@example.com  ')).toBe('test@example.com');
  });

  test('should handle empty input', () => {
    expect(normalizeEmail('')).toBe('');
    expect(normalizeEmail(null)).toBe('');
  });
});

describe('normalizeDate', () => {
  test('should handle ISO strings', () => {
    const result = normalizeDate('2024-01-15T10:00:00.000Z');
    expect(result).toBe('2024-01-15T10:00:00.000Z');
  });

  test('should handle Unix timestamps in seconds', () => {
    const result = normalizeDate(1705312800);
    expect(result).toContain('2024-01-15');
  });

  test('should handle Unix timestamps in milliseconds', () => {
    const result = normalizeDate(1705312800000);
    expect(result).toContain('2024-01-15');
  });

  test('should return current date for empty input', () => {
    const result = normalizeDate(null);
    expect(new Date(result)).toBeInstanceOf(Date);
  });
});

describe('registerMapper', () => {
  test('should register custom mapper', () => {
    const customMapper = (payload) => ({
      id: payload.custom_id,
      name: payload.custom_name,
      email: payload.custom_email,
      createdAt: new Date().toISOString(),
    });

    registerMapper('customType', customMapper);
    expect(getRegisteredMappers()).toContain('customType');
  });

  test('should throw for non-function mapper', () => {
    expect(() => registerMapper('bad', 'not a function')).toThrow();
  });
});

