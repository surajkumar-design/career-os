alter table public.scheduled_interviews
  drop constraint scheduled_interviews_google_event_check,
  add constraint scheduled_interviews_google_event_check
    check (length(google_event) <= 1024 and google_event ~ '^[A-Za-z0-9_-]+$');
