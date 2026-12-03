# Manual para conversão do backend do SMP em PHP Localhost

## O que este pacote entrega

- `SMP-Sistema-de-Melhoria-PAX-corrigido.html`: versão oficial atual do sistema.
- `SMP-Especificacao-Backend-para-TI.md`: modelo lógico, regras de negócio e rotas sugeridas.
- Este manual: roteiro prático para a equipe de TI converter o armazenamento local em backend PHP.

**Estado atual:** a versão oficial publicada usa Supabase Auth, PostgreSQL e a Edge Function `smp-api`; a demonstração local usa LocalStorage. Este pacote contém a API atual, migrações e documentação de referência, mas não contém um servidor PHP pronto. A conversão PHP deve reproduzir as regras do backend e substituir o acesso Supabase da versão oficial.

## 1. Escolher onde os dados ficarão

O SMP tem múltiplos usuários, regras de acesso, projetos, documentos e auditorias com histórico. Para uso da equipe, usar um banco relacional MariaDB ou MySQL instalado junto ao PHP no servidor local.

Se somente uma pessoa usar o sistema em um único computador, SQLite é uma alternativa. Se outras máquinas precisarem compartilhar os mesmos dados, não instalar uma cópia independente em cada uma: hospedar uma instância central e apontar os navegadores para o endereço desse computador. `localhost` sempre significa a própria máquina que está acessando.

## 2. Não transportar o `localStorage` para o servidor como está

O `localStorage` atual guarda coleções inteiras num JSON sob a chave `smp_local_v1`. É útil como fonte para a migração, mas não deve continuar como banco oficial porque:

- os dados ficam isolados por navegador e computador;
- limpeza dos dados do navegador pode apagá-los;
- qualquer pessoa com acesso ao navegador pode inspecitar ou alterar os registros;
- sessões e permissões são verificadas no cliente, portanto não protegem rotas no servidor;
- PDFs e imagens podem aumentar muito o tamanho armazenado.

Extrair o JSON com uma ferramenta de migração controlada, validar os registros e inserir nas tabelas relacionais. Fazer uma cópia de segurança antes e não apagar o armazenamento antigo até confirmar a migração e a restauração.

## 3. Ordem recomendada de implementação

1. **Inventariar os dados e telas:** Mapeamento/VSM, Kaizen, Gestão, Procedimentos, 5S e Amostras. Usar a especificação técnica como contrato.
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
- **Amostras:** validar no servidor OP, cliente, produto vinculado, operador e reator; manter PNT/PT como tipos padrão; aceitar resultados individuais opcionais; exigir motivo de cancelamento; ao salvar o resultado, atualizar o status e remover a amostra da fila. Não exibir amostras aguardando análise no painel/histórico.
- **5S:** calcular a pontuação no servidor. Cada senso vale 25; cada pergunta vale `25 ÷ perguntas do senso`; 0 desvios = máximo, 1 = metade, 2–3 = um quarto, 4+ = zero. Soma máxima: 125.
- **Revisão 5S:** somente administrador, justificativa obrigatória, trilha com data/hora e usuário, nova versão do relatório. Não apagar relatório nem evidência anterior.
- **Arquivos:** verificar tamanho, tipo e assinatura real do PDF/imagem; não confiar apenas na extensão informada pelo navegador.
- **Exclusões:** proteger vínculos e histórico; impedir apagar o último administrador ou excluir usuário que ainda lidera projetos sem transferência.

## 5. Segurança obrigatória

1. Uma senha administrativa fixa aparecia em verificações legadas no HTML. A versão oficial atual valida a credencial pelo serviço de autenticação; na conversão PHP, mantenha a validação no servidor e nunca reintroduza senhas fixas no front-end.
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
- Falha no meio de uma operação composta não deixa dados parciais.
- Backup e restauração recuperam registros e anexos.

## 7. Critério de liberação

Manter a versão local como referência somente até validar a migração. Liberar a versão PHP no servidor local depois de comparar dados e permissões, aprovar os testes de aceite e guardar uma cópia de recuperação. As alterações deste pacote não foram publicadas.

