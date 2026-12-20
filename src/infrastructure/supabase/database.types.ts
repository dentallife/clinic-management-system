export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      access_requests: {
        Row: {
          approved_user_id: string | null
          designation: string | null
          email: string
          full_name: string
          id: string
          message: string | null
          rejection_reason: string | null
          requested_at: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          approved_user_id?: string | null
          designation?: string | null
          email: string
          full_name: string
          id?: string
          message?: string | null
          rejection_reason?: string | null
          requested_at?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Update: {
          approved_user_id?: string | null
          designation?: string | null
          email?: string
          full_name?: string
          id?: string
          message?: string | null
          rejection_reason?: string | null
          requested_at?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Relationships: []
      }
      support_requests: {
        Row: {
          category: string
          created_at: string
          id: string
          message: string
          rating: number | null
          source: string
          staff_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          id?: string
          message: string
          rating?: number | null
          source?: string
          staff_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          message?: string
          rating?: number | null
          source?: string
          staff_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      appointments: {
        Row: {
          created_at: string
          end_at: string
          google_event_id: string | null
          id: string
          invitation_account: string | null
          invitation_error: string | null
          invitation_sent_at: string | null
          invitation_started_at: string | null
          invitation_status: string
          notes: string | null
          patient_id: string
          reason: string | null
          start_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_at: string
          google_event_id?: string | null
          id?: string
          invitation_account?: string | null
          invitation_error?: string | null
          invitation_sent_at?: string | null
          invitation_started_at?: string | null
          invitation_status?: string
          notes?: string | null
          patient_id: string
          reason?: string | null
          start_at: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          end_at?: string
          google_event_id?: string | null
          id?: string
          invitation_account?: string | null
          invitation_error?: string | null
          invitation_sent_at?: string | null
          invitation_started_at?: string | null
          invitation_status?: string
          notes?: string | null
          patient_id?: string
          reason?: string | null
          start_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      clinic_invitations: {
        Row: {
          accepted_at: string | null
          accepted_user_id: string | null
          access_request_id: string | null
          created_at: string
          created_by: string
                    designation: string | null
          email: string
          expires_at: string
          id: string
                              message: string | null
          recipient_name: string
          revoked_at: string | null
          role: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_user_id?: string | null
          access_request_id?: string | null
          created_at?: string
          created_by: string
                    designation?: string | null
          email: string
          expires_at: string
          id?: string
                              message?: string | null
          recipient_name: string
          revoked_at?: string | null
          role: string
          token_hash: string
        }
        Update: {
          accepted_at?: string | null
          accepted_user_id?: string | null
          access_request_id?: string | null
          created_at?: string
          created_by?: string
                    designation?: string | null
          email?: string
          expires_at?: string
          id?: string
                              message?: string | null
          recipient_name?: string
          revoked_at?: string | null
          role?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "clinic_invitations_access_request_id_fkey"
            columns: ["access_request_id"]
            isOneToOne: false
            referencedRelation: "access_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinic_invitations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      clinic_settings: {
        Row: {
          allow_out_of_hours: boolean
          clinic_name: string
          closing_time: string
          email: string | null
          id: boolean
          opening_time: string
          phone: string | null
          slot_interval_minutes: number
          updated_at: string
          updated_by: string | null
          working_days: number[]
        }
        ComputedFields: never
        Insert: {
          allow_out_of_hours?: boolean
          clinic_name: string
          closing_time?: string
          email?: string | null
          id: boolean
          opening_time?: string
          phone?: string | null
          slot_interval_minutes?: number
          updated_at?: string
          updated_by?: string | null
          working_days?: number[]
        }
        Update: {
          allow_out_of_hours?: boolean
          clinic_name?: string
          closing_time?: string
          email?: string | null
          id?: boolean
          opening_time?: string
          phone?: string | null
          slot_interval_minutes?: number
          updated_at?: string
          updated_by?: string | null
          working_days?: number[]
        }
        Relationships: []
      }
      patient_files: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          category: string
          created_at: string
          description: string | null
          file_size: number
          id: string
          mime_type: string
          object_key: string
          operation_id: string | null
          original_file_name: string
          patient_id: string
          updated_at: string
          upload_status: string
          uploaded_by: string | null
          visit_id: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          category: string
          created_at?: string
          description?: string | null
          file_size: number
          id?: string
          mime_type: string
          object_key?: string
          operation_id?: string | null
          original_file_name: string
          patient_id: string
          updated_at?: string
          upload_status?: string
          uploaded_by?: string | null
          visit_id?: string | null
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          category?: string
          created_at?: string
          description?: string | null
          file_size?: number
          id?: string
          mime_type?: string
          object_key?: string
          operation_id?: string | null
          original_file_name?: string
          patient_id?: string
          updated_at?: string
          upload_status?: string
          uploaded_by?: string | null
          visit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "patient_files_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_files_visit_patient_fk"
            columns: ["visit_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "visits"
            referencedColumns: ["id", "patient_id"]
          },
        ]
      }
      patients: {
        Row: {
          address: string | null
          archived_at: string | null
          archived_by: string | null
          blood_group: string | null
          created_at: string
          date_of_birth: string | null
          email: string | null
          full_name: string
          general_notes: string | null
          id: string
          legacy_age_recorded_at: string | null
          legacy_age_years: number | null
          medical_alerts: string | null
          op_number: string
          phone: string | null
          phone_secondary: string | null
          revision: number
          sex: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          archived_at?: string | null
          archived_by?: string | null
          blood_group?: string | null
          created_at?: string
          date_of_birth?: string | null
          email?: string | null
          full_name: string
          general_notes?: string | null
          id?: string
          legacy_age_recorded_at?: string | null
          legacy_age_years?: number | null
          medical_alerts?: string | null
          op_number: string
          phone?: string | null
          phone_secondary?: string | null
          revision?: number
          sex?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          archived_at?: string | null
          archived_by?: string | null
          blood_group?: string | null
          created_at?: string
          date_of_birth?: string | null
          email?: string | null
          full_name?: string
          general_notes?: string | null
          id?: string
          legacy_age_recorded_at?: string | null
          legacy_age_years?: number | null
          medical_alerts?: string | null
          op_number?: string
          phone?: string | null
          phone_secondary?: string | null
          revision?: number
          sex?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      staff: {
        Row: {
          avatar_url: string | null
          created_at: string
          deactivated_at: string | null
          deactivated_by: string | null
          designation: string | null
          email: string
          full_name: string
          haptics_enabled: boolean | null
          id: string
          joined_at: string
          last_login_at: string | null
          phone: string | null
          role: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          deactivated_at?: string | null
          deactivated_by?: string | null
          designation?: string | null
          email: string
          full_name: string
          haptics_enabled?: boolean | null
          id: string
          joined_at?: string
          last_login_at?: string | null
          phone?: string | null
          role: string
          status?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          deactivated_at?: string | null
          deactivated_by?: string | null
          designation?: string | null
          email?: string
          full_name?: string
          haptics_enabled?: boolean | null
          id?: string
          joined_at?: string
          last_login_at?: string | null
          phone?: string | null
          role?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      treatment_sessions: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          patient_id: string
          performed_at: string
          session_notes: string | null
          treatment_id: string
          visit_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          patient_id: string
          performed_at?: string
          session_notes?: string | null
          treatment_id: string
          visit_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          patient_id?: string
          performed_at?: string
          session_notes?: string | null
          treatment_id?: string
          visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "treatment_sessions_treatment_patient_fk"
            columns: ["treatment_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "treatments"
            referencedColumns: ["id", "patient_id"]
          },
          {
            foreignKeyName: "treatment_sessions_visit_patient_fk"
            columns: ["visit_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "visits"
            referencedColumns: ["id", "patient_id"]
          },
        ]
      }
      treatments: {
        Row: {
          completed_at: string | null
          created_at: string
          description: string | null
          estimated_date: string | null
          id: string
          notes: string | null
          patient_id: string
          status: string
          tooth_numbers: string[] | null
          treatment_date: string | null
          treatment_type: string
          updated_at: string
          visit_id: string | null
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          description?: string | null
          estimated_date?: string | null
          id?: string
          notes?: string | null
          patient_id: string
          status?: string
          tooth_numbers?: string[] | null
          treatment_date?: string | null
          treatment_type: string
          updated_at?: string
          visit_id?: string | null
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          description?: string | null
          estimated_date?: string | null
          id?: string
          notes?: string | null
          patient_id?: string
          status?: string
          tooth_numbers?: string[] | null
          treatment_date?: string | null
          treatment_type?: string
          updated_at?: string
          visit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "treatments_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatments_visit_patient_fk"
            columns: ["visit_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "visits"
            referencedColumns: ["id", "patient_id"]
          },
        ]
      }
      visits: {
        Row: {
          amended_at: string | null
          amended_by: string | null
          amendment_reason: string | null
          appointment_id: string | null
          chief_complaint: string | null
          clinical_findings: string | null
          clinical_notes: string | null
          consent_details: string | null
          created_at: string
          created_by: string | null
          diagnosis: string | null
          finalized_at: string | null
          id: string
          patient_id: string
          procedures_performed: string | null
          updated_at: string
          visited_at: string
        }
        ComputedFields: never
        Insert: {
          amended_at?: string | null
          amended_by?: string | null
          amendment_reason?: string | null
          appointment_id?: string | null
          chief_complaint?: string | null
          clinical_findings?: string | null
          clinical_notes?: string | null
          consent_details?: string | null
          created_at?: string
          created_by?: string | null
          diagnosis?: string | null
          finalized_at?: string | null
          id?: string
          patient_id: string
          procedures_performed?: string | null
          updated_at?: string
          visited_at?: string
        }
        Update: {
          amended_at?: string | null
          amended_by?: string | null
          amendment_reason?: string | null
          appointment_id?: string | null
          chief_complaint?: string | null
          clinical_findings?: string | null
          clinical_notes?: string | null
          consent_details?: string | null
          created_at?: string
          created_by?: string | null
          diagnosis?: string | null
          finalized_at?: string | null
          id?: string
          patient_id?: string
          procedures_performed?: string | null
          updated_at?: string
          visited_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "visits_appointment_patient_fk"
            columns: ["appointment_id", "patient_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id", "patient_id"]
          },
          {
            foreignKeyName: "visits_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      visit_amendments: {
        Row: {
          amended_at: string | null
          amended_by: string | null
          amendment_reason: string | null
          id: string | null
          patient_id: string | null
          previous_data: Json | null
          revision_number: number | null
          visit_id: string | null
        }
        ComputedFields: never
        Insert: {
          amended_at?: never
          amended_by?: never
          amendment_reason?: never
          id?: never
          patient_id?: never
          previous_data?: never
          revision_number?: never
          visit_id?: string | null
        }
        Update: {
          amended_at?: never
          amended_by?: never
          amendment_reason?: never
          id?: never
          patient_id?: never
          previous_data?: never
          revision_number?: never
          visit_id?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      amend_visit: {
        Args: {
          p_chief_complaint?: string
          p_clinical_findings?: string
          p_clinical_notes?: string
          p_consent_details?: string
          p_diagnosis?: string
          p_procedures_performed?: string
          p_reason?: string
          p_visit_id: string
        }
        Returns: {
          amended_at: string | null
          amended_by: string | null
          amendment_reason: string | null
          appointment_id: string | null
          chief_complaint: string | null
          clinical_findings: string | null
          clinical_notes: string | null
          consent_details: string | null
          created_at: string
          created_by: string | null
          diagnosis: string | null
          finalized_at: string | null
          id: string
          patient_id: string
          procedures_performed: string | null
          updated_at: string
          visited_at: string
        }
        SetofOptions: {
          from: "*"
          to: "visits"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      begin_google_invitation: {
        Args: {
          p_account: string
          p_appointment_id: string
          p_updated_at: string
        }
        Returns: Json
      }
      change_staff: {
        Args: { p_action: string; p_target_id: string }
        Returns: undefined
      }
      complete_appointment_with_visit: {
        Args: {
          p_appointment_id: string
          p_chief_complaint?: string
          p_clinical_findings?: string
          p_clinical_notes?: string
          p_consent_details?: string
          p_diagnosis?: string
          p_finalize?: boolean
          p_procedures_performed?: string
          p_visited_at?: string
        }
        Returns: {
          amended_at: string | null
          amended_by: string | null
          amendment_reason: string | null
          appointment_id: string | null
          chief_complaint: string | null
          clinical_findings: string | null
          clinical_notes: string | null
          consent_details: string | null
          created_at: string
          created_by: string | null
          diagnosis: string | null
          finalized_at: string | null
          id: string
          patient_id: string
          procedures_performed: string | null
          updated_at: string
          visited_at: string
        }
        SetofOptions: {
          from: "*"
          to: "visits"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_appointment_tx: {
        Args: {
          p_editing_id?: string | null
          p_end_at: string
          p_expected_updated_at?: string | null
          p_notes?: string | null
          p_patient_id: string
          p_reason?: string | null
          p_start_at: string
        }
        Returns: {
          created_at: string
          end_at: string
          google_event_id: string | null
          id: string
          invitation_account: string | null
          invitation_error: string | null
          invitation_sent_at: string | null
          invitation_started_at: string | null
          invitation_status: string
          notes: string | null
          patient_id: string
          reason: string | null
          start_at: string
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "appointments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      transition_appointment_status: {
        Args: {
          p_appointment_id: string
          p_expected_updated_at: string
          p_status: string
        }
        Returns: {
          created_at: string
          end_at: string
          google_event_id: string | null
          id: string
          invitation_account: string | null
          invitation_error: string | null
          invitation_sent_at: string | null
          invitation_started_at: string | null
          invitation_status: string
          notes: string | null
          patient_id: string
          reason: string | null
          start_at: string
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "appointments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_visit: {
        Args: {
          p_appointment_id?: string | null
          p_chief_complaint?: string | null
          p_clinical_findings?: string | null
          p_clinical_notes?: string | null
          p_consent_details?: string | null
          p_diagnosis?: string | null
          p_finalize?: boolean
          p_patient_id: string
          p_procedures_performed?: string | null
          p_visited_at?: string
        }
        Returns: {
          amended_at: string | null
          amended_by: string | null
          amendment_reason: string | null
          appointment_id: string | null
          chief_complaint: string | null
          clinical_findings: string | null
          clinical_notes: string | null
          consent_details: string | null
          created_at: string
          created_by: string | null
          diagnosis: string | null
          finalized_at: string | null
          id: string
          patient_id: string
          procedures_performed: string | null
          updated_at: string
          visited_at: string
        }
        SetofOptions: {
          from: "*"
          to: "visits"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      current_staff_access: {
        Args: Record<PropertyKey, never>
        Returns: {
          access_request_status: string
          avatar_url: string
          designation: string
          email: string
          full_name: string
          haptics_enabled: boolean
          member_status: string
          phone: string
          role: string
        }[]
      }
      patient_file_action: {
        Args: {
          p_action: string
          p_actor: string
          p_reference: string
          p_upload?: Json
        }
        Returns: Json
      }
      reject_access_request: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      save_patient_tx: {
        Args: {
          p_expected_revision?: number
          p_input: Json
          p_operation_id: string
          p_patient_id?: string
          p_treatments?: Json
        }
        Returns: Json
      }
      set_patient_archived_tx: {
        Args: {
          p_archived: boolean
          p_expected_revision: number
          p_patient_id: string
        }
        Returns: Json
      }
      submit_access_request: {
        Args: { p_designation?: string; p_email: string; p_full_name: string; p_message?: string }
        Returns: Json
      }
      accept_clinic_invitation: {
        Args: { p_token: string }
        Returns: Json
      }
      approve_access_request_with_invitation: {
        Args: {
          p_expires_hours?: number
          p_message?: string
          p_request_id: string
          p_role?: string
        }
        Returns: Json
      }
      create_clinic_invitation: {
        Args: {
          p_access_request_id?: string
          p_designation?: string
          p_email: string
          p_expires_hours?: number
          p_message?: string
          p_recipient_name: string
          p_role?: string
        }
        Returns: Json
      }
      list_admin_activity: {
        Args: { p_limit?: number }
        Returns: {
          action: string
          actor_name: string | null
          actor_role: string | null
          entity_id: string | null
          entity_type: string | null
          occurred_at: string
        }[]
      }
      file_cleanup_status: {
        Args: Record<string, never>
        Returns: {
          last_run_at: string | null
          last_status: string | null
          active: boolean
        }[]
      }
      immutable_unaccent: {
        Args: { p_text: string }
        Returns: string
      }
      patient_directory_stats: {
        Args: { p_month_start: string }
        Returns: {
          total: number
          new_this_month: number
          upcoming_patients: number
          active_treatment_patients: number
        }[]
      }
      patient_directory: {
        Args: {
          p_query?: string | null
          p_quick_filter?: string | null
          p_sex?: string | null
          p_created_after?: string | null
          p_created_before?: string | null
          p_age_min?: number | null
          p_age_max?: number | null
          p_last_visit_from?: string | null
          p_last_visit_to?: string | null
          p_past_due_only?: boolean | null
          p_no_visits_only?: boolean | null
          p_sort?: string | null
          p_sort_dir?: string | null
          p_limit?: number | null
          p_offset?: number | null
        }
        Returns: {
          id: string
          op_number: string
          full_name: string
          date_of_birth: string | null
          legacy_age_years: number | null
          legacy_age_recorded_at: string | null
          sex: string | null
          phone: string | null
          phone_secondary: string | null
          created_at: string
          updated_at: string
          last_visit_at: string | null
          next_start_at: string | null
          next_reason: string | null
          past_due_start_at: string | null
          past_due_count: number
          has_active_treatment: boolean
          active_treatment_type: string | null
          total_count: number
        }[]
      }
      patient_palette_search: {
        Args: { p_query?: string | null }
        Returns: {
          id: string
          op_number: string
          full_name: string
          phone: string | null
          phone_secondary: string | null
          sex: string | null
          date_of_birth: string | null
          legacy_age_years: number | null
          legacy_age_recorded_at: string | null
          archived_at: string | null
          updated_at: string
          last_visit_at: string | null
          has_appointment_today: boolean
        }[]
      }
      regenerate_clinic_invitation: {
        Args: { p_invitation_id: string }
        Returns: Json
      }
      revoke_clinic_invitation: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      validate_invitation: {
        Args: { p_token: string }
        Returns: Json
      }
      search_clinical_text: {
        Args: { p_query: string }
        Returns: {
          patient_id: string
          patient_name: string
          op_number: string
          snippet: string
          source: string
          score: number
        }[]
      }
      update_clinic_settings: {
        Args: {
          p_allow_out_of_hours: boolean
          p_clinic_name: string
          p_closing_time: string
          p_email: string
          p_opening_time: string
          p_phone: string
          p_slot_interval_minutes: number
          p_working_days: number[]
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
