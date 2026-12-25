
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '17.1'
  }
  "public": {
          Tables: {
            "app_settings": {
                  Row: {
                    "created_at": string,"key": string,"updated_at": string,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"key": string,"updated_at"?: string,"value": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"key"?: string,"updated_at"?: string,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"item_metrics": {
                  Row: {
                    "captured_at": string,"comments": number | null,"created_at": string,"id": string,"item_id": string,"likes": number | null,"scan_id": string,"views": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "captured_at": string,"comments"?: number | null,"created_at"?: string,"id"?: string,"item_id": string,"likes"?: number | null,"scan_id": string,"views"?: number | null
                  }
                  Update: {
                    "captured_at"?: string,"comments"?: number | null,"created_at"?: string,"id"?: string,"item_id"?: string,"likes"?: number | null,"scan_id"?: string,"views"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "item_metrics_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "item_metrics_scan_id_fkey"
      columns: ["scan_id"]
isOneToOne: false
      referencedRelation: "scans"
      referencedColumns: ["id"]
    }
                  ]
                },"item_niche_candidates": {
                  Row: {
                    "created_at": string,"item_id": string,"matched_term": string | null,"niche_id": string,"reason": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"item_id": string,"matched_term"?: string | null,"niche_id": string,"reason": string
                  }
                  Update: {
                    "created_at"?: string,"item_id"?: string,"matched_term"?: string | null,"niche_id"?: string,"reason"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "item_niche_candidates_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "item_niche_candidates_niche_id_fkey"
      columns: ["niche_id"]
isOneToOne: false
      referencedRelation: "niches"
      referencedColumns: ["id"]
    }
                  ]
                },"item_scores": {
                  Row: {
                    "computed_at": string,"created_at": string,"hot_level": string,"hot_score": number,"item_id": string,"niche_id": string,"scan_id": string,"score_breakdown": Json
                  }
                  ComputedFields: never
                  Insert: {
                    "computed_at": string,"created_at"?: string,"hot_level": string,"hot_score": number,"item_id": string,"niche_id": string,"scan_id": string,"score_breakdown": Json
                  }
                  Update: {
                    "computed_at"?: string,"created_at"?: string,"hot_level"?: string,"hot_score"?: number,"item_id"?: string,"niche_id"?: string,"scan_id"?: string,"score_breakdown"?: Json
                  }
                  Relationships: [
                    {
      foreignKeyName: "item_scores_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "item_scores_niche_id_fkey"
      columns: ["niche_id"]
isOneToOne: false
      referencedRelation: "niches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "item_scores_scan_id_fkey"
      columns: ["scan_id"]
isOneToOne: false
      referencedRelation: "scans"
      referencedColumns: ["id"]
    }
                  ]
                },"items": {
                  Row: {
                    "author_id": string | null,"author_name": string | null,"created_at": string,"description": string | null,"duration_seconds": number | null,"first_seen_scan_id": string | null,"id": string,"last_seen_at": string,"metrics_available": boolean,"published_at": string,"raw": Json | null,"source_id": string,"source_type": string,"thumbnail_url": string | null,"title": string,"updated_at": string,"url": string,"youtube_category_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"author_name"?: string | null,"created_at"?: string,"description"?: string | null,"duration_seconds"?: number | null,"first_seen_scan_id"?: string | null,"id"?: string,"last_seen_at": string,"metrics_available": boolean,"published_at": string,"raw"?: Json | null,"source_id": string,"source_type": string,"thumbnail_url"?: string | null,"title": string,"updated_at"?: string,"url": string,"youtube_category_id"?: string | null
                  }
                  Update: {
                    "author_id"?: string | null,"author_name"?: string | null,"created_at"?: string,"description"?: string | null,"duration_seconds"?: number | null,"first_seen_scan_id"?: string | null,"id"?: string,"last_seen_at"?: string,"metrics_available"?: boolean,"published_at"?: string,"raw"?: Json | null,"source_id"?: string,"source_type"?: string,"thumbnail_url"?: string | null,"title"?: string,"updated_at"?: string,"url"?: string,"youtube_category_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "items_first_seen_scan_id_fkey"
      columns: ["first_seen_scan_id"]
isOneToOne: false
      referencedRelation: "scans"
      referencedColumns: ["id"]
    }
                  ]
                },"niche_keywords": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"niche_id": string,"priority": string,"term": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": string,"niche_id": string,"priority"?: string,"term": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"niche_id"?: string,"priority"?: string,"term"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "niche_keywords_niche_id_fkey"
      columns: ["niche_id"]
isOneToOne: false
      referencedRelation: "niches"
      referencedColumns: ["id"]
    }
                  ]
                },"niche_rss_feeds": {
                  Row: {
                    "created_at": string,"enabled": boolean,"id": string,"name": string,"niche_id": string,"updated_at": string,"url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"enabled"?: boolean,"id"?: string,"name": string,"niche_id": string,"updated_at"?: string,"url": string
                  }
                  Update: {
                    "created_at"?: string,"enabled"?: boolean,"id"?: string,"name"?: string,"niche_id"?: string,"updated_at"?: string,"url"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "niche_rss_feeds_niche_id_fkey"
      columns: ["niche_id"]
isOneToOne: false
      referencedRelation: "niches"
      referencedColumns: ["id"]
    }
                  ]
                },"niches": {
                  Row: {
                    "created_at": string,"enabled": boolean,"id": string,"name": string,"relevance_min": number | null,"slug": string,"threshold_digest": number | null,"threshold_instant": number | null,"updated_at": string,"youtube_category_ids": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"enabled"?: boolean,"id"?: string,"name": string,"relevance_min"?: number | null,"slug": string,"threshold_digest"?: number | null,"threshold_instant"?: number | null,"updated_at"?: string,"youtube_category_ids"?: (string)[]
                  }
                  Update: {
                    "created_at"?: string,"enabled"?: boolean,"id"?: string,"name"?: string,"relevance_min"?: number | null,"slug"?: string,"threshold_digest"?: number | null,"threshold_instant"?: number | null,"updated_at"?: string,"youtube_category_ids"?: (string)[]
                  }
                  Relationships: [
                    
                  ]
                },"quota_usage": {
                  Row: {
                    "created_at": string,"id": string,"keyword": string | null,"operation": string,"quota_date": string,"scan_id": string | null,"source_type": string,"units": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"keyword"?: string | null,"operation": string,"quota_date": string,"scan_id"?: string | null,"source_type": string,"units": number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"keyword"?: string | null,"operation"?: string,"quota_date"?: string,"scan_id"?: string | null,"source_type"?: string,"units"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "quota_usage_scan_id_fkey"
      columns: ["scan_id"]
isOneToOne: false
      referencedRelation: "scans"
      referencedColumns: ["id"]
    }
                  ]
                },"scans": {
                  Row: {
                    "created_at": string,"error_summary": string | null,"finished_at": string | null,"id": string,"job": string,"started_at": string,"stats": NonNullable<Json>,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"error_summary"?: string | null,"finished_at"?: string | null,"id"?: string,"job": string,"started_at": string,"stats"?: NonNullable<Json>,"status": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"error_summary"?: string | null,"finished_at"?: string | null,"id"?: string,"job"?: string,"started_at"?: string,"stats"?: NonNullable<Json>,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"source_health": {
                  Row: {
                    "alerted_at": string | null,"consecutive_failures": number,"created_at": string,"last_error": string | null,"last_failure_at": string | null,"last_success_at": string | null,"source_key": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alerted_at"?: string | null,"consecutive_failures"?: number,"created_at"?: string,"last_error"?: string | null,"last_failure_at"?: string | null,"last_success_at"?: string | null,"source_key": string,"updated_at"?: string
                  }
                  Update: {
                    "alerted_at"?: string | null,"consecutive_failures"?: number,"created_at"?: string,"last_error"?: string | null,"last_failure_at"?: string | null,"last_success_at"?: string | null,"source_key"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"topic_items": {
                  Row: {
                    "created_at": string,"item_id": string,"matched_item_id": string | null,"similarity": number | null,"topic_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"item_id": string,"matched_item_id"?: string | null,"similarity"?: number | null,"topic_id": string
                  }
                  Update: {
                    "created_at"?: string,"item_id"?: string,"matched_item_id"?: string | null,"similarity"?: number | null,"topic_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "topic_items_item_id_fkey"
      columns: ["item_id"]
isOneToOne: true
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "topic_items_matched_item_id_fkey"
      columns: ["matched_item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "topic_items_topic_id_fkey"
      columns: ["topic_id"]
isOneToOne: false
      referencedRelation: "topics"
      referencedColumns: ["id"]
    }
                  ]
                },"topic_scores": {
                  Row: {
                    "computed_at": string,"created_at": string,"hot_level": string,"hot_score": number,"niche_id": string,"scan_id": string,"score_breakdown": Json,"topic_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "computed_at": string,"created_at"?: string,"hot_level": string,"hot_score": number,"niche_id": string,"scan_id": string,"score_breakdown": Json,"topic_id": string
                  }
                  Update: {
                    "computed_at"?: string,"created_at"?: string,"hot_level"?: string,"hot_score"?: number,"niche_id"?: string,"scan_id"?: string,"score_breakdown"?: Json,"topic_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "topic_scores_niche_id_fkey"
      columns: ["niche_id"]
isOneToOne: false
      referencedRelation: "niches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "topic_scores_scan_id_fkey"
      columns: ["scan_id"]
isOneToOne: false
      referencedRelation: "scans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "topic_scores_topic_id_fkey"
      columns: ["topic_id"]
isOneToOne: false
      referencedRelation: "topics"
      referencedColumns: ["id"]
    }
                  ]
                },"topics": {
                  Row: {
                    "created_at": string,"first_seen_at": string,"id": string,"item_count": number,"last_updated_at": string,"source_coverage": number,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"first_seen_at": string,"id"?: string,"item_count": number,"last_updated_at": string,"source_coverage": number,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"first_seen_at"?: string,"id"?: string,"item_count"?: number,"last_updated_at"?: string,"source_coverage"?: number,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "apply_niche_seed":
{ Args: { "plan": Json }; Returns: undefined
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
