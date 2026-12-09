# Política de Retenção, Privacidade e Governança de Dados (LGPD) — Minuto ENEM

Este documento formaliza as regras de retenção, consentimento, exportação e exclusão/anonimização aplicadas pela API (`apps/api/src/services/privacy.service.ts` e `apps/api/src/routes/privacy.routes.ts`).

## 1. Prazos de Retenção por Categoria

| Categoria | Prazo de Retenção | Justificativa / Base Legal |
| :--- | :--- | :--- |
| Dados de perfil e consentimento (`User`) | Enquanto a conta estiver ativa + até 180 dias após solicitação de exclusão para auditoria de revogação | Execução de contrato e exercício regular de direitos (LGPD Art. 7º, V e VI) |
| Registros acadêmicos escolares (`TaskSubmission`, `InstitutionalExamAttempt`, `EssaySubmission` vinculada à escola) | 5 anos (anonimizados se o aluno solicitar exclusão) | Obrigação legal / preservação de histórico escolar institucional |
| Notas pessoais (`Note`), tokens de push (`PushToken`), sessões de foco e notificações | Removidos imediatamente na exclusão da conta | Dados estritamente pessoais sem obrigação de retenção escolar |
| Logs de Auditoria (`AuditLog`) e Segurança (`AuthToken` revogados) | 2 anos (365–730 dias) | Prevenção a fraudes, segurança e rastreabilidade administrativa |
| Logs de Execução de IA (`AiExecutionLog`) | 365 dias | Governança FinOps, auditoria de custo e segurança multi-tenant |
| Arquivos em Storage (`StoredFileAudit` órfãos) | 24 horas para remoção automática de órfãos | Higiene de armazenamento e prevenção de vazamento residual |

## 2. Fluxos Disponíveis na API (`/api/privacy`)
- `POST /api/privacy/consent`: registra consentimento LGPD explícito com finalidade (`lgpdConsentPurpose`), data (`lgpdConsentAt`) e, quando aplicável a menores de idade (`isMinor: true`), consentimento do responsável legal (`guardianConsentAt`).
- `GET /api/privacy/export`: gera pacote JSON estruturado e legível contendo todos os dados vinculados ao usuário autenticado, registrando evento `PRIVACY_DATA_EXPORTED` em `AuditLog`.
- `POST /api/privacy/delete-account`: executa exclusão segura dos dados pessoais não sujeitos à guarda institucional, anonimiza o usuário preservando registros acadêmicos obrigatórios, incrementa `tokenVersion` (revogando todas as sessões ativas) e registra `PRIVACY_ACCOUNT_DELETED` em `AuditLog`.
