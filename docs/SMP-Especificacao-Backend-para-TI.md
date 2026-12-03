# SMP — especificação do backend para conversão em PHP

Este documento descreve a arquitetura e as regras de negócio que devem ser levadas da versão atual do SMP para o backend PHP. Ele foi preparado a partir do código da versão oficial corrigida.

## 1. Decisão de arquitetura

A **versão oficial** já usa Supabase Auth, uma Edge Function (`smp-api`) para autenticação/autorização e PostgreSQL para persistência compartilhada. O estado funcional está na linha `smp_state` (JSONB), com controle otimista de versão; usuários e permissões ficam em `smp_profiles`. O protótipo de demonstração LocalStorage continua separado.

Para a cópia PHP localhost, não há conversão automática. A interface deve trocar o cliente atual por chamadas à API PHP. O manual deste pacote e as regras abaixo descrevem o contrato funcional a preservar; não migre dados reais do Supabase para o repositório GitHub.

**Recomendação para o TI:** PHP com API JSON e **MariaDB ou MySQL** como banco relacional. O SMP tem vários usuários, permissões por tela e departamento, auditorias editáveis com histórico e arquivos anexos; esses dados precisam ser compartilhados e atualizados com consistência.

- Se o uso for em um único computador, o serviço PHP e o banco podem rodar nessa máquina.
- Se várias pessoas acessarem pela rede, instalar o sistema em um único servidor local e configurar os computadores para acessá-lo pelo endereço desse servidor. `localhost` em cada computador aponta para o próprio computador, não para um banco compartilhado.
- SQLite pode servir para uma instalação isolada em um computador. Para uso simultâneo por uma equipe, prefira MariaDB/MySQL.

## 2. Arquitetura sugerida

```text
Navegador (interface SMP)
        │ HTTPS ou rede local protegida — JSON
        ▼
API PHP (autenticação, autorização, regras e validações)
        ├── MariaDB/MySQL (dados e histórico)
        └── Pasta privada de arquivos (PDFs e imagens)
```

O navegador envia identificadores e alterações desejadas. O PHP identifica o usuário pela sessão, valida a permissão, aplica a regra de negócio e só então grava no banco. A interface nunca decide sozinha se um usuário pode ler, editar, excluir ou anular um registro.

## 3. Modelo de dados lógico

Usar chaves primárias estáveis (UUID ou identificadores equivalentes), datas em formato ISO e colunas de auditoria (`created_at`, `created_by`, `updated_at`, `updated_by`). Configurar o banco para `utf8mb4`.

### Usuários e permissões

- `users`: nome, login único normalizado, hash de senha, papel (`admin`/`usuario`), ativo e datas.
- `user_module_permissions`: usuário, módulo/tela e autorização.
- `user_procedure_departments`: departamentos de procedimentos liberados por usuário.
- `user_procedure_documents`: documentos de procedimentos liberados por usuário.

O administrador tem acesso completo. Para consulta de procedimento, exigir simultaneamente: acesso ao módulo, acesso ao departamento do documento e acesso ao documento. A configuração “todos os documentos dos departamentos liberados” deve ser representada explicitamente, para incluir também documentos futuros daquele departamento.

### Mapeamento de processos

- `clients`: clientes.
- `families`: famílias de produtos e seus dados gerais.
- `family_stage_templates`: etapas padrão da família, ordem e indicação sequencial/paralela.
- `greases`: graxas, família, status e informações do processo.
- `grease_clients`: relação muitos-para-muitos entre graxas e clientes.
- `process_stages`: etapas da graxa, ordem, modo de duração, horários/duração, datas, observações e anexos.
- `stage_ingredients` e `stage_reactors`: relações das etapas com ingredientes e reatores, caso esses dados estejam presentes no registro atual.

### Kaizen e gestão

- `kaizen_suggestions`: proposta, autor, avaliador, datas, avaliação e motivo de reprovação.
- `kaizen_projects`: código sequencial, sugestão de origem, líder, status e datas.
- `kaizen_project_stages`: projeto, nome, ordem, status, início, prazo previsto/realizado, relatório técnico e anexo.
- `kaizen_deadline_history`: etapa, prazo anterior/novo, motivo, autor e data.
- `activity_log`: tipo, título, entidade relacionada, usuário e data. Alimenta o calendário e os históricos de gestão.

### Procedimentos

- `procedure_departments` e `procedure_types`: cadastros usados pelos documentos.
- `documents`: nome, código, versão, departamento, tipo, data e referência do arquivo privado.
- `document_files`: caminho privado, nome original, MIME, tamanho e hash do PDF. Não salvar o PDF como base64 em `localStorage` nem expor o diretório de arquivos pela web.

Validar PDF no servidor: limite de 30 MB por arquivo, MIME e assinatura do conteúdo, além da extensão. Ao substituir um arquivo, manter o histórico de versões se a política do TI permitir; caso contrário, registrar a substituição no log.

### Módulo Amostras

O estado oficial é `amostrasLaboratorio`, separado em `catalogos`, `amostras` e `excluidos`:

- `catalogos`: clientes, produtos, operadores, analistas, reatores e tipos de análise. Cada produto referencia um cliente; PNT e PT existem por padrão e não podem ser removidos.
- `amostras`: OP, vínculos de produção, data/hora de chegada, início/fim, status, analista, resultados opcionais, observações, cancelamento e histórico de alterações.
- `excluidos`: cópia auditável dos registros removidos, com autor, data e justificativa.

A fila contém amostras aguardando análise ou em processo; ao salvar um resultado, a amostra deixa a fila. O painel e seu histórico mostram somente itens analisados (liberado, em processo ou reprovado), nunca os que aguardam análise. O card principal destaca até cinco OPs distintas, usando o resultado mais recente de cada OP.

### Auditorias 5S

- `s5_sectors`: setores.
- `s5_checklists`: setor, nome e versão.
- `s5_checklist_questions`: checklist, senso, texto e ordem.
- `s5_audits`: setor, checklist, data, auditor, acompanhante, nota calculada e estado.
- `s5_audit_questions`: cópia do texto/senso da pergunta usada na auditoria, resposta, nota manual e estado de anulação. Essa cópia preserva o relatório quando o checklist original mudar.
- `s5_findings`: pergunta da auditoria, descrição opcional e referência da imagem privada.
- `s5_audit_revisions`: auditoria, versão, justificativa, administrador, data/hora e alterações efetuadas.
- `s5_reports`: auditoria, versão do relatório, snapshot dos dados e data/autor de geração.

Excluir cadastros referenciados deve ser bloqueado ou exigir um fluxo explícito de arquivamento. Preferir `active`/`archived_at` para não apagar o histórico de auditorias e projetos.

## 4. Regras de negócio que devem ficar no PHP

### Autenticação e administração

1. Login usa usuário ativo e senha verificada no servidor.
2. Armazenar senhas com `password_hash()` e verificar com `password_verify()` (Argon2id quando disponível, ou bcrypt configurado corretamente). Nunca armazenar senha em texto ou usar SHA-256 simples como autenticação.
3. O primeiro administrador deve ser criado no procedimento de instalação, com troca obrigatória de senha. Não inserir senha padrão fixa no código-fonte.
4. Login é único após `trim` e normalização de caixa; rejeitar duplicados.
5. Impedir que o último administrador seja removido ou rebaixado. Impedir que o usuário remova a própria conta enquanto estiver autenticado.
6. Antes de excluir colaborador que lidera projetos, exigir transferência dos projetos.
7. Toda rota verifica sessão e permissão no servidor. Não confiar em papel, usuário ou permissão enviados no corpo da requisição.

**Atenção de segurança:** versões anteriores usavam uma senha administrativa fixa em validações no JavaScript. A versão oficial atual confirma a credencial pela autenticação do servidor. Na conversão, mantenha essa validação no backend, use `password_hash()` e `password_verify()` e registre quem autorizou a ação.

### Procedimentos

1. Para consultar um PDF, conferir novamente módulo, departamento e documento antes de transmitir o arquivo.
2. Para editar/excluir documentos, departamentos ou tipos, exigir permissão de gestão de procedimentos.
3. Não excluir departamento ou tipo que ainda tenha documentos vinculados; transferir/arquivar os documentos primeiro.
4. Código e versão do documento devem ser únicos conforme a regra atual.

### Mapeamento e VSM

1. Manter clientes, famílias, graxas e etapas ligados por chaves estrangeiras.
2. Preservar a ordem das etapas e a estrutura sequencial/paralela definida na família.
3. Validar horários e duração no servidor. Duração deve ser maior que zero; horários precisam estar no formato válido e início igual ao fim deve ser rejeitado quando o usuário escolheu modo por horário.
4. Compatibilidade com registros antigos sem `ordem` deve ser tratada na migração. Não descartar nem reorganizar etapas antigas silenciosamente.
5. Gravar atividades de mapeamento no log com usuário e data.

### Kaizen e gestão

1. Gerar código de projeto (`KZ-0001`, etc.) dentro de transação, com sequência protegida contra colisão entre usuários simultâneos.
2. Ao aprovar uma sugestão, criar o projeto e suas etapas padrão atomicamente. Se uma parte falhar, não deixar projeto parcial.
3. Somente administrador ou líder do projeto pode acessá-lo e alterá-lo, conforme regra atual.
4. A conclusão de etapa exige relatório técnico. Se houver próxima etapa pendente, iniciá-la após a conclusão da etapa atual.
5. Toda alteração de prazo exige motivo e gera histórico com prazo anterior, novo prazo, autor e data.
6. Registrar aprovações e atualizações no calendário/log, sem aceitar `user_id` enviado livremente pelo navegador.

### Amostras

- Exigir OP, cliente, produto vinculado àquele cliente, operador e reator para registrar uma amostra. Tipos de análise começam com PNT e PT; os resultados do laboratório são opcionais.
- Permitir apontamento somente a usuários com a tela da fila/resultado; a gravação, e não a abertura do formulário, efetiva a alteração de status. Cancelamento exige motivo.
- Separar permissões para registrar, fila, resultados, painel, cadastros, dashboard e canceladas. Filtrar registros e campos retornados no servidor; nunca confiar apenas no menu do navegador.
- Validar no servidor os vínculos de cliente/produto e os IDs dos cadastros. Fila não altera OP nem identificação de produção; exclusão e correção administrativa ficam restritas à permissão de dashboard/gestão definida para o módulo.
- Dashboard recebe intervalo de datas e cruza os gráficos com os filtros de dia, tipo e analista. Relatórios devem usar horários gravados pelo servidor.

### 5S

1. Os cinco sensos são Utilização, Organização, Limpeza, Padronização e Disciplina.
2. Cada senso vale 25 pontos; o checklist vale até 125 pontos.
3. Permitir de 1 a 5 perguntas por senso ao salvar um checklist. Cada pergunta recebe máximo `25 / quantidade de perguntas daquele senso`.
4. Nota por pergunta, conforme quantidade de desvios: zero desvios = máximo; um = metade; dois ou três = um quarto; quatro ou mais = zero.
5. A nota total é a soma das perguntas; manter cálculo decimal sem arredondamentos intermediários e limitar a nota manual ao intervalo de zero ao máximo da pergunta.
6. Ao finalizar auditoria, guardar snapshot do checklist e respostas, calcular a nota no servidor e criar a primeira versão do relatório na mesma transação.
7. Edição retroativa exige administrador autenticado, justificativa obrigatória e registro de data/hora e responsável. Anular desvio deve manter a evidência e o valor original no histórico; a nova pontuação e o dashboard refletem a revisão vigente.
8. Cada revisão cria nova versão do relatório; não sobrescrever relatórios anteriores. O relatório deve identificar desvios anulados, motivo, autor e horário.
9. Filtros de ano/semestre do dashboard usam data da auditoria; o ranking soma as pontuações das auditorias válidas no período, conforme a regra de produto vigente.

## 5. Rotas sugeridas da API

Os nomes podem ser ajustados pelo TI, mas as operações e suas autorizações devem ser mantidas.

| Área | Rotas sugeridas |
|---|---|
| Sessão | `POST /api/auth/login`, `GET /api/auth/session`, `POST /api/auth/logout` |
| Usuários | `GET/POST /api/users`, `GET/PATCH/DELETE /api/users/{id}`, `PUT /api/users/{id}/permissions` |
| Mapeamento | `/api/clients`, `/api/families`, `/api/greases`, `/api/greases/{id}/stages` |
| Kaizen | `/api/kaizen/suggestions`, `/api/kaizen/suggestions/{id}/evaluation`, `/api/kaizen/projects`, `/api/kaizen/projects/{id}/stages/{stageId}` |
| Gestão | `GET /api/activities`, `GET /api/management/summary` |
| Procedimentos | `GET /api/procedures/state`, CRUD `/api/procedures/departments`, `/types`, `/documents`, `GET /api/procedures/documents/{id}/file` |
| 5S | CRUD `/api/5s/sectors`, `/checklists`; `POST /api/5s/audits`; `GET /api/5s/audits`; `PATCH /api/5s/audits/{id}`; `GET /api/5s/audits/{id}/reports/{version}`; `GET /api/5s/dashboard` |
| Amostras | CRUD `/api/amostras/catalogos/{tipo}`; `POST /api/amostras`; `GET /api/amostras/fila`; `PATCH /api/amostras/{id}/resultado`; `POST /api/amostras/{id}/cancelamento`; `GET /api/amostras/painel`; `GET /api/amostras/dashboard?de=&ate=` |

Use códigos HTTP consistentes: `401` sem sessão, `403` sem permissão, `404` registro não encontrado, `409` conflito/duplicidade/vínculo e `422` validação de campos. Respostas de erro não devem revelar dados privados.

## 6. Transações, logs e arquivos

- Usar transações nas ações que gravam mais de uma tabela: aprovar Kaizen, excluir/transferir usuário, finalizar auditoria e revisar auditoria.
- Registrar autor e horário no servidor; usar fuso configurado para `America/Sao_Paulo` na apresentação e manter timestamps consistentes no banco.
- Proteger endpoints contra CSRF se a autenticação usar cookies; limitar tentativas de login; validar tamanho e formato de uploads; escapar conteúdo ao renderizar.
- Guardar anexos fora da pasta pública e entregá-los por rota PHP que verifica permissão. Armazenar metadados e hash no banco.
- Configurar backup do banco e dos arquivos no mesmo plano de retenção; testar restauração antes da entrada em uso.

## 7. Migração da versão local

1. Fazer cópia do arquivo e do armazenamento atual antes da migração.
2. Extrair o JSON de `localStorage` (`smp_local_v1`) com um exportador local controlado. O app atual não oferece um fluxo confiável de exportação completo para essa conversão.
3. Converter registros para as tabelas, preservar IDs/relações quando válidos e gerar relatório de conflitos ou registros inválidos.
4. Migrar PDFs/imagens para a pasta privada e substituir base64 por referências de arquivo.
5. Criar/redefinir credenciais no servidor; não migrar a senha administrativa embutida no código.
6. Comparar totais de clientes, famílias, graxas, usuários, projetos, setores, checklists e auditorias antes/depois.
7. Só então apontar a interface para a API PHP. Durante a conversão, manter uma cópia do JSON original para recuperação.

## 8. Critérios de aceite para o TI

- Dois navegadores autenticados veem os mesmos registros após salvar e atualizar.
- Usuário sem permissão recebe `403` mesmo chamando a API diretamente.
- Consulta a documento é bloqueada se faltar qualquer uma das permissões de módulo, departamento ou documento.
- A regra de pontuação 5S retorna os mesmos valores da tabela deste documento, e revisão atualiza o dashboard sem apagar versões anteriores.
- Concorrência não duplica códigos Kaizen nem sobrescreve edições silenciosamente.
- Nenhuma senha, PDF ou imagem privada fica acessível pelo código-fonte, URL pública previsível ou `localStorage`.
- Backup e restauração recuperam banco e arquivos relacionados.

