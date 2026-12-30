# Itens de ficha, inventário e testes

`Character.data.entries` contém itens com `id`, `category`, `name`, `rating`, `maxRating`, `description`, `roll`, `shortcut`, `quantity`, `weight`, `equipped`, `damage` e `range`.

Categorias: `backgrounds`, `disciplines`, `virtues`, `resources`, `merits`, `flaws`, `powers`, `weapons` e `equipment`. Níveis usam bolinhas; os itens de inventário usam quantidade e estado equipado na apresentação. Descrições são texto simples, sem HTML executável.

Quando `entries` não existe, a leitura materializa os registros e escolhas antigos. Quando fornecido, `entries` é a fonte dos registros de antecedentes, disciplinas, virtudes, recursos, qualidades e defeitos. Esses registros continuam presentes para compatibilidade e referência em testes. IDs e pares categoria/nome duplicados são rejeitados. Valores numéricos, tamanho de texto e quantidade de itens têm limites de entrada.

| Método e rota | Corpo | Permissão |
| --- | --- | --- |
| POST `/characters/:id/entries` | `{revision,entry}` | Controle da ficha |
| PUT `/characters/:id/entries/:entryId` | `{revision,entry}` | Controle da ficha |
| DELETE `/characters/:id/entries/:entryId` | `{revision}` | Controle da ficha |
| POST `/characters/:id/entries/:entryId/roll` | `{commandId,bonus?,audience?}` | Controle da ficha |

`roll` pode ser `null` ou `{mode,terms,diceCount,modifier,target,audience}`. Cada termo tem `source` e, quando necessário, `key` ou `value`. Fontes: características (`traits`), antecedentes, disciplinas, virtudes, recursos, outro item (`entry`), nível do próprio item (`rating`) e valor fixo (`fixed`). Até oito termos, sem avaliação de código ou expressões textuais.

- `pool`: soma os termos, modificador persistido e bônus circunstancial para determinar o número de dados; resultado por contagem de sucessos conforme perfil da campanha.
- `sum`: lança `diceCount` dados e soma seus resultados aos termos e modificadores; `total` é comparado a `target`.
- Dados usam as faces do perfil ativo da campanha. Paradas fora de 1 a 30 são rejeitadas.
- O servidor lê os valores atuais da ficha. O cliente não envia resultados nem valores resolvidos de características.
- O resultado registra composição, revisão da ficha, item e regras usados. A projeção de audiência remove o resultado completo dos recibos cegos do jogador.
- Repetição de um `commandId` com a mesma operação/payload retorna o resultado original; alterações de payload com a mesma chave retornam conflito.

Exportação/importação nativa preserva os itens e definições. `Preference.data.entryCategories` controla as categorias dos atalhos por conta; não concede acesso a fichas ou testes.

Peso, dano e alcance são metadados descritivos. Esta entrega não automatiza consumo de munição, aplicação de dano ou regras completas de novos sistemas.
