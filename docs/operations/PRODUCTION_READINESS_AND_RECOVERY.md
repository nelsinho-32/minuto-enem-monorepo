# Runbook de Homologação, Operação e Recuperação — Minuto ENEM

## 1. Ambiente de Homologação Espelhado em Produção
Utilize `docker-compose.staging.yml` + `.env.staging` (baseado em `.env.staging.example`) para subir:
- PostgreSQL 16 com extensão `pgvector` (`pgvector/pgvector:pg16`)
- Redis 7 com persistência AOF (`redis:7-alpine`)
- API (`apps/api/dist/server.js`) e Worker dedicado (`apps/api/dist/worker.js`)
- Storage S3/R2 configurado com os mesmos limites de upload e rate limiting de produção.

### Validação obrigatória em aparelhos reais (Android/iOS/Web)
1. Login, renovação de sessão (`/api/auth/refresh`), logout e bloqueio imediato após desativação.
2. Permissões por papel (`STUDENT`, `TEACHER`, `SCHOOL`, `GUARDIAN`, `ADMIN`) e isolamento entre escolas.
3. Redação (envio de imagem, pré-correção IA HITL, correção oficial do professor).
4. Conteúdo, simulados, entrega de tarefas com nota calculada no servidor e fila offline SQLite (`SyncQueue` + reconexão).

## 2. Migrações e Importação SISU (Homologação -> Produção)
1. **Backup prévio obrigatório:**
   ```bash
   pg_dump "$DATABASE_URL" --format=custom --file="backup_pre_deploy_$(date +%Y%m%d_%H%M).dump"
   ```
2. **Aplicar migrações:**
   ```bash
   cd apps/api && npx prisma migrate deploy
   ```
3. **Executar importação oficial SISU (`sisu-cutoff-import.service.ts`):**
   - Rodar o importador em homologação e validar a data da última atualização exibida no app.
   - Garantir que o worker (`apps/api/dist/worker.js`, fila `maintenance.queue.ts`) está ativo para o job `refresh-sisu-cutoff-history`.
   - **Contingência quando a fonte do MEC estiver indisponível:** o app e a API continuam servindo o último catálogo/histórico persistido em `SisuCutoffOverride` sem derrubar a tela de metas; o worker registra a falha e tenta novamente no próximo ciclo com lock distribuído.

## 3. Backups Automáticos e Teste Real de Restauração
- Agendar `pg_dump` diário criptografado com retenção mínima de 30 dias em bucket separado.
- **Teste mensal de restauração em banco limpo:**
  ```bash
  createdb enem_restore_test
  pg_restore --dbname=enem_restore_test --no-owner --no-privileges backup_pre_deploy.dump
  ```
- Validar contagem de registros críticos (`User`, `School`, `Question`, `EssaySubmission`, `AuditLog`) após o restore.

## 4. Monitoramento, Alertas e Logs
- **Alertas obrigatórios:**
  - Saúde da API (`/api/health` != 200 ou erro 5xx > 1%)
  - Redis indisponível ou fila BullMQ (`essay-pregrade-queue`, `system-maintenance-queue`) acumulada
  - Falha no job `refresh-sisu-cutoff-history`
  - Timeout/indisponibilidade do provedor de IA ou consumo >= 80% da cota mensal da escola
- **Higiene de logs:** nunca logar `Authorization`, tokens JWT, senhas, chaves S3 ou conteúdo completo de redações/dados pessoais.

## 5. Procedimento de Rollback e Resposta a Incidentes
1. Congelar deploys no pipeline e isolar o componente afetado (API, Worker ou provedor de IA).
2. Se a causa for código da API/Worker: reverter para a imagem/tag anterior.
3. Se houver necessidade de reverter alteração de schema: utilizar o `rollback.sql` correspondente em `apps/api/prisma/migrations/<versao>/rollback.sql` após validar impacto nos dados criados.
4. Registrar causa raiz, impacto e ação corretiva em `AuditLog` / relatório pós-incidente.

## 6. Segurança, Dados, LGPD e IA
- **`seed.ts` apenas para dev:** `apps/api/prisma/seed.ts` bloqueia execução automática quando `NODE_ENV=production` (exige `ALLOW_DEV_SEED=true` explícito). Nunca carregar dados fictícios em produção.
- **Autorização e CORS:** `authorization.policy.ts` + `permissions.ts` + `CORS_ALLOWED_ORIGINS` estrito em produção.
- **LGPD:** `docs/security/DATA_RETENTION_POLICY.md` define retenção, exportação (`/api/privacy/export`), anonimização (`/api/privacy/delete-account`) e vínculo de responsável (`/api/guardian/*`); confirmar revisão jurídica e contratos (DPA) com provedores de nuvem/IA antes do go-live.
