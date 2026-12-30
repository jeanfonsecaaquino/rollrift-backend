# Backend Rollrift

Contrato comum: `../../contratos/`. NestJS em monólito modular com domínio puro separado de transporte e persistência. Prisma/PostgreSQL e migrations SQL explícitas. Keycloak para identidade; autorização por campanha/ficha no serviço de domínio. Swagger deriva dos controllers/DTOs.

Pastas: `src/auth` (JWT/JWKS), `src/domain` (regras e projeções), `src/api` (DTOs/controllers), `src/db` (Prisma), `prisma` (schema/migrations/seeds), `infra/keycloak` (realm local), `test` (integração real).

Nenhum dado de sessão confiável vem do protótipo/localStorage. Ações persistidas usam revisão e/ou commandId. Referências cruzadas validam a campanha antes de escrever. Imagens ficam em volume privado. Imports não preservam IDs/permissões da origem.
