export class RewindError extends Error {
  constructor(
    public readonly code: "revision_conflict" | "not_found" | "validation_failed" | "run_closed",
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "RewindError";
  }
}

export const conflict = (expected: number, actual: number) =>
  new RewindError(
    "revision_conflict",
    `This investigation moved on: you edited revision ${expected}, the latest is ${actual}.`,
    { expected, actual },
  );

export const notFound = (what: string) => new RewindError("not_found", `${what} not found.`);
