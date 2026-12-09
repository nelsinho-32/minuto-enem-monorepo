import type { UserRole } from "../schemas/user.schema";

/**
 * Matriz central de capacidades (RBAC por capacidade) do Minuto ENEM.
 * Single Source of Truth consumida tanto pelo back-end (autoridade de segurança)
 * quanto pelo front-end (`RoleGuard`, apenas para apresentação/UX).
 */
export const CAPABILITIES = [
  "task.create",
  "task.manage",
  "task.submit",
  "essay.submit",
  "essay.read",
  "essay.grade",
  "essay.pregrade",
  "classroom.manage",
  "classroom.analytics.read",
  "classroom.transfer",
  "classroom.enroll",
  "school.users.manage",
  "school.manage",
  "school.audit.read",
  "invite.student.create",
  "invite.teacher.create",
  "invite.school.create",
  "privacy.self.manage",
  "guardian.student.read",
  "intervention.manage",
  "question.review",
  "school.plan.manage",
  "support.access.grant",
  "support.access.use",
  "ai.tutor.use",
  "ai.analyst.use",
  "ai.observability.read",
  "admin.schools.manage",
  "admin.usage.read",
  "content.catalog.manage",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

export const ROLE_CAPABILITIES: Record<UserRole, readonly Capability[]> = {
  STUDENT: [
    "task.submit",
    "essay.submit",
    "essay.read",
    "classroom.enroll",
    "ai.tutor.use",
    "privacy.self.manage",
  ],
  TEACHER: [
    "task.create",
    "task.manage",
    "essay.read",
    "essay.grade",
    "essay.pregrade",
    "classroom.manage",
    "classroom.analytics.read",
    "invite.student.create",
    "ai.analyst.use",
    "intervention.manage",
    "question.review",
    "privacy.self.manage",
  ],
  SCHOOL: [
    "task.create",
    "task.manage",
    "essay.read",
    "essay.grade",
    "essay.pregrade",
    "classroom.manage",
    "classroom.analytics.read",
    "classroom.transfer",
    "school.users.manage",
    "school.manage",
    "school.audit.read",
    "invite.student.create",
    "invite.teacher.create",
    "intervention.manage",
    "question.review",
    "support.access.grant",
    "ai.analyst.use",
    "ai.observability.read",
    "privacy.self.manage",
  ],
  GUARDIAN: [
    "guardian.student.read",
    "privacy.self.manage",
  ],
  ADMIN: [...CAPABILITIES],
};

export function hasCapability(
  role: UserRole | string | undefined | null,
  capability: Capability
): boolean {
  if (!role) return false;
  const list = ROLE_CAPABILITIES[role as UserRole];
  return Array.isArray(list) ? list.includes(capability) : false;
}

export function hasAllCapabilities(
  role: UserRole | string | undefined | null,
  required: readonly Capability[]
): boolean {
  if (!required || required.length === 0) return true;
  return required.every((cap) => hasCapability(role, cap));
}

export function hasAnyCapability(
  role: UserRole | string | undefined | null,
  allowed: readonly Capability[]
): boolean {
  if (!allowed || allowed.length === 0) return true;
  return allowed.some((cap) => hasCapability(role, cap));
}
