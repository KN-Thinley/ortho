export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string;
          actor: string | null;
          at: string;
          id: number;
          new_data: Json | null;
          old_data: Json | null;
          row_id: string;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor?: string | null;
          at?: string;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          row_id: string;
          table_name: string;
        };
        Update: {
          action?: string;
          actor?: string | null;
          at?: string;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          row_id?: string;
          table_name?: string;
        };
        Relationships: [];
      };
      contributor_dialects: {
        Row: {
          dialect_id: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          dialect_id: number;
          user_id: string;
        };
        Update: {
          dialect_id?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contributor_dialects_dialect_id_fkey";
            columns: ["dialect_id"];
            isOneToOne: false;
            referencedRelation: "dialects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contributor_dialects_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      dialect_entry_counters: {
        Row: {
          dialect_id: number;
          last_no: number;
        };
        ComputedFields: never;
        Insert: {
          dialect_id: number;
          last_no: number;
        };
        Update: {
          dialect_id?: number;
          last_no?: number;
        };
        Relationships: [
          {
            foreignKeyName: "dialect_entry_counters_dialect_id_fkey";
            columns: ["dialect_id"];
            isOneToOne: true;
            referencedRelation: "dialects";
            referencedColumns: ["id"];
          },
        ];
      };
      dialect_forms: {
        Row: {
          audio_path: string | null;
          created_at: string;
          created_by: string;
          dialect_id: number;
          entry_no: number;
          form: string;
          form_norm: string;
          id: number;
          lexeme_id: number;
          note: string | null;
          region: string | null;
          review_note: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: Database["public"]["Enums"]["form_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          audio_path?: string | null;
          created_at?: string;
          created_by?: string;
          dialect_id: number;
          entry_no: number;
          form: string;
          form_norm: string;
          id?: never;
          lexeme_id: number;
          note?: string | null;
          region?: string | null;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: Database["public"]["Enums"]["form_status"];
          updated_at?: string;
        };
        Update: {
          audio_path?: string | null;
          created_at?: string;
          created_by?: string;
          dialect_id?: number;
          entry_no?: number;
          form?: string;
          form_norm?: string;
          id?: never;
          lexeme_id?: number;
          note?: string | null;
          region?: string | null;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: Database["public"]["Enums"]["form_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "dialect_forms_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "dialect_forms_dialect_id_fkey";
            columns: ["dialect_id"];
            isOneToOne: false;
            referencedRelation: "dialects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "dialect_forms_lexeme_id_fkey";
            columns: ["lexeme_id"];
            isOneToOne: false;
            referencedRelation: "lexemes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "dialect_forms_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      dialects: {
        Row: {
          code: string;
          created_at: string;
          id: number;
          is_active: boolean;
          name_dz: string;
          name_en: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          id?: never;
          is_active?: boolean;
          name_dz: string;
          name_en: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          id?: never;
          is_active?: boolean;
          name_dz?: string;
          name_en?: string;
        };
        Relationships: [];
      };
      lexemes: {
        Row: {
          created_at: string;
          created_by: string;
          dz: string;
          dz_norm: string;
          en: string | null;
          en_norm: string;
          id: number;
          part_of_speech: Database["public"]["Enums"]["part_of_speech"] | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string;
          dz: string;
          dz_norm: string;
          en?: string | null;
          en_norm: string;
          id?: never;
          part_of_speech?: Database["public"]["Enums"]["part_of_speech"] | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          dz?: string;
          dz_norm?: string;
          en?: string | null;
          en_norm?: string;
          id?: never;
          part_of_speech?: Database["public"]["Enums"]["part_of_speech"] | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lexemes_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string;
          id: string;
          is_active: boolean;
          must_change_password: boolean;
          role: Database["public"]["Enums"]["user_role"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_name: string;
          id: string;
          is_active?: boolean;
          must_change_password?: boolean;
          role?: Database["public"]["Enums"]["user_role"];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          id?: string;
          is_active?: boolean;
          must_change_password?: boolean;
          role?: Database["public"]["Enums"]["user_role"];
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      admin_set_user_active: {
        Args: { p_active: boolean; p_user: string };
        Returns: undefined;
      };
      admin_update_user: {
        Args: {
          p_dialect_ids: number[];
          p_display_name: string;
          p_role: Database["public"]["Enums"]["user_role"];
          p_user: string;
        };
        Returns: undefined;
      };
      audio_form_id: { Args: { p_name: string }; Returns: number };
      can_delete_audio: { Args: { p_name: string }; Returns: boolean };
      can_read_audio: { Args: { p_name: string }; Returns: boolean };
      can_write_audio: { Args: { p_name: string }; Returns: boolean };
      can_write_dialect: { Args: { p_dialect_id: number }; Returns: boolean };
      complete_password_change: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      dz_terms: { Args: { t: string }; Returns: string[] };
      en_terms: { Args: { t: string }; Returns: string[] };
      find_dz_matches: {
        Args: { p_dialect_id: number; p_words: string[] };
        Returns: {
          dz: string;
          dz_norm: string;
          en: string;
          entry_no: number;
          form: string;
          is_mine: boolean;
          status: Database["public"]["Enums"]["form_status"];
        }[];
      };
      find_en_matches: {
        Args: { p_dialect_id: number; p_texts: string[] };
        Returns: {
          dz: string;
          en: string;
          en_norm: string;
          entry_no: number;
          form: string;
          is_mine: boolean;
          status: Database["public"]["Enums"]["form_status"];
        }[];
      };
      find_form_matches: {
        Args: { p_dialect_id: number; p_forms: string[] };
        Returns: {
          dz: string;
          en: string;
          entry_no: number;
          form: string;
          form_norm: string;
          is_mine: boolean;
          status: Database["public"]["Enums"]["form_status"];
        }[];
      };
      is_active_user: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      lock_admins: { Args: Record<PropertyKey, never>; Returns: undefined };
      merge_lexemes: {
        Args: { p_source: number; p_target: number };
        Returns: {
          dropped: number;
          dropped_audio: string[];
          moved: number;
        }[];
      };
      normalize_dz: { Args: { t: string }; Returns: string };
      normalize_en: { Args: { t: string }; Returns: string };
      review_form: {
        Args: {
          p_decision: Database["public"]["Enums"]["form_status"];
          p_form: number;
          p_note?: string;
        };
        Returns: undefined;
      };
      submit_entries: {
        Args: { p_dialect_id: number; p_rows: Json };
        Returns: {
          entry_no: number;
          error: string;
          form_id: number;
          idx: number;
        }[];
      };
      update_entry: {
        Args: {
          p_dz: string;
          p_en?: string;
          p_form: string;
          p_form_id: number;
          p_note?: string;
        };
        Returns: {
          entry_no: number;
          status: Database["public"]["Enums"]["form_status"];
        }[];
      };
    };
    Enums: {
      form_status: "pending" | "approved" | "rejected";
      part_of_speech:
        | "noun"
        | "verb"
        | "adjective"
        | "adverb"
        | "pronoun"
        | "particle"
        | "numeral"
        | "other";
      user_role: "admin" | "contributor";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      form_status: ["pending", "approved", "rejected"],
      part_of_speech: [
        "noun",
        "verb",
        "adjective",
        "adverb",
        "pronoun",
        "particle",
        "numeral",
        "other",
      ],
      user_role: ["admin", "contributor"],
    },
  },
} as const;
