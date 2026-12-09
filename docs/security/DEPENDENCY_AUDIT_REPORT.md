# Auditoria de Dependências de Produção (`npm audit --omit=dev`)

Data da auditoria: 2026-12-09  
Comando executado: `npm audit --omit=dev` (total reportado: 32 vulnerabilidades — 2 críticas, 19 altas, 11 moderadas).

> **Política aplicada:** Não foi utilizado `npm audit fix --force` porque forçaria downgrade de `exceljs` para `3.4.0` (breaking change) e upgrade de `zod` para `4.6.7` (conflito com `peerOptional` de `@hookform/resolvers@7.0.2`). Abaixo está a classificação de risco e mitigação de cada grupo.

## 1. Pacotes Críticos
| Pacote | Severidade | Origem / Uso | Risco em Produção | Mitigação / Ação |
| :--- | :--- | :--- | :--- | :--- |
| `proxy-addr` (`1.1.0 - 2.0.7`) | Crítica | Dependência interna do Express (`trust proxy`) | IP spoofing via IPv4-mapped IPv6 em `trust proxy` | Configurar `trust proxy` com número exato de hops (`1`) ou CIDR explícito do load balancer; planejar atualização via lockfile após validação |
| `cross-spawn` (`7.0.0 - 7.1.0`) | Crítica | Ferramentas CLI / build no Windows | Command/argument injection apenas em `spawn` de `.bat`/`.cmd` no Windows | API de produção roda em Linux containerizado; nenhum input de usuário é passado a `cross-spawn` |

## 2. Cadeia do `exceljs` (Importação SISU)
| Pacote | Severidade | Cadeia | Mitigação / Ação |
| :--- | :--- | :--- | :--- |
| `unzipper` (`<=0.12.3`), `archiver`, `glob`, `minimatch`, `uuid` | Alta / Moderada | `exceljs` (usado exclusivamente em `apps/api/src/services/sisu-cutoff-import.service.ts`) | **Não** aceitar arquivos `.xlsx` enviados por usuários finais. O importador aceita apenas origem oficial do MEC configurada pelo servidor/admin, valida tamanho máximo (`maximumBytes`) e colunas obrigatórias antes do parse. Avaliar substituição futura de `exceljs` por `xlsx`/`read-excel-file` auditado |

## 3. Pacotes de Rede / Runtime (API & App)
| Pacote | Severidade | Origem | Mitigação / Ação |
| :--- | :--- | :--- | :--- |
| `body-parser` (`2.0.0 - 2.3.0`) | Alta | Express 5 | Limite explícito de `JSON_BODY_LIMIT=2mb` no `server.ts` e timeout no proxy reverso (Nginx/Cloudflare) |
| `engine.io` / `ws` | Alta | `socket.io` / `socket.io-client` | Rate limiting, autenticação JWT obrigatória no handshake (`socket-auth.middleware.ts`) e desconexão por inatividade |
| `linkify-it` (`<=5.0.1`) | Alta | `react-native-markdown-display` (app) | Sem correção upstream disponível; limitar tamanho máximo de mensagens/explicações renderizadas |
| `zod` (`<4.6.6`), `@expo/cli`, `prisma`/`mysql2`/`effect` | Alta | `@expo/cli` (build) e `prisma` CLI (migração) | Não expostos a payloads não confiáveis em runtime HTTP; validar payloads de API com schemas Zod enxutos e limites `.max()` |
