import { CRMAClient } from '../clients/crmAClient';
import { CRMBClient } from '../clients/crmBClient';
import { Transformer } from './transformer';
import { Deduplicator } from './deduplicator';
import { ReportGenerator } from './reportGenerator';
import {
  CRMAContact,
  CRMContact,
  SyncConfig,
  SyncStats,
  DiffEntry,
  FieldMapping,
} from '../types';
import * as dotenv from 'dotenv';

dotenv.config();

export class ETLPipeline {
  private crmAClient: CRMAClient;
  private crmBClient: CRMBClient;
  private transformer: Transformer;
  private deduplicator: Deduplicator;
  private reportGenerator: ReportGenerator;
  private config: SyncConfig;
  private stats: SyncStats;
  private diffEntries: DiffEntry[] = [];

  constructor(config: Partial<SyncConfig> = {}) {
    this.crmAClient = new CRMAClient();
    this.crmBClient = new CRMBClient();
    
    // Load configuration
    this.config = this.loadConfig(config);
    
    // Initialize services
    this.transformer = new Transformer(this.config.fieldMappings);
    this.deduplicator = new Deduplicator(
      this.crmBClient,
      this.config.dedupeByEmail,
      this.config.dedupeByPhone,
      this.config.dedupeByName
    );
    this.reportGenerator = new ReportGenerator(this.config.reportOutputDir);
    
    // Initialize stats
    this.stats = {
      totalFetched: 0,
      totalTransformed: 0,
      totalWritten: 0,
      totalSkipped: 0,
      totalErrors: 0,
      duplicatesFound: 0,
      missingRequiredFields: 0,
      startTime: new Date(),
    };
  }

  /**
   * Runs the complete ETL pipeline
   */
  async run(): Promise<{ stats: SyncStats; reportPath: string }> {
    console.log('🚀 Starting ETL Pipeline...\n');

    try {
      // Step 1: Initialize deduplication
      console.log('📋 Initializing deduplication cache...');
      await this.deduplicator.initialize();

      // Step 2: Extract - Fetch contacts from CRM A
      console.log('📥 Fetching contacts from CRM A...');
      const sourceContacts = await this.crmAClient.fetchContacts();
      this.stats.totalFetched = sourceContacts.length;
      console.log(`   Fetched ${sourceContacts.length} contacts\n`);

      // Step 3: Process in batches
      const batches = this.chunkArray(sourceContacts, this.config.batchSize);
      console.log(`📦 Processing ${batches.length} batch(es) of ${this.config.batchSize} contacts each...\n`);

      for (let i = 0; i < batches.length; i++) {
        console.log(`Processing batch ${i + 1}/${batches.length}...`);
        await this.processBatch(batches[i]);
      }

      // Step 4: Generate reports
      console.log('\n📊 Generating reports...');
      this.stats.endTime = new Date();
      this.stats.duration = this.stats.endTime.getTime() - this.stats.startTime.getTime();

      const reportPath = await this.reportGenerator.generateDiffReport(
        this.diffEntries,
        this.stats
      );

      this.reportGenerator.generateSummaryReport(this.stats, this.diffEntries);

      console.log('\n✅ ETL Pipeline completed successfully!');
      return { stats: this.stats, reportPath };
    } catch (error) {
      console.error('❌ ETL Pipeline failed:', error);
      throw error;
    }
  }

  /**
   * Processes a batch of contacts
   */
  private async processBatch(contacts: CRMAContact[]): Promise<void> {
    for (const sourceContact of contacts) {
      try {
        // Transform
        const transformedContact = this.transformer.transform(sourceContact);
        this.stats.totalTransformed++;

        // Validate required fields
        const validation = this.transformer.validate(transformedContact, this.config.requiredFields);
        if (!validation.valid) {
          this.stats.missingRequiredFields++;
          this.diffEntries.push({
            action: 'skipped',
            sourceId: sourceContact.id,
            sourceData: sourceContact,
            reason: `Missing required fields: ${validation.missingFields.join(', ')}`,
          });
          this.stats.totalSkipped++;
          continue;
        }

        // Check for duplicates
        const duplicateCheck = await this.deduplicator.isDuplicate(transformedContact);
        if (duplicateCheck.isDuplicate && duplicateCheck.existingContact) {
          this.stats.duplicatesFound++;
          
          // Compare and update if different
          const differences = this.deduplicator.compareContacts(
            transformedContact,
            duplicateCheck.existingContact
          );

          if (differences.length > 0) {
            // Update existing contact
            if (!this.config.dryRun) {
              const updated = await this.crmBClient.updateContact(
                duplicateCheck.existingContact.id!,
                transformedContact
              );
              this.deduplicator.addToCache(updated);
            }

            this.diffEntries.push({
              action: 'updated',
              sourceId: sourceContact.id,
              targetId: duplicateCheck.existingContact.id,
              sourceData: sourceContact,
              targetData: duplicateCheck.existingContact,
              differences,
            });
            this.stats.totalWritten++;
          } else {
            // No changes, skip
            this.diffEntries.push({
              action: 'skipped',
              sourceId: sourceContact.id,
              sourceData: sourceContact,
              targetData: duplicateCheck.existingContact,
              reason: 'No changes detected',
            });
            this.stats.totalSkipped++;
          }
        } else {
          // Create new contact
          if (!this.config.dryRun) {
            const created = await this.crmBClient.createContact(transformedContact);
            this.deduplicator.addToCache(created);
            
            this.diffEntries.push({
              action: 'created',
              sourceId: sourceContact.id,
              targetId: created.id,
              sourceData: sourceContact,
              targetData: created,
            });
          } else {
            this.diffEntries.push({
              action: 'created',
              sourceId: sourceContact.id,
              sourceData: sourceContact,
              targetData: transformedContact,
              reason: 'DRY RUN - Contact would be created',
            });
          }
          this.stats.totalWritten++;
        }
      } catch (error: any) {
        this.stats.totalErrors++;
        this.diffEntries.push({
          action: 'error',
          sourceId: sourceContact.id,
          sourceData: sourceContact,
          error: error.message || 'Unknown error',
        });
        console.error(`   ❌ Error processing contact ${sourceContact.id}:`, error.message);
      }
    }
  }

  /**
   * Loads configuration from environment and provided config
   */
  private loadConfig(providedConfig: Partial<SyncConfig>): SyncConfig {
    // Parse field mappings from env or use defaults
    let fieldMappings: FieldMapping[] = [];
    try {
      if (process.env.FIELD_MAPPINGS) {
        const mappings = JSON.parse(process.env.FIELD_MAPPINGS);
        fieldMappings = Array.isArray(mappings) ? mappings : [];
      }
    } catch (error) {
      console.warn('Failed to parse FIELD_MAPPINGS, using defaults');
    }

    return {
      batchSize: providedConfig.batchSize || parseInt(process.env.BATCH_SIZE || '100', 10),
      dryRun: providedConfig.dryRun !== undefined 
        ? providedConfig.dryRun 
        : process.env.DRY_RUN === 'true',
      reportOutputDir: providedConfig.reportOutputDir || process.env.REPORT_OUTPUT_DIR || './reports',
      fieldMappings: providedConfig.fieldMappings || fieldMappings,
      dedupeByEmail: providedConfig.dedupeByEmail !== undefined
        ? providedConfig.dedupeByEmail
        : process.env.DEDUPE_BY_EMAIL !== 'false',
      dedupeByPhone: providedConfig.dedupeByPhone !== undefined
        ? providedConfig.dedupeByPhone
        : process.env.DEDUPE_BY_PHONE === 'true',
      dedupeByName: providedConfig.dedupeByName !== undefined
        ? providedConfig.dedupeByName
        : process.env.DEDUPE_BY_NAME === 'true',
      requiredFields: providedConfig.requiredFields || [
        'first_name',
        'last_name',
        'email_address',
      ],
    };
  }

  /**
   * Chunks an array into smaller arrays
   */
  private chunkArray<T>(array: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += size) {
      chunks.push(array.slice(i, i + size));
    }
    return chunks;
  }
}

