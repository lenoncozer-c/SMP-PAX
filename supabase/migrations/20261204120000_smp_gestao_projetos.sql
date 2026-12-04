-- Adds the Gestão de Projetos collections and the dedicated project-manager role.
-- Existing application data is preserved; only missing collections receive defaults.

alter table public.smp_profiles
  drop constraint if exists smp_profiles_role_check;

alter table public.smp_profiles
  add constraint smp_profiles_role_check
  check (role in ('admin', 'user', 'gestor_projetos'));

update public.smp_state
set data = data || jsonb_build_object(
  'projetosGestao', coalesce(data->'projetosGestao', '[]'::jsonb),
  'plantasProjetos', coalesce(data->'plantasProjetos', '[]'::jsonb),
  'auditoriaProjetos', coalesce(data->'auditoriaProjetos', '[]'::jsonb),
  'projetoGestaoSeq', coalesce(data->'projetoGestaoSeq', '0'::jsonb),
  'kaizenDepartamentos', coalesce(data->'kaizenDepartamentos', '["Produção", "Manutenção", "Qualidade", "Logística", "Laboratório", "PCP", "Comercial", "Administrativo", "Recursos Humanos", "Segurança do Trabalho", "Outro"]'::jsonb),
  'kaizenSugestaoSeq', coalesce(data->'kaizenSugestaoSeq', '0'::jsonb)
),
updated_at = now()
where id = 1;
