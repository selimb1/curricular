import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

describe("Supabase Row Level Security (RLS) & Private Storage", () => {
  const migrationPath = path.resolve(
    __dirname,
    "../supabase/migrations/001_initial_schema.sql"
  );
  const sql = fs.readFileSync(migrationPath, "utf-8");

  it("enables RLS on every public table in migration 001", () => {
    const requiredTables = [
      "public.profiles",
      "public.cvs",
      "public.ats_scores",
      "public.usage_ledger",
      "public.funnel_events",
    ];
    for (const table of requiredTables) {
      expect(sql).toContain(`alter table ${table} enable row level security;`);
      expect(sql).toContain(`on ${table} for select`);
      expect(sql).toContain(`on ${table} for insert`);
    }
    expect(sql).toContain("auth.uid() = user_id");
  });

  it("configures cv-uploads storage bucket as private with per-user folder isolation", () => {
    expect(sql).toContain("'cv-uploads'");
    expect(sql).toContain("false,");
    expect(sql).toContain("auth.uid()::text = (storage.foldername(name))[1]");
  });
});
