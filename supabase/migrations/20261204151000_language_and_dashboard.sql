-- A person's language and home page layout. Additive: both are empty until chosen.
alter table public.user_preferences
  add column locale text constraint user_preferences_locale check (locale in ('en', 'km')),
  add column dashboard jsonb constraint user_preferences_dashboard check (
    dashboard is null or (jsonb_typeof(dashboard) = 'object' and pg_column_size(dashboard) <= 4000));
