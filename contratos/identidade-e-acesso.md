# Identidade e gestão de acesso

Keycloak, realm `rollrift`, cliente público `rollrift-web`, Authorization Code + PKCE S256. Redirects restritos a `http://localhost:5173/*`. Tokens ficam em memória; renovação pelo adapter; logout no provedor. Sem armazenamento de senha/tokens no banco de aplicação e sem fluxo de senha no frontend.

A API verifica assinatura com JWKS via biblioteca estabelecida, algoritmo permitido, issuer, audience `rollrift-api` e expiração. URL interna do JWKS pode usar hostname Docker; issuer continua sendo o endereço público do Keycloak. Não substituir issuer por hostname interno.

Papéis de realm: `gm`, `player`. `gm` permite criar uma nova campanha; dentro dela, Membership `GM|PLAYER` determina acesso. Um mestre não recebe acesso automático a outras campanhas. Dados enviados pelo usuário nunca escolhem seu próprio papel.

Proprietário de ficha controla a própria ficha; concessão READ permite consultar, CONTROL também permite editar e rolar. Mestre vê todas as fichas e todas as rolagens da sua campanha. Jogadores não veem notas privadas, faces cegas nem fichas não concedidas. A matriz de permissões é calculada pelo servidor. Remoção/revogação vale para a próxima chamada; conteúdo já visto não pode ser retirado da memória do destinatário.

Seeds de desenvolvimento criam mestre e jogador em realm separado com senhas locais demonstrativas. Imports de realm só devem rodar no ambiente local. A API não oferece bypass de autenticação no modo de execução normal. Testes unitários podem substituir o verificador por uma implementação de teste; os integrados devem usar tokens reais do realm de teste ou emissor efêmero controlado por teste.

Fontes: [adapter Keycloak](https://www.keycloak.org/securing-apps/javascript-adapter) e [containers Keycloak](https://www.keycloak.org/server/containers).
