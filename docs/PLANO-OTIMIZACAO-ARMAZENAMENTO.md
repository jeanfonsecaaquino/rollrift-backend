# Otimização de armazenamento: comparação com o repositório e plano Spec Kit

Data: 30/12/2026. Base: dicas de otimização de um servidor Foundry VTT comparadas ao código deste repositório (`rollrift-backend`).

**Premissa sobre o "set de features da Microsoft":** assumo que é o **GitHub Spec Kit**, o fluxo de desenvolvimento guiado por especificação (*Spec-Driven Development*): `/constitution`, `/specify`, `/clarify`, `/plan`, `/tasks`, `/analyze`, `/implement`. Se você queria outro produto (Copilot, Microsoft Graph, Power Platform etc.), o mapeamento abaixo continua válido; só a estrutura do plano muda.

---

## 1. Resumo executivo

O Rollrift **não é um servidor Foundry VTT**. As dicas vieram de outro produto, com outro modelo de armazenamento. A comparação mostra três grupos:

| Grupo | Dicas | Situação no repositório |
| --- | --- | --- |
| **Aplicam-se hoje** | Lixo de mídia órfã; deduplicação; empacotamento/entrega HTTP; limites de resolução; retenção de dados que crescem sozinhos | Existem lacunas reais no código atual |
| **Aplicam-se só se o produto crescer** | Vídeo (VP9/AV1), áudio (Opus/FLAC), PDF, fontes WOFF2, SVG, GIF animado, fila assíncrona de conversão | Hoje o produto só aceita imagem PNG/JPEG/WebP e já converte para WebP no upload |
| **Não se aplicam** | Fog of War em LevelDB, chat log em LevelDB, flags de módulos, compêndios/lixeira do Foundry, hardlinks de sistema de arquivos como estratégia principal | O Rollrift usa PostgreSQL e um volume de imagens; os análogos são outros (ver §4) |

**Maior ganho real, hoje:** limpeza de arquivos órfãos em `uploads/` e deduplicação por hash. Nenhum deles depende de novo formato de mídia.

**Maior ganho de rede, hoje:** compressão das respostas JSON (o frontend busca o snapshot a cada ~2 s) e validação de cache das imagens. Isso não reduz disco; reduz tráfego.

**O que NÃO recomendo agora:** adotar AVIF, vídeo, áudio ou fila de conversão. O contrato atual (`contratos/stack-e-operacao.md`) diz que o storage é isolado para troca futura por S3 e que não se deve adicionar serviço que a API não usa. Trocar o codec de imagem ou criar pipeline assíncrono só faz sentido quando esses tipos de mídia existirem no produto.

---

## 2. Mapeamento: cada dica → onde ela cairia no código

Referências: `src/api/assets.service.ts` (`upload`, `get`), `src/api/controllers.ts` (`SceneController.upload`, `SceneController.file`), `src/bootstrap.ts`, `prisma/schema.prisma` (`Asset`, `Character`, `Handout`, `Scene`, `Roll`, `ChatMessage`, `CommandReceipt`, `ImportPreview`), `Dockerfile`, `docker-compose.yml`.

### 2.1 Imagens

| Dica | Estado no repositório | Onde aplicaria | Decisão |
| --- | --- | --- | --- |
| Mapas/fotos opacas → WebP ou AVIF | `upload()` rejeita tudo que não seja PNG/JPEG/WebP (`metadata.format`), redimensiona para 1800×1800 (`resize({fit:'inside', withoutEnlargement:true})`) e recodifica em WebP qualidade 82 | `AssetsService.upload()` | Manter WebP. AVIF ficaria mais lento de codificar e decodificar no navegador sem ganho que justifique agora |
| Tokens/tiles com transparência → WebP com alpha | O `sharp.webp({quality:82})` já preserva o canal alfa; o recorte é feito pelo cliente antes do upload | `AssetsService.upload()` | Já atendido. Não há necessidade de mudar |
| Ícones/arte vetorial → SVG minificado | SVG é rejeitado de propósito (só PNG/JPEG/WebP) | — | Fora do escopo. Aceitar SVG aumentaria a superfície de XSS/XXE sem necessidade |
| GIF/APNG animado → WebM | `animated:false` e o filtro de formato rejeitam animação | — | Fora do escopo |
| Recompressão `lossy → lossy` e "só substitui se menor" | O upload **sempre** recodifica (necessário para sanitizar: remover metadados/payload malicioso e limitar pixels) | `AssetsService.upload()` | Manter a recodificação por segurança. A parte "só substitui se menor" não se aplica igual: aqui o arquivo novo não substitui o original do usuário, ele é a única cópia guardada. Pode-se, como melhoria opcional, comparar WebP *lossless* vs qualidade 82 e guardar o menor (ver tarefa P3) |
| Resolução exagerada / teto por tipo de uso | Existe teto único de 1800×1800 para qualquer imagem (retrato, token, fundo de cena, objeto, handout) | `AssetsService.upload()`; falta um campo/categoria de uso no `Asset` | P2: aceitar teto menor por finalidade (ex.: token/retrato 512 px). Hoje o servidor não sabe para que a imagem será usada |
| `.bmp`, `.tif/.tiff` | `metadata.format` rejeita esses formatos | `AssetsService.upload()` | Fora do escopo; se o público precisar, habilitar leitura e converter para WebP é uma linha, sem mudar o armazenado |

### 2.2 Vídeo, áudio, fontes e PDF

Não existem no produto. Não há rota, campo, validação nem quota para esses tipos. `Asset` guarda `mime`, `width`, `height` e `size`, e `AssetsService.get()` devolve um único `path`; `SceneController.file` faz `createReadStream(...).pipe(res)`. Se algum dia forem adicionados:

- `SceneController.upload` e `FileInterceptor` (limite de 8 MB) precisariam de limite por tipo;
- `AssetsService.upload()` precisaria de `sharp`/`ffmpeg`/`qpdf` por tipo;
- `SceneController.file` precisaria de suporte a `Range` (vídeo/áudio) e `Content-Length`;
- a quota de 100 MB por campanha teria de contar novos tipos;
- a fila assíncrona só passaria a fazer sentido aí.

Hoje, **nenhuma tarefa** para esses formatos. Criar antes seria código morto.

### 2.3 Deduplicação e arquivos órfãos

| Dica | Estado no repositório | Onde aplicaria | Decisão |
| --- | --- | --- | --- |
| Deduplicação por hash / hardlink | `Asset.key = randomUUID() + '.webp'`. O mesmo arquivo enviado duas vezes gera dois arquivos. `key` é `@unique` em `Asset` | `AssetsService.upload()` (calcular SHA-256 do buffer já otimizado), `prisma/schema.prisma` (novo modelo de *blob* ou coluna `hash`), migration | **P1.** Deduplicar no nível do banco/serviço (tabela de *blobs* por hash + contagem de referências), não por hardlink do sistema de arquivos: o contrato prevê troca futura por S3 e hardlink não existe em S3 |
| Coleta de mídia órfã | `Asset` só é apagado em cascata junto com a `Campaign`. `Character.portraitAssetId`, `Handout.assetId`, `Scene.settings.backgroundAssetId` e `Scene.objects[].assetId` não têm FK nem cascata. Apagar ficha, handout, cena ou campanha **não apaga** o arquivo em `uploads/`. Não existe rota de exclusão de asset | Novo script/job que varre referências (modelos Prisma + JSON de `Scene`), `AssetsService`, `prisma/schema.prisma` | **P1.** Script `scripts/gc-assets.ts` com `--dry-run`, período de carência (ex.: 7 dias) e relatório de bytes liberados |
| Coleta de órfãos + quota | `upload()` calcula a quota somando `Asset.size` da campanha com `FOR UPDATE` | `AssetsService.upload()` | Com dedup, a quota continua sendo **lógica** (soma de `Asset.size`, que representa o que o usuário enviou); o disco passa a ser **físico** (blobs únicos). Não mudar a regra da quota |
| Deletar asset explicitamente | Não existe `DELETE /assets/:id` | `SceneController`, `GameService.assetForCampaign` (checagem de dono/GM já existe), `AssetsService` | P2: permitir exclusão só de asset sem referências, pelo dono ou GM; libera a referência do blob |
| Nomes sem espaços/caracteres especiais | O nome do arquivo físico já é UUID; `originalname` fica só como metadado, cortado em 100 caracteres | `AssetsService.upload()` | Já atendido |

### 2.4 Dados que crescem no banco (análogo ao "inchaço invisível do LevelDB")

O Foundry guarda em LevelDB; o Rollrift guarda em PostgreSQL. Não há Fog of War, chat em LevelDB nem flags de módulo. Mas existem tabelas sem política de retenção:

| Tabela | Por que cresce | Onde tratar |
| --- | --- | --- |
| `CommandReceipt` | Cada rolagem, mensagem, conclusão de rascunho e importação guarda o `result` JSON inteiro para sempre | Novo job de retenção. A idempotência só precisa valer por dias, não para sempre. Sugestão inicial: 30 dias |
| `ImportPreview` | Toda prévia de importação fica no banco; não confirmadas nunca são apagadas | Mesmo job: apagar prévias não confirmadas com mais de 30 dias |
| `Draft` | Rascunhos abandonados ficam para sempre | Mesmo job, prazo maior (ex.: 90 dias), ou deixar para decisão de produto |
| `Roll`, `ChatMessage` | Conteúdo de jogo; já paginado (limite 100, cursor). `snapshot()` traz só os 100 mais recentes | Não apagar sem decisão de produto. Se crescer, produtizar arquivamento/expurgo por campanha |
| `AuditEvent` | Hoje só grava `CHARACTER_GRANT` | Manter; baixo volume |

### 2.5 Rede e cache (não reduz disco, reduz tráfego)

| Dica | Estado no repositório | Onde aplicaria | Decisão |
| --- | --- | --- | --- |
| Compressão HTTP para textos | `bootstrap.ts` usa `helmet()` e `expressJson`; **não** há middleware de compressão; a API não serve arquivos estáticos de texto | `src/bootstrap.ts` (middleware `compression`, ou no proxy reverso em produção) | **P2.** O `snapshot` a cada ~2 s devolve fichas, cenas e históricos; gzip corta bastante o JSON |
| Cache de imagens | `SceneController.file` envia `Cache-Control: private, no-store`, sem `ETag`/`Content-Length` | `SceneController.file`, `AssetsService.get` | **P2.** `private, max-age=0, must-revalidate` + `ETag` evita rebaixar a mesma imagem a cada snapshot. Atenção: a revogação de acesso passa a valer na próxima validação, não imediatamente; por isso `must-revalidate` e não cache longo |
| Brotli pré-comprimido | Não há arquivos estáticos servidos pelo backend | — | Não se aplica |

### 2.6 Observações de segurança/arquitetura da própria dica

- **Hardlink/fdupes/rmlint no servidor:** funciona no Foundry, mas este repositório isola o storage para trocar por S3. Dedup por hash no serviço é portável; hardlink não.
- **Pipeline assíncrono com cron/systemd:** o upload atual é síncrono e usa só `sharp` → WebP, que é rápido. Criar fila agora adicionaria estado (fila, retentativa, falha parcial) para resolver um problema que não existe.
- **AVIF/VP9/AV1:** a própria dica alerta que AVIF codifica ~50% mais devagar e que WebM com transparência tem bug histórico no PixiJS. Sem mídia de vídeo no produto, não há o que migrar.

---

## 3. Plano no formato GitHub Spec Kit

### 3.1 `/constitution` — princípios que o plano deve respeitar

Extraídos de `contratos/stack-e-operacao.md`, `docs/GUIA-RETARDADO.md` e do código:

1. **Contrato primeiro:** mudança de rota/schema começa em `contratos/` e termina com `npm run contract:export` (`docs/openapi.json`).
2. **Assets continuam privados:** binário nunca em URL pública; leitura sempre por rota autenticada; nunca confiar em caminho de arquivo vindo do cliente.
3. **Sanitização não regride:** todo upload continua validado por decodificação real com `sharp`, com limite de pixels e reencodificação. Nenhuma economia pode pular a sanitização.
4. **Storage atrás de interface:** nada de hardlink nem lógica presa ao disco que impeça a troca futura por S3.
5. **Quota e autorização no servidor:** quota por campanha dentro de transação com `FOR UPDATE`; autorização por recurso em `GameService`.
6. **Migration explícita:** mudança de schema só via `prisma/migrations/.../migration.sql`; sem `db push`.
7. **Testes e validação reais:** unitário para regra pura, integração contra PostgreSQL real; registrar resultado em `docs/VALIDATION.md`.
8. **Nada de código morto:** só implementar o que o produto usa hoje.

### 3.2 `/specify` — especificação

**P1 — Evitar arquivo físico duplicado (`dedup`)**

- Como mestre/jogador, quando eu enviar uma imagem idêntica a outra já guardada, o servidor não deve consumir disco duas vezes.
- Requisito: o servidor calcula SHA-256 do arquivo já otimizado e só grava um novo arquivo se o hash for novo.
- Requisito: a quota da campanha continua contando o tamanho de cada envio (lógica); o armazenamento físico conta uma vez (blob).
- Requisito: excluir uma campanha, ficha ou handout não deve apagar um blob ainda usado por outro registro.
- Critério de aceite: enviar o mesmo PNG em duas campanhas diferentes → dois `Asset`, um arquivo em `uploads/`; somar `Asset.size` mantém a quota atual; `get()`/`file` funcionam para ambos.

**P1 — Remover mídia órfã (`gc`)**

- Como operador, quero listar e remover arquivos de `uploads/` que nenhum documento referencia, sem arriscar apagar asset em uso.
- Requisito: o script varre `Character.portraitAssetId`, `Handout.assetId`, `Scene.settings.backgroundAssetId` e `Scene.objects[].assetId`.
- Requisito: período de carência configurável (padrão 7 dias) por `createdAt`; `--dry-run` por padrão; saída com quantidade e bytes.
- Requisito: um asset é órfão só se nenhum dos quatro caminhos o referencia. `Asset.shared = true` não o torna órfão nem referenciado por si só.
- Critério de aceite: apagar cena/handout/ficha que usava um asset deixa o asset detectável como órfão; o `--dry-run` não altera nada; a execução real apaga a linha e o blob sem referências.

**P2 — Exclusão explícita de asset**

- Como dono do asset ou GM, quero apagar uma imagem que não uso mais.
- Requisito: `DELETE /assets/:id`; 403 para não dono/não GM; 409 se qualquer documento ainda referencia; apaga `Asset` e, se o blob ficar sem referências, o arquivo.

**P2 — Compressão de respostas JSON**

- Requisito: respostas JSON da API comprimidas (gzip/br) quando o cliente aceitar; binários de imagem intocados.
- Critério de aceite: `GET /campaigns/:id/snapshot` com `Accept-Encoding: gzip` devolve `Content-Encoding: gzip`.

**P2 — Revalidação de cache das imagens**

- Requisito: `GET /assets/:id/file` envia `ETag` forte (hash do blob) e `Cache-Control: private, max-age=0, must-revalidate`; requisição condicional com `If-None-Match` devolve 304 **depois** de checar permissão.
- Critério de aceite: segunda chamada igual devolve 304; usuário sem acesso continua recebendo 404.

**P2 — Retenção de dados operacionais**

- Requisito: job/script apaga `CommandReceipt` com mais de 30 dias e `ImportPreview` não confirmada com mais de 30 dias.
- Critério de aceite: recibo recente continua garantindo idempotência; recibo expirado não impede novo comando (mesmo `commandId` passa a ser tratado como novo).

**P3 (opcional) — Teto de resolução por finalidade**

- Requisito: permitir informar a finalidade no upload (ex.: `token`/`portrait` vs `scene`) e aplicar teto menor para token/retrato (ex.: 512 px). Sem finalidade, mantém 1800 px.
- Requisito: não quebrar o multipart atual (campo opcional).

**P3 (opcional) — Escolha lossless vs lossy no upload**

- Requisito: para PNG/WebP de origem (já sem perda), comparar WebP *lossless* e WebP q82 e guardar o menor; para JPEG, manter só q82. Nunca guardar arquivo maior que a alternativa.

**Fora de escopo:** AVIF, vídeo, áudio, PDF, fontes, SVG, GIF animado, fila assíncrona, hardlink de sistema de arquivos. Reavaliar apenas quando o produto passar a aceitar esses tipos.

### 3.3 `/clarify` — dúvidas e respostas padrão propostas

| Dúvida | Resposta padrão sugerida |
| --- | --- |
| A dedup vale entre campanhas? | Sim. O blob é global; `Asset` continua por campanha. Assim dois mestres que enviam o mesmo token compartilham o arquivo físico. |
| A quota muda? | Não. Continua somando `Asset.size` por campanha. Dedup só reduz o disco físico. |
| Qual o prazo da carência do GC? | 7 dias para assets nunca referenciados; se um asset já foi referenciado e depois perdeu a referência, usar `createdAt` do asset (mais simples) ou guardar `lastReferencedAt` (mais preciso). Começar pelo simples. |
| Pode apagar `Roll`/`ChatMessage` antigos? | Não sem decisão de produto. Só `CommandReceipt` e `ImportPreview`. |
| Cache de imagem pode servir conteúdo antigo após revogação de acesso? | Cada requisição revalida permissão antes de responder 304/200. Quem perdeu acesso recebe 404. |
| GC roda como quê? | Script manual (`tsx scripts/...`) na v1; agendamento por cron/systemd fica para operação, fora do repositório. |

### 3.4 `/plan` — desenho técnico

**Modelo de dados (migration nova, sem alterar a inicial):**

```
model AssetBlob {
  hash       String @id          // sha256 hex do arquivo otimizado
  key        String @unique      // nome do arquivo em UPLOAD_DIR
  mime       String
  size       Int                 // bytes do arquivo físico
  width      Int
  height     Int
  createdAt  DateTime @default(now())
  assets     Asset[]
}

model Asset {
  // ... campos atuais ...
  blobHash   String
  blob       AssetBlob @relation(fields: [blobHash], references: [hash])
  blobKey    String?              // legado: preencher na migration a partir do key atual
  // key atual pode virar derivado de blob.key; manter coluna ou remover numa etapa
  @@index([blobHash])
}
```

Alternativa mais simples (sem tabela nova): coluna `hash String` em `Asset`, arquivo nomeado `<hash>.webp`, e o GC só apaga o arquivo quando nenhum `Asset` com aquele `hash` existir. Menos código, menos integridade referencial. **Recomendo a tabela `AssetBlob`** porque deixa a contagem de referências e o ETag explícitos e é mais próxima do que um storage S3 com chave por hash faria.

**Backfill da migration:** para cada `Asset` existente, calcular `sha256` do arquivo em `UPLOAD_DIR` (o script de migration Prisma não acessa o disco do app com facilidade; fazer um passo de backfill em `prisma/seed` ou script separado `scripts/backfill-blobs.ts`). Enquanto o backfill não roda, `blobHash` precisa ser nullable **ou** o backfill roda antes de tornar a coluna obrigatória. Plano: migration adiciona `AssetBlob`, coluna anulável em `Asset`; script de backfill cria blobs e preenche; migration seguinte (ou o próprio script) torna obrigatória. Para um ambiente v1 ainda em desenvolvimento, um único script pós-migration resolve.

**Arquivos e funções afetados:**

| Arquivo / função | Mudança |
| --- | --- |
| `src/api/assets.service.ts` → `upload()` | Calcular `sha256` do buffer WebP; procurar/criar `AssetBlob`; gravar o arquivo só se o blob for novo; apagar o arquivo novo se a transação falhar e ele tiver sido criado; `Asset.key` passa a apontar para o key do blob; quota inalterada |
| `src/api/assets.service.ts` → `get()` | Devolver também `etag` (hash do blob) para o controller |
| `src/api/assets.service.ts` → novo `remove(id, user)` | Regras do P2: dono/GM, bloqueio 409 se referenciado, apaga `Asset`; apaga blob/arquivo se for o último |
| `src/api/assets.service.ts` → novo helper `references(assetId)` | Consulta os quatro caminhos de referência; reutilizado pelo GC e pelo `remove` |
| `src/api/controllers.ts` → `SceneController.file` | `ETag`, `Cache-Control` novo, `If-None-Match` → 304 após checar permissão; `Content-Length` do blob |
| `src/api/controllers.ts` → `SceneController` | Nova rota `DELETE assets/:id`; export OpenAPI |
| `src/bootstrap.ts` | Adicionar compressão das respostas JSON (dependência `compression` ou equivalente) |
| `src/api/schemas.ts` | Nada muda para P1/P2; campo opcional de finalidade entra só no P3 |
| `prisma/schema.prisma` + `prisma/migrations/<ts>_asset_blobs/migration.sql` | Novos modelos/colunas e índices |
| `scripts/gc-assets.ts` | Varredura de referências e remoção com `--dry-run`; usa a mesma regra de `references()` ou replica a consulta (preferir reutilizar o helper) |
| `scripts/retention.ts` | Apaga `CommandReceipt`/`ImportPreview` antigos por prazo configurável |
| `contratos/api-v1.md` e `contratos/stack-e-operacao.md` | Documentar dedup, `DELETE /assets/:id`, cache e retenção |
| `docs/openapi.json` | Regenerar com `npm run contract:export` |
| `test/integration/api.spec.ts` | Casos novos (ver tarefas) |
| `docs/VALIDATION.md` | Registrar o que foi verificado |

**Ordem de entrega (cada fase é independente e reversível):**

1. Fase 1 (P1): `AssetBlob` + dedup no upload + backfill.
2. Fase 2 (P1): `references()` + `scripts/gc-assets.ts` (`--dry-run`).
3. Fase 3 (P2): `DELETE /assets/:id`, cache/ETag no `file`, compressão em `bootstrap.ts`.
4. Fase 4 (P2): `scripts/retention.ts`.
5. Fase 5 (P3, opcional): finalidade no upload e escolha lossless/lossy.

### 3.5 `/tasks` — tarefas

**Fase 1 — dedup**
- [ ] T1. Adicionar `AssetBlob` e `blobHash` (anulável) em `prisma/schema.prisma`; criar migration SQL explícita; `npm run db:generate`.
- [ ] T2. Criar `scripts/backfill-blobs.ts`: lê todos os `Asset`, calcula `sha256` do arquivo em `UPLOAD_DIR`, cria `AssetBlob`, preenche `blobHash`; o arquivo físico existente vira o key do blob (sem renomear na v1 para não quebrar nada); idempotente.
- [ ] T3. Alterar `AssetsService.upload()` para calcular `sha256` do WebP, reutilizar `AssetBlob` existente e só gravar arquivo novo quando o hash for novo; manter transação, lock e quota; limpar arquivo novo em caso de erro.
- [ ] T4. Ajustar `AssetsService.get()` e `SceneController.file` para resolver o caminho pelo blob (compatível com assets legados sem blob até o backfill).
- [ ] T5. Integração: mesmo arquivo em duas campanhas → um arquivo em disco, dois `Asset`, quota inalterada; arquivo diferente → dois blobs; rollback em quota excedida não deixa blob/arquivo órfão.

**Fase 2 — GC de órfãos**
- [ ] T6. Implementar `AssetService.references(assetId)` (ou função pura + consultas) cobrindo `Character.portraitAssetId`, `Handout.assetId`, `Scene.settings.backgroundAssetId` e `Scene.objects[].assetId`.
- [ ] T7. Criar `scripts/gc-assets.ts`: lista assets sem referência e com `createdAt` anterior à carência; `--dry-run` padrão; `--days=N`; `--apply` remove linhas e blobs/arquivos sem referência; imprime resumo.
- [ ] T8. Teste de integração: asset usado por portrait/handout/fundo/objeto não é órfão; após remover a referência (PATCH/DELETE), passa a ser; `--dry-run` não muda o banco nem o disco.

**Fase 3 — exclusão, cache e compressão**
- [ ] T9. `DELETE /assets/:id` em `SceneController` → `AssetsService.remove()`; 403/409 conforme spec; `assert` de que apagar um asset referenciado não acontece.
- [ ] T10. `SceneController.file`: `ETag` = hash do blob, `Cache-Control: private, max-age=0, must-revalidate`, `Content-Length`, resposta 304 depois da checagem de acesso.
- [ ] T11. `bootstrap.ts`: middleware de compressão para JSON (não comprimir `image/*`).
- [ ] T12. Contrato: atualizar `contratos/api-v1.md` e `contratos/stack-e-operacao.md`; rodar `npm run contract:export`.

**Fase 4 — retenção**
- [ ] T13. `scripts/retention.ts`: `CommandReceipt` > 30 dias e `ImportPreview` não confirmada > 30 dias; `--dry-run`, `--days=N`.
- [ ] T14. Teste: recibo recente mantém idempotência; recibo antigo removido permite reexecução como comando novo.

**Fase 5 — opcional (só se houver demanda)**
- [ ] T15. Campo opcional de finalidade no upload + teto por finalidade (sem quebrar o multipart atual).
- [ ] T16. Ensaio de WebP lossless vs q82 em amostra real de PNG do produto antes de decidir; guardar o menor.

### 3.6 `/analyze` — riscos, alternativas e recomendação

**Riscos e mitigações**

| Risco | Mitigação |
| --- | --- |
| GC apagar imagem ainda usada | Varredura dos quatro caminhos + carência + `--dry-run` padrão + reconsulta na hora de aplicar |
| Dedup introduzir compartilhamento acidental entre campanhas | O blob é só bytes; a autorização continua por `Asset`/`campanha`. Nunca expor o key do blob em URL; leitura só por `/assets/:id/file` |
| Cache 304 atrasar revogação | Permissão checada antes de 304; `must-revalidate`; `no-store` continua uma opção se o produto exigir revogação imediata |
| Migration com backfill no disco | Fazer backfill em script separado e idempotente; coluna anulável até concluir; asset legado continua servível sem blob |
| Retenção de recibos quebrar retry antigo | Janela de 30 dias cobre com folga o retry de rede; documentar a nova semântica |
| Volume `uploads/` sem backup consistente | GC só remove o que o banco não referencia; rodar backup antes da primeira execução real |

**Alternativas comparadas**

| Alternativa | Prós | Contras | Quando escolher |
| --- | --- | --- | --- |
| Tabela `AssetBlob` + dedup no serviço (recomendada) | Portável para S3; contagem e ETag explícitos; testável | Migration + backfill | Situação atual |
| Coluna `hash` + nome de arquivo por hash | Mudança menor | Sem FK/contagem; GC precisa agrupar por hash na mão; mais fácil errar | Se o prazo for muito curto e o time aceitar o risco |
| Hardlink / `fdupes` no volume (dica do Foundry) | Zero código de aplicação | Não portável para S3; invisível ao banco; não resolve órfãos | Só se o deployment for 100% local e nunca migrar |
| AVIF/WebM/Opus/fila assíncrona | Menor consumo em outros tipos de mídia | Sem tipos de mídia hoje; custo de CPU e complexidade; contrato pede foco | Quando o produto aceitar esses formatos |

**Recomendação:** executar Fases 1–4, nessa ordem, e deixar a Fase 5 para quando o produto tiver mais de uma finalidade de imagem ou JPEG/PNG de alta qualidade como principal entrada. O ganho que as dicas prometem com codecs e vídeo não se traduz neste repositório; o ganho real está em não guardar o mesmo arquivo duas vezes e não deixar arquivo sem dono no disco.

### 3.7 `/implement` — verificação

Para cada fase, seguir o checklist de `docs/GUIA-RETARDADO.md` (§11):

1. `npm run build` — compila.
2. `npm test` — unitários passam.
3. `docker compose -p rollrift-test -f docker-compose.test.yml up --build --abort-on-container-exit --exit-code-from api-tests` — integração com PostgreSQL real.
4. `npm run contract:export` — `docs/openapi.json` atualizado quando houver rota/schema.
5. `docker compose up --build` e teste manual: upload repetido, leitura da imagem, `DELETE`, GC em `--dry-run`.
6. Registrar em `docs/VALIDATION.md` o que foi verificado e o que não foi.
