// Pure session types and rules, shared by the DAL and its tests.
import type { Database } from "@/lib/supabase/database.types";

export type Role = Database["public"]["Enums"]["user_role"];

export type SessionUser = {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  dialectIds: number[];
};

export type ProfileWithDialects = {
  id: string;
  display_name: string;
  role: Role;
  is_active: boolean;
  must_change_password: boolean;
  contributor_dialects: { dialect_id: number }[];
};

export function toSessionUser(email: string, row: ProfileWithDialects): SessionUser {
  return {
    id: row.id,
    email,
    displayName: row.display_name,
    role: row.role,
    isActive: row.is_active,
    mustChangePassword: row.must_change_password,
    dialectIds: row.contributor_dialects.map((d) => d.dialect_id),
  };
}

export type Requirement = "user" | "admin";
export type Decision = "ok" | "login" | "change_password" | "not_found";

export function authorize(user: SessionUser | null, need: Requirement): Decision {
  if (!user || !user.isActive) return "login";
  if (user.mustChangePassword) return "change_password";
  if (need === "admin" && user.role !== "admin") return "not_found";
  return "ok";
}
