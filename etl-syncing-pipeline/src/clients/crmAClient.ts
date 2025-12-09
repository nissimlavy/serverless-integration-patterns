import axios, { AxiosInstance } from 'axios';
import { CRMAContact } from '../types';
import * as dotenv from 'dotenv';

dotenv.config();

export class CRMAClient {
  private client: AxiosInstance;
  private apiUrl: string;

  constructor() {
    this.apiUrl = process.env.CRMA_API_URL || 'https://api.crma.example.com';
    
    this.client = axios.create({
      baseURL: this.apiUrl,
      headers: {
        'Authorization': `Bearer ${process.env.CRMA_API_KEY || 'mock-key'}`,
        'Content-Type': 'application/json',
      },
      timeout: 30000,
    });
  }

  /**
   * Fetches all contacts from CRM A
   */
  async fetchContacts(): Promise<CRMAContact[]> {
    try {
      // In production, this would make a real API call
      // For demo purposes, we'll return mock data
      if (process.env.NODE_ENV === 'development' || !process.env.CRMA_API_KEY) {
        return this.getMockContacts();
      }

      const response = await this.client.get('/contacts');
      return response.data.contacts || response.data;
    } catch (error) {
      console.error('Error fetching contacts from CRM A:', error);
      // Fallback to mock data for demo
      return this.getMockContacts();
    }
  }

  /**
   * Fetches a single contact by ID
   */
  async fetchContactById(id: string): Promise<CRMAContact | null> {
    try {
      if (process.env.NODE_ENV === 'development' || !process.env.CRMA_API_KEY) {
        const mockContacts = this.getMockContacts();
        return mockContacts.find(c => c.id === id) || null;
      }

      const response = await this.client.get(`/contacts/${id}`);
      return response.data;
    } catch (error) {
      console.error(`Error fetching contact ${id} from CRM A:`, error);
      return null;
    }
  }

  /**
   * Mock contacts for development/demo
   */
  private getMockContacts(): CRMAContact[] {
    return [
      {
        id: '1',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1-555-0101',
        company: 'Acme Corp',
        title: 'CEO',
        address: {
          street: '123 Main St',
          city: 'San Francisco',
          state: 'CA',
          zip: '94102',
          country: 'USA',
        },
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-15T10:30:00Z',
      },
      {
        id: '2',
        firstName: 'Jane',
        lastName: 'Smith',
        email: 'jane.smith@example.com',
        phone: '+1-555-0102',
        company: 'Tech Startup Inc',
        title: 'CTO',
        address: {
          street: '456 Oak Ave',
          city: 'New York',
          state: 'NY',
          zip: '10001',
          country: 'USA',
        },
        createdAt: '2024-01-02T00:00:00Z',
        updatedAt: '2024-01-16T11:00:00Z',
      },
      {
        id: '3',
        firstName: 'Bob',
        lastName: 'Johnson',
        email: 'bob.johnson@example.com',
        company: 'Global Industries',
        title: 'VP Sales',
        address: {
          street: '789 Pine Rd',
          city: 'Chicago',
          state: 'IL',
          zip: '60601',
          country: 'USA',
        },
        createdAt: '2024-01-03T00:00:00Z',
        updatedAt: '2024-01-17T12:00:00Z',
      },
      {
        id: '4',
        firstName: 'Alice',
        lastName: 'Williams',
        email: 'alice.williams@example.com',
        phone: '+1-555-0104',
        company: 'Design Studio',
        title: 'Creative Director',
        createdAt: '2024-01-04T00:00:00Z',
        updatedAt: '2024-01-18T13:00:00Z',
      },
      {
        id: '5',
        firstName: 'Charlie',
        lastName: 'Brown',
        email: 'charlie.brown@example.com',
        phone: '+1-555-0105',
        company: 'Marketing Agency',
        title: 'Marketing Manager',
        address: {
          street: '321 Elm St',
          city: 'Los Angeles',
          state: 'CA',
          zip: '90001',
          country: 'USA',
        },
        createdAt: '2024-01-05T00:00:00Z',
        updatedAt: '2024-01-19T14:00:00Z',
      },
    ];
  }
}

