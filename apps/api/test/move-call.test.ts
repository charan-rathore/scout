import Fastify from "fastify";
import { describe, expect, it, vi } from "vitest";
import { normaliseIndianMobile, registerMoveCall } from "../src/move-call.js";
import { PGlite } from "@electric-sql/pglite";
import { pgliteClient } from "@scout/rewind";
import { sqlMoveCallLimits, type MoveCallLimits } from "../src/move-call-limits.js";

class Http extends Error { constructor(public status: number, public code: string, msg: string) { super(msg); } }
async function app(now = new Date("2026-12-12T08:00:00Z") /* 13:30 IST */, perDay = 30, limits?: MoveCallLimits) {
  const place = vi.fn(async () => ({ execution_id: "ex_1", status: "queued" }));
  const a = Fastify();
  a.setErrorHandler((e, _r, reply) => { const h = e as Http; void reply.code(h.status ?? 500).send({ code: h.code, message: h.message }); });
  await registerMoveCall(a, { apiKey: "k", agentId: "agent", perDay, limits, now: () => now, place, fail: (s, c, m) => { throw new Http(s, c, m); } });
  return { a, place };
}
const body = { phone: "98765 43210", shop: "Ajanta Sweets", promote: "Kaju katli", hook: "Kaju katli ekdum fresh" };

describe("normaliseIndianMobile", () => {
  it("accepts the ways people write an Indian mobile", () => {
    for (const s of ["9876543210", "+91 98765 43210", "919876543210", "09876543210", "+91-98765-43210"]) expect(normaliseIndianMobile(s), s).toBe("+919876543210");
  });
  it("refuses landlines, foreign and short numbers", () => {
    for (const s of ["0112345678", "+14155550100", "12345", "5876543210"]) expect(normaliseIndianMobile(s), s).toBeNull();
  });
});

describe("POST /v1/move/call", () => {
  it("places the call with the move as the agent's details, and masks the number", async () => {
    const { a, place } = await app();
    const r = await a.inject({ method: "POST", url: "/v1/move/call", payload: body });
    expect(r.statusCode).toBe(201);
    expect(r.json().to).toBe("+9198•••••10");
    expect(place).toHaveBeenCalledWith("k", expect.objectContaining({ agentId: "agent", to: "+919876543210", userData: expect.objectContaining({ shop: "Ajanta Sweets", promote: "Kaju katli" }) }));
  });
  it("won't call the same number twice within ten minutes", async () => {
    const { a } = await app();
    await a.inject({ method: "POST", url: "/v1/move/call", payload: body });
    const r = await a.inject({ method: "POST", url: "/v1/move/call", payload: body });
    expect(r.statusCode).toBe(429);
  });
  it("stays quiet at night, India time", async () => {
    const { a, place } = await app(new Date("2026-12-12T18:00:00Z") /* 23:30 IST */);
    const r = await a.inject({ method: "POST", url: "/v1/move/call", payload: body });
    expect(r.statusCode).toBe(400);
    expect(place).not.toHaveBeenCalled();
  });
  it("needs a looked-up shop and a real mobile", async () => {
    const { a } = await app();
    expect((await a.inject({ method: "POST", url: "/v1/move/call", payload: { phone: "98765 43210" } })).statusCode).toBe(400);
    expect((await a.inject({ method: "POST", url: "/v1/move/call", payload: { ...body, phone: "12345" } })).statusCode).toBe(400);
  });
  it("stops at the daily cap", async () => {
    const { a } = await app(undefined, 1);
    await a.inject({ method: "POST", url: "/v1/move/call", payload: body });
    const r = await a.inject({ method: "POST", url: "/v1/move/call", payload: { ...body, phone: "9876543211" } });
    expect(r.statusCode).toBe(429);
  });
  it("admits only one of ten concurrent requests before calling the provider", async () => {
    const { a, place } = await app(undefined, 1);
    place.mockImplementation(async () => { await new Promise<void>((r) => setImmediate(r)); return { execution_id: "x", status: "queued" }; });
    try {
      const results = await Promise.all(Array.from({ length: 10 }, () => a.inject({ method: "POST", url: "/v1/move/call", payload: body })));
      expect(results.filter((r) => r.statusCode === 201)).toHaveLength(1);
      expect(results.filter((r) => r.statusCode === 429)).toHaveLength(9);
      expect(place).toHaveBeenCalledTimes(1);
    } finally { await a.close(); }
  });
  it("retains an attempt when the provider may have placed the call before failing", async () => {
    const { a, place } = await app();
    place.mockRejectedValue(new Error("response lost after dispatch"));
    try {
      expect((await a.inject({ method: "POST", url: "/v1/move/call", payload: body })).statusCode).toBe(503);
      expect((await a.inject({ method: "POST", url: "/v1/move/call", payload: body })).statusCode).toBe(429);
      expect(place).toHaveBeenCalledTimes(1);
    } finally { await a.close(); }
  });
  it("never calls the provider when shared admission fails", async () => {
    const { a, place } = await app(undefined, 30, { reserve: async () => { throw new Error("db offline"); } });
    try {
      expect((await a.inject({ method: "POST", url: "/v1/move/call", payload: body })).statusCode).toBe(503);
      expect(place).not.toHaveBeenCalled();
    } finally { await a.close(); }
  });
  it("holds the daily cap across two app instances sharing SQL", async () => {
    const lite = new PGlite();
    const db = pgliteClient(lite);
    const first = await app(undefined, 1, sqlMoveCallLimits(db, 1, "test-admission-key"));
    const second = await app(undefined, 1, sqlMoveCallLimits(db, 1, "test-admission-key"));
    try {
      const results = await Promise.all([first.a, second.a].map((a, i) => a.inject({ method: "POST", url: "/v1/move/call", payload: { ...body, phone: `987654321${i}` } })));
      expect(results.map((r) => r.statusCode).sort()).toEqual([201, 429]);
      expect(first.place.mock.calls.length + second.place.mock.calls.length).toBe(1);
    } finally { await first.a.close(); await second.a.close(); await lite.close(); }
  });
});
