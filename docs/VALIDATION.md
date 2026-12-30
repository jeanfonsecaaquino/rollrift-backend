# Validação local — 30/12/2026

Correção posterior de edição: `Character.data.description` aceita texto simples de até 2000 caracteres; nome e história seguem no PATCH com revisão. 20 testes unitários e 10 integrados aprovados, incluindo persistência de nome/descrição/história, preservação de inventário, rejeição de revisão antiga e bloqueio de leitores.

Entrega posterior de itens de ficha: 20 testes unitários e 10 testes de integração aprovados. Novas rotas de criação/edição/remoção e rolagem de itens preservam controle, revisão, idempotência e sigilo de resultados cegos. Contrato executável atualizado em `openapi.json`; contrato funcional em `../../contratos/itens-de-ficha.md`. Fichas anteriores são normalizadas sem exigir migration SQL; os itens ficam no documento de dados da ficha.

Build Docker aprovado, migration inicial aplicada e seed concluído. API saudável em `http://localhost:3000/api/v1/health/ready`.

14 testes unitários passaram no estágio `test` do Dockerfile. 7 testes HTTP passaram com PostgreSQL 17 isolado: autenticação obrigatória, restrições de jogador, compartilhamento/revogação, revisão concorrente, deduplicação de rolagens e sigilo de faces cegas, controle de token e rejeição de importação inválida.

Reexecutar: `docker compose -p rollrift-test -f docker-compose.test.yml up --build --abort-on-container-exit --exit-code-from api-tests`.

O fluxo adicional pelo navegador conectado validou autenticação com Keycloak real, criação de ficha, permissões, rolagem cega, cenas/tokens e importação. As contas demonstrativas precisaram de `lastName` no realm para evitar interrupção do login por perfil incompleto; arquivo de importação e contas existentes corrigidos.

Relatório completo da workspace e limitações: `../../VALIDACAO.md`. Não há homologação de todos os livros V20 ou de outros sistemas. Repositório ainda sem commits.
