import { describe, expect, it } from "vitest";
import { sslFor } from "../src/db-ssl.js";

describe("Postgres TLS", () => {
  it("turns TLS on for remote hosts and off for local ones by default", () => {
    expect(sslFor("postgres://u:p@aws-0-ap-south-1.pooler.supabase.com:5432/postgres")).toEqual({ rejectUnauthorized: false });
    expect(sslFor("postgres://postgres@127.0.0.1:5432/postgres")).toBe(false);
  });
  it("respects explicit modes", () => {
    expect(sslFor("postgres://postgres@localhost/db", "require")).toEqual({ rejectUnauthorized: false });
    expect(sslFor("postgres://x@db.example.com/db", "disable")).toBe(false);
  });
});
