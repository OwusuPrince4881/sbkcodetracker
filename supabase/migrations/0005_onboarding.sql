-- Onboarding state on the profile: the role the user picked and when they finished.
alter table public.profiles
  add column role text check (role in ('frontend','backend','fullstack','mobile','data','devops','student','other')),
  add column onboarded_at timestamptz;

grant update (role, onboarded_at) on public.profiles to authenticated;
