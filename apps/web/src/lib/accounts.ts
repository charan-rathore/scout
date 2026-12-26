export const accountTypes = { business: "Business", freelancer: "Marketer", agency: "Agency" } as const;
export type AccountType = keyof typeof accountTypes;

export interface WorkspaceSummary {
  projectId: string;
  name: string;
  sourceLink: string | null;
  language: "en-IN" | "hi-IN";
  goal: string;
}

const apiBase = (import.meta.env.VITE_SCOUT_API as string | undefined) ?? "";

export type AccountSession =
  | { enabled: false }
  | { enabled: true; signedIn: false; demo?: WorkspaceSummary; passwordReset?: boolean }
  | { enabled: true; signedIn: true; accountType: AccountType | null; agencyName: string | null; workspaces: WorkspaceSummary[] };

/** The workspace this tab last chose, kept in sessionStorage. */
export const selectionKey = "scout.workspace";
/** The workspace the app opens: the one chosen in this tab if the account still has it, else the newest (the server lists newest first). */
export function selectWorkspace(workspaces: WorkspaceSummary[]) {
  let selected: string | null = null;
  try { selected = sessionStorage.getItem(selectionKey); } catch { /* storage can be disabled */ }
  return workspaces.find(({ projectId }) => projectId === selected) ?? workspaces[0];
}

let workspace: WorkspaceSummary | undefined;
let account: AccountType | undefined;
export const currentWorkspace = () => workspace;
/** "business" means the owner is building their own brand; anyone else writes storyboards for brands they pick. */
export const currentAccountType = () => account;
export function openWorkspace(next: WorkspaceSummary | undefined, type?: AccountType | null) {
  workspace = next;
  account = type ?? undefined;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}/v1/auth/${path}`, options);
  const value = response.status === 204 ? undefined : await response.json();
  if (!response.ok) throw Object.assign(new Error(value?.error?.message ?? "Scout could not load your account."), { status: response.status });
  return value as T;
}

export type PasswordResult = { status: "signed-in"; returnTo: string } | { status: "confirm" };

export const accountsApi = {
  /** Email and password: signs in or creates the account. The server sets the session cookie; "confirm" means check your email first. */
  password: (input: { mode: "signin" | "signup"; email: string; password: string; returnTo: string }) => request<PasswordResult>("password", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  }),
  /** "Forgot password?": the answer is the same whether or not the email has an account. */
  recover: (input: { email: string; returnTo: string }) => request<{ status: "sent"; resendSeconds: number }>("recover", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  }),
  /** The code from the email, typed in the browser that asked. "google" means this account has no password to reset. */
  verifyCode: (code: string) => request<{ status: "verified" | "google" }>("recovery/code", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }),
  }),
  /** Works only after the code was accepted. "saved" means changed, but not signed in. */
  newPassword: (password: string) => request<{ status: "signed-in"; returnTo: string } | { status: "saved" }>("recovery/password", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }),
  }),
  session: (signal: AbortSignal) => request<AccountSession>("session", { signal }),
  logout: () => request<void>("logout", { method: "POST" }),
  /** Rename a workspace you own (a link-made name like "agenda.tweets" becomes "Ajanta Sweets"). */
  rename: (projectId: string, name: string) => request<void>(`workspaces/${encodeURIComponent(projectId)}`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
  }),
  /** Take a workspace off your list. */
  remove: (projectId: string) => request<void>(`workspaces/${encodeURIComponent(projectId)}`, { method: "DELETE" }),
  create: (input: {
    requestId: string; accountType: AccountType; agencyName?: string; name?: string; goal?: string;
    language?: string; sourceLink?: string; legacyProject?: string;
  }) => request<{ projectId: string }>("workspaces", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  }),
};
