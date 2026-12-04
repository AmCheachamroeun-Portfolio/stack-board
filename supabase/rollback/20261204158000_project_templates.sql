-- Manual rollback of 20261204158000. NOT a migration: nothing runs this automatically.
-- Every saved project template is lost. Projects made from them stay.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204158000 --remote
begin;

drop function if exists public.create_project_from_custom_template(uuid, text, text, text, text, text,
  public.project_visibility, date, date);
drop function if exists public.save_project_as_template(uuid, text, text, boolean, boolean);
drop table if exists public.project_templates;
drop function if exists private.can_change_project_template(uuid, uuid);
drop function if exists private.without_mentions(jsonb);
drop function if exists private.template_plain_text(jsonb);

commit;
