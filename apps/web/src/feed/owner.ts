import { accountsApi, openWorkspace, selectWorkspace } from "../lib/accounts";
import { api } from "../lib/api";

/**
 * Whether the person looking at /b/<handle> is its owner (FEED-03). That page is public, so it skips AccountGate, the only place that
 * opens the signed-in workspace; without this, the page asks "is this mine?" under the browser's random id, the API (which checks
 * workspace membership) refuses, and an owner never sees Edit or Take down.
 *
 * Signed out: no, without calling the API. No sign-in on this server (a keyless run): the browser's own id is the workspace, as everywhere
 * else. Signed in: try the workspace this tab chose, then the others, and leave the matching one open so Edit and Take down are sent
 * under it. Any failure just means "not the owner": the page stays readable.
 */
export async function ownerOfPage(handle: string, signal: AbortSignal): Promise<boolean> {
  const ownsIt = () => api.ownPage(signal).then(({ page }) => page?.business.handle === handle, () => false);
  const session = await accountsApi.session(signal).catch(() => undefined);
  if (!session) return false;
  if (!session.enabled) return ownsIt();
  if (!session.signedIn) return false;
  const first = selectWorkspace(session.workspaces);
  for (const workspace of first ? [first, ...session.workspaces.filter((w) => w !== first)] : []) {
    if (signal.aborted) return false;
    openWorkspace(workspace, session.accountType);
    if (await ownsIt()) return true;
  }
  return false;
}
