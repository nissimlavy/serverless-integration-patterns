import { CRMAContact, CRMContact, DedupeKey } from '../types';
import { CRMBClient } from '../clients/crmBClient';

export class Deduplicator {
  private crmBClient: CRMBClient;
  private dedupeByEmail: boolean;
  private dedupeByPhone: boolean;
  private dedupeByName: boolean;
  private existingContactsCache: Map<string, CRMContact> = new Map();

  constructor(
    crmBClient: CRMBClient,
    dedupeByEmail: boolean = true,
    dedupeByPhone: boolean = false,
    dedupeByName: boolean = false
  ) {
    this.crmBClient = crmBClient;
    this.dedupeByEmail = dedupeByEmail;
    this.dedupeByPhone = dedupeByPhone;
    this.dedupeByName = dedupeByName;
  }

  /**
   * Initializes deduplication by loading existing contacts
   */
  async initialize(): Promise<void> {
    const existingContacts = await this.crmBClient.fetchExistingContacts();
    
    for (const contact of existingContacts) {
      const key = this.generateKey(contact);
      if (key) {
        this.existingContactsCache.set(key, contact);
      }
    }
  }

  /**
   * Checks if a contact is a duplicate
   */
  async isDuplicate(contact: CRMContact): Promise<{ isDuplicate: boolean; existingContact?: CRMContact }> {
    const key = this.generateKey(contact);
    
    if (!key) {
      return { isDuplicate: false };
    }

    // Check cache first
    if (this.existingContactsCache.has(key)) {
      return {
        isDuplicate: true,
        existingContact: this.existingContactsCache.get(key),
      };
    }

    // Check by email if enabled
    if (this.dedupeByEmail && contact.email_address) {
      const existing = await this.crmBClient.contactExists(contact.email_address);
      if (existing) {
        this.existingContactsCache.set(key, existing);
        return {
          isDuplicate: true,
          existingContact: existing,
        };
      }
    }

    return { isDuplicate: false };
  }

  /**
   * Generates a deduplication key for a contact
   */
  private generateKey(contact: CRMContact): string | null {
    const keys: string[] = [];

    if (this.dedupeByEmail && contact.email_address) {
      keys.push(`email:${contact.email_address.toLowerCase().trim()}`);
    }

    if (this.dedupeByPhone && contact.phone_number) {
      const normalizedPhone = contact.phone_number.replace(/\D/g, '');
      if (normalizedPhone) {
        keys.push(`phone:${normalizedPhone}`);
      }
    }

    if (this.dedupeByName && contact.first_name && contact.last_name) {
      const normalizedName = `${contact.first_name.toLowerCase().trim()}_${contact.last_name.toLowerCase().trim()}`;
      keys.push(`name:${normalizedName}`);
    }

    return keys.length > 0 ? keys.join('|') : null;
  }

  /**
   * Compares two contacts to find differences
   */
  compareContacts(source: CRMContact, target: CRMContact): Array<{ field: string; oldValue: any; newValue: any }> {
    const differences: Array<{ field: string; oldValue: any; newValue: any }> = [];
    const fields = [
      'first_name',
      'last_name',
      'email_address',
      'phone_number',
      'company_name',
      'job_title',
      'city',
      'state',
      'postal_code',
      'country',
    ];

    for (const field of fields) {
      const sourceValue = (source as any)[field];
      const targetValue = (target as any)[field];

      if (sourceValue !== targetValue) {
        differences.push({
          field,
          oldValue: targetValue,
          newValue: sourceValue,
        });
      }
    }

    return differences;
  }

  /**
   * Adds a contact to the cache after creation/update
   */
  addToCache(contact: CRMContact): void {
    const key = this.generateKey(contact);
    if (key) {
      this.existingContactsCache.set(key, contact);
    }
  }
}

