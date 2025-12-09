/**
 * Tests for AttributionRulesEngine
 */

import { AttributionRulesEngine, AttributionRule, AttributionModel } from '../src/services/attributionRulesEngine';

describe('AttributionRulesEngine', () => {
  describe('initialization', () => {
    test('should initialize with default rules', () => {
      const engine = new AttributionRulesEngine();
      const rules = engine.getRules();

      expect(rules.length).toBeGreaterThan(0);
      expect(rules.some((r) => r.id === 'rule_click_id')).toBe(true);
      expect(rules.some((r) => r.id === 'rule_email')).toBe(true);
      expect(rules.some((r) => r.id === 'rule_phone')).toBe(true);
    });

    test('should sort rules by priority', () => {
      const engine = new AttributionRulesEngine();
      const rules = engine.getRules();

      for (let i = 1; i < rules.length; i++) {
        expect(rules[i].priority).toBeGreaterThanOrEqual(rules[i - 1].priority);
      }
    });

    test('should initialize with custom rules', () => {
      const customRules: AttributionRule[] = [
        {
          id: 'custom_rule',
          name: 'Custom Rule',
          priority: 1,
          enabled: true,
          matchType: 'exact',
          sourceField: 'custom_field',
          targetField: 'custom_target',
        },
      ];

      const engine = new AttributionRulesEngine(customRules);
      const rules = engine.getRules();

      expect(rules.length).toBe(1);
      expect(rules[0].id).toBe('custom_rule');
    });

    test('should initialize with custom attribution model', () => {
      const model: AttributionModel = {
        type: 'last_touch',
        lookbackDays: 14,
      };

      const engine = new AttributionRulesEngine(undefined, model);
      const resultModel = engine.getModel();

      expect(resultModel.type).toBe('last_touch');
      expect(resultModel.lookbackDays).toBe(14);
    });
  });

  describe('getRules', () => {
    test('should return a copy of rules array', () => {
      const engine = new AttributionRulesEngine();
      const rules1 = engine.getRules();
      const rules2 = engine.getRules();

      expect(rules1).not.toBe(rules2);
      expect(rules1).toEqual(rules2);
    });
  });

  describe('addRule', () => {
    test('should add a new rule', () => {
      const engine = new AttributionRulesEngine();
      const initialCount = engine.getRules().length;

      const newRule: AttributionRule = {
        id: 'new_rule',
        name: 'New Rule',
        priority: 99,
        enabled: true,
        matchType: 'exact',
        sourceField: 'test',
        targetField: 'test',
      };

      engine.addRule(newRule);
      const rules = engine.getRules();

      expect(rules.length).toBe(initialCount + 1);
      expect(rules.some((r) => r.id === 'new_rule')).toBe(true);
    });

    test('should maintain priority order after adding rule', () => {
      const engine = new AttributionRulesEngine();

      const highPriorityRule: AttributionRule = {
        id: 'high_priority',
        name: 'High Priority',
        priority: 0, // Highest priority
        enabled: true,
        matchType: 'exact',
        sourceField: 'test',
        targetField: 'test',
      };

      engine.addRule(highPriorityRule);
      const rules = engine.getRules();

      expect(rules[0].id).toBe('high_priority');
    });
  });

  describe('removeRule', () => {
    test('should remove a rule by ID', () => {
      const engine = new AttributionRulesEngine();
      const initialRules = engine.getRules();
      expect(initialRules.some((r) => r.id === 'rule_email')).toBe(true);

      engine.removeRule('rule_email');
      const updatedRules = engine.getRules();

      expect(updatedRules.some((r) => r.id === 'rule_email')).toBe(false);
      expect(updatedRules.length).toBe(initialRules.length - 1);
    });

    test('should handle removal of non-existent rule', () => {
      const engine = new AttributionRulesEngine();
      const initialCount = engine.getRules().length;

      engine.removeRule('non_existent_rule');

      expect(engine.getRules().length).toBe(initialCount);
    });
  });

  describe('setRuleEnabled', () => {
    test('should enable a rule', () => {
      const engine = new AttributionRulesEngine();

      // First disable the rule
      engine.setRuleEnabled('rule_email', false);
      let rules = engine.getRules();
      expect(rules.find((r) => r.id === 'rule_email')?.enabled).toBe(false);

      // Then enable it
      engine.setRuleEnabled('rule_email', true);
      rules = engine.getRules();
      expect(rules.find((r) => r.id === 'rule_email')?.enabled).toBe(true);
    });

    test('should handle enabling non-existent rule', () => {
      const engine = new AttributionRulesEngine();

      // Should not throw
      expect(() => {
        engine.setRuleEnabled('non_existent', true);
      }).not.toThrow();
    });
  });

  describe('setModel', () => {
    test('should update attribution model', () => {
      const engine = new AttributionRulesEngine();

      const newModel: AttributionModel = {
        type: 'time_decay',
        lookbackDays: 7,
      };

      engine.setModel(newModel);
      const model = engine.getModel();

      expect(model.type).toBe('time_decay');
      expect(model.lookbackDays).toBe(7);
    });
  });

  describe('getModel', () => {
    test('should return default model when not specified', () => {
      const engine = new AttributionRulesEngine();
      const model = engine.getModel();

      expect(model.type).toBe('first_touch');
      expect(model.lookbackDays).toBe(30);
    });

    test('should return a copy of model', () => {
      const engine = new AttributionRulesEngine();
      const model1 = engine.getModel();
      const model2 = engine.getModel();

      expect(model1).not.toBe(model2);
      expect(model1).toEqual(model2);
    });
  });

  describe('default rules configuration', () => {
    test('should have click_id rule with highest priority', () => {
      const engine = new AttributionRulesEngine();
      const rules = engine.getRules();
      const clickIdRule = rules.find((r) => r.id === 'rule_click_id');

      expect(clickIdRule).toBeDefined();
      expect(clickIdRule!.priority).toBe(1);
      expect(clickIdRule!.matchType).toBe('exact');
    });

    test('should have email rule with transform function', () => {
      const engine = new AttributionRulesEngine();
      const rules = engine.getRules();
      const emailRule = rules.find((r) => r.id === 'rule_email');

      expect(emailRule).toBeDefined();
      expect(emailRule!.transform).toBeDefined();

      // Test transform function
      const transformed = emailRule!.transform!('TEST@EXAMPLE.COM  ');
      expect(transformed).toBe('test@example.com');
    });

    test('should have phone rule with transform function', () => {
      const engine = new AttributionRulesEngine();
      const rules = engine.getRules();
      const phoneRule = rules.find((r) => r.id === 'rule_phone');

      expect(phoneRule).toBeDefined();
      expect(phoneRule!.transform).toBeDefined();

      // Test transform function - should keep only digits
      const transformed = phoneRule!.transform!('+1 (555) 123-4567');
      expect(transformed).toBe('15551234567');
    });

    test('should have IP+time rule with window constraint', () => {
      const engine = new AttributionRulesEngine();
      const rules = engine.getRules();
      const ipRule = rules.find((r) => r.id === 'rule_ip_time');

      expect(ipRule).toBeDefined();
      expect(ipRule!.windowMinutes).toBe(30);
    });
  });

  describe('attribution model types', () => {
    test('should support first_touch model', () => {
      const engine = new AttributionRulesEngine(undefined, {
        type: 'first_touch',
        lookbackDays: 30,
      });

      expect(engine.getModel().type).toBe('first_touch');
    });

    test('should support last_touch model', () => {
      const engine = new AttributionRulesEngine(undefined, {
        type: 'last_touch',
        lookbackDays: 30,
      });

      expect(engine.getModel().type).toBe('last_touch');
    });

    test('should support linear model', () => {
      const engine = new AttributionRulesEngine(undefined, {
        type: 'linear',
        lookbackDays: 30,
      });

      expect(engine.getModel().type).toBe('linear');
    });

    test('should support time_decay model', () => {
      const engine = new AttributionRulesEngine(undefined, {
        type: 'time_decay',
        lookbackDays: 30,
      });

      expect(engine.getModel().type).toBe('time_decay');
    });

    test('should support position_based model', () => {
      const engine = new AttributionRulesEngine(undefined, {
        type: 'position_based',
        lookbackDays: 30,
      });

      expect(engine.getModel().type).toBe('position_based');
    });
  });
});

