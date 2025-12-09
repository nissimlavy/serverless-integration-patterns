import { CRMAContact, CRMContact, FieldMapping } from '../types';

export class Transformer {
  private fieldMappings: FieldMapping[];

  constructor(fieldMappings: FieldMapping[] = []) {
    this.fieldMappings = fieldMappings.length > 0 
      ? fieldMappings 
      : this.getDefaultMappings();
  }

  /**
   * Transforms a CRM A contact to CRM B format
   */
  transform(contact: CRMAContact): CRMContact {
    const transformed: Partial<CRMContact> = {};

    // Apply field mappings
    for (const mapping of this.fieldMappings) {
      const sourceValue = this.getNestedValue(contact, mapping.sourceField);
      
      if (sourceValue !== undefined && sourceValue !== null) {
        // Apply transformation if provided
        const value = mapping.transform 
          ? mapping.transform(sourceValue)
          : sourceValue;
        
        this.setNestedValue(transformed, mapping.targetField, value);
      } else if (mapping.defaultValue !== undefined) {
        // Use default value if source is missing
        this.setNestedValue(transformed, mapping.targetField, mapping.defaultValue);
      } else if (mapping.required) {
        // Required field is missing - will be handled by validator
        this.setNestedValue(transformed, mapping.targetField, null);
      }
    }

    // Handle address transformation
    if (contact.address) {
      transformed.address_line1 = contact.address.street;
      transformed.city = contact.address.city;
      transformed.state = contact.address.state;
      transformed.postal_code = contact.address.zip;
      transformed.country = contact.address.country;
    }

    // Handle custom fields
    if (contact.customFields) {
      transformed.custom_attributes = contact.customFields;
    }

    // Preserve timestamps
    if (contact.createdAt) {
      transformed.created_at = contact.createdAt;
    }
    if (contact.updatedAt) {
      transformed.updated_at = contact.updatedAt;
    }

    return transformed as CRMContact;
  }

  /**
   * Gets default field mappings
   */
  private getDefaultMappings(): FieldMapping[] {
    return [
      {
        sourceField: 'firstName',
        targetField: 'first_name',
        required: true,
      },
      {
        sourceField: 'lastName',
        targetField: 'last_name',
        required: true,
      },
      {
        sourceField: 'email',
        targetField: 'email_address',
        required: true,
        transform: (value: string) => value.toLowerCase().trim(),
      },
      {
        sourceField: 'phone',
        targetField: 'phone_number',
        transform: (value: string) => this.normalizePhone(value),
      },
      {
        sourceField: 'company',
        targetField: 'company_name',
      },
      {
        sourceField: 'title',
        targetField: 'job_title',
      },
    ];
  }

  /**
   * Normalizes phone number format
   */
  private normalizePhone(phone: string): string {
    if (!phone) return '';
    // Remove all non-digit characters except + at the start
    return phone.replace(/(?!^\+)\D/g, '');
  }

  /**
   * Gets nested value from object using dot notation
   */
  private getNestedValue(obj: any, path: string): any {
    const keys = path.split('.');
    let value = obj;
    
    for (const key of keys) {
      if (value === null || value === undefined) {
        return undefined;
      }
      value = value[key];
    }
    
    return value;
  }

  /**
   * Sets nested value in object using dot notation
   */
  private setNestedValue(obj: any, path: string, value: any): void {
    const keys = path.split('.');
    let current = obj;
    
    for (let i = 0; i < keys.length - 1; i++) {
      const key = keys[i];
      if (!current[key] || typeof current[key] !== 'object') {
        current[key] = {};
      }
      current = current[key];
    }
    
    current[keys[keys.length - 1]] = value;
  }

  /**
   * Validates that required fields are present
   */
  validate(contact: CRMContact, requiredFields: string[]): { valid: boolean; missingFields: string[] } {
    const missingFields: string[] = [];

    for (const field of requiredFields) {
      const value = this.getNestedValue(contact, field);
      if (value === undefined || value === null || value === '') {
        missingFields.push(field);
      }
    }

    return {
      valid: missingFields.length === 0,
      missingFields,
    };
  }
}

