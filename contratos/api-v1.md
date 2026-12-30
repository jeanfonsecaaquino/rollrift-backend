# API HTTP v1 — frontend/backend

Base: `/api/v1`. JSON UTF-8; UUIDs; datas UTC ISO 8601; JWT Bearer Keycloak. Dados da aplicação nunca são autorizados somente pela interface. Todos os endpoints privados precisam de identidade e participação na campanha. O Swagger fica em `/docs`; documento em `/docs-json`.

## Convenções

- Listas: `{items: T[]}`; até 100 itens por consulta, paginação por `cursor` (UUID do último registro) e `limit` de 1 a 100 nos históricos.
- Entidades editáveis expõem `revision`. Mutações recebem a revisão esperada; conflito retorna 409 e exige recarga/reaplicação consciente.
- Ações de rolagem e conclusão de rascunho recebem `commandId` UUID. Repetir o mesmo comando/identidade/rota/payload devolve o resultado original; chave reutilizada com payload diferente retorna 409.
- Erro: `{statusCode, code, message, requestId, details?}`. Códigos: `VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `REVISION_CONFLICT`, `RULES_VIOLATION`, `IDEMPOTENCY_CONFLICT`, `PAYLOAD_TOO_LARGE`.
- 404 para recursos não visíveis evita revelar fichas de outras mesas. 403 para ação não permitida em recurso visível.
- IDs e nomes de campos são estáveis e independentes da tradução. Nunca enviar textos/HTML executáveis como templates.
- v1 usa snapshots e atualização HTTP periódica do frontend (2 segundos na mesa). Sem garantia de WebSocket nesta primeira entrega. A revisão permite detectar mudanças; rolagem confirmada só é exibida após commit.

## Recursos e operações

| Método e rota | Contrato resumido | Autorização |
| --- | --- | --- |
| GET `/health/live`, `/health/ready` | Processo e banco prontos | Pública |
| GET `/me` | Identidade local, subject e capacidade de criar campanha | Autenticado |
| GET `/systems` | Releases disponíveis, edição, schema e perfil inicial | Autenticado |
| GET/POST `/campaigns` | Listar mesas do usuário / criar `{name, systemReleaseId}` | Participante / papel mestre no realm |
| GET `/campaigns/:id` | Metadados da mesa e papel efetivo | Participante |
| GET `/campaigns/:id/snapshot` | Cenas, tokens, mensagens, rolagens e fichas autorizadas | Participante |
| GET `/campaigns/:id/members` | Membros e matriz de acesso a fichas | Mestre (matriz completa) |
| PUT `/campaigns/:id/members/:userId` | `{role: GM|PLAYER}` | Proprietário/mestre; preservar ao menos um mestre |
| GET/PUT `/campaigns/:id/config` | Perfil de criação e dados versionado | Participante lê; mestre altera com revisão |
| GET/POST `/campaigns/:id/characters` | Fichas visíveis / criar ficha livre | Jogador cria a própria se permitido; mestre administra |
| GET/PATCH `/characters/:id` | Projeção da ficha / edição com revisão | Dono/controle/mestre; leitura não permite mutação |
| PUT `/characters/:id/grants/:userId` | `{access: NONE|READ|CONTROL}` | Mestre da campanha |
| GET `/characters/:id/export` | Envelope Rollrift JSON, sem notas do mestre para jogador | Leitor; conteúdo conforme projeção |
| POST `/campaigns/:id/drafts` | `{name, mode: GUIDED|FREE}` e versão fixada | Participante autorizado |
| GET/PATCH `/drafts/:id` | Rascunho / `{revision, data}` com alocações e escolhas | Autor ou mestre |
| POST `/drafts/:id/validate` | Demonstrativo de base, bônus, erros e derivados, sem criar ficha | Autor ou mestre |
| POST `/drafts/:id/complete` | `{commandId, revision}`; valida e cria ficha atomicamente | Autor ou mestre |
| GET/POST `/campaigns/:id/macros` | Macros autorizadas / `{characterId,name,a,b,bonus,difficulty,audience}` | Controlador do personagem |
| PATCH/DELETE `/macros/:id` | Edição com revisão / remoção | Autor com controle ou mestre |
| POST `/macros/:id/roll` | `{commandId, bonus, audience?}` | Controle do personagem |
| POST `/campaigns/:id/rolls` | Rolagem livre `{commandId, characterId, count, sides, audience}` | Controle do personagem; perfil limita dado/pool |
| GET `/campaigns/:id/rolls` | Histórico projetado por audiência | Participante |
| GET/POST `/campaigns/:id/messages` | Histórico / `{text,audience,commandId}` | Participante |
| GET/POST `/campaigns/:id/scenes` | Cenas / criar `{name,...settings}` | Participante lê; mestre cria |
| PATCH `/scenes/:id` | Nome, ativo, fundo, grade/escala, objetos e revisão | Mestre |
| POST `/scenes/:id/tokens` | `{characterId,col,row}` | Mestre |
| PATCH/DELETE `/tokens/:id` | Posição com revisão / remover | Controlador ou mestre move; mestre remove |
| GET/POST `/campaigns/:id/handouts` | Conteúdo e notas / criar | Audiência autorizada / mestre |
| PATCH `/handouts/:id` | Texto, compartilhamento e revisão | Mestre |
| POST `/campaigns/:id/assets` | Multipart `file` imagem; tipo, tamanho e quotas validados | Participante; propriedade registrada |
| GET `/assets/:id/file` | Binário sanitizado, nunca URL pública permanente | Proprietário, mestre ou participante quando compartilhado |
| GET `/campaigns/:id/catalog` | Opções compatíveis com sistema/release | Participante |
| POST `/characters/:id/options` | `{entryId, revision}`; verifica duplicata/pré-requisito | Controle ou mestre |
| POST `/campaigns/:id/imports/preview` | `{format,payload}`; valida sem alterar fichas | Participante |
| POST `/imports/:id/commit` | `{commandId}`; aplica prévia validada | Autor ou mestre |
| GET/PUT `/preferences` | Tema, cor, densidade, movimento e painéis | Próprio usuário |

O corpo e respostas específicos de cada rota constam no Swagger e no código dos DTOs. Campos desconhecidos são rejeitados; campos de notas privadas e permissões não podem ser mass-assigned por jogadores.

## Projeções e regras

Ficha: `{id,campaignId,ownerId,name,data,portraitAssetId,revision,access,creation?,gmNotes?}`. `gmNotes` só existe para mestre. Leitura e controle são capacidades distintas.

Informações do personagem: `name` (1 a 100 caracteres), `data.description` (até 2000) e `data.bio` (até 10000). Edição usa PATCH com a revisão da ficha; dados de características e itens devem ser preservados ao enviar `data`. Textos são simples e a descrição breve começa vazia nas fichas antigas. Alterações de notas privadas continuam exclusivas do mestre.

Rolagem: `{id,commandId,characterId,name,faces,classifications,successes,target,audience,createdAt,rulesSnapshot,composition}`. `PUBLIC`: participantes; `GM`: autor e mestres; `BLIND`: somente mestres recebem faces, composição e interpretação. O autor de uma rolagem cega recebe recibo sem valores secretos. Tokens são projeções públicas da mesa, não autorização para consultar a ficha completa.

Cena: grade visual fixa em todo o board; tamanho de célula do renderer constante; escala de regras em `unitSize/unitName`. Posições dos tokens usam coordenadas em células, nunca pixels de viewport. Objetos usam unidades de célula, tamanho, rotação e ordem de camada; imagens referenciam assets autorizados. Só o mestre altera o cenário. O frontend não deve modificar posições persistidas ao mudar o tamanho da janela.

Criação: o servidor separa base, bônus e XP. Valida prioridades, tetos, custos, qualidades/defeitos e origem de cada ponto. Alterar o perfil não reinterpreta fichas/rolagens passadas.
