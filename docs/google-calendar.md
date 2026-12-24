# Google Calendar setup for Career OS

Calendar access is optional. Google sign-in continues to use Supabase Auth. This integration uses a separate Google web client and never requests Gmail access.

## 1. Configure a Google Cloud project

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a dedicated project for the Career OS calendar integration. A separate project keeps Calendar permission revocation independent from Google sign-in.
2. Open [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) in that project and enable it.
3. In [Google Auth Platform](https://console.cloud.google.com/auth/overview), set up Branding, Audience and support contact details. Choose External for personal accounts. During testing, add each Google account that should connect under Audience → Test users.
4. In Data Access add only `https://www.googleapis.com/auth/calendar.events.readonly`. Google grants event visibility across calendars for this scope. Career OS uses the primary calendar only.
5. In Clients create an OAuth client of type **Web application**. Add this exact authorized redirect URI for local development.

   ```text
   http://localhost:5173/calendar/callback
   ```

   This is the frontend callback. For a deployment use its HTTPS origin followed by `/calendar/callback`. Configure SPA routing to serve the frontend for that path. Avoid logging callback query strings, which contain short-lived authorization codes.
## 2. Configure the backend

Add these values to the ignored `backend/.env` file. Keep the client secret out of chat, Git and all frontend variables.

```dotenv
GOOGLE_CALENDAR_CLIENT_ID=your-web-client-id.apps.googleusercontent.com
GOOGLE_CALENDAR_CLIENT_SECRET=your-web-client-secret
GOOGLE_CALENDAR_REDIRECT_URI=http://localhost:5173/calendar/callback
```

Restart FastAPI after editing the file. Open Career OS at the same origin as the redirect URI, including the exact hostname and port. Using 127.0.0.1 in place of localhost can break the sign-in session or consent check.

For a fresh database, enable Supabase Vault and apply all migrations in order, including both calendar migrations. The server requires the existing Supabase secret key. Optional email delivery uses the existing SMTP settings and an always-running API worker.

## 3. Connect and verify

1. Go to [Settings → Connected apps](http://localhost:5173/settings?tab=connected), click Connect Google Calendar and approve read-only access for the desired Google account.
2. Open [Scheduled interviews](http://localhost:5173/schedule). Use Refresh to check immediately. For a test, create a timed event yourself in your primary Google calendar, such as “Example Company - Technical Interview”, within the next 90 days.
3. Review the suggestion, select the application and click Confirm and add. Verify the interview time and meeting link. The optional status change applies only to saved and applied jobs.
4. Change the event time in Google Calendar and refresh the schedule. Cancel the event in Google and refresh again. Explicit cancellations appear under History. A missing event alone leaves the local entry intact.
5. Disconnect in Connected apps to remove the stored refresh token and request Google revocation. If Google cannot be reached, review [Google account connections](https://myaccount.google.com/connections). Previously imported records remain in Career OS.

Testing-mode credentials can require reauthorization. Before public launch review Google's consent, privacy disclosure, domain and verification requirements for the requested scope.

## Behavior and data

- Career OS uses OAuth authorization code flow with PKCE, expiring browser state tied to the signed-in account and a server-side code exchange. Refresh tokens are kept in Vault. The browser never receives Google refresh tokens.
- The app checks timed events in the primary calendar for interview-related phrases in titles and descriptions. Matching is heuristic. Calendar descriptions are processed in memory for detection and meeting links. They are not copied to the interview record or sent to OpenAI. The organizer is a suggested interviewer and can be edited. Review all meeting hosts before opening links.
- Only confirmed interviews are added. Ignore records the event identifier to suppress repeated suggestions. No Calendar write or attendee communication is performed. Edits in Career OS do not change the Google invitation. A later Google revision can replace imported dates, location and meeting links.
- While the workspace is visible, discovery runs at launch and approximately every five minutes. The running backend checks existing linked interviews approximately every ten minutes. Completed and locally cancelled entries are kept as history. There are no push webhooks.
- The Notifications page shows upcoming reminders. An opt-in email reminder is attempted around 24 hours or 30 minutes before the interview, depending on the options selected. Keep the server running during those times. The email contains no meeting link or private interview details.
- Follow-ups and explicitly saved AI recaps sync with Supabase. Older browser-local items can be imported from Reminders or Mock interviews. Interview transcripts remain in the session. Application status history begins with the migration. Deleting an application removes its scheduled interviews and history.

See [Google OAuth web server flow](https://developers.google.com/identity/protocols/oauth2/web-server) and [Calendar scopes](https://developers.google.com/workspace/calendar/api/auth).
