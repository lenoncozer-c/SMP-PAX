-- Initializa o estado do módulo Amostras sem importar registros de demonstração.
-- Os cadastros PNT e PT são os tipos padrão solicitados para novas instalações.
update public.smp_state
set data = data || jsonb_build_object(
  'amostrasLaboratorio',
  jsonb_build_object(
    'catalogos', jsonb_build_object(
      'clientes', '[]'::jsonb,
      'produtos', '[]'::jsonb,
      'operadores', '[]'::jsonb,
      'analistas', '[]'::jsonb,
      'reatores', '[]'::jsonb,
      'analises', jsonb_build_array(
        jsonb_build_object('id', 'lab-default-pnt', 'nome', 'PNT', 'padrao', true),
        jsonb_build_object('id', 'lab-default-pt', 'nome', 'PT', 'padrao', true)
      )
    ),
    'amostras', '[]'::jsonb,
    'excluidos', '[]'::jsonb
  )
),
updated_at = now()
where id = 1
  and not (data ? 'amostrasLaboratorio');
