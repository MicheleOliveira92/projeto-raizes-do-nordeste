# Raízes do Nordeste — API (Back-end)

| Item | Onde |
|---|---|
| Repositório | `https://github.com/MicheleOliveira92/projeto-raizes-do-nordeste` |
| Swagger (local) | <http://localhost:3000/docs> · JSON: <http://localhost:3000/docs-json> |
| Contrato OpenAPI exportado | [`docs/openapi.json`](docs/openapi.json) |
| Coleção Postman | [`postman/raizes-do-nordeste.postman_collection.json`](postman/raizes-do-nordeste.postman_collection.json) |
| Environment Postman | [`postman/local.postman_environment.json`](postman/local.postman_environment.json) |

---

## 1. Requisitos

| Ferramenta | Versão |
|---|---|
| Node.js | 20 ou superior |
| npm | 10 ou superior |
| PostgreSQL | 14 ou superior |

Stack: **NestJS 11 · TypeScript 5 · Prisma 6 (ORM + migrations) · PostgreSQL · JWT · bcrypt · class-validator · Swagger · Jest · Newman**.

## 2. Passo a passo

```bash
# 1) Dependências
npm install

# 2) Variáveis de ambiente
cp .env.example .env

# 3) Banco de dados
# PostgreSQL local → createdb raizes_nordeste

# 4) Migrations + dados de demonstração (seed)
npm run db:setup

# 5) Subir a API
npm run build && npm start
```

A API sobe em **http://localhost:3000** e o Swagger fica em **http://localhost:3000/docs**.

## 3. Usuários do seed

| Perfil | E-mail | Senha | Unidade |
|---|---|---|---|
| ADMIN (matriz) | `admin@raizes.com` | `Admin@123` | — |
| GERENTE | `gerente.recife@raizes.com` | `Gerente@123` | 1 – Recife |
| GERENTE | `gerente.salvador@raizes.com` | `Gerente@123` | 2 – Salvador |
| ATENDENTE | `atendente.recife@raizes.com` | `Atendente@123` | 1 – Recife |
| COZINHA | `cozinha.recife@raizes.com` | `Cozinha@123` | 1 – Recife |
| CLIENTE (fidelidade + marketing, 500 pontos) | `cliente@raizes.com` | `Cliente@123` | — |
| CLIENTE (sem consentimento) | `cliente.semfidelidade@raizes.com` | `Cliente@123` | — |

## 4. Como testar

### 4.1 Coleção Postman (evidência principal)

1. Importe no Postman os arquivos `postman/raizes-do-nordeste.postman_collection.json` e `postman/local.postman_environment.json`.
2. Selecione o environment **"Raízes — Local"**.
3. Com a API rodando, abra o **Collection Runner** e execute a coleção inteira, na ordem das pastas 00 → 09.

Pela linha de comando, use:

```bash
npm run test:postman     # Newman: gera docs/evidencias/
```

### 4.2 Testes automatizados

```bash
npm test
npm run test:e2e
```

Os testes e2e usam um banco separado, com o nome do banco do `.env` acrescido do sufixo `_test`, ou o banco definido em `TEST_DATABASE_URL`. Esse banco precisa existir:

```bash
createdb raizes_nordeste_test
```

### 4.3 Pelo Swagger

Abra `/docs` e faça `POST /auth/login` com `cliente@raizes.com` / `Cliente@123`. Depois clique em **Authorize** e cole o `accessToken`.

## 5. Endpoints

São 31 rotas e 38 operações. A documentação completa, com exemplos, está no Swagger.

| Recurso | Endpoints |
|---|---|
| Auth | `POST /auth/registrar` · `POST /auth/login` · `GET /auth/me` |
| Usuários / LGPD | `GET/POST /usuarios` · `GET/DELETE /usuarios/{id}` · `GET /usuarios/me/dados` · `GET /usuarios/me/consentimentos` · `PUT /usuarios/me/consentimentos/{finalidade}` · `DELETE /usuarios/me` |
| Unidades | `GET/POST /unidades` · `GET /unidades/{id}` · `GET /unidades/{id}/cardapio` · `PUT /unidades/{id}/cardapio/{produtoId}` |
| Produtos | `GET/POST /produtos` · `GET/PATCH /produtos/{id}` |
| Estoque | `GET /estoque?unidadeId=` · `POST /estoque/movimentacoes` · `GET /estoque/movimentacoes` |
| Pedidos | `POST/GET /pedidos` · `GET /pedidos/{id}` · `GET /pedidos/{id}/historico` · `PATCH /pedidos/{id}/status` · `POST /pedidos/{id}/cancelamento` · `GET /pedidos/{id}/pagamentos` |
| Pagamentos | `POST /pagamentos` · `POST /pagamentos/webhook` |
| Fidelidade | `GET /fidelidade/saldo` · `GET /fidelidade/historico` |
| Matriz | `GET /relatorios/vendas` · `GET /auditoria` |
| Sistema | `GET /health` · `GET /privacidade/politica` |
