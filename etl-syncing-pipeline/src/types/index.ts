// CRM A Contact Format (Source)
export interface CRMAContact {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  company?: string;
  title?: string;
  address?: {
    street?: string;
    city?: string;
    state?: string;
    zip?: string;
    country?: string;
  };
  customFields?: Record<string, any>;
  createdAt?: string;
  updatedAt?: string;
}

// CRM B Contact Format (Destination)
export interface CRMContact {
  id?: string;
  first_name: string;
  last_name: string;
  email_address: string;
  phone_number?: string;
  company_name?: string;
  job_title?: string;
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
  custom_attributes?: Record<string, any>;
  created_at?: string;
  updated_at?: string;
}

// Field Mapping Configuration
export interface FieldMapping {
  sourceField: string;
  targetField: string;
  transform?: (value: any) => any;
  required?: boolean;
  defaultValue?: any;
}

// Sync Statistics
export interface SyncStats {
  totalFetched: number;
  totalTransformed: number;
  totalWritten: number;
  totalSkipped: number;
  totalErrors: number;
  duplicatesFound: number;
  missingRequiredFields: number;
  startTime: Date;
  endTime?: Date;
  duration?: number;
}

// Diff Report Entry
export interface DiffEntry {
  action: 'created' | 'updated' | 'skipped' | 'error';
  sourceId: string;
  targetId?: string;
  sourceData: CRMAContact;
  targetData?: CRMContact;
  reason?: string;
  error?: string;
  differences?: Array<{
    field: string;
    oldValue: any;
    newValue: any;
  }>;
}

// Deduplication Key
export interface DedupeKey {
  email?: string;
  phone?: string;
  name?: string;
}

// Sync Configuration
export interface SyncConfig {
  batchSize: number;
  dryRun: boolean;
  reportOutputDir: string;
  fieldMappings: FieldMapping[];
  dedupeByEmail: boolean;
  dedupeByPhone: boolean;
  dedupeByName: boolean;
  requiredFields: string[];
}

