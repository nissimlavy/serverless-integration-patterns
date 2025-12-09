import { ClickData, LeadData } from '../types';
import { pool } from '../db/connection';

/**
 * Attribution Rule - defines how to match leads to clicks
 */
export interface AttributionRule {
  id: string;
  name: string;
  priority: number; // Lower number = higher priority
  enabled: boolean;
  matchType: 'exact' | 'fuzzy' | 'contains' | 'regex';
  sourceField: keyof LeadData | string; // Field in lead data
  targetField: keyof ClickData | string; // Field in click data
  transform?: (value: any) => any; // Optional transformation
  windowMinutes?: number; // Time window for matching (optional)
}

/**
 * Attribution Model - defines how credit is assigned
 */
export interface AttributionModel {
  type: 'first_touch' | 'last_touch' | 'linear' | 'time_decay' | 'position_based';
  lookbackDays: number;
}

/**
 * Default attribution rules
 */
const DEFAULT_RULES: AttributionRule[] = [
  {
    id: 'rule_click_id',
    name: 'Exact Click ID Match',
    priority: 1,
    enabled: true,
    matchType: 'exact',
    sourceField: 'click_id',
    targetField: 'click_id',
  },
  {
    id: 'rule_email',
    name: 'Email Match',
    priority: 2,
    enabled: true,
    matchType: 'exact',
    sourceField: 'email',
    targetField: 'email',
    transform: (value: string) => value?.toLowerCase().trim(),
    windowMinutes: 60 * 24 * 7, // 7 days
  },
  {
    id: 'rule_phone',
    name: 'Phone Match',
    priority: 3,
    enabled: true,
    matchType: 'exact',
    sourceField: 'phone',
    targetField: 'phone',
    transform: (value: string) => value?.replace(/\D/g, ''), // Digits only
    windowMinutes: 60 * 24 * 7, // 7 days
  },
  {
    id: 'rule_ip_time',
    name: 'IP + Time Window Match',
    priority: 4,
    enabled: true,
    matchType: 'exact',
    sourceField: 'ip_address',
    targetField: 'ip_address',
    windowMinutes: 30, // 30 minute window
  },
];

export class AttributionRulesEngine {
  private rules: AttributionRule[];
  private model: AttributionModel;

  constructor(
    customRules?: AttributionRule[],
    model: AttributionModel = { type: 'first_touch', lookbackDays: 30 }
  ) {
    this.rules = customRules || DEFAULT_RULES;
    this.model = model;
    // Sort rules by priority
    this.rules.sort((a, b) => a.priority - b.priority);
  }

  /**
   * Find matching clicks for a lead using the rules engine
   */
  async findMatchingClicks(leadData: LeadData): Promise<ClickData[]> {
    const matches: ClickData[] = [];

    for (const rule of this.rules) {
      if (!rule.enabled) continue;

      const match = await this.applyRule(rule, leadData);
      if (match) {
        matches.push(...match);
      }
    }

    // Remove duplicates by click_id
    const uniqueMatches = matches.filter(
      (click, index, self) =>
        index === self.findIndex((c) => c.click_id === click.click_id)
    );

    return uniqueMatches;
  }

  /**
   * Apply a single rule to find matching clicks
   */
  private async applyRule(
    rule: AttributionRule,
    leadData: LeadData
  ): Promise<ClickData[] | null> {
    // Get the source value from lead data
    let sourceValue = this.getNestedValue(leadData, rule.sourceField);

    if (!sourceValue) {
      return null;
    }

    // Apply transformation if defined
    if (rule.transform) {
      sourceValue = rule.transform(sourceValue);
    }

    if (!sourceValue) {
      return null;
    }

    // Build query based on match type
    let query: string;
    const params: any[] = [];
    let paramIndex = 1;

    switch (rule.matchType) {
      case 'exact':
        query = `
          SELECT * FROM clicks 
          WHERE ${rule.targetField} = $${paramIndex++}
          AND matched = FALSE
        `;
        params.push(sourceValue);
        break;

      case 'contains':
        query = `
          SELECT * FROM clicks 
          WHERE ${rule.targetField} ILIKE $${paramIndex++}
          AND matched = FALSE
        `;
        params.push(`%${sourceValue}%`);
        break;

      case 'fuzzy':
        // Use similarity for fuzzy matching (requires pg_trgm extension)
        query = `
          SELECT * FROM clicks 
          WHERE similarity(${rule.targetField}, $${paramIndex++}) > 0.7
          AND matched = FALSE
        `;
        params.push(sourceValue);
        break;

      case 'regex':
        query = `
          SELECT * FROM clicks 
          WHERE ${rule.targetField} ~ $${paramIndex++}
          AND matched = FALSE
        `;
        params.push(sourceValue);
        break;

      default:
        return null;
    }

    // Add time window constraint if specified
    if (rule.windowMinutes) {
      query += ` AND created_at >= NOW() - INTERVAL '${rule.windowMinutes} minutes'`;
    }

    // Order by created_at based on attribution model
    if (this.model.type === 'first_touch') {
      query += ' ORDER BY created_at ASC';
    } else if (this.model.type === 'last_touch') {
      query += ' ORDER BY created_at DESC';
    } else {
      query += ' ORDER BY created_at DESC';
    }

    query += ' LIMIT 10';

    try {
      const result = await pool.query(query, params);
      return result.rows as ClickData[];
    } catch (error) {
      console.error(`[AttributionRulesEngine] Rule ${rule.id} error:`, error);
      return null;
    }
  }

  /**
   * Get the best match based on attribution model
   */
  async getBestMatch(leadData: LeadData): Promise<ClickData | null> {
    const matches = await this.findMatchingClicks(leadData);

    if (matches.length === 0) {
      return null;
    }

    switch (this.model.type) {
      case 'first_touch':
        // Return the earliest click
        return matches.sort(
          (a, b) =>
            new Date(a.created_at!).getTime() - new Date(b.created_at!).getTime()
        )[0];

      case 'last_touch':
        // Return the most recent click
        return matches.sort(
          (a, b) =>
            new Date(b.created_at!).getTime() - new Date(a.created_at!).getTime()
        )[0];

      case 'position_based':
      case 'linear':
      case 'time_decay':
        // For these models, return the most recent for now
        // Full implementation would return all matches with weights
        return matches.sort(
          (a, b) =>
            new Date(b.created_at!).getTime() - new Date(a.created_at!).getTime()
        )[0];

      default:
        return matches[0];
    }
  }

  /**
   * Get nested value from object using dot notation
   */
  private getNestedValue(obj: any, path: string): any {
    return path.split('.').reduce((current, key) => current?.[key], obj);
  }

  /**
   * Add a custom rule
   */
  addRule(rule: AttributionRule): void {
    this.rules.push(rule);
    this.rules.sort((a, b) => a.priority - b.priority);
  }

  /**
   * Remove a rule by ID
   */
  removeRule(ruleId: string): void {
    this.rules = this.rules.filter((r) => r.id !== ruleId);
  }

  /**
   * Enable/disable a rule
   */
  setRuleEnabled(ruleId: string, enabled: boolean): void {
    const rule = this.rules.find((r) => r.id === ruleId);
    if (rule) {
      rule.enabled = enabled;
    }
  }

  /**
   * Get all rules
   */
  getRules(): AttributionRule[] {
    return [...this.rules];
  }

  /**
   * Set attribution model
   */
  setModel(model: AttributionModel): void {
    this.model = model;
  }

  /**
   * Get current attribution model
   */
  getModel(): AttributionModel {
    return { ...this.model };
  }
}

