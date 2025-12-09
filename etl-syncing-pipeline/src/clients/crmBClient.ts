import axios, { AxiosInstance } from 'axios';
import { CRMContact } from '../types';
import * as dotenv from 'dotenv';

dotenv.config();

export class CRMBClient {
  private client: AxiosInstance;
  private apiUrl: string;
  private existingContacts: Map<string, CRMContact> = new Map();

  constructor() {
    this.apiUrl = process.env.CRMB_API_URL || 'https://api.crmb.example.com';
    
    this.client = axios.create({
      baseURL: this.apiUrl,
      headers: {
        'Authorization': `Bearer ${process.env.CRMB_API_KEY || 'mock-key'}`,
        'Content-Type': 'application/json',
      },
      timeout: 30000,
    });
  }

  /**
   * Fetches all existing contacts from CRM B
   */
  async fetchExistingContacts(): Promise<CRMContact[]> {
    try {
      // In production, this would make a real API call
      if (process.env.NODE_ENV === 'development' || !process.env.CRMB_API_KEY) {
        return this.getMockExistingContacts();
      }

      const response = await this.client.get('/contacts');
      const contacts = response.data.contacts || response.data;
      
      // Cache contacts for deduplication
      contacts.forEach((contact: CRMContact) => {
        if (contact.id && contact.email_address) {
          this.existingContacts.set(contact.email_address.toLowerCase(), contact);
        }
      });
      
      return contacts;
    } catch (error) {
      console.error('Error fetching existing contacts from CRM B:', error);
      // Fallback to mock data
      return this.getMockExistingContacts();
    }
  }

  /**
   * Checks if a contact exists by email
   */
  async contactExists(email: string): Promise<CRMContact | null> {
    const normalizedEmail = email.toLowerCase();
    
    if (this.existingContacts.has(normalizedEmail)) {
      return this.existingContacts.get(normalizedEmail) || null;
    }

    try {
      if (process.env.NODE_ENV === 'development' || !process.env.CRMB_API_KEY) {
        const mockContacts = this.getMockExistingContacts();
        return mockContacts.find(c => c.email_address.toLowerCase() === normalizedEmail) || null;
      }

      const response = await this.client.get(`/contacts/search?email=${encodeURIComponent(email)}`);
      const contact = response.data;
      
      if (contact && contact.email_address) {
        this.existingContacts.set(normalizedEmail, contact);
        return contact;
      }
      
      return null;
    } catch (error) {
      return null;
    }
  }

  /**
   * Creates a new contact in CRM B
   */
  async createContact(contact: CRMContact): Promise<CRMContact> {
    try {
      if (process.env.NODE_ENV === 'development' || !process.env.CRMB_API_KEY || process.env.DRY_RUN === 'true') {
        console.log(`[DRY RUN] Would create contact: ${contact.email_address}`);
        return { ...contact, id: `mock-${Date.now()}` };
      }

      const response = await this.client.post('/contacts', contact);
      const created = response.data;
      
      // Cache the new contact
      if (created.id && created.email_address) {
        this.existingContacts.set(created.email_address.toLowerCase(), created);
      }
      
      return created;
    } catch (error: any) {
      console.error('Error creating contact in CRM B:', error);
      throw error;
    }
  }

  /**
   * Updates an existing contact in CRM B
   */
  async updateContact(id: string, contact: CRMContact): Promise<CRMContact> {
    try {
      if (process.env.NODE_ENV === 'development' || !process.env.CRMB_API_KEY || process.env.DRY_RUN === 'true') {
        console.log(`[DRY RUN] Would update contact ${id}: ${contact.email_address}`);
        return { ...contact, id };
      }

      const response = await this.client.put(`/contacts/${id}`, contact);
      const updated = response.data;
      
      // Update cache
      if (updated.email_address) {
        this.existingContacts.set(updated.email_address.toLowerCase(), updated);
      }
      
      return updated;
    } catch (error: any) {
      console.error(`Error updating contact ${id} in CRM B:`, error);
      throw error;
    }
  }

  /**
   * Mock existing contacts for development/demo
   */
  private getMockExistingContacts(): CRMContact[] {
    return [
      {
        id: 'b-1',
        first_name: 'Jane',
        last_name: 'Smith',
        email_address: 'jane.smith@example.com',
        phone_number: '+1-555-0102',
        company_name: 'Tech Startup Inc',
        job_title: 'CTO',
        city: 'New York',
        state: 'NY',
        postal_code: '10001',
        country: 'USA',
        created_at: '2024-01-02T00:00:00Z',
        updated_at: '2024-01-16T11:00:00Z',
      },
    ];
  }
}

