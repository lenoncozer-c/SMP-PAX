# Manual para conversão do backend do SMP em PHP Localhost

## O que este pacote entrega

- `frontend/index.html`: versão oficial atual do sistema, conectada ao backend Supabase.
- `supabase/functions/smp-api/` e `supabase/migrations/`: implementação atual do backend e evolução do banco.
- `SMP-Especificacao-Backend-para-TI.md`: modelo lógico, regras de negócio e rotas sugeridas.
- Este manual: roteiro prático para a equipe de TI converter o armazenamento local em backend PHP.

**Estado atual:** produção usa Supabase Auth, uma Edge Function e Postgres com estado JSONB versionado. A versão local de testes pode funcionar com `localStorage`. Este material descreve o contrato e a conversão para PHP; não inclui servidor PHP nem banco local já configurado.

## 1. Escolher onde os dados ficarão

O SMP tem múltiplos usuários, regras de acesso, projetos, documentos e auditorias com histórico. A produção atual está no Supabase; para a conversão solicitada, usar banco relacional MariaDB ou MySQL junto ao PHP no servidor local.

Se somente uma pessoa usar o sistema em um único computador, SQLite é uma alternativa. Se outras máquinas precisarem compartilhar os mesmos dados, não instalar uma cópia independente em cada uma: hospedar uma instância central e apontar os navegadores para o endereço desse computador. `localhost` sempre significa a própria máquina que está acessando.

## 2. Não transportar o `localStorage` para o servidor como está

O `localStorage` das cópias offline/teste guarda coleções inteiras num JSON sob a chave `smp_local_v1`; a produção oficial não usa esse valor como fonte de verdade. Para a conversão, exporte o estado do Supabase com credenciais administrativas e mantenha o JSON local apenas como fonte opcional de teste. O `localStorage` não deve continuar como banco oficial porque:

- os dados ficam isolados por navegador e computador;
- limpeza dos dados do navegador pode apagá-los;
- qualquer pessoa com acesso ao navegador pode inspecitar ou alterar os registros;
- sessões e permissões são verificadas no cliente, portanto não protegem rotas no servidor;
- PDFs e imagens podem aumentar muito o tamanho armazenado.

Exportar `smp_state`, `smp_profiles`, `smp_audit_log` e os arquivos privados com ferramenta controlada, validar os registros e inserir nas tabelas relacionais. Fazer backup antes e não apagar a origem até confirmar a migração e restauração.

## 3. Ordem recomendada de implementação

1. **Inventariar os dados e telas:** Mapeamento/VSM, Kaizen, Gestão, Procedimentos e 5S. Usar a especificação técnica como contrato.
2. **Criar o banco e as migrações:** tabelas, chaves estrangeiras, índices e unicidade. Evitar manter todas as coleções como um JSON único.
3. **Implementar autenticação:** sessão PHP, senha com `password_hash()`/`password_verify()`, login normalizado e encerramento de sessão.
4. **Implementar autorização no servidor:** cada endpoint valida usuário, papel, módulo, tela, setor/departamento e registro solicitado.
5. **Criar serviços de domínio:** regras Kaizen, VSM, Procedimentos e 5S no PHP; não depender de cálculos enviados pelo navegador.
6. **Criar endpoints JSON:** começar por login/sessão e usuários, depois cadastros, operações dos módulos, relatórios e dashboard.
7. **Guardar arquivos com segurança:** PDFs e imagens numa pasta privada fora da raiz pública; no banco salvar caminho, tipo, tamanho e hash.
8. **Migrar os registros:** importar JSON, converter anexos, preservar relacionamentos e emitir relatório de falhas/duplicidades.
9. **Trocar o acesso do HTML:** encapsular leitura/gravação em chamadas `fetch('/api/...')`; remover dependências de `localStorage` como fonte oficial.
10. **Comparar resultados:** conferir contagens, permissões, notas, PDFs, dashboards e histórico antes de liberar o servidor local.

## 4. Regras que não podem ficar apenas no navegador

- **Acesso:** usuário ativo, papel e permissões devem ser conferidos em toda requisição. Ocultar uma tela no menu não é autorização.
- **Procedimentos:** exigir simultaneamente acesso ao módulo, departamento liberado e documento permitido antes de entregar o PDF.
- **Kaizen:** gerar código sequencial e criar projeto/etapas numa transação. Acesso ao projeto é de administrador ou líder. Exigir relatório técnico na conclusão, histórico de prazo com justificativa e autoria.
- **Projetos (Gestão):** ao criar projeto, registrar o usuário autenticado como líder; usuário comum só edita os próprios projetos. Administrador e perfil `gestor_projetos` podem editar todos, sem ignorar as permissões de tela. Gerar código por planta no servidor.
- **Custos do projeto:** orçamento não compromete CAPEX; pedido empenha; NF consome. Orçamento→pedido exige número do pedido; pedido→NF exige número da NF. Cancelamento deve revalidar a senha da conta e manter trilha de auditoria. Importação Excel substitui custos em uma única transação após validação completa.
- **Amostras:** cliente/produto/operador/reator são obrigatórios; produto pertence ao cliente. Somente salvar efetiva resultado/status. Ao salvar resultado, remover a amostra da fila de pendentes. O painel lista apenas amostras que o laboratório já analisou.
- **5S:** calcular a pontuação no servidor. Cada senso vale 25; cada pergunta vale `25 ÷ perguntas do senso`; 0 desvios = máximo, 1 = metade, 2–3 = um quarto, 4+ = zero. Soma máxima: 125.
- **Revisão 5S:** somente administrador, justificativa obrigatória, trilha com data/hora e usuário, nova versão do relatório. Não apagar relatório nem evidência anterior.
- **Arquivos:** verificar tamanho, tipo e assinatura real do PDF/imagem; não confiar apenas na extensão informada pelo navegador.
- **Exclusões:** proteger vínculos e histórico; impedir apagar o último administrador ou excluir usuário que ainda lidera projetos sem transferência.
- **Projetos:** validar códigos únicos de planta, projeto e CAPEX; escopo do líder, gestor de projetos e administrador é aplicado em toda leitura e gravação; preservar histórico de custos, alterações, cancelamentos e auditoria.
- **Planilhas:** validar todas as linhas antes de persistir. Não aceitar fórmulas/cabeçalhos alterados como dados confiáveis, e não substituir custos até a confirmação da importação válida.

## 5. Segurança obrigatória

1. Versões antigas/offline podem conter verificações de senha fixa no HTML. A versão oficial conectada remove essas comparações; no PHP, revalidar a senha da conta no servidor e jamais reintroduzir uma senha compartilhada no cliente.
2. Não usar o hash local atual como formato final de autenticação. Solicitar redefinição de senha durante a migração ou criar credenciais temporárias que precisem ser alteradas no primeiro acesso.
3. Nunca retornar hash de senha, conteúdo de PDF ou dado sem permissão no endpoint de estado geral.
4. Usar consultas preparadas, proteção CSRF para sessões por cookie, limite de tentativas de login e mensagens de erro sem detalhes internos.
5. Registrar ator e horário no servidor. Não aceitar o nome/ID do usuário que o navegador mandar como prova de identidade.
6. Backups devem incluir o banco e os arquivos privados associados, e a restauração deve ser ensaiada.

## 6. Testes de aceite antes de entregar

- Dois computadores acessam a mesma instalação e veem os dados compartilhados após salvar e atualizar.
- Usuário sem acesso recebe `403` ao chamar o endpoint diretamente, mesmo que tente contornar a interface.
- Acesso a procedimento bloqueia quando falta permissão de módulo, departamento ou documento.
- Casos 5S de 0, 1, 2, 3 e 4 desvios geram as notas previstas; revisão muda os indicadores e conserva versões anteriores.
- Auditorias filtradas por ano e semestre conferem com o histórico; imagens aparecem apenas para usuários autorizados.
- Ações concorrentes não duplicam o código Kaizen nem perdem alterações.
- Dois usuários criando projeto simultaneamente na mesma planta recebem códigos sequenciais distintos; usuário comum não consegue editar projeto de outro líder nem chamando a API diretamente.
- Orçamento, pedido, NF, conversões, cancelamentos e importação Excel refletem CAPEX e dashboard corretamente; falha parcial reverte a operação.
- Amostra só sai da fila e recebe status após salvar resultado; abandono do formulário não modifica os dados.
- Falha no meio de uma operação composta não deixa dados parciais.
- Backup e restauração recuperam registros e anexos.

## 7. Critério de liberação

Manter a versão local como referência somente até validar a migração. Liberar a versão PHP no servidor local depois de comparar dados e permissões, aprovar os testes de aceite e guardar uma cópia de recuperação. As alterações deste pacote não foram publicadas.

