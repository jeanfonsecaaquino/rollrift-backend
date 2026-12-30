# Guia do projeto Rollrift Backend para um programador completamente perdido, sem vontade de ler código, que precisa entender isso mesmo assim

Este guia explica o projeto do zero: o que ele faz, como rodar, o que cada arquivo faz, quais foram as decisões de arquitetura e por que elas foram tomadas. Leia na ordem. Ao final, você deve conseguir ler o código e fazer sua primeira mudança com segurança.

---

## 1. O que é o Rollrift

Rollrift é uma plataforma de RPG de mesa virtual (VTT — *virtual tabletop*). Mestres criam campanhas ("mesas"), convidam jogadores, criam fichas de personagem, rolam dados, conversam, movem tokens em cenas e importam/exportam fichas.

O sistema inicial é **Vampiro: A Máscara V20** (sistema `vampire`, edição `V20`). O desenho não trava o produto no V20: configuração de criação, configuração de dados, catálogo e schema ficam guardados em cada `SystemRelease`, então outros sistemas podem ser adicionados no futuro.

**Este repositório é o backend.** Ele oferece:

- API HTTP REST em `/api/v1` (JSON), documentada em `/docs` (Swagger) e `/docs-json`.
- Autenticação delegada ao **Keycloak** (validamos tokens JWT, não guardamos senhas).
- Regras de jogo (criação de ficha, dados, itens, permissões, projeções).
- Persistência em **PostgreSQL** com **Prisma ORM**.
- Armazenamento local de imagens (com validação e sanitização).
- Ambiente local completo em **Docker Compose**.

O frontend (React + Vite) vive em outro repositório, `rollrift-frontend`. Ele conversa apenas com esta API. Não existe acesso direto ao banco pelo frontend.

### O que este repositório NÃO faz

- Não guarda senhas nem tokens de acesso (isso é do Keycloak).
- Não renderiza interface.
- Não usa WebSocket nesta versão. O frontend busca um *snapshot* da mesa a cada ~2 segundos.
- Não avalia código, macros ou fórmulas arbitrárias (`eval` nunca é usado).
- Não baixa imagens externas durante importação.
- Não garante suporte a todos os livros de V20 ou a outros sistemas (V5, D&D etc.).

---

## 2. Como o sistema se conecta (visão geral)

```
Navegador (rollrift-frontend, http://localhost:5173)
        │  1. Login (Authorization Code + PKCE S256)
        ▼
Keycloak (http://localhost:8080/realms/rollrift)
        │  emite JWT com audience "rollrift-api" e realm roles gm/player
        ▼
Frontend chama a API com  Authorization: Bearer <token>
        ▼
API NestJS (http://localhost:3000/api/v1)
        │  AuthGuard valida o JWT (JWKS) e cria/atualiza o User local
        │  Controllers → Zod valida entrada → GameService/AssetsService
        │  Domain puro (rules, permissions, sheet-entries) decide regras
        ▼
PostgreSQL 17 (porta 5433 no host, 5432 no container) via Prisma
        ▲
Arquivos de imagem em volume privado (`uploads/`)
```

O Keycloak tem um PostgreSQL próprio (`keycloak-db`), separado do banco da aplicação (`postgres`). Isso evita que dados de autenticação se misturem com dados de jogo e permite evoluir cada um no seu ritmo.

---

## 3. Como rodar o projeto

### 3.1 Com Docker (caminho recomendado)

Requisitos: Git, Docker Desktop com Compose v2.

```bash
# só backend + banco + Keycloak
docker compose up --build

# backend + frontend (clone rollrift-frontend ao lado desta pasta)
docker compose -f docker-compose.full.yml up --build
```

O que sobe:

| Serviço | O que faz | Porta no host |
| --- | --- | --- |
| `postgres` | Banco da aplicação | `127.0.0.1:5433` |
| `keycloak-db` | Banco do Keycloak | não exposta |
| `keycloak` | Autenticação, importa o realm `rollrift` e o tema | `127.0.0.1:8080` |
| `migrate` | Roda `prisma migrate deploy` + seed e termina | — |
| `api` | API NestJS | `127.0.0.1:3000` |
| `frontend` | Só no `docker-compose.full.yml` | `127.0.0.1:5173` |

Endereços úteis:

- API: <http://localhost:3000/api/v1>
- Swagger: <http://localhost:3000/docs>
- Prontidão: <http://localhost:3000/api/v1/health/ready>
- Keycloak: <http://localhost:8080>

Contas demonstrativas (criadas pelo realm de desenvolvimento — nunca use em produção):

| Usuário | Senha | Papel no realm |
| --- | --- | --- |
| `mestre` | `Mestre@12345` | `gm` |
| `jogador` | `Jogador@12345` | `player` |

O seed também cria a campanha "Noites de São Paulo", duas fichas (Elena, da jogadora; Luna, do mestre), uma cena ativa e uma macro.

Parar sem apagar dados: `docker compose down`. Apagar tudo (inclusive volumes): `docker compose down -v` — cuidado, isso remove o banco local.

### 3.2 Rodando direto no host (Node 24)

```bash
cp .env.example .env
npm ci
npm run db:generate     # gera o Prisma Client
npm run db:migrate      # aplica migrations
npm run db:seed         # dados de exemplo
npm run dev             # API em watch (tsx)
```

Comandos:

| Comando | O que faz |
| --- | --- |
| `npm run dev` | API em modo watch |
| `npm run build` | Compila TypeScript para `dist/` |
| `npm start` | Roda `dist/main.js` |
| `npm test` | Testes unitários (Jest) |
| `npm run test:integration` | Testes HTTP contra PostgreSQL real |
| `npm run contract:export` | Regenera `docs/openapi.json` |

### 3.3 Testes de integração

```bash
docker compose -p rollrift-test -f docker-compose.test.yml up --build \
  --abort-on-container-exit --exit-code-from api-tests
```

O compose de teste sobe um PostgreSQL temporário (`tmpfs`), aplica migrations e roda Jest. O teste se recusa a rodar se `DATABASE_URL` não contiver `rollrift_test` — proteção contra apagar dados de desenvolvimento.

---

## 4. Variáveis de ambiente

| Variável | Para que serve | Exemplo local |
| --- | --- | --- |
| `DATABASE_URL` | Conexão do Prisma com o PostgreSQL | `postgresql://rollrift:rollrift_local_only@localhost:5433/rollrift?schema=public` |
| `KEYCLOAK_ISSUER` | `iss` esperado no token (URL pública) | `http://localhost:8080/realms/rollrift` |
| `KEYCLOAK_JWKS_URL` | Onde baixar as chaves públicas (pode ser hostname interno do Docker) | `http://keycloak:8080/realms/rollrift/protocol/openid-connect/certs` |
| `CORS_ORIGINS` | Origens permitidas, separadas por vírgula | `http://localhost:5173` |
| `UPLOAD_DIR` | Pasta das imagens | `uploads` (no container: `/app/uploads`) |
| `PORT` | Porta da API | `3000` |

Por que `KEYCLOAK_ISSUER` e `KEYCLOAK_JWKS_URL` são separados? O token emitido pelo Keycloak traz `iss = http://localhost:8080/...` (o endereço que o navegador viu). Dentro do Docker, a API precisa buscar as chaves em `http://keycloak:8080/...`. Se trocássemos o issuer pelo hostname interno, a validação do token falharia. Por isso o issuer continua público e só o JWKS usa o endereço interno.

O arquivo `.env` é local e está no `.gitignore`. O `.env.example` documenta o formato. O Compose já injeta valores de desenvolvimento.

---

## 5. Mapa do repositório

```
notify-commits.sh / notify-commits.env   auxílio local: notifica commits e avisa ao entrar na pasta
package.json                             scripts npm e dependências
tsconfig.json                            TS estrito, CommonJS, ES2022
Dockerfile                               build multi-stage (build → test → runtime)
docker-compose.yml                       infra local: postgres, keycloak, migrate, api
docker-compose.full.yml                  inclui o compose acima + frontend
docker-compose.test.yml                  postgres temporário + execução dos testes
prisma/
  schema.prisma                          modelo de dados
  migrations/…_initial/migration.sql     SQL explícito da primeira versão
  seed.ts                                dados demonstrativos idempotentes
src/
  main.ts                                inicia o app na porta PORT
  bootstrap.ts                           criação do app: helmet, JSON, requestId, CORS, Swagger
  app.module.ts                          módulo raiz: controllers, providers, AuthGuard global
  common/errors.ts                       fail() e ApiErrorFilter (formato padrão de erro)
  auth/auth.ts                           TokenVerifier (JWKS/JWT) e AuthGuard
  db/prisma.service.ts                   PrismaClient com connect/disconnect
  domain/
    rules.ts                             criação de personagem, custos, dados (puro)
    permissions.ts                       quem vê o quê (puro)
    sheet-entries.ts                     itens da ficha e rolagens de item (puro)
    *.spec.ts                            testes unitários do domínio
  api/
    controllers.ts                       rotas HTTP (finas)
    game.service.ts                      regras transacionais, autorização, persistência
    assets.service.ts                    upload/sanitização/leitura de imagens
    schemas.ts                           esquemas Zod de entrada/saída
    openapi.ts                           converte Zod em JSON Schema para o Swagger
docs/
  ARCHITECTURE.md                        resumo arquitetural
  VALIDATION.md                          relatório de validação local (datas e resultados)
  openapi.json                           contrato executável exportado
  GUIA-JUNIOR.md                         este guia
contratos/
  *.md                                   contrato funcional comum backend/frontend
infra/keycloak/
  realm-rollrift.json                    realm, clientes, papéis e usuários de dev
  themes/rollrift/…                      tema visual do login
scripts/export-openapi.ts                gera docs/openapi.json
test/integration/api.spec.ts             testes HTTP com PostgreSQL real
```

Os arquivos em `src/` são compactos (várias instruções por linha). Isso é intencional no estilo do projeto, mas pode assustar no começo. Use o editor com *format document* para ler, e depois desfaça: o estilo original é compacto.

---

## 6. Conceitos do domínio

| Conceito | O que é | Onde vive |
| --- | --- | --- |
| **User** | Pessoa autenticada. Espelha o usuário do Keycloak (`subject = sub`). | Tabela `User` |
| **SystemRelease** | Uma versão de um sistema de jogo: schema, configuração de criação, dados e catálogo. | Tabela `SystemRelease` |
| **Campaign** | Uma mesa. Tem dono, um `SystemRelease`, configuração versionada e membros. | Tabela `Campaign` |
| **Membership** | Ligação usuário × campanha com papel `GM` ou `PLAYER`. | Tabela `Membership` |
| **Character** | Ficha de personagem. Tem dono, dados em JSON, notas privadas do mestre e revisão. | Tabela `Character` |
| **CharacterGrant** | Concessão de acesso de outro usuário à ficha: `READ` ou `CONTROL`. | Tabela `CharacterGrant` |
| **Draft** | Rascunho de criação de personagem (modo `GUIDED` ou `FREE`). Ao concluir, vira `Character`. | Tabela `Draft` |
| **Macro** | Atalho de rolagem ligado a uma ficha (duas características + bônus + dificuldade). | Tabela `Macro` |
| **Roll** | Resultado registrado de uma rolagem (macro, livre ou de item), com audiência. | Tabela `Roll` |
| **ChatMessage** | Mensagem de chat com audiência (`PUBLIC` ou `GM`). | Tabela `ChatMessage` |
| **Scene** | Cenário da mesa: fundo, objetos, grade, escala. No máximo uma cena ativa por campanha. | Tabela `Scene` |
| **Token** | Posição de um personagem em uma cena, em coordenadas de célula. | Tabela `Token` |
| **Asset** | Imagem enviada, sanitizada e guardada em volume privado. | Tabela `Asset` + arquivo |
| **Handout** | Texto/imagem compartilhável com os jogadores. | Tabela `Handout` |
| **ImportPreview** | Prévia de importação de ficha, salva antes de confirmar. | Tabela `ImportPreview` |
| **Preference** | Preferências visuais do usuário. | Tabela `Preference` |
| **CommandReceipt** | Recibo de comando idempotente (`commandId`), para não repetir ações. | Tabela `CommandReceipt` |
| **AuditEvent** | Registro de auditoria (hoje usado em concessões de ficha). | Tabela `AuditEvent` |

### Ficha em JSON: `Character.data`

`data` é JSONB porque cada sistema tem campos diferentes. No V20, o formato é:

```json
{
  "traits": { "Força": 1, "Destreza": 3, "Furtividade": 2, "...": 0 },
  "backgrounds": { "Contatos": 2 },
  "disciplines": { "Disciplina de clã I": 1 },
  "virtues": { "Consciência": 3, "Autocontrole": 3, "Coragem": 3 },
  "resources": { "Humanidade": 6, "Força de vontade": 3 },
  "merits": [{ "id": "memory", "name": "Memória apurada", "points": 2 }],
  "flaws": [],
  "options": ["silent"],
  "bio": "História longa…",
  "description": "Descrição curta…",
  "entries": [ /* itens descritivos, ver abaixo */ ]
}
```

`traits` mistura atributos (Força, Destreza, …) e habilidades (Furtividade, Lábia, …) num só objeto. Os nomes válidos estão em `ATTRIBUTE_GROUPS` e `SKILL_GROUPS` em `src/domain/rules.ts`.

### Itens da ficha (`data.entries`)

Cada item tem `id`, `category` (`backgrounds`, `disciplines`, `virtues`, `resources`, `merits`, `flaws`, `powers`, `weapons`, `equipment`), `name`, `rating` (bolinhas/nível), `maxRating`, `description`, `roll`, `shortcut`, `quantity`, `weight`, `equipped`, `damage`, `range`.

Regra importante de compatibilidade: fichas antigas não têm `entries`. Ao ler, `normalizeEntries()` **materializa** os itens a partir dos mapas antigos (`backgrounds`, `disciplines`, `virtues`, `resources`, `merits`, `flaws`) e **mantém esses mapas sincronizados** a partir de `entries`. Assim o frontend antigo continua funcionando e nenhum dado é perdido. O cálculo de `Humanidade`/`Força de vontade` continua derivado das virtudes; comprar virtude com bônus não recalcula recursos (há teste para isso).

### Rolagem de item (`entry.roll`)

`{ mode: 'pool' | 'sum', terms, diceCount, modifier, target, audience }`.

- `terms` (1 a 8): cada termo referencia `traits`, `backgrounds`, `disciplines`, `virtues`, `resources`, `entry` (outro item pelo id), `rating` (o nível do próprio item) ou `fixed` (valor fixo).
- Modo `pool`: soma os termos + modificador + bônus circunstancial → quantidade de dados (1 a 30); sucessos conforme o perfil de dados da campanha.
- Modo `sum`: rola `diceCount` dados e soma aos termos + modificadores; compara com `target`.
- O servidor lê os valores atuais da ficha. O cliente nunca envia resultados nem valores resolvidos.
- O resultado guarda `composition`, `entrySnapshot` e `characterRevision`, para provar quais dados foram usados.

### Papéis e acessos

- Papel de **realm** (`gm`): permite criar campanhas (`POST /campaigns`). Não dá acesso a campanhas de terceiros.
- Papel na **campanha** (`Membership.role`): `GM` ou `PLAYER`. Só o GM da campanha administra membros, configuração, cenas, handouts e concessões.
- Acesso à **ficha**:
  - Dono ou GM → `CONTROL` (ler, editar, rolar).
  - Outro membro com `CharacterGrant` → `READ` (só ler) ou `CONTROL`.
  - Sem concessão → `NONE` (recebe 404).
- Matriz de acesso é sempre calculada no servidor (`characterAccess` em `src/domain/permissions.ts`). O cliente nunca decide seu papel.

### Audiência de rolagens e mensagens

| Audiência | Quem recebe o quê |
| --- | --- |
| `PUBLIC` | Todos os participantes veem tudo. |
| `GM` | Autor e mestres veem; demais jogadores não recebem o item (é filtrado). |
| `BLIND` | Mestres veem faces e interpretação. O autor recebe só um recibo `{id, commandId, name, audience, createdAt, hidden: true}` — sem valores. Os demais não recebem nada. |

A projeção é feita por `projectRoll` / `projectMessage`. Nunca devolva a linha crua do banco para o cliente em rolagens/mensagens.

---

## 7. Modelo de dados e decisões de persistência

Arquivo: `prisma/schema.prisma`. Migração: `prisma/migrations/202612300001_initial/migration.sql`.

Decisões importantes:

1. **UUID em quase tudo.** IDs de entidade são `UUID` gerados pelo banco (`@default(uuid())`) ou enviados pelo cliente (`commandId`, `entry.id`). Evita IDs sequenciais previsíveis.
2. **JSONB para dados de jogo** (`data`, `config`, `settings`, `objects`, `result`, `definition`, `schema`, `creationConfig`, `diceConfig`, `catalog`). Cada sistema/edição tem campos próprios; um modelo relacional rígido exigiria migração a cada sistema novo. O preço é que o banco não valida o conteúdo — por isso a validação forte fica no Zod e no domínio.
3. **Enums no banco** para conjuntos fixos: `CampaignRole`, `Access`, `Audience`.
4. **`revision` nas entidades editáveis** (`Character`, `Campaign`, `Draft`, `Macro`, `Scene`, `Token`, `Handout`). É *controle de concorrência otimista*: o cliente envia a revisão que leu; o `UPDATE` usa `where: { id, revision }`. Se outro salvou antes, o Prisma lança `P2025`, o filtro de erro traduz para `409 REVISION_CONFLICT`. Sem isso, dois mestres salvando a cena ao mesmo tempo apagariam a alteração um do outro sem aviso.
5. **Chaves de idempotência** (`commandId`) em `Roll`, `ChatMessage` e `CommandReceipt`, com unicidade por `(userId, commandId)`. Um clique duplo ou retry de rede não duplica rolagens/mensagens.
6. **Restrições que só SQL expressa**:
   - Índice único parcial `Scene_one_active_per_campaign` (apenas uma cena `active = true` por campanha).
   - `CHECK (col >= 0 AND row >= 0)` em `Token`.
   - `ON DELETE CASCADE` para filhos de campanha/ficha; `RESTRICT` para donos e autores (não apaga usuário que tem campanhas).
7. **Migrações explícitas** (`prisma migrate deploy`), nunca `db push` nem `synchronize`. O histórico de migrações é a verdade do schema em produção.

Prisma foi escolhido em vez de SQL cru porque dá tipos, transações e relações com segurança; ainda assim, onde SQL é necessário (lock, índice parcial, check), usamos SQL explícito dentro de migrations ou `$executeRaw`.

---

## 8. Arquitetura do código

```
controllers.ts   → HTTP: rota, validação básica (Zod), delegação
game.service.ts  → orquestração: autorização, transação, idempotência, persistência
domain/*.ts      → regras puras: criação, dados, permissões, itens (sem banco, sem HTTP)
schemas.ts       → validação de entrada (Zod)
assets.service.ts→ imagens (Sharp + disco + banco)
auth/auth.ts     → JWT/JWKS + guarda global
common/errors.ts → formato único de erro
```

### Decisão: monólito modular

É um único deploy NestJS, com pastas por responsabilidade e não por "feature isolada em microserviço". O time ainda é pequeno e o domínio é fortemente ligado (campanha → ficha → rolagem → cena). Microserviços adicionariam rede, transações distribuídas e operação sem benefício agora. Se um dia precisar escalar separadamente, as fronteiras já existem (`domain` puro, `api`, `db`).

### Decisão: domínio puro separado

`src/domain` não importa Prisma nem NestJS. Ele recebe objetos e devolve decisões:

- `rules.ts`: `evaluateCreation(allocation, config, mode)` devolve `{valid, errors, ledger, data}`; `resolveDice(count, diceConfig, random?)` rola dados e classifica; `classify(face, config)` decide sucesso/neutro/crítico.
- `permissions.ts`: `characterAccess`, `projectRoll`, `projectMessage`.
- `sheet-entries.ts`: `normalizeEntries`, `entriesFromData`, `evaluateEntryRoll`.

Por quê: regra de jogo é o que mais muda e o que mais precisa de teste. Sendo pura, testa em milissegundos sem banco (veja `*.spec.ts`). Além disso, a mesma regra pode ser usada por scripts, seed ou um futuro job sem arrastar HTTP. `resolveDice` aceita um gerador aleatório injetado para os testes serem determinísticos; em produção usa `crypto.randomInt`.

### Decisão: validação com Zod nas bordas

Os DTOs de entrada são schemas Zod em `src/api/schemas.ts`, sempre `.strict()` (campo desconhecido é rejeitado). Um `ZodError` vira `400 VALIDATION_ERROR` com lista de caminhos e mensagens no filtro global.

Por que Zod e não `class-validator`? Um único lugar para validar e derivar tipos TypeScript (`z.infer`), bom para JSON aninhado profundo (ficha, cena, termos de rolagem) e fácil de reutilizar no domínio. O Swagger é gerado a partir do mesmo schema via `schemaOf()` (`src/api/openapi.ts`) e `@BodySchema(...)` nos controllers. Por isso o Swagger nunca fica "desatualizado" sem ninguém notar: ele sai do mesmo Zod. Rode `npm run contract:export` quando mudar contrato e versione `docs/openapi.json`.

Também há validação de tipos com `ParseUUIDPipe` em parâmetros `:id` e limites de corpo: JSON até 512 KiB (`bootstrap.ts`) e upload até 8 MB (`FileInterceptor`).

### Decisão: autenticação com Keycloak e guarda global

- `TokenVerifier` usa `jose` (`createRemoteJWKSet` + `jwtVerify`) exigindo `issuer`, `audience: 'rollrift-api'` e `algorithms: ['RS256']`.
- `AuthGuard` é registrado como `APP_GUARD` (global). Rotas públicas precisam de `@Public()` — hoje só `/health/live` e `/health/ready`.
- A cada requisição autenticada, o guard faz `upsert` do `User` pelo `subject` (sub do token), atualizando e-mail e nome, e anexa `req.user` com `realmRoles` de `realm_access.roles`.
- O frontend usa o cliente público `rollrift-web` com Authorization Code + PKCE S256; tokens ficam em memória. O cliente `rollrift-test-cli` (direct grants) existe só para integração local.

Por que não guardamos usuário/senha? Autenticação é um problema resolvido por provedor (Keycloak) com padrões maduros (OIDC, MFA, troca de senha, logout no provedor). A aplicação só precisa confiar no token assinado.

### Decisão: autorização por recurso e "404 em vez de 403"

Não existe middleware dizendo "esta rota é de GM". Cada operação carrega o recurso e verifica participação:

1. `member(campaignId, user)` busca `Membership`; se não existe → `404 NOT_FOUND` ("Mesa não encontrada.").
2. `member(..., requireGM)` → `403` se for jogador.
3. `character(id, user, control)` carrega ficha + grants, calcula acesso; se `NONE` → `404` (esconde que a ficha existe); se precisa controle e só tem leitura → `403`.

Por que 404 para recurso invisível? Para não vazar a existência de fichas/mesas de outras pessoas (enumeração de IDs). A regra está descrita em `contratos/api-v1.md`.

### Decisão: revisão + idempotência em operações críticas

Dois mecanismos diferentes que não devem ser confundidos:

- **`revision`** protege **edições** (estado lido → estado novo). Conflito = `409 REVISION_CONFLICT`; o usuário deve recarregar e reaplicar.
- **`commandId`** protege **comandos** (efeitos colaterais como rolar dado, enviar mensagem, concluir rascunho, confirmar importação). O cliente gera um UUID por *intenção*. Repetir o mesmo comando com o mesmo payload devolve o resultado original; o mesmo `commandId` com payload diferente (ou outra rota) devolve `409 IDEMPOTENCY_CONFLICT`.

Como funciona `GameService.command()` (`game.service.ts`):

1. Calcula `fingerprint` SHA-256 do payload canonizado (chaves ordenadas).
2. Abre transação Prisma.
3. Adquire `pg_advisory_xact_lock(hashtext(userId + commandId))` — serializa duas requisições simultâneas com o mesmo `commandId`.
4. Se já existe `CommandReceipt` para `(userId, commandId)`: mesmo `scope` e `fingerprint` → devolve `result` salvo; senão → 409.
5. Executa `run(tx)`, grava o `CommandReceipt` com o resultado e faz commit.

Os testes de integração disparam duas rolagens simultâneas com o mesmo `commandId` e verificam que o `id` retornado é o mesmo.

### Decisão: snapshots e polling em vez de WebSocket (v1)

`GET /campaigns/:id/snapshot` devolve campanha, fichas visíveis, macros, cenas, mensagens, rolagens e handouts — cada um já filtrado pela audiência do usuário. O frontend busca esse snapshot periodicamente (2 s). Escolha: menos infraestrutura e menos risco de condição de corrida; o custo é latência de até 2 s e tráfego periódico. A `revision` continua valendo para conflitos de edição, e uma rolagem cega só aparece para o mestre depois de confirmada no banco.

### Decisão: JSONB + validação Zod para fichas de sistemas diferentes

Cada sistema tem lista própria de atributos, habilidades, antecedentes e disciplinas. Guardar tudo em tabelas exigiria migrações e código novos para cada sistema. A alternativa escolhida: `SystemRelease` descreve o sistema (`schema`, `creationConfig`, `diceConfig`, `catalog`) e a ficha guarda um JSON validado por Zod. `validateTraits()` (em `game.service.ts`) confere que toda chave em `traits` existe nos grupos do V20 e que antecedentes/disciplinas/virtudes/recursos são conhecidos. `creationConfigSchema` impede perfis impossíveis (ex.: orçamento maior que a capacidade máxima das características).

O `SystemRelease` é a "receita" e a ficha guarda o resultado. Configurações de campanha (criação e dados) são copiadas no momento da criação da campanha/rascunho (`rulesSnapshot`) e congeladas ali: mudar a configuração da campanha incrementa `version` e não reinterpreta fichas ou rolagens antigas.

### Decisão: imagens fora do banco, servidas por rota autenticada

`AssetsService.upload()`:

- Verifica tamanho (≤ 8 MB) e formato real por decodificação com `sharp` (PNG, JPEG ou WebP; não confia no mimetype enviado).
- Limita pixels (`limitInputPixels: 24_000_000`) para evitar *decompression bombs*.
- Corrige orientação (`rotate`), redimensiona para caber em 1800×1800 e recodifica em WebP qualidade 82. Assim o arquivo servido não carrega payload malicioso embutido.
- Salva com nome aleatório (`randomUUID().webp`) em `UPLOAD_DIR` e registra metadados em `Asset`.
- Aplica quota de 100 MB por campanha dentro de transação com `FOR UPDATE` na campanha (evita duas requisições furando a quota ao mesmo tempo). Se a transação falhar, o arquivo é apagado.

A leitura em `GET /assets/:id/file` exige login e verifica se o usuário pode ver: GM, dono, asset compartilhado, retrato de ficha visível, token em cena, handout compartilhado, fundo/objeto de cena. Serve com `Cache-Control: private, no-store` e `X-Content-Type-Options: nosniff`. O binário nunca fica em URL pública.

### Decisão: criação de ficha em duas etapas (rascunho → ficha)

Criar personagem é um processo com regras de pontos (7/5/3 em atributos, 13/9/5 em habilidades, 5 antecedentes, 3 disciplinas, 7 virtudes, 15 pontos livres, até 7 de defeitos etc.). Guardar um rascunho (`Draft`) com `rulesSnapshot` permite:

- `GET/PATCH /drafts/:id` editar e revisar sem tocar em fichas;
- `POST /drafts/:id/validate` simular a validação e devolver o `ledger` (extrato de pontos) sem criar ficha;
- `POST /drafts/:id/complete` (idempotente, com `commandId` e `revision`) validar e criar a ficha atomicamente na mesma transação.

Modo `GUIDED` exige completar todos os orçamentos; `FREE` aceita qualquer distribuição dentro dos limites (usado também para criar ficha direta com `POST /campaigns/:id/characters`, que é aceita para qualquer membro e cria ficha do próprio usuário).

### Decisão: importação em duas etapas (prévia → confirmação)

`POST /campaigns/:id/imports/preview` valida o arquivo e **não grava ficha**; salva uma `ImportPreview` com o envelope normalizado e avisos. `POST /imports/:id/commit` confirma (idempotente) e cria uma ficha nova com dono = autor e `creation.mode = 'IMPORT'`. Regras:

- Formatos: `rollrift-v1` (envelope `rollrift.character` v1) e `prototype-v1` (`{name, data}` do protótipo HTML).
- JSON ≤ 256 KiB; sistema, edição e release precisam bater com o `SystemRelease` da campanha (`422 RULES_VIOLATION`).
- Nunca importa `gmNotes`, concessões, IDs internos ou donos. Assets externos não são baixados.
- Duplicatas não sobrescrevem; importação sempre cria ficha nova.

### Decisão: seed idempotente

`prisma/seed.ts` usa `upsert` com IDs fixos e `update: {}` — rodar de novo não altera dados existentes do usuário. Os usuários de seed usam os mesmos IDs/subjects dos usuários do realm local (`infra/keycloak/realm-rollrift.json`), então o primeiro login já conecta tudo. O seed é dado demonstrativo, não configuração de produção.

### Decisão: Docker multi-stage, não-root e healthchecks

`Dockerfile` tem três estágios: `build` (instala deps, gera Prisma Client, compila), `test` (roda `npm test`) e `runtime` (copia só `node_modules`, `dist`, `prisma` e `src/domain`, roda como usuário `node`). Assim a imagem final não inclui TypeScript, testes nem fonte de API — só o necessário para executar.

No Compose:

- `migrate` roda antes da API; a API só inicia se `migrate` terminar com sucesso (`service_completed_successfully`).
- Healthchecks: Postgres (`pg_isready`), API (`/health/ready`) e frontend. `GET /health/ready` executa `SELECT 1` no banco.
- Serviços publicados só em `127.0.0.1`.
- Dados em volumes nomeados; imagens em `rollrift_assets`.

### Decisão: testes em duas camadas

- **Unitários** (`src/domain/*.spec.ts`): regras puras. Não precisam de banco. Cobrem: orçamentos 7/5/3 e 13/9/5, custos de bônus, dívida de pontos, prioridades duplicadas, virtudes não recalculando Humanidade, perfis impossíveis, classificação de dados (d10 e d20), snapshot imutável das regras, permissões (leitura × controle, GM, cegas, mensagens privadas), itens legados (conversão sem perda, sincronização de bolinhas, duplicatas, níveis, rolagens compostas, referências ausentes, parada inválida).
- **Integração** (`test/integration/api.spec.ts`): sobe o `AppModule` real com supertest contra PostgreSQL real. Para não depender do Keycloak, gera um par RSA efêmero e sobrescreve `TokenVerifier` (o resto do fluxo — guard, banco, transações — é real). Testa: 401 sem token, jogador não cria campanha nem se promove, ficha privada esconde/404 e concessão/revogação, conflito de revisão, rolagem cega sem resultado para o jogador e com resultado para o mestre, idempotência em requisições concorrentes, token só move pelo controlador, importação inválida rejeitada, itens de ficha e rolagem de item com snapshot.

O `.env` de teste usa o banco `rollrift_test`; o teste recusa rodar em outro.

---

## 9. Fluxos principais passo a passo

### 9.1 Login e identidade

1. Frontend autentica no Keycloak (PKCE) e recebe um access token com `aud: rollrift-api` e `realm_access.roles`.
2. Qualquer chamada privada envia `Authorization: Bearer <token>`.
3. `AuthGuard` → `TokenVerifier.verify` → `upsert User` → `req.user` com `realmRoles`.
4. `GET /me` devolve o usuário e `canCreateCampaign` (true se tem `gm`).

### 9.2 Criar campanha

`POST /campaigns {name, systemReleaseId}` exige papel de realm `gm`. O serviço copia `creationConfig` e `diceConfig` do `SystemRelease` para `Campaign.config` e cria a `Membership` do criador como `GM`. Outros mestres só entram se convidados pelo dono/GM via `PUT /campaigns/:id/members/:userId` (que garante pelo menos um GM na mesa).

### 9.3 Conceder acesso a uma ficha

`PUT /characters/:id/grants/:userId {access: NONE|READ|CONTROL}` — só GM. `NONE` remove o grant. Também grava `AuditEvent`. O alvo precisa ser membro da campanha.

### 9.4 Editar ficha

`PATCH /characters/:id {revision, name?, data?, gmNotes?, portraitAssetId?}` — exige `CONTROL`. `gmNotes` só pode ser alterado por GM (jogador recebe 403). `data` é validado por `characterData` e por `validateTraits`. A atualização usa `revision` no `WHERE`; revisão antiga → `409`. A resposta é a projeção: `grants` nunca sai, `gmNotes` só sai para GM.

### 9.5 Rolar dados

- Livre: `POST /campaigns/:id/rolls {commandId, characterId, count, sides, audience}` — exige controle da ficha; `sides` precisa ser o do perfil da campanha (`422` se não).
- Macro: `POST /macros/:id/roll {commandId, bonus, audience?}` — a quantidade é `traits[a] + traits[b] + bônus da macro + bônus circunstancial`, limitada entre 1 e 30. O bônus circunstancial é limitado a −10..10 e a dificuldade vira `target`.
- Item: `POST /characters/:id/entries/:entryId/roll {commandId, bonus?, audience?}` — fórmula definida em `entry.roll`.

Todas passam por `command()` (idempotência), releem a ficha dentro da transação e devolvem `projectRoll(...)` — o autor de rolagem `BLIND` recebe só o recibo.

### 9.6 Cenas e tokens

- Cena: `POST /campaigns/:id/scenes` (só GM). `PATCH /scenes/:id` com `revision`; se `active: true`, desativa as outras da campanha na mesma transação (lock na campanha). Objetos e fundo usam assets da campanha que o usuário pode ver.
- Token: `POST /scenes/:id/tokens {characterId, col, row}` (só GM). Se `scene.settings.snap` for verdadeiro, `col`/`row` são arredondados. Coordenadas são em células — nunca pixels de viewport.
- Mover token: `PATCH /tokens/:id` — exige controle da ficha, ou seja, o dono/GM move; `DELETE` só GM.

### 9.7 Handouts e preferências

- Handouts: jogador só vê os com `shared: true`; GM vê todos. Criar/editar exige GM, com `revision`.
- Preferências: `GET/PUT /preferences` é sempre do próprio usuário (`userId = req.user.id`); o padrão é devolvido quando não há registro (`revision: 0`). `entryCategories` só controla atalhos de interface — não dá acesso a nada.

### 9.8 Erros

Formato único (`ApiErrorFilter`):

```json
{ "statusCode": 409, "code": "REVISION_CONFLICT", "message": "…", "requestId": "uuid", "details": null }
```

Códigos possíveis: `VALIDATION_ERROR` (400), `UNAUTHENTICATED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `REVISION_CONFLICT` (409), `CONFLICT` (409 — duplicata), `IDEMPOTENCY_CONFLICT` (409), `RULES_VIOLATION` (422), `PAYLOAD_TOO_LARGE` (413), `INTERNAL_ERROR` (500). O `requestId` também volta no header `X-Request-Id` e é logado em erros internos.

---

## 10. Como ler o código (ordem sugerida)

1. `README.md` e `contratos/api-v1.md` — visão funcional e rotas.
2. `prisma/schema.prisma` — o modelo mental dos dados.
3. `src/bootstrap.ts` e `src/app.module.ts` — o que é global (helmet, JSON, CORS, Swagger, guard).
4. `src/auth/auth.ts` — como a identidade chega a `req.user`.
5. `src/domain/permissions.ts` e `src/domain/rules.ts` — as regras (leia com os `*.spec.ts` ao lado; os testes são a melhor documentação do comportamento esperado).
6. `src/domain/sheet-entries.ts` + `src/api/schemas.ts` — item de ficha e validação.
7. `src/api/controllers.ts` — o mapa de rotas; escolha uma rota e siga até o `GameService`.
8. `src/api/game.service.ts` — o coração. Comece por `member`, `character`, `command` e `projectCharacter`, pois tudo passa por eles.
9. `src/api/assets.service.ts` — fluxo de imagens.
10. `test/integration/api.spec.ts` — exemplos completos de uso da API.

Ao ler `game.service.ts`, lembre-se do padrão que se repete: **carregar recurso → checar autorização → validar entrada (Zod) → validar regra de domínio → transação (com lock quando precisa) → projetar resposta**.

---

## 11. Checklist para adicionar uma funcionalidade

1. **Contrato:** descreva rota e formato em `contratos/` (se for compartilhado com o frontend).
2. **Schema Prisma** (se precisar de tabela/coluna): edite `schema.prisma`, crie `prisma/migrations/<timestamp>_<nome>/migration.sql` (com `npx prisma migrate dev --name <nome>` em ambiente local, nunca `db push`) e rode `npm run db:generate`.
3. **Domínio:** se a regra é de jogo, coloque uma função pura em `src/domain/` e escreva um teste em `*.spec.ts` antes ou junto.
4. **Zod:** adicione o schema de entrada em `src/api/schemas.ts` com `.strict()` e limites (tamanho máximo, faixa numérica).
5. **Serviço:** implemente em `GameService` (ou novo service) com verificação de membro/acesso, `revision` para edição ou `command()` para comando, e projeção adequada.
6. **Controller:** rota fina em `src/api/controllers.ts` usando `@BodySchema(...)` e `ParseUUIDPipe`.
7. **Erro:** use `fail(status, 'CODE', 'mensagem')` com um dos códigos padronizados; não invente códigos sem atualizar o contrato.
8. **OpenAPI:** rode `npm run contract:export` e confira o diff em `docs/openapi.json`.
9. **Testes:** unitário para regra; integração para rota (inclua casos de 401/403/404/409 se aplicável).
10. **Relatório:** registre o que foi validado em `docs/VALIDATION.md` (o contrato diz que só é "implementado" o que está validado).

---

## 12. Armadilhas comuns

- **Nunca** confie em papel/usuário vindo do corpo da requisição. Papel vem do token (realm) ou de `Membership` (campanha). Exemplo: `setMember` aceita só `{role}`, o alvo é o parâmetro da URL.
- **Nunca** devolva a linha crua de `Character` — use `projectCharacter` para remover `grants` e esconder `gmNotes` de jogadores.
- **Nunca** devolva `Roll`/`ChatMessage` sem `projectRoll`/`projectMessage`.
- **Não** use `update` sem `revision` em entidades editáveis; o padrão é `where: { id, revision: body.revision }` e traduzir `P2025` em conflito (o filtro já faz).
- **Não** invente um novo `commandId` no servidor. Ele vem do cliente e representa a intenção; reexecutar deve devolver o mesmo resultado.
- **Dados de ficha** vêm sempre via `characterData.parse` (que chama `normalizeEntries`) para sincronizar `entries` e os mapas antigos. Se você gravar `data` sem isso, as bolinhas ficam dessincronizadas.
- **Auditoria:** se a operação precisa de rastro, como concessões, crie `AuditEvent` na mesma transação.
- **Assets:** sempre valide que o `assetId` pertence à campanha e é visível (`assetForCampaign`). Nunca confie no caminho de arquivo vindo do cliente.
- **Testes de integração** exigem banco `rollrift_test`; nunca rode-os contra o banco de desenvolvimento.
- **Segurança de entrada:** campos como `__proto__`, `constructor`, `prototype` são rejeitados em nomes/chaves de traits para evitar *prototype pollution*.
- **Rolagem cega:** o autor recebe um recibo `hidden: true`; não adicione `result` nele "para o autor ver depois". Quem vê valores é o GM, via projeção.

---

## 13. Limitações atuais e próximos passos

- Sem WebSocket: atualização por snapshot/polling.
- Sem suporte homologado a sistemas além de V20 (o modelo já é parametrizado para outros `SystemRelease`, mas as regras de criação/dados nos schemas são do V20).
- Importação de livros, PDF/OCR, Foundry/Roll20 e imagens externas não existem na v1.
- Enums e fórmulas de macros/itens são estruturados (sem avaliação de expressões).
- Concessão de acesso não tem "revogação em tempo real" de conteúdo já carregado na tela do outro (vale para a próxima chamada).
- `AuditEvent` só é gravado em concessões hoje; se crescer, padronize ações (por exemplo `CHARACTER_GRANT`).
- O relatório `docs/VALIDATION.md` reflete uma data específica; atualize-o ao validar mudanças.

---

## 14. Referências

- `contratos/README.md` e demais arquivos em `contratos/` — contrato funcional compartilhado.
- `docs/ARCHITECTURE.md` — resumo arquitetural.
- `docs/VALIDATION.md` — histórico da última validação local.
- `docs/openapi.json` e `/docs` — contrato executável da API.
- `README.md` — comandos de execução.

### Ferramentas locais do repositório

`notify-commits.sh` não faz parte da aplicação: é um auxílio de produtividade. Ele vigia commits locais e remotos e mostra notificações com autor, mensagem e botões de ação ("Ver o que foi feito", "Baixar (git pull)", etc.). Instale o aviso ao entrar na pasta com `./notify-commits.sh --install-hook` e remova com `--uninstall-hook`. A configuração fica em `notify-commits.env`.
