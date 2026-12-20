export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type DocumentType =
  | 'prescription'
  | 'medical_report'
  | 'vaccination_card'
  | 'medical_bill'
  | 'insurance'
  | 'personal'
  | 'other';

export type VerificationStatus = 'pending_review' | 'verified' | 'rejected';
export type MedicineLogStatus = 'taken' | 'skipped';
export type CheckupStatus = 'upcoming' | 'completed' | 'cancelled';
export type MessageRole = 'user' | 'assistant' | 'system';
export type NotificationDeliveryStatus = 'pending' | 'sent' | 'failed' | 'skipped';
export type CatalogMedicineType =
  | 'allopathy'
  | 'ayurveda'
  | 'homeopathy'
  | 'unani'
  | 'siddha'
  | 'supplement'
  | 'other';

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          user_id: string;
          full_name: string;
          avatar_path: string | null;
          timezone: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          full_name?: string;
          avatar_path?: string | null;
          timezone?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          full_name?: string;
          avatar_path?: string | null;
          timezone?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      family_members: {
        Row: {
          id: string;
          user_id: string;
          full_name: string;
          relationship: string;
          date_of_birth: string | null;
          allergies: string[];
          health_notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          full_name: string;
          relationship: string;
          date_of_birth?: string | null;
          allergies?: string[];
          health_notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          full_name?: string;
          relationship?: string;
          date_of_birth?: string | null;
          allergies?: string[];
          health_notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      documents: {
        Row: {
          id: string;
          user_id: string;
          member_id: string | null;
          title: string;
          document_type: DocumentType;
          storage_path: string;
          file_size: number;
          mime_type: string;
          extracted_text: string;
          metadata: Json;
          document_date: string | null;
          verification_status: VerificationStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          member_id?: string | null;
          title: string;
          document_type: DocumentType;
          storage_path: string;
          file_size: number;
          mime_type: string;
          extracted_text?: string;
          metadata?: Json;
          document_date?: string | null;
          verification_status?: VerificationStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          member_id?: string | null;
          title?: string;
          document_type?: DocumentType;
          storage_path?: string;
          file_size?: number;
          mime_type?: string;
          extracted_text?: string;
          metadata?: Json;
          document_date?: string | null;
          verification_status?: VerificationStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      medicines: {
        Row: {
          id: string;
          user_id: string;
          member_id: string | null;
          prescription_id: string | null;
          medicine_name: string;
          strength: string | null;
          dosage_instructions: string | null;
          current_stock: number;
          expiry_date: string | null;
          start_date: string | null;
          end_date: string | null;
          is_verified: boolean;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          member_id?: string | null;
          prescription_id?: string | null;
          medicine_name: string;
          strength?: string | null;
          dosage_instructions?: string | null;
          current_stock?: number;
          expiry_date?: string | null;
          start_date?: string | null;
          end_date?: string | null;
          is_verified?: boolean;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          member_id?: string | null;
          prescription_id?: string | null;
          medicine_name?: string;
          strength?: string | null;
          dosage_instructions?: string | null;
          current_stock?: number;
          expiry_date?: string | null;
          start_date?: string | null;
          end_date?: string | null;
          is_verified?: boolean;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      tablet_reminders: {
        Row: {
          id: string;
          user_id: string;
          medicine_id: string;
          scheduled_time: string;
          timezone: string;
          tablets_per_dose: number;
          repeat_days: number[];
          start_date: string;
          end_date: string | null;
          next_run_at: string | null;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          medicine_id: string;
          scheduled_time: string;
          timezone?: string;
          tablets_per_dose?: number;
          repeat_days?: number[];
          start_date: string;
          end_date?: string | null;
          next_run_at?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          medicine_id?: string;
          scheduled_time?: string;
          timezone?: string;
          tablets_per_dose?: number;
          repeat_days?: number[];
          start_date?: string;
          end_date?: string | null;
          next_run_at?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      medicine_logs: {
        Row: {
          id: string;
          user_id: string;
          medicine_id: string;
          reminder_id: string | null;
          scheduled_at: string | null;
          tablets_taken: number;
          status: MedicineLogStatus;
          recorded_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          medicine_id: string;
          reminder_id?: string | null;
          scheduled_at?: string | null;
          tablets_taken?: number;
          status: MedicineLogStatus;
          recorded_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          medicine_id?: string;
          reminder_id?: string | null;
          scheduled_at?: string | null;
          tablets_taken?: number;
          status?: MedicineLogStatus;
          recorded_at?: string;
        };
        Relationships: [];
      };
      health_checkups: {
        Row: {
          id: string;
          user_id: string;
          member_id: string | null;
          doctor_name: string;
          hospital_name: string | null;
          checkup_type: string;
          appointment_at: string;
          instructions: string | null;
          related_document_id: string | null;
          status: CheckupStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          member_id?: string | null;
          doctor_name: string;
          hospital_name?: string | null;
          checkup_type: string;
          appointment_at: string;
          instructions?: string | null;
          related_document_id?: string | null;
          status?: CheckupStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          member_id?: string | null;
          doctor_name?: string;
          hospital_name?: string | null;
          checkup_type?: string;
          appointment_at?: string;
          instructions?: string | null;
          related_document_id?: string | null;
          status?: CheckupStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      diet_preferences: {
        Row: {
          id: string;
          user_id: string;
          member_id: string | null;
          dietary_preference: string | null;
          allergies: string[];
          disliked_foods: string[];
          user_goal: string | null;
          doctor_restrictions: string | null;
          budget: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          member_id?: string | null;
          dietary_preference?: string | null;
          allergies?: string[];
          disliked_foods?: string[];
          user_goal?: string | null;
          doctor_restrictions?: string | null;
          budget?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          member_id?: string | null;
          dietary_preference?: string | null;
          allergies?: string[];
          disliked_foods?: string[];
          user_goal?: string | null;
          doctor_restrictions?: string | null;
          budget?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      diet_plans: {
        Row: {
          id: string;
          user_id: string;
          member_id: string | null;
          user_request: string;
          meal_plan: Json;
          nutrition_summary: Json;
          source_document_ids: string[];
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          member_id?: string | null;
          user_request: string;
          meal_plan?: Json;
          nutrition_summary?: Json;
          source_document_ids?: string[];
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          member_id?: string | null;
          user_request?: string;
          meal_plan?: Json;
          nutrition_summary?: Json;
          source_document_ids?: string[];
          created_at?: string;
        };
        Relationships: [];
      };
      conversations: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      messages: {
        Row: {
          id: string;
          user_id: string;
          conversation_id: string;
          role: MessageRole;
          content: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          conversation_id: string;
          role: MessageRole;
          content: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          conversation_id?: string;
          role?: MessageRole;
          content?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          endpoint: string;
          subscription_data: Json;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          endpoint: string;
          subscription_data: Json;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          endpoint?: string;
          subscription_data?: Json;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      ai_usage: {
        Row: {
          id: string;
          user_id: string;
          request_date: string;
          request_count: number;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          request_date?: string;
          request_count?: number;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          request_date?: string;
          request_count?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      notification_events: {
        Row: {
          id: string;
          user_id: string;
          reminder_id: string;
          scheduled_at: string;
          delivery_status: NotificationDeliveryStatus;
          attempt_count: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          reminder_id: string;
          scheduled_at: string;
          delivery_status?: NotificationDeliveryStatus;
          attempt_count?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          reminder_id?: string;
          scheduled_at?: string;
          delivery_status?: NotificationDeliveryStatus;
          attempt_count?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      medicine_catalog: {
        Row: {
          id: string;
          medicine_name: string;
          normalized_name: string;
          generic_name: string | null;
          salt_composition: string | null;
          short_composition1: string | null;
          short_composition2: string | null;
          strength: string | null;
          dosage_form: string | null;
          pack_size_label: string | null;
          manufacturer_name: string | null;
          therapeutic_class: string | null;
          medicine_type: CatalogMedicineType;
          price_inr: number | null;
          is_discontinued: boolean;
          is_prescription_required: boolean;
          aliases: string[];
          source_name: string;
          external_source_id: string | null;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          medicine_name: string;
          generic_name?: string | null;
          salt_composition?: string | null;
          short_composition1?: string | null;
          short_composition2?: string | null;
          strength?: string | null;
          dosage_form?: string | null;
          pack_size_label?: string | null;
          manufacturer_name?: string | null;
          therapeutic_class?: string | null;
          medicine_type?: CatalogMedicineType;
          price_inr?: number | null;
          is_discontinued?: boolean;
          is_prescription_required?: boolean;
          aliases?: string[];
          source_name?: string;
          external_source_id?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          medicine_name?: string;
          generic_name?: string | null;
          salt_composition?: string | null;
          short_composition1?: string | null;
          short_composition2?: string | null;
          strength?: string | null;
          dosage_form?: string | null;
          pack_size_label?: string | null;
          manufacturer_name?: string | null;
          therapeutic_class?: string | null;
          medicine_type?: CatalogMedicineType;
          price_inr?: number | null;
          is_discontinued?: boolean;
          is_prescription_required?: boolean;
          aliases?: string[];
          source_name?: string;
          external_source_id?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      record_tablet_consumption: {
        Args: {
          p_medicine_id: string;
          p_reminder_id?: string | null;
          p_scheduled_at?: string | null;
          p_tablets_taken?: number;
          p_status?: MedicineLogStatus;
        };
        Returns: Database['public']['Tables']['medicine_logs']['Row'];
      };
      refill_medicine_stock: {
        Args: {
          p_medicine_id: string;
          p_added_quantity: number;
        };
        Returns: Database['public']['Tables']['medicines']['Row'];
      };
      check_and_consume_ai_quota: {
        Args: {
          p_daily_limit?: number;
          p_global_daily_limit?: number;
          p_increment?: boolean;
        };
        Returns: {
          allowed: boolean;
          account_used: number;
          account_limit: number;
          global_used: number;
          global_limit: number;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
