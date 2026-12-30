# Rollrift Backend

API e serviços locais do Rollrift. O projeto usa NestJS, Prisma, PostgreSQL e Keycloak para autenticação. O Docker Compose inicia a API, o banco e a configuração local de autenticação.

## Requisitos

- Git
- Docker Desktop com Docker Compose v2
- Node.js 24 e npm (para comandos de desenvolvimento e testes fora do Docker)

## Clonar e iniciar a stack

```bash
git clone https://github.com/jeanfonsecaaquino/rollrift-backend.git
cd rollrift-backend
docker compose up --build
```

Na primeira inicialização, o Compose aguarda o PostgreSQL, aplica as migrações e executa o seed local. Depois, os endereços são:

- API: <http://localhost:3000/api/v1>
- Documentação OpenAPI: <http://localhost:3000/docs>
- Verificação de prontidão: <http://localhost:3000/api/v1/health/ready>
- Serviço de autenticação local: <http://localhost:8080>
- Aplicação web: rode o repositório `rollrift-frontend` em <http://localhost:5173>

O frontend encaminha `/api` para a API na porta 3000. Para iniciar a interface, siga o README do repositório `rollrift-frontend`.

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
- `test`: testes de integração
- `contratos`: contratos compartilhados com o frontend

Não use os dados de desenvolvimento como contas ou segredos de produção.
