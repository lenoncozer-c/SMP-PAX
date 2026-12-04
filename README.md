# SMP PAX — versão oficial

Sistema de Melhoria PAX com autenticação e persistência Supabase, publicado no Vercel.

## Conteúdo do repositório

- `frontend/`: sistema web oficial, tela de primeiro acesso, identidade visual, configuração Vercel e template de importação em massa dos custos dos projetos.
- `supabase/functions/smp-api/`: autenticação, perfis e permissões, persistência do estado dos módulos e validações do servidor.
- `supabase/migrations/`: esquema inicial, bloqueio de bootstrap, estado do módulo Amostras e evolução de Gestão de Projetos/perfil `gestor_projetos`.
- `supabase/functions/smp-api/.env.example`: nomes e formatos de configuração, somente com placeholders.
- `docs/SMP-Especificacao-Backend-para-TI.md`: arquitetura, regras de negócio, autorização e rotas sugeridas para conversão PHP.
- `docs/MANUAL-Conversao-Backend-PHP-Localhost-SMP.md`: roteiro de conversão do backend para PHP e banco local/rede.

## Deploy web

O projeto Vercel usa a pasta `frontend` como raiz estática. Para deploy manual via CLI, execute `vercel --prod` dentro dessa pasta. O repositório pode publicar automaticamente quando a integração GitHub/Vercel estiver ativada.

## Supabase

O frontend acessa o projeto Supabase oficial por uma chave publishable. A chave de serviço e o hash do código de ativação ficam somente nos secrets do Supabase e nunca devem ser colocados no GitHub ou no HTML.

Para atualizar o backend, aplique primeiro as migrações pendentes em ordem e publique a função `smp-api`. Configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` (ou `SUPABASE_SECRET_KEY`) nos secrets da função. `SMP_BOOTSTRAP_SHA256` só é necessário para o primeiro cadastro de administrador; mantenha-o fora do GitHub e remova-o dos secrets após a configuração inicial.

## Conversão para PHP Localhost

Comece pelo [manual de conversão](docs/MANUAL-Conversao-Backend-PHP-Localhost-SMP.md) e pela [especificação técnica](docs/SMP-Especificacao-Backend-para-TI.md). Eles descrevem as telas e regras dos módulos Mapeamento/VSM, Kaizen, Gestão de Pessoas, Gestão de Projetos, Procedimentos, 5S e Amostras.
