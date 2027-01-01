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
    PostgrestVersion: "14.18"
  }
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
      bible_days: {
        Row: {
          day: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          day: string
          user_id?: string
        }
        Update: {
          day?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bible_days_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      bible_marks: {
        Row: {
          book: string
          chapter: number
          color: string | null
          saved_at: string | null
          user_id: string
          verse: number
        }
        ComputedFields: never
        Insert: {
          book: string
          chapter: number
          color?: string | null
          saved_at?: string | null
          user_id?: string
          verse: number
        }
        Update: {
          book?: string
          chapter?: number
          color?: string | null
          saved_at?: string | null
          user_id?: string
          verse?: number
        }
        Relationships: [
          {
            foreignKeyName: "bible_marks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_affirmations: {
        Row: {
          affirmation_text: string
          created_at: string
          entry_id: string
          headline: string
          id: string
          is_delivered: boolean
          is_favorite: boolean
          position: number
          scheduled_for: string | null
          time_slot: string | null
          user_id: string
          verse_reference: string | null
          verse_text: string | null
          verse_translation: string
        }
        ComputedFields: never
        Insert: {
          affirmation_text: string
          created_at?: string
          entry_id: string
          headline: string
          id?: string
          is_delivered?: boolean
          is_favorite?: boolean
          position: number
          scheduled_for?: string | null
          time_slot?: string | null
          user_id: string
          verse_reference?: string | null
          verse_text?: string | null
          verse_translation?: string
        }
        Update: {
          affirmation_text?: string
          created_at?: string
          entry_id?: string
          headline?: string
          id?: string
          is_delivered?: boolean
          is_favorite?: boolean
          position?: number
          scheduled_for?: string | null
          time_slot?: string | null
          user_id?: string
          verse_reference?: string | null
          verse_text?: string | null
          verse_translation?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_affirmations_entry_user_fkey"
            columns: ["entry_id", "user_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "daily_affirmations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      deleted_devotionals: {
        Row: {
          deleted_at: string
          entry_id: string
          made_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string
          entry_id: string
          made_at: string
          user_id: string
        }
        Update: {
          deleted_at?: string
          entry_id?: string
          made_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deleted_devotionals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      friend_links: {
        Row: {
          code: string
          created_at: string
          used_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          used_by?: string | null
          user_id: string
        }
        Update: {
          code?: string
          created_at?: string
          used_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "friend_links_used_by_fkey"
            columns: ["used_by"]
            isOneToOne: false
            referencedRelation: "friend_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "friend_links_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "friend_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      friend_profiles: {
        Row: {
          code: string
          created_at: string
          display_name: string
          inbox_seen_at: string
          notifications_on: boolean
          picture_url: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          display_name: string
          inbox_seen_at?: string
          notifications_on?: boolean
          picture_url?: string | null
          user_id: string
        }
        Update: {
          code?: string
          created_at?: string
          display_name?: string
          inbox_seen_at?: string
          notifications_on?: boolean
          picture_url?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "friend_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      friend_reports: {
        Row: {
          created_at: string
          id: string
          overturned_at: string | null
          reason: string
          reported_user_id: string
          reporter_id: string
          request_id: string | null
          resolution: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          overturned_at?: string | null
          reason: string
          reported_user_id: string
          reporter_id: string
          request_id?: string | null
          resolution?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          overturned_at?: string | null
          reason?: string
          reported_user_id?: string
          reporter_id?: string
          request_id?: string | null
          resolution?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "friend_reports_reported_user_id_fkey"
            columns: ["reported_user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friend_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      friend_requests: {
        Row: {
          created_at: string
          from_id: string
          passed_at: string | null
          to_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_id: string
          passed_at?: string | null
          to_id: string
        }
        Update: {
          created_at?: string
          from_id?: string
          passed_at?: string | null
          to_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "friend_requests_from_id_fkey"
            columns: ["from_id"]
            isOneToOne: false
            referencedRelation: "friend_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "friend_requests_to_id_fkey"
            columns: ["to_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      friend_share_hearts: {
        Row: {
          created_at: string
          share_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          share_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          share_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "friend_share_hearts_share_id_fkey"
            columns: ["share_id"]
            isOneToOne: false
            referencedRelation: "friend_shares"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friend_share_hearts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "friend_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      friend_shares: {
        Row: {
          book: string | null
          chapter: number | null
          created_at: string
          first_verse: number | null
          id: string
          last_verse: number | null
          plan_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          book?: string | null
          chapter?: number | null
          created_at?: string
          first_verse?: number | null
          id?: string
          last_verse?: number | null
          plan_id?: string | null
          user_id: string
        }
        Update: {
          book?: string | null
          chapter?: number | null
          created_at?: string
          first_verse?: number | null
          id?: string
          last_verse?: number | null
          plan_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "friend_shares_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "reading_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friend_shares_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "friend_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      friendships: {
        Row: {
          asked_by: string
          created_at: string
          user_high: string
          user_low: string
        }
        ComputedFields: never
        Insert: {
          asked_by: string
          created_at?: string
          user_high: string
          user_low: string
        }
        Update: {
          asked_by?: string
          created_at?: string
          user_high?: string
          user_low?: string
        }
        Relationships: [
          {
            foreignKeyName: "friendships_user_high_fkey"
            columns: ["user_high"]
            isOneToOne: false
            referencedRelation: "friend_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "friendships_user_low_fkey"
            columns: ["user_low"]
            isOneToOne: false
            referencedRelation: "friend_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      group_encouragements: {
        Row: {
          group_id: string
          id: string
          line: string
          recipient_id: string
          sender_id: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          group_id: string
          id?: string
          line: string
          recipient_id: string
          sender_id: string
          sent_at?: string
        }
        Update: {
          group_id?: string
          id?: string
          line?: string
          recipient_id?: string
          sender_id?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_encouragements_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "reading_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_encouragements_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_encouragements_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_entries: {
        Row: {
          answered_at: string | null
          answered_notes: string | null
          audio_path: string | null
          client_entry_id: string | null
          closing_prayer: string | null
          created_at: string
          devotional_audio_path: string | null
          devotional_duration_ms: number | null
          devotional_script: string | null
          devotional_title: string | null
          dominant_emotion: string | null
          error_code: string | null
          help_line: string | null
          id: string
          input_type: string
          is_active_prayer: boolean
          is_answered: boolean
          is_crisis: boolean
          prayed_at: string | null
          prayer_category: string | null
          prayer_summary: string | null
          prayer_title: string | null
          processing_status: string
          scripture_reference: string | null
          scripture_text: string | null
          scripture_translation: string
          scripture_verified: boolean
          transcript: string | null
          updated_at: string
          user_id: string
          validation_line: string | null
        }
        ComputedFields: never
        Insert: {
          answered_at?: string | null
          answered_notes?: string | null
          audio_path?: string | null
          client_entry_id?: string | null
          closing_prayer?: string | null
          created_at?: string
          devotional_audio_path?: string | null
          devotional_duration_ms?: number | null
          devotional_script?: string | null
          devotional_title?: string | null
          dominant_emotion?: string | null
          error_code?: string | null
          help_line?: string | null
          id?: string
          input_type: string
          is_active_prayer?: boolean
          is_answered?: boolean
          is_crisis?: boolean
          prayed_at?: string | null
          prayer_category?: string | null
          prayer_summary?: string | null
          prayer_title?: string | null
          processing_status?: string
          scripture_reference?: string | null
          scripture_text?: string | null
          scripture_translation?: string
          scripture_verified?: boolean
          transcript?: string | null
          updated_at?: string
          user_id: string
          validation_line?: string | null
        }
        Update: {
          answered_at?: string | null
          answered_notes?: string | null
          audio_path?: string | null
          client_entry_id?: string | null
          closing_prayer?: string | null
          created_at?: string
          devotional_audio_path?: string | null
          devotional_duration_ms?: number | null
          devotional_script?: string | null
          devotional_title?: string | null
          dominant_emotion?: string | null
          error_code?: string | null
          help_line?: string | null
          id?: string
          input_type?: string
          is_active_prayer?: boolean
          is_answered?: boolean
          is_crisis?: boolean
          prayed_at?: string | null
          prayer_category?: string | null
          prayer_summary?: string | null
          prayer_title?: string | null
          processing_status?: string
          scripture_reference?: string | null
          scripture_text?: string | null
          scripture_translation?: string
          scripture_verified?: boolean
          transcript?: string | null
          updated_at?: string
          user_id?: string
          validation_line?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "journal_entries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_bookmarks: {
        Row: {
          created_at: string
          plan_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          plan_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          plan_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_bookmarks_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "reading_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_bookmarks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      prayer_request_friends: {
        Row: {
          friend_id: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          friend_id: string
          request_id: string
        }
        Update: {
          friend_id?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prayer_request_friends_friend_id_fkey"
            columns: ["friend_id"]
            isOneToOne: false
            referencedRelation: "friend_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "prayer_request_friends_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "prayer_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      prayer_requests: {
        Row: {
          answer_line: string | null
          answered_at: string | null
          created_at: string
          hidden_at: string | null
          id: string
          user_id: string
          words: string
        }
        ComputedFields: never
        Insert: {
          answer_line?: string | null
          answered_at?: string | null
          created_at?: string
          hidden_at?: string | null
          id: string
          user_id: string
          words: string
        }
        Update: {
          answer_line?: string | null
          answered_at?: string | null
          created_at?: string
          hidden_at?: string | null
          id?: string
          user_id?: string
          words?: string
        }
        Relationships: [
          {
            foreignKeyName: "prayer_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "friend_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      prayer_responses: {
        Row: {
          day: string
          prayed_at: string
          request_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          day: string
          prayed_at?: string
          request_id: string
          user_id: string
        }
        Update: {
          day?: string
          prayed_at?: string
          request_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prayer_responses_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "prayer_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prayer_responses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "friend_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      push_tokens: {
        Row: {
          last_ticket_at: string | null
          last_ticket_id: string | null
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_ticket_at?: string | null
          last_ticket_id?: string | null
          platform?: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          last_ticket_at?: string | null
          last_ticket_id?: string | null
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_group_hearts: {
        Row: {
          created_at: string
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          post_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reading_group_hearts_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "reading_group_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_group_hearts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_group_members: {
        Row: {
          days_read: number | null
          display_name: string
          finished_on: string | null
          group_id: string
          joined_at: string
          left_at: string | null
          notifications_on: boolean
          picture_url: string | null
          removed_at: string | null
          share_finished_days: boolean
          share_progress: boolean
          user_id: string
          welcome_encouragement: boolean
        }
        ComputedFields: never
        Insert: {
          days_read?: number | null
          display_name: string
          finished_on?: string | null
          group_id: string
          joined_at?: string
          left_at?: string | null
          notifications_on?: boolean
          picture_url?: string | null
          removed_at?: string | null
          share_finished_days?: boolean
          share_progress?: boolean
          user_id: string
          welcome_encouragement?: boolean
        }
        Update: {
          days_read?: number | null
          display_name?: string
          finished_on?: string | null
          group_id?: string
          joined_at?: string
          left_at?: string | null
          notifications_on?: boolean
          picture_url?: string | null
          removed_at?: string | null
          share_finished_days?: boolean
          share_progress?: boolean
          user_id?: string
          welcome_encouragement?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "reading_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "reading_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_group_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_group_posts: {
        Row: {
          body: string
          created_at: string
          day: number
          group_id: string
          hidden_at: string | null
          id: string
          parent_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          day: number
          group_id: string
          hidden_at?: string | null
          id?: string
          parent_id?: string | null
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          day?: number
          group_id?: string
          hidden_at?: string | null
          id?: string
          parent_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reading_group_posts_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "reading_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_group_posts_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "reading_group_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_group_posts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_group_reports: {
        Row: {
          created_at: string
          group_id: string
          id: string
          overturned_at: string | null
          post_id: string | null
          reason: string
          reported_user_id: string | null
          reporter_id: string
          resolution: string | null
          resolved_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          overturned_at?: string | null
          post_id?: string | null
          reason: string
          reported_user_id?: string | null
          reporter_id: string
          resolution?: string | null
          resolved_at?: string | null
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          overturned_at?: string | null
          post_id?: string | null
          reason?: string
          reported_user_id?: string | null
          reporter_id?: string
          resolution?: string | null
          resolved_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reading_group_reports_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "reading_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_group_reports_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "reading_group_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_group_reports_reported_user_id_fkey"
            columns: ["reported_user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_group_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_group_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decision: string | null
          display_name: string
          group_id: string
          id: string
          picture_url: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decision?: string | null
          display_name: string
          group_id: string
          id?: string
          picture_url?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decision?: string | null
          display_name?: string
          group_id?: string
          id?: string
          picture_url?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reading_group_requests_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "reading_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_group_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_group_waiting_posts: {
        Row: {
          body: string
          created_at: string
          day: number
          declined_at: string | null
          group_id: string
          id: string
          parent_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          day: number
          declined_at?: string | null
          group_id: string
          id?: string
          parent_id?: string | null
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          day?: number
          declined_at?: string | null
          group_id?: string
          id?: string
          parent_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reading_group_waiting_posts_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "reading_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_group_waiting_posts_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "reading_group_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_group_waiting_posts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_groups: {
        Row: {
          approve_posts: boolean
          created_at: string
          delisted_at: string | null
          description: string | null
          id: string
          invite_code: string
          join_rule: string
          last_post_at: string | null
          leader_id: string
          name: string
          plan_id: string
          starts_on: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          approve_posts?: boolean
          created_at?: string
          delisted_at?: string | null
          description?: string | null
          id?: string
          invite_code: string
          join_rule?: string
          last_post_at?: string | null
          leader_id: string
          name: string
          plan_id: string
          starts_on: string
          visibility?: string
        }
        Update: {
          approve_posts?: boolean
          created_at?: string
          delisted_at?: string | null
          description?: string | null
          id?: string
          invite_code?: string
          join_rule?: string
          last_post_at?: string | null
          leader_id?: string
          name?: string
          plan_id?: string
          starts_on?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "reading_groups_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_groups_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "reading_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_journeys: {
        Row: {
          created_at: string
          day_one: string | null
          finished_at: string | null
          group_id: string | null
          id: string
          plan_id: string
          starts_on: string
          user_id: string
          year_one: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day_one?: string | null
          finished_at?: string | null
          group_id?: string | null
          id: string
          plan_id: string
          starts_on: string
          user_id?: string
          year_one?: number | null
        }
        Update: {
          created_at?: string
          day_one?: string | null
          finished_at?: string | null
          group_id?: string | null
          id?: string
          plan_id?: string
          starts_on?: string
          user_id?: string
          year_one?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "reading_journeys_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "reading_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_journeys_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "reading_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_journeys_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_plans: {
        Row: {
          arrangement: string
          id: string
          span: string
          total_days: number
        }
        ComputedFields: never
        Insert: {
          arrangement: string
          id: string
          span: string
          total_days: number
        }
        Update: {
          arrangement?: string
          id?: string
          span?: string
          total_days?: number
        }
        Relationships: []
      }
      reading_progress: {
        Row: {
          day: number
          journey_id: string
          position: number
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          day: number
          journey_id: string
          position: number
          read_at?: string
          user_id?: string
        }
        Update: {
          day?: number
          journey_id?: string
          position?: number
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reading_progress_journey_user_fkey"
            columns: ["journey_id", "user_id"]
            isOneToOne: false
            referencedRelation: "reading_journeys"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      scholar_conversations: {
        Row: {
          created_at: string
          entry_id: string | null
          id: string
          is_heavy: boolean
          last_message_at: string
          title: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entry_id?: string | null
          id: string
          is_heavy?: boolean
          last_message_at?: string
          title?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          entry_id?: string | null
          id?: string
          is_heavy?: boolean
          last_message_at?: string
          title?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scholar_conversations_entry_user_fkey"
            columns: ["entry_id", "user_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "scholar_conversations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      scholar_credits: {
        Row: {
          allowance: number
          renews_at: string
          updated_at: string
          used: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allowance: number
          renews_at: string
          updated_at?: string
          used?: number
          user_id: string
        }
        Update: {
          allowance?: number
          renews_at?: string
          updated_at?: string
          used?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scholar_credits_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      scholar_free_use: {
        Row: {
          conversation_id: string
          created_at: string
          messages: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          messages?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          messages?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scholar_free_use_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      scholar_messages: {
        Row: {
          claimed_at: string | null
          content: Json | null
          conversation_id: string
          created_at: string
          error_code: string | null
          id: string
          input_type: string | null
          is_heavy: boolean
          reply_to: string | null
          role: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string | null
          content?: Json | null
          conversation_id: string
          created_at?: string
          error_code?: string | null
          id: string
          input_type?: string | null
          is_heavy?: boolean
          reply_to?: string | null
          role: string
          status?: string
          user_id: string
        }
        Update: {
          claimed_at?: string | null
          content?: Json | null
          conversation_id?: string
          created_at?: string
          error_code?: string | null
          id?: string
          input_type?: string | null
          is_heavy?: boolean
          reply_to?: string | null
          role?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scholar_messages_conversation_user_fkey"
            columns: ["conversation_id", "user_id"]
            isOneToOne: false
            referencedRelation: "scholar_conversations"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "scholar_messages_reply_to_fkey"
            columns: ["reply_to"]
            isOneToOne: false
            referencedRelation: "scholar_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scholar_messages_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      scholar_safety_daily: {
        Row: {
          day: string
          fallbacks: number
          flagged_blocked: number
          flagged_model: number
          flagged_phrase: number
          flagged_uncertain: number
          flagged_writer: number
          free_answered: number
          screen_failed: number
          screened: number
        }
        ComputedFields: never
        Insert: {
          day: string
          fallbacks?: number
          flagged_blocked?: number
          flagged_model?: number
          flagged_phrase?: number
          flagged_uncertain?: number
          flagged_writer?: number
          free_answered?: number
          screen_failed?: number
          screened?: number
        }
        Update: {
          day?: string
          fallbacks?: number
          flagged_blocked?: number
          flagged_model?: number
          flagged_phrase?: number
          flagged_uncertain?: number
          flagged_writer?: number
          free_answered?: number
          screen_failed?: number
          screened?: number
        }
        Relationships: []
      }
      scholar_usage: {
        Row: {
          day: string
          listens: number
          messages: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          day: string
          listens?: number
          messages?: number
          user_id: string
        }
        Update: {
          day?: string
          listens?: number
          messages?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scholar_usage_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      scholar_voice_sessions: {
        Row: {
          cap_seconds: number | null
          conversation_id: string
          ended_at: string | null
          id: string
          is_heavy: boolean
          last_turn_at: string | null
          seconds: number
          started_at: string
          turns: number
          user_id: string
          voice: string
        }
        ComputedFields: never
        Insert: {
          cap_seconds?: number | null
          conversation_id: string
          ended_at?: string | null
          id: string
          is_heavy?: boolean
          last_turn_at?: string | null
          seconds?: number
          started_at?: string
          turns?: number
          user_id: string
          voice: string
        }
        Update: {
          cap_seconds?: number | null
          conversation_id?: string
          ended_at?: string | null
          id?: string
          is_heavy?: boolean
          last_turn_at?: string | null
          seconds?: number
          started_at?: string
          turns?: number
          user_id?: string
          voice?: string
        }
        Relationships: [
          {
            foreignKeyName: "scholar_voice_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocked_name: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocked_name: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocked_name?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "users_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      users_profile: {
        Row: {
          affirmations_enabled: boolean
          ambient_sound: string
          ambient_volume: number
          bible_translation: string
          created_at: string
          friends_closed_at: string | null
          group_name: string | null
          groups_barred_at: string | null
          groups_upheld_at: string | null
          groups_upheld_group: string | null
          id: string
          last_active_at: string | null
          reminder_afternoon: string
          reminder_evening: string
          reminder_morning: string
          scholar_closed_at: string | null
          subscription_expires_at: string | null
          subscription_synced_at: string | null
          subscription_tier: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affirmations_enabled?: boolean
          ambient_sound?: string
          ambient_volume?: number
          bible_translation?: string
          created_at?: string
          friends_closed_at?: string | null
          group_name?: string | null
          groups_barred_at?: string | null
          groups_upheld_at?: string | null
          groups_upheld_group?: string | null
          id: string
          last_active_at?: string | null
          reminder_afternoon?: string
          reminder_evening?: string
          reminder_morning?: string
          scholar_closed_at?: string | null
          subscription_expires_at?: string | null
          subscription_synced_at?: string | null
          subscription_tier?: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          affirmations_enabled?: boolean
          ambient_sound?: string
          ambient_volume?: number
          bible_translation?: string
          created_at?: string
          friends_closed_at?: string | null
          group_name?: string | null
          groups_barred_at?: string | null
          groups_upheld_at?: string | null
          groups_upheld_group?: string | null
          id?: string
          last_active_at?: string | null
          reminder_afternoon?: string
          reminder_evening?: string
          reminder_morning?: string
          scholar_closed_at?: string | null
          subscription_expires_at?: string | null
          subscription_synced_at?: string | null
          subscription_tier?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      answer_friend_request: {
        Args: { p_accept: boolean; p_from: string; p_user: string }
        Returns: string
      }
      answer_reading_group_request: {
        Args: {
          p_group: string
          p_journey: string
          p_leader: string
          p_picture_url: string
          p_request: string
          p_today: string
          p_welcome: boolean
        }
        Returns: string
      }
      answer_waiting_post: {
        Args: { p_approve: boolean; p_leader: string; p_post: string }
        Returns: string
      }
      ask_friend: {
        Args: { p_code: string; p_to: string; p_user: string }
        Returns: string
      }
      ask_reading_group: {
        Args: {
          p_display_name: string
          p_group: string
          p_picture_url: string
          p_user: string
        }
        Returns: string
      }
      bar_from_reading_groups: { Args: { p_user: string }; Returns: undefined }
      bump_scholar_safety: {
        Args: { p_counter: string; p_day: string }
        Returns: undefined
      }
      bump_scholar_usage: {
        Args: {
          p_day: string
          p_listens: number
          p_messages: number
          p_user: string
        }
        Returns: undefined
      }
      claim_scholar_free_conversation: {
        Args: { p_conversation: string; p_user: string }
        Returns: string
      }
      create_reading_group: {
        Args: {
          p_code: string
          p_display_name: string
          p_group: string
          p_journey: string
          p_name: string
          p_picture_url: string
          p_plan: string
          p_starts_on: string
          p_user: string
        }
        Returns: string
      }
      feature_affirmation: {
        Args: { p_affirmation: string; p_entry: string; p_slot: string }
        Returns: undefined
      }
      find_reading_groups: {
        Args: {
          p_arrangement: string
          p_offset: number
          p_query: string
          p_user: string
        }
        Returns: {
          description: string
          group_id: string
          join_rule: string
          leader_name: string
          member: boolean
          members: number
          name: string
          plan_id: string
        }[]
      }
      friend_count: { Args: { p_user: string }; Returns: number }
      friend_feed: { Args: { p_user: string }; Returns: Json }
      friend_inbox: { Args: { p_user: string }; Returns: Json }
      friend_prayers: { Args: { p_user: string }; Returns: Json }
      friends_home: { Args: { p_user: string }; Returns: Json }
      heart_share: {
        Args: { p_on: boolean; p_share: string; p_user: string }
        Returns: string
      }
      join_reading_group: {
        Args: {
          p_display_name: string
          p_group: string
          p_journey: string
          p_picture_url: string
          p_today: string
          p_user: string
        }
        Returns: string
      }
      leave_reading_group: {
        Args: {
          p_group: string
          p_removed: boolean
          p_stop: boolean
          p_user: string
        }
        Returns: string
      }
      lock_friend_pair: { Args: { p_a: string; p_b: string }; Returns: number }
      make_friend_link: {
        Args: { p_code: string; p_user: string }
        Returns: string
      }
      pray_for_request: {
        Args: { p_day: string; p_request: string; p_user: string }
        Returns: string
      }
      prayer_request_audience: {
        Args: { p_prayed: boolean; p_request: string }
        Returns: string[]
      }
      prayer_request_shown: {
        Args: { p_friend: string; p_request: string }
        Returns: boolean
      }
      reading_group_door: {
        Args: { p_group: string; p_user: string }
        Returns: string
      }
      reflection_streak_days: { Args: { tz: string }; Returns: number }
      release_reading_groups: { Args: { p_user: string }; Returns: undefined }
      report_friend: {
        Args: { p_reason: string; p_reported: string; p_user: string }
        Returns: string
      }
      report_in_group: {
        Args: {
          p_group: string
          p_post: string
          p_reason: string
          p_reported: string
          p_user: string
        }
        Returns: string
      }
      report_prayer_request: {
        Args: { p_reason: string; p_request: string; p_user: string }
        Returns: string
      }
      requesting_user_id: { Args: Record<PropertyKey, never>; Returns: string }
      send_group_encouragement: {
        Args: {
          p_group: string
          p_line: string
          p_recipient: string
          p_sender: string
        }
        Returns: string
      }
      set_reading_group_listing: {
        Args: {
          p_description: string
          p_group: string
          p_join_rule: string
          p_leader: string
          p_visibility: string
        }
        Returns: string
      }
      share_prayer_request: {
        Args: {
          p_friends: string[]
          p_request: string
          p_user: string
          p_words: string
        }
        Returns: string
      }
      share_with_friends: {
        Args: {
          p_book: string
          p_chapter: number
          p_first: number
          p_last: number
          p_plan: string
          p_user: string
        }
        Returns: string
      }
      spend_scholar_credits: {
        Args: {
          p_allowance: number
          p_cost: number
          p_user: string
          p_window_seconds: number
        }
        Returns: undefined
      }
      strike_friend: {
        Args: { p_person: string; p_voices: string[] }
        Returns: string
      }
      use_scholar_free_message: {
        Args: { p_conversation: string; p_user: string }
        Returns: undefined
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
