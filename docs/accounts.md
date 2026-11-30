# Scout accounts and workspaces

## What a new user sees

After Google sign-in, a first-time user chooses how they will use Scout.

- **I'm a marketer.** One click, nothing to fill in. Scout creates a private workspace called "Ad inspiration" (an account of type `freelancer`) and opens research, so they can look up ad inspiration straight away. Scout collects no business data at this point. When they first write a storyboard, Scout asks which brand it is for and builds that brand's profile from a website or Google Maps link. Later, **Workspaces** lets them add a workspace per client.
- **I run a business.** Scout asks for the business name, a website or Google Maps link (required), the language and the marketing goal, then opens the business profile with the link saved. The 3-minute phone interview that adds to the profile is a separate step (PHONE-02).

Accounts created before this change keep their type. Existing agency accounts and their client workspaces work as before; new users are not offered the agency type.

## Enable Google sign-in

1. In Google Cloud, create a Google OAuth web client. Add the Supabase callback shown under **Authentication → Providers → Google** as an authorized redirect URI. Save the Google client ID and secret in that Supabase provider configuration. [Supabase Google setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
2. Set the Supabase Auth **Site URL** to the Scout app origin. Add `<scout-origin>/v1/auth/callback` to the redirect allowlist. For a local test using Vite, add `http://127.0.0.1:5173/v1/auth/callback`. Use the same hostname when opening Scout. [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
3. For a hosted cutover, apply the ordered migrations to the existing Scout database with `pnpm db:migrate`, using the session pooler connection. Keep the same database and site origin so a browser with saved drafts can bring them over. Local PGlite initializes the account schema at API startup.
4. Set `SCOUT_AUTH_ORIGIN` to the bare Scout origin, `SUPABASE_AUTH_URL` to the bare Supabase project URL, and `SUPABASE_AUTH_PUBLISHABLE_KEY` to that project's publishable key. Serve Scout and `/v1` on the same origin. Vite's default API proxy supports this with `VITE_SCOUT_API` unset. The database connection and Google client secret remain server-side.

Leave the paid providers off when checking login. With `SCOUT_MODE=replay` and the model keys and gateway URL unset, profile and storyboard actions use replay data. Signed-in mode uses a server-side Scout session, with a seven-day expiry and revocation on sign-out. The shared Google Docs connection stays off in signed-in mode. Markdown and Obsidian export are available.

## Verify a previous storyboard

1. In the same browser profile and on the same Scout origin that created your storyboard, open the saved storyboard URL. Choose **Continue with Google**.
2. Choose **Business**, **Freelancer**, or **Agency**. Set up your business or first client, then select **Bring the saved research and storyboards from this browser**. If you already have a signed-in workspace, open **Workspaces** to find this form.
3. Choose **Create workspace**. If you started from a saved storyboard URL, it reopens on its original investigation and revision. You can also select the transferred workspace and paste the same URL. Verify the shot sequence and claim sources. Open an earlier revision to check its saved draft, if you have one.
4. In another browser profile, sign in with a second Google account and create a workspace. Open the first account's storyboard URL and confirm that the second account can't view its content. If testing an agency account, create a second client from **Workspaces**, switch between them, and check that their profiles and research are separate.

The transfer uses the saved anonymous project credential from the original browser. Scout attaches an owner membership to the existing project in one database transaction. Existing IDs, revisions, and saved assets stay in place. The original anonymous credential no longer opens the workspace after transfer. Keep the account-aware release in place after transferring the first workspace, including when disabling Google login temporarily.
