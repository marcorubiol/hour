export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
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
  public: {
    Tables: {
      access_preset: {
        Row: {
          can_edit_meta: boolean
          container_verb: Database["public"]["Enums"]["access_verb"]
          key: string
          sort: number
        }
        Insert: {
          can_edit_meta?: boolean
          container_verb: Database["public"]["Enums"]["access_verb"]
          key: string
          sort?: number
        }
        Update: {
          can_edit_meta?: boolean
          container_verb?: Database["public"]["Enums"]["access_verb"]
          key?: string
          sort?: number
        }
        Relationships: []
      }
      access_preset_facet: {
        Row: {
          facet_key: string
          preset_key: string
          verb: Database["public"]["Enums"]["access_verb"]
        }
        Insert: {
          facet_key: string
          preset_key: string
          verb: Database["public"]["Enums"]["access_verb"]
        }
        Update: {
          facet_key?: string
          preset_key?: string
          verb?: Database["public"]["Enums"]["access_verb"]
        }
        Relationships: [
          {
            foreignKeyName: "access_preset_facet_preset_key_fkey"
            columns: ["preset_key"]
            isOneToOne: false
            referencedRelation: "access_preset"
            referencedColumns: ["key"]
          },
        ]
      }
      account: {
        Row: {
          billing_email: string | null
          country: string | null
          created_at: string
          custom_fields: Json
          default_fiscal_identity_id: string | null
          deleted_at: string | null
          id: string
          kind: Database["public"]["Enums"]["account_kind"]
          name: string
          previous_slugs: string[]
          settings: Json
          slug: string
          timezone: string
          updated_at: string
        }
        Insert: {
          billing_email?: string | null
          country?: string | null
          created_at?: string
          custom_fields?: Json
          default_fiscal_identity_id?: string | null
          deleted_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["account_kind"]
          name: string
          previous_slugs?: string[]
          settings?: Json
          slug: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          billing_email?: string | null
          country?: string | null
          created_at?: string
          custom_fields?: Json
          default_fiscal_identity_id?: string | null
          deleted_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["account_kind"]
          name?: string
          previous_slugs?: string[]
          settings?: Json
          slug?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_default_fiscal_identity_id_fkey"
            columns: ["default_fiscal_identity_id"]
            isOneToOne: false
            referencedRelation: "fiscal_identity"
            referencedColumns: ["id"]
          },
        ]
      }
      account_membership: {
        Row: {
          accepted_at: string | null
          account_id: string
          invited_at: string
          revoked_at: string | null
          role: Database["public"]["Enums"]["account_role"]
          user_id: string
        }
        Insert: {
          accepted_at?: string | null
          account_id: string
          invited_at?: string
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["account_role"]
          user_id: string
        }
        Update: {
          accepted_at?: string | null
          account_id?: string
          invited_at?: string
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["account_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_membership_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "account"
            referencedColumns: ["id"]
          },
        ]
      }
      asset_version: {
        Row: {
          adapted_from_id: string | null
          created_at: string
          deleted_at: string | null
          direction: Database["public"]["Enums"]["asset_direction"]
          id: string
          kind: Database["public"]["Enums"]["asset_kind"]
          line_id: string | null
          notes: string | null
          performance_id: string | null
          previous_slugs: string[]
          project_id: string | null
          slug: string | null
          updated_at: string
          uploaded_at: string
          uploaded_by: string | null
          url: string
          workspace_id: string
        }
        Insert: {
          adapted_from_id?: string | null
          created_at?: string
          deleted_at?: string | null
          direction?: Database["public"]["Enums"]["asset_direction"]
          id?: string
          kind: Database["public"]["Enums"]["asset_kind"]
          line_id?: string | null
          notes?: string | null
          performance_id?: string | null
          previous_slugs?: string[]
          project_id?: string | null
          slug?: string | null
          updated_at?: string
          uploaded_at?: string
          uploaded_by?: string | null
          url: string
          workspace_id: string
        }
        Update: {
          adapted_from_id?: string | null
          created_at?: string
          deleted_at?: string | null
          direction?: Database["public"]["Enums"]["asset_direction"]
          id?: string
          kind?: Database["public"]["Enums"]["asset_kind"]
          line_id?: string | null
          notes?: string | null
          performance_id?: string | null
          previous_slugs?: string[]
          project_id?: string | null
          slug?: string | null
          updated_at?: string
          uploaded_at?: string
          uploaded_by?: string | null
          url?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "asset_version_adapted_from_id_fkey"
            columns: ["adapted_from_id"]
            isOneToOne: false
            referencedRelation: "asset_version"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_version_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "line"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_version_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_version_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_version_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      audience: {
        Row: {
          created_at: string
          created_by: string | null
          current_text_version: number | null
          default_language: string
          description: string | null
          form_key: string
          id: string
          languages: string[]
          name: string
          status: Database["public"]["Enums"]["audience_status"]
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          current_text_version?: number | null
          default_language?: string
          description?: string | null
          form_key?: string
          id?: string
          languages?: string[]
          name: string
          status?: Database["public"]["Enums"]["audience_status"]
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          current_text_version?: number | null
          default_language?: string
          description?: string | null
          form_key?: string
          id?: string
          languages?: string[]
          name?: string
          status?: Database["public"]["Enums"]["audience_status"]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audience_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      audience_consent_event: {
        Row: {
          actor_user_id: string | null
          age_confirmed: boolean | null
          channel:
            | Database["public"]["Enums"]["audience_consent_channel"]
            | null
          consent_text_id: string | null
          id: string
          import_id: string | null
          ip: unknown
          kind: Database["public"]["Enums"]["audience_consent_event_kind"]
          occurred_at: string
          page_url: string | null
          provider_event_id: string | null
          subscription_id: string
          user_agent: string | null
          workspace_id: string
        }
        Insert: {
          actor_user_id?: string | null
          age_confirmed?: boolean | null
          channel?:
            | Database["public"]["Enums"]["audience_consent_channel"]
            | null
          consent_text_id?: string | null
          id?: string
          import_id?: string | null
          ip?: unknown
          kind: Database["public"]["Enums"]["audience_consent_event_kind"]
          occurred_at?: string
          page_url?: string | null
          provider_event_id?: string | null
          subscription_id: string
          user_agent?: string | null
          workspace_id: string
        }
        Update: {
          actor_user_id?: string | null
          age_confirmed?: boolean | null
          channel?:
            | Database["public"]["Enums"]["audience_consent_channel"]
            | null
          consent_text_id?: string | null
          id?: string
          import_id?: string | null
          ip?: unknown
          kind?: Database["public"]["Enums"]["audience_consent_event_kind"]
          occurred_at?: string
          page_url?: string | null
          provider_event_id?: string | null
          subscription_id?: string
          user_agent?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audience_consent_event_import_fkey"
            columns: ["import_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "audience_import"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "audience_consent_event_subscription_fkey"
            columns: ["subscription_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "audience_subscription"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "audience_consent_event_text_fkey"
            columns: ["consent_text_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "audience_consent_text"
            referencedColumns: ["id", "workspace_id"]
          },
        ]
      }
      audience_consent_text: {
        Row: {
          audience_id: string
          consent_text: string
          created_at: string
          created_by: string | null
          id: string
          info_text: string | null
          language: string
          privacy_url: string | null
          version: number
          workspace_id: string
        }
        Insert: {
          audience_id: string
          consent_text: string
          created_at?: string
          created_by?: string | null
          id?: string
          info_text?: string | null
          language: string
          privacy_url?: string | null
          version: number
          workspace_id: string
        }
        Update: {
          audience_id?: string
          consent_text?: string
          created_at?: string
          created_by?: string | null
          id?: string
          info_text?: string | null
          language?: string
          privacy_url?: string | null
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audience_consent_text_audience_fkey"
            columns: ["audience_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "audience"
            referencedColumns: ["id", "workspace_id"]
          },
        ]
      }
      audience_import: {
        Row: {
          audience_id: string
          basis_kind: Database["public"]["Enums"]["mail_basis_kind"]
          declared_at: string
          declared_by: string | null
          filename: string | null
          id: string
          imported_count: number
          reviewed_at: string | null
          reviewed_by: string | null
          row_count: number
          skipped: Json
          source_note: string
          statement_language: string
          statement_text: string
          statement_version: number
          status: Database["public"]["Enums"]["audience_import_status"]
          updated_at: string
          workspace_id: string
        }
        Insert: {
          audience_id: string
          basis_kind: Database["public"]["Enums"]["mail_basis_kind"]
          declared_at?: string
          declared_by?: string | null
          filename?: string | null
          id?: string
          imported_count?: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          row_count?: number
          skipped?: Json
          source_note: string
          statement_language: string
          statement_text: string
          statement_version?: number
          status?: Database["public"]["Enums"]["audience_import_status"]
          updated_at?: string
          workspace_id: string
        }
        Update: {
          audience_id?: string
          basis_kind?: Database["public"]["Enums"]["mail_basis_kind"]
          declared_at?: string
          declared_by?: string | null
          filename?: string | null
          id?: string
          imported_count?: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          row_count?: number
          skipped?: Json
          source_note?: string
          statement_language?: string
          statement_text?: string
          statement_version?: number
          status?: Database["public"]["Enums"]["audience_import_status"]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audience_import_audience_fkey"
            columns: ["audience_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "audience"
            referencedColumns: ["id", "workspace_id"]
          },
        ]
      }
      audience_subscription: {
        Row: {
          address: string
          audience_id: string
          basis_kind: Database["public"]["Enums"]["mail_basis_kind"]
          confirm_expires_at: string | null
          confirm_last_sent_at: string | null
          confirm_provider_message_id: string | null
          confirm_sent_count: number
          confirm_token_hash: string | null
          confirmed_at: string | null
          consent_text_id: string | null
          created_at: string
          id: string
          import_id: string | null
          language: string
          name: string | null
          source: Database["public"]["Enums"]["audience_source"]
          status: Database["public"]["Enums"]["audience_subscription_status"]
          unsubscribed_at: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          address: string
          audience_id: string
          basis_kind?: Database["public"]["Enums"]["mail_basis_kind"]
          confirm_expires_at?: string | null
          confirm_last_sent_at?: string | null
          confirm_provider_message_id?: string | null
          confirm_sent_count?: number
          confirm_token_hash?: string | null
          confirmed_at?: string | null
          consent_text_id?: string | null
          created_at?: string
          id?: string
          import_id?: string | null
          language?: string
          name?: string | null
          source: Database["public"]["Enums"]["audience_source"]
          status?: Database["public"]["Enums"]["audience_subscription_status"]
          unsubscribed_at?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          address?: string
          audience_id?: string
          basis_kind?: Database["public"]["Enums"]["mail_basis_kind"]
          confirm_expires_at?: string | null
          confirm_last_sent_at?: string | null
          confirm_provider_message_id?: string | null
          confirm_sent_count?: number
          confirm_token_hash?: string | null
          confirmed_at?: string | null
          consent_text_id?: string | null
          created_at?: string
          id?: string
          import_id?: string | null
          language?: string
          name?: string | null
          source?: Database["public"]["Enums"]["audience_source"]
          status?: Database["public"]["Enums"]["audience_subscription_status"]
          unsubscribed_at?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audience_subscription_audience_fkey"
            columns: ["audience_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "audience"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "audience_subscription_import_fkey"
            columns: ["import_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "audience_import"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "audience_subscription_text_fkey"
            columns: ["consent_text_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "audience_consent_text"
            referencedColumns: ["id", "workspace_id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          changes: Json | null
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          workspace_id: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          changes?: Json | null
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          workspace_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          changes?: Json | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      availability_block: {
        Row: {
          certainty: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          ends_on: string
          id: string
          note: string | null
          person_id: string | null
          starts_on: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          certainty?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          ends_on: string
          id?: string
          note?: string | null
          person_id?: string | null
          starts_on: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          certainty?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          ends_on?: string
          id?: string
          note?: string | null
          person_id?: string | null
          starts_on?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "availability_block_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "availability_block_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "availability_block_workspace_person_fkey"
            columns: ["workspace_id", "person_id"]
            isOneToOne: false
            referencedRelation: "workspace_person"
            referencedColumns: ["workspace_id", "person_id"]
          },
        ]
      }
      bolo: {
        Row: {
          card_display_prefs: Json | null
          city: string | null
          confirmed_at: string | null
          contract_sent_at: string | null
          contract_signed_at: string | null
          conversation_id: string | null
          country: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          fee_amount: number | null
          fee_currency: string | null
          id: string
          line_id: string | null
          project_id: string
          status: Database["public"]["Enums"]["performance_status"]
          updated_at: string
          venue_name: string | null
          workspace_id: string
        }
        Insert: {
          card_display_prefs?: Json | null
          city?: string | null
          confirmed_at?: string | null
          contract_sent_at?: string | null
          contract_signed_at?: string | null
          conversation_id?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          fee_amount?: number | null
          fee_currency?: string | null
          id?: string
          line_id?: string | null
          project_id: string
          status?: Database["public"]["Enums"]["performance_status"]
          updated_at?: string
          venue_name?: string | null
          workspace_id: string
        }
        Update: {
          card_display_prefs?: Json | null
          city?: string | null
          confirmed_at?: string | null
          contract_sent_at?: string | null
          contract_signed_at?: string | null
          conversation_id?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          fee_amount?: number | null
          fee_currency?: string | null
          id?: string
          line_id?: string | null
          project_id?: string
          status?: Database["public"]["Enums"]["performance_status"]
          updated_at?: string
          venue_name?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bolo_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bolo_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "line"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bolo_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bolo_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      bolo_status_change: {
        Row: {
          bolo_id: string
          changed_at: string
          changed_by: string | null
          from_status: Database["public"]["Enums"]["performance_status"]
          id: string
          project_id: string
          to_status: Database["public"]["Enums"]["performance_status"]
          workspace_id: string
        }
        Insert: {
          bolo_id: string
          changed_at?: string
          changed_by?: string | null
          from_status: Database["public"]["Enums"]["performance_status"]
          id?: string
          project_id: string
          to_status: Database["public"]["Enums"]["performance_status"]
          workspace_id: string
        }
        Update: {
          bolo_id?: string
          changed_at?: string
          changed_by?: string | null
          from_status?: Database["public"]["Enums"]["performance_status"]
          id?: string
          project_id?: string
          to_status?: Database["public"]["Enums"]["performance_status"]
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bolo_status_change_bolo_id_fkey"
            columns: ["bolo_id"]
            isOneToOne: false
            referencedRelation: "bolo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bolo_status_change_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "user_profile"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bolo_status_change_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bolo_status_change_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_busy: {
        Row: {
          all_day: boolean
          connection_id: string
          created_at: string
          ends_at: string
          id: string
          person_id: string | null
          source_calendar_id: string | null
          starts_at: string
          user_id: string
        }
        Insert: {
          all_day?: boolean
          connection_id: string
          created_at?: string
          ends_at: string
          id?: string
          person_id?: string | null
          source_calendar_id?: string | null
          starts_at: string
          user_id: string
        }
        Update: {
          all_day?: boolean
          connection_id?: string
          created_at?: string
          ends_at?: string
          id?: string
          person_id?: string | null
          source_calendar_id?: string | null
          starts_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_busy_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "calendar_connection"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_busy_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_change_proposal: {
        Row: {
          connection_id: string
          created_at: string
          date_id: string
          id: string
          proposed_all_day: boolean
          proposed_ends_at: string | null
          proposed_starts_at: string
          remote_etag: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          connection_id: string
          created_at?: string
          date_id: string
          id?: string
          proposed_all_day?: boolean
          proposed_ends_at?: string | null
          proposed_starts_at: string
          remote_etag?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          connection_id?: string
          created_at?: string
          date_id?: string
          id?: string
          proposed_all_day?: boolean
          proposed_ends_at?: string | null
          proposed_starts_at?: string
          remote_etag?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_change_proposal_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "calendar_connection"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_change_proposal_date_id_fkey"
            columns: ["date_id"]
            isOneToOne: false
            referencedRelation: "date"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_connection: {
        Row: {
          account_email: string
          alarm_mode: string
          available_calendars: Json
          busy_calendar_ids: Json
          calendar_home_url: string | null
          created_at: string
          credentials_ciphertext: string
          dirty: boolean
          managed_calendar_id: string | null
          id: string
          key_version: number
          last_error: string | null
          last_synced_at: string | null
          leased_until: string | null
          principal_url: string | null
          provider: string
          status: string
          sync_cursor: string | null
          updated_at: string
          user_id: string
          watch_channel_id: string | null
          watch_expires_at: string | null
          watch_resource_id: string | null
          watch_token_hash: string | null
        }
        Insert: {
          account_email: string
          alarm_mode?: string
          available_calendars?: Json
          busy_calendar_ids?: Json
          calendar_home_url?: string | null
          created_at?: string
          credentials_ciphertext: string
          dirty?: boolean
          managed_calendar_id?: string | null
          id?: string
          key_version?: number
          last_error?: string | null
          last_synced_at?: string | null
          leased_until?: string | null
          principal_url?: string | null
          provider: string
          status?: string
          sync_cursor?: string | null
          updated_at?: string
          user_id: string
          watch_channel_id?: string | null
          watch_expires_at?: string | null
          watch_resource_id?: string | null
          watch_token_hash?: string | null
        }
        Update: {
          account_email?: string
          alarm_mode?: string
          available_calendars?: Json
          busy_calendar_ids?: Json
          calendar_home_url?: string | null
          created_at?: string
          credentials_ciphertext?: string
          dirty?: boolean
          managed_calendar_id?: string | null
          id?: string
          key_version?: number
          last_error?: string | null
          last_synced_at?: string | null
          leased_until?: string | null
          principal_url?: string | null
          provider?: string
          status?: string
          sync_cursor?: string | null
          updated_at?: string
          user_id?: string
          watch_channel_id?: string | null
          watch_expires_at?: string | null
          watch_resource_id?: string | null
          watch_token_hash?: string | null
        }
        Relationships: []
      }
      calendar_event_link: {
        Row: {
          connection_id: string
          entity_id: string
          entity_kind: string
          fingerprint: string
          id: string
          last_all_day: boolean
          last_end_at: string | null
          last_start_at: string | null
          remote_etag: string | null
          remote_id: string
          sequence: number
          uid: string
          updated_at: string
        }
        Insert: {
          connection_id: string
          entity_id: string
          entity_kind: string
          fingerprint: string
          id?: string
          last_all_day?: boolean
          last_end_at?: string | null
          last_start_at?: string | null
          remote_etag?: string | null
          remote_id: string
          sequence?: number
          uid: string
          updated_at?: string
        }
        Update: {
          connection_id?: string
          entity_id?: string
          entity_kind?: string
          fingerprint?: string
          id?: string
          last_all_day?: boolean
          last_end_at?: string | null
          last_start_at?: string | null
          remote_etag?: string | null
          remote_id?: string
          sequence?: number
          uid?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_event_link_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "calendar_connection"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_share: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          revoked_at: string | null
          scope: string
          token: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          revoked_at?: string | null
          scope?: string
          token: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          revoked_at?: string | null
          scope?: string
          token?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_share_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      cast_member: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          joined_at: string | null
          left_at: string | null
          notes: string | null
          person_id: string
          project_id: string
          role: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          joined_at?: string | null
          left_at?: string | null
          notes?: string | null
          person_id: string
          project_id: string
          role: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          joined_at?: string | null
          left_at?: string | null
          notes?: string | null
          person_id?: string
          project_id?: string
          role?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cast_member_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cast_member_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cast_member_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cast_member_workspace_person_fkey"
            columns: ["workspace_id", "person_id"]
            isOneToOne: false
            referencedRelation: "workspace_person"
            referencedColumns: ["workspace_id", "person_id"]
          },
        ]
      }
      cast_override: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          performance_id: string
          person_id: string
          reason: string | null
          replaces_person_id: string | null
          role: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          performance_id: string
          person_id: string
          reason?: string | null
          replaces_person_id?: string | null
          role: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          performance_id?: string
          person_id?: string
          reason?: string | null
          replaces_person_id?: string | null
          role?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cast_override_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cast_override_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cast_override_replaces_person_id_fkey"
            columns: ["replaces_person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cast_override_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cast_override_workspace_person_fkey"
            columns: ["workspace_id", "person_id"]
            isOneToOne: false
            referencedRelation: "workspace_person"
            referencedColumns: ["workspace_id", "person_id"]
          },
          {
            foreignKeyName: "cast_override_workspace_replaces_person_fkey"
            columns: ["workspace_id", "replaces_person_id"]
            isOneToOne: false
            referencedRelation: "workspace_person"
            referencedColumns: ["workspace_id", "person_id"]
          },
        ]
      }
      channel_chat: {
        Row: {
          bound_bolo_id: string | null
          bound_conversation_id: string | null
          bound_until: string | null
          channel: string
          created_at: string
          excluded: boolean
          id: string
          kind: string
          owner_user_id: string
          title: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          bound_bolo_id?: string | null
          bound_conversation_id?: string | null
          bound_until?: string | null
          channel?: string
          created_at?: string
          excluded?: boolean
          id?: string
          kind: string
          owner_user_id: string
          title?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          bound_bolo_id?: string | null
          bound_conversation_id?: string | null
          bound_until?: string | null
          channel?: string
          created_at?: string
          excluded?: boolean
          id?: string
          kind?: string
          owner_user_id?: string
          title?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "channel_chat_bound_bolo_id_fkey"
            columns: ["bound_bolo_id"]
            isOneToOne: false
            referencedRelation: "bolo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "channel_chat_bound_conversation_id_fkey"
            columns: ["bound_conversation_id"]
            isOneToOne: false
            referencedRelation: "conversation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "channel_chat_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      channel_chat_member: {
        Row: {
          chat_id: string
          is_self: boolean
          label: string
          name: string
          person_id: string | null
        }
        Insert: {
          chat_id: string
          is_self?: boolean
          label: string
          name: string
          person_id?: string | null
        }
        Update: {
          chat_id?: string
          is_self?: boolean
          label?: string
          name?: string
          person_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "channel_chat_member_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "channel_chat"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "channel_chat_member_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
        ]
      }
      channel_message: {
        Row: {
          body: string | null
          chat_id: string
          created_at: string
          created_by: string
          deleted_at: string | null
          direction: Database["public"]["Enums"]["conversation_event_direction"]
          fingerprint: string
          id: string
          metadata: Json
          occurred_at: string
          sender_label: string
          sender_name: string
          sender_person_id: string | null
          workspace_id: string
        }
        Insert: {
          body?: string | null
          chat_id: string
          created_at?: string
          created_by: string
          deleted_at?: string | null
          direction: Database["public"]["Enums"]["conversation_event_direction"]
          fingerprint: string
          id?: string
          metadata?: Json
          occurred_at: string
          sender_label: string
          sender_name: string
          sender_person_id?: string | null
          workspace_id: string
        }
        Update: {
          body?: string | null
          chat_id?: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          direction?: Database["public"]["Enums"]["conversation_event_direction"]
          fingerprint?: string
          id?: string
          metadata?: Json
          occurred_at?: string
          sender_label?: string
          sender_name?: string
          sender_person_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "channel_message_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "channel_chat"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "channel_message_sender_person_id_fkey"
            columns: ["sender_person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "channel_message_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      collab_snapshot: {
        Row: {
          created_at: string
          id: string
          snapshot: string
          target_id: string
          target_table: string
          version: number
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          snapshot: string
          target_id: string
          target_table: string
          version: number
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          snapshot?: string
          target_id?: string
          target_table?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "collab_snapshot_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      commitment_person: {
        Row: {
          created_at: string
          date_id: string | null
          id: string
          performance_id: string | null
          person_id: string
          project_id: string
          set_by: string | null
          state: Database["public"]["Enums"]["commitment_state"]
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          date_id?: string | null
          id?: string
          performance_id?: string | null
          person_id: string
          project_id: string
          set_by?: string | null
          state: Database["public"]["Enums"]["commitment_state"]
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          date_id?: string | null
          id?: string
          performance_id?: string | null
          person_id?: string
          project_id?: string
          set_by?: string | null
          state?: Database["public"]["Enums"]["commitment_state"]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commitment_person_date_id_fkey"
            columns: ["date_id"]
            isOneToOne: false
            referencedRelation: "date"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commitment_person_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commitment_person_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commitment_person_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commitment_person_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      company_place: {
        Row: {
          address: string | null
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          date_id: string | null
          google_place_id: string | null
          id: string
          kind: string
          name: string | null
          note: string | null
          place_provider: string | null
          place_ref: string | null
          route_from: string | null
          route_to: string | null
          said_by: string | null
          stage_id: string | null
          updated_at: string
          venue_id: string | null
          visit_at: string | null
          workspace_id: string
        }
        Insert: {
          address?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          date_id?: string | null
          google_place_id?: string | null
          id?: string
          kind: string
          name?: string | null
          note?: string | null
          place_provider?: string | null
          place_ref?: string | null
          route_from?: string | null
          route_to?: string | null
          said_by?: string | null
          stage_id?: string | null
          updated_at?: string
          venue_id?: string | null
          visit_at?: string | null
          workspace_id: string
        }
        Update: {
          address?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          date_id?: string | null
          google_place_id?: string | null
          id?: string
          kind?: string
          name?: string | null
          note?: string | null
          place_provider?: string | null
          place_ref?: string | null
          route_from?: string | null
          route_to?: string | null
          said_by?: string | null
          stage_id?: string | null
          updated_at?: string
          venue_id?: string | null
          visit_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_place_date_id_fkey"
            columns: ["date_id"]
            isOneToOne: false
            referencedRelation: "date"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_place_said_by_fkey"
            columns: ["said_by"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_place_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "travel_stage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_place_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_place_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_import: {
        Row: {
          batches: number[]
          created_at: string
          created_by: string | null
          filename: string | null
          filled: Json
          id: string
          last_write_at: string
          notes_created: number
          organizations_created: number
          organizations_filled: number
          persons_created: number
          persons_filled: number
          row_count: number
          rows_done: number
          rows_failed: number
          status: string
          undone_at: string | null
          undone_by: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          batches?: number[]
          created_at?: string
          created_by?: string | null
          filename?: string | null
          filled?: Json
          id?: string
          last_write_at?: string
          notes_created?: number
          organizations_created?: number
          organizations_filled?: number
          persons_created?: number
          persons_filled?: number
          row_count: number
          rows_done?: number
          rows_failed?: number
          status?: string
          undone_at?: string | null
          undone_by?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          batches?: number[]
          created_at?: string
          created_by?: string | null
          filename?: string | null
          filled?: Json
          id?: string
          last_write_at?: string
          notes_created?: number
          organizations_created?: number
          organizations_filled?: number
          persons_created?: number
          persons_filled?: number
          row_count?: number
          rows_done?: number
          rows_failed?: number
          status?: string
          undone_at?: string | null
          undone_by?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_import_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation: {
        Row: {
          contacted_undated: boolean
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          first_contacted_at: string | null
          id: string
          last_contacted_at: string | null
          line_id: string | null
          next_action_at: string | null
          next_action_note: string | null
          not_now_at: string | null
          not_now_until: string | null
          organization_id: string
          previous_slugs: string[]
          private_to: string | null
          project_id: string
          reply_settled_at: string | null
          slug: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          contacted_undated?: boolean
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          first_contacted_at?: string | null
          id?: string
          last_contacted_at?: string | null
          line_id?: string | null
          next_action_at?: string | null
          next_action_note?: string | null
          not_now_at?: string | null
          not_now_until?: string | null
          organization_id: string
          previous_slugs?: string[]
          private_to?: string | null
          project_id: string
          reply_settled_at?: string | null
          slug: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          contacted_undated?: boolean
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          first_contacted_at?: string | null
          id?: string
          last_contacted_at?: string | null
          line_id?: string | null
          next_action_at?: string | null
          next_action_note?: string | null
          not_now_at?: string | null
          not_now_until?: string | null
          organization_id?: string
          previous_slugs?: string[]
          private_to?: string | null
          project_id?: string
          reply_settled_at?: string | null
          slug?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "line"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_workspace_organization_fkey"
            columns: ["workspace_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workspace_organization"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      conversation_contact: {
        Row: {
          conversation_id: string
          created_at: string
          created_by: string | null
          id: string
          is_primary: boolean
          person_id: string
          role: string | null
          since: string | null
          until: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          conversation_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_primary?: boolean
          person_id: string
          role?: string | null
          since?: string | null
          until?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_primary?: boolean
          person_id?: string
          role?: string | null
          since?: string | null
          until?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_contact_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_contact_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_contact_workspace_person_fkey"
            columns: ["workspace_id", "person_id"]
            isOneToOne: false
            referencedRelation: "workspace_person"
            referencedColumns: ["workspace_id", "person_id"]
          },
        ]
      }
      conversation_event: {
        Row: {
          body: string | null
          channel_message_id: string | null
          conversation_id: string
          created_by: string | null
          direction:
            | Database["public"]["Enums"]["conversation_event_direction"]
            | null
          external_ref: string | null
          id: string
          kind: Database["public"]["Enums"]["conversation_event_kind"]
          metadata: Json
          occurred_at: string
          original_url: string | null
          participants: Json
          provenance: Json
          recorded_at: string
          source: Database["public"]["Enums"]["conversation_event_source"]
          workspace_id: string
        }
        Insert: {
          body?: string | null
          channel_message_id?: string | null
          conversation_id: string
          created_by?: string | null
          direction?:
            | Database["public"]["Enums"]["conversation_event_direction"]
            | null
          external_ref?: string | null
          id?: string
          kind: Database["public"]["Enums"]["conversation_event_kind"]
          metadata?: Json
          occurred_at: string
          original_url?: string | null
          participants?: Json
          provenance?: Json
          recorded_at?: string
          source?: Database["public"]["Enums"]["conversation_event_source"]
          workspace_id: string
        }
        Update: {
          body?: string | null
          channel_message_id?: string | null
          conversation_id?: string
          created_by?: string | null
          direction?:
            | Database["public"]["Enums"]["conversation_event_direction"]
            | null
          external_ref?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["conversation_event_kind"]
          metadata?: Json
          occurred_at?: string
          original_url?: string | null
          participants?: Json
          provenance?: Json
          recorded_at?: string
          source?: Database["public"]["Enums"]["conversation_event_source"]
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_event_channel_message_id_fkey"
            columns: ["channel_message_id"]
            isOneToOne: false
            referencedRelation: "channel_message"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_event_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_event_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_read: {
        Row: {
          conversation_id: string
          last_read_at: string
          user_id: string
        }
        Insert: {
          conversation_id: string
          last_read_at?: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          last_read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_read_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversation"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_tag: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          key: string
          label: string | null
          labels: Json
          sort: number
          updated_at: string
          workspace_id: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          key: string
          label?: string | null
          labels?: Json
          sort?: number
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          key?: string
          label?: string | null
          labels?: Json
          sort?: number
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversation_tag_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_tagging: {
        Row: {
          conversation_id: string
          created_at: string
          created_by: string | null
          tag_id: string
          workspace_id: string
        }
        Insert: {
          conversation_id: string
          created_at?: string
          created_by?: string | null
          tag_id: string
          workspace_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          created_by?: string | null
          tag_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_tagging_conversation_fk"
            columns: ["conversation_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "conversation"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "conversation_tagging_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "conversation_tag"
            referencedColumns: ["id"]
          },
        ]
      }
      crew_assignment: {
        Row: {
          contact_override: Json
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          notes: string | null
          performance_id: string
          person_id: string
          role: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          contact_override?: Json
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          notes?: string | null
          performance_id: string
          person_id: string
          role: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          contact_override?: Json
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          notes?: string | null
          performance_id?: string
          person_id?: string
          role?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crew_assignment_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_assignment_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_assignment_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_assignment_workspace_person_fkey"
            columns: ["workspace_id", "person_id"]
            isOneToOne: false
            referencedRelation: "workspace_person"
            referencedColumns: ["workspace_id", "person_id"]
          },
        ]
      }
      date: {
        Row: {
          all_day: boolean
          arrive_eta: string | null
          bolo_id: string | null
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          departed_at: string | null
          departed_by: string | null
          destination_city: string | null
          destination_country: string | null
          ends_at: string | null
          id: string
          kind: Database["public"]["Enums"]["date_kind"]
          line_id: string | null
          notes: string | null
          origin_city: string | null
          origin_country: string | null
          performance_id: string | null
          project_id: string
          season: string | null
          series_id: string | null
          starts_at: string
          status: Database["public"]["Enums"]["date_status"]
          title: string | null
          travel_direction: string | null
          updated_at: string
          venue_id: string | null
          venue_name: string | null
          workspace_id: string
        }
        Insert: {
          all_day?: boolean
          arrive_eta?: string | null
          bolo_id?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          departed_at?: string | null
          departed_by?: string | null
          destination_city?: string | null
          destination_country?: string | null
          ends_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["date_kind"]
          line_id?: string | null
          notes?: string | null
          origin_city?: string | null
          origin_country?: string | null
          performance_id?: string | null
          project_id: string
          season?: string | null
          series_id?: string | null
          starts_at: string
          status?: Database["public"]["Enums"]["date_status"]
          title?: string | null
          travel_direction?: string | null
          updated_at?: string
          venue_id?: string | null
          venue_name?: string | null
          workspace_id: string
        }
        Update: {
          all_day?: boolean
          arrive_eta?: string | null
          bolo_id?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          departed_at?: string | null
          departed_by?: string | null
          destination_city?: string | null
          destination_country?: string | null
          ends_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["date_kind"]
          line_id?: string | null
          notes?: string | null
          origin_city?: string | null
          origin_country?: string | null
          performance_id?: string | null
          project_id?: string
          season?: string | null
          series_id?: string | null
          starts_at?: string
          status?: Database["public"]["Enums"]["date_status"]
          title?: string | null
          travel_direction?: string | null
          updated_at?: string
          venue_id?: string | null
          venue_name?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "date_bolo_id_fkey"
            columns: ["bolo_id"]
            isOneToOne: false
            referencedRelation: "bolo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "date_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "line"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "date_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "date_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "date_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "date_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      date_poll: {
        Row: {
          chosen_option_id: string | null
          created_at: string
          created_by: string | null
          created_date_id: string | null
          deleted_at: string | null
          has_public_link: boolean
          id: string
          kind: Database["public"]["Enums"]["date_kind"]
          line_id: string | null
          notes: string | null
          project_id: string
          public_token_expires_at: string | null
          public_token_hash: string | null
          public_token_revoked_at: string | null
          status: string
          title: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          chosen_option_id?: string | null
          created_at?: string
          created_by?: string | null
          created_date_id?: string | null
          deleted_at?: string | null
          has_public_link?: boolean
          id?: string
          kind?: Database["public"]["Enums"]["date_kind"]
          line_id?: string | null
          notes?: string | null
          project_id: string
          public_token_expires_at?: string | null
          public_token_hash?: string | null
          public_token_revoked_at?: string | null
          status?: string
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          chosen_option_id?: string | null
          created_at?: string
          created_by?: string | null
          created_date_id?: string | null
          deleted_at?: string | null
          has_public_link?: boolean
          id?: string
          kind?: Database["public"]["Enums"]["date_kind"]
          line_id?: string | null
          notes?: string | null
          project_id?: string
          public_token_expires_at?: string | null
          public_token_hash?: string | null
          public_token_revoked_at?: string | null
          status?: string
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "date_poll_chosen_option_fkey"
            columns: ["chosen_option_id"]
            isOneToOne: false
            referencedRelation: "date_poll_option"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "date_poll_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profile"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "date_poll_created_date_id_fkey"
            columns: ["created_date_id"]
            isOneToOne: false
            referencedRelation: "date"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "date_poll_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "line"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "date_poll_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "date_poll_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      date_poll_option: {
        Row: {
          all_day: boolean
          ends_at: string | null
          id: string
          label: string | null
          poll_id: string
          position: number
          starts_at: string
        }
        Insert: {
          all_day?: boolean
          ends_at?: string | null
          id?: string
          label?: string | null
          poll_id: string
          position?: number
          starts_at: string
        }
        Update: {
          all_day?: boolean
          ends_at?: string | null
          id?: string
          label?: string | null
          poll_id?: string
          position?: number
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "date_poll_option_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "date_poll"
            referencedColumns: ["id"]
          },
        ]
      }
      date_poll_vote: {
        Row: {
          id: string
          note: string | null
          option_id: string
          poll_id: string
          response: string
          updated_at: string
          voter_key: string
          voter_name: string
          voter_user_id: string | null
        }
        Insert: {
          id?: string
          note?: string | null
          option_id: string
          poll_id: string
          response: string
          updated_at?: string
          voter_key: string
          voter_name: string
          voter_user_id?: string | null
        }
        Update: {
          id?: string
          note?: string | null
          option_id?: string
          poll_id?: string
          response?: string
          updated_at?: string
          voter_key?: string
          voter_name?: string
          voter_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "date_poll_vote_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "date_poll_option"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "date_poll_vote_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "date_poll"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "date_poll_vote_voter_user_id_fkey"
            columns: ["voter_user_id"]
            isOneToOne: false
            referencedRelation: "user_profile"
            referencedColumns: ["user_id"]
          },
        ]
      }
      desk_set_aside: {
        Row: {
          items: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          items?: Json
          updated_at?: string
          user_id: string
        }
        Update: {
          items?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      expense: {
        Row: {
          amount: number
          bolo_id: string | null
          category: Database["public"]["Enums"]["expense_category"]
          counterparty: string | null
          created_at: string
          created_by: string | null
          currency: string
          custom_fields: Json
          deleted_at: string | null
          description: string
          id: string
          incurred_on: string
          line_id: string | null
          notes: string | null
          paid_by_person_id: string | null
          paid_by_user_id: string | null
          project_id: string | null
          receipt_url: string | null
          reimbursed: boolean
          reimbursed_on: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          amount: number
          bolo_id?: string | null
          category?: Database["public"]["Enums"]["expense_category"]
          counterparty?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          custom_fields?: Json
          deleted_at?: string | null
          description: string
          id?: string
          incurred_on?: string
          line_id?: string | null
          notes?: string | null
          paid_by_person_id?: string | null
          paid_by_user_id?: string | null
          project_id?: string | null
          receipt_url?: string | null
          reimbursed?: boolean
          reimbursed_on?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number
          bolo_id?: string | null
          category?: Database["public"]["Enums"]["expense_category"]
          counterparty?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          custom_fields?: Json
          deleted_at?: string | null
          description?: string
          id?: string
          incurred_on?: string
          line_id?: string | null
          notes?: string | null
          paid_by_person_id?: string | null
          paid_by_user_id?: string | null
          project_id?: string | null
          receipt_url?: string | null
          reimbursed?: boolean
          reimbursed_on?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_bolo_id_fkey"
            columns: ["bolo_id"]
            isOneToOne: false
            referencedRelation: "bolo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "line"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_paid_by_person_id_fkey"
            columns: ["paid_by_person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      facet: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          key: string
          label: string | null
          labels: Json
          sort: number
          updated_at: string
          workspace_id: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          key: string
          label?: string | null
          labels?: Json
          sort?: number
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          key?: string
          label?: string | null
          labels?: Json
          sort?: number
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "facet_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      facet_level: {
        Row: {
          facet_id: string
          level: Database["public"]["Enums"]["container_level"]
        }
        Insert: {
          facet_id: string
          level: Database["public"]["Enums"]["container_level"]
        }
        Update: {
          facet_id?: string
          level?: Database["public"]["Enums"]["container_level"]
        }
        Relationships: [
          {
            foreignKeyName: "facet_level_facet_id_fkey"
            columns: ["facet_id"]
            isOneToOne: false
            referencedRelation: "facet"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_identity: {
        Row: {
          account_id: string | null
          address_line_1: string | null
          address_line_2: string | null
          archived: boolean
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          default_irpf_pct: number | null
          default_vat_pct: number | null
          deleted_at: string | null
          dir3_accounting_office: string | null
          dir3_managing_body: string | null
          dir3_processing_unit: string | null
          iban: string | null
          id: string
          kind: string
          label: string
          legal_name: string
          peppol_endpoint: string | null
          postal_code: string | null
          region: string | null
          siren: string | null
          swift_bic: string | null
          tax_id: string | null
          updated_at: string
          workspace_id: string | null
        }
        Insert: {
          account_id?: string | null
          address_line_1?: string | null
          address_line_2?: string | null
          archived?: boolean
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          default_irpf_pct?: number | null
          default_vat_pct?: number | null
          deleted_at?: string | null
          dir3_accounting_office?: string | null
          dir3_managing_body?: string | null
          dir3_processing_unit?: string | null
          iban?: string | null
          id?: string
          kind: string
          label?: string
          legal_name: string
          peppol_endpoint?: string | null
          postal_code?: string | null
          region?: string | null
          siren?: string | null
          swift_bic?: string | null
          tax_id?: string | null
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          account_id?: string | null
          address_line_1?: string | null
          address_line_2?: string | null
          archived?: boolean
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          default_irpf_pct?: number | null
          default_vat_pct?: number | null
          deleted_at?: string | null
          dir3_accounting_office?: string | null
          dir3_managing_body?: string | null
          dir3_processing_unit?: string | null
          iban?: string | null
          id?: string
          kind?: string
          label?: string
          legal_name?: string
          peppol_endpoint?: string | null
          postal_code?: string | null
          region?: string | null
          siren?: string | null
          swift_bic?: string | null
          tax_id?: string | null
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_identity_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "account"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_identity_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      help_seen: {
        Row: {
          seen: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          seen?: Json
          updated_at?: string
          user_id: string
        }
        Update: {
          seen?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      invoice: {
        Row: {
          country: string | null
          created_at: string
          created_by: string | null
          currency: string
          custom_fields: Json
          deleted_at: string | null
          doc_type: string
          due_on: string | null
          expected_on: string | null
          id: string
          issued_on: string
          issuer_fiscal_identity_id: string | null
          issuer_snapshot: Json | null
          notes: string | null
          number: string | null
          operation_date: string | null
          payer_fiscal_identity_id: string | null
          payer_organization_id: string | null
          payer_snapshot: Json | null
          payment_condition: string | null
          project_id: string | null
          rectification_code: string | null
          rectification_mode: string | null
          rectification_reason: string | null
          rectification_subject: string | null
          rectifies_invoice_id: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          subtotal: number
          total: number
          updated_at: string
          workspace_id: string
        }
        Insert: {
          country?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          custom_fields?: Json
          deleted_at?: string | null
          doc_type?: string
          due_on?: string | null
          expected_on?: string | null
          id?: string
          issued_on?: string
          issuer_fiscal_identity_id?: string | null
          issuer_snapshot?: Json | null
          notes?: string | null
          number?: string | null
          operation_date?: string | null
          payer_fiscal_identity_id?: string | null
          payer_organization_id?: string | null
          payer_snapshot?: Json | null
          payment_condition?: string | null
          project_id?: string | null
          rectification_code?: string | null
          rectification_mode?: string | null
          rectification_reason?: string | null
          rectification_subject?: string | null
          rectifies_invoice_id?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          country?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          custom_fields?: Json
          deleted_at?: string | null
          doc_type?: string
          due_on?: string | null
          expected_on?: string | null
          id?: string
          issued_on?: string
          issuer_fiscal_identity_id?: string | null
          issuer_snapshot?: Json | null
          notes?: string | null
          number?: string | null
          operation_date?: string | null
          payer_fiscal_identity_id?: string | null
          payer_organization_id?: string | null
          payer_snapshot?: Json | null
          payment_condition?: string | null
          project_id?: string | null
          rectification_code?: string | null
          rectification_mode?: string | null
          rectification_reason?: string | null
          rectification_subject?: string | null
          rectifies_invoice_id?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_issuer_fiscal_identity_id_fkey"
            columns: ["issuer_fiscal_identity_id"]
            isOneToOne: false
            referencedRelation: "fiscal_identity"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_payer_fiscal_identity_id_fkey"
            columns: ["payer_fiscal_identity_id"]
            isOneToOne: false
            referencedRelation: "fiscal_identity"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_rectifies_invoice_id_fkey"
            columns: ["rectifies_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_workspace_payer_organization_fkey"
            columns: ["workspace_id", "payer_organization_id"]
            isOneToOne: false
            referencedRelation: "workspace_organization"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      invoice_line: {
        Row: {
          bolo_id: string | null
          created_at: string
          description: string
          id: string
          invoice_id: string
          line_total: number | null
          quantity: number
          unit_amount: number
          updated_at: string
          workspace_id: string
        }
        Insert: {
          bolo_id?: string | null
          created_at?: string
          description: string
          id?: string
          invoice_id: string
          line_total?: number | null
          quantity?: number
          unit_amount: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          bolo_id?: string | null
          created_at?: string
          description?: string
          id?: string
          invoice_id?: string
          line_total?: number | null
          quantity?: number
          unit_amount?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_line_bolo_id_fkey"
            columns: ["bolo_id"]
            isOneToOne: false
            referencedRelation: "bolo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_line_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_line_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_number_series: {
        Row: {
          created_at: string
          fiscal_identity_id: string | null
          id: string
          next_seq: number
          scope_kind: string
          scope_ref: string
          updated_at: string
          workspace_id: string
          year: number
        }
        Insert: {
          created_at?: string
          fiscal_identity_id?: string | null
          id?: string
          next_seq?: number
          scope_kind: string
          scope_ref: string
          updated_at?: string
          workspace_id: string
          year: number
        }
        Update: {
          created_at?: string
          fiscal_identity_id?: string | null
          id?: string
          next_seq?: number
          scope_kind?: string
          scope_ref?: string
          updated_at?: string
          workspace_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_number_series_fiscal_identity_id_fkey"
            columns: ["fiscal_identity_id"]
            isOneToOne: false
            referencedRelation: "fiscal_identity"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_number_series_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_record: {
        Row: {
          chain_key: string
          created_at: string
          generated_at: string
          hash: string
          hash_input: string
          id: string
          invoice_id: string
          invoice_issued_on: string
          invoice_number: string
          invoice_type: string
          issuer_fiscal_identity_id: string | null
          issuer_tax_id: string
          kind: string
          previous_hash: string | null
          previous_record_id: string | null
          rectification_mode: string | null
          seq: number
          total: number
          total_tax: number
          workspace_id: string
        }
        Insert: {
          chain_key: string
          created_at?: string
          generated_at: string
          hash: string
          hash_input: string
          id?: string
          invoice_id: string
          invoice_issued_on: string
          invoice_number: string
          invoice_type: string
          issuer_fiscal_identity_id?: string | null
          issuer_tax_id: string
          kind: string
          previous_hash?: string | null
          previous_record_id?: string | null
          rectification_mode?: string | null
          seq: number
          total: number
          total_tax: number
          workspace_id: string
        }
        Update: {
          chain_key?: string
          created_at?: string
          generated_at?: string
          hash?: string
          hash_input?: string
          id?: string
          invoice_id?: string
          invoice_issued_on?: string
          invoice_number?: string
          invoice_type?: string
          issuer_fiscal_identity_id?: string | null
          issuer_tax_id?: string
          kind?: string
          previous_hash?: string | null
          previous_record_id?: string | null
          rectification_mode?: string | null
          seq?: number
          total?: number
          total_tax?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_record_previous_record_id_fkey"
            columns: ["previous_record_id"]
            isOneToOne: false
            referencedRelation: "invoice_record"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_record_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_tax_line: {
        Row: {
          amount: number
          base_amount: number
          created_at: string
          exempt_reason: string | null
          id: string
          invoice_id: string
          kind: string
          label: string
          ordinal: number
          rate_pct: number
          workspace_id: string
        }
        Insert: {
          amount: number
          base_amount: number
          created_at?: string
          exempt_reason?: string | null
          id?: string
          invoice_id: string
          kind: string
          label: string
          ordinal?: number
          rate_pct?: number
          workspace_id: string
        }
        Update: {
          amount?: number
          base_amount?: number
          created_at?: string
          exempt_reason?: string | null
          id?: string
          invoice_id?: string
          kind?: string
          label?: string
          ordinal?: number
          rate_pct?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_tax_line_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_tax_line_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      line: {
        Row: {
          accent: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          description: string | null
          end_date: string | null
          id: string
          kind: Database["public"]["Enums"]["line_kind"]
          last_navigated_at: string | null
          name: string
          notes: string | null
          previous_slugs: string[]
          project_id: string
          slug: string | null
          start_date: string | null
          status: Database["public"]["Enums"]["line_status"]
          territory: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          accent?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          description?: string | null
          end_date?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["line_kind"]
          last_navigated_at?: string | null
          name: string
          notes?: string | null
          previous_slugs?: string[]
          project_id: string
          slug?: string | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["line_status"]
          territory?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          accent?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          description?: string | null
          end_date?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["line_kind"]
          last_navigated_at?: string | null
          name?: string
          notes?: string | null
          previous_slugs?: string[]
          project_id?: string
          slug?: string | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["line_status"]
          territory?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "line_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_account: {
        Row: {
          address: string
          connected_by: string | null
          created_at: string
          id: string
          last_error: string | null
          last_synced_at: string | null
          messages_ingested: number
          owner_user_id: string | null
          provider: Database["public"]["Enums"]["mail_provider"]
          refresh_token_ciphertext: string
          scope: Database["public"]["Enums"]["mail_account_scope"]
          signature: string | null
          status: Database["public"]["Enums"]["mail_account_status"]
          sync_cursor: string | null
          sync_from: string
          sync_started_at: string | null
          token_key_version: number
          updated_at: string
          workspace_id: string
        }
        Insert: {
          address: string
          connected_by?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          last_synced_at?: string | null
          messages_ingested?: number
          owner_user_id?: string | null
          provider: Database["public"]["Enums"]["mail_provider"]
          refresh_token_ciphertext: string
          scope: Database["public"]["Enums"]["mail_account_scope"]
          signature?: string | null
          status?: Database["public"]["Enums"]["mail_account_status"]
          sync_cursor?: string | null
          sync_from?: string
          sync_started_at?: string | null
          token_key_version?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          address?: string
          connected_by?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          last_synced_at?: string | null
          messages_ingested?: number
          owner_user_id?: string | null
          provider?: Database["public"]["Enums"]["mail_provider"]
          refresh_token_ciphertext?: string
          scope?: Database["public"]["Enums"]["mail_account_scope"]
          signature?: string | null
          status?: Database["public"]["Enums"]["mail_account_status"]
          sync_cursor?: string | null
          sync_from?: string
          sync_started_at?: string | null
          token_key_version?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mail_account_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_account_address: {
        Row: {
          address: string
          backfilled_at: string
          mail_account_id: string
        }
        Insert: {
          address: string
          backfilled_at?: string
          mail_account_id: string
        }
        Update: {
          address?: string
          backfilled_at?: string
          mail_account_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mail_account_address_mail_account_id_fkey"
            columns: ["mail_account_id"]
            isOneToOne: false
            referencedRelation: "mail_account"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_basis: {
        Row: {
          address: string
          evidence_event_id: string | null
          kind: Database["public"]["Enums"]["mail_basis_kind"]
          note: string | null
          recorded_at: string
          recorded_by: string | null
          updated_at: string
          withdrawn_at: string | null
          workspace_id: string
        }
        Insert: {
          address: string
          evidence_event_id?: string | null
          kind: Database["public"]["Enums"]["mail_basis_kind"]
          note?: string | null
          recorded_at?: string
          recorded_by?: string | null
          updated_at?: string
          withdrawn_at?: string | null
          workspace_id: string
        }
        Update: {
          address?: string
          evidence_event_id?: string | null
          kind?: Database["public"]["Enums"]["mail_basis_kind"]
          note?: string | null
          recorded_at?: string
          recorded_by?: string | null
          updated_at?: string
          withdrawn_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mail_basis_evidence_event_id_fkey"
            columns: ["evidence_event_id"]
            isOneToOne: false
            referencedRelation: "conversation_event"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mail_basis_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_domain: {
        Row: {
          checked_at: string | null
          configuration_set: string | null
          created_at: string
          created_by: string | null
          dkim_status: string
          dmarc_record: string | null
          dns_records: Json
          domain: string
          from_local_part: string
          from_name: string | null
          id: string
          last_error: string | null
          mail_from_status: string
          mail_from_subdomain: string
          provider: Database["public"]["Enums"]["mail_sending_provider"]
          purpose: Database["public"]["Enums"]["mail_domain_purpose"]
          tenant_name: string | null
          updated_at: string
          verified_at: string | null
          workspace_id: string
        }
        Insert: {
          checked_at?: string | null
          configuration_set?: string | null
          created_at?: string
          created_by?: string | null
          dkim_status?: string
          dmarc_record?: string | null
          dns_records?: Json
          domain: string
          from_local_part?: string
          from_name?: string | null
          id?: string
          last_error?: string | null
          mail_from_status?: string
          mail_from_subdomain?: string
          provider?: Database["public"]["Enums"]["mail_sending_provider"]
          purpose?: Database["public"]["Enums"]["mail_domain_purpose"]
          tenant_name?: string | null
          updated_at?: string
          verified_at?: string | null
          workspace_id: string
        }
        Update: {
          checked_at?: string | null
          configuration_set?: string | null
          created_at?: string
          created_by?: string | null
          dkim_status?: string
          dmarc_record?: string | null
          dns_records?: Json
          domain?: string
          from_local_part?: string
          from_name?: string | null
          id?: string
          last_error?: string | null
          mail_from_status?: string
          mail_from_subdomain?: string
          provider?: Database["public"]["Enums"]["mail_sending_provider"]
          purpose?: Database["public"]["Enums"]["mail_domain_purpose"]
          tenant_name?: string | null
          updated_at?: string
          verified_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mail_domain_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_message: {
        Row: {
          deferred: boolean
          events_created: number
          mail_account_id: string
          processed_at: string
          provider_message_id: string
          provider_thread_id: string | null
          refs: string[]
          rfc_message_id: string | null
        }
        Insert: {
          deferred?: boolean
          events_created?: number
          mail_account_id: string
          processed_at?: string
          provider_message_id: string
          provider_thread_id?: string | null
          refs?: string[]
          rfc_message_id?: string | null
        }
        Update: {
          deferred?: boolean
          events_created?: number
          mail_account_id?: string
          processed_at?: string
          provider_message_id?: string
          provider_thread_id?: string | null
          refs?: string[]
          rfc_message_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mail_message_mail_account_id_fkey"
            columns: ["mail_account_id"]
            isOneToOne: false
            referencedRelation: "mail_account"
            referencedColumns: ["id"]
          },
        ]
      }
      mail_message_event: {
        Row: {
          conversation_event_id: string
          mail_account_id: string
          provider_message_id: string
        }
        Insert: {
          conversation_event_id: string
          mail_account_id: string
          provider_message_id: string
        }
        Update: {
          conversation_event_id?: string
          mail_account_id?: string
          provider_message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mail_message_event_conversation_event_id_fkey"
            columns: ["conversation_event_id"]
            isOneToOne: true
            referencedRelation: "conversation_event"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mail_message_event_mail_account_id_provider_message_id_fkey"
            columns: ["mail_account_id", "provider_message_id"]
            isOneToOne: false
            referencedRelation: "mail_message"
            referencedColumns: ["mail_account_id", "provider_message_id"]
          },
        ]
      }
      mail_suppression: {
        Row: {
          address: string
          created_at: string
          created_by: string | null
          mailout_recipient_id: string | null
          reason: Database["public"]["Enums"]["mail_suppression_reason"]
          workspace_id: string
        }
        Insert: {
          address: string
          created_at?: string
          created_by?: string | null
          mailout_recipient_id?: string | null
          reason: Database["public"]["Enums"]["mail_suppression_reason"]
          workspace_id: string
        }
        Update: {
          address?: string
          created_at?: string
          created_by?: string | null
          mailout_recipient_id?: string | null
          reason?: Database["public"]["Enums"]["mail_suppression_reason"]
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mail_suppression_mailout_recipient_id_fkey"
            columns: ["mailout_recipient_id"]
            isOneToOne: false
            referencedRelation: "mailout_recipient"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mail_suppression_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      mailout: {
        Row: {
          audience_id: string | null
          audience_mail_domain_id: string | null
          body: string | null
          created_at: string
          created_by: string | null
          design: Json | null
          design_html: string | null
          finished_at: string | null
          from_address: string | null
          from_local_part: string
          from_name: string | null
          id: string
          image_alt: string | null
          image_link_url: string | null
          image_url: string | null
          kind: Database["public"]["Enums"]["mailout_kind"]
          language: string
          line_id: string | null
          mail_domain_id: string | null
          performance_id: string | null
          project_id: string | null
          queued_at: string | null
          queued_by: string | null
          reply_to_address: string | null
          reply_to_mail_account_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["mailout_status"]
          status_reason: string | null
          subject: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          audience_id?: string | null
          audience_mail_domain_id?: string | null
          body?: string | null
          created_at?: string
          created_by?: string | null
          design?: Json | null
          design_html?: string | null
          finished_at?: string | null
          from_address?: string | null
          from_local_part?: string
          from_name?: string | null
          id?: string
          image_alt?: string | null
          image_link_url?: string | null
          image_url?: string | null
          kind?: Database["public"]["Enums"]["mailout_kind"]
          language?: string
          line_id?: string | null
          mail_domain_id?: string | null
          performance_id?: string | null
          project_id?: string | null
          queued_at?: string | null
          queued_by?: string | null
          reply_to_address?: string | null
          reply_to_mail_account_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["mailout_status"]
          status_reason?: string | null
          subject?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          audience_id?: string | null
          audience_mail_domain_id?: string | null
          body?: string | null
          created_at?: string
          created_by?: string | null
          design?: Json | null
          design_html?: string | null
          finished_at?: string | null
          from_address?: string | null
          from_local_part?: string
          from_name?: string | null
          id?: string
          image_alt?: string | null
          image_link_url?: string | null
          image_url?: string | null
          kind?: Database["public"]["Enums"]["mailout_kind"]
          language?: string
          line_id?: string | null
          mail_domain_id?: string | null
          performance_id?: string | null
          project_id?: string | null
          queued_at?: string | null
          queued_by?: string | null
          reply_to_address?: string | null
          reply_to_mail_account_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["mailout_status"]
          status_reason?: string | null
          subject?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mailout_audience_domain_fkey"
            columns: ["audience_mail_domain_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "mail_domain"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "mailout_audience_fkey"
            columns: ["audience_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "audience"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "mailout_domain_fkey"
            columns: ["mail_domain_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "mail_domain"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "mailout_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "line"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mailout_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mailout_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mailout_reply_to_mail_account_id_fkey"
            columns: ["reply_to_mail_account_id"]
            isOneToOne: false
            referencedRelation: "mail_account"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mailout_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      mailout_event: {
        Row: {
          bounce_type: string | null
          created_at: string
          detail: Json
          id: string
          occurred_at: string
          provider_event_id: string
          recipient_id: string
          type: Database["public"]["Enums"]["mailout_event_type"]
          workspace_id: string
        }
        Insert: {
          bounce_type?: string | null
          created_at?: string
          detail?: Json
          id?: string
          occurred_at: string
          provider_event_id: string
          recipient_id: string
          type: Database["public"]["Enums"]["mailout_event_type"]
          workspace_id: string
        }
        Update: {
          bounce_type?: string | null
          created_at?: string
          detail?: Json
          id?: string
          occurred_at?: string
          provider_event_id?: string
          recipient_id?: string
          type?: Database["public"]["Enums"]["mailout_event_type"]
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mailout_event_recipient_fkey"
            columns: ["recipient_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "mailout_recipient"
            referencedColumns: ["id", "workspace_id"]
          },
        ]
      }
      mailout_recipient: {
        Row: {
          address: string | null
          address_kind:
            | Database["public"]["Enums"]["mailout_address_kind"]
            | null
          attempts: number
          audience_subscription_id: string | null
          basis_kind: Database["public"]["Enums"]["mail_basis_kind"] | null
          claimed_at: string | null
          consent_event_id: string | null
          conversation_event_id: string | null
          conversation_id: string | null
          created_at: string
          display_name: string | null
          id: string
          last_error: string | null
          mail_domain_id: string | null
          mailout_id: string
          next_attempt_at: string | null
          person_id: string | null
          provider_message_id: string | null
          rfc_message_id: string | null
          sent_at: string | null
          skip_reason: Database["public"]["Enums"]["mailout_skip_reason"] | null
          status: Database["public"]["Enums"]["mailout_recipient_status"]
          unsubscribe_token: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          address?: string | null
          address_kind?:
            | Database["public"]["Enums"]["mailout_address_kind"]
            | null
          attempts?: number
          audience_subscription_id?: string | null
          basis_kind?: Database["public"]["Enums"]["mail_basis_kind"] | null
          claimed_at?: string | null
          consent_event_id?: string | null
          conversation_event_id?: string | null
          conversation_id?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          last_error?: string | null
          mail_domain_id?: string | null
          mailout_id: string
          next_attempt_at?: string | null
          person_id?: string | null
          provider_message_id?: string | null
          rfc_message_id?: string | null
          sent_at?: string | null
          skip_reason?:
            | Database["public"]["Enums"]["mailout_skip_reason"]
            | null
          status?: Database["public"]["Enums"]["mailout_recipient_status"]
          unsubscribe_token?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          address?: string | null
          address_kind?:
            | Database["public"]["Enums"]["mailout_address_kind"]
            | null
          attempts?: number
          audience_subscription_id?: string | null
          basis_kind?: Database["public"]["Enums"]["mail_basis_kind"] | null
          claimed_at?: string | null
          consent_event_id?: string | null
          conversation_event_id?: string | null
          conversation_id?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          last_error?: string | null
          mail_domain_id?: string | null
          mailout_id?: string
          next_attempt_at?: string | null
          person_id?: string | null
          provider_message_id?: string | null
          rfc_message_id?: string | null
          sent_at?: string | null
          skip_reason?:
            | Database["public"]["Enums"]["mailout_skip_reason"]
            | null
          status?: Database["public"]["Enums"]["mailout_recipient_status"]
          unsubscribe_token?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mailout_recipient_consent_event_fkey"
            columns: ["consent_event_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "audience_consent_event"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "mailout_recipient_conversation_event_id_fkey"
            columns: ["conversation_event_id"]
            isOneToOne: false
            referencedRelation: "conversation_event"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mailout_recipient_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mailout_recipient_domain_fkey"
            columns: ["mail_domain_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "mail_domain"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "mailout_recipient_mailout_fkey"
            columns: ["mailout_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "mailout"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "mailout_recipient_person_fkey"
            columns: ["workspace_id", "person_id"]
            isOneToOne: false
            referencedRelation: "workspace_person"
            referencedColumns: ["workspace_id", "person_id"]
          },
          {
            foreignKeyName: "mailout_recipient_subscription_fkey"
            columns: ["audience_subscription_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "audience_subscription"
            referencedColumns: ["id", "workspace_id"]
          },
        ]
      }
      maps_usage: {
        Row: {
          kind: string
          month: string
          n: number
          workspace_id: string
        }
        Insert: {
          kind: string
          month: string
          n?: number
          workspace_id: string
        }
        Update: {
          kind?: string
          month?: string
          n?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "maps_usage_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      membership: {
        Row: {
          accepted_at: string | null
          bolo_id: string | null
          calendar_scope: string | null
          can_edit_meta: boolean
          container_verb: Database["public"]["Enums"]["access_verb"] | null
          created_at: string
          expires_at: string | null
          expires_with_bolo: boolean
          id: string
          invited_by: string | null
          level: Database["public"]["Enums"]["container_level"]
          line_id: string | null
          mail_signature: string | null
          performance_id: string | null
          planner_view: string | null
          preset: string | null
          project_id: string | null
          roles: string[]
          updated_at: string
          user_id: string
          view_scope: string | null
          workspace_id: string
          workspace_role: Database["public"]["Enums"]["membership_role"] | null
        }
        Insert: {
          accepted_at?: string | null
          bolo_id?: string | null
          calendar_scope?: string | null
          can_edit_meta?: boolean
          container_verb?: Database["public"]["Enums"]["access_verb"] | null
          created_at?: string
          expires_at?: string | null
          expires_with_bolo?: boolean
          id?: string
          invited_by?: string | null
          level: Database["public"]["Enums"]["container_level"]
          line_id?: string | null
          mail_signature?: string | null
          performance_id?: string | null
          planner_view?: string | null
          preset?: string | null
          project_id?: string | null
          roles?: string[]
          updated_at?: string
          user_id: string
          view_scope?: string | null
          workspace_id: string
          workspace_role?: Database["public"]["Enums"]["membership_role"] | null
        }
        Update: {
          accepted_at?: string | null
          bolo_id?: string | null
          calendar_scope?: string | null
          can_edit_meta?: boolean
          container_verb?: Database["public"]["Enums"]["access_verb"] | null
          created_at?: string
          expires_at?: string | null
          expires_with_bolo?: boolean
          id?: string
          invited_by?: string | null
          level?: Database["public"]["Enums"]["container_level"]
          line_id?: string | null
          mail_signature?: string | null
          performance_id?: string | null
          planner_view?: string | null
          preset?: string | null
          project_id?: string | null
          roles?: string[]
          updated_at?: string
          user_id?: string
          view_scope?: string | null
          workspace_id?: string
          workspace_role?: Database["public"]["Enums"]["membership_role"] | null
        }
        Relationships: [
          {
            foreignKeyName: "membership_bolo_id_fkey"
            columns: ["bolo_id"]
            isOneToOne: false
            referencedRelation: "bolo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membership_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "line"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membership_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membership_preset_fkey"
            columns: ["preset"]
            isOneToOne: false
            referencedRelation: "access_preset"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "membership_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membership_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_facet: {
        Row: {
          created_at: string
          facet_id: string
          granted_by: string | null
          id: string
          membership_id: string
          source: string
          verb: Database["public"]["Enums"]["access_verb"]
        }
        Insert: {
          created_at?: string
          facet_id: string
          granted_by?: string | null
          id?: string
          membership_id: string
          source: string
          verb: Database["public"]["Enums"]["access_verb"]
        }
        Update: {
          created_at?: string
          facet_id?: string
          granted_by?: string | null
          id?: string
          membership_id?: string
          source?: string
          verb?: Database["public"]["Enums"]["access_verb"]
        }
        Relationships: [
          {
            foreignKeyName: "membership_facet_facet_id_fkey"
            columns: ["facet_id"]
            isOneToOne: false
            referencedRelation: "facet"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membership_facet_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "membership"
            referencedColumns: ["id"]
          },
        ]
      }
      message: {
        Row: {
          author_id: string | null
          body: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          late_notice_id: string | null
          performance_id: string | null
          pinned_at: string | null
          pinned_by: string | null
          system: string | null
          thread_id: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          author_id?: string | null
          body: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          late_notice_id?: string | null
          performance_id?: string | null
          pinned_at?: string | null
          pinned_by?: string | null
          system?: string | null
          thread_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          author_id?: string | null
          body?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          late_notice_id?: string | null
          performance_id?: string | null
          pinned_at?: string | null
          pinned_by?: string | null
          system?: string | null
          thread_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_late_notice_id_fkey"
            columns: ["late_notice_id"]
            isOneToOne: false
            referencedRelation: "roadsheet_late_notice"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_pinned_by_fkey"
            columns: ["pinned_by"]
            isOneToOne: false
            referencedRelation: "user_profile"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "message_thread_fk"
            columns: ["thread_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "thread"
            referencedColumns: ["id", "workspace_id"]
          },
        ]
      }
      message_placement: {
        Row: {
          bolo_id: string | null
          candidates: string[]
          conversation_id: string | null
          id: string
          message_id: string
          owner_user_id: string
          placed_at: string
          placed_by: string | null
          reason: string
          removed_at: string | null
          removed_by: string | null
          state: string
          surface: string
          workspace_id: string
        }
        Insert: {
          bolo_id?: string | null
          candidates?: string[]
          conversation_id?: string | null
          id?: string
          message_id: string
          owner_user_id: string
          placed_at?: string
          placed_by?: string | null
          reason: string
          removed_at?: string | null
          removed_by?: string | null
          state?: string
          surface: string
          workspace_id: string
        }
        Update: {
          bolo_id?: string | null
          candidates?: string[]
          conversation_id?: string | null
          id?: string
          message_id?: string
          owner_user_id?: string
          placed_at?: string
          placed_by?: string | null
          reason?: string
          removed_at?: string | null
          removed_by?: string | null
          state?: string
          surface?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_placement_bolo_id_fkey"
            columns: ["bolo_id"]
            isOneToOne: false
            referencedRelation: "bolo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_placement_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_placement_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "channel_message"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_placement_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      note: {
        Row: {
          author_id: string
          body: string
          created_at: string
          date_id: string | null
          deleted_at: string | null
          id: string
          import_id: string | null
          line_id: string | null
          on_day: string | null
          performance_id: string | null
          person_id: string | null
          project_id: string | null
          updated_at: string
          visibility: Database["public"]["Enums"]["note_visibility"]
          workspace_id: string
        }
        Insert: {
          author_id: string
          body: string
          created_at?: string
          date_id?: string | null
          deleted_at?: string | null
          id?: string
          import_id?: string | null
          line_id?: string | null
          on_day?: string | null
          performance_id?: string | null
          person_id?: string | null
          project_id?: string | null
          updated_at?: string
          visibility?: Database["public"]["Enums"]["note_visibility"]
          workspace_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          date_id?: string | null
          deleted_at?: string | null
          id?: string
          import_id?: string | null
          line_id?: string | null
          on_day?: string | null
          performance_id?: string | null
          person_id?: string | null
          project_id?: string | null
          updated_at?: string
          visibility?: Database["public"]["Enums"]["note_visibility"]
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "note_contact_import_fkey"
            columns: ["workspace_id", "import_id"]
            isOneToOne: false
            referencedRelation: "contact_import"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "note_date_id_fkey"
            columns: ["date_id"]
            isOneToOne: false
            referencedRelation: "date"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "note_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "line"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "note_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "note_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "note_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "note_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_merge: {
        Row: {
          drop_before: Json
          drop_organization_id: string
          id: string
          keep_before: Json
          keep_organization_id: string
          merged_at: string
          merged_by: string | null
          undone_at: string | null
          undone_by: string | null
          workspace_id: string
        }
        Insert: {
          drop_before: Json
          drop_organization_id: string
          id?: string
          keep_before: Json
          keep_organization_id: string
          merged_at?: string
          merged_by?: string | null
          undone_at?: string | null
          undone_by?: string | null
          workspace_id: string
        }
        Update: {
          drop_before?: Json
          drop_organization_id?: string
          id?: string
          keep_before?: Json
          keep_organization_id?: string
          merged_at?: string
          merged_by?: string | null
          undone_at?: string | null
          undone_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_merge_drop_organization_id_fkey"
            columns: ["drop_organization_id"]
            isOneToOne: false
            referencedRelation: "workspace_organization"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_merge_keep_organization_id_fkey"
            columns: ["keep_organization_id"]
            isOneToOne: false
            referencedRelation: "workspace_organization"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_merge_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_merge_row: {
        Row: {
          action: string
          id: number
          merge_id: string
          row_id: string
          table_name: string
        }
        Insert: {
          action?: string
          id?: never
          merge_id: string
          row_id: string
          table_name: string
        }
        Update: {
          action?: string
          id?: never
          merge_id?: string
          row_id?: string
          table_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_merge_row_merge_id_fkey"
            columns: ["merge_id"]
            isOneToOne: false
            referencedRelation: "organization_merge"
            referencedColumns: ["id"]
          },
        ]
      }
      payment: {
        Row: {
          amount: number
          bolo_id: string | null
          category: string | null
          counterparty: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          idempotency_key: string | null
          invoice_id: string | null
          line_id: string | null
          method: Database["public"]["Enums"]["payment_method"]
          notes: string | null
          project_id: string | null
          received_on: string
          reference: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          amount: number
          bolo_id?: string | null
          category?: string | null
          counterparty?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          idempotency_key?: string | null
          invoice_id?: string | null
          line_id?: string | null
          method?: Database["public"]["Enums"]["payment_method"]
          notes?: string | null
          project_id?: string | null
          received_on?: string
          reference?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          amount?: number
          bolo_id?: string | null
          category?: string | null
          counterparty?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          idempotency_key?: string | null
          invoice_id?: string | null
          line_id?: string | null
          method?: Database["public"]["Enums"]["payment_method"]
          notes?: string | null
          project_id?: string | null
          received_on?: string
          reference?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_bolo_id_fkey"
            columns: ["bolo_id"]
            isOneToOne: false
            referencedRelation: "bolo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "line"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      performance: {
        Row: {
          audience_facing: number | null
          bolo_id: string | null
          city: string | null
          conversation_id: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          hold_notice_days: number | null
          hospitality: Json
          id: string
          line_id: string | null
          logistics: Json
          notes: string | null
          outdoor: boolean | null
          performed_at: string
          previous_slugs: string[]
          project_id: string
          series_id: string | null
          shared_note: string | null
          slug: string | null
          status: Database["public"]["Enums"]["performance_status"]
          technical: Json
          updated_at: string
          venue_contact_person_id: string | null
          venue_id: string | null
          venue_name: string | null
          workspace_id: string
        }
        Insert: {
          audience_facing?: number | null
          bolo_id?: string | null
          city?: string | null
          conversation_id?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          hold_notice_days?: number | null
          hospitality?: Json
          id?: string
          line_id?: string | null
          logistics?: Json
          notes?: string | null
          outdoor?: boolean | null
          performed_at: string
          previous_slugs?: string[]
          project_id: string
          series_id?: string | null
          shared_note?: string | null
          slug?: string | null
          status?: Database["public"]["Enums"]["performance_status"]
          technical?: Json
          updated_at?: string
          venue_contact_person_id?: string | null
          venue_id?: string | null
          venue_name?: string | null
          workspace_id: string
        }
        Update: {
          audience_facing?: number | null
          bolo_id?: string | null
          city?: string | null
          conversation_id?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          hold_notice_days?: number | null
          hospitality?: Json
          id?: string
          line_id?: string | null
          logistics?: Json
          notes?: string | null
          outdoor?: boolean | null
          performed_at?: string
          previous_slugs?: string[]
          project_id?: string
          series_id?: string | null
          shared_note?: string | null
          slug?: string | null
          status?: Database["public"]["Enums"]["performance_status"]
          technical?: Json
          updated_at?: string
          venue_contact_person_id?: string | null
          venue_id?: string | null
          venue_name?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "performance_bolo_id_fkey"
            columns: ["bolo_id"]
            isOneToOne: false
            referencedRelation: "bolo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "line"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_venue_contact_person_id_fkey"
            columns: ["venue_contact_person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_rider_event: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          kind: string
          note: string | null
          performance_id: string
          rider_version_id: string | null
          version_number: number | null
          workspace_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          note?: string | null
          performance_id: string
          rider_version_id?: string | null
          version_number?: number | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          note?: string | null
          performance_id?: string
          rider_version_id?: string | null
          version_number?: number | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "performance_rider_event_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profile"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "performance_rider_event_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_rider_event_rider_version_id_fkey"
            columns: ["rider_version_id"]
            isOneToOne: false
            referencedRelation: "project_rider_version"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_rider_event_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      person: {
        Row: {
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          email: string | null
          first_name: string | null
          full_name: string
          id: string
          languages: string[]
          last_name: string | null
          organization_name: string | null
          phone: string | null
          previous_slugs: string[]
          slug: string
          title: string | null
          updated_at: string
          website: string | null
        }
        Insert: {
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          email?: string | null
          first_name?: string | null
          full_name: string
          id?: string
          languages?: string[]
          last_name?: string | null
          organization_name?: string | null
          phone?: string | null
          previous_slugs?: string[]
          slug: string
          title?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          email?: string | null
          first_name?: string | null
          full_name?: string
          id?: string
          languages?: string[]
          last_name?: string | null
          organization_name?: string | null
          phone?: string | null
          previous_slugs?: string[]
          slug?: string
          title?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      person_acquaintance: {
        Row: {
          created_at: string
          person_id: string
          shared: boolean
          updated_at: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          person_id: string
          shared?: boolean
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          person_id?: string
          shared?: boolean
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_acquaintance_workspace_person_fkey"
            columns: ["workspace_id", "person_id"]
            isOneToOne: false
            referencedRelation: "workspace_person"
            referencedColumns: ["workspace_id", "person_id"]
          },
        ]
      }
      person_merge: {
        Row: {
          drop_dossier_before: Json
          drop_person_id: string
          id: string
          invitation_id: string | null
          keep_dossier_before: Json | null
          keep_person_id: string
          linked_user_id: string | null
          merged_at: string
          merged_by: string | null
          reason: string
          undone_at: string | null
          undone_by: string | null
          workspace_id: string
        }
        Insert: {
          drop_dossier_before: Json
          drop_person_id: string
          id?: string
          invitation_id?: string | null
          keep_dossier_before?: Json | null
          keep_person_id: string
          linked_user_id?: string | null
          merged_at?: string
          merged_by?: string | null
          reason: string
          undone_at?: string | null
          undone_by?: string | null
          workspace_id: string
        }
        Update: {
          drop_dossier_before?: Json
          drop_person_id?: string
          id?: string
          invitation_id?: string | null
          keep_dossier_before?: Json | null
          keep_person_id?: string
          linked_user_id?: string | null
          merged_at?: string
          merged_by?: string | null
          reason?: string
          undone_at?: string | null
          undone_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_merge_drop_person_id_fkey"
            columns: ["drop_person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_merge_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "workspace_invitation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_merge_keep_person_id_fkey"
            columns: ["keep_person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_merge_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      person_merge_row: {
        Row: {
          action: string
          column_name: string
          id: number
          merge_id: string
          row_before: Json | null
          row_id: string | null
          table_name: string
        }
        Insert: {
          action: string
          column_name?: string
          id?: never
          merge_id: string
          row_before?: Json | null
          row_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          column_name?: string
          id?: never
          merge_id?: string
          row_before?: Json | null
          row_id?: string | null
          table_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_merge_row_merge_id_fkey"
            columns: ["merge_id"]
            isOneToOne: false
            referencedRelation: "person_merge"
            referencedColumns: ["id"]
          },
        ]
      }
      project: {
        Row: {
          accent: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          description: string | null
          ends_on: string | null
          id: string
          initials: string | null
          name: string
          notes: string | null
          outdoor: boolean
          previous_slugs: string[]
          slug: string
          starts_on: string | null
          status: Database["public"]["Enums"]["project_status"]
          updated_at: string
          workspace_id: string
        }
        Insert: {
          accent?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          description?: string | null
          ends_on?: string | null
          id?: string
          initials?: string | null
          name: string
          notes?: string | null
          outdoor?: boolean
          previous_slugs?: string[]
          slug: string
          starts_on?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          updated_at?: string
          workspace_id: string
        }
        Update: {
          accent?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          description?: string | null
          ends_on?: string | null
          id?: string
          initials?: string | null
          name?: string
          notes?: string | null
          outdoor?: boolean
          previous_slugs?: string[]
          slug?: string
          starts_on?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      project_public_share: {
        Row: {
          contact_email: string | null
          created_at: string
          created_by: string | null
          headline: string | null
          id: string
          project_id: string
          public_notes: string | null
          revoked_at: string | null
          token: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          contact_email?: string | null
          created_at?: string
          created_by?: string | null
          headline?: string | null
          id?: string
          project_id: string
          public_notes?: string | null
          revoked_at?: string | null
          token: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          contact_email?: string | null
          created_at?: string
          created_by?: string | null
          headline?: string | null
          id?: string
          project_id?: string
          public_notes?: string | null
          revoked_at?: string | null
          token?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_public_share_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profile"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "project_public_share_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_public_share_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      project_rider_version: {
        Row: {
          change_note: string | null
          created_at: string
          created_by: string | null
          file_url: string | null
          id: string
          project_id: string
          summary: string | null
          title: string
          version: number
          workspace_id: string
        }
        Insert: {
          change_note?: string | null
          created_at?: string
          created_by?: string | null
          file_url?: string | null
          id?: string
          project_id: string
          summary?: string | null
          title: string
          version: number
          workspace_id: string
        }
        Update: {
          change_note?: string | null
          created_at?: string
          created_by?: string | null
          file_url?: string | null
          id?: string
          project_id?: string
          summary?: string | null
          title?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_rider_version_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profile"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "project_rider_version_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_rider_version_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      roadsheet_late_notice: {
        Row: {
          created_at: string
          id: string
          milestone_at: string | null
          milestone_kind: string | null
          milestone_label: string | null
          milestone_slot_id: string | null
          minutes: number | null
          moved_at: string | null
          moved_by: string | null
          moved_from: string | null
          moved_to: string | null
          note: string | null
          performance_id: string
          person_id: string | null
          person_name: string
          person_role: string | null
          project_id: string
          reporter_id: string | null
          seen_at: string | null
          seen_by: string | null
          share_id: string | null
          source: string
          withdrawn_at: string | null
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          milestone_at?: string | null
          milestone_kind?: string | null
          milestone_label?: string | null
          milestone_slot_id?: string | null
          minutes?: number | null
          moved_at?: string | null
          moved_by?: string | null
          moved_from?: string | null
          moved_to?: string | null
          note?: string | null
          performance_id: string
          person_id?: string | null
          person_name: string
          person_role?: string | null
          project_id: string
          reporter_id?: string | null
          seen_at?: string | null
          seen_by?: string | null
          share_id?: string | null
          source?: string
          withdrawn_at?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          milestone_at?: string | null
          milestone_kind?: string | null
          milestone_label?: string | null
          milestone_slot_id?: string | null
          minutes?: number | null
          moved_at?: string | null
          moved_by?: string | null
          moved_from?: string | null
          moved_to?: string | null
          note?: string | null
          performance_id?: string
          person_id?: string | null
          person_name?: string
          person_role?: string | null
          project_id?: string
          reporter_id?: string | null
          seen_at?: string | null
          seen_by?: string | null
          share_id?: string | null
          source?: string
          withdrawn_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "roadsheet_late_notice_milestone_slot_id_fkey"
            columns: ["milestone_slot_id"]
            isOneToOne: false
            referencedRelation: "schedule_slot"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roadsheet_late_notice_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roadsheet_late_notice_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roadsheet_late_notice_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roadsheet_late_notice_share_id_fkey"
            columns: ["share_id"]
            isOneToOne: false
            referencedRelation: "roadsheet_share"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roadsheet_late_notice_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      roadsheet_share: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          performance_id: string
          person_id: string | null
          revoked_at: string | null
          role: string
          token: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at: string
          id?: string
          performance_id: string
          person_id?: string | null
          revoked_at?: string | null
          role: string
          token: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          performance_id?: string
          person_id?: string | null
          revoked_at?: string | null
          role?: string
          token?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "roadsheet_share_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roadsheet_share_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roadsheet_share_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_slot: {
        Row: {
          address: string | null
          at: string
          created_at: string
          created_by: string | null
          date_id: string | null
          ends_at: string | null
          id: string
          kind: string | null
          label: string | null
          notes: string | null
          performance_id: string | null
          place_id: string | null
          project_id: string
          sort: number
          updated_at: string
          workspace_id: string
        }
        Insert: {
          address?: string | null
          at: string
          created_at?: string
          created_by?: string | null
          date_id?: string | null
          ends_at?: string | null
          id?: string
          kind?: string | null
          label?: string | null
          notes?: string | null
          performance_id?: string | null
          place_id?: string | null
          project_id: string
          sort: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          address?: string | null
          at?: string
          created_at?: string
          created_by?: string | null
          date_id?: string | null
          ends_at?: string | null
          id?: string
          kind?: string | null
          label?: string | null
          notes?: string | null
          performance_id?: string | null
          place_id?: string | null
          project_id?: string
          sort?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedule_slot_date_id_fkey"
            columns: ["date_id"]
            isOneToOne: false
            referencedRelation: "date"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_slot_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_slot_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "company_place"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_slot_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_slot_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      stay: {
        Row: {
          address: string | null
          check_in: string
          check_in_time: string | null
          check_out: string
          check_out_time: string | null
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          date_id: string | null
          id: string
          lat: number | null
          lng: number | null
          name: string
          notes: string | null
          paid_by: string | null
          performance_id: string | null
          phone: string | null
          project_id: string
          rooms: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          address?: string | null
          check_in: string
          check_in_time?: string | null
          check_out: string
          check_out_time?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          date_id?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          name: string
          notes?: string | null
          paid_by?: string | null
          performance_id?: string | null
          phone?: string | null
          project_id: string
          rooms?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          address?: string | null
          check_in?: string
          check_in_time?: string | null
          check_out?: string
          check_out_time?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          date_id?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          name?: string
          notes?: string | null
          paid_by?: string | null
          performance_id?: string | null
          phone?: string | null
          project_id?: string
          rooms?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stay_date_id_fkey"
            columns: ["date_id"]
            isOneToOne: false
            referencedRelation: "date"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stay_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stay_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stay_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      task: {
        Row: {
          conversation_id: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          due_at: string | null
          from_at: string | null
          id: string
          lead_days: number | null
          line_id: string | null
          note: string | null
          origin: Database["public"]["Enums"]["task_origin"]
          performance_id: string | null
          project_id: string | null
          status: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          conversation_id?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          due_at?: string | null
          from_at?: string | null
          id?: string
          lead_days?: number | null
          line_id?: string | null
          note?: string | null
          origin?: Database["public"]["Enums"]["task_origin"]
          performance_id?: string | null
          project_id?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          conversation_id?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          due_at?: string | null
          from_at?: string | null
          id?: string
          lead_days?: number | null
          line_id?: string | null
          note?: string | null
          origin?: Database["public"]["Enums"]["task_origin"]
          performance_id?: string | null
          project_id?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "line"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      thread: {
        Row: {
          bolo_id: string | null
          conversation_id: string | null
          created_at: string
          created_by: string | null
          facet_id: string | null
          id: string
          last_message_at: string | null
          line_id: string | null
          project_id: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          bolo_id?: string | null
          conversation_id?: string | null
          created_at?: string
          created_by?: string | null
          facet_id?: string | null
          id?: string
          last_message_at?: string | null
          line_id?: string | null
          project_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          bolo_id?: string | null
          conversation_id?: string | null
          created_at?: string
          created_by?: string | null
          facet_id?: string | null
          id?: string
          last_message_at?: string | null
          line_id?: string | null
          project_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "thread_bolo_id_fkey"
            columns: ["bolo_id"]
            isOneToOne: false
            referencedRelation: "bolo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "thread_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "thread_facet_id_fkey"
            columns: ["facet_id"]
            isOneToOne: false
            referencedRelation: "facet"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "thread_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "line"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "thread_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "thread_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      thread_read: {
        Row: {
          last_read_at: string
          thread_id: string
          user_id: string
        }
        Insert: {
          last_read_at?: string
          thread_id: string
          user_id: string
        }
        Update: {
          last_read_at?: string
          thread_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "thread_read_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "thread"
            referencedColumns: ["id"]
          },
        ]
      }
      travel_stage: {
        Row: {
          arrive_at: string | null
          arrive_tz: string | null
          created_at: string
          created_by: string | null
          date_id: string
          depart_at: string | null
          depart_tz: string | null
          driver_name: string | null
          driver_person_id: string | null
          from_city: string | null
          from_country: string | null
          from_place: string | null
          from_venue_id: string | null
          id: string
          mode: Database["public"]["Enums"]["transport_mode"]
          notes: string | null
          position: number
          project_id: string
          reference: string | null
          to_city: string | null
          to_country: string | null
          to_place: string | null
          to_venue_id: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          arrive_at?: string | null
          arrive_tz?: string | null
          created_at?: string
          created_by?: string | null
          date_id: string
          depart_at?: string | null
          depart_tz?: string | null
          driver_name?: string | null
          driver_person_id?: string | null
          from_city?: string | null
          from_country?: string | null
          from_place?: string | null
          from_venue_id?: string | null
          id?: string
          mode?: Database["public"]["Enums"]["transport_mode"]
          notes?: string | null
          position: number
          project_id: string
          reference?: string | null
          to_city?: string | null
          to_country?: string | null
          to_place?: string | null
          to_venue_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          arrive_at?: string | null
          arrive_tz?: string | null
          created_at?: string
          created_by?: string | null
          date_id?: string
          depart_at?: string | null
          depart_tz?: string | null
          driver_name?: string | null
          driver_person_id?: string | null
          from_city?: string | null
          from_country?: string | null
          from_place?: string | null
          from_venue_id?: string | null
          id?: string
          mode?: Database["public"]["Enums"]["transport_mode"]
          notes?: string | null
          position?: number
          project_id?: string
          reference?: string | null
          to_city?: string | null
          to_country?: string | null
          to_place?: string | null
          to_venue_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "travel_stage_date_id_fkey"
            columns: ["date_id"]
            isOneToOne: false
            referencedRelation: "date"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_stage_driver_person_id_fkey"
            columns: ["driver_person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_stage_from_venue_id_fkey"
            columns: ["from_venue_id"]
            isOneToOne: false
            referencedRelation: "venue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_stage_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_stage_to_venue_id_fkey"
            columns: ["to_venue_id"]
            isOneToOne: false
            referencedRelation: "venue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_stage_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      travel_stop: {
        Row: {
          added_by: string | null
          address: string | null
          at: string | null
          created_at: string
          created_by: string | null
          date_id: string | null
          day: string | null
          id: string
          lat: number | null
          lng: number | null
          name: string | null
          note: string | null
          performance_id: string | null
          place_provider: string | null
          place_ref: string | null
          project_id: string | null
          stage_id: string | null
          workspace_id: string
        }
        Insert: {
          added_by?: string | null
          address?: string | null
          at?: string | null
          created_at?: string
          created_by?: string | null
          date_id?: string | null
          day?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          name?: string | null
          note?: string | null
          performance_id?: string | null
          place_provider?: string | null
          place_ref?: string | null
          project_id?: string | null
          stage_id?: string | null
          workspace_id: string
        }
        Update: {
          added_by?: string | null
          address?: string | null
          at?: string | null
          created_at?: string
          created_by?: string | null
          date_id?: string | null
          day?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          name?: string | null
          note?: string | null
          performance_id?: string | null
          place_provider?: string | null
          place_ref?: string | null
          project_id?: string | null
          stage_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "travel_stop_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_stop_date_id_fkey"
            columns: ["date_id"]
            isOneToOne: false
            referencedRelation: "date"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_stop_performance_id_fkey"
            columns: ["performance_id"]
            isOneToOne: false
            referencedRelation: "performance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_stop_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_stop_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "travel_stage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_stop_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      travel_ticket: {
        Row: {
          created_at: string
          created_by: string | null
          date_id: string
          file_url: string
          id: string
          person_id: string | null
          project_id: string
          stage_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          date_id: string
          file_url: string
          id?: string
          person_id?: string | null
          project_id: string
          stage_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          date_id?: string
          file_url?: string
          id?: string
          person_id?: string | null
          project_id?: string
          stage_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "travel_ticket_date_id_fkey"
            columns: ["date_id"]
            isOneToOne: false
            referencedRelation: "date"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_ticket_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_ticket_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_ticket_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "travel_stage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_ticket_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      user_availability_share: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          revoked_at: string | null
          show_city: boolean
          token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          revoked_at?: string | null
          show_city?: boolean
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          revoked_at?: string | null
          show_city?: boolean
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_availability_share_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profile"
            referencedColumns: ["user_id"]
          },
        ]
      }
      user_calendar_feed: {
        Row: {
          alarm_mode: string
          created_at: string
          expires_at: string
          id: string
          revoked_at: string | null
          token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          alarm_mode?: string
          created_at?: string
          expires_at?: string
          id?: string
          revoked_at?: string | null
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          alarm_mode?: string
          created_at?: string
          expires_at?: string
          id?: string
          revoked_at?: string | null
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_profile: {
        Row: {
          avatar_url: string | null
          bio: string | null
          city: string | null
          country: string | null
          created_at: string
          first_name: string | null
          full_name: string
          is_platform_admin: boolean
          languages: string[]
          last_name: string | null
          locale: string
          person_id: string | null
          phone: string | null
          professional_title: string | null
          updated_at: string
          user_id: string
          website: string | null
        }
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          first_name?: string | null
          full_name: string
          is_platform_admin?: boolean
          languages?: string[]
          last_name?: string | null
          locale?: string
          person_id?: string | null
          phone?: string | null
          professional_title?: string | null
          updated_at?: string
          user_id: string
          website?: string | null
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          first_name?: string | null
          full_name?: string
          is_platform_admin?: boolean
          languages?: string[]
          last_name?: string | null
          locale?: string
          person_id?: string | null
          phone?: string | null
          professional_title?: string | null
          updated_at?: string
          user_id?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_profile_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
        ]
      }
      venue: {
        Row: {
          address: string | null
          capacity: number | null
          city: string | null
          contacts: Json
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          directory_id: string | null
          id: string
          name: string
          notes: string | null
          organization_id: string | null
          previous_slugs: string[]
          slug: string | null
          timezone: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          address?: string | null
          capacity?: number | null
          city?: string | null
          contacts?: Json
          country?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          directory_id?: string | null
          id?: string
          name: string
          notes?: string | null
          organization_id?: string | null
          previous_slugs?: string[]
          slug?: string | null
          timezone?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          address?: string | null
          capacity?: number | null
          city?: string | null
          contacts?: Json
          country?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          directory_id?: string | null
          id?: string
          name?: string
          notes?: string | null
          organization_id?: string | null
          previous_slugs?: string[]
          slug?: string | null
          timezone?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_directory_id_fkey"
            columns: ["directory_id"]
            isOneToOne: false
            referencedRelation: "venue_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_workspace_organization_fkey"
            columns: ["workspace_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workspace_organization"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      venue_directory: {
        Row: {
          address: string | null
          capacity: number | null
          city: string | null
          country: string
          created_at: string
          designation: string | null
          email: string | null
          field_sources: Json
          first_seen_at: string
          id: string
          kind: string
          last_seen_at: string
          latitude: number | null
          longitude: number | null
          name: string
          phone: string | null
          postal_code: string | null
          region: string | null
          search_key: string
          source: string
          source_id: string
          sources: Json
          status: string
          timezone: string | null
          updated_at: string
          website: string | null
          wikidata_qid: string | null
        }
        Insert: {
          address?: string | null
          capacity?: number | null
          city?: string | null
          country: string
          created_at?: string
          designation?: string | null
          email?: string | null
          field_sources?: Json
          first_seen_at?: string
          id?: string
          kind: string
          last_seen_at?: string
          latitude?: number | null
          longitude?: number | null
          name: string
          phone?: string | null
          postal_code?: string | null
          region?: string | null
          search_key: string
          source: string
          source_id: string
          sources?: Json
          status?: string
          timezone?: string | null
          updated_at?: string
          website?: string | null
          wikidata_qid?: string | null
        }
        Update: {
          address?: string | null
          capacity?: number | null
          city?: string | null
          country?: string
          created_at?: string
          designation?: string | null
          email?: string | null
          field_sources?: Json
          first_seen_at?: string
          id?: string
          kind?: string
          last_seen_at?: string
          latitude?: number | null
          longitude?: number | null
          name?: string
          phone?: string | null
          postal_code?: string | null
          region?: string | null
          search_key?: string
          source?: string
          source_id?: string
          sources?: Json
          status?: string
          timezone?: string | null
          updated_at?: string
          website?: string | null
          wikidata_qid?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "venue_directory_source_fkey"
            columns: ["source"]
            isOneToOne: false
            referencedRelation: "venue_directory_source"
            referencedColumns: ["key"]
          },
        ]
      }
      venue_directory_proposal: {
        Row: {
          applied_at: string | null
          applied_directory_id: string | null
          created_at: string
          directory_id: string | null
          id: string
          kind: string
          payload: Json
          proposer_user_id: string | null
          proposer_workspace_id: string
          source_note: string
          status: string
          updated_at: string
        }
        Insert: {
          applied_at?: string | null
          applied_directory_id?: string | null
          created_at?: string
          directory_id?: string | null
          id?: string
          kind: string
          payload: Json
          proposer_user_id?: string | null
          proposer_workspace_id: string
          source_note: string
          status?: string
          updated_at?: string
        }
        Update: {
          applied_at?: string | null
          applied_directory_id?: string | null
          created_at?: string
          directory_id?: string | null
          id?: string
          kind?: string
          payload?: Json
          proposer_user_id?: string | null
          proposer_workspace_id?: string
          source_note?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_directory_proposal_applied_directory_id_fkey"
            columns: ["applied_directory_id"]
            isOneToOne: false
            referencedRelation: "venue_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_directory_proposal_directory_id_fkey"
            columns: ["directory_id"]
            isOneToOne: false
            referencedRelation: "venue_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_directory_proposal_proposer_user_id_fkey"
            columns: ["proposer_user_id"]
            isOneToOne: false
            referencedRelation: "user_profile"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "venue_directory_proposal_proposer_workspace_id_fkey"
            columns: ["proposer_workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_directory_proposal_vote: {
        Row: {
          created_at: string
          id: string
          note: string | null
          proposal_id: string
          vote: string
          voter_user_id: string | null
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          note?: string | null
          proposal_id: string
          vote: string
          voter_user_id?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string | null
          proposal_id?: string
          vote?: string
          voter_user_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_directory_proposal_vote_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "venue_directory_proposal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_directory_proposal_vote_voter_user_id_fkey"
            columns: ["voter_user_id"]
            isOneToOne: false
            referencedRelation: "user_profile"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "venue_directory_proposal_vote_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_directory_revision: {
        Row: {
          action: string
          after_data: Json
          applied_at: string
          applied_by: string | null
          before_data: Json | null
          directory_id: string
          id: string
          proposal_id: string | null
        }
        Insert: {
          action: string
          after_data: Json
          applied_at?: string
          applied_by?: string | null
          before_data?: Json | null
          directory_id: string
          id?: string
          proposal_id?: string | null
        }
        Update: {
          action?: string
          after_data?: Json
          applied_at?: string
          applied_by?: string | null
          before_data?: Json | null
          directory_id?: string
          id?: string
          proposal_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "venue_directory_revision_applied_by_fkey"
            columns: ["applied_by"]
            isOneToOne: false
            referencedRelation: "user_profile"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "venue_directory_revision_directory_id_fkey"
            columns: ["directory_id"]
            isOneToOne: false
            referencedRelation: "venue_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_directory_revision_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "venue_directory_proposal"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_directory_source: {
        Row: {
          attribution: string
          data_date: string | null
          imported_at: string | null
          key: string
          license: string
          license_url: string
          name: string
          publisher: string
          source_url: string
        }
        Insert: {
          attribution: string
          data_date?: string | null
          imported_at?: string | null
          key: string
          license: string
          license_url: string
          name: string
          publisher: string
          source_url: string
        }
        Update: {
          attribution?: string
          data_date?: string | null
          imported_at?: string | null
          key?: string
          license?: string
          license_url?: string
          name?: string
          publisher?: string
          source_url?: string
        }
        Relationships: []
      }
      workspace: {
        Row: {
          accent: string | null
          account_id: string
          alias: string | null
          card_display_prefs: Json | null
          city: string | null
          country: string | null
          created_at: string
          custom_fields: Json
          deleted_at: string | null
          description: string | null
          domain: Database["public"]["Enums"]["workspace_domain"] | null
          fiscal_identity_id: string | null
          id: string
          invitation_daily_cap: number
          invitation_reviewed_at: string | null
          invitation_reviewed_by: string | null
          kind: Database["public"]["Enums"]["workspace_kind"]
          lenses_off: string[]
          logo_url: string | null
          mail_signature: string | null
          mailout_daily_cap: number
          mailout_reviewed_at: string | null
          mailout_reviewed_by: string | null
          mailout_simulator_only: boolean
          mark_url: string | null
          name: string
          new_conversations_private: boolean
          phone: string | null
          previous_slugs: string[]
          privacy_url: string | null
          season_start_month: number
          settings: Json
          slug: string
          timezone: string
          trade: string
          updated_at: string
          website: string | null
        }
        Insert: {
          accent?: string | null
          account_id: string
          alias?: string | null
          card_display_prefs?: Json | null
          city?: string | null
          country?: string | null
          created_at?: string
          custom_fields?: Json
          deleted_at?: string | null
          description?: string | null
          domain?: Database["public"]["Enums"]["workspace_domain"] | null
          fiscal_identity_id?: string | null
          id?: string
          invitation_daily_cap?: number
          invitation_reviewed_at?: string | null
          invitation_reviewed_by?: string | null
          kind?: Database["public"]["Enums"]["workspace_kind"]
          lenses_off?: string[]
          logo_url?: string | null
          mail_signature?: string | null
          mailout_daily_cap?: number
          mailout_reviewed_at?: string | null
          mailout_reviewed_by?: string | null
          mailout_simulator_only?: boolean
          mark_url?: string | null
          name: string
          new_conversations_private?: boolean
          phone?: string | null
          previous_slugs?: string[]
          privacy_url?: string | null
          season_start_month?: number
          settings?: Json
          slug: string
          timezone?: string
          trade?: string
          updated_at?: string
          website?: string | null
        }
        Update: {
          accent?: string | null
          account_id?: string
          alias?: string | null
          card_display_prefs?: Json | null
          city?: string | null
          country?: string | null
          created_at?: string
          custom_fields?: Json
          deleted_at?: string | null
          description?: string | null
          domain?: Database["public"]["Enums"]["workspace_domain"] | null
          fiscal_identity_id?: string | null
          id?: string
          invitation_daily_cap?: number
          invitation_reviewed_at?: string | null
          invitation_reviewed_by?: string | null
          kind?: Database["public"]["Enums"]["workspace_kind"]
          lenses_off?: string[]
          logo_url?: string | null
          mail_signature?: string | null
          mailout_daily_cap?: number
          mailout_reviewed_at?: string | null
          mailout_reviewed_by?: string | null
          mailout_simulator_only?: boolean
          mark_url?: string | null
          name?: string
          new_conversations_private?: boolean
          phone?: string | null
          previous_slugs?: string[]
          privacy_url?: string | null
          season_start_month?: number
          settings?: Json
          slug?: string
          timezone?: string
          trade?: string
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workspace_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "account"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_fiscal_identity_id_fkey"
            columns: ["fiscal_identity_id"]
            isOneToOne: false
            referencedRelation: "fiscal_identity"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_alias_request: {
        Row: {
          alias: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          requested_by: string
          status: string
          workspace_id: string
          workspace_name: string
        }
        Insert: {
          alias: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          requested_by: string
          status?: string
          workspace_id: string
          workspace_name: string
        }
        Update: {
          alias?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          requested_by?: string
          status?: string
          workspace_id?: string
          workspace_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_alias_request_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_conversation_tag_setting: {
        Row: {
          active: boolean
          label: string | null
          labels: Json
          sort: number | null
          tag_id: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          active?: boolean
          label?: string | null
          labels?: Json
          sort?: number | null
          tag_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          active?: boolean
          label?: string | null
          labels?: Json
          sort?: number | null
          tag_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_conversation_tag_setting_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "conversation_tag"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_conversation_tag_setting_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_facet_setting: {
        Row: {
          active: boolean
          facet_id: string
          label: string | null
          labels: Json
          sort: number | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          active?: boolean
          facet_id: string
          label?: string | null
          labels?: Json
          sort?: number | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          active?: boolean
          facet_id?: string
          label?: string | null
          labels?: Json
          sort?: number | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_facet_setting_facet_id_fkey"
            columns: ["facet_id"]
            isOneToOne: false
            referencedRelation: "facet"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_facet_setting_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_invitation: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          bolo_id: string | null
          bolo_preset: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          person_id: string | null
          project_id: string | null
          project_preset: string | null
          project_role_code: string | null
          revoked_at: string | null
          role: Database["public"]["Enums"]["membership_role"]
          token_hash: string
          workspace_id: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          bolo_id?: string | null
          bolo_preset?: string | null
          created_at?: string
          email: string
          expires_at: string
          id?: string
          invited_by: string
          person_id?: string | null
          project_id?: string | null
          project_preset?: string | null
          project_role_code?: string | null
          revoked_at?: string | null
          role: Database["public"]["Enums"]["membership_role"]
          token_hash: string
          workspace_id: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          bolo_id?: string | null
          bolo_preset?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          person_id?: string | null
          project_id?: string | null
          project_preset?: string | null
          project_role_code?: string | null
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["membership_role"]
          token_hash?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_invitation_bolo_id_fkey"
            columns: ["bolo_id"]
            isOneToOne: false
            referencedRelation: "bolo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_invitation_bolo_preset_fkey"
            columns: ["bolo_preset"]
            isOneToOne: false
            referencedRelation: "access_preset"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "workspace_invitation_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_invitation_project_preset_fkey"
            columns: ["project_preset"]
            isOneToOne: false
            referencedRelation: "access_preset"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "workspace_invitation_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_invitation_workspace_person_fkey"
            columns: ["workspace_id", "person_id"]
            isOneToOne: false
            referencedRelation: "workspace_person"
            referencedColumns: ["workspace_id", "person_id"]
          },
        ]
      }
      workspace_organization: {
        Row: {
          address: string | null
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          email: string | null
          fiscal_identity_id: string | null
          id: string
          import_id: string | null
          kind: string
          name: string
          notes: string | null
          phone: string | null
          previous_slugs: string[]
          slug: string
          updated_at: string
          website: string | null
          workspace_id: string
        }
        Insert: {
          address?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          email?: string | null
          fiscal_identity_id?: string | null
          id?: string
          import_id?: string | null
          kind?: string
          name: string
          notes?: string | null
          phone?: string | null
          previous_slugs?: string[]
          slug: string
          updated_at?: string
          website?: string | null
          workspace_id: string
        }
        Update: {
          address?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          email?: string | null
          fiscal_identity_id?: string | null
          id?: string
          import_id?: string | null
          kind?: string
          name?: string
          notes?: string | null
          phone?: string | null
          previous_slugs?: string[]
          slug?: string
          updated_at?: string
          website?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_organization_contact_import_fkey"
            columns: ["workspace_id", "import_id"]
            isOneToOne: false
            referencedRelation: "contact_import"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "workspace_organization_fiscal_identity_id_fkey"
            columns: ["fiscal_identity_id"]
            isOneToOne: false
            referencedRelation: "fiscal_identity"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_organization_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_person: {
        Row: {
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          email: string | null
          face_url: string | null
          first_name: string | null
          full_name: string
          import_id: string | null
          languages: string[]
          last_name: string | null
          notes: string | null
          organization_id: string | null
          person_id: string
          phone: string | null
          previous_slugs: string[]
          profile_shared_at: string | null
          profile_shared_fields: string[]
          profile_sync_enabled: boolean
          slug: string
          title: string | null
          updated_at: string
          website: string | null
          workspace_id: string
        }
        Insert: {
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          email?: string | null
          face_url?: string | null
          first_name?: string | null
          full_name: string
          import_id?: string | null
          languages?: string[]
          last_name?: string | null
          notes?: string | null
          organization_id?: string | null
          person_id: string
          phone?: string | null
          previous_slugs?: string[]
          profile_shared_at?: string | null
          profile_shared_fields?: string[]
          profile_sync_enabled?: boolean
          slug: string
          title?: string | null
          updated_at?: string
          website?: string | null
          workspace_id: string
        }
        Update: {
          city?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          custom_fields?: Json
          deleted_at?: string | null
          email?: string | null
          face_url?: string | null
          first_name?: string | null
          full_name?: string
          import_id?: string | null
          languages?: string[]
          last_name?: string | null
          notes?: string | null
          organization_id?: string | null
          person_id?: string
          phone?: string | null
          previous_slugs?: string[]
          profile_shared_at?: string | null
          profile_shared_fields?: string[]
          profile_sync_enabled?: boolean
          slug?: string
          title?: string | null
          updated_at?: string
          website?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_person_contact_import_fkey"
            columns: ["workspace_id", "import_id"]
            isOneToOne: false
            referencedRelation: "contact_import"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "workspace_person_organization_fkey"
            columns: ["workspace_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workspace_organization"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "workspace_person_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_person_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_role: {
        Row: {
          archived_at: string | null
          code: string
          created_at: string
          id: string
          is_system: boolean
          label: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          archived_at?: string | null
          code: string
          created_at?: string
          id?: string
          is_system?: boolean
          label: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          code?: string
          created_at?: string
          id?: string
          is_system?: boolean
          label?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_role_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_text: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          title: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_text_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_workspace_invitation: {
        Args: { p_token: string }
        Returns: {
          role: Database["public"]["Enums"]["membership_role"]
          workspace_id: string
          workspace_name: string
          workspace_slug: string
        }[]
      }
      accessible_project_ids: { Args: { p_perm: string }; Returns: string[] }
      add_audience_subscription: {
        Args: {
          p_address: string
          p_audience_id: string
          p_language?: string
          p_name?: string
        }
        Returns: {
          send_confirmation: boolean
          subscription_id: string
        }[]
      }
      add_cast_member: {
        Args: { p_person_id: string; p_project_id: string; p_role: string }
        Returns: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          joined_at: string | null
          left_at: string | null
          notes: string | null
          person_id: string
          project_id: string
          role: string
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "cast_member"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      add_conversation_contact: {
        Args: {
          p_conversation_id: string
          p_email?: string
          p_full_name: string
          p_phone?: string
          p_role?: string
        }
        Returns: {
          conversation_id: string
          created_at: string
          created_by: string | null
          id: string
          is_primary: boolean
          person_id: string
          role: string | null
          since: string | null
          until: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "conversation_contact"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      add_mail_domain: {
        Args: {
          p_domain: string
          p_from_local_part?: string
          p_from_name?: string
          p_provider?: Database["public"]["Enums"]["mail_sending_provider"]
          p_purpose?: Database["public"]["Enums"]["mail_domain_purpose"]
          p_workspace_id: string
        }
        Returns: {
          checked_at: string | null
          configuration_set: string | null
          created_at: string
          created_by: string | null
          dkim_status: string
          dmarc_record: string | null
          dns_records: Json
          domain: string
          from_local_part: string
          from_name: string | null
          id: string
          last_error: string | null
          mail_from_status: string
          mail_from_subdomain: string
          provider: Database["public"]["Enums"]["mail_sending_provider"]
          purpose: Database["public"]["Enums"]["mail_domain_purpose"]
          tenant_name: string | null
          updated_at: string
          verified_at: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mail_domain"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      add_travel_ticket: {
        Args: { p_file_url: string; p_person_id?: string; p_stage_id: string }
        Returns: {
          created_at: string
          created_by: string | null
          date_id: string
          file_url: string
          id: string
          person_id: string | null
          project_id: string
          stage_id: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "travel_ticket"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      adopt_directory_venue: {
        Args: { p_directory_id: string; p_workspace_id: string }
        Returns: {
          address: string | null
          capacity: number | null
          city: string | null
          contacts: Json
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          directory_id: string | null
          id: string
          name: string
          notes: string | null
          organization_id: string | null
          previous_slugs: string[]
          slug: string | null
          timezone: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "venue"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      apply_calendar_change_proposal: {
        Args: { p_proposal_id: string }
        Returns: string
      }
      audience_approve_import: {
        Args: { p_import_id: string; p_reviewed_by?: string }
        Returns: {
          audience_id: string
          basis_kind: Database["public"]["Enums"]["mail_basis_kind"]
          declared_at: string
          declared_by: string | null
          filename: string | null
          id: string
          imported_count: number
          reviewed_at: string | null
          reviewed_by: string | null
          row_count: number
          skipped: Json
          source_note: string
          statement_language: string
          statement_text: string
          statement_version: number
          status: Database["public"]["Enums"]["audience_import_status"]
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "audience_import"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      audience_confirm: {
        Args: { p_ip?: unknown; p_token: string; p_user_agent?: string }
        Returns: boolean
      }
      audience_confirm_info: {
        Args: { p_token: string }
        Returns: {
          audience_name: string
          company_name: string
          confirmed: boolean
          language: string
          valid: boolean
        }[]
      }
      audience_confirmation_context: {
        Args: { p_subscription_id: string }
        Returns: {
          address: string
          audience_name: string
          company_name: string
          configuration_set: string
          form_key: string
          from_address: string
          from_name: string
          language: string
          logo_url: string
          name: string
          provider: Database["public"]["Enums"]["mail_sending_provider"]
          tenant_name: string
        }[]
      }
      audience_confirmation_failed: {
        Args: { p_subscription_id: string }
        Returns: undefined
      }
      audience_confirmation_sent: {
        Args: { p_provider_message_id: string; p_subscription_id: string }
        Returns: undefined
      }
      audience_confirmation_token: {
        Args: { p_subscription_id: string }
        Returns: string
      }
      audience_consent_proof: {
        Args: { p_subscription_id: string }
        Returns: Json
      }
      audience_counts: {
        Args: { p_workspace_ids: string[] }
        Returns: {
          audience_id: string
          confirmed: number
          pending: number
          unsubscribed: number
        }[]
      }
      audience_form_info: {
        Args: { p_key: string; p_language?: string }
        Returns: {
          audience_name: string
          company_name: string
          consent_text: string
          consent_text_id: string
          description: string
          info_text: string
          language: string
          languages: string[]
          logo_url: string
          open: boolean
          privacy_url: string
        }[]
      }
      audience_purge_pending: { Args: never; Returns: number }
      audience_resubscribe: {
        Args: { p_ip?: unknown; p_token: string; p_user_agent?: string }
        Returns: boolean
      }
      audience_subscribe: {
        Args: {
          p_address: string
          p_age_confirmed: boolean
          p_channel?: Database["public"]["Enums"]["audience_consent_channel"]
          p_ip: unknown
          p_key: string
          p_language: string
          p_name: string
          p_page_url?: string
          p_text_id: string
          p_user_agent: string
        }
        Returns: {
          language: string
          subscription_id: string
          token: string
        }[]
      }
      audit_log_purge_expired: { Args: { p_limit?: number }; Returns: number }
      bolo_access: { Args: { p_bolo_id: string }; Returns: Json }
      bolo_board: { Args: { p_performance_id: string }; Returns: Json }
      bolo_status_can_move: {
        Args: { p_status: Database["public"]["Enums"]["performance_status"] }
        Returns: boolean
      }
      bolo_status_can_open: {
        Args: { p_status: Database["public"]["Enums"]["performance_status"] }
        Returns: boolean
      }
      calendar_connection_links: {
        Args: { p_connection_id: string }
        Returns: {
          connection_id: string
          entity_id: string
          entity_kind: string
          fingerprint: string
          id: string
          last_all_day: boolean
          last_end_at: string | null
          last_start_at: string | null
          remote_etag: string | null
          remote_id: string
          sequence: number
          uid: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "calendar_event_link"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      calendar_connection_secret_for_user: {
        Args: { p_connection_id: string; p_user_id: string }
        Returns: {
          account_email: string
          alarm_mode: string
          available_calendars: Json
          busy_calendar_ids: Json
          calendar_home_url: string | null
          created_at: string
          credentials_ciphertext: string
          dirty: boolean
          managed_calendar_id: string | null
          id: string
          key_version: number
          last_error: string | null
          last_synced_at: string | null
          leased_until: string | null
          principal_url: string | null
          provider: string
          status: string
          sync_cursor: string | null
          updated_at: string
          user_id: string
          watch_channel_id: string | null
          watch_expires_at: string | null
          watch_resource_id: string | null
          watch_token_hash: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "calendar_connection"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      calendar_delete_connection_service: {
        Args: { p_connection_id: string; p_user_id: string }
        Returns: boolean
      }
      calendar_delete_event_link: {
        Args: { p_connection_id: string; p_uid: string }
        Returns: undefined
      }
      calendar_mark_dirty_by_watch: {
        Args: { p_channel_id: string; p_token_hash: string }
        Returns: string
      }
      calendar_replace_busy: {
        Args: { p_connection_id: string; p_intervals: Json }
        Returns: number
      }
      calendar_sync_claim: {
        Args: {
          p_connection_id?: string
          p_dirty_only?: boolean
          p_limit?: number
        }
        Returns: {
          account_email: string
          alarm_mode: string
          available_calendars: Json
          busy_calendar_ids: Json
          calendar_home_url: string | null
          created_at: string
          credentials_ciphertext: string
          dirty: boolean
          managed_calendar_id: string | null
          id: string
          key_version: number
          last_error: string | null
          last_synced_at: string | null
          leased_until: string | null
          principal_url: string | null
          provider: string
          status: string
          sync_cursor: string | null
          updated_at: string
          user_id: string
          watch_channel_id: string | null
          watch_expires_at: string | null
          watch_resource_id: string | null
          watch_token_hash: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "calendar_connection"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      calendar_sync_finish: {
        Args: {
          p_available_calendars: Json
          p_clear_dirty: boolean
          p_connection_id: string
          p_error: string
          p_managed_calendar_id: string
          p_status: string
          p_sync_cursor: string
        }
        Returns: undefined
      }
      calendar_upsert_event_link: {
        Args: {
          p_connection_id: string
          p_entity_id: string
          p_entity_kind: string
          p_fingerprint: string
          p_last_all_day: boolean
          p_last_end_at: string
          p_last_start_at: string
          p_remote_etag: string
          p_remote_id: string
          p_sequence: number
          p_uid: string
        }
        Returns: undefined
      }
      calendar_upsert_proposal: {
        Args: {
          p_all_day: boolean
          p_connection_id: string
          p_date_id: string
          p_ends_at: string
          p_remote_etag: string
          p_starts_at: string
        }
        Returns: boolean
      }
      calendar_user_payload: {
        Args: { p_alarm_mode?: string; p_user_id: string }
        Returns: Json
      }
      calendar_watch_save: {
        Args: {
          p_channel_id: string
          p_connection_id: string
          p_expires_at: string
          p_resource_id: string
          p_token_hash: string
        }
        Returns: undefined
      }
      can_access_project: { Args: { p_project_id: string }; Returns: boolean }
      can_add_travel_ticket: {
        Args: { p_stage_id: string; p_workspace_id: string }
        Returns: boolean
      }
      can_add_workspace_expense: {
        Args: { p_workspace_id: string }
        Returns: boolean
      }
      can_edit_project: { Args: { p_project_id: string }; Returns: boolean }
      can_edit_workspace_money: {
        Args: { p_workspace_id: string }
        Returns: boolean
      }
      can_edit_workspace_performance: {
        Args: { p_workspace_id: string }
        Returns: boolean
      }
      can_manage_mail_account: {
        Args: { p_account_id: string }
        Returns: boolean
      }
      can_read_workspace_money: {
        Args: { p_workspace_id: string }
        Returns: boolean
      }
      can_see_person: { Args: { p_person_id: string }; Returns: boolean }
      can_user_write_collab: {
        Args: { p_target_id: string; p_target_table: string; p_user_id: string }
        Returns: boolean
      }
      cancel_mailout: {
        Args: { p_id: string }
        Returns: {
          audience_id: string | null
          audience_mail_domain_id: string | null
          body: string | null
          created_at: string
          created_by: string | null
          design: Json | null
          design_html: string | null
          finished_at: string | null
          from_address: string | null
          from_local_part: string
          from_name: string | null
          id: string
          image_alt: string | null
          image_link_url: string | null
          image_url: string | null
          kind: Database["public"]["Enums"]["mailout_kind"]
          language: string
          line_id: string | null
          mail_domain_id: string | null
          performance_id: string | null
          project_id: string | null
          queued_at: string | null
          queued_by: string | null
          reply_to_address: string | null
          reply_to_mail_account_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["mailout_status"]
          status_reason: string | null
          subject: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mailout"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      close_date_poll: {
        Args: { p_option_id?: string; p_poll_id: string }
        Returns: Json
      }
      connect_mail_account: {
        Args: {
          p_address: string
          p_provider: Database["public"]["Enums"]["mail_provider"]
          p_refresh_token_ciphertext: string
          p_scope: Database["public"]["Enums"]["mail_account_scope"]
          p_token_key_version?: number
          p_workspace_id: string
        }
        Returns: string
      }
      contact_import_lookup: {
        Args: {
          p_emails: string[]
          p_names: string[]
          p_organizations: string[]
          p_workspace_id: string
        }
        Returns: Json
      }
      conversation_access: { Args: never; Returns: Json }
      conversation_bolos: {
        Args: { p_conversation_id: string }
        Returns: {
          bolo_id: string
          city: string
          conversation_id: string
          country: string
          first_performed_at: string
          function_count: number
          last_performed_at: string
          line_id: string
          performance_slug: string
          project_id: string
          status: Database["public"]["Enums"]["performance_status"]
          venue_name: string
        }[]
      }
      conversation_event_said: {
        Args: { e: Database["public"]["Tables"]["conversation_event"]["Row"] }
        Returns: string
      }
      conversation_feed: {
        Args: {
          p_city?: string
          p_ids_only?: boolean
          p_kind?: string
          p_limit?: number
          p_line?: string
          p_list?: boolean
          p_mailout_id?: string
          p_mailout_pick?: string
          p_offset?: number
          p_order?: string
          p_project_ids?: string[]
          p_q?: string
          p_relation?: string
          p_season?: boolean
          p_season_line_ids?: string[]
          p_stage?: string
          p_tag?: string
          p_temp?: string
          p_turn?: string
          p_workspace_ids?: string[]
        }
        Returns: Json
      }
      conversation_for_contact_write: {
        Args: { p_conversation_id: string }
        Returns: {
          contacted_undated: boolean
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          first_contacted_at: string | null
          id: string
          last_contacted_at: string | null
          line_id: string | null
          next_action_at: string | null
          next_action_note: string | null
          not_now_at: string | null
          not_now_until: string | null
          organization_id: string
          previous_slugs: string[]
          private_to: string | null
          project_id: string
          reply_settled_at: string | null
          slug: string
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "conversation"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      conversation_free_slug: {
        Args: { p_base: string; p_id: string; p_workspace_id: string }
        Returns: string
      }
      conversation_regular: {
        Args: { c: Database["public"]["Tables"]["conversation"]["Row"] }
        Returns: boolean
      }
      conversation_relation: {
        Args: { c: Database["public"]["Tables"]["conversation"]["Row"] }
        Returns: string
      }
      conversation_search: {
        Args: { p_q: string }
        Returns: {
          contacted_undated: boolean
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          first_contacted_at: string | null
          id: string
          last_contacted_at: string | null
          line_id: string | null
          next_action_at: string | null
          next_action_note: string | null
          not_now_at: string | null
          not_now_until: string | null
          organization_id: string
          previous_slugs: string[]
          private_to: string | null
          project_id: string
          reply_settled_at: string | null
          slug: string
          updated_at: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "conversation"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      conversations_bolos: {
        Args: { p_conversation_ids: string[] }
        Returns: {
          bolo_id: string
          city: string
          conversation_id: string
          country: string
          first_performed_at: string
          function_count: number
          last_performed_at: string
          line_id: string
          performance_slug: string
          project_id: string
          status: Database["public"]["Enums"]["performance_status"]
          venue_name: string
        }[]
      }
      create_asset_version: {
        Args: {
          p_direction?: Database["public"]["Enums"]["asset_direction"]
          p_kind?: Database["public"]["Enums"]["asset_kind"]
          p_line_id?: string
          p_notes?: string
          p_performance_id?: string
          p_url?: string
        }
        Returns: {
          adapted_from_id: string | null
          created_at: string
          deleted_at: string | null
          direction: Database["public"]["Enums"]["asset_direction"]
          id: string
          kind: Database["public"]["Enums"]["asset_kind"]
          line_id: string | null
          notes: string | null
          performance_id: string | null
          previous_slugs: string[]
          project_id: string | null
          slug: string | null
          updated_at: string
          uploaded_at: string
          uploaded_by: string | null
          url: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "asset_version"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_audience: {
        Args: {
          p_default_language?: string
          p_languages?: string[]
          p_name: string
          p_workspace_id: string
        }
        Returns: {
          created_at: string
          created_by: string | null
          current_text_version: number | null
          default_language: string
          description: string | null
          form_key: string
          id: string
          languages: string[]
          name: string
          status: Database["public"]["Enums"]["audience_status"]
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "audience"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_availability_block: {
        Args: {
          p_certainty?: string
          p_ends_on: string
          p_note?: string
          p_person_id?: string
          p_starts_on: string
          p_workspace_id: string
        }
        Returns: {
          certainty: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          ends_on: string
          id: string
          note: string | null
          person_id: string | null
          starts_on: string
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "availability_block"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_bolo: {
        Args: {
          p_city?: string
          p_conversation_id?: string
          p_country?: string
          p_fee_amount?: number
          p_fee_currency?: string
          p_line_id?: string
          p_project_id: string
          p_status?: Database["public"]["Enums"]["performance_status"]
          p_venue_name?: string
        }
        Returns: {
          card_display_prefs: Json | null
          city: string | null
          confirmed_at: string | null
          contract_sent_at: string | null
          contract_signed_at: string | null
          conversation_id: string | null
          country: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          fee_amount: number | null
          fee_currency: string | null
          id: string
          line_id: string | null
          project_id: string
          status: Database["public"]["Enums"]["performance_status"]
          updated_at: string
          venue_name: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "bolo"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_bolo_invitation: {
        Args: {
          p_bolo_id: string
          p_email: string
          p_person_id?: string
          p_preset?: string
        }
        Returns: {
          bolo_id: string
          bolo_preset: string
          email: string
          expires_at: string
          id: string
          token: string
        }[]
      }
      create_calendar_share: {
        Args: { p_scope?: string; p_workspace_id: string }
        Returns: {
          created_at: string
          created_by: string | null
          id: string
          revoked_at: string | null
          scope: string
          token: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "calendar_share"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_conversation: {
        Args: {
          p_email?: string
          p_full_name?: string
          p_line_id?: string
          p_next_action_at?: string
          p_next_action_note?: string
          p_organization_id?: string
          p_organization_name?: string
          p_person_id?: string
          p_phone?: string
          p_project_id: string
          p_role?: string
          p_title?: string
        }
        Returns: {
          contacted_undated: boolean
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          first_contacted_at: string | null
          id: string
          last_contacted_at: string | null
          line_id: string | null
          next_action_at: string | null
          next_action_note: string | null
          not_now_at: string | null
          not_now_until: string | null
          organization_id: string
          previous_slugs: string[]
          private_to: string | null
          project_id: string
          reply_settled_at: string | null
          slug: string
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "conversation"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_date: {
        Args: {
          p_all_day?: boolean
          p_bolo_id?: string
          p_city?: string
          p_country?: string
          p_destination_city?: string
          p_destination_country?: string
          p_ends_at?: string
          p_kind: Database["public"]["Enums"]["date_kind"]
          p_label?: string
          p_line_id?: string
          p_origin_city?: string
          p_origin_country?: string
          p_performance_id?: string
          p_project_id: string
          p_starts_at: string
          p_status?: Database["public"]["Enums"]["date_status"]
          p_title?: string
          p_travel_direction?: string
          p_venue_name?: string
        }
        Returns: {
          all_day: boolean
          arrive_eta: string | null
          bolo_id: string | null
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          departed_at: string | null
          departed_by: string | null
          destination_city: string | null
          destination_country: string | null
          ends_at: string | null
          id: string
          kind: Database["public"]["Enums"]["date_kind"]
          line_id: string | null
          notes: string | null
          origin_city: string | null
          origin_country: string | null
          performance_id: string | null
          project_id: string
          season: string | null
          series_id: string | null
          starts_at: string
          status: Database["public"]["Enums"]["date_status"]
          title: string | null
          travel_direction: string | null
          updated_at: string
          venue_id: string | null
          venue_name: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "date"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_date_poll: {
        Args: {
          p_kind?: Database["public"]["Enums"]["date_kind"]
          p_line_id?: string
          p_notes?: string
          p_options: Json
          p_project_id: string
          p_title: string
          p_with_public_link?: boolean
        }
        Returns: Json
      }
      create_date_series: {
        Args: {
          p_all_day?: boolean
          p_city?: string
          p_country?: string
          p_ends?: string[]
          p_kind: Database["public"]["Enums"]["date_kind"]
          p_label?: string
          p_line_id?: string
          p_project_id: string
          p_starts: string[]
          p_status?: Database["public"]["Enums"]["date_status"]
          p_title?: string
          p_venue_name?: string
        }
        Returns: {
          all_day: boolean
          arrive_eta: string | null
          bolo_id: string | null
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          departed_at: string | null
          departed_by: string | null
          destination_city: string | null
          destination_country: string | null
          ends_at: string | null
          id: string
          kind: Database["public"]["Enums"]["date_kind"]
          line_id: string | null
          notes: string | null
          origin_city: string | null
          origin_country: string | null
          performance_id: string | null
          project_id: string
          season: string | null
          series_id: string | null
          starts_at: string
          status: Database["public"]["Enums"]["date_status"]
          title: string | null
          travel_direction: string | null
          updated_at: string
          venue_id: string | null
          venue_name: string | null
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "date"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_expense: {
        Args: {
          p_amount?: number
          p_bolo_id?: string
          p_category?: Database["public"]["Enums"]["expense_category"]
          p_counterparty?: string
          p_currency?: string
          p_description?: string
          p_incurred_on?: string
          p_line_id?: string
          p_notes?: string
          p_paid_by_person_id?: string
          p_performance_id?: string
          p_project_id?: string
          p_receipt_url?: string
        }
        Returns: {
          amount: number
          bolo_id: string | null
          category: Database["public"]["Enums"]["expense_category"]
          counterparty: string | null
          created_at: string
          created_by: string | null
          currency: string
          custom_fields: Json
          deleted_at: string | null
          description: string
          id: string
          incurred_on: string
          line_id: string | null
          notes: string | null
          paid_by_person_id: string | null
          paid_by_user_id: string | null
          project_id: string | null
          receipt_url: string | null
          reimbursed: boolean
          reimbursed_on: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "expense"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_invitation: {
        Args: {
          p_audience_id?: string
          p_conversation_ids?: string[]
          p_performance_id?: string
          p_project_id?: string
          p_workspace_id: string
        }
        Returns: {
          audience_id: string | null
          audience_mail_domain_id: string | null
          body: string | null
          created_at: string
          created_by: string | null
          design: Json | null
          design_html: string | null
          finished_at: string | null
          from_address: string | null
          from_local_part: string
          from_name: string | null
          id: string
          image_alt: string | null
          image_link_url: string | null
          image_url: string | null
          kind: Database["public"]["Enums"]["mailout_kind"]
          language: string
          line_id: string | null
          mail_domain_id: string | null
          performance_id: string | null
          project_id: string | null
          queued_at: string | null
          queued_by: string | null
          reply_to_address: string | null
          reply_to_mail_account_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["mailout_status"]
          status_reason: string | null
          subject: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mailout"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_invoice_from_bolo: {
        Args: {
          p_bolo_id: string
          p_country?: string
          p_doc_type?: string
          p_due_on?: string
          p_expected_on?: string
          p_notes?: string
          p_number?: string
          p_payer_fiscal_identity_id?: string
          p_payer_organization_id?: string
          p_payment_condition?: string
          p_tax_lines?: Json
        }
        Returns: {
          country: string | null
          created_at: string
          created_by: string | null
          currency: string
          custom_fields: Json
          deleted_at: string | null
          doc_type: string
          due_on: string | null
          expected_on: string | null
          id: string
          issued_on: string
          issuer_fiscal_identity_id: string | null
          issuer_snapshot: Json | null
          notes: string | null
          number: string | null
          operation_date: string | null
          payer_fiscal_identity_id: string | null
          payer_organization_id: string | null
          payer_snapshot: Json | null
          payment_condition: string | null
          project_id: string | null
          rectification_code: string | null
          rectification_mode: string | null
          rectification_reason: string | null
          rectification_subject: string | null
          rectifies_invoice_id: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          subtotal: number
          total: number
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "invoice"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_line: {
        Args: {
          p_accent?: string
          p_description?: string
          p_kind?: Database["public"]["Enums"]["line_kind"]
          p_modules?: Json
          p_name: string
          p_project_id: string
        }
        Returns: {
          accent: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          description: string | null
          end_date: string | null
          id: string
          kind: Database["public"]["Enums"]["line_kind"]
          last_navigated_at: string | null
          name: string
          notes: string | null
          previous_slugs: string[]
          project_id: string
          slug: string | null
          start_date: string | null
          status: Database["public"]["Enums"]["line_status"]
          territory: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "line"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_mailout: {
        Args: {
          p_line_id?: string
          p_mail_domain_id?: string
          p_project_id: string
        }
        Returns: {
          audience_id: string | null
          audience_mail_domain_id: string | null
          body: string | null
          created_at: string
          created_by: string | null
          design: Json | null
          design_html: string | null
          finished_at: string | null
          from_address: string | null
          from_local_part: string
          from_name: string | null
          id: string
          image_alt: string | null
          image_link_url: string | null
          image_url: string | null
          kind: Database["public"]["Enums"]["mailout_kind"]
          language: string
          line_id: string | null
          mail_domain_id: string | null
          performance_id: string | null
          project_id: string | null
          queued_at: string | null
          queued_by: string | null
          reply_to_address: string | null
          reply_to_mail_account_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["mailout_status"]
          status_reason: string | null
          subject: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mailout"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_my_availability_share: {
        Args: { p_show_city?: boolean }
        Returns: {
          created_at: string
          expires_at: string
          id: string
          revoked_at: string | null
          show_city: boolean
          token: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "user_availability_share"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_my_calendar_feed: {
        Args: { p_alarm_mode?: string }
        Returns: {
          alarm_mode: string
          created_at: string
          expires_at: string
          id: string
          revoked_at: string | null
          token: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "user_calendar_feed"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_note: {
        Args: {
          p_body: string
          p_date_id?: string
          p_line_id?: string
          p_on_day: string
          p_performance_id?: string
          p_person_id?: string
          p_project_id?: string
          p_workspace_id?: string
        }
        Returns: {
          author_id: string
          body: string
          created_at: string
          date_id: string | null
          deleted_at: string | null
          id: string
          import_id: string | null
          line_id: string | null
          on_day: string | null
          performance_id: string | null
          person_id: string | null
          project_id: string | null
          updated_at: string
          visibility: Database["public"]["Enums"]["note_visibility"]
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "note"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_payment: {
        Args: {
          p_amount?: number
          p_bolo_id?: string
          p_category?: string
          p_counterparty?: string
          p_idempotency_key?: string
          p_invoice_id?: string
          p_line_id?: string
          p_method?: Database["public"]["Enums"]["payment_method"]
          p_notes?: string
          p_project_id?: string
          p_received_on?: string
          p_reference?: string
        }
        Returns: {
          amount: number
          bolo_id: string | null
          category: string | null
          counterparty: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          idempotency_key: string | null
          invoice_id: string | null
          line_id: string | null
          method: Database["public"]["Enums"]["payment_method"]
          notes: string | null
          project_id: string | null
          received_on: string
          reference: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "payment"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_performance: {
        Args: {
          p_bolo_id?: string
          p_city?: string
          p_conversation_id?: string
          p_country?: string
          p_line_id?: string
          p_performed_at: string
          p_project_id: string
          p_status?: Database["public"]["Enums"]["performance_status"]
          p_venue_name?: string
        }
        Returns: {
          audience_facing: number | null
          bolo_id: string | null
          city: string | null
          conversation_id: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          hold_notice_days: number | null
          hospitality: Json
          id: string
          line_id: string | null
          logistics: Json
          notes: string | null
          outdoor: boolean | null
          performed_at: string
          previous_slugs: string[]
          project_id: string
          series_id: string | null
          shared_note: string | null
          slug: string | null
          status: Database["public"]["Enums"]["performance_status"]
          technical: Json
          updated_at: string
          venue_contact_person_id: string | null
          venue_id: string | null
          venue_name: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "performance"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_performance_series: {
        Args: {
          p_bolo_id?: string
          p_city?: string
          p_conversation_id?: string
          p_country?: string
          p_line_id?: string
          p_performed_at: string[]
          p_project_id: string
          p_status?: Database["public"]["Enums"]["performance_status"]
          p_venue_name?: string
        }
        Returns: {
          audience_facing: number | null
          bolo_id: string | null
          city: string | null
          conversation_id: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          hold_notice_days: number | null
          hospitality: Json
          id: string
          line_id: string | null
          logistics: Json
          notes: string | null
          outdoor: boolean | null
          performed_at: string
          previous_slugs: string[]
          project_id: string
          series_id: string | null
          shared_note: string | null
          slug: string | null
          status: Database["public"]["Enums"]["performance_status"]
          technical: Json
          updated_at: string
          venue_contact_person_id: string | null
          venue_id: string | null
          venue_name: string | null
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "performance"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_project: {
        Args: {
          p_accent?: string
          p_description?: string
          p_name: string
          p_slug?: string
          p_workspace_id: string
        }
        Returns: {
          accent: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          description: string | null
          ends_on: string | null
          id: string
          initials: string | null
          name: string
          notes: string | null
          outdoor: boolean
          previous_slugs: string[]
          slug: string
          starts_on: string | null
          status: Database["public"]["Enums"]["project_status"]
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "project"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_rectificativa: {
        Args: {
          p_code: string
          p_invoice_id: string
          p_mode: string
          p_reason: string
          p_subject: string
          p_subtotal: number
        }
        Returns: {
          country: string | null
          created_at: string
          created_by: string | null
          currency: string
          custom_fields: Json
          deleted_at: string | null
          doc_type: string
          due_on: string | null
          expected_on: string | null
          id: string
          issued_on: string
          issuer_fiscal_identity_id: string | null
          issuer_snapshot: Json | null
          notes: string | null
          number: string | null
          operation_date: string | null
          payer_fiscal_identity_id: string | null
          payer_organization_id: string | null
          payer_snapshot: Json | null
          payment_condition: string | null
          project_id: string | null
          rectification_code: string | null
          rectification_mode: string | null
          rectification_reason: string | null
          rectification_subject: string | null
          rectifies_invoice_id: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          subtotal: number
          total: number
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "invoice"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_roadsheet_share: {
        Args: { p_performance_id: string; p_role: string }
        Returns: {
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          performance_id: string
          person_id: string | null
          revoked_at: string | null
          role: string
          token: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "roadsheet_share"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_roadsheet_share_for_person: {
        Args: { p_performance_id: string; p_person_id: string }
        Returns: {
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          performance_id: string
          person_id: string | null
          revoked_at: string | null
          role: string
          token: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "roadsheet_share"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_schedule_slot: {
        Args: {
          p_at: string
          p_ends_at?: string
          p_kind?: string
          p_label?: string
          p_notes?: string
          p_target_id: string
          p_target_table: string
        }
        Returns: {
          address: string | null
          at: string
          created_at: string
          created_by: string | null
          date_id: string | null
          ends_at: string | null
          id: string
          kind: string | null
          label: string | null
          notes: string | null
          performance_id: string | null
          place_id: string | null
          project_id: string
          sort: number
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "schedule_slot"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_task: {
        Args: {
          p_conversation_id?: string
          p_due_at?: string
          p_from_at?: string
          p_lead_days?: number
          p_line_id?: string
          p_note?: string
          p_performance_id?: string
          p_project_id?: string
          p_title: string
          p_workspace_id?: string
        }
        Returns: {
          conversation_id: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          due_at: string | null
          from_at: string | null
          id: string
          lead_days: number | null
          line_id: string | null
          note: string | null
          origin: Database["public"]["Enums"]["task_origin"]
          performance_id: string | null
          project_id: string | null
          status: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "task"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_travel_stage: {
        Args: {
          p_arrive_at?: string
          p_arrive_tz?: string
          p_date_id: string
          p_depart_at?: string
          p_depart_tz?: string
          p_driver_name?: string
          p_driver_person_id?: string
          p_from_city?: string
          p_from_country?: string
          p_from_place?: string
          p_from_venue_id?: string
          p_mode?: Database["public"]["Enums"]["transport_mode"]
          p_notes?: string
          p_reference?: string
          p_to_city?: string
          p_to_country?: string
          p_to_place?: string
          p_to_venue_id?: string
        }
        Returns: {
          arrive_at: string | null
          arrive_tz: string | null
          created_at: string
          created_by: string | null
          date_id: string
          depart_at: string | null
          depart_tz: string | null
          driver_name: string | null
          driver_person_id: string | null
          from_city: string | null
          from_country: string | null
          from_place: string | null
          from_venue_id: string | null
          id: string
          mode: Database["public"]["Enums"]["transport_mode"]
          notes: string | null
          position: number
          project_id: string
          reference: string | null
          to_city: string | null
          to_country: string | null
          to_place: string | null
          to_venue_id: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "travel_stage"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_venue: {
        Args: {
          p_address?: string
          p_capacity?: number
          p_city?: string
          p_country?: string
          p_name: string
          p_timezone?: string
          p_workspace_id: string
        }
        Returns: {
          address: string | null
          capacity: number | null
          city: string | null
          contacts: Json
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          directory_id: string | null
          id: string
          name: string
          notes: string | null
          organization_id: string | null
          previous_slugs: string[]
          slug: string | null
          timezone: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "venue"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_workspace: {
        Args: {
          p_accent?: string
          p_description?: string
          p_name: string
          p_slug?: string
        }
        Returns: {
          accent: string | null
          account_id: string
          alias: string | null
          card_display_prefs: Json | null
          city: string | null
          country: string | null
          created_at: string
          custom_fields: Json
          deleted_at: string | null
          description: string | null
          domain: Database["public"]["Enums"]["workspace_domain"] | null
          fiscal_identity_id: string | null
          id: string
          invitation_daily_cap: number
          invitation_reviewed_at: string | null
          invitation_reviewed_by: string | null
          kind: Database["public"]["Enums"]["workspace_kind"]
          lenses_off: string[]
          logo_url: string | null
          mail_signature: string | null
          mailout_daily_cap: number
          mailout_reviewed_at: string | null
          mailout_reviewed_by: string | null
          mailout_simulator_only: boolean
          mark_url: string | null
          name: string
          new_conversations_private: boolean
          phone: string | null
          previous_slugs: string[]
          privacy_url: string | null
          season_start_month: number
          settings: Json
          slug: string
          timezone: string
          trade: string
          updated_at: string
          website: string | null
        }
        SetofOptions: {
          from: "*"
          to: "workspace"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_workspace_invitation: {
        Args: {
          p_email: string
          p_expires_days?: number
          p_project_id?: string
          p_project_preset?: string
          p_project_role_code?: string
          p_role?: Database["public"]["Enums"]["membership_role"]
          p_workspace_id: string
        }
        Returns: {
          email: string
          expires_at: string
          id: string
          project_id: string
          project_role_code: string
          role: Database["public"]["Enums"]["membership_role"]
          token: string
        }[]
      }
      create_workspace_organization: {
        Args: {
          p_city?: string
          p_email?: string
          p_kind?: string
          p_name: string
          p_workspace_id: string
        }
        Returns: {
          address: string | null
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          email: string | null
          fiscal_identity_id: string | null
          id: string
          import_id: string | null
          kind: string
          name: string
          notes: string | null
          phone: string | null
          previous_slugs: string[]
          slug: string
          updated_at: string
          website: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "workspace_organization"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_workspace_person: {
        Args: {
          p_email?: string
          p_full_name: string
          p_phone?: string
          p_title?: string
          p_workspace_id: string
        }
        Returns: {
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          email: string | null
          face_url: string | null
          first_name: string | null
          full_name: string
          import_id: string | null
          languages: string[]
          last_name: string | null
          notes: string | null
          organization_id: string | null
          person_id: string
          phone: string | null
          previous_slugs: string[]
          profile_shared_at: string | null
          profile_shared_fields: string[]
          profile_sync_enabled: boolean
          slug: string
          title: string | null
          updated_at: string
          website: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "workspace_person"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      current_user_id: { Args: never; Returns: string }
      current_workspace_id: { Args: never; Returns: string }
      current_workspace_role: {
        Args: never
        Returns: Database["public"]["Enums"]["membership_role"]
      }
      custom_access_token_hook: { Args: { event: Json }; Returns: Json }
      delete_asset_version: { Args: { p_asset_id: string }; Returns: undefined }
      delete_availability_block: {
        Args: { p_availability_block_id: string }
        Returns: undefined
      }
      delete_bolo: { Args: { p_bolo_id: string }; Returns: undefined }
      delete_conversation: {
        Args: { p_conversation_id: string }
        Returns: undefined
      }
      delete_date: { Args: { p_date_id: string }; Returns: undefined }
      delete_date_poll: { Args: { p_poll_id: string }; Returns: undefined }
      delete_expense: { Args: { p_expense_id: string }; Returns: undefined }
      delete_invoice: { Args: { p_invoice_id: string }; Returns: undefined }
      delete_message: { Args: { p_message_id: string }; Returns: undefined }
      delete_my_calendar_connection: {
        Args: { p_connection_id: string }
        Returns: undefined
      }
      delete_note: { Args: { p_note_id: string }; Returns: undefined }
      delete_payment: { Args: { p_payment_id: string }; Returns: undefined }
      delete_performance: {
        Args: { p_performance_id: string }
        Returns: undefined
      }
      delete_schedule_slot: { Args: { p_slot_id: string }; Returns: undefined }
      delete_task: { Args: { p_task_id: string }; Returns: undefined }
      delete_travel_stage: { Args: { p_stage_id: string }; Returns: undefined }
      delete_workspace_organization: {
        Args: { p_organization_id: string }
        Returns: undefined
      }
      delete_workspace_person: {
        Args: { p_person_id: string; p_workspace_id: string }
        Returns: undefined
      }
      delete_workspace_text: { Args: { p_text_id: string }; Returns: undefined }
      disconnect_mail_account: {
        Args: { p_account_id: string }
        Returns: undefined
      }
      dismiss_calendar_change_proposal: {
        Args: { p_proposal_id: string }
        Returns: undefined
      }
      edit_message: {
        Args: { p_body: string; p_message_id: string }
        Returns: {
          author_id: string | null
          body: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          late_notice_id: string | null
          performance_id: string | null
          pinned_at: string | null
          pinned_by: string | null
          system: string | null
          thread_id: string
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "message"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      end_conversation_contact: {
        Args: {
          p_conversation_id: string
          p_person_id: string
          p_until?: string
        }
        Returns: {
          conversation_id: string
          created_at: string
          created_by: string | null
          id: string
          is_primary: boolean
          person_id: string
          role: string | null
          since: string | null
          until: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "conversation_contact"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      erase_audience_subscription: {
        Args: { p_id: string }
        Returns: undefined
      }
      fiscal_identity_snapshot: { Args: { p_id: string }; Returns: Json }
      generate_workspace_sid: { Args: never; Returns: string }
      get_calendar_busy_in_window: {
        Args: { p_from: string; p_to: string; p_workspace_ids?: string[] }
        Returns: {
          all_day: boolean
          ends_at: string
          full_name: string
          id: string
          person_id: string
          slug: string
          starts_at: string
          workspace_id: string
        }[]
      }
      get_card_display_prefs: {
        Args: { p_performance_id?: string; p_workspace_id: string }
        Returns: Json
      }
      get_my_availability_share: {
        Args: never
        Returns: {
          created_at: string
          expires_at: string
          id: string
          revoked_at: string | null
          show_city: boolean
          token: string
          updated_at: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "user_availability_share"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_my_calendar_feed: {
        Args: never
        Returns: {
          alarm_mode: string
          created_at: string
          expires_at: string
          id: string
          revoked_at: string | null
          token: string
          updated_at: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "user_calendar_feed"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_personal_calendar: { Args: { p_token: string }; Returns: Json }
      get_project_public_share: {
        Args: { p_project_id: string }
        Returns: {
          contact_email: string | null
          created_at: string
          created_by: string | null
          headline: string | null
          id: string
          project_id: string
          public_notes: string | null
          revoked_at: string | null
          token: string
          updated_at: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "project_public_share"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_public_availability: {
        Args: { p_from?: string; p_to?: string; p_token: string }
        Returns: Json
      }
      get_public_calendar: { Args: { p_token: string }; Returns: Json }
      get_public_roadsheet: { Args: { p_token: string }; Returns: Json }
      get_public_show: { Args: { p_token: string }; Returns: Json }
      get_public_show_file: { Args: { p_token: string }; Returns: string }
      grant_container_preset: {
        Args: {
          p_container_id: string
          p_level: Database["public"]["Enums"]["container_level"]
          p_preset: string
          p_user_id: string
        }
        Returns: string
      }
      has_permission: {
        Args: { p_perm: string; p_project_id: string }
        Returns: boolean
      }
      has_permission_for_user: {
        Args: { p_perm: string; p_project_id: string; p_user_id: string }
        Returns: boolean
      }
      import_audience: {
        Args: {
          p_audience_id: string
          p_basis_kind: Database["public"]["Enums"]["mail_basis_kind"]
          p_filename: string
          p_rows: Json
          p_source_note: string
          p_statement_accepted?: boolean
          p_statement_language?: string
        }
        Returns: Json
      }
      import_contacts: {
        Args: {
          p_batch: number
          p_filename: string
          p_import_id: string
          p_last?: boolean
          p_row_count: number
          p_rows: Json
          p_workspace_id: string
        }
        Returns: Json
      }
      import_whatsapp_chat: {
        Args: {
          p_chat: Json
          p_members: Json
          p_messages: Json
          p_workspace_id: string
        }
        Returns: Json
      }
      invite_workspace_person: {
        Args: {
          p_email: string
          p_person_id: string
          p_role?: Database["public"]["Enums"]["membership_role"]
          p_workspace_id: string
        }
        Returns: {
          email: string
          expires_at: string
          id: string
          project_id: string
          project_role_code: string
          role: Database["public"]["Enums"]["membership_role"]
          token: string
        }[]
      }
      invoice_issue_context: { Args: { p_invoice_id: string }; Returns: Json }
      invoice_paid_amount: { Args: { p_invoice_id: string }; Returns: number }
      is_account_admin: { Args: { acc_id: string }; Returns: boolean }
      is_account_member: { Args: { acc_id: string }; Returns: boolean }
      is_account_owner: { Args: { acc_id: string }; Returns: boolean }
      is_reserved_slug: { Args: { candidate: string }; Returns: boolean }
      is_workspace_admin: { Args: { ws_id: string }; Returns: boolean }
      is_workspace_editor: {
        Args: { p_workspace_id: string }
        Returns: boolean
      }
      is_workspace_internal_member: {
        Args: { p_workspace_id: string }
        Returns: boolean
      }
      is_workspace_member: { Args: { ws_id: string }; Returns: boolean }
      issue_invoice: {
        Args: { p_invoice_id: string }
        Returns: {
          country: string | null
          created_at: string
          created_by: string | null
          currency: string
          custom_fields: Json
          deleted_at: string | null
          doc_type: string
          due_on: string | null
          expected_on: string | null
          id: string
          issued_on: string
          issuer_fiscal_identity_id: string | null
          issuer_snapshot: Json | null
          notes: string | null
          number: string | null
          operation_date: string | null
          payer_fiscal_identity_id: string | null
          payer_organization_id: string | null
          payer_snapshot: Json | null
          payment_condition: string | null
          project_id: string | null
          rectification_code: string | null
          rectification_mode: string | null
          rectification_reason: string | null
          rectification_subject: string | null
          rectifies_invoice_id: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          subtotal: number
          total: number
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "invoice"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      late_state: { Args: { p_performance_id: string }; Returns: Json }
      list_calendar_shares: {
        Args: { p_workspace_id: string }
        Returns: {
          created_at: string
          created_by: string | null
          id: string
          revoked_at: string | null
          scope: string
          token: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "calendar_share"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      list_expenses_for_scope: {
        Args: {
          p_bolo_ids?: string[]
          p_category?: Database["public"]["Enums"]["expense_category"]
          p_limit?: number
          p_line_ids?: string[]
          p_performance_ids?: string[]
          p_project_ids?: string[]
          p_workspace_ids?: string[]
        }
        Returns: {
          amount: number
          bolo_id: string | null
          category: Database["public"]["Enums"]["expense_category"]
          counterparty: string | null
          created_at: string
          created_by: string | null
          currency: string
          custom_fields: Json
          deleted_at: string | null
          description: string
          id: string
          incurred_on: string
          line_id: string | null
          notes: string | null
          paid_by_person_id: string | null
          paid_by_user_id: string | null
          project_id: string | null
          receipt_url: string | null
          reimbursed: boolean
          reimbursed_on: string | null
          updated_at: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "expense"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      list_money_bolos: {
        Args: {
          p_from?: string
          p_limit?: number
          p_line_ids?: string[]
          p_project_ids?: string[]
          p_to?: string
          p_workspace_ids?: string[]
        }
        Returns: {
          city: string
          collected: number
          confirmed_at: string
          contract_sent_at: string
          contract_signed_at: string
          conversation_id: string
          country: string
          created_at: string
          fee_amount: number
          fee_currency: string
          first_performed_at: string
          function_count: number
          id: string
          last_performed_at: string
          line_id: string
          project: Json
          project_id: string
          status: Database["public"]["Enums"]["performance_status"]
          venue_name: string
        }[]
      }
      list_money_payer_organizations: {
        Args: {
          p_limit?: number
          p_project_ids?: string[]
          p_workspace_ids?: string[]
        }
        Returns: {
          has_fiscal_identity: boolean
          id: string
          name: string
          slug: string
          workspace_id: string
        }[]
      }
      list_my_calendar_connections: {
        Args: never
        Returns: {
          account_email: string
          alarm_mode: string
          available_calendars: Json
          busy_calendar_ids: Json
          created_at: string
          dirty: boolean
          managed_calendar_id: string
          id: string
          last_error: string
          last_synced_at: string
          provider: string
          status: string
        }[]
      }
      list_my_calendar_waiting: { Args: never; Returns: Json }
      list_performance_bolo_links: {
        Args: { p_performance_ids: string[] }
        Returns: {
          bolo_id: string
          performance_id: string
        }[]
      }
      list_roadsheet_share_counts: {
        Args: { p_performance_ids: string[] }
        Returns: {
          live_count: number
          performance_id: string
        }[]
      }
      list_roadsheet_shares: {
        Args: { p_performance_id: string }
        Returns: {
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          performance_id: string
          person_id: string | null
          revoked_at: string | null
          role: string
          token: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "roadsheet_share"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      list_unmerged_invitations: {
        Args: { p_workspace_id: string }
        Returns: {
          accepted_at: string
          drop_name: string
          drop_person_id: string
          drop_slug: string
          email: string
          invitation_id: string
          keep_name: string
          keep_person_id: string
          keep_slug: string
        }[]
      }
      list_workspace_access: {
        Args: { p_workspace_id: string }
        Returns: {
          accepted_at: string
          access_kind: string
          created_at: string
          display_name: string
          email: string
          expires_at: string
          id: string
          project_id: string
          project_name: string
          project_role_code: string
          role: Database["public"]["Enums"]["membership_role"]
          status: string
          user_id: string
        }[]
      }
      mail_account_eligible_conversation: {
        Args: {
          p_account: Database["public"]["Tables"]["mail_account"]["Row"]
          p_conversation: Database["public"]["Tables"]["conversation"]["Row"]
        }
        Returns: boolean
      }
      mail_account_secret: {
        Args: { p_account_id: string }
        Returns: {
          address: string
          connected_by: string | null
          created_at: string
          id: string
          last_error: string | null
          last_synced_at: string | null
          messages_ingested: number
          owner_user_id: string | null
          provider: Database["public"]["Enums"]["mail_provider"]
          refresh_token_ciphertext: string
          scope: Database["public"]["Enums"]["mail_account_scope"]
          signature: string | null
          status: Database["public"]["Enums"]["mail_account_status"]
          sync_cursor: string | null
          sync_from: string
          sync_started_at: string | null
          token_key_version: number
          updated_at: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "mail_account"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      mail_contact_addresses: {
        Args: { p_account_id: string }
        Returns: {
          address: string
          backfilled: boolean
        }[]
      }
      mail_deferred_ready: {
        Args: { p_account_id: string; p_limit?: number }
        Returns: string[]
      }
      mail_domain_pending_checks: {
        Args: never
        Returns: {
          configuration_set: string
          created_at: string
          dkim_status: string
          domain: string
          id: string
          mail_from_status: string
          mail_from_subdomain: string
          provider: Database["public"]["Enums"]["mail_sending_provider"]
          tenant_name: string
          verified_at: string
        }[]
      }
      mail_domain_record_status: {
        Args: {
          p_dkim_status: string
          p_dmarc_record?: string
          p_dns_records?: Json
          p_error?: string
          p_id: string
          p_mail_from_status: string
        }
        Returns: {
          checked_at: string | null
          configuration_set: string | null
          created_at: string
          created_by: string | null
          dkim_status: string
          dmarc_record: string | null
          dns_records: Json
          domain: string
          from_local_part: string
          from_name: string | null
          id: string
          last_error: string | null
          mail_from_status: string
          mail_from_subdomain: string
          provider: Database["public"]["Enums"]["mail_sending_provider"]
          purpose: Database["public"]["Enums"]["mail_domain_purpose"]
          tenant_name: string | null
          updated_at: string
          verified_at: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mail_domain"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      mail_event_message: {
        Args: { p_event_id: string }
        Returns: {
          mail_account_id: string
          provider_message_id: string
          rfc_message_id: string
        }[]
      }
      mail_ingest_message: {
        Args: { p_account_id: string; p_created_by?: string; p_message: Json }
        Returns: number
      }
      mail_known_messages: {
        Args: { p_account_id: string; p_ids: string[] }
        Returns: string[]
      }
      mail_mark_backfilled: {
        Args: { p_account_id: string; p_addresses: string[] }
        Returns: undefined
      }
      mail_send_authorize: {
        Args: { p_account_id: string; p_conversation_id: string }
        Returns: {
          account_address: string
          recipient_address: string
          recipient_name: string
        }[]
      }
      mail_sync_claim: {
        Args: {
          p_account_id?: string
          p_limit?: number
          p_min_interval?: string
        }
        Returns: {
          address: string
          connected_by: string | null
          created_at: string
          id: string
          last_error: string | null
          last_synced_at: string | null
          messages_ingested: number
          owner_user_id: string | null
          provider: Database["public"]["Enums"]["mail_provider"]
          refresh_token_ciphertext: string
          scope: Database["public"]["Enums"]["mail_account_scope"]
          signature: string | null
          status: Database["public"]["Enums"]["mail_account_status"]
          sync_cursor: string | null
          sync_from: string
          sync_started_at: string | null
          token_key_version: number
          updated_at: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "mail_account"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      mail_sync_finish: {
        Args: {
          p_account_id: string
          p_complete?: boolean
          p_cursor?: string
          p_error?: string
          p_ingested?: number
          p_status: Database["public"]["Enums"]["mail_account_status"]
        }
        Returns: undefined
      }
      mailout_approve_review: {
        Args: { p_mailout_id: string; p_reviewed_by?: string }
        Returns: {
          audience_id: string | null
          audience_mail_domain_id: string | null
          body: string | null
          created_at: string
          created_by: string | null
          design: Json | null
          design_html: string | null
          finished_at: string | null
          from_address: string | null
          from_local_part: string
          from_name: string | null
          id: string
          image_alt: string | null
          image_link_url: string | null
          image_url: string | null
          kind: Database["public"]["Enums"]["mailout_kind"]
          language: string
          line_id: string | null
          mail_domain_id: string | null
          performance_id: string | null
          project_id: string | null
          queued_at: string | null
          queued_by: string | null
          reply_to_address: string | null
          reply_to_mail_account_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["mailout_status"]
          status_reason: string | null
          subject: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mailout"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      mailout_claim: {
        Args: { p_limit?: number; p_mailout_id?: string }
        Returns: {
          address: string
          address_kind: Database["public"]["Enums"]["mailout_address_kind"]
          attempts: number
          audience_subscription_id: string
          basis_kind: Database["public"]["Enums"]["mail_basis_kind"]
          body: string
          configuration_set: string
          conversation_id: string
          display_name: string
          from_address: string
          from_name: string
          language: string
          mail_domain_id: string
          mailout_id: string
          provider: Database["public"]["Enums"]["mail_sending_provider"]
          recipient_id: string
          reply_to_address: string
          subject: string
          tenant_name: string
          unsubscribe_token: string
          workspace_id: string
        }[]
      }
      mailout_compose_preview: {
        Args: { p_id: string }
        Returns: {
          address_kind: Database["public"]["Enums"]["mailout_address_kind"]
          audience_name: string
          audience_subscription_id: string
          basis_kind: Database["public"]["Enums"]["mail_basis_kind"]
          city: string
          company_city: string
          company_name: string
          company_phone: string
          company_signature: string
          company_website: string
          contact_first_name: string
          contact_name: string
          mailout_id: string
          mailout_kind: Database["public"]["Enums"]["mailout_kind"]
          organization_name: string
          performance_start_at: string
          performance_timezone: string
          performed_at: string
          privacy_url: string
          project_name: string
          recipient_id: string
          subscribed_at: string
          subscriber_language: string
          subscriber_name: string
          venue_city: string
          venue_name: string
        }[]
      }
      mailout_preview: {
        Args: { p_id: string }
        Returns: {
          address: string
          address_kind: Database["public"]["Enums"]["mailout_address_kind"]
          audience_subscription_id: string
          basis_kind: Database["public"]["Enums"]["mail_basis_kind"]
          basis_withdrawn_at: string
          conversation_id: string
          display_name: string
          mail_domain_id: string
          ready: boolean
          recipient_id: string
          skip_reason: Database["public"]["Enums"]["mailout_skip_reason"]
          status: Database["public"]["Enums"]["mailout_recipient_status"]
          suppressed_at: string
          suppressed_reason: Database["public"]["Enums"]["mail_suppression_reason"]
        }[]
      }
      mailout_record_event: { Args: { p_payload: Json }; Returns: boolean }
      mailout_record_failure: {
        Args: { p_error: string; p_recipient_id: string; p_retry_at?: string }
        Returns: {
          address: string | null
          address_kind:
            | Database["public"]["Enums"]["mailout_address_kind"]
            | null
          attempts: number
          audience_subscription_id: string | null
          basis_kind: Database["public"]["Enums"]["mail_basis_kind"] | null
          claimed_at: string | null
          consent_event_id: string | null
          conversation_event_id: string | null
          conversation_id: string | null
          created_at: string
          display_name: string | null
          id: string
          last_error: string | null
          mail_domain_id: string | null
          mailout_id: string
          next_attempt_at: string | null
          person_id: string | null
          provider_message_id: string | null
          rfc_message_id: string | null
          sent_at: string | null
          skip_reason: Database["public"]["Enums"]["mailout_skip_reason"] | null
          status: Database["public"]["Enums"]["mailout_recipient_status"]
          unsubscribe_token: string
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mailout_recipient"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      mailout_record_sent: {
        Args: {
          p_body: string
          p_provider_message_id: string
          p_recipient_id: string
          p_rfc_message_id: string
          p_subject?: string
        }
        Returns: {
          address: string | null
          address_kind:
            | Database["public"]["Enums"]["mailout_address_kind"]
            | null
          attempts: number
          audience_subscription_id: string | null
          basis_kind: Database["public"]["Enums"]["mail_basis_kind"] | null
          claimed_at: string | null
          consent_event_id: string | null
          conversation_event_id: string | null
          conversation_id: string | null
          created_at: string
          display_name: string | null
          id: string
          last_error: string | null
          mail_domain_id: string | null
          mailout_id: string
          next_attempt_at: string | null
          person_id: string | null
          provider_message_id: string | null
          rfc_message_id: string | null
          sent_at: string | null
          skip_reason: Database["public"]["Enums"]["mailout_skip_reason"] | null
          status: Database["public"]["Enums"]["mailout_recipient_status"]
          unsubscribe_token: string
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mailout_recipient"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      mailout_resubscribe: { Args: { p_token: string }; Returns: undefined }
      mailout_send_context: {
        Args: { p_recipient_ids: string[] }
        Returns: {
          address_kind: Database["public"]["Enums"]["mailout_address_kind"]
          audience_name: string
          audience_subscription_id: string
          basis_kind: Database["public"]["Enums"]["mail_basis_kind"]
          city: string
          company_city: string
          company_name: string
          company_phone: string
          company_signature: string
          company_website: string
          contact_first_name: string
          contact_name: string
          mailout_id: string
          mailout_kind: Database["public"]["Enums"]["mailout_kind"]
          organization_name: string
          performance_start_at: string
          performance_timezone: string
          performed_at: string
          privacy_url: string
          project_name: string
          recipient_id: string
          subscribed_at: string
          subscriber_language: string
          subscriber_name: string
          venue_city: string
          venue_name: string
        }[]
      }
      mailout_template: {
        Args: { p_mailout_ids: string[] }
        Returns: {
          company_name: string
          design_html: string
          image_alt: string
          image_link_url: string
          image_url: string
          logo_url: string
          mailout_id: string
        }[]
      }
      mailout_test_authorize: { Args: { p_id: string }; Returns: string }
      mailout_unsubscribe: { Args: { p_token: string }; Returns: undefined }
      mailout_unsubscribe_everything: {
        Args: { p_token: string }
        Returns: undefined
      }
      mailout_unsubscribe_info: {
        Args: { p_token: string }
        Returns: {
          audience_name: string
          company_name: string
          language: string
          suppressed: boolean
          unsubscribed: boolean
        }[]
      }
      maps_take: {
        Args: { p_kind: string; p_user_id: string; p_workspace_id: string }
        Returns: boolean
      }
      mark_conversation_read: {
        Args: { p_conversation_id: string }
        Returns: string
      }
      mark_help_seen: { Args: { p_key: string }; Returns: Json }
      mark_roadsheet_late_seen: {
        Args: { p_notice_id: string }
        Returns: undefined
      }
      mark_thread_read: { Args: { p_thread_id: string }; Returns: string }
      merge_workspace_organization: {
        Args: {
          p_drop_organization_id: string
          p_keep_organization_id: string
          p_workspace_id: string
        }
        Returns: Json
      }
      merge_workspace_person: {
        Args: {
          p_drop_person_id: string
          p_fields?: Json
          p_invitation_id?: string
          p_keep_person_id: string
          p_workspace_id: string
        }
        Returns: Json
      }
      money_access_any: { Args: never; Returns: boolean }
      my_mail_signature: {
        Args: { p_workspace_id: string }
        Returns: {
          company_name: string
          company_phone: string
          company_signature: string
          company_website: string
          full_name: string
          signature: string
          title: string
        }[]
      }
      next_invoice_number: {
        Args: {
          p_doc_type: string
          p_fiscal_identity_id: string
          p_workspace_id: string
          p_year: number
        }
        Returns: string
      }
      pick_company_place: {
        Args: {
          p_address?: string
          p_at?: string
          p_city?: string
          p_day: string
          p_lat?: number
          p_lng?: number
          p_name?: string
          p_note?: string
          p_performance_id?: string
          p_place_provider?: string
          p_place_ref?: string
          p_route_from?: string
          p_route_to?: string
          p_stage_id?: string
          p_venue_id?: string
          p_visit_at: string
          p_workspace_id: string
        }
        Returns: Json
      }
      pin_message: {
        Args: { p_message_id: string; p_pinned: boolean }
        Returns: {
          author_id: string | null
          body: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          late_notice_id: string | null
          performance_id: string | null
          pinned_at: string | null
          pinned_by: string | null
          system: string | null
          thread_id: string
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "message"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      place_note: {
        Args: { p_note_id: string; p_on_day: string }
        Returns: {
          author_id: string
          body: string
          created_at: string
          date_id: string | null
          deleted_at: string | null
          id: string
          import_id: string | null
          line_id: string | null
          on_day: string | null
          performance_id: string | null
          person_id: string | null
          project_id: string | null
          updated_at: string
          visibility: Database["public"]["Enums"]["note_visibility"]
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "note"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      post_message: {
        Args: {
          p_anchor_id: string
          p_anchor_kind: string
          p_body: string
          p_facet_id?: string
          p_performance_id?: string
        }
        Returns: {
          author_id: string | null
          body: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          late_notice_id: string | null
          performance_id: string | null
          pinned_at: string | null
          pinned_by: string | null
          system: string | null
          thread_id: string
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "message"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      preview_organization_merge: {
        Args: {
          p_drop_organization_id: string
          p_keep_organization_id: string
          p_workspace_id: string
        }
        Returns: Json
      }
      preview_person_merge: {
        Args: {
          p_drop_person_id: string
          p_keep_person_id: string
          p_workspace_id: string
        }
        Returns: Json
      }
      preview_workspace_invitation: {
        Args: { p_token: string }
        Returns: {
          bolo_access_last_day: string
          bolo_id: string
          bolo_label: string
          bolo_preset: string
          email: string
          expires_at: string
          landing_performance_id: string
          landing_performed_at: string
          project_id: string
          project_name: string
          project_role_code: string
          role: Database["public"]["Enums"]["membership_role"]
          workspace_id: string
          workspace_name: string
          workspace_slug: string
          workspace_trade: string
        }[]
      }
      project_editors: { Args: { p_project_id: string }; Returns: Json }
      propose_directory_change: {
        Args: {
          p_directory_id?: string
          p_kind: string
          p_payload: Json
          p_source_note: string
          p_workspace_id: string
        }
        Returns: {
          applied_at: string | null
          applied_directory_id: string | null
          created_at: string
          directory_id: string | null
          id: string
          kind: string
          payload: Json
          proposer_user_id: string | null
          proposer_workspace_id: string
          source_note: string
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "venue_directory_proposal"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      publish_project_rider_version: {
        Args: {
          p_change_note?: string
          p_file_url?: string
          p_project_id: string
          p_summary?: string
          p_title: string
        }
        Returns: {
          change_note: string | null
          created_at: string
          created_by: string | null
          file_url: string | null
          id: string
          project_id: string
          summary: string | null
          title: string
          version: number
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "project_rider_version"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      queue_mailout: {
        Args: { p_id: string }
        Returns: {
          audience_id: string | null
          audience_mail_domain_id: string | null
          body: string | null
          created_at: string
          created_by: string | null
          design: Json | null
          design_html: string | null
          finished_at: string | null
          from_address: string | null
          from_local_part: string
          from_name: string | null
          id: string
          image_alt: string | null
          image_link_url: string | null
          image_url: string | null
          kind: Database["public"]["Enums"]["mailout_kind"]
          language: string
          line_id: string | null
          mail_domain_id: string | null
          performance_id: string | null
          project_id: string | null
          queued_at: string | null
          queued_by: string | null
          reply_to_address: string | null
          reply_to_mail_account_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["mailout_status"]
          status_reason: string | null
          subject: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mailout"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      read_public_date_poll: { Args: { p_token: string }; Returns: Json }
      record_conversation_event: {
        Args: {
          p_body?: string
          p_conversation_id: string
          p_direction?: Database["public"]["Enums"]["conversation_event_direction"]
          p_external_ref?: string
          p_kind: Database["public"]["Enums"]["conversation_event_kind"]
          p_metadata?: Json
          p_occurred_at?: string
          p_original_url?: string
          p_participants?: Json
          p_provenance?: Json
          p_source?: Database["public"]["Enums"]["conversation_event_source"]
        }
        Returns: {
          body: string | null
          channel_message_id: string | null
          conversation_id: string
          created_by: string | null
          direction:
            | Database["public"]["Enums"]["conversation_event_direction"]
            | null
          external_ref: string | null
          id: string
          kind: Database["public"]["Enums"]["conversation_event_kind"]
          metadata: Json
          occurred_at: string
          original_url: string | null
          participants: Json
          provenance: Json
          recorded_at: string
          source: Database["public"]["Enums"]["conversation_event_source"]
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "conversation_event"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_performance_rider_event: {
        Args: { p_kind: string; p_note?: string; p_performance_id: string }
        Returns: {
          created_at: string
          created_by: string | null
          id: string
          kind: string
          note: string | null
          performance_id: string
          rider_version_id: string | null
          version_number: number | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "performance_rider_event"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_roadsheet_late_move: {
        Args: { p_from: string; p_notice_id: string; p_to: string }
        Returns: undefined
      }
      regenerate_audience_form_key: {
        Args: { p_id: string }
        Returns: {
          created_at: string
          created_by: string | null
          current_text_version: number | null
          default_language: string
          description: string | null
          form_key: string
          id: string
          languages: string[]
          name: string
          status: Database["public"]["Enums"]["audience_status"]
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "audience"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      remove_cast_member: {
        Args: { p_cast_member_id: string }
        Returns: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          joined_at: string | null
          left_at: string | null
          notes: string | null
          person_id: string
          project_id: string
          role: string
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "cast_member"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      remove_mail_domain: { Args: { p_id: string }; Returns: undefined }
      remove_mail_suppression: {
        Args: { p_address: string; p_workspace_id: string }
        Returns: undefined
      }
      remove_travel_stop: { Args: { p_stop_id: string }; Returns: undefined }
      remove_travel_ticket: {
        Args: { p_ticket_id: string }
        Returns: {
          file_url: string
          still_used: boolean
        }[]
      }
      reorder_schedule_slots: {
        Args: {
          p_slot_ids: string[]
          p_target_id: string
          p_target_table: string
        }
        Returns: {
          address: string | null
          at: string
          created_at: string
          created_by: string | null
          date_id: string | null
          ends_at: string | null
          id: string
          kind: string | null
          label: string | null
          notes: string | null
          performance_id: string | null
          place_id: string | null
          project_id: string
          sort: number
          updated_at: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "schedule_slot"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      reorder_travel_stages: {
        Args: { p_date_id: string; p_stage_ids: string[] }
        Returns: {
          arrive_at: string | null
          arrive_tz: string | null
          created_at: string
          created_by: string | null
          date_id: string
          depart_at: string | null
          depart_tz: string | null
          driver_name: string | null
          driver_person_id: string | null
          from_city: string | null
          from_country: string | null
          from_place: string | null
          from_venue_id: string | null
          id: string
          mode: Database["public"]["Enums"]["transport_mode"]
          notes: string | null
          position: number
          project_id: string
          reference: string | null
          to_city: string | null
          to_country: string | null
          to_place: string | null
          to_venue_id: string | null
          updated_at: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "travel_stage"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      replace_schedule_slots: {
        Args: { p_slots: Json; p_target_id: string; p_target_table: string }
        Returns: {
          address: string | null
          at: string
          created_at: string
          created_by: string | null
          date_id: string | null
          ends_at: string | null
          id: string
          kind: string | null
          label: string | null
          notes: string | null
          performance_id: string | null
          place_id: string | null
          project_id: string
          sort: number
          updated_at: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "schedule_slot"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      replace_schedule_slots_for_user: {
        Args: {
          p_slots: Json
          p_target_id: string
          p_target_table: string
          p_user_id: string
        }
        Returns: {
          address: string | null
          at: string
          created_at: string
          created_by: string | null
          date_id: string | null
          ends_at: string | null
          id: string
          kind: string | null
          label: string | null
          notes: string | null
          performance_id: string | null
          place_id: string | null
          project_id: string
          sort: number
          updated_at: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "schedule_slot"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      report_late: {
        Args: { p_minutes?: number; p_note?: string; p_performance_id: string }
        Returns: Json
      }
      report_roadsheet_late: {
        Args: { p_minutes?: number; p_note?: string; p_token: string }
        Returns: Json
      }
      request_my_calendar_sync: {
        Args: { p_connection_id: string }
        Returns: undefined
      }
      request_workspace_alias: {
        Args: { p_alias: string; p_workspace_id: string }
        Returns: {
          alias: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          requested_by: string
          status: string
          workspace_id: string
          workspace_name: string
        }
        SetofOptions: {
          from: "*"
          to: "workspace_alias_request"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reset_help_seen: { Args: never; Returns: Json }
      resolve_merged_persons: {
        Args: { p_person_ids: string[] }
        Returns: {
          merged_into: string
          person_id: string
        }[]
      }
      retire_fiscal_identity: {
        Args: { p_fiscal_identity_id: string }
        Returns: undefined
      }
      review_workspace_alias: {
        Args: { p_approve: boolean; p_request_id: string }
        Returns: {
          alias: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          requested_by: string
          status: string
          workspace_id: string
          workspace_name: string
        }
        SetofOptions: {
          from: "*"
          to: "workspace_alias_request"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      revoke_calendar_share: {
        Args: { p_share_id: string }
        Returns: undefined
      }
      revoke_date_poll_link: { Args: { p_poll_id: string }; Returns: undefined }
      revoke_membership: {
        Args: { p_membership_id: string }
        Returns: undefined
      }
      revoke_my_availability_share: { Args: never; Returns: undefined }
      revoke_my_calendar_feed: { Args: never; Returns: undefined }
      revoke_project_public_share: {
        Args: { p_project_id: string }
        Returns: undefined
      }
      revoke_roadsheet_share: {
        Args: { p_share_id: string }
        Returns: undefined
      }
      revoke_workspace_invitation: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      revoke_workspace_member: {
        Args: { p_membership_id: string }
        Returns: undefined
      }
      roadsheet_late_move_plan: { Args: { p_notice_id: string }; Returns: Json }
      roadsheet_late_notices: { Args: never; Returns: Json }
      rotate_date_poll_link: {
        Args: { p_poll_id: string; p_ttl_days?: number }
        Returns: Json
      }
      said_yes: {
        Args: {
          p_city: string
          p_conversation_id: string
          p_days?: string[]
          p_fee_amount?: number
          p_status: Database["public"]["Enums"]["performance_status"]
          p_venue_name: string
        }
        Returns: Json
      }
      set_acquaintance: {
        Args: {
          p_known: boolean
          p_person_id: string
          p_shared?: boolean
          p_workspace_id: string
        }
        Returns: {
          created_at: string
          person_id: string
          shared: boolean
          updated_at: string
          user_id: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "person_acquaintance"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      set_aside_desk_item: {
        Args: { p_key: string; p_until: string }
        Returns: Json
      }
      set_audience_consent_text: {
        Args: { p_audience_id: string; p_texts: Json }
        Returns: {
          created_at: string
          created_by: string | null
          current_text_version: number | null
          default_language: string
          description: string | null
          form_key: string
          id: string
          languages: string[]
          name: string
          status: Database["public"]["Enums"]["audience_status"]
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "audience"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_audience_status: {
        Args: {
          p_id: string
          p_status: Database["public"]["Enums"]["audience_status"]
        }
        Returns: {
          created_at: string
          created_by: string | null
          current_text_version: number | null
          default_language: string
          description: string | null
          form_key: string
          id: string
          languages: string[]
          name: string
          status: Database["public"]["Enums"]["audience_status"]
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "audience"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_bolo_card_display_prefs: {
        Args: { p_bolo_id: string; p_prefs: Json }
        Returns: Json
      }
      set_commitment_person: {
        Args: {
          p_person_id: string
          p_state: Database["public"]["Enums"]["commitment_state"]
          p_target_id: string
          p_target_table: string
        }
        Returns: {
          created_at: string
          date_id: string | null
          id: string
          performance_id: string | null
          person_id: string
          project_id: string
          set_by: string | null
          state: Database["public"]["Enums"]["commitment_state"]
          updated_at: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "commitment_person"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      set_conversation_contact: {
        Args: {
          p_conversation_id: string
          p_is_primary?: boolean
          p_person_id: string
          p_role?: string
          p_since?: string
        }
        Returns: {
          conversation_id: string
          created_at: string
          created_by: string | null
          id: string
          is_primary: boolean
          person_id: string
          role: string | null
          since: string | null
          until: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "conversation_contact"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_conversation_tags: {
        Args: { p_conversation_id: string; p_tag_ids: string[] }
        Returns: string[]
      }
      set_expense_reimbursed: {
        Args: { p_expense_id: string; p_on?: string; p_reimbursed: boolean }
        Returns: {
          amount: number
          bolo_id: string | null
          category: Database["public"]["Enums"]["expense_category"]
          counterparty: string | null
          created_at: string
          created_by: string | null
          currency: string
          custom_fields: Json
          deleted_at: string | null
          description: string
          id: string
          incurred_on: string
          line_id: string | null
          notes: string | null
          paid_by_person_id: string | null
          paid_by_user_id: string | null
          project_id: string | null
          receipt_url: string | null
          reimbursed: boolean
          reimbursed_on: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "expense"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_invitation_audience: {
        Args: { p_audience_id: string; p_mailout_id: string }
        Returns: {
          audience_id: string | null
          audience_mail_domain_id: string | null
          body: string | null
          created_at: string
          created_by: string | null
          design: Json | null
          design_html: string | null
          finished_at: string | null
          from_address: string | null
          from_local_part: string
          from_name: string | null
          id: string
          image_alt: string | null
          image_link_url: string | null
          image_url: string | null
          kind: Database["public"]["Enums"]["mailout_kind"]
          language: string
          line_id: string | null
          mail_domain_id: string | null
          performance_id: string | null
          project_id: string | null
          queued_at: string | null
          queued_by: string | null
          reply_to_address: string | null
          reply_to_mail_account_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["mailout_status"]
          status_reason: string | null
          subject: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mailout"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_invoice_tax_lines: {
        Args: { p_invoice_id: string; p_tax_lines: Json }
        Returns: {
          country: string | null
          created_at: string
          created_by: string | null
          currency: string
          custom_fields: Json
          deleted_at: string | null
          doc_type: string
          due_on: string | null
          expected_on: string | null
          id: string
          issued_on: string
          issuer_fiscal_identity_id: string | null
          issuer_snapshot: Json | null
          notes: string | null
          number: string | null
          operation_date: string | null
          payer_fiscal_identity_id: string | null
          payer_organization_id: string | null
          payer_snapshot: Json | null
          payment_condition: string | null
          project_id: string | null
          rectification_code: string | null
          rectification_mode: string | null
          rectification_reason: string | null
          rectification_subject: string | null
          rectifies_invoice_id: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          subtotal: number
          total: number
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "invoice"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_mail_basis: {
        Args: {
          p_address: string
          p_evidence_event_id?: string
          p_kind: Database["public"]["Enums"]["mail_basis_kind"]
          p_note?: string
          p_workspace_id: string
        }
        Returns: {
          address: string
          evidence_event_id: string | null
          kind: Database["public"]["Enums"]["mail_basis_kind"]
          note: string | null
          recorded_at: string
          recorded_by: string | null
          updated_at: string
          withdrawn_at: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mail_basis"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_mail_domain_sender: {
        Args: { p_from_local_part: string; p_from_name?: string; p_id: string }
        Returns: {
          checked_at: string | null
          configuration_set: string | null
          created_at: string
          created_by: string | null
          dkim_status: string
          dmarc_record: string | null
          dns_records: Json
          domain: string
          from_local_part: string
          from_name: string | null
          id: string
          last_error: string | null
          mail_from_status: string
          mail_from_subdomain: string
          provider: Database["public"]["Enums"]["mail_sending_provider"]
          purpose: Database["public"]["Enums"]["mail_domain_purpose"]
          tenant_name: string | null
          updated_at: string
          verified_at: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mail_domain"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_mail_signature: {
        Args: { p_account_id: string; p_signature: string }
        Returns: undefined
      }
      set_mailout_design: {
        Args: {
          p_body: string
          p_design: Json
          p_design_html: string
          p_id: string
        }
        Returns: {
          audience_id: string | null
          audience_mail_domain_id: string | null
          body: string | null
          created_at: string
          created_by: string | null
          design: Json | null
          design_html: string | null
          finished_at: string | null
          from_address: string | null
          from_local_part: string
          from_name: string | null
          id: string
          image_alt: string | null
          image_link_url: string | null
          image_url: string | null
          kind: Database["public"]["Enums"]["mailout_kind"]
          language: string
          line_id: string | null
          mail_domain_id: string | null
          performance_id: string | null
          project_id: string | null
          queued_at: string | null
          queued_by: string | null
          reply_to_address: string | null
          reply_to_mail_account_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["mailout_status"]
          status_reason: string | null
          subject: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mailout"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_mailout_image: {
        Args: {
          p_id: string
          p_image_alt?: string
          p_image_link_url?: string
          p_image_url: string
        }
        Returns: {
          audience_id: string | null
          audience_mail_domain_id: string | null
          body: string | null
          created_at: string
          created_by: string | null
          design: Json | null
          design_html: string | null
          finished_at: string | null
          from_address: string | null
          from_local_part: string
          from_name: string | null
          id: string
          image_alt: string | null
          image_link_url: string | null
          image_url: string | null
          kind: Database["public"]["Enums"]["mailout_kind"]
          language: string
          line_id: string | null
          mail_domain_id: string | null
          performance_id: string | null
          project_id: string | null
          queued_at: string | null
          queued_by: string | null
          reply_to_address: string | null
          reply_to_mail_account_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["mailout_status"]
          status_reason: string | null
          subject: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mailout"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_mailout_recipients: {
        Args: { p_conversation_ids: string[]; p_id: string }
        Returns: {
          address: string | null
          address_kind:
            | Database["public"]["Enums"]["mailout_address_kind"]
            | null
          attempts: number
          audience_subscription_id: string | null
          basis_kind: Database["public"]["Enums"]["mail_basis_kind"] | null
          claimed_at: string | null
          consent_event_id: string | null
          conversation_event_id: string | null
          conversation_id: string | null
          created_at: string
          display_name: string | null
          id: string
          last_error: string | null
          mail_domain_id: string | null
          mailout_id: string
          next_attempt_at: string | null
          person_id: string | null
          provider_message_id: string | null
          rfc_message_id: string | null
          sent_at: string | null
          skip_reason: Database["public"]["Enums"]["mailout_skip_reason"] | null
          status: Database["public"]["Enums"]["mailout_recipient_status"]
          unsubscribe_token: string
          updated_at: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "mailout_recipient"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      set_membership_expiry: {
        Args: { p_expires_at: string; p_membership_id: string }
        Returns: undefined
      }
      set_membership_facet: {
        Args: {
          p_facet_id: string
          p_membership_id: string
          p_verb?: Database["public"]["Enums"]["access_verb"]
        }
        Returns: undefined
      }
      set_my_calendar_scope: {
        Args: { p_scope: string; p_workspace_id: string }
        Returns: undefined
      }
      set_my_mail_signature: {
        Args: { p_signature: string; p_workspace_id: string }
        Returns: undefined
      }
      set_my_planner_view: {
        Args: { p_view: string; p_workspace_id: string }
        Returns: undefined
      }
      set_my_view_scope: {
        Args: { p_scope: string; p_workspace_id: string }
        Returns: undefined
      }
      set_organization_fiscal_identity: {
        Args: { p_fiscal: Json; p_organization_id: string }
        Returns: {
          account_id: string | null
          address_line_1: string | null
          address_line_2: string | null
          archived: boolean
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          default_irpf_pct: number | null
          default_vat_pct: number | null
          deleted_at: string | null
          dir3_accounting_office: string | null
          dir3_managing_body: string | null
          dir3_processing_unit: string | null
          iban: string | null
          id: string
          kind: string
          label: string
          legal_name: string
          peppol_endpoint: string | null
          postal_code: string | null
          region: string | null
          siren: string | null
          swift_bic: string | null
          tax_id: string | null
          updated_at: string
          workspace_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "fiscal_identity"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_performance_preparation: {
        Args: { p_estado: string; p_performance_id: string; p_thing: string }
        Returns: Json
      }
      set_project_editor: {
        Args: { p_preset: string; p_project_id: string; p_user_id: string }
        Returns: string
      }
      set_roadsheet_share_expiry: {
        Args: { p_last_day: string; p_share_id: string }
        Returns: {
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          performance_id: string
          person_id: string | null
          revoked_at: string | null
          role: string
          token: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "roadsheet_share"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_travel_stop_note: {
        Args: { p_note: string; p_stop_id: string }
        Returns: {
          added_by: string | null
          address: string | null
          at: string | null
          created_at: string
          created_by: string | null
          date_id: string | null
          day: string | null
          id: string
          lat: number | null
          lng: number | null
          name: string | null
          note: string | null
          performance_id: string | null
          place_provider: string | null
          place_ref: string | null
          project_id: string | null
          stage_id: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "travel_stop"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_workspace_card_display_prefs: {
        Args: { p_prefs: Json; p_workspace_id: string }
        Returns: Json
      }
      set_workspace_person_face: {
        Args: {
          p_face_url: string
          p_person_id: string
          p_workspace_id: string
        }
        Returns: {
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          email: string | null
          face_url: string | null
          first_name: string | null
          full_name: string
          import_id: string | null
          languages: string[]
          last_name: string | null
          notes: string | null
          organization_id: string | null
          person_id: string
          phone: string | null
          previous_slugs: string[]
          profile_shared_at: string | null
          profile_shared_fields: string[]
          profile_sync_enabled: boolean
          slug: string
          title: string | null
          updated_at: string
          website: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "workspace_person"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_workspace_person_organization: {
        Args: {
          p_organization_id: string
          p_person_id: string
          p_workspace_id: string
        }
        Returns: {
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          email: string | null
          face_url: string | null
          first_name: string | null
          full_name: string
          import_id: string | null
          languages: string[]
          last_name: string | null
          notes: string | null
          organization_id: string | null
          person_id: string
          phone: string | null
          previous_slugs: string[]
          profile_shared_at: string | null
          profile_shared_fields: string[]
          profile_sync_enabled: boolean
          slug: string
          title: string | null
          updated_at: string
          website: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "workspace_person"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      share_my_profile_with_workspace: {
        Args: { p_fields?: string[]; p_workspace_id: string }
        Returns: {
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          email: string | null
          face_url: string | null
          first_name: string | null
          full_name: string
          import_id: string | null
          languages: string[]
          last_name: string | null
          notes: string | null
          organization_id: string | null
          person_id: string
          phone: string | null
          previous_slugs: string[]
          profile_shared_at: string | null
          profile_shared_fields: string[]
          profile_sync_enabled: boolean
          slug: string
          title: string | null
          updated_at: string
          website: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "workspace_person"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      slugify: { Args: { input: string }; Returns: string }
      stop_sharing_my_profile_with_workspace: {
        Args: { p_workspace_id: string }
        Returns: undefined
      }
      suppress_mail_address: {
        Args: { p_address: string; p_workspace_id: string }
        Returns: undefined
      }
      sync_one_invoice_payment_status: {
        Args: { p_invoice_id: string }
        Returns: undefined
      }
      thread_audience: {
        Args: {
          p_anchor_id: string
          p_anchor_kind: string
          p_facet_id?: string
        }
        Returns: Json
      }
      thread_feed: {
        Args: {
          p_limit?: number
          p_project_ids?: string[]
          p_workspace_ids?: string[]
        }
        Returns: Json
      }
      touch_line_visit: { Args: { p_line_id: string }; Returns: undefined }
      travel_stage_venue: {
        Args: { p_venue_id: string; p_workspace_id: string }
        Returns: string
      }
      travel_stage_zone: { Args: { p_tz: string }; Returns: string }
      travel_ticket_role: { Args: { p_stage_id: string }; Returns: string }
      trip_departure: {
        Args: {
          p_at: string
          p_date_id: string
          p_eta?: string
          p_real?: boolean
        }
        Returns: Json
      }
      trip_departure_clear: {
        Args: { p_date_id: string; p_real?: boolean }
        Returns: Json
      }
      trip_departure_rights: { Args: { p_date_id: string }; Returns: Json }
      trip_departure_undo: { Args: { p_date_id: string }; Returns: Json }
      trips_for_performance: {
        Args: { p_performance_id: string }
        Returns: Json
      }
      undo_contact_import: { Args: { p_import_id: string }; Returns: Json }
      undo_organization_merge: { Args: { p_merge_id: string }; Returns: Json }
      undo_person_merge: { Args: { p_merge_id: string }; Returns: Json }
      unsubscribe_audience_subscription: {
        Args: { p_id: string }
        Returns: undefined
      }
      update_audience: {
        Args: {
          p_default_language: string
          p_description: string
          p_id: string
          p_languages: string[]
          p_name: string
        }
        Returns: {
          created_at: string
          created_by: string | null
          current_text_version: number | null
          default_language: string
          description: string | null
          form_key: string
          id: string
          languages: string[]
          name: string
          status: Database["public"]["Enums"]["audience_status"]
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "audience"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_bolo_contract: {
        Args: { p_bolo_id: string; p_sent_at: string; p_signed_at: string }
        Returns: {
          contract_sent_at: string
          contract_signed_at: string
          id: string
        }[]
      }
      update_bolo_fee: {
        Args: {
          p_bolo_id: string
          p_fee_amount: number
          p_fee_currency?: string
        }
        Returns: {
          fee_amount: number
          fee_currency: string
          id: string
        }[]
      }
      update_bolo_status: {
        Args: {
          p_bolo_id: string
          p_status: Database["public"]["Enums"]["performance_status"]
        }
        Returns: {
          id: string
          status: Database["public"]["Enums"]["performance_status"]
        }[]
      }
      update_invoice: {
        Args: { p_invoice_id: string; p_patch: Json }
        Returns: {
          country: string | null
          created_at: string
          created_by: string | null
          currency: string
          custom_fields: Json
          deleted_at: string | null
          doc_type: string
          due_on: string | null
          expected_on: string | null
          id: string
          issued_on: string
          issuer_fiscal_identity_id: string | null
          issuer_snapshot: Json | null
          notes: string | null
          number: string | null
          operation_date: string | null
          payer_fiscal_identity_id: string | null
          payer_organization_id: string | null
          payer_snapshot: Json | null
          payment_condition: string | null
          project_id: string | null
          rectification_code: string | null
          rectification_mode: string | null
          rectification_reason: string | null
          rectification_subject: string | null
          rectifies_invoice_id: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          subtotal: number
          total: number
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "invoice"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_mailout: {
        Args: {
          p_body: string
          p_from_local_part?: string
          p_from_name?: string
          p_id: string
          p_language?: string
          p_mail_domain_id?: string
          p_reply_to_mail_account_id?: string
          p_subject: string
        }
        Returns: {
          audience_id: string | null
          audience_mail_domain_id: string | null
          body: string | null
          created_at: string
          created_by: string | null
          design: Json | null
          design_html: string | null
          finished_at: string | null
          from_address: string | null
          from_local_part: string
          from_name: string | null
          id: string
          image_alt: string | null
          image_link_url: string | null
          image_url: string | null
          kind: Database["public"]["Enums"]["mailout_kind"]
          language: string
          line_id: string | null
          mail_domain_id: string | null
          performance_id: string | null
          project_id: string | null
          queued_at: string | null
          queued_by: string | null
          reply_to_address: string | null
          reply_to_mail_account_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["mailout_status"]
          status_reason: string | null
          subject: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mailout"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_my_availability_share: {
        Args: { p_show_city: boolean }
        Returns: {
          created_at: string
          expires_at: string
          id: string
          revoked_at: string | null
          show_city: boolean
          token: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "user_availability_share"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_my_calendar_connection: {
        Args: {
          p_alarm_mode?: string
          p_busy_calendar_ids?: Json
          p_connection_id: string
        }
        Returns: undefined
      }
      update_my_calendar_feed: {
        Args: { p_alarm_mode: string }
        Returns: {
          alarm_mode: string
          created_at: string
          expires_at: string
          id: string
          revoked_at: string | null
          token: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "user_calendar_feed"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_project: {
        Args: { p_patch: Json; p_project_id: string }
        Returns: {
          accent: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          description: string | null
          ends_on: string | null
          id: string
          initials: string | null
          name: string
          notes: string | null
          outdoor: boolean
          previous_slugs: string[]
          slug: string
          starts_on: string | null
          status: Database["public"]["Enums"]["project_status"]
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "project"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_schedule_slot: {
        Args: {
          p_at: string
          p_ends_at?: string
          p_kind?: string
          p_label?: string
          p_notes?: string
          p_slot_id: string
        }
        Returns: {
          address: string | null
          at: string
          created_at: string
          created_by: string | null
          date_id: string | null
          ends_at: string | null
          id: string
          kind: string | null
          label: string | null
          notes: string | null
          performance_id: string | null
          place_id: string | null
          project_id: string
          sort: number
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "schedule_slot"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_travel_stage: {
        Args: {
          p_arrive_at?: string
          p_arrive_tz?: string
          p_depart_at?: string
          p_depart_tz?: string
          p_driver_name?: string
          p_driver_person_id?: string
          p_from_city?: string
          p_from_country?: string
          p_from_place?: string
          p_from_venue_id?: string
          p_mode: Database["public"]["Enums"]["transport_mode"]
          p_notes?: string
          p_reference?: string
          p_stage_id: string
          p_to_city?: string
          p_to_country?: string
          p_to_place?: string
          p_to_venue_id?: string
        }
        Returns: {
          arrive_at: string | null
          arrive_tz: string | null
          created_at: string
          created_by: string | null
          date_id: string
          depart_at: string | null
          depart_tz: string | null
          driver_name: string | null
          driver_person_id: string | null
          from_city: string | null
          from_country: string | null
          from_place: string | null
          from_venue_id: string | null
          id: string
          mode: Database["public"]["Enums"]["transport_mode"]
          notes: string | null
          position: number
          project_id: string
          reference: string | null
          to_city: string | null
          to_country: string | null
          to_place: string | null
          to_venue_id: string | null
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "travel_stage"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_workspace: {
        Args: { p_patch: Json; p_workspace_id: string }
        Returns: {
          accent: string | null
          account_id: string
          alias: string | null
          card_display_prefs: Json | null
          city: string | null
          country: string | null
          created_at: string
          custom_fields: Json
          deleted_at: string | null
          description: string | null
          domain: Database["public"]["Enums"]["workspace_domain"] | null
          fiscal_identity_id: string | null
          id: string
          invitation_daily_cap: number
          invitation_reviewed_at: string | null
          invitation_reviewed_by: string | null
          kind: Database["public"]["Enums"]["workspace_kind"]
          lenses_off: string[]
          logo_url: string | null
          mail_signature: string | null
          mailout_daily_cap: number
          mailout_reviewed_at: string | null
          mailout_reviewed_by: string | null
          mailout_simulator_only: boolean
          mark_url: string | null
          name: string
          new_conversations_private: boolean
          phone: string | null
          previous_slugs: string[]
          privacy_url: string | null
          season_start_month: number
          settings: Json
          slug: string
          timezone: string
          trade: string
          updated_at: string
          website: string | null
        }
        SetofOptions: {
          from: "*"
          to: "workspace"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_workspace_member_role: {
        Args: {
          p_membership_id: string
          p_role: Database["public"]["Enums"]["membership_role"]
        }
        Returns: undefined
      }
      update_workspace_organization: {
        Args: {
          p_city?: string
          p_email?: string
          p_kind?: string
          p_name: string
          p_organization_id: string
        }
        Returns: {
          address: string | null
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          email: string | null
          fiscal_identity_id: string | null
          id: string
          import_id: string | null
          kind: string
          name: string
          notes: string | null
          phone: string | null
          previous_slugs: string[]
          slug: string
          updated_at: string
          website: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "workspace_organization"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_workspace_person: {
        Args: {
          p_email?: string
          p_full_name: string
          p_person_id: string
          p_phone?: string
          p_title?: string
          p_workspace_id: string
        }
        Returns: {
          city: string | null
          country: string | null
          created_at: string
          created_by: string | null
          custom_fields: Json
          deleted_at: string | null
          email: string | null
          face_url: string | null
          first_name: string | null
          full_name: string
          import_id: string | null
          languages: string[]
          last_name: string | null
          notes: string | null
          organization_id: string | null
          person_id: string
          phone: string | null
          previous_slugs: string[]
          profile_shared_at: string | null
          profile_shared_fields: string[]
          profile_sync_enabled: boolean
          slug: string
          title: string | null
          updated_at: string
          website: string | null
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "workspace_person"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      upsert_my_calendar_connection: {
        Args: {
          p_account_email: string
          p_alarm_mode?: string
          p_available_calendars?: Json
          p_calendar_home_url?: string
          p_credentials_ciphertext: string
          p_managed_calendar_id?: string
          p_key_version?: number
          p_principal_url?: string
          p_provider: string
        }
        Returns: string
      }
      upsert_project_public_share: {
        Args: {
          p_contact_email?: string
          p_headline?: string
          p_project_id: string
          p_public_notes?: string
          p_rotate?: boolean
        }
        Returns: {
          contact_email: string | null
          created_at: string
          created_by: string | null
          headline: string | null
          id: string
          project_id: string
          public_notes: string | null
          revoked_at: string | null
          token: string
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "project_public_share"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      uuid_generate_v7: { Args: never; Returns: string }
      vote_date_poll: {
        Args: { p_poll_id: string; p_votes: Json }
        Returns: Json
      }
      vote_directory_proposal: {
        Args: {
          p_note?: string
          p_proposal_id: string
          p_vote: string
          p_workspace_id: string
        }
        Returns: Json
      }
      vote_public_date_poll: {
        Args: { p_token: string; p_voter_name: string; p_votes: Json }
        Returns: Json
      }
      whatsapp_import_context: {
        Args: { p_workspace_id: string }
        Returns: Json
      }
      whatsapp_import_lookup: {
        Args: { p_fingerprints: string[]; p_workspace_id: string }
        Returns: Json
      }
      withdraw_directory_proposal: {
        Args: { p_proposal_id: string }
        Returns: undefined
      }
      withdraw_mail_basis: {
        Args: { p_address: string; p_workspace_id: string }
        Returns: undefined
      }
      withdraw_public_roadsheet_late: {
        Args: { p_token: string }
        Returns: undefined
      }
      withdraw_roadsheet_late: {
        Args: { p_notice_id: string }
        Returns: undefined
      }
      workspace_admin_names: {
        Args: { p_workspace_id: string }
        Returns: string[]
      }
    }
    Enums: {
      access_verb: "view" | "edit"
      account_kind: "personal" | "team"
      account_role: "owner" | "admin"
      asset_direction: "outbound" | "inbound" | "adapted"
      asset_kind:
        | "rider"
        | "stage_plot"
        | "tech_sheet"
        | "bar_plot"
        | "dossier"
        | "roadsheet_snapshot"
        | "photo"
        | "video"
        | "other"
      audience_consent_channel:
        | "form"
        | "embed"
        | "header"
        | "page"
        | "admin"
        | "import"
      audience_consent_event_kind:
        | "requested"
        | "confirmed"
        | "imported"
        | "unsubscribed"
        | "resubscribed"
        | "complained"
      audience_import_status: "review" | "done" | "rejected"
      audience_source: "form" | "embed" | "import" | "manual"
      audience_status: "draft" | "open" | "closed" | "archived"
      audience_subscription_status: "pending" | "confirmed" | "unsubscribed"
      commitment_state: "going" | "not_going"
      container_level: "workspace" | "project" | "line" | "bolo" | "performance"
      conversation_event_direction: "inbound" | "outbound"
      conversation_event_kind: "note" | "call" | "email" | "meeting" | "message"
      conversation_event_source:
        | "manual"
        | "email"
        | "whatsapp"
        | "import"
        | "integration"
      date_kind:
        | "rehearsal"
        | "residency"
        | "travel_day"
        | "press"
        | "other"
        | "day_off"
      date_status: "tentative" | "confirmed" | "cancelled" | "done"
      expense_category:
        | "travel"
        | "fuel"
        | "tolls"
        | "lodging"
        | "per_diem"
        | "meals"
        | "freight"
        | "production"
        | "fees"
        | "other"
      invoice_status: "draft" | "issued" | "paid" | "cancelled"
      line_kind:
        | "tour"
        | "season"
        | "phase"
        | "circuit"
        | "residency"
        | "other"
        | "creation"
        | "campaign"
        | "comms"
        | "misc"
      line_status: "open" | "closed" | "archived"
      mail_account_scope: "personal" | "workspace"
      mail_account_status: "active" | "revoked" | "error"
      mail_basis_kind: "consent" | "relationship" | "generic" | "sector"
      mail_domain_purpose: "outreach" | "audience"
      mail_provider: "google"
      mail_sending_provider: "simulator" | "ses"
      mail_suppression_reason: "unsubscribe" | "bounce" | "complaint" | "manual"
      mailout_address_kind: "contact" | "organization" | "subscriber"
      mailout_event_type:
        | "send"
        | "delivery"
        | "bounce"
        | "complaint"
        | "reject"
        | "delivery_delay"
        | "rendering_failure"
      mailout_kind: "outreach" | "invitation"
      mailout_recipient_status:
        | "pending"
        | "queued"
        | "sending"
        | "sent"
        | "delivered"
        | "bounced"
        | "complained"
        | "skipped"
        | "failed"
      mailout_skip_reason:
        | "suppressed"
        | "no_basis"
        | "no_address"
        | "duplicate"
        | "cancelled"
        | "unavailable"
        | "not_now"
        | "booked"
      mailout_status:
        | "draft"
        | "review"
        | "queued"
        | "sending"
        | "paused"
        | "done"
        | "cancelled"
      membership_role: "owner" | "admin" | "member" | "viewer" | "guest"
      note_visibility: "private" | "workspace"
      payment_method: "transfer" | "card" | "cash" | "other"
      performance_status:
        | "proposed"
        | "hold"
        | "hold_1"
        | "hold_2"
        | "hold_3"
        | "confirmed"
        | "done"
        | "invoiced"
        | "paid"
        | "cancelled"
      project_status: "draft" | "active" | "archived"
      task_origin: "manual" | "protocol" | "ai"
      task_status: "open" | "done"
      transport_mode:
        | "plane"
        | "train"
        | "bus"
        | "car"
        | "taxi"
        | "metro"
        | "walk"
        | "ferry"
        | "other"
      workspace_domain:
        | "theatre"
        | "dance"
        | "circus"
        | "music"
        | "mixed"
        | "other"
      workspace_kind: "personal" | "team"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      access_verb: ["view", "edit"],
      account_kind: ["personal", "team"],
      account_role: ["owner", "admin"],
      asset_direction: ["outbound", "inbound", "adapted"],
      asset_kind: [
        "rider",
        "stage_plot",
        "tech_sheet",
        "bar_plot",
        "dossier",
        "roadsheet_snapshot",
        "photo",
        "video",
        "other",
      ],
      audience_consent_channel: [
        "form",
        "embed",
        "header",
        "page",
        "admin",
        "import",
      ],
      audience_consent_event_kind: [
        "requested",
        "confirmed",
        "imported",
        "unsubscribed",
        "resubscribed",
        "complained",
      ],
      audience_import_status: ["review", "done", "rejected"],
      audience_source: ["form", "embed", "import", "manual"],
      audience_status: ["draft", "open", "closed", "archived"],
      audience_subscription_status: ["pending", "confirmed", "unsubscribed"],
      commitment_state: ["going", "not_going"],
      container_level: ["workspace", "project", "line", "bolo", "performance"],
      conversation_event_direction: ["inbound", "outbound"],
      conversation_event_kind: ["note", "call", "email", "meeting", "message"],
      conversation_event_source: [
        "manual",
        "email",
        "whatsapp",
        "import",
        "integration",
      ],
      date_kind: [
        "rehearsal",
        "residency",
        "travel_day",
        "press",
        "other",
        "day_off",
      ],
      date_status: ["tentative", "confirmed", "cancelled", "done"],
      expense_category: [
        "travel",
        "fuel",
        "tolls",
        "lodging",
        "per_diem",
        "meals",
        "freight",
        "production",
        "fees",
        "other",
      ],
      invoice_status: ["draft", "issued", "paid", "cancelled"],
      line_kind: [
        "tour",
        "season",
        "phase",
        "circuit",
        "residency",
        "other",
        "creation",
        "campaign",
        "comms",
        "misc",
      ],
      line_status: ["open", "closed", "archived"],
      mail_account_scope: ["personal", "workspace"],
      mail_account_status: ["active", "revoked", "error"],
      mail_basis_kind: ["consent", "relationship", "generic", "sector"],
      mail_domain_purpose: ["outreach", "audience"],
      mail_provider: ["google"],
      mail_sending_provider: ["simulator", "ses"],
      mail_suppression_reason: ["unsubscribe", "bounce", "complaint", "manual"],
      mailout_address_kind: ["contact", "organization", "subscriber"],
      mailout_event_type: [
        "send",
        "delivery",
        "bounce",
        "complaint",
        "reject",
        "delivery_delay",
        "rendering_failure",
      ],
      mailout_kind: ["outreach", "invitation"],
      mailout_recipient_status: [
        "pending",
        "queued",
        "sending",
        "sent",
        "delivered",
        "bounced",
        "complained",
        "skipped",
        "failed",
      ],
      mailout_skip_reason: [
        "suppressed",
        "no_basis",
        "no_address",
        "duplicate",
        "cancelled",
        "unavailable",
        "not_now",
        "booked",
      ],
      mailout_status: [
        "draft",
        "review",
        "queued",
        "sending",
        "paused",
        "done",
        "cancelled",
      ],
      membership_role: ["owner", "admin", "member", "viewer", "guest"],
      note_visibility: ["private", "workspace"],
      payment_method: ["transfer", "card", "cash", "other"],
      performance_status: [
        "proposed",
        "hold",
        "hold_1",
        "hold_2",
        "hold_3",
        "confirmed",
        "done",
        "invoiced",
        "paid",
        "cancelled",
      ],
      project_status: ["draft", "active", "archived"],
      task_origin: ["manual", "protocol", "ai"],
      task_status: ["open", "done"],
      transport_mode: [
        "plane",
        "train",
        "bus",
        "car",
        "taxi",
        "metro",
        "walk",
        "ferry",
        "other",
      ],
      workspace_domain: [
        "theatre",
        "dance",
        "circus",
        "music",
        "mixed",
        "other",
      ],
      workspace_kind: ["personal", "team"],
    },
  },
} as const

