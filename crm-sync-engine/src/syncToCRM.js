/**
 * Sync to CRM Module
 * 
 * Handles:
 * - Data normalization and transformation
 * - Deduplication of records
 * - Upserting records to internal CRM/database
 * - Logging all sync actions
 */

/**
 * In-memory "database" for demonstration
 * In production, this would be a real database connection
 */
const mockDatabase = {
  leads: new Map(),
  syncLog: [],
};

/**
 * Syncs leads to the internal CRM
 * 
 * @param {Object[]} leads - Array of lead objects to sync
 * @param {SyncOptions} [options] - Sync options
 * @returns {Promise<SyncResult>} Sync result with metrics
 */
export async function syncLeadsToCRM(leads, options = {}) {
  const metrics = {
    total: leads.length,
    created: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    duplicatesFound: 0,
    startTime: Date.now(),
    actions: [],
  };

  console.log(`[SyncToCRM] Starting sync of ${leads.length} leads`);

  // Step 1: Normalize all leads
  console.log(`[SyncToCRM] Normalizing ${leads.length} leads...`);
  const normalizedLeads = leads.map(lead => normalizeLeadData(lead));

  // Step 2: Deduplicate
  console.log(`[SyncToCRM] Deduplicating leads...`);
  const { unique, duplicates } = deduplicateLeads(normalizedLeads, options.dedupeKey || 'email');
  metrics.duplicatesFound = duplicates.length;

  if (duplicates.length > 0) {
    console.log(`[SyncToCRM] Found ${duplicates.length} duplicate leads`);
    logAction(metrics, 'deduplicate', { count: duplicates.length, duplicateEmails: duplicates.map(d => d.email) });
  }

  // Step 3: Upsert each unique lead
  console.log(`[SyncToCRM] Upserting ${unique.length} unique leads...`);
  
  for (const lead of unique) {
    try {
      const result = await upsertLead(lead, options);
      
      if (result.action === 'created') {
        metrics.created++;
      } else if (result.action === 'updated') {
        metrics.updated++;
      } else if (result.action === 'skipped') {
        metrics.skipped++;
      }

      logAction(metrics, result.action, {
        leadId: lead.id,
        email: lead.email,
        reason: result.reason,
      });

    } catch (error) {
      metrics.failed++;
      console.error(`[SyncToCRM] Failed to sync lead ${lead.email}:`, error.message);
      logAction(metrics, 'failed', {
        leadId: lead.id,
        email: lead.email,
        error: error.message,
      });
    }
  }

  metrics.endTime = Date.now();
  metrics.durationMs = metrics.endTime - metrics.startTime;

  // Summary
  console.log(`[SyncToCRM] Sync completed in ${metrics.durationMs}ms`);
  console.log(`  ├─ Created: ${metrics.created}`);
  console.log(`  ├─ Updated: ${metrics.updated}`);
  console.log(`  ├─ Skipped: ${metrics.skipped}`);
  console.log(`  ├─ Failed: ${metrics.failed}`);
  console.log(`  └─ Duplicates: ${metrics.duplicatesFound}`);

  return {
    success: metrics.failed === 0,
    metrics,
    syncedLeads: unique.filter((_, i) => metrics.actions[i]?.action !== 'failed'),
  };
}

/**
 * Normalizes lead data to a consistent format
 * 
 * @param {Object} lead - Raw lead data
 * @returns {NormalizedLead} Normalized lead
 */
export function normalizeLeadData(lead) {
  return {
    // ID - prefer our ID format
    id: lead.id || lead.leadId || lead._id || generateId(),
    
    // Name fields - handle various formats
    firstName: normalizeString(lead.firstName || lead.first_name || lead.name?.split(' ')[0] || ''),
    lastName: normalizeString(lead.lastName || lead.last_name || lead.name?.split(' ').slice(1).join(' ') || ''),
    fullName: normalizeString(lead.fullName || lead.full_name || `${lead.firstName || ''} ${lead.lastName || ''}`.trim() || lead.name || ''),
    
    // Contact info
    email: normalizeEmail(lead.email || lead.emailAddress || lead.email_address || ''),
    phone: normalizePhone(lead.phone || lead.phoneNumber || lead.phone_number || lead.mobile || ''),
    
    // Company info
    company: normalizeString(lead.company || lead.companyName || lead.company_name || lead.organization || ''),
    jobTitle: normalizeString(lead.jobTitle || lead.job_title || lead.title || lead.position || ''),
    
    // Address
    address: {
      street: normalizeString(lead.address?.street || lead.street || lead.addressLine1 || ''),
      city: normalizeString(lead.address?.city || lead.city || ''),
      state: normalizeString(lead.address?.state || lead.state || lead.region || ''),
      postalCode: normalizeString(lead.address?.zip || lead.address?.postalCode || lead.zip || lead.postalCode || ''),
      country: normalizeString(lead.address?.country || lead.country || 'US'),
    },
    
    // Lead metadata
    source: normalizeString(lead.source || lead.leadSource || lead.lead_source || 'unknown'),
    status: normalizeStatus(lead.status || lead.leadStatus || 'new'),
    score: parseInt(lead.score || lead.leadScore || '0', 10) || 0,
    
    // Timestamps
    createdAt: normalizeDate(lead.createdAt || lead.created_at || lead.dateCreated),
    updatedAt: normalizeDate(lead.updatedAt || lead.updated_at || lead.dateModified || new Date()),
    
    // Preserve custom fields
    customFields: lead.customFields || lead.custom_fields || {},
    
    // Original data for reference
    _originalSource: lead._source || 'external_api',
  };
}

/**
 * Deduplicates leads by a specified key
 * 
 * @param {NormalizedLead[]} leads - Array of normalized leads
 * @param {string} dedupeKey - Key to deduplicate by ('email' | 'phone' | 'id')
 * @returns {{ unique: NormalizedLead[], duplicates: NormalizedLead[] }}
 */
export function deduplicateLeads(leads, dedupeKey = 'email') {
  const seen = new Map();
  const unique = [];
  const duplicates = [];

  for (const lead of leads) {
    const key = lead[dedupeKey]?.toLowerCase?.() || lead[dedupeKey];
    
    if (!key) {
      // No key value - include as unique
      unique.push(lead);
      continue;
    }

    if (seen.has(key)) {
      // Duplicate found - keep the most recent one
      const existing = seen.get(key);
      const existingDate = new Date(existing.updatedAt);
      const currentDate = new Date(lead.updatedAt);

      if (currentDate > existingDate) {
        // Current lead is newer - replace
        const existingIndex = unique.indexOf(existing);
        if (existingIndex > -1) {
          unique[existingIndex] = lead;
          duplicates.push(existing);
        }
        seen.set(key, lead);
      } else {
        // Existing lead is newer - skip current
        duplicates.push(lead);
      }
    } else {
      seen.set(key, lead);
      unique.push(lead);
    }
  }

  return { unique, duplicates };
}

/**
 * Upserts a lead to the CRM
 * 
 * @param {NormalizedLead} lead - Lead to upsert
 * @param {SyncOptions} options - Sync options
 * @returns {Promise<UpsertResult>} Result of the upsert
 */
async function upsertLead(lead, options = {}) {
  // Check if lead exists in CRM
  const existingLead = mockDatabase.leads.get(lead.email.toLowerCase());

  if (existingLead) {
    // Check if update is needed
    if (options.skipUnchanged && !hasChanges(existingLead, lead)) {
      return {
        action: 'skipped',
        reason: 'No changes detected',
        lead: existingLead,
      };
    }

    // Update existing lead
    const updatedLead = {
      ...existingLead,
      ...lead,
      updatedAt: new Date().toISOString(),
      _syncedAt: new Date().toISOString(),
    };

    mockDatabase.leads.set(lead.email.toLowerCase(), updatedLead);
    
    console.log(`[SyncToCRM] Updated lead: ${lead.email}`);
    
    return {
      action: 'updated',
      lead: updatedLead,
      changes: getChanges(existingLead, lead),
    };
  } else {
    // Create new lead
    const newLead = {
      ...lead,
      _crmId: generateCRMId(),
      _syncedAt: new Date().toISOString(),
    };

    mockDatabase.leads.set(lead.email.toLowerCase(), newLead);
    
    console.log(`[SyncToCRM] Created lead: ${lead.email}`);
    
    return {
      action: 'created',
      lead: newLead,
    };
  }
}

/**
 * Checks if lead has changes
 */
function hasChanges(existing, incoming) {
  const compareFields = ['firstName', 'lastName', 'phone', 'company', 'jobTitle', 'status'];
  
  for (const field of compareFields) {
    if (existing[field] !== incoming[field]) {
      return true;
    }
  }
  
  return false;
}

/**
 * Gets list of changed fields
 */
function getChanges(existing, incoming) {
  const changes = [];
  const compareFields = ['firstName', 'lastName', 'phone', 'company', 'jobTitle', 'status', 'score'];
  
  for (const field of compareFields) {
    if (existing[field] !== incoming[field]) {
      changes.push({
        field,
        oldValue: existing[field],
        newValue: incoming[field],
      });
    }
  }
  
  return changes;
}

// ============================================
// Normalization Helpers
// ============================================

function normalizeString(value) {
  if (!value) return '';
  return String(value).trim();
}

function normalizeEmail(email) {
  if (!email) return '';
  return String(email).toLowerCase().trim();
}

function normalizePhone(phone) {
  if (!phone) return '';
  // Remove all non-digit characters except + at start
  return String(phone).replace(/(?!^\+)\D/g, '').trim();
}

function normalizeDate(date) {
  if (!date) return new Date().toISOString();
  try {
    return new Date(date).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

function normalizeStatus(status) {
  const statusMap = {
    'new': 'new',
    'open': 'new',
    'contacted': 'contacted',
    'qualified': 'qualified',
    'converted': 'converted',
    'closed': 'closed',
    'lost': 'closed',
    'unqualified': 'disqualified',
  };
  
  const normalized = String(status).toLowerCase().trim();
  return statusMap[normalized] || 'new';
}

function generateId() {
  return `lead_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

function generateCRMId() {
  return `crm_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

function logAction(metrics, action, details) {
  metrics.actions.push({
    action,
    timestamp: new Date().toISOString(),
    ...details,
  });
  
  mockDatabase.syncLog.push({
    action,
    timestamp: new Date().toISOString(),
    ...details,
  });
}

// ============================================
// Utility Functions
// ============================================

/**
 * Gets all leads from the mock database
 * @returns {Object[]} All leads
 */
export function getAllCRMLeads() {
  return Array.from(mockDatabase.leads.values());
}

/**
 * Gets the sync log
 * @returns {Object[]} Sync log entries
 */
export function getSyncLog() {
  return mockDatabase.syncLog;
}

/**
 * Clears the mock database (for testing)
 */
export function clearDatabase() {
  mockDatabase.leads.clear();
  mockDatabase.syncLog.length = 0;
}

/**
 * @typedef {Object} NormalizedLead
 * @property {string} id
 * @property {string} firstName
 * @property {string} lastName
 * @property {string} fullName
 * @property {string} email
 * @property {string} phone
 * @property {string} company
 * @property {string} jobTitle
 * @property {Object} address
 * @property {string} source
 * @property {string} status
 * @property {number} score
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {Object} customFields
 */

/**
 * @typedef {Object} SyncOptions
 * @property {string} [dedupeKey='email'] - Key to deduplicate by
 * @property {boolean} [skipUnchanged=true] - Skip leads with no changes
 */

/**
 * @typedef {Object} SyncResult
 * @property {boolean} success
 * @property {Object} metrics
 * @property {NormalizedLead[]} syncedLeads
 */

/**
 * @typedef {Object} UpsertResult
 * @property {'created'|'updated'|'skipped'} action
 * @property {NormalizedLead} lead
 * @property {string} [reason]
 * @property {Object[]} [changes]
 */

