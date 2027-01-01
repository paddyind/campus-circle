-- What a Supabase project has before CampusCircle is added. Runs once, when the sandbox database is created.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE ROLE supabase_auth_admin LOGIN PASSWORD 'sandbox';
CREATE SCHEMA auth AUTHORIZATION supabase_auth_admin;
ALTER ROLE supabase_auth_admin SET search_path = auth;
GRANT CREATE ON DATABASE postgres TO supabase_auth_admin;
