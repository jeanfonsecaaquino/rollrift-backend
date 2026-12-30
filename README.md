# Rollrift Backend

API e serviços locais do Rollrift. O projeto usa NestJS, Prisma, PostgreSQL e Keycloak para autenticação. O Docker Compose inicia a API, o banco e a configuração local de autenticação.

## Requisitos

- Git
- Docker Desktop com Docker Compose v2
- Node.js 24 e npm (para comandos de desenvolvimento e testes fora do Docker)

## Clonar e iniciar a aplicação completa

Clone os repositórios lado a lado para que o Compose encontre o frontend:

```bash
mkdir rollrift && cd rollrift
git clone https://github.com/jeanfonsecaaquino/rollrift-backend.git
git clone https://github.com/jeanfonsecaaquino/rollrift-frontend.git
cd rollrift-backend
docker compose -f docker-compose.full.yml up --build
```

Na primeira inicialização, o Compose aguarda o PostgreSQL, aplica as migrações, executa o seed local e inicia a interface. Depois, os endereços são:

- API: <http://localhost:3000/api/v1>
- Documentação OpenAPI: <http://localhost:3000/docs>
- Verificação de prontidão: <http://localhost:3000/api/v1/health/ready>
- Serviço de autenticação local: <http://localhost:8080>
- Aplicação web: rode o repositório `rollrift-frontend` em <http://localhost:5173>

O frontend encaminha `/api` para a API na porta 3000. O arquivo `docker-compose.full.yml` inclui o Compose do backend e adiciona o frontend do repositório irmão.

Para iniciar somente API, banco e autenticação, use `docker compose up --build` neste repositório. Depois, siga o README do `rollrift-frontend` para rodar a interface com Vite.

## Variáveis de ambiente

O Compose já define valores de desenvolvimento local. Para executar a API diretamente no host:

```bash
cp .env.example .env
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Ajuste `.env` se os serviços estiverem em endereços diferentes. O arquivo `.env` é local e ignorado pelo Git. Os valores padrão do Compose e do `.env.example` são apenas para desenvolvimento; substitua-os antes de qualquer implantação compartilhada.

## Comandos úteis

```bash
npm run dev                 # API em modo watch
npm run build               # compila TypeScript
npm start                    # inicia dist/main.js após o build
npm test                     # testes unitários
npm run test:integration     # testes de integração
npm run contract:export      # exporta a especificação OpenAPI
```

A stack pode ser encerrada sem remover os dados:

```bash
docker compose down
```

Para reiniciar o banco do zero, removendo os volumes locais:

```bash
docker compose down -v
```

Esse último comando apaga os dados locais persistidos.

## Estrutura

- `src/api`: controllers e serviços HTTP
- `src/auth`: validação de tokens e identidade
- `src/domain`: regras e modelos do jogo
- `prisma`: schema, migrações e seed local
- `infra/keycloak`: realm e tema de autenticação para desenvolvimento
- `contratos`: contratos de API, identidade, importação e operação compartilhados
- `test`: testes de integração

Não use os dados de desenvolvimento como contas ou segredos de produção.
