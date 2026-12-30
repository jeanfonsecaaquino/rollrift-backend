# Importação e exportação de fichas

## v1: formatos explícitos

1. `rollrift-v1`: envelope `{format:'rollrift.character',version:1,systemId,edition,releaseVersion,character:{name,data,portraitAssetId?}}`.
2. `prototype-v1`: exportação explícita de um personagem do protótipo HTML; o usuário fornece apenas aquela ficha, não todo o localStorage com notas/históricos de outras pessoas. Adaptar características, antecedentes e escolhas. Não importar permissões, owners, IDs internos ou nomes de arquivo como caminhos do servidor.

Prévia retorna campos mapeados, avisos, erros, edição de origem e diferenças. Não grava ficha. Confirmação exige prévia válida e ainda autorizada; cria uma ficha nova com ID próprio e proprietário autenticado. As notas do mestre e concessões nunca vêm da carga importada. Duplicatas não são sobrescritas automaticamente. Assets externos não são baixados automaticamente.

Limites: JSON até 256 KiB e profundidade/tamanho validados; strings sem HTML executável; chaves desconhecidas rejeitadas. Campos de sistema passam pelo validador da release. Backend não faz `eval` de macros ou fórmulas.

## Formatos futuros — não presumir compatibilidade

Foundry Actor JSON depende do sistema, release e edição. Criar adapters específicos após exemplos autorizados e testes; a exportação do Foundry não é um formato universal de RPG. Roll20 pode demandar adapter por ficha e política de acesso/exportação da plataforma. PDF/OCR é outro produto, sem extração automática nesta v1. Importar livros, artes ou compêndios exige conteúdo autorizado. Conversão entre V20/V5 ou edições de D&D é uma migração explícita, não renomeação de campos.
