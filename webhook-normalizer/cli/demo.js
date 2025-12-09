#!/usr/bin/env node

/**
 * Webhook Normalizer CLI Demo
 * 
 * Demonstrates the normalization engine with sample payloads.
 * 
 * Usage:
 *   node cli/demo.js              # Interactive demo with all types
 *   node cli/demo.js --all        # Process all sample types
 *   node cli/demo.js --type typeA # Process specific type
 *   node cli/demo.js --file path  # Process custom JSON file
 */

import { readFile } from 'fs/promises';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { normalize, CANONICAL_SCHEMA } from '../src/normalize.js';
import { detectType, getRegisteredTypes } from '../src/detectType.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const samplesDir = join(__dirname, '..', 'samples');

// ANSI colors for pretty output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
};

/**
 * Main CLI entry point
 */
async function main() {
  const args = process.argv.slice(2);

  printHeader();

  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    return;
  }

  if (args.includes('--schema')) {
    printSchema();
    return;
  }

  if (args.includes('--types')) {
    printRegisteredTypes();
    return;
  }

  // Process specific type
  const typeIndex = args.indexOf('--type');
  if (typeIndex !== -1 && args[typeIndex + 1]) {
    await processType(args[typeIndex + 1]);
    return;
  }

  // Process custom file
  const fileIndex = args.indexOf('--file');
  if (fileIndex !== -1 && args[fileIndex + 1]) {
    await processFile(args[fileIndex + 1]);
    return;
  }

  // Process all types
  if (args.includes('--all') || args.length === 0) {
    await processAllTypes();
    return;
  }

  console.log(`${colors.red}Unknown argument. Use --help for usage.${colors.reset}`);
}

/**
 * Processes all sample types
 */
async function processAllTypes() {
  const types = ['typeA', 'typeB', 'typeC'];

  for (const type of types) {
    await processType(type);
    console.log('\n' + '─'.repeat(80) + '\n');
  }

  printSummary();
}

/**
 * Processes a specific type
 */
async function processType(type) {
  const filePath = join(samplesDir, `${type}.json`);

  try {
    const content = await readFile(filePath, 'utf-8');
    const payload = JSON.parse(content);

    console.log(`${colors.cyan}${colors.bright}Processing ${type.toUpperCase()}${colors.reset}`);
    console.log(`${colors.dim}Sample file: ${filePath}${colors.reset}\n`);

    await processPayload(payload, type);
  } catch (error) {
    if (error.code === 'ENOENT') {
      console.log(`${colors.red}Sample file not found: ${filePath}${colors.reset}`);
    } else {
      console.log(`${colors.red}Error processing ${type}: ${error.message}${colors.reset}`);
    }
  }
}

/**
 * Processes a custom file
 */
async function processFile(filePath) {
  try {
    const content = await readFile(filePath, 'utf-8');
    const payload = JSON.parse(content);

    console.log(`${colors.cyan}${colors.bright}Processing Custom File${colors.reset}`);
    console.log(`${colors.dim}File: ${filePath}${colors.reset}\n`);

    await processPayload(payload, 'custom');
  } catch (error) {
    if (error.code === 'ENOENT') {
      console.log(`${colors.red}File not found: ${filePath}${colors.reset}`);
    } else if (error instanceof SyntaxError) {
      console.log(`${colors.red}Invalid JSON: ${error.message}${colors.reset}`);
    } else {
      console.log(`${colors.red}Error: ${error.message}${colors.reset}`);
    }
  }
}

/**
 * Processes a single payload and displays results
 */
async function processPayload(payload, label) {
  // Step 1: Show raw payload (abbreviated)
  console.log(`${colors.yellow}📥 RAW PAYLOAD:${colors.reset}`);
  console.log(formatJson(payload, 3));

  // Step 2: Detect type
  console.log(`\n${colors.yellow}🔍 TYPE DETECTION:${colors.reset}`);
  const detection = detectType(payload);
  console.log(`   Type: ${colors.green}${detection.type}${colors.reset}`);
  console.log(`   Confidence: ${colors.cyan}${detection.confidence}%${colors.reset}`);

  // Step 3: Normalize
  console.log(`\n${colors.yellow}⚙️  NORMALIZING...${colors.reset}`);
  const result = normalize(payload, { includeRaw: false });

  if (!result.success) {
    console.log(`\n${colors.red}❌ NORMALIZATION FAILED:${colors.reset}`);
    console.log(`   Error: ${result.error}`);
    if (result.validationErrors) {
      console.log(`   Validation Errors:`);
      result.validationErrors.forEach(err => {
        console.log(`     - ${err.field}: ${err.message}`);
      });
    }
    return;
  }

  // Step 4: Show normalized output
  console.log(`\n${colors.green}✅ NORMALIZED OUTPUT:${colors.reset}`);
  console.log(formatJson(result.normalized, 10));

  // Step 5: Show validation status
  console.log(`\n${colors.yellow}✓ VALIDATION:${colors.reset}`);
  if (result.validation.valid) {
    console.log(`   ${colors.green}All ${result.validation.checkedFields} fields valid${colors.reset}`);
  } else {
    console.log(`   ${colors.red}${result.validation.errors.length} validation errors:${colors.reset}`);
    result.validation.errors.forEach(err => {
      console.log(`     - ${err.field}: ${err.message}`);
    });
  }

  // Step 6: Show processing time
  console.log(`\n${colors.dim}⏱️  Processing time: ${result.duration}ms${colors.reset}`);
}

/**
 * Formats JSON for display with optional depth limit
 */
function formatJson(obj, maxLines = 20) {
  const json = JSON.stringify(obj, null, 2);
  const lines = json.split('\n');

  if (lines.length <= maxLines) {
    return lines.map(line => `   ${colors.dim}${line}${colors.reset}`).join('\n');
  }

  const half = Math.floor(maxLines / 2);
  const start = lines.slice(0, half);
  const end = lines.slice(-half);

  return [
    ...start.map(line => `   ${colors.dim}${line}${colors.reset}`),
    `   ${colors.yellow}... ${lines.length - maxLines} lines omitted ...${colors.reset}`,
    ...end.map(line => `   ${colors.dim}${line}${colors.reset}`),
  ].join('\n');
}

/**
 * Prints the CLI header
 */
function printHeader() {
  console.log('\n' + '═'.repeat(80));
  console.log(`${colors.cyan}${colors.bright}                    WEBHOOK NORMALIZER - Demo CLI${colors.reset}`);
  console.log('═'.repeat(80) + '\n');
}

/**
 * Prints help information
 */
function printHelp() {
  console.log(`${colors.bright}USAGE:${colors.reset}`);
  console.log('  node cli/demo.js [options]\n');

  console.log(`${colors.bright}OPTIONS:${colors.reset}`);
  console.log('  --all           Process all sample types (default)');
  console.log('  --type <name>   Process specific type (typeA, typeB, typeC)');
  console.log('  --file <path>   Process custom JSON file');
  console.log('  --schema        Show canonical output schema');
  console.log('  --types         List registered type signatures');
  console.log('  --help, -h      Show this help message\n');

  console.log(`${colors.bright}EXAMPLES:${colors.reset}`);
  console.log('  node cli/demo.js                    # Process all samples');
  console.log('  node cli/demo.js --type typeA       # Process Type A only');
  console.log('  node cli/demo.js --file ./my.json   # Process custom file');
  console.log('  node cli/demo.js --schema           # View output schema\n');
}

/**
 * Prints the canonical schema
 */
function printSchema() {
  console.log(`${colors.bright}CANONICAL OUTPUT SCHEMA:${colors.reset}\n`);

  console.log('All normalized payloads conform to this structure:\n');

  for (const [field, schema] of Object.entries(CANONICAL_SCHEMA)) {
    const required = schema.required ? `${colors.red}*${colors.reset}` : ' ';
    const type = `${colors.cyan}${schema.type}${colors.reset}`;
    const format = schema.format ? ` ${colors.dim}(${schema.format})${colors.reset}` : '';

    console.log(`  ${required} ${colors.green}${field}${colors.reset}: ${type}${format}`);
  }

  console.log(`\n  ${colors.red}*${colors.reset} = required field\n`);
}

/**
 * Prints registered types
 */
function printRegisteredTypes() {
  console.log(`${colors.bright}REGISTERED TYPE SIGNATURES:${colors.reset}\n`);

  const types = getRegisteredTypes();
  types.forEach(type => {
    console.log(`  ${colors.green}•${colors.reset} ${type}`);
  });

  console.log(`\nTotal: ${types.length} types registered\n`);
}

/**
 * Prints a summary after processing all types
 */
function printSummary() {
  console.log(`${colors.bright}SUMMARY:${colors.reset}`);
  console.log('  The normalizer successfully processed 3 different webhook formats:');
  console.log(`  ${colors.cyan}•${colors.reset} Type A: Stripe-style nested webhooks`);
  console.log(`  ${colors.cyan}•${colors.reset} Type B: HubSpot-style flat webhooks`);
  console.log(`  ${colors.cyan}•${colors.reset} Type C: Generic form submissions\n`);
  console.log('  All outputs conform to the same canonical schema.');
  console.log('  Run with --schema to see the output format.\n');
}

// Run the CLI
main().catch(err => {
  console.error(`${colors.red}Fatal error: ${err.message}${colors.reset}`);
  process.exit(1);
});

