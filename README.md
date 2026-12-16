# Casinha

PWA de tarefas domésticas para um casal. Regras e decisões em [`CLAUDE.md`](CLAUDE.md) e [`docs/mvp.md`](docs/mvp.md).

- `frontend/`: React + Vite + TS ([como mexer](frontend/CLAUDE.md))
- `backend/`: Go + gin numa Lambda, DynamoDB, Serverless Framework v3 ([como mexer](backend/CLAUDE.md))

## Deploy

GitHub Actions (`.github/workflows/deploy.yml`): push em `development` → stage `dev`; push em `main` → `prd`.

### Pré-requisitos (uma vez)

1. Secrets do repositório: `AWS_ACCESS_KEY_ID` e `AWS_SECRET_ACCESS_KEY`.
2. Parâmetros SSM em `sa-east-1` (compartilhados por dev e prd):

   ```bash
   aws ssm put-parameter --region sa-east-1 --type SecureString --name /casinha/user-a-pass --value 'SENHA-DA-PESSOA-A'
   ```

   ```bash
   aws ssm put-parameter --region sa-east-1 --type SecureString --name /casinha/user-b-pass --value 'SENHA-DA-PESSOA-B'
   ```

   ```bash
   aws ssm put-parameter --region sa-east-1 --type SecureString --name /casinha/jwt-secret --value "$(openssl rand -base64 48)"
   ```

3. Depois do primeiro deploy de cada stage, criar os dois usuários (nome e cor):

   ```bash
   ./backend/scripts/seed-users.sh dev
   ```

   Para trocar o nome de alguém:

   ```bash
   aws dynamodb update-item --region sa-east-1 --table-name casinha-tb-users-dev --key '{"id":{"S":"user-a"}}' --update-expression 'SET #n = :n' --expression-attribute-names '{"#n":"name"}' --expression-attribute-values '{":n":{"S":"Novo nome"}}'
   ```

O endereço do app é o output `SiteCdnDomain` do stack `casinha-<stage>`.

## Rodar local

```bash
cd backend && cp .env.example .env && go run ./cmd/local
```

```bash
cd frontend && npm install && npm run dev
```
