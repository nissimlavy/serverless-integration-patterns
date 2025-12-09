#!/usr/bin/env node

/**
 * CRM Sync Engine
 * 
 * Main entry point that orchestrates the complete sync flow:
 * 1. Fetch leads from external API
 * 2. Transform and normalize data
 * 3. Deduplicate records
 * 4. Sync to internal CRM
 * 5. Generate metrics report
 */

import { fetchAllLeads } from './fetchLeads.js';
import { syncLeadsToCRM, getAllCRMLeads, getSyncLog, clearDatabase } from './syncToCRM.js';

/**
 * Main sync function
 * 
 * @param {SyncEngineOptions} [options] - Sync options
 * @returns {Promise<SyncEngineResult>} Complete sync result
 */
export async function runSync(options = {}) {
  const startTime = Date.now();
  
  console.log('\n' + '═'.repeat(60));
  console.log('          CRM SYNC ENGINE - Starting Sync');
  console.log('═'.repeat(60) + '\n');

  const result = {
    success: false,
    metrics: {
      fetch: null,
      sync: null,
      overall: {
        startTime: new Date().toISOString(),
        endTime: null,
        durationMs: 0,
      },
    },
    errors: [],
  };

  try {
    // Step 1: Fetch leads from external API
    console.log('📥 STEP 1: Fetching leads from external API...\n');
    const fetchResult = await fetchAllLeads({
      useMockData: options.useMockData ?? true,
      pageDelayMs: options.pageDelayMs,
      continueOnError: options.continueOnError ?? true,
    });

    result.metrics.fetch = fetchResult.metrics;
    console.log(`\n✓ Fetched ${fetchResult.leads.length} leads\n`);

    // Step 2: Sync to CRM
    console.log('─'.repeat(60));
    console.log('📤 STEP 2: Syncing leads to internal CRM...\n');
    
    const syncResult = await syncLeadsToCRM(fetchResult.leads, {
      dedupeKey: options.dedupeKey || 'email',
      skipUnchanged: options.skipUnchanged ?? true,
    });

    result.metrics.sync = syncResult.metrics;
    result.success = syncResult.success;

    // Step 3: Generate final report
    result.metrics.overall.endTime = new Date().toISOString();
    result.metrics.overall.durationMs = Date.now() - startTime;

    printSummaryReport(result);

    return result;

  } catch (error) {
    console.error('\n❌ Sync failed with error:', error.message);
    result.errors.push({
      message: error.message,
      stack: error.stack,
      timestamp: new Date().toISOString(),
    });
    result.metrics.overall.endTime = new Date().toISOString();
    result.metrics.overall.durationMs = Date.now() - startTime;
    
    return result;
  }
}

/**
 * Prints a summary report of the sync
 */
function printSummaryReport(result) {
  const { fetch, sync, overall } = result.metrics;

  console.log('\n' + '═'.repeat(60));
  console.log('          CRM SYNC ENGINE - Summary Report');
  console.log('═'.repeat(60) + '\n');

  console.log('📊 FETCH METRICS:');
  console.log(`   ├─ Pages Processed:  ${fetch?.pagesProcessed || 0}`);
  console.log(`   ├─ Total Records:    ${fetch?.totalRecords || 0}`);
  console.log(`   └─ Duration:         ${fetch?.durationMs || 0}ms`);

  console.log('\n📊 SYNC METRICS:');
  console.log(`   ├─ Total Processed:  ${sync?.total || 0}`);
  console.log(`   ├─ Created:          ${sync?.created || 0}`);
  console.log(`   ├─ Updated:          ${sync?.updated || 0}`);
  console.log(`   ├─ Skipped:          ${sync?.skipped || 0}`);
  console.log(`   ├─ Failed:           ${sync?.failed || 0}`);
  console.log(`   ├─ Duplicates:       ${sync?.duplicatesFound || 0}`);
  console.log(`   └─ Duration:         ${sync?.durationMs || 0}ms`);

  console.log('\n📊 OVERALL:');
  console.log(`   ├─ Status:           ${result.success ? '✅ SUCCESS' : '❌ FAILED'}`);
  console.log(`   ├─ Total Duration:   ${overall.durationMs}ms`);
  console.log(`   ├─ Started:          ${overall.startTime}`);
  console.log(`   └─ Completed:        ${overall.endTime}`);

  if (result.errors.length > 0) {
    console.log('\n⚠️  ERRORS:');
    result.errors.forEach((err, i) => {
      console.log(`   ${i + 1}. ${err.message}`);
    });
  }

  console.log('\n' + '═'.repeat(60) + '\n');
}

/**
 * Gets current state of synced leads
 */
export function getCRMState() {
  return {
    leads: getAllCRMLeads(),
    syncLog: getSyncLog(),
  };
}

/**
 * Resets the CRM database (for testing)
 */
export function resetCRM() {
  clearDatabase();
  console.log('[SyncEngine] CRM database reset');
}

// ============================================
// CLI Execution
// ============================================

// Run if executed directly
if (process.argv[1]?.endsWith('index.js')) {
  const args = process.argv.slice(2);
  
  const options = {
    useMockData: !args.includes('--live'),
    skipUnchanged: !args.includes('--force-update'),
  };

  if (args.includes('--help')) {
    console.log(`
CRM Sync Engine

Usage:
  node src/index.js [options]

Options:
  --live          Use live API instead of mock data
  --force-update  Update all records, even if unchanged
  --help          Show this help message

Environment Variables:
  LEADS_API_URL   External API URL
  LEADS_API_KEY   API authentication key
  USE_MOCK_DATA   Set to 'false' to use live API

Examples:
  # Run with mock data (default)
  node src/index.js

  # Run with live API
  node src/index.js --live

  # Force update all records
  node src/index.js --force-update
`);
    process.exit(0);
  }

  runSync(options)
    .then(result => {
      process.exit(result.success ? 0 : 1);
    })
    .catch(error => {
      console.error('Fatal error:', error);
      process.exit(1);
    });
}

/**
 * @typedef {Object} SyncEngineOptions
 * @property {boolean} [useMockData=true] - Use mock data instead of live API
 * @property {string} [dedupeKey='email'] - Key to deduplicate leads by
 * @property {boolean} [skipUnchanged=true] - Skip leads with no changes
 * @property {number} [pageDelayMs] - Delay between API pages
 * @property {boolean} [continueOnError=true] - Continue on fetch errors
 */

/**
 * @typedef {Object} SyncEngineResult
 * @property {boolean} success - Whether sync completed successfully
 * @property {Object} metrics - Detailed metrics
 * @property {Object[]} errors - Any errors that occurred
 */

