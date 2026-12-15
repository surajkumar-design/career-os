# Career OS

A personal job-search workspace for tracking applications and comparing resume text with job descriptions.

## Project structure

- `frontend/src/features/auth` contains the Supabase email authentication UI and hook.
- `frontend/src/features/applications` contains application forms, views, state, and Supabase operations.
- `frontend/src/features/match` contains the resume comparison UI, state, and API integration.
- `frontend/src/components` and `frontend/src/styles` contain shared UI and styles.
- `backend` contains the FastAPI health endpoint and skill comparison service.
- `supabase/migrations` contains the database schema changes.

## Local setup

1. In the Supabase SQL Editor, run `supabase/migrations/20261214000100_create_job_applications.sql` if the applications table has not been created. Then run `supabase/migrations/20261215000100_add_application_matches.sql` to enable saving matches. Existing applications are preserved.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `frontend/.env.local`. Use the project publishable key. Keep secret and service-role keys out of all `VITE_` variables.
3. In the backend directory, install dependencies and start FastAPI.

   ```powershell
   python -m pip install -r requirements.txt
   python -m uvicorn main:app --reload
   ```

4. In the frontend directory, start Vite.

   ```powershell
   npm install
   npm run dev
   ```

The frontend defaults to `http://localhost:8000` for FastAPI. Set `VITE_API_URL` in `frontend/.env.local` to override it. The API allows `http://localhost:5173` and `http://127.0.0.1:5173` by default. For another origin, set `CAREER_OS_ALLOWED_ORIGINS` to a comma-separated list before starting FastAPI.

## Resume comparison

Sign in, open an application, and select **Resume match**. Paste the job description and resume text, then select **Analyze match**. The API compares recognized skill mentions and returns excerpts from both texts. Select **Save match** to store the texts and report with the application in Supabase.

The coverage percentage measures recognized skill mentions only. It does not verify experience, assess every requirement, or predict an employer’s ATS decision. The texts are sent to the configured API during analysis and are stored in Supabase when saved.

## Frontend checks

Run `npm run lint` and `npm run build` from the frontend directory.
