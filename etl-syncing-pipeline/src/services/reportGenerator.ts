import * as fs from 'fs';
import * as path from 'path';
import { DiffEntry, SyncStats } from '../types';
const createObjectCsvWriter = require('csv-writer').createObjectCsvWriter;

export class ReportGenerator {
  private outputDir: string;

  constructor(outputDir: string = './reports') {
    this.outputDir = outputDir;
    this.ensureOutputDir();
  }

  /**
   * Generates a comprehensive diff report
   */
  async generateDiffReport(
    diffEntries: DiffEntry[],
    stats: SyncStats,
    filename?: string
  ): Promise<string> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const reportFilename = filename || `sync-report-${timestamp}.json`;
    const reportPath = path.join(this.outputDir, reportFilename);

    const report = {
      metadata: {
        generatedAt: new Date().toISOString(),
        totalEntries: diffEntries.length,
        stats,
      },
      entries: diffEntries,
      summary: {
        created: diffEntries.filter(e => e.action === 'created').length,
        updated: diffEntries.filter(e => e.action === 'updated').length,
        skipped: diffEntries.filter(e => e.action === 'skipped').length,
        errors: diffEntries.filter(e => e.action === 'error').length,
      },
    };

    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(`📊 Diff report generated: ${reportPath}`);

    // Also generate CSV report
    await this.generateCSVReport(diffEntries, reportFilename.replace('.json', '.csv'));

    return reportPath;
  }

  /**
   * Generates a CSV report
   */
  async generateCSVReport(diffEntries: DiffEntry[], filename: string): Promise<string> {
    const reportPath = path.join(this.outputDir, filename);

    const csvWriter = createObjectCsvWriter({
      path: reportPath,
      header: [
        { id: 'action', title: 'Action' },
        { id: 'sourceId', title: 'Source ID' },
        { id: 'targetId', title: 'Target ID' },
        { id: 'email', title: 'Email' },
        { id: 'name', title: 'Name' },
        { id: 'company', title: 'Company' },
        { id: 'reason', title: 'Reason' },
        { id: 'error', title: 'Error' },
        { id: 'differences', title: 'Differences' },
      ],
    });

    const records = diffEntries.map(entry => ({
      action: entry.action,
      sourceId: entry.sourceId,
      targetId: entry.targetId || '',
      email: entry.sourceData.email || entry.targetData?.email_address || '',
      name: `${entry.sourceData.firstName} ${entry.sourceData.lastName}`,
      company: entry.sourceData.company || entry.targetData?.company_name || '',
      reason: entry.reason || '',
      error: entry.error || '',
      differences: entry.differences 
        ? entry.differences.map(d => `${d.field}: ${d.oldValue} → ${d.newValue}`).join('; ')
        : '',
    }));

    await csvWriter.writeRecords(records);
    console.log(`📄 CSV report generated: ${reportPath}`);

    return reportPath;
  }

  /**
   * Generates a summary report
   */
  generateSummaryReport(stats: SyncStats, diffEntries: DiffEntry[]): string {
    const summary = `
╔══════════════════════════════════════════════════════════╗
║           ETL Sync Pipeline - Summary Report             ║
╚══════════════════════════════════════════════════════════╝

📊 Statistics:
   • Total Fetched:        ${stats.totalFetched}
   • Total Transformed:    ${stats.totalTransformed}
   • Total Written:        ${stats.totalWritten}
   • Total Skipped:        ${stats.totalSkipped}
   • Total Errors:         ${stats.totalErrors}
   • Duplicates Found:     ${stats.duplicatesFound}
   • Missing Required:     ${stats.missingRequiredFields}

📈 Actions:
   • Created:              ${diffEntries.filter(e => e.action === 'created').length}
   • Updated:              ${diffEntries.filter(e => e.action === 'updated').length}
   • Skipped:              ${diffEntries.filter(e => e.action === 'skipped').length}
   • Errors:               ${diffEntries.filter(e => e.action === 'error').length}

⏱️  Duration:              ${stats.duration ? `${(stats.duration / 1000).toFixed(2)}s` : 'N/A'}
🕐 Started:               ${stats.startTime.toISOString()}
🕐 Finished:              ${stats.endTime?.toISOString() || 'N/A'}

${stats.totalErrors > 0 ? '⚠️  Some errors occurred. Check the detailed report for more information.' : '✅ Sync completed successfully!'}
    `.trim();

    console.log(summary);

    // Save summary to file
    const summaryPath = path.join(this.outputDir, `summary-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`);
    fs.writeFileSync(summaryPath, summary);
    console.log(`📋 Summary report saved: ${summaryPath}`);

    return summary;
  }

  /**
   * Ensures output directory exists
   */
  private ensureOutputDir(): void {
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
  }
}

