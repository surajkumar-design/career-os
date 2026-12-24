# Career OS

A personal job-search workspace for tracking applications and comparing resume text with job descriptions.

## Project structure

- `frontend/src/features/auth` contains Supabase email and Google sign-in, recovery, and callback handling.
- `frontend/src/features/applications` contains application forms, views, state, and Supabase operations.
- `frontend/src/features/match` contains the resume comparison UI, state, and API integration.
- `frontend/src/app` and `frontend/src/features/*/*Slice.js` contain protected routes and Redux state for authentication and applications.
- `frontend/src/components` and `frontend/src/styles` contain shared UI and styles.
- `backend` contains the FastAPI health endpoint and skill comparison service.
- `supabase/migrations` contains the database schema changes.

## Local setup

1. In the Supabase SQL Editor, run `supabase/migrations/20261214000100_create_job_applications.sql` if the applications table has not been created. Then run `supabase/migrations/20261215000100_add_application_matches.sql` to enable saving matches and `supabase/migrations/20261216000100_add_interview_preparation_notes.sql` for interview notes. Existing applications are preserved.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `frontend/.env.local`. Use the project publishable key. Keep secret and service-role keys out of all `VITE_` variables.
3. For password recovery, allow `http://localhost:5173/reset-password` (and `http://127.0.0.1:5173/reset-password` if you use that host) in Supabase **Authentication → URL Configuration → Redirect URLs**. Set **Authentication → Sign In / Providers → Email → Email OTP expiration** to `3600` seconds. Supabase uses this shared email-link expiry for password recovery and other email links.
4. In the backend directory, install dependencies and start FastAPI.

   ```powershell
   python -m pip install -r requirements.txt
   python -m uvicorn main:app --reload
   ```

5. In the frontend directory, start Vite.

   ```powershell
   npm install
   npm run dev
   ```

The frontend defaults to `http://localhost:8000` for FastAPI. Set `VITE_API_URL` in `frontend/.env.local` to override it. The API allows `http://localhost:5173` and `http://127.0.0.1:5173` by default. For another origin, set `CAREER_OS_ALLOWED_ORIGINS` to a comma-separated list before starting FastAPI.

## Google sign-in

The user sign-in screen supports Google through Supabase Auth. Email/password sign-in and recovery remain available. To activate Google sign-in:

1. In Supabase **Authentication → URL Configuration**, set **Site URL** to the production frontend origin. Add exact redirect URLs for `https://career-os-surajkumar-design.vercel.app/auth/callback`, `http://localhost:5173/auth/callback`, and `http://127.0.0.1:5173/auth/callback`. Add a different production or preview origin only if you use it.
2. In the [Google Auth Platform](https://console.cloud.google.com/auth/clients), create a Web application OAuth client. Add the frontend origins under **Authorized JavaScript origins** and the Supabase Google provider's callback URL (`https://<project-ref>.supabase.co/auth/v1/callback`) under **Authorized redirect URIs**. Enable Google under Supabase **Authentication → Sign In / Providers** and enter the Google client ID and secret there.
3. Test Google sign-in from local sign-in and from the production frontend. A successful sign-in returns to the requested application page, or to Applications by default. Cancelled or failed sign-in returns to the sign-in screen with an error message. Admin-only accounts remain blocked from the user portal.

Use the callback URL shown on the Google provider's Supabase dashboard page if it differs from the example. The Google client secret stays in Supabase and must not go into `VITE_` variables or Git. Supabase automatically links identities that share the same email under its [identity-linking rules](https://supabase.com/docs/guides/auth/identities); verify an existing email account still shows its applications after its first Google sign-in. See the [Google](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) and [redirect URL](https://supabase.com/docs/guides/auth/redirect-urls) guides for setup details. The sign-in button uses [Google's official G logo](https://developers.google.com/identity/branding-guidelines).

For AI mock interviews, place `OPENAI_API_KEY` in `backend/.env`. The backend loads this file when it starts. You can optionally set `OPENAI_MODEL` there. It defaults to `gpt-6-luna`. Restart FastAPI after changing these settings. Keep this key out of frontend environment files and Git.

## Production API security

The FastAPI analysis, resume extraction, readability, and interview endpoints require a signed-in Supabase user. The backend verifies each bearer token with Supabase Auth. In Render, set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` to the same project URL and publishable key used by the frontend, set `CAREER_OS_ALLOWED_ORIGINS` to the exact Vercel origin (for example, `https://career-os.example.com`), and keep `OPENAI_API_KEY` only in the backend service. The interview endpoint is limited to 12 requests per user per 10 minutes. This initial limiter is held in the running backend process, so configure a shared Redis-backed limiter before adding backend instances or relying on limits across restarts.

## Admin console

Run `supabase/migrations/20261217000100_add_admin_console.sql`, `supabase/migrations/20261219000100_allow_own_admin_role_check.sql`, `supabase/migrations/20261220000100_account_review_and_support.sql`, and `supabase/migrations/20261220000200_account_recovery_and_conversations.sql` in order in the Supabase SQL Editor. Apply the new account-review migration before deploying its backend and frontend code. In Render, add `SUPABASE_SECRET_KEY` using a Supabase secret key (or legacy service-role key). Keep it only in the backend environment; never prefix it with `VITE_` or add it to frontend environment files. Redeploy or restart the API after saving it.

To grant admin access, replace the email and run this once in the Supabase SQL Editor:

```sql
insert into public.admin_users (user_id)
select id from auth.users where email = 'admin@example.com'
on conflict (user_id) do nothing;
```

The account must already exist in Supabase Auth. Admin access is checked by FastAPI against the server-only `admin_users` table. Admins use the separate `/admin/login` screen; admin accounts are redirected away from user application routes, and the user dashboard does not show an Admin shortcut. `/admin` includes an operations overview, account review with lock/ban and reversal actions, support queue, feature flags, service settings, AI usage records, and audit history. A ban requires linked evidence and an explanation; all account decisions require a reason. See [account access policy](docs/account-access-policy.md). The public `/support` route accepts account-access and appeal requests even when sign-in is blocked. Support requests appear in the admin queue; optional email notifications are sent after a staff reply when SMTP is configured. Feature flags and maintenance mode gate the corresponding FastAPI features. Disabled features show an inline unavailable message beside their controls. AI usage rows are recorded for mock-interview API calls; new records include input and output token counts when returned by OpenAI. Older records and calls without usage data show zero.

## Live support conversations

The ticket page and admin queue subscribe to `/api/support/live` on the configured API host. Allow WebSocket upgrades and include the exact frontend origin in `CAREER_OS_ALLOWED_ORIGINS`. HTTPS uses WSS. Clients authenticate in the first frame and renew every five minutes. Signals trigger authorized HTTP reads. Replies still use the existing HTTP endpoints and email notifications.

Use one API worker for immediate updates. Separate workers do not share the in-memory subscriptions. Visible tabs also refresh every minute and on reconnect. Add a shared event broker before scaling out if immediate cross-worker updates are required.

## Support notifications

The first unread staff reply starts a 15-minute timer. Further replies share one reminder until the user reads the latest reply or responds. Both views mark incoming messages seen when they enter the viewport of a visible tab, even in a window without keyboard focus. Hidden tabs and off-screen messages remain unread. Only user reads or replies cancel reminders.

An API worker checks every 10 seconds. Keep the API running and use a persistent disk for `SUPPORT_REMINDER_DB` (default `backend/reminders.sqlite3`). All processes must use the same local SQLite file. It stores ticket IDs and reminder state, without email addresses or conversation text. Deploy the updated frontend and API together. For multiple hosts, move this state to a shared database first.

To enable notifications on staff replies, configure `SMTP_HOST`, `SMTP_FROM`, `SMTP_USERNAME`, and `SMTP_PASSWORD` in the backend environment and restart FastAPI. Use implicit TLS (`SMTP_PORT` defaults to 465). Leave `SMTP_HOST` unset to disable notifications. Messages ask recipients to use their saved private link. They contain neither conversation text nor access tokens. Delivery is best effort, with no retry queue.

## Email templates

Support replies use the HTML layout in `backend/email_templates.py` with a plain-text fallback. Restart the backend after editing it.

Run `backend\.venv\Scripts\python.exe backend/email_templates.py` from the repository root to regenerate the Supabase HTML files. In Supabase Authentication → Email Templates, paste each file into its matching body editor and save. Preserve `{{ .ConfirmationURL }}` so Supabase supplies the correct one-time link. These files are independent of database migrations.

| Supabase template | HTML file | Suggested subject |
| --- | --- | --- |
| Confirm signup | [confirmation.html](supabase/templates/confirmation.html) | Confirm your Career OS email |
| Reset password | [recovery.html](supabase/templates/recovery.html) | Reset your Career OS password |
| Magic link | [magic_link.html](supabase/templates/magic_link.html) | Sign in to Career OS |

## Backend checks

From the repository root, run `backend\.venv\Scripts\python.exe -m unittest discover -s backend/tests` after installing the backend requirements in that environment. The tests simulate external providers.

## Resume comparison

Sign in, open an application, and select **Resume match**. Paste the job description and upload a PDF or DOCX resume, or enter resume text manually. Review the extracted text, then select **Analyze match**. The API compares recognized skill mentions and returns excerpts from both texts. Select **Save match** to store the texts and report with the application in Supabase.

Uploads are limited to 5 MB. PDFs must contain selectable text and cannot be password protected. Scanned PDFs need OCR before upload. Extracted text must be between 20 and 60,000 characters. The original file is sent to FastAPI for extraction and is not saved in Supabase. No database migration is needed for uploads.

Use **Check resume readability** to review common resume sections, contact details, bullet points, and quantified results. The report checks extracted text only and does not predict ATS or employer screening decisions. It is shown locally and is not saved with the application.

Select **Interview prep** on an application to keep private preparation notes for that role. Save notes to the application in Supabase. The page includes a STAR outline for organizing interview examples.

Select **Mock interview** on an application to start a five-question text practice session. Choose behavioral or role-specific questions, and optionally paste the job description. OpenAI generates questions and feedback. The interview transcript stays in browser memory for the session and is not stored in Supabase.

The coverage percentage measures recognized skill mentions only. It does not verify experience, assess every requirement, or predict an employer’s ATS decision. The texts are sent to the configured API during analysis and are stored in Supabase when saved.

## Frontend checks

Run `npm run lint` and `npm run build` from the frontend directory.

Application pages use client-side routes. Sign-in is public. Application routes require an active Supabase session. Feature pages are loaded on demand.

## Daily AI controls and pagination

Apply `supabase/migrations/20261223000100_ai_controls_and_admin_pages.sql` once after the earlier migrations, before updating FastAPI and the frontend together. Mock interviews require the server Supabase secret and a successful reservation. Admin support, audit and usage APIs now return paged objects with rows, page and has_more.

In Admin → Service settings, configure starts and total requests per user (defaults 5 and 30 per UTC day). A start is question zero. Each answer also uses one request. The existing ten-minute limit still applies. All admitted attempts count, including failures. The daily request cap covers continuations even if a client skips the first question.

For estimates enter both USD rates per million tokens for the configured model. Zero rates disable pricing. A positive shared daily budget requires both rates. Prices apply prospectively. Update them when changing models. Admin → AI usage shows daily totals, per-user consumption and request history.

The budget checks a conservative estimate based on serialized request bytes plus a framing allowance and maximum output. This can reject a call near the cap. Reported token counts replace the reservation at the original rates. Missing counts or interrupted calls retain the reservation for that UTC day. Earlier unpriced calls are excluded from spend. These estimates do not account for provider discounts, fees or other applications using the API key.

## Personal settings

Apply the user_settings migration after the AI controls migration, before deploying the frontend and the support reminder worker. The protected workspace loads settings for the signed-in account. The profile, workspace appearance, notification switches and default interview focus persist in Supabase. Supabase Auth handles sign-in email changes, password reset links and session revocation.

The usage panel reads only the caller's daily usage, limits and reset time. The support worker checks the verified recipient's email preference before sending a delayed reply reminder. SMTP configuration is still required. Follow-ups and saved interview recaps sync in separate tables. Existing local entries can be imported from their respective pages.

## Scheduled interviews

[Configure the optional read-only Google Calendar integration](docs/google-calendar.md). Manual interview entry, multiple rounds, application status history and private feedback work independently of Google. Apply both calendar migrations after user settings. The API must be running for Google sync and opt-in interview email reminders.
