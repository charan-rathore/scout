import Fastify from "fastify";
import { describe, expect, it, vi } from "vitest";
import { normaliseIndianMobile, registerMoveCall } from "../src/move-call.js";

class Http extends Error { constructor(public status: number, public code: string, msg: string) { super(msg); } }
async function app(now = new Date("2026-12-12T08:00:00Z") /* 13:30 IST */, perDay = 30) {
  const place = vi.fn(async () => ({ execution_id: "ex_1", status: "queued" }));
  const a = Fastify();
  a.setErrorHandler((e, _r, reply) => { const h = e as Http; void reply.code(h.status ?? 500).send({ code: h.code, message: h.message }); });
  await registerMoveCall(a, { apiKey: "k", agentId: "agent", perDay, now: () => now, place, fail: (s, c, m) => { throw new Http(s, c, m); } });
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
});
