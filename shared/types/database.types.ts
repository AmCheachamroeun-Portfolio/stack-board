export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

type RetrospectiveRecord = {
  sprint_id: string
  project_id: string
  went_well: string
  improve: string
  action_notes: string
  version: number
  updated_by: string | null
  updated_at: string
}
type RetrospectiveActionRecord = {
  id: string
  sprint_id: string
  project_id: string
  task_id: string | null
  title: string
  created_at: string
}

type NoteVersionRecord = {
  note_id: string
  revision: number
  title: string
  category: string
  body: Json | null
  body_text: string
  recorded_at: string
  editor_id: string | null
}

type WorkspaceAuditRecord = {
  id: number
  workspace_id: string
  project_id: string | null
  actor_id: string | null
  entity_id: string
  event: string
  context: Json
  created_at: string
}

type ProjectGoalRecord = {
  id: string
  project_id: string
  title: string
  description: string
  owner_id: string | null
  start_date: string | null
  target_date: string | null
  status: 'planned' | 'active' | 'completed'
  progress_mode: 'manual' | 'tasks'
  manual_progress: number
  archived_at: string | null
  version: number
  created_at: string
  updated_at: string
}

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "12"
  }
  public: {
    Tables: {
      custom_fields: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          kind: string
          name: string
          options: Json
          position: number
          project_id: string
          show_on_card: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          kind: string
          name: string
          options?: Json
          position?: number
          project_id: string
          show_on_card?: boolean
        }
        Update: {
          name?: string
          options?: Json
          position?: number
          show_on_card?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "custom_fields_created_by_fkey"
            columns: ["created_by"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_fields_project_id_fkey"
            columns: ["project_id"]
            referencedRelation: "projects"
            referencedColumns: ["id"]
          }
        ]
      }
      task_field_values: {
        Row: {
          field_id: string
          project_id: string
          task_id: string
          updated_at: string
          value: Json
        }
        ComputedFields: never
        Insert: Record<never, never>
        Update: Record<never, never>
        Relationships: [
          {
            foreignKeyName: "task_field_values_field_id_project_id_fkey"
            columns: ["field_id", "project_id"]
            referencedRelation: "custom_fields"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "task_field_values_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          }
        ]
      }
      task_reminders: {
        Row: {
          at_time: string | null
          created_at: string
          days_before: number | null
          delivered_at: string | null
          id: string
          kind: string
          note: string
          project_id: string
          remind_at: string | null
          task_id: string
          timezone: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: Record<never, never>
        Update: Record<never, never>
        Relationships: [
          {
            foreignKeyName: "task_reminders_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "task_reminders_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      task_approvals: {
        Row: {
          created_at: string
          id: string
          note: string
          project_id: string
          requested_by: string | null
          resolved_at: string | null
          status: string
          task_id: string
        }
        ComputedFields: never
        Insert: Record<never, never>
        Update: Record<never, never>
        Relationships: [
          {
            foreignKeyName: "task_approvals_requested_by_fkey"
            columns: ["requested_by"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_approvals_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          }
        ]
      }
      task_approvers: {
        Row: {
          approval_id: string
          comment: string
          decided_at: string | null
          decision: string
          user_id: string
        }
        ComputedFields: never
        Insert: Record<never, never>
        Update: Record<never, never>
        Relationships: [
          {
            foreignKeyName: "task_approvers_approval_id_fkey"
            columns: ["approval_id"]
            referencedRelation: "task_approvals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_approvers_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      recent_tasks: {
        Row: {
          task_id: string
          user_id: string
          viewed_at: string
        }
        ComputedFields: never
        Insert: Record<never, never>
        Update: Record<never, never>
        Relationships: [
          {
            foreignKeyName: "recent_tasks_task_id_fkey"
            columns: ["task_id"]
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recent_tasks_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      automation_rules: {
        Row: {
          actions: Json
          created_at: string
          created_by: string | null
          enabled: boolean
          enabled_at: string
          id: string
          name: string
          project_id: string
          timezone: string
          trigger_config: Json
          trigger_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actions: Json
          enabled?: boolean
          name: string
          project_id: string
          timezone?: string
          trigger_config?: Json
          trigger_type: string
        }
        Update: {
          actions?: Json
          enabled?: boolean
          name?: string
          timezone?: string
          trigger_config?: Json
          trigger_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_rules_created_by_fkey"
            columns: ["created_by"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_rules_project_id_fkey"
            columns: ["project_id"]
            referencedRelation: "projects"
            referencedColumns: ["id"]
          }
        ]
      }
      automation_runs: {
        Row: {
          created_at: string
          detail: string
          id: number
          project_id: string
          rule_id: string
          status: string
          task_id: string | null
        }
        ComputedFields: never
        Insert: Record<never, never>
        Update: Record<never, never>
        Relationships: [
          {
            foreignKeyName: "automation_runs_rule_id_project_id_fkey"
            columns: ["rule_id", "project_id"]
            referencedRelation: "automation_rules"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "automation_runs_task_id_fkey"
            columns: ["task_id"]
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          }
        ]
      }
      project_templates: {
        Row: {
          created_at: string
          created_by: string | null
          description: string
          id: string
          name: string
          snapshot: Json
          summary: Json
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: Record<never, never>
        Update: {
          description?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_templates_created_by_fkey"
            columns: ["created_by"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_templates_workspace_id_fkey"
            columns: ["workspace_id"]
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          }
        ]
      }
      activity_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: number
          meta: NonNullable<Json>
          project_id: string | null
          task_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          id?: never
          meta?: NonNullable<Json>
          project_id?: string | null
          task_id?: string | null
          workspace_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: never
          meta?: NonNullable<Json>
          project_id?: string | null
          task_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_logs_actor_id_fkey"
            columns: ["actor_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_logs_project_id_fkey"
            columns: ["project_id"]
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_logs_task_id_fkey"
            columns: ["task_id"]
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      attachments: {
        Row: {
          check_status: string
          created_at: string
          file_name: string
          id: string
          mime_type: string
          project_id: string
          size_bytes: number
          storage_path: string
          task_id: string
          uploader_id: string | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          check_status?: string
          created_at?: string
          file_name: string
          id?: string
          mime_type: string
          project_id: string
          size_bytes: number
          storage_path: string
          task_id: string
          uploader_id?: string | null
          verified_at?: string | null
        }
        Update: {
          check_status?: string
          created_at?: string
          file_name?: string
          id?: string
          mime_type?: string
          project_id?: string
          size_bytes?: number
          storage_path?: string
          task_id?: string
          uploader_id?: string | null
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attachments_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "attachments_uploader_id_fkey"
            columns: ["uploader_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      board_columns: {
        Row: {
          category: Database["public"]["Enums"]["column_category"]
          color: string
          created_at: string
          id: string
          name: string
          position: number
          project_id: string
          updated_at: string
          wip_limit: number | null
        }
        ComputedFields: never
        Insert: {
          category?: Database["public"]["Enums"]["column_category"]
          color?: string
          created_at?: string
          id?: string
          name: string
          position: number
          project_id: string
          updated_at?: string
          wip_limit?: number | null
        }
        Update: {
          category?: Database["public"]["Enums"]["column_category"]
          color?: string
          created_at?: string
          id?: string
          name?: string
          position?: number
          project_id?: string
          updated_at?: string
          wip_limit?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "board_columns_project_id_fkey"
            columns: ["project_id"]
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      checklist_items: {
        Row: {
          content: string
          created_at: string
          id: string
          is_done: boolean
          position: number
          project_id: string
          task_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          is_done?: boolean
          position?: number
          project_id: string
          task_id: string
          updated_at?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          is_done?: boolean
          position?: number
          project_id?: string
          task_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "checklist_items_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      comments: {
        Row: {
          author_id: string | null
          body: NonNullable<Json>
          body_text: string
          created_at: string
          edited_at: string | null
          id: string
          parent_id: string | null
          project_id: string
          task_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          body: NonNullable<Json>
          body_text: string
          created_at?: string
          edited_at?: string | null
          id?: string
          parent_id?: string | null
          project_id: string
          task_id: string
          updated_at?: string
        }
        Update: {
          author_id?: string | null
          body?: NonNullable<Json>
          body_text?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          parent_id?: string | null
          project_id?: string
          task_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "comments_author_id_fkey"
            columns: ["author_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_parent_id_task_id_fkey"
            columns: ["parent_id", "task_id"]
            referencedRelation: "comments"
            referencedColumns: ["id", "task_id"]
          },
          {
            foreignKeyName: "comments_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      labels: {
        Row: {
          color: string
          created_at: string
          id: string
          name: string
          project_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id?: string
          name: string
          project_id: string
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          name?: string
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "labels_project_id_fkey"
            columns: ["project_id"]
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      milestones: {
        Row: {
          archived_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          description: string
          id: string
          name: string
          owner_id: string | null
          project_id: string
          target_date: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          name: string
          owner_id?: string | null
          project_id: string
          target_date?: string | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          name?: string
          owner_id?: string | null
          project_id?: string
          target_date?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "milestones_created_by_fkey"
            columns: ["created_by"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "milestones_owner_id_fkey"
            columns: ["owner_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "milestones_project_id_fkey"
            columns: ["project_id"]
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          reminder_lead_days: number
          reminder_time: string
          task_reminders: boolean
          auto_follow: boolean
          comment_added: boolean
          deadlines: boolean
          email_enabled: boolean
          sprint_updates: boolean
          status_changed: boolean
          task_assigned: boolean
          task_mentioned: boolean
          updated_at: string
          user_id: string
          watched_updates: boolean
        }
        ComputedFields: never
        Insert: {
          reminder_lead_days?: number
          reminder_time?: string
          task_reminders?: boolean
          auto_follow?: boolean
          comment_added?: boolean
          deadlines?: boolean
          email_enabled?: boolean
          sprint_updates?: boolean
          status_changed?: boolean
          task_assigned?: boolean
          task_mentioned?: boolean
          updated_at?: string
          user_id: string
          watched_updates?: boolean
        }
        Update: {
          reminder_lead_days?: number
          reminder_time?: string
          task_reminders?: boolean
          auto_follow?: boolean
          comment_added?: boolean
          deadlines?: boolean
          email_enabled?: boolean
          sprint_updates?: boolean
          status_changed?: boolean
          task_assigned?: boolean
          task_mentioned?: boolean
          updated_at?: string
          user_id?: string
          watched_updates?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "notification_preferences_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          actor_id: string | null
          created_at: string
          data: NonNullable<Json>
          dedupe_key: string | null
          emailed_at: string | null
          id: string
          project_id: string | null
          read_at: string | null
          task_id: string | null
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          data?: NonNullable<Json>
          dedupe_key?: string | null
          emailed_at?: string | null
          id?: string
          project_id?: string | null
          read_at?: string | null
          task_id?: string | null
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
          workspace_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          data?: NonNullable<Json>
          dedupe_key?: string | null
          emailed_at?: string | null
          id?: string
          project_id?: string | null
          read_at?: string | null
          task_id?: string | null
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_project_id_fkey"
            columns: ["project_id"]
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_task_id_fkey"
            columns: ["task_id"]
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_workspace_id_fkey"
            columns: ["workspace_id"]
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_path: string | null
          created_at: string
          email: string
          full_name: string
          id: string
          onboarded_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_path?: string | null
          created_at?: string
          email: string
          full_name?: string
          id: string
          onboarded_at?: string | null
          updated_at?: string
        }
        Update: {
          avatar_path?: string | null
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          onboarded_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      project_favorites: {
        Row: {
          created_at: string
          project_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          project_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          project_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_favorites_project_id_fkey"
            columns: ["project_id"]
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_favorites_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      project_members: {
        Row: {
          created_at: string
          project_id: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          project_id: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          project_id?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_members_project_id_workspace_id_fkey"
            columns: ["project_id", "workspace_id"]
            referencedRelation: "projects"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "project_members_workspace_id_user_id_fkey"
            columns: ["workspace_id", "user_id"]
            referencedRelation: "workspace_members"
            referencedColumns: ["workspace_id", "user_id"]
          },
        ]
      }
      project_visits: {
        Row: {
          project_id: string
          user_id: string
          visited_at: string
        }
        ComputedFields: never
        Insert: {
          project_id: string
          user_id: string
          visited_at?: string
        }
        Update: {
          project_id?: string
          user_id?: string
          visited_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_visits_project_id_fkey"
            columns: ["project_id"]
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_visits_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      development_links: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          kind: string
          project_id: string
          reference: string | null
          repo_name: string
          repo_owner: string
          task_id: string
          title: string | null
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          project_id: string
          task_id: string
          title?: string | null
          url: string
        }
        Update: {
          title?: string | null
          url?: string
        }
        Relationships: []
      }
      project_repositories: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          project_id: string
          repo_name: string
          repo_owner: string
          url: string
        }
        ComputedFields: never
        Insert: {
          project_id: string
          url: string
        }
        Update: Record<never, never>
        Relationships: []
      }
      saved_views: {
        Row: {
          created_at: string
          id: string
          name: string
          project_id: string
          settings: Json
          user_id: string
        }
        ComputedFields: never
        Insert: {
          name: string
          project_id: string
          settings: Json
        }
        Update: {
          name?: string
          settings?: Json
        }
        Relationships: []
      }
      time_entries: {
        Row: {
          created_at: string
          description: string
          duration_seconds: number | null
          ended_at: string | null
          id: string
          project_id: string
          source: string
          started_at: string | null
          task_id: string
          updated_at: string
          user_id: string | null
          work_date: string
        }
        ComputedFields: never
        Insert: {
          description?: string
          duration_seconds?: number | null
          project_id: string
          task_id: string
          work_date: string
        }
        Update: {
          description?: string
          duration_seconds?: number | null
          work_date?: string
        }
        Relationships: []
      }
      task_templates: {
        Row: {
          archived_at: string | null
          checklist: string[]
          created_at: string
          created_by: string | null
          description: Json | null
          description_text: string
          estimate_hours: number | null
          id: string
          label_colors: string[]
          label_names: string[]
          milestone_name: string | null
          name: string
          priority: Database["public"]["Enums"]["task_priority"]
          project_id: string | null
          story_points: number | null
          subtasks: string[]
          title: string
          type: Database["public"]["Enums"]["task_type"]
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          checklist?: string[]
          description?: Json | null
          description_text?: string
          estimate_hours?: number | null
          label_colors?: string[]
          label_names?: string[]
          milestone_name?: string | null
          name: string
          priority?: Database["public"]["Enums"]["task_priority"]
          project_id?: string | null
          story_points?: number | null
          subtasks?: string[]
          title: string
          type?: Database["public"]["Enums"]["task_type"]
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          checklist?: string[]
          description?: Json | null
          description_text?: string
          estimate_hours?: number | null
          label_colors?: string[]
          label_names?: string[]
          milestone_name?: string | null
          name?: string
          priority?: Database["public"]["Enums"]["task_priority"]
          story_points?: number | null
          subtasks?: string[]
          title?: string
          type?: Database["public"]["Enums"]["task_type"]
        }
        Relationships: []
      }
      task_watchers: {
        Row: {
          created_at: string
          project_id: string
          task_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          project_id: string
          task_id: string
        }
        Update: Record<never, never>
        Relationships: []
      }
      task_recurrences: {
        Row: {
          anchor_date: string
          created_at: string
          frequency: string
          generated_at: string | null
          next_task_id: string | null
          project_id: string
          task_id: string
          timezone: string
          interval_count: number
          weekdays: number[]
          ends_on: string | null
          max_occurrences: number | null
          occurrence_count: number
          paused: boolean
          skip_next: boolean
        }
        ComputedFields: never
        Insert: {
          frequency: string
          project_id: string
          task_id: string
          timezone?: string
          interval_count?: number
          weekdays?: number[]
          ends_on?: string | null
          max_occurrences?: number | null
          occurrence_count?: number
          paused?: boolean
          skip_next?: boolean
        }
        Update: {
          frequency?: string
          project_id?: string
          task_id?: string
          timezone?: string
          interval_count?: number
          weekdays?: number[]
          ends_on?: string | null
          max_occurrences?: number | null
          occurrence_count?: number
          paused?: boolean
          skip_next?: boolean
        }
        Relationships: []
      }
      projects: {
        Row: {
          archived_at: string | null
          color: string
          created_at: string
          created_by: string | null
          description: string
          due_date: string | null
          health: string | null
          health_note: string
          health_updated_at: string | null
          health_updated_by: string | null
          icon: string
          id: string
          key: string
          name: string
          owner_id: string | null
          sprints_enabled: boolean
          start_date: string | null
          task_counter: number
          updated_at: string
          visibility: Database["public"]["Enums"]["project_visibility"]
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          color?: string
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string | null
          health?: string | null
          health_note?: string
          health_updated_at?: string | null
          health_updated_by?: string | null
          icon?: string
          id?: string
          key: string
          name: string
          owner_id?: string | null
          sprints_enabled?: boolean
          start_date?: string | null
          task_counter?: number
          updated_at?: string
          visibility?: Database["public"]["Enums"]["project_visibility"]
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          color?: string
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string | null
          health?: string | null
          health_note?: string
          health_updated_at?: string | null
          health_updated_by?: string | null
          icon?: string
          id?: string
          key?: string
          name?: string
          owner_id?: string | null
          sprints_enabled?: boolean
          start_date?: string | null
          task_counter?: number
          updated_at?: string
          visibility?: Database["public"]["Enums"]["project_visibility"]
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_health_updated_by_fkey"
            columns: ["health_updated_by"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_owner_id_fkey"
            columns: ["owner_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_workspace_id_fkey"
            columns: ["workspace_id"]
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sprint_events: {
        Row: {
          created_at: string
          done_count: number
          done_points: number
          id: number
          project_id: string
          scope_count: number
          scope_points: number
          sprint_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          done_count: number
          done_points: number
          id?: never
          project_id: string
          scope_count: number
          scope_points: number
          sprint_id: string
        }
        Update: {
          created_at?: string
          done_count?: number
          done_points?: number
          id?: never
          project_id?: string
          scope_count?: number
          scope_points?: number
          sprint_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sprint_events_project_id_fkey"
            columns: ["project_id"]
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sprint_events_sprint_id_fkey"
            columns: ["sprint_id"]
            referencedRelation: "sprints"
            referencedColumns: ["id"]
          },
        ]
      }
      sprints: {
        Row: {
          committed_count: number | null
          committed_points: number | null
          completed_at: string | null
          completed_count: number | null
          completed_points: number | null
          created_at: string
          end_date: string | null
          goal: string
          id: string
          name: string
          project_id: string
          start_date: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["sprint_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          committed_count?: number | null
          committed_points?: number | null
          completed_at?: string | null
          completed_count?: number | null
          completed_points?: number | null
          created_at?: string
          end_date?: string | null
          goal?: string
          id?: string
          name: string
          project_id: string
          start_date?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["sprint_status"]
          updated_at?: string
        }
        Update: {
          committed_count?: number | null
          committed_points?: number | null
          completed_at?: string | null
          completed_count?: number | null
          completed_points?: number | null
          created_at?: string
          end_date?: string | null
          goal?: string
          id?: string
          name?: string
          project_id?: string
          start_date?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["sprint_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sprints_project_id_fkey"
            columns: ["project_id"]
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      storage_deletion_queue: {
        Row: {
          bucket: string
          created_at: string
          id: number
          path: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          created_at?: string
          id?: never
          path: string
        }
        Update: {
          bucket?: string
          created_at?: string
          id?: never
          path?: string
        }
        Relationships: []
      }
      task_assignees: {
        Row: {
          created_at: string
          project_id: string
          task_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          project_id: string
          task_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          project_id?: string
          task_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_assignees_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "task_assignees_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sprint_retrospectives: {
        Row: RetrospectiveRecord
        Insert: Omit<RetrospectiveRecord, 'updated_at' | 'version'> & { updated_at?: string; version?: number }
        Update: Partial<RetrospectiveRecord>
        Relationships: [
          {
            foreignKeyName: 'sprint_retrospectives_sprint_id_project_id_fkey'
            columns: ['sprint_id', 'project_id']
            isOneToOne: true
            referencedRelation: 'sprints'
            referencedColumns: ['id', 'project_id']
          },
          {
            foreignKeyName: 'sprint_retrospectives_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      sprint_retrospective_actions: {
        Row: RetrospectiveActionRecord
        Insert: Omit<RetrospectiveActionRecord, 'created_at'> & { created_at?: string }
        Update: Partial<RetrospectiveActionRecord>
        Relationships: [
          {
            foreignKeyName: 'sprint_retrospective_actions_sprint_id_project_id_fkey'
            columns: ['sprint_id', 'project_id']
            isOneToOne: false
            referencedRelation: 'sprints'
            referencedColumns: ['id', 'project_id']
          },
          {
            foreignKeyName: 'sprint_retrospective_actions_task_id_fkey'
            columns: ['task_id']
            isOneToOne: false
            referencedRelation: 'tasks'
            referencedColumns: ['id']
          },
        ]
      }
      checklist_templates: {
        Row: { id: string; project_id: string; name: string; items: string[]; created_at: string }
        Insert: { id?: string; project_id: string; name: string; items: string[]; created_at?: string }
        Update: { id?: string; project_id?: string; name?: string; items?: string[]; created_at?: string }
        Relationships: [{
          foreignKeyName: 'checklist_templates_project_id_fkey'
          columns: ['project_id']
          isOneToOne: false
          referencedRelation: 'projects'
          referencedColumns: ['id']
        }]
      }
      workspace_search_history: {
        Row: { user_id: string; workspace_id: string; term: string; term_key: string; searched_at: string }
        Insert: { user_id: string; workspace_id: string; term: string; searched_at?: string }
        Update: { user_id?: string; workspace_id?: string; term?: string; searched_at?: string }
        Relationships: [
          {
            foreignKeyName: 'workspace_search_history_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'workspace_search_history_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      project_goals: {
        Row: ProjectGoalRecord
        Insert: Pick<ProjectGoalRecord, 'project_id' | 'title'> & Partial<ProjectGoalRecord>
        Update: Partial<ProjectGoalRecord>
        Relationships: [
          {
            foreignKeyName: 'project_goals_project_id_fkey'
            columns: ['project_id']
            isOneToOne: false
            referencedRelation: 'projects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'project_goals_owner_id_fkey'
            columns: ['owner_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      project_goal_tasks: {
        Row: { goal_id: string; task_id: string }
        Insert: { goal_id: string; task_id: string }
        Update: { goal_id?: string; task_id?: string }
        Relationships: [
          {
            foreignKeyName: 'project_goal_tasks_goal_id_fkey'
            columns: ['goal_id']
            isOneToOne: false
            referencedRelation: 'project_goals'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'project_goal_tasks_task_id_fkey'
            columns: ['task_id']
            isOneToOne: false
            referencedRelation: 'tasks'
            referencedColumns: ['id']
          },
        ]
      }
      project_goal_milestones: {
        Row: { goal_id: string; milestone_id: string }
        Insert: { goal_id: string; milestone_id: string }
        Update: { goal_id?: string; milestone_id?: string }
        Relationships: [
          {
            foreignKeyName: 'project_goal_milestones_goal_id_fkey'
            columns: ['goal_id']
            isOneToOne: false
            referencedRelation: 'project_goals'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'project_goal_milestones_milestone_id_fkey'
            columns: ['milestone_id']
            isOneToOne: false
            referencedRelation: 'milestones'
            referencedColumns: ['id']
          },
        ]
      }
      workspace_audit_events: {
        Row: WorkspaceAuditRecord
        Insert: Omit<WorkspaceAuditRecord, 'id' | 'created_at'> & { created_at?: string }
        Update: Partial<WorkspaceAuditRecord>
        Relationships: [
          {
            foreignKeyName: 'workspace_audit_events_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'workspace_audit_events_actor_id_fkey'
            columns: ['actor_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      project_notification_mutes: {
        Row: { user_id: string; project_id: string; expires_at: string | null }
        Insert: { user_id: string; project_id: string; expires_at?: string | null }
        Update: { user_id?: string; project_id?: string; expires_at?: string | null }
        Relationships: [
          {
            foreignKeyName: 'project_notification_mutes_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'project_notification_mutes_project_id_fkey'
            columns: ['project_id']
            isOneToOne: false
            referencedRelation: 'projects'
            referencedColumns: ['id']
          },
        ]
      }
      task_bookmarks: {
        Row: { user_id: string; task_id: string; created_at: string }
        Insert: { user_id?: string; task_id: string; created_at?: string }
        Update: { user_id?: string; task_id?: string; created_at?: string }
        Relationships: [
          {
            foreignKeyName: 'task_bookmarks_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'task_bookmarks_task_id_fkey'
            columns: ['task_id']
            isOneToOne: false
            referencedRelation: 'tasks'
            referencedColumns: ['id']
          },
        ]
      }
      task_relationships: {
        Row: { source_task_id: string; target_task_id: string; kind: string; created_at: string }
        Insert: { source_task_id: string; target_task_id: string; kind: string; created_at?: string }
        Update: { source_task_id?: string; target_task_id?: string; kind?: string; created_at?: string }
        Relationships: [
          {
            foreignKeyName: 'task_relationships_source_task_id_fkey'
            columns: ['source_task_id']
            isOneToOne: false
            referencedRelation: 'tasks'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'task_relationships_target_task_id_fkey'
            columns: ['target_task_id']
            isOneToOne: false
            referencedRelation: 'tasks'
            referencedColumns: ['id']
          },
        ]
      }
      task_dependencies: {
        Row: {
          blocked_task_id: string
          blocking_task_id: string
          created_at: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          blocked_task_id: string
          blocking_task_id: string
          created_at?: string
          project_id: string
        }
        Update: {
          blocked_task_id?: string
          blocking_task_id?: string
          created_at?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_dependencies_blocked_task_id_project_id_fkey"
            columns: ["blocked_task_id", "project_id"]
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "task_dependencies_blocking_task_id_project_id_fkey"
            columns: ["blocking_task_id", "project_id"]
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      task_labels: {
        Row: {
          created_at: string
          label_id: string
          project_id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          label_id: string
          project_id: string
          task_id: string
        }
        Update: {
          created_at?: string
          label_id?: string
          project_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_labels_label_id_project_id_fkey"
            columns: ["label_id", "project_id"]
            referencedRelation: "labels"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "task_labels_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      task_description_versions: {
        Row: {
          task_id: string
          project_id: string
          content_version: number
          description: Json | null
          description_text: string
          author_id: string | null
          recorded_at: string
        }
        Insert: {
          task_id: string
          project_id: string
          content_version: number
          description?: Json | null
          description_text: string
          author_id?: string | null
          recorded_at?: string
        }
        Update: Partial<Database['public']['Tables']['task_description_versions']['Insert']>
        Relationships: [
          {
            foreignKeyName: 'task_description_versions_author_id_fkey'
            columns: ['author_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'task_description_versions_project_id_fkey'
            columns: ['project_id']
            isOneToOne: false
            referencedRelation: 'projects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'task_description_versions_task_id_fkey'
            columns: ['task_id']
            isOneToOne: false
            referencedRelation: 'tasks'
            referencedColumns: ['id']
          },
        ]
      }
      project_task_forms: {
        Row: {
          project_id: string
          title: string
          description: string
          enabled: boolean
          default_type: Database['public']['Enums']['task_type']
          default_priority: Database['public']['Enums']['task_priority']
          column_id: string | null
          assignee_id: string | null
          description_mode: 'off' | 'optional' | 'required'
          due_mode: 'off' | 'optional' | 'required'
          field_ids: string[]
          required_field_ids: string[]
          updated_at: string
        }
        Insert: Omit<Database['public']['Tables']['project_task_forms']['Row'], 'updated_at'>
        Update: Partial<Omit<Database['public']['Tables']['project_task_forms']['Insert'], 'project_id'>>
        Relationships: [
          {
            foreignKeyName: 'project_task_forms_project_id_fkey'
            columns: ['project_id']
            isOneToOne: true
            referencedRelation: 'projects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'project_task_forms_assignee_id_fkey'
            columns: ['assignee_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'project_task_forms_column_id_project_id_fkey'
            columns: ['column_id', 'project_id']
            isOneToOne: false
            referencedRelation: 'board_columns'
            referencedColumns: ['id', 'project_id']
          },
        ]
      }
      project_notes: {
        Row: {
          id: string
          project_id: string
          title: string
          body: Json | null
          body_text: string
          search_document: unknown
          author_id: string | null
          created_at: string
          updated_at: string
          revision: number
          category: string
          is_pinned: boolean
          archived_at: string | null
          updated_by: string | null
        }
        Insert: {
          project_id: string
          title: string
          body?: Json | null
          body_text?: string
          category?: string
        }
        Update: {
          title?: string
          body?: Json | null
          body_text?: string
          category?: string
          is_pinned?: boolean
          archived_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'project_notes_author_id_fkey'
            columns: ['author_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'project_notes_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'project_notes_project_id_fkey'
            columns: ['project_id']
            isOneToOne: false
            referencedRelation: 'projects'
            referencedColumns: ['id']
          },
        ]
      }
      project_note_versions: {
        Row: NoteVersionRecord
        Insert: NoteVersionRecord
        Update: Partial<NoteVersionRecord>
        Relationships: [
          {
            foreignKeyName: 'project_note_versions_note_id_fkey'
            columns: ['note_id']
            isOneToOne: false
            referencedRelation: 'project_notes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'project_note_versions_editor_id_fkey'
            columns: ['editor_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      tasks: {
        Row: {
          archived_at: string | null
          column_id: string
          completed_at: string | null
          content_version: number
          created_at: string
          created_by: string | null
          description: Json | null
          description_text: string
          due_date: string | null
          estimate_hours: number | null
          id: string
          milestone_id: string | null
          number: number
          parent_task_id: string | null
          position: number
          priority: Database["public"]["Enums"]["task_priority"]
          project_id: string
          reporter_id: string | null
          search: unknown
          sprint_id: string | null
          start_date: string | null
          story_points: number | null
          title: string
          type: Database["public"]["Enums"]["task_type"]
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          column_id: string
          completed_at?: string | null
          content_version?: number
          created_at?: string
          created_by?: string | null
          description?: Json | null
          description_text?: string
          due_date?: string | null
          estimate_hours?: number | null
          id?: string
          milestone_id?: string | null
          number: number
          parent_task_id?: string | null
          position: number
          priority?: Database["public"]["Enums"]["task_priority"]
          project_id: string
          reporter_id?: string | null
          search?: never
          sprint_id?: string | null
          start_date?: string | null
          story_points?: number | null
          title: string
          type?: Database["public"]["Enums"]["task_type"]
          updated_at?: string
          version?: number
        }
        Update: {
          archived_at?: string | null
          column_id?: string
          completed_at?: string | null
          content_version?: number
          created_at?: string
          created_by?: string | null
          description?: Json | null
          description_text?: string
          due_date?: string | null
          estimate_hours?: number | null
          id?: string
          milestone_id?: string | null
          number?: number
          parent_task_id?: string | null
          position?: number
          priority?: Database["public"]["Enums"]["task_priority"]
          project_id?: string
          reporter_id?: string | null
          search?: never
          sprint_id?: string | null
          start_date?: string | null
          story_points?: number | null
          title?: string
          type?: Database["public"]["Enums"]["task_type"]
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "tasks_column_id_project_id_fkey"
            columns: ["column_id", "project_id"]
            referencedRelation: "board_columns"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_milestone_fkey"
            columns: ["milestone_id", "project_id"]
            referencedRelation: "milestones"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_parent_task_id_project_id_fkey"
            columns: ["parent_task_id", "project_id"]
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_reporter_id_fkey"
            columns: ["reporter_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_sprint_id_project_id_fkey"
            columns: ["sprint_id", "project_id"]
            referencedRelation: "sprints"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          dashboard: Json | null
          locale: string | null
          date_format: string
          default_view: string
          density: string
          last_workspace_id: string | null
          time_format: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          dashboard?: Json | null
          locale?: string | null
          date_format?: string
          default_view?: string
          density?: string
          last_workspace_id?: string | null
          time_format?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          dashboard?: Json | null
          locale?: string | null
          date_format?: string
          default_view?: string
          density?: string
          last_workspace_id?: string | null
          time_format?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_preferences_last_workspace_id_fkey"
            columns: ["last_workspace_id"]
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_preferences_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_capacity: {
        Row: {
          updated_at: string
          updated_by: string | null
          weekly_hours: number
          working_days: number[]
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          updated_at?: string
          updated_by?: string | null
          weekly_hours?: number
          working_days?: number[]
          workspace_id: string
        }
        Update: {
          updated_at?: string
          updated_by?: string | null
          weekly_hours?: number
          working_days?: number[]
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_capacity_updated_by_fkey"
            columns: ["updated_by"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_capacity_workspace_id_fkey"
            columns: ["workspace_id"]
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      member_capacity: {
        Row: {
          updated_at: string
          updated_by: string | null
          user_id: string
          weekly_hours: number | null
          working_days: number[] | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          updated_at?: string
          updated_by?: string | null
          user_id: string
          weekly_hours?: number | null
          working_days?: number[] | null
          workspace_id: string
        }
        Update: {
          updated_at?: string
          updated_by?: string | null
          user_id?: string
          weekly_hours?: number | null
          working_days?: number[] | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_capacity_updated_by_fkey"
            columns: ["updated_by"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_capacity_workspace_id_user_id_fkey"
            columns: ["workspace_id", "user_id"]
            referencedRelation: "workspace_members"
            referencedColumns: ["workspace_id", "user_id"]
          },
        ]
      }
      project_allocations: {
        Row: {
          percent: number
          project_id: string
          updated_at: string
          updated_by: string | null
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          percent: number
          project_id: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
          workspace_id: string
        }
        Update: {
          percent?: number
          project_id?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_allocations_project_id_workspace_id_fkey"
            columns: ["project_id", "workspace_id"]
            referencedRelation: "projects"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "project_allocations_updated_by_fkey"
            columns: ["updated_by"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_allocations_workspace_id_user_id_fkey"
            columns: ["workspace_id", "user_id"]
            referencedRelation: "workspace_members"
            referencedColumns: ["workspace_id", "user_id"]
          },
        ]
      }
      availability_exceptions: {
        Row: {
          created_at: string
          created_by: string | null
          end_date: string
          hours_per_day: number
          id: string
          kind: string
          start_date: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          end_date: string
          hours_per_day?: number
          id?: string
          kind?: string
          start_date: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          end_date?: string
          hours_per_day?: number
          id?: string
          kind?: string
          start_date?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "availability_exceptions_created_by_fkey"
            columns: ["created_by"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "availability_exceptions_workspace_id_user_id_fkey"
            columns: ["workspace_id", "user_id"]
            referencedRelation: "workspace_members"
            referencedColumns: ["workspace_id", "user_id"]
          },
        ]
      }
      workspace_holidays: {
        Row: {
          created_at: string
          created_by: string | null
          day: string
          id: string
          name: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          day: string
          id?: string
          name: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          day?: string
          id?: string
          name?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_holidays_workspace_id_fkey"
            columns: ["workspace_id"]
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          declined_at: string | null
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          revoked_at: string | null
          role: Database["public"]["Enums"]["workspace_role"]
          token_hash: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          declined_at?: string | null
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["workspace_role"]
          token_hash: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          declined_at?: string | null
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["workspace_role"]
          token_hash?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_invitations_invited_by_fkey"
            columns: ["invited_by"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_invitations_workspace_id_fkey"
            columns: ["workspace_id"]
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_members: {
        Row: {
          created_at: string
          role: Database["public"]["Enums"]["workspace_role"]
          updated_at: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          role?: Database["public"]["Enums"]["workspace_role"]
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          role?: Database["public"]["Enums"]["workspace_role"]
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          archived_at: string | null
          color: string
          created_at: string
          created_by: string | null
          default_project_visibility: Database["public"]["Enums"]["project_visibility"]
          icon: string
          id: string
          is_personal: boolean
          logo_path: string | null
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          color?: string
          created_at?: string
          created_by?: string | null
          default_project_visibility?: Database["public"]["Enums"]["project_visibility"]
          icon?: string
          id?: string
          is_personal?: boolean
          logo_path?: string | null
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          color?: string
          created_at?: string
          created_by?: string | null
          default_project_visibility?: Database["public"]["Enums"]["project_visibility"]
          icon?: string
          id?: string
          is_personal?: boolean
          logo_path?: string | null
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspaces_created_by_fkey"
            columns: ["created_by"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      update_workspace_search_history: {
        Args: { p_workspace: string; p_term: string | null }
        Returns: undefined
      }
      export_workspace_data: {
        Args: { p_workspace: string; p_dataset: string; p_after?: string; p_project?: string; p_from?: string; p_to?: string }
        Returns: { cursor: string; data: Json }[]
      }
      get_workspace_portfolio: {
        Args: {
          p_workspace: string
          p_today: string
          p_query?: string
          p_health?: string
          p_sort?: string
          p_group_health?: boolean
          p_offset?: number
        }
        Returns: Json
      }
      get_project_goals: {
        Args: { p_project: string; p_status?: string; p_archived?: boolean; p_offset?: number; p_limit?: number; p_goal?: string }
        Returns: Json
      }
      save_project_goal: {
        Args: {
          p_project: string
          p_id: string | null
          p_version: number | null
          p_title: string
          p_description: string
          p_owner: string | null
          p_start: string | null
          p_target: string | null
          p_status: string
          p_mode: string
          p_progress: number
          p_tasks: string[]
          p_milestones: string[]
        }
        Returns: string
      }
      set_project_goal_archived: {
        Args: { p_goal: string; p_version: number; p_archived: boolean }
        Returns: undefined
      }
      restore_project_note_revision: {
        Args: { p_note: string; p_revision: number; p_expected: number }
        Returns: undefined
      }
      set_project_notification_mute: {
        Args: { p_project: string; p_hours: number | null }
        Returns: undefined
      }
      configure_task_recurrence: {
        Args: {
          p_task: string
          p_frequency: string | null
          p_interval: number
          p_weekdays: number[]
          p_ends_on: string | null
          p_max: number | null
          p_paused: boolean
          p_skip_next: boolean
          p_timezone: string
        }
        Returns: string | null
      }
      preview_task_recurrence: { Args: { p_task: string }; Returns: string[] }
      get_project_files: {
        Args: { p_project: string; p_query?: string; p_type?: string; p_sort?: string; p_offset?: number }
        Returns: {
          id: string
          task_id: string
          task_number: number
          task_title: string
          uploader_name: string | null
          file_name: string
          mime_type: string
          size_bytes: number
          created_at: string
          storage_path: string
        }[]
      }
      get_personal_tasks: {
        Args: {
          p_workspace: string
          p_today: string
          p_collection?: string
          p_bucket?: string
          p_project?: string
          p_priority?: Database['public']['Enums']['task_priority']
          p_type?: Database['public']['Enums']['task_type']
          p_from?: string
          p_to?: string
          p_query?: string
          p_sort?: string
          p_offset?: number
        }
        Returns: Json
      }
      set_task_bookmark: { Args: { p_task: string; p_enabled: boolean }; Returns: undefined }
      save_sprint_retrospective: {
        Args: { p_sprint: string; p_went_well: string; p_improve: string; p_action_notes: string; p_version: number }
        Returns: number
      }
      create_retrospective_task: {
        Args: { p_sprint: string; p_action: string; p_title: string }
        Returns: string | null
      }
      add_checklist_item: { Args: { p_task: string; p_content: string }; Returns: undefined }
      save_checklist_template: { Args: { p_task: string; p_name: string }; Returns: string }
      append_task_checklist: {
        Args: { p_task: string; p_source?: string; p_template?: string }
        Returns: number
      }
      convert_checklist_item: { Args: { p_task: string; p_item: string }; Returns: string }
      get_task_relationships: {
        Args: { p_task: string }
        Returns: {
          source_task_id: string
          target_task_id: string
          kind: 'blocks' | 'relates' | 'duplicates'
          id: string
          project_id: string
          project_key: string
          number: number
          title: string
          completed_at: string | null
          can_remove: boolean
        }[]
      }
      search_relationship_tasks: {
        Args: { p_task: string; p_query: string; p_same_project: boolean; p_has_checklist?: boolean }
        Returns: { id: string; project_id: string; project_key: string; number: number; title: string }[]
      }
      set_task_relationship: {
        Args: { p_source: string; p_target: string; p_kind: 'blocks' | 'relates' | 'duplicates'; p_enabled: boolean }
        Returns: undefined
      }
      submit_project_task_form: {
        Args: {
          p_project: string
          p_submission: string
          p_form_version: string
          p_title: string
          p_description: string
          p_due: string | null
          p_fields: Json
        }
        Returns: string
      }
      export_workspace_rows: {
        Args: { p_workspace: string; p_dataset: string; p_after?: string; p_project?: string }
        Returns: { cursor: string; data: Json }[]
      }
      search_workspace_items: {
        Args: { p_workspace: string; p_query: string }
        Returns: { kind: string; id: string; project_id: string; title: string; project_name: string }[]
      }
      move_checklist_item: {
        Args: { p_task: string; p_item: string; p_direction: number }
        Returns: undefined
      }
      set_task_fields: {
        Args: {
          p_task: string
          p_values: Json
        }
        Returns: undefined
      }
      reorder_custom_fields: {
        Args: {
          p_project: string
          p_ids: string[]
        }
        Returns: undefined
      }
      get_project_fields: {
        Args: {
          p_project: string
        }
        Returns: Json
      }
      set_task_reminder: {
        Args: {
          p_task: string
          p_kind: string
          p_at?: string
          p_days_before?: number
          p_time?: string
          p_timezone?: string
          p_note?: string
          p_id?: string
        }
        Returns: {
          at_time: string | null
          created_at: string
          days_before: number | null
          delivered_at: string | null
          id: string
          kind: string
          note: string
          project_id: string
          remind_at: string | null
          task_id: string
          timezone: string
          updated_at: string
          user_id: string
        }
      }
      run_task_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      deliver_my_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_my_reminders: {
        Args: {
          p_workspace: string
        }
        Returns: Json
      }
      request_approval: {
        Args: {
          p_task: string
          p_approvers: string[]
          p_note?: string
        }
        Returns: string
      }
      decide_approval: {
        Args: {
          p_approval: string
          p_approve: boolean
          p_comment?: string
        }
        Returns: string
      }
      cancel_approval: {
        Args: {
          p_approval: string
        }
        Returns: undefined
      }
      get_task_approvals: {
        Args: {
          p_task: string
        }
        Returns: Json
      }
      get_my_approvals: {
        Args: {
          p_workspace: string
        }
        Returns: Json
      }
      record_task_view: {
        Args: {
          p_task: string
        }
        Returns: undefined
      }
      get_pending_notification_digest: {
        Args: { p_user: string }
        Returns: Database['public']['Tables']['notifications']['Row'][]
      }
      get_recent_tasks: {
        Args: {
          p_workspace: string
          p_limit?: number
        }
        Returns: Json
      }
      get_workspace_timeline: {
        Args: {
          p_workspace: string
          p_from: string
          p_to: string
          p_projects?: string[]
          p_assignee?: string
          p_priority?: Database["public"]["Enums"]["task_priority"]
          p_category?: Database["public"]["Enums"]["column_category"]
          p_milestone?: string
          p_include_completed?: boolean
        }
        Returns: Json
      }
      get_weekly_summary: {
        Args: {
          p_workspace: string
          p_from: string
          p_to: string
          p_timezone?: string
        }
        Returns: Json
      }
      run_due_automations: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      move_tasks_to_project: {
        Args: {
          p_tasks: string[]
          p_project: string
          p_column?: string
          p_options?: Json
        }
        Returns: Json
      }
      preview_task_move: {
        Args: {
          p_tasks: string[]
          p_project: string
          p_column?: string
          p_options?: Json
        }
        Returns: Json
      }
      bulk_edit_tasks: {
        Args: {
          p_ids: string[]
          p_changes: Json
        }
        Returns: number
      }
      save_project_as_template: {
        Args: {
          p_project: string
          p_name: string
          p_description?: string
          p_include_tasks?: boolean
          p_include_descriptions?: boolean
        }
        Returns: string
      }
      create_project_from_custom_template: {
        Args: {
          p_template: string
          p_name: string
          p_key: string
          p_description?: string
          p_icon?: string
          p_color?: string
          p_visibility?: Database["public"]["Enums"]["project_visibility"]
          p_start_date?: string
          p_due_date?: string
        }
        Returns: string
      }
      bulk_update_tasks: {
        Args: {
          p_archive?: boolean
          p_assignee?: string
          p_column?: string
          p_ids: string[]
          p_milestone?: string
          p_priority?: Database["public"]["Enums"]["task_priority"]
          p_set_milestone?: boolean
          p_set_sprint?: boolean
          p_sprint?: string
        }
        Returns: number
      }
      change_member_role: {
        Args: {
          p_role: Database["public"]["Enums"]["workspace_role"]
          p_user: string
          p_workspace: string
        }
        Returns: undefined
      }
      complete_sprint: {
        Args: { p_move_to?: string; p_sprint: string }
        Returns: undefined
      }
      create_invitation: {
        Args: {
          p_email: string
          p_role?: Database["public"]["Enums"]["workspace_role"]
          p_workspace: string
        }
        Returns: Json
      }
      create_project_from_template: {
        Args: {
          p_template: string
          p_workspace: string
          p_name: string
          p_key: string
          p_description?: string
          p_icon?: string
          p_color?: string
          p_visibility?: Database["public"]["Enums"]["project_visibility"]
          p_start_date?: string
          p_due_date?: string
        }
        Returns: string
      }
      import_tasks: {
        Args:
          | { p_project: string; p_rows: Json; p_with_milestones?: boolean }
          | { p_project: string; p_rows: Json; p_with_milestones: boolean; p_with_fields: boolean }
        Returns: number
      }
      create_project: {
        Args: {
          p_color?: string
          p_description?: string
          p_due_date?: string
          p_icon?: string
          p_key: string
          p_name: string
          p_sprints?: boolean
          p_start_date?: string
          p_visibility?: Database["public"]["Enums"]["project_visibility"]
          p_workspace: string
        }
        Returns: string
      }
      create_task_from_template: {
        Args: {
          p_assignees?: string[]
          p_column?: string
          p_due_date?: string
          p_milestone?: string
          p_priority?: Database["public"]["Enums"]["task_priority"]
          p_project: string
          p_set_milestone?: boolean
          p_template: string
          p_title?: string
          p_type?: Database["public"]["Enums"]["task_type"]
        }
        Returns: {
          archived_at: string | null
          column_id: string
          completed_at: string | null
          content_version: number
          created_at: string
          created_by: string | null
          description: Json | null
          description_text: string
          due_date: string | null
          estimate_hours: number | null
          id: string
          number: number
          parent_task_id: string | null
          position: number
          priority: Database["public"]["Enums"]["task_priority"]
          project_id: string
          reporter_id: string | null
          search: unknown
          sprint_id: string | null
          start_date: string | null
          story_points: number | null
          title: string
          type: Database["public"]["Enums"]["task_type"]
          updated_at: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_task: {
        Args: {
          p_assignees?: string[]
          p_column?: string
          p_due_date?: string
          p_milestone?: string
          p_parent?: string
          p_priority?: Database["public"]["Enums"]["task_priority"]
          p_project: string
          p_sprint?: string
          p_title: string
          p_type?: Database["public"]["Enums"]["task_type"]
        }
        Returns: {
          archived_at: string | null
          column_id: string
          completed_at: string | null
          content_version: number
          created_at: string
          created_by: string | null
          description: Json | null
          description_text: string
          due_date: string | null
          estimate_hours: number | null
          id: string
          number: number
          parent_task_id: string | null
          position: number
          priority: Database["public"]["Enums"]["task_priority"]
          project_id: string
          reporter_id: string | null
          search: unknown
          sprint_id: string | null
          start_date: string | null
          story_points: number | null
          title: string
          type: Database["public"]["Enums"]["task_type"]
          updated_at: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_workspace: {
        Args: { p_color?: string; p_icon?: string; p_name: string }
        Returns: string
      }
      delete_column: {
        Args: { p_column: string; p_target?: string }
        Returns: undefined
      }
      delete_workspace: { Args: { p_workspace: string }; Returns: undefined }
      duplicate_project: {
        Args: { p_key: string; p_name: string; p_project: string }
        Returns: string
      }
      duplicate_task: {
        Args: { p_task: string }
        Returns: {
          archived_at: string | null
          column_id: string
          completed_at: string | null
          content_version: number
          created_at: string
          created_by: string | null
          description: Json | null
          description_text: string
          due_date: string | null
          estimate_hours: number | null
          id: string
          number: number
          parent_task_id: string | null
          position: number
          priority: Database["public"]["Enums"]["task_priority"]
          project_id: string
          reporter_id: string | null
          search: unknown
          sprint_id: string | null
          start_date: string | null
          story_points: number | null
          title: string
          type: Database["public"]["Enums"]["task_type"]
          updated_at: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      get_analytics: { Args: { p_project: string }; Returns: Json }
      get_board: { Args: { p_project: string }; Returns: Json }
      get_burndown: { Args: { p_sprint: string }; Returns: Json }
      get_context: { Args: Record<PropertyKey, never>; Returns: Json }
      get_home: { Args: { p_workspace: string }; Returns: Json }
      get_invitation: { Args: { p_token: string }; Returns: Json }
      get_members: { Args: { p_workspace: string }; Returns: Json }
      get_my_tasks: { Args: { p_workspace: string }; Returns: Json }
      get_task: { Args: { p_task: string }; Returns: Json }
      get_active_timer: { Args: Record<PropertyKey, never>; Returns: Json }
      get_my_time_page: {
        Args: {
          p_workspace: string
          p_from: string
          p_to: string
          p_project?: string
          p_before_day?: string
          p_before_created?: string
          p_before_id?: string
        }
        Returns: Json
      }
      get_my_time_report: {
        Args: { p_workspace: string; p_from: string; p_to: string }
        Returns: Json
      }
      get_my_time: {
        Args: { p_from: string; p_to: string; p_workspace: string }
        Returns: Json
      }
      get_project_time: {
        Args: { p_from?: string; p_project: string; p_to?: string }
        Returns: Json
      }
      get_task_time: { Args: { p_task: string }; Returns: Json }
      get_workload: {
        Args: { p_from: string; p_project?: string; p_to: string; p_workspace: string }
        Returns: Json
      }
      set_member_capacity: {
        Args: { p_user: string; p_weekly_hours?: number; p_working_days?: number[]; p_workspace: string }
        Returns: undefined
      }
      set_project_allocation: {
        Args: { p_percent?: number; p_project: string; p_user: string }
        Returns: undefined
      }
      set_workspace_capacity: {
        Args: { p_weekly_hours: number; p_working_days: number[]; p_workspace: string }
        Returns: undefined
      }
      save_task_as_template: {
        Args: { p_name: string; p_task: string; p_workspace_wide?: boolean }
        Returns: {
          archived_at: string | null
          checklist: string[]
          created_at: string
          created_by: string | null
          description: Json | null
          description_text: string
          estimate_hours: number | null
          id: string
          label_colors: string[]
          label_names: string[]
          name: string
          priority: Database["public"]["Enums"]["task_priority"]
          project_id: string | null
          story_points: number | null
          subtasks: string[]
          title: string
          type: Database["public"]["Enums"]["task_type"]
          updated_at: string
          workspace_id: string
        }
        SetofOptions: {
          from: "*"
          to: "task_templates"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      start_timer: {
        Args: { p_task: string; p_timezone?: string }
        Returns: {
          created_at: string
          description: string
          duration_seconds: number | null
          ended_at: string | null
          id: string
          project_id: string
          source: string
          started_at: string | null
          task_id: string
          updated_at: string
          user_id: string | null
          work_date: string
        }
      }
      stop_timer: {
        Args: { p_entry: string }
        Returns: {
          created_at: string
          description: string
          duration_seconds: number | null
          ended_at: string | null
          id: string
          project_id: string
          source: string
          started_at: string | null
          task_id: string
          updated_at: string
          user_id: string | null
          work_date: string
        }
      }
      list_orphan_attachment_objects: { Args: { p_limit?: number }; Returns: string[] }
      list_projects: { Args: { p_workspace: string }; Returns: Json }
      move_column: {
        Args: { p_before?: string; p_column: string }
        Returns: undefined
      }
      move_task: {
        Args: { p_before?: string; p_column: string; p_task: string }
        Returns: {
          archived_at: string | null
          column_id: string
          completed_at: string | null
          content_version: number
          created_at: string
          created_by: string | null
          description: Json | null
          description_text: string
          due_date: string | null
          estimate_hours: number | null
          id: string
          number: number
          parent_task_id: string | null
          position: number
          priority: Database["public"]["Enums"]["task_priority"]
          project_id: string
          reporter_id: string | null
          search: unknown
          sprint_id: string | null
          start_date: string | null
          story_points: number | null
          title: string
          type: Database["public"]["Enums"]["task_type"]
          updated_at: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      my_invitations: { Args: Record<PropertyKey, never>; Returns: Json }
      get_task_cards: {
        Args: { p_project: string; p_ids: string[]; p_column?: string }
        Returns: Json
      }
      ensure_account: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      prepare_account_deletion: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      remove_member: {
        Args: { p_user: string; p_workspace: string }
        Returns: undefined
      }
      respond_to_invitation: {
        Args: { p_accept: boolean; p_invitation?: string; p_token?: string }
        Returns: string
      }
      revoke_invitation: { Args: { p_invitation: string }; Returns: undefined }
      run_deadline_notifications: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      search_workspace: {
        Args: { p_query: string; p_workspace: string }
        Returns: Json
      }
      set_workspace_archived: {
        Args: { p_archived: boolean; p_workspace: string }
        Returns: undefined
      }
      start_sprint: { Args: { p_sprint: string }; Returns: undefined }
      transfer_ownership: {
        Args: { p_user: string; p_workspace: string }
        Returns: undefined
      }
    }
    Enums: {
      column_category: "backlog" | "unstarted" | "started" | "completed"
      notification_type:
        | "task_assigned"
        | "task_mentioned"
        | "comment_added"
        | "status_changed"
        | "workspace_invitation"
        | "deadline_upcoming"
        | "task_overdue"
        | "sprint_update"
        | "task_updated"
        | "task_reminder"
        | "approval_requested"
        | "approval_decided"
        | "automation"
      project_visibility: "workspace" | "restricted"
      sprint_status: "planned" | "active" | "completed"
      task_priority: "none" | "low" | "medium" | "high" | "urgent"
      task_type: "task" | "bug" | "story" | "feature" | "epic" | "improvement"
      workspace_role: "owner" | "admin" | "member" | "viewer"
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
    Enums: {
      column_category: ["backlog", "unstarted", "started", "completed"],
      notification_type: [
        "task_assigned",
        "task_mentioned",
        "comment_added",
        "status_changed",
        "workspace_invitation",
        "deadline_upcoming",
        "task_overdue",
        "sprint_update",
        "task_updated",
        "task_reminder",
        "approval_requested",
        "approval_decided",
        "automation",
      ],
      project_visibility: ["workspace", "restricted"],
      sprint_status: ["planned", "active", "completed"],
      task_priority: ["none", "low", "medium", "high", "urgent"],
      task_type: ["task", "bug", "story", "feature", "epic", "improvement"],
      workspace_role: ["owner", "admin", "member", "viewer"],
    },
  },
} as const
