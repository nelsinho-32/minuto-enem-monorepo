# Matriz Central de Permissões e Escopos — Minuto ENEM

As capacidades são definidas em `packages/shared/src/auth/permissions.ts` e aplicadas na API através de `requireCapability(...)` (`apps/api/src/middlewares/authorization.middleware.ts`) e das políticas de escopo em `apps/api/src/policies/authorization.policy.ts`.

O componente `RoleGuard` no front-end (`apps/web/src/components/RoleGuard.tsx`) serve **apenas para apresentação/UX** e nunca substitui a verificação autoritativa da API.

## Capacidades por Papel (`ROLE_CAPABILITIES`)

| Capacidade | `STUDENT` | `TEACHER` | `SCHOOL` | `ADMIN` | Escopo Adicional Aplicado na API |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `task.submit` | ✅ | ❌ | ❌ | ✅* | Exige matrícula na turma da tarefa e cálculo 100% no servidor |
| `task.create` / `task.manage` | ❌ | ✅ | ✅ | ✅ | Professor apenas em suas turmas; Escola apenas em sua `schoolId` |
| `essay.submit` | ✅ | ❌ | ❌ | ✅* | Exige matrícula na turma da tarefa de redação |
| `essay.read` | ✅ | ✅ | ✅ | ✅ | Aluno: própria; Prof: turma própria; Escola: mesma `schoolId`; Admin: auditado |
| `essay.grade` / `essay.pregrade` | ❌ | ✅ | ✅ | ✅ | Prof: turma própria; Escola: mesma `schoolId`; Admin: auditado |
| `classroom.enroll` | ✅ | ❌ | ❌ | ✅ | Matrícula por código/convite |
| `classroom.manage` | ❌ | ✅ | ✅ | ✅ | Prof: dono da turma; Escola: mesma `schoolId` |
| `school.users.manage` / `school.manage` | ❌ | ❌ | ✅ | ✅ | Isolamento estrito por `schoolId` |
| `school.audit.read` | ❌ | ❌ | ✅ | ✅ | Logs da escola (`schoolId`) |
| `invite.teacher.create` | ❌ | ❌ | ✅ | ✅ | `SCHOOL` só convida `TEACHER` para a própria escola |
| `invite.school.create` | ❌ | ❌ | ❌ | ✅ | Apenas `ADMIN` convida gestores `SCHOOL` |
| `ai.tutor.use` | ✅ | ❌ | ❌ | ✅ | Identidade injetada via JWT + guardrail de Prompt Injection |
| `ai.analyst.use` | ❌ | ✅ | ✅ | ✅ | Prof: turma própria; Escola: própria `schoolId` |
| `ai.observability.read` | ❌ | ❌ | ✅ | ✅ | Escola: própria `schoolId`; Admin: global ou `?schoolId=` |
| `admin.schools.manage` / `admin.usage.read` | ❌ | ❌ | ❌ | ✅ | Exclusivo do administrador da plataforma |

## Mapeamento de Rotas Principais

- `POST /api/auth/invites` → `requireCapability("invite.teacher.create")` (e se `role === "SCHOOL"`, serviço exige `invite.school.create` / `Role.ADMIN`)
- `POST /api/tasks/:taskId/submit` e `POST /api/classrooms/tasks/:taskId/submit` → `requireCapability("task.submit")` + `Role.STUDENT`
- `POST /api/tasks` e `POST /api/classrooms/:id/tasks` → `requireCapability("task.create")`
- `GET /api/essays`, `GET /api/essays/:id` → `requireCapability("essay.read")` + `assertEssayAccess`
- `GET /api/essays/pending`, `PATCH/POST /api/essays/:id/grade` → `requireCapability("essay.grade")` + `assertEssayAccess`
- `POST /api/essays/:id/ai-pregrade` → `requireCapability("essay.pregrade")` + `assertEssayAccess`
- `GET /api/ai/observability`, `GET /api/ai/usage/school` → `requireCapability("ai.observability.read")`
- `GET /api/ai/usage/admin`, `PATCH /api/ai/usage/admin/schools/:schoolId/quota` → `requireCapability("admin.usage.read")`
- `POST /api/schools/me/users/:id/status`, `POST /api/schools/me/import-users`, `PATCH /api/schools/me/classrooms/:id/transfer` → `requireCapability("school.users.manage")`
