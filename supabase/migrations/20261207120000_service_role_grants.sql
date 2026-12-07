-- Grant the service role access to app tables (needed on newer Supabase projects).

-- Newer Supabase projects do not grant the service role access to
-- tables created in public. Server-side code (sign-in bootstrap,
-- invitations, audit logs, cleanup) uses the service role key.

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public
  grant all on tables to service_role;
alter default privileges in schema public
  grant all on sequences to service_role;
alter default privileges in schema public
  grant execute on functions to service_role;

