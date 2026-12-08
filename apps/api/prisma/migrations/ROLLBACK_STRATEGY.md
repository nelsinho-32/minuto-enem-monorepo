# Estratégia de Migração e Rollback — Minuto ENEM (`@minuto-enem/api`)

## 1. Fluxo Oficial de Deploy e Produção
- **Nunca utilize `prisma db push` em homologação, CI ou produção.**
- Todo deploy executa obrigatoriamente `npm run migrate:deploy` (`prisma migrate deploy`) antes de subir `dist/server.js` e `dist/worker.js` (automatizado no script `npm run start:prod`).
- Toda nova alteração em `apps/api/prisma/schema.prisma` deve gerar uma pasta numerada em `apps/api/prisma/migrations/<YYYYMMDDHHMMSS_nome>/migration.sql` acompanhada de `rollback.sql` quando envolver mudanças sensíveis.

## 2. Padrão Expand-and-Contract para Mudanças Sensíveis
1. **Expand (Release N):** Adicionar novas colunas como opcionais (`NULL` ou com `DEFAULT`), criar novas tabelas/índices com `IF NOT EXISTS` e manter compatibilidade dupla no código.
2. **Backfill:** Preencher dados históricos de forma idempotente em lotes pequenos.
3. **Contract (Release N+1):** Somente após confirmar estabilidade em produção, remover leitura da coluna legada e aplicar `DROP COLUMN` em migração futura.

## 3. Procedimento de Rollback Seguro
Caso um release precise ser revertido após `prisma migrate deploy`:
1. Reverta o tráfego da aplicação para a imagem/build anterior.
2. Se a migração possuir `rollback.sql` e a reversão de schema for estritamente necessária:
   ```bash
   psql "$DATABASE_URL" -f apps/api/prisma/migrations/<NOME_DA_MIGRACAO>/rollback.sql
   npx prisma migrate resolve --rolled-back <NOME_DA_MIGRACAO>
   ```
3. Verifique paridade com `npm run migrate:status`.

## 4. Isolamento de Banco Temporário em Testes E2E
- Os scripts `npm run test:e2e` e `npm run test:evals` executam `apps/api/scripts/run-e2e-temp-db.mjs`, que provisiona um schema PostgreSQL temporário exclusivo (`e2e_tmp_<timestamp>_<pid>`), aplica todas as migrações via `prisma migrate deploy`, executa os testes com `REQUIRE_E2E_DB=true` e remove o schema temporário com `DROP SCHEMA ... CASCADE` ao encerrar.
