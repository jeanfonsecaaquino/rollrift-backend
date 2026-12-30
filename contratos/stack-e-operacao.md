# Stack e operação

Backend: Node 24 LTS, NestJS 11, TypeScript, **Prisma ORM 6**, PostgreSQL 17, Zod para schemas de entrada/domínio, Swagger/OpenAPI, Jest/Supertest. Prisma gera cliente e controla migrations SQL; `db push` e `synchronize` não são usados. ORM ajuda a organizar troca de fornecedor, mas JSONB, índices e migrations específicas ainda exigem adaptação/testes numa migração de banco.

Frontend: React 19 + TypeScript + Vite, React Router, Keycloak JS, cliente HTTP tipado, CSS com tokens do protótipo, Vitest + Testing Library. Estado de jogo vem da API; localStorage só para preferências não sensíveis quando explicitamente permitido. Não portar o estado global do protótipo como banco da aplicação.

Infra local Compose: PostgreSQL da aplicação, PostgreSQL do Keycloak, Keycloak com realm importado, job de migrations/seed e API. Frontend tem Dockerfile Nginx e serviço no Compose da raiz. Portas: API 3000, Keycloak 8080, frontend 5173; PostgreSQL da aplicação 5433 apenas para desenvolvimento local. Serviços publicados em 127.0.0.1. Volumes nomeados para banco/assets. Nada de `down -v` em rotinas de inicialização.

Assets: imagens recebidas em multipart, verificadas por decodificação Sharp, reencodificadas em WebP, limite de pixels e tamanho, armazenadas em volume privado e acessadas por rota autenticada. Interface de storage isolada para futura substituição por S3; não adicionar um serviço de storage que a API não usa.

Readiness exige banco conectado e migrations aplicadas. Seeds são idempotentes, não removem personagens/campanhas criados pelo usuário nem redefinem configs em execuções normais. Credenciais locais ficam documentadas somente como dados demonstrativos.

Testes: regras de criação e críticos, autorização, idempotência e projeções em unitários; rotas contra PostgreSQL real em integração; componentes React; Playwright com login mestre/jogador, criação, compartilhamento/revogação, cena/token, rolagem cega, importação e persistência após reload. Não considerar mocks como prova de compatibilidade PostgreSQL/Keycloak.
