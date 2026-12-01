-- Move the privileged (SECURITY DEFINER) bodies of the dashboard RPCs into the
-- non-exposed `private` schema; the public API keeps thin SECURITY INVOKER
-- wrappers. Each definer still derives the user from auth.uid() itself.

alter function public.create_api_token(text) set schema private;
alter function public.revoke_api_token(uuid) set schema private;
alter function public.delete_my_account() set schema private;

revoke all on function private.create_api_token(text) from public, anon;
revoke all on function private.revoke_api_token(uuid) from public, anon;
revoke all on function private.delete_my_account() from public, anon;
grant execute on function private.create_api_token(text) to authenticated;
grant execute on function private.revoke_api_token(uuid) to authenticated;
grant execute on function private.delete_my_account() to authenticated;

create function public.create_api_token(p_name text)
returns jsonb
language sql volatile security invoker
set search_path = ''
as $$ select private.create_api_token(p_name); $$;

create function public.revoke_api_token(p_id uuid)
returns boolean
language sql volatile security invoker
set search_path = ''
as $$ select private.revoke_api_token(p_id); $$;

create function public.delete_my_account()
returns void
language sql volatile security invoker
set search_path = ''
as $$ select private.delete_my_account(); $$;

revoke execute on function public.create_api_token(text) from public, anon;
revoke execute on function public.revoke_api_token(uuid) from public, anon;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.create_api_token(text) to authenticated;
grant execute on function public.revoke_api_token(uuid) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
