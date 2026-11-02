export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type AppRole = "admin" | "user";
export type AccountStatus = "active" | "inactive";
export type ComparisonStatus = "draft" | "processing" | "completed" | "failed" | "cancelled";
export type ComparisonFileType = "legacy" | "target" | "mapping" | "export";
export type FileUploadStatus = "pending" | "uploaded" | "failed" | "deleted";
export type ComparisonRecordStatus =
  | "fully_matched"
  | "mismatched"
  | "missing_in_legacy"
  | "missing_in_target";

type Indexed<T> = T & Record<string, unknown>;

type Table<TRow, TInsert = Partial<TRow>, TUpdate = Partial<TRow>> = {
  Row: Indexed<TRow>;
  Insert: Indexed<TInsert>;
  Update: Indexed<TUpdate>;
  Relationships: [];
};

export interface ProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  role: AppRole;
  status: AccountStatus;
  invited_by: string | null;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MappingConfigRow {
  id: string;
  name: string;
  description: string | null;
  owner_id: string;
  is_shared: boolean;
  source_headers: Json;
  target_headers: Json;
  mappings: Json;
  primary_key_config: Json;
  normalization_config: Json;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface ComparisonRow {
  id: string;
  created_by: string;
  name: string;
  status: ComparisonStatus;
  legacy_sheet_name: string | null;
  target_sheet_name: string | null;
  mapping_config_id: string | null;
  mapping_snapshot: Json;
  primary_key_config: Json;
  normalization_config: Json;
  summary: Json;
  legacy_row_count: number;
  target_row_count: number;
  fully_matched_count: number;
  mismatched_count: number;
  missing_in_legacy_count: number;
  missing_in_target_count: number;
  mismatched_cells_count: number;
  match_percentage: number;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  results_expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ComparisonFileRow {
  id: string;
  comparison_id: string;
  uploaded_by: string;
  file_type: ComparisonFileType;
  upload_status: FileUploadStatus;
  original_filename: string;
  object_key: string;
  content_type: string | null;
  file_extension: string | null;
  file_size_bytes: number | null;
  sheet_name: string | null;
  row_count: number | null;
  column_count: number | null;
  metadata: Json;
  uploaded_at: string | null;
  expires_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ComparisonResultRow {
  id: string;
  comparison_id: string;
  record_key: Json;
  record_key_hash: string;
  record_key_text: string;
  status: ComparisonRecordStatus;
  legacy_values: Json;
  target_values: Json;
  mismatched_columns: string[];
  metadata: Json;
  created_at: string;
}

export interface AuditLogRow {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Json;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface InvitationRow {
  id: string;
  email: string;
  role: AppRole;
  invited_by: string | null;
  accepted_at: string | null;
  created_at: string;
}

export interface Database {
  public: {
    Tables: {
      profiles: Table<ProfileRow, { id: string; email: string } & Partial<ProfileRow>, Partial<ProfileRow>>;
      mapping_configs: Table<
        MappingConfigRow,
        { name: string; owner_id: string } & Partial<MappingConfigRow>,
        Partial<MappingConfigRow>
      >;
      comparisons: Table<
        ComparisonRow,
        { created_by: string; name: string } & Partial<ComparisonRow>,
        Partial<ComparisonRow>
      >;
      comparison_files: Table<
        ComparisonFileRow,
        {
          comparison_id: string;
          uploaded_by: string;
          file_type: ComparisonFileType;
          original_filename: string;
          object_key: string;
        } & Partial<ComparisonFileRow>,
        Partial<ComparisonFileRow>
      >;
      comparison_results: Table<
        ComparisonResultRow,
        {
          comparison_id: string;
          record_key: Json;
          record_key_hash: string;
          record_key_text: string;
          status: ComparisonRecordStatus;
        } & Partial<ComparisonResultRow>,
        Partial<ComparisonResultRow>
      >;
      audit_logs: Table<
        AuditLogRow,
        { action: string } & Partial<AuditLogRow>,
        Partial<AuditLogRow>
      >;
      invitations: Table<
        InvitationRow,
        { email: string } & Partial<InvitationRow>,
        Partial<InvitationRow>
      >;
      auth_grants: Table<
        { email: string; grant_type: string; consumed_at: string },
        { email: string; grant_type: string },
        { grant_type?: string }
      >;
    };
    Views: Record<string, never>;
    Functions: {
      dashboard_comparison_totals: {
        Args: Record<string, never>;
        Returns: Json;
      };
      is_admin: { Args: Record<string, never>; Returns: boolean };
      is_active_user: { Args: Record<string, never>; Returns: boolean };
    };
    Enums: {
      app_role: AppRole;
      account_status: AccountStatus;
      comparison_status: ComparisonStatus;
      comparison_record_status: ComparisonRecordStatus;
      comparison_file_type: ComparisonFileType;
      file_upload_status: FileUploadStatus;
    };
    CompositeTypes: Record<string, never>;
  };
}
