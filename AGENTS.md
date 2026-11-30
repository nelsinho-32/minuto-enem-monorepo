# Minuto ENEM — Regras Gerais do Monorepo

Regras persistentes e arquiteturais do repositório `minuto-enem-monorepo` (válidas para todos os apps e pacotes).

## Estrutura do Monorepo
- **`apps/api`**: Back-end em Express 5 + TypeScript, Prisma ORM 7 (PostgreSQL 16 + `pgvector`), Redis + BullMQ, Socket.io e camada de IA com Vercel AI SDK (`ai`, `@ai-sdk/google`, `@ai-sdk/openai`).
- **`apps/web`**: Front-end universal em Expo 58 / React Native Web (Expo Router, Zustand e TanStack React Query).
- **`packages/shared`**: Pacote `@minuto-enem/shared` com schemas Zod e tipos TypeScript compartilhados (*Single Source of Truth*).
- **`docs/enem-intelligence/`**: Base de inteligência pedagógica e psicométrica do ENEM fatiada por domínio (leia sob demanda conforme `.agents/rules/enem-intelligence.md`).
- **`apps/api/prisma/data/`**: Diretório reservado para arquivos JSON de *seed* gerados a partir da base curada.

## Convenções de Arquitetura e Código
1. **TypeScript Estrito & Contratos Zod:**
   - Sempre declare ou atualize contratos compartilhados entre front e back primeiro em `packages/shared/src/schemas/` e reexporte em `packages/shared/src/index.ts`.
   - Evite duplicação de tipos manuais entre `apps/api` e `apps/web`.
2. **Arquitetura em Camadas no Back-end (`apps/api/src/`):**
   - `routes/` → definição de endpoints e middlewares (`auth.middleware.ts`, `aiRateLimiter`).
   - `controllers/` → validação de entrada HTTP e serialização de resposta (`res.json()`).
   - `services/` e `ai/` → regras de negócio e orquestração de agentes desacopladas de HTTP.
   - `prisma/` → modelagem, queries e scripts de seed.
3. **Tema e Interface no Front-end (`apps/web/src/`):**
   - **Modo Claro (`light`) é o tema padrão** da aplicação.
   - Use sempre `useTheme()` e `useThemedStyles()` de `apps/web/src/hooks/use-theme.ts` ao estilizar telas e componentes para garantir compatibilidade uniforme entre Modo Claro e Modo Escuro.

## Segurança, Agentes de IA e Governança FinOps
1. **Observabilidade e Cotas por Escola:**
   - Toda execução de agente em `apps/api/src/ai/` deve passar por `trackAgentExecution(...)` (`apps/api/src/ai/observability.ts`), respeitar a validação de cota em `apps/api/src/ai/quota.service.ts` e estar protegida pelo `aiRateLimiter`.
2. **Isolamento Multi-Tenant (Zero-Trust contra Prompt Injection):**
   - **Nunca** exponha `userId` ou `schoolId` como parâmetro de entrada nas *tools* da LLM.
   - Extraia identidade e escola exclusivamente do token JWT verificado pelo `auth.middleware.ts` e injete via *closure* ao instanciar as *tools*.
3. **Human-in-the-Loop (HITL) na Redação:**
   - O agente de pré-correção (`apps/api/src/ai/agents/essay-grader.agent.ts`) grava apenas os campos de rascunho (`aiDraftFeedback`, `aiStatus`, `aiGradedAt`), **sem nunca sobrescrever** as notas oficiais do professor nem liberar nota automaticamente ao aluno.
4. **Segredos e Dados Sensíveis:**
   - Nunca faça commit de `.env`, `GEMINI_API_KEY`, `AI_API_KEY`, tokens JWT ou chaves S3. Use apenas `.env.example` para documentar variáveis.

## Comandos Principais de Verificação
- `npm run typecheck` — Checagem de tipos em todo o monorepo via Turborepo.
- `npm test` — Executa a suíte Vitest em `@minuto-enem/api`.
- `npm run build:shared` — Compila `@minuto-enem/shared`.
- `npm run seed` — Executa o seed de matérias, trilhas e questões em `apps/api/prisma/seed.ts`.

## Domínio Pedagógico e Psicométrico (ENEM)
- Ao atuar em lógica TRI, taxonomia de conteúdos, Índice IPE, distratores/*testlets*, redação (Cartilha 2026+), plano de estudos ou geração de dados de seed, consulte a regra `.agents/rules/enem-intelligence.md` e carregue apenas o documento específico em `docs/enem-intelligence/`.
