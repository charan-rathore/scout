import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import type { SqlClient } from "@scout/rewind";
import { z } from "zod";

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const sessionLifetime = 7 * 24 * 60 * 60;
/** How long an emailed code is accepted, and then how long there is to choose the password. */
export const codeLifetime = 15 * 60;
export const recoveryLifetime = 10 * 60;
export const guessesPerCode = 5;
const validToken = /^[\w-]{43}$/;

// Only the cookie holds the key, so the database row alone cannot act on anybody's account.
const sealKey = (token: string) => createHash("sha256").update(`seal:${token}`).digest();
function seal(token: string, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", sealKey(token), iv);
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}
function unseal(token: string, sealed: string) {
  const data = Buffer.from(sealed, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", sealKey(token), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
}
const browserProject = /^u-[a-f0-9]{20}$/;
const scopedProject = /^(?:u-[a-f0-9]{20}|ws-[a-f0-9]{32})$/;
const AccountType = z.enum(["business", "freelancer", "agency"]);
export const WorkspaceInput = z.object({
  requestId: z.uuid(),
  accountType: AccountType,
  agencyName: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(1).max(100).optional(),
  sourceLink: z.string().trim().max(500).url().refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  }).optional(),
  language: z.enum(["en-IN", "hi-IN"]).optional(),
  goal: z.string().trim().min(1).max(280).optional(),
  legacyProject: z.string().regex(browserProject).optional(),
}).refine(({ accountType, agencyName }) => (accountType === "agency") === Boolean(agencyName), {
  path: ["agencyName"], message: "An agency account needs an agency name.",
}).refine(({ accountType, name, goal, language }) => accountType === "freelancer" || Boolean(name && goal && language), {
  path: ["name"], message: "Tell Scout the business name, your goal and the language.",
// A marketer ("freelancer") can start with nothing: no data is collected until they write a storyboard for a brand.
}).transform((input) => ({
  ...input,
  name: input.name ?? "Ad inspiration",
  goal: input.goal ?? "Find ad inspiration and turn it into storyboards.",
  language: input.language ?? ("en-IN" as const),
}));
type WorkspaceInput = z.infer<typeof WorkspaceInput>;
type Workspace = Pick<WorkspaceInput, "name" | "language" | "goal"> & {
  projectId: string;
  sourceLink: string | null;
  role: "owner" | "editor" | "viewer";
};

export class Accounts {
  constructor(private readonly db: SqlClient) {}

  async startSession(userId: string) {
    const token = randomBytes(32).toString("base64url");
    await this.db.transaction(async (tx) => {
      await tx.query("delete from scout_sessions where expires_at <= now()");
      await tx.query("insert into scout_sessions(token_hash,user_id,expires_at) values ($1,$2,now() + make_interval(secs => $3))", [tokenHash(token), userId, sessionLifetime]);
    });
    return { token, maxAge: sessionLifetime };
  }

  async identify(token?: string) {
    if (!token || !/^[\w-]{43}$/.test(token)) return undefined;
    const { rows } = await this.db.query<{ user_id: string }>("select user_id from scout_sessions where token_hash = $1 and expires_at > now()", [tokenHash(token)]);
    return rows[0]?.user_id;
  }

  async endSession(token?: string) {
    if (token) await this.db.query("delete from scout_sessions where token_hash = $1", [tokenHash(token)]);
  }

  private async saveRecovery(userId: string | null, secret: string, returnTo: string, lifetime: number) {
    const token = randomBytes(32).toString("base64url");
    await this.db.transaction(async (tx) => {
      await tx.query("delete from scout_recoveries where expires_at <= now()");
      await tx.query("insert into scout_recoveries(token_hash,user_id,sealed,return_to,expires_at) values ($1,$2,$3,$4,now() + make_interval(secs => $5))",
        [tokenHash(token), userId, seal(token, secret), returnTo, lifetime]);
    });
    return token;
  }

  /** Waiting for the emailed code. Kept for any email, so having a row says nothing about having an account. */
  startCodeRequest(email: string, returnTo: string) {
    return this.saveRecovery(null, email, returnTo, codeLifetime);
  }

  /** The code was accepted. Still not a session: it only allows choosing a new password from this browser. */
  startRecovery(userId: string, accessToken: string, returnTo: string) {
    return this.saveRecovery(userId, accessToken, returnTo, recoveryLifetime);
  }

  /** Counts a guess before it is checked, so requests sent together cannot get more than the allowance. */
  async guessCode(token?: string) {
    if (!token || !validToken.test(token)) return undefined;
    const { rows } = await this.db.query<{ sealed: string; return_to: string; guesses: number }>(
      `update scout_recoveries set guesses = guesses + 1 where token_hash = $1 and user_id is null and guesses < $2 and expires_at > now()
       returning sealed, return_to, guesses`, [tokenHash(token), guessesPerCode]);
    const row = rows[0];
    if (!row) return undefined;
    return {
      email: unseal(token, row.sealed), returnTo: row.return_to, last: Number(row.guesses) >= guessesPerCode,
      /** Supabase never saw it, so it was not a guess. */
      refund: async () => { await this.db.query("update scout_recoveries set guesses = guesses - 1 where token_hash = $1", [tokenHash(token)]); },
    };
  }

  async endRecovery(token?: string) {
    if (token && validToken.test(token)) await this.db.query("delete from scout_recoveries where token_hash = $1", [tokenHash(token)]);
  }

  /**
   * Takes the reset out of the table, so two submissions cannot both use it. `restore` puts it back when it is not
   * finished; `attempted` remembers a password whose save got no answer, so sending it again can count as done.
   */
  async claimRecovery(token: string | undefined, password: string) {
    if (!token || !validToken.test(token)) return undefined;
    const { rows } = await this.db.query<{ user_id: string; sealed: string; return_to: string; attempted: string | null; expires_at: Date | string }>(
      "delete from scout_recoveries where token_hash = $1 and user_id is not null and expires_at > now() returning user_id, sealed, return_to, attempted, expires_at",
      [tokenHash(token)]);
    const row = rows[0];
    if (!row) return undefined;
    const mark = createHmac("sha256", token).update(password).digest("hex");
    return {
      userId: row.user_id, returnTo: row.return_to, accessToken: unseal(token, row.sealed), sentBefore: row.attempted === mark,
      restore: async (unanswered: boolean) => {
        await this.db.query("insert into scout_recoveries(token_hash,user_id,sealed,return_to,attempted,expires_at) values ($1,$2,$3,$4,$5,$6) on conflict do nothing",
          [tokenHash(token), row.user_id, row.sealed, row.return_to, unanswered ? mark : row.attempted, row.expires_at]);
      },
    };
  }

  /** After a new password: every Scout session and every other pending reset for this account ends together. */
  async endAllSessions(userId: string) {
    await this.db.transaction(async (tx) => {
      await tx.query("delete from scout_sessions where user_id = $1", [userId]);
      await tx.query("delete from scout_recoveries where user_id = $1", [userId]);
    });
  }

  /** The account and its workspaces, newest first, so a sign-in with no workspace chosen in this tab opens the shop set up last, not the oldest draft. */
  async list(userId: string) {
    const { rows: accounts } = await this.db.query<{ account_type: WorkspaceInput["accountType"]; agency_name: string | null }>(
      "select account_type, agency_name from scout_accounts where user_id = $1", [userId]);
    const { rows: workspaces } = await this.db.query<Workspace>(`select p.id as "projectId", p.name, w.source_link as "sourceLink", w.language, w.goal, m.role
      from project_members m join projects p on p.id = m.project_id join scout_workspaces w on w.project_id = p.id
      where m.user_id = $1 order by m.created_at desc, p.id`, [userId]);
    return { accountType: accounts[0]?.account_type ?? null, agencyName: accounts[0]?.agency_name ?? null, workspaces };
  }

  /** The public summary of one workspace (no members, no owner): what the demo shows on the sign-in page. */
  async summary(projectId: string) {
    const { rows } = await this.db.query<Omit<Workspace, "role">>(`select p.id as "projectId", p.name, w.source_link as "sourceLink", w.language, w.goal
      from projects p join scout_workspaces w on w.project_id = p.id where p.id = $1`, [projectId]);
    return rows[0];
  }

  async role(userId: string, projectId: string) {
    if (!scopedProject.test(projectId)) return undefined;
    const { rows } = await this.db.query<{ role: Workspace["role"] }>("select role from project_members where user_id = $1 and project_id = $2", [userId, projectId]);
    return rows[0]?.role;
  }

  /** Rename a workspace the user owns. Returns false when they do not own it. */
  async rename(userId: string, projectId: string, name: string) {
    if ((await this.role(userId, projectId)) !== "owner") return false;
    await this.db.query("update projects set name = $2 where id = $1", [projectId, name]);
    return true;
  }

  /** Take a workspace off this user's list (their membership only; its research stays for any other member). */
  async leave(userId: string, projectId: string) {
    if (!(await this.role(userId, projectId))) return false;
    await this.db.query("delete from project_members where user_id = $1 and project_id = $2", [userId, projectId]);
    return true;
  }

  async isManaged(projectId: string) {
    if (!scopedProject.test(projectId)) return false;
    const { rows } = await this.db.query("select 1 from project_members where project_id = $1 limit 1", [projectId]);
    return rows.length > 0;
  }

  async create(userId: string, input: WorkspaceInput) {
    const projectId = input.legacyProject ?? `ws-${tokenHash(`${userId}:${input.requestId}`).slice(0, 32)}`;
    return this.db.transaction(async (tx) => {
      if (!input.legacyProject) {
        await tx.query("insert into projects(id,name) values ($1,$2) on conflict do nothing", [projectId, input.name]);
      }
      const { rows: projects } = await tx.query("select id from projects where id = $1 for update", [projectId]);
      if (!projects.length) return null;
      const { rows: members } = await tx.query<{ user_id: string; role: Workspace["role"] }>("select user_id,role from project_members where project_id = $1", [projectId]);
      if (members.length) {
        return members.some((member) => member.user_id === userId && member.role === "owner") ? projectId : null;
      }

      await tx.query("insert into scout_accounts(user_id,account_type,agency_name) values ($1,$2,$3) on conflict do nothing",
        [userId, input.accountType, input.agencyName ?? null]);
      await tx.query("update projects set name = $2 where id = $1", [projectId, input.name]);
      await tx.query("insert into scout_workspaces(project_id,source_link,language,goal) values ($1,$2,$3,$4)",
        [projectId, input.sourceLink ?? null, input.language, input.goal]);
      await tx.query("insert into project_members(project_id,user_id,role) values ($1,$2,'owner')", [projectId, userId]);
      return projectId;
    });
  }
}
