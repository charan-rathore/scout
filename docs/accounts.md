# Scout accounts and workspaces

## What a new user sees

After signing in with Google or with an email and password, a first-time user chooses **Marketing agency**, **Marketer**, or **Business**. Each role opens a separate setup page for the user's own business or the brand they work with. Scout builds a draft profile from its website or Google Maps link, including public email and telephone links found on the fetched website.

The user consents to a three-minute Bolna interview, reviews the resulting profile, then opens voice research. When Bolna is unavailable, Scout says so and lets the user review and confirm the website profile. The storyboard uses that saved profile and the selected research revision. Users can generate all missing storyboard images together, then approve the storyboard and generate video.

Returning users resume setup or open research, depending on whether their profile is confirmed. **Account → Manage workspaces** lets users set up another brand. Existing account types and saved investigations stay with their workspaces.

## Enable Google sign-in

1. In Google Cloud, create a Google OAuth web client. Add the Supabase callback shown under **Authentication → Providers → Google** as an authorized redirect URI. Save the Google client ID and secret in that Supabase provider configuration. [Supabase Google setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
2. Set the Supabase Auth **Site URL** to `https://scout-cloud.vercel.app` for production. Add `https://scout-cloud.vercel.app/v1/auth/callback` to the redirect allowlist. For a local test using Vite, add `http://127.0.0.1:5173/v1/auth/callback`. Use the same hostname when opening Scout. [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
3. For a hosted cutover, apply the ordered migrations to the existing Scout database with `pnpm db:migrate`, using the session pooler connection. Keep the same database and site origin so a browser with saved drafts can bring them over. Local PGlite initializes the account schema at API startup.
4. In Vercel Production set `SCOUT_AUTH_ORIGIN=https://scout-cloud.vercel.app`, `SUPABASE_AUTH_URL` to the bare Supabase project URL, and `SUPABASE_AUTH_PUBLISHABLE_KEY` to that project's publishable key. Redeploy and check that `/v1/auth/session` reports `enabled: true`. Serve Scout and `/v1` on the same origin. Vite's default API proxy supports this with `VITE_SCOUT_API` unset. The database connection and Google client secret remain server-side.

Leave the paid providers off when checking login. With `SCOUT_MODE=replay` and the model keys and gateway URL unset, profile and storyboard actions use replay data. Signed-in mode uses a server-side Scout session, with a seven-day expiry and revocation on sign-out. The shared Google Docs connection stays off in signed-in mode. Markdown and Obsidian export are available.

### Make Google's screen say Scout, not the Supabase host

With only the steps above, Google's account chooser says "to continue to `<project>.supabase.co`", because Google's redirect goes to Supabase. To show Scout instead (no paid Supabase add-on needed):

1. In the same Google Cloud OAuth web client, add `https://scout-cloud.vercel.app/v1/auth/google/callback` as an authorized redirect URI. Keep the Supabase one too.
2. Under **Google Auth Platform → Branding**, set the app name to **Scout**, the logo, the home page `https://scout-cloud.vercel.app` and the authorized domain `scout-cloud.vercel.app`. Google shows the app name once the branding is verified; until then it shows the redirect domain, which is now Scout's.
3. In Supabase **Authentication → Providers → Google**, make sure this client ID is listed under **Client IDs** (it is, if Supabase already uses the same client).
4. In Vercel Production set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` to that client, and redeploy.

Scout then sends people to Google from its own origin, checks `state`, PKCE and a nonce, and signs in to Supabase with Google's ID token (`grant_type=id_token`). Unset both variables to fall back to Supabase's hosted flow.

## Sign in with an email and a password

The sign-in screen also has a quiet email and password form under **Continue with Google**. The same form creates the account ("New to Scout? Create an account"). It uses the same Supabase project and the same `SUPABASE_AUTH_URL` and `SUPABASE_AUTH_PUBLISHABLE_KEY` as Google, so nothing new is configured in Vercel. The browser sends the email and password only to Scout's own `POST /v1/auth/password`, which checks the origin, forwards them to Supabase Auth and, on success, starts the same seven-day Scout session as Google. Passwords are never stored or logged by Scout.

1. In Supabase, under **Authentication → Providers → Email**, leave the Email provider on.
2. Decide on **Confirm email**. With it on (Supabase's default), keep the signup template's `{{ .ConfirmationURL }}` link and allow the Scout callback with the email flow query, `https://scout-cloud.vercel.app/v1/auth/callback?flow=email` (or the equivalent URL on your test origin). Opening a fresh link in the browser that created the account confirms the email and starts the Scout session. If the link was created before this flow, or opened on another device, sign in with the email and password after confirming. With confirmation off, Scout signs the user in straight away. Supabase's built-in mailer is limited to a few messages an hour, so use a custom SMTP sender before inviting real users with confirmation on. [Supabase PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow)
3. Passwords are 8 to 72 characters (72 is the longest the hash behind Supabase reads). Raise the minimum under **Authentication → Providers → Email** if you want a stricter rule; Scout shows "Choose a longer password that is harder to guess." when Supabase refuses one.
4. A person who first signed up with Google and later uses the same email with a password gets a separate Supabase user unless **Authentication → Settings → Link accounts** is on. Turn it on if you want one email to be one account.

Scout never repeats Supabase's own error text: a wrong password and an unknown email give the same answer. There is no password reset or "change password" yet; for now use Supabase's dashboard, or sign in with Google.

## Verify a previous storyboard

1. In the same browser profile and on the same Scout origin that created your storyboard, open the saved storyboard URL. Choose **Continue with Google**.
2. Choose your role and enter your business or client's site. Select **Bring the saved research and storyboards from this browser**. If you already have a workspace, select **Account → Manage workspaces** to find this form.
3. Choose **Continue** and finish any remaining profile setup. If you started from a saved storyboard URL, it reopens on its original investigation and revision. You can also select the transferred workspace and paste the same URL. Verify the shot sequence, claim sources, and an earlier draft if you have one.
4. In another browser profile, sign in with a second Google account and create a workspace. Open the first account's storyboard URL and confirm that the second account can't view its content. If testing an agency account, create a second client from **Workspaces**, switch between them, and check that their profiles and research are separate.

The transfer uses the saved anonymous project credential from the original browser. Scout attaches an owner membership to the existing project in one database transaction. Existing IDs, revisions, and saved assets stay in place. The original anonymous credential no longer opens the workspace after transfer. Keep the account-aware release in place after transferring the first workspace, including when disabling Google login temporarily.
