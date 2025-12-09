import { LeadService } from './leadService';
import { LeadData, EnrichedLeadData } from '../types';
import { AttributionRulesEngine, AttributionRule, AttributionModel } from './attributionRulesEngine';

export class MatchingService {
  private leadService: LeadService;
  private rulesEngine: AttributionRulesEngine;

  constructor(customRules?: AttributionRule[], model?: AttributionModel) {
    this.leadService = new LeadService();
    this.rulesEngine = new AttributionRulesEngine(customRules, model);
  }

  /**
   * Processes a lead and attempts to match it with a click using the rules engine
   * Returns enriched lead data
   */
  async processAndMatchLead(leadData: Omit<LeadData, 'id' | 'created_at' | 'matched' | 'matched_click_id'>): Promise<EnrichedLeadData> {
    // Create the lead
    const lead = await this.leadService.createLead(leadData);
    
    // First try the rules engine for matching
    const rulesEngineMatch = await this.rulesEngine.getBestMatch(lead);
    
    if (rulesEngineMatch) {
      // Match found via rules engine
      await this.leadService.matchLeadToClickDirect(lead.id!, rulesEngineMatch.click_id);
      console.log(`[MatchingService] Rules engine matched lead ${lead.id} to click ${rulesEngineMatch.click_id}`);
    } else {
      // Fall back to legacy matching (explicit click_id)
      await this.leadService.matchLeadToClick(lead.id!, lead);
    }
    
    // Get enriched lead data
    const enrichedLead = await this.leadService.getEnrichedLead(lead.id!);
    
    return enrichedLead!;
  }

  /**
   * Get the attribution rules engine for configuration
   */
  getRulesEngine(): AttributionRulesEngine {
    return this.rulesEngine;
  }

  /**
   * Configure attribution model
   */
  setAttributionModel(model: AttributionModel): void {
    this.rulesEngine.setModel(model);
  }

  /**
   * Add a custom matching rule
   */
  addMatchingRule(rule: AttributionRule): void {
    this.rulesEngine.addRule(rule);
  }

  /**
   * Get all active rules
   */
  getMatchingRules(): AttributionRule[] {
    return this.rulesEngine.getRules();
  }
}

