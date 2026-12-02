Attempting to perform the InitializeDefaultDrives operation on the 'FileSystem' provider failed.
# SMP PAX

Código-fonte oficial do Sistema de Melhoria PAX, reunido para continuidade técnica e conversão do backend para PHP em localhost.

## Estrutura

- `frontend/`: interface oficial atual (HTML, logo e configuração de hospedagem estática).
- `supabase/functions/smp-api/`: implementação de referência do backend atual em Supabase Edge Functions.
- `supabase/migrations/`: estrutura SQL do banco, controles de acesso e bloqueio de primeiro administrador.
- `docs/`: manual e especificação funcional para a equipe de TI.

## Conversão para PHP localhost

Leia primeiro `docs/MANUAL-Conversao-Backend-PHP-Localhost-SMP.md` e depois `docs/SMP-Especificacao-Backend-para-TI.md`. O frontend atual conversa com a API documentada; na conversão, mantenha os contratos de autenticação, autorização por tela, persistência, relatórios e permissões descritos nesses documentos.

As migrações fornecem o schema e as políticas do banco Supabase usado como referência. Para localhost, o TI pode adaptar o schema para MySQL/MariaDB e implementar os mesmos fluxos no backend PHP. Este repositório não contém cópia de dados reais de produção, credenciais, chaves privadas ou senhas.

## Execução da interface atual

O front é estático. Para a versão Supabase, configure as variáveis/integração públicas previstas pelo projeto e mantenha as chaves privadas somente no backend. Não publique credenciais administrativas no navegador.

## Versão

Base oficial do SMP PAX preparada para a equipe de TI. Os arquivos de demonstração não fazem parte deste repositório.

