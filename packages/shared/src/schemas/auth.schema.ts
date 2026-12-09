import { z } from "zod";
import { RoleSchema } from "./user.schema";

// ============================================================================
// DTOs DE ENTRADA (Input Schemas)
// ============================================================================
// Cadastro público cria EXCLUSIVAMENTE STUDENT sem vínculo de schoolId.
// Qualquer `role` ou `schoolId` enviado pelo cliente é descartado pelo `.strip()`.
export const RegisterInputSchema = z
  .object({
    name: z.string().trim().min(1, "Nome é obrigatório."),
    email: z
      .string()
      .trim()
      .email("Formato de e-mail inválido.")
      .transform((val) => val.toLowerCase()),
    password: z.string().min(6, "A senha deve ter pelo menos 6 caracteres."),
  })
  .strip();

export type RegisterInput = z.input<typeof RegisterInputSchema>;

export const CreateStaffInviteInputSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Formato de e-mail inválido.")
    .transform((val) => val.toLowerCase()),
  role: z.enum(["TEACHER", "SCHOOL"]),
  schoolId: z.string().trim().min(1, "O identificador da escola é obrigatório.").optional(),
  expiresInHours: z.coerce.number().int().min(1).max(168).optional().default(48),
});

export type CreateStaffInviteInput = z.input<typeof CreateStaffInviteInputSchema>;

export const AcceptStaffInviteInputSchema = z.object({
  token: z.string().trim().min(16, "Token de convite inválido."),
  name: z.string().trim().min(2, "Informe seu nome completo."),
  password: z.string().min(6, "A senha deve ter pelo menos 6 caracteres."),
});

export type AcceptStaffInviteInput = z.input<typeof AcceptStaffInviteInputSchema>;

export const BootstrapAdminInputSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do administrador."),
  email: z
    .string()
    .trim()
    .email("Formato de e-mail inválido.")
    .transform((val) => val.toLowerCase()),
  password: z.string().min(8, "A senha do administrador deve ter pelo menos 8 caracteres."),
  bootstrapSecret: z.string().min(1, "O segredo de provisionamento é obrigatório."),
});

export type BootstrapAdminInput = z.input<typeof BootstrapAdminInputSchema>;

export const LoginInputSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Formato de e-mail inválido.")
    .transform((val) => val.toLowerCase()),
  password: z.string().min(1, "A senha é obrigatória."),
});

export type LoginInput = z.input<typeof LoginInputSchema>;

export const RefreshTokenInputSchema = z.object({
  refreshToken: z.string().min(1, "O refresh token é obrigatório."),
});

export type RefreshTokenInput = z.infer<typeof RefreshTokenInputSchema>;

export const ChangePasswordInputSchema = z.object({
  currentPassword: z.string().min(1, "A senha atual é obrigatória."),
  newPassword: z.string().min(6, "A nova senha deve ter pelo menos 6 caracteres."),
});

export type ChangePasswordInput = z.infer<typeof ChangePasswordInputSchema>;

export const ForgotPasswordInputSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Formato de e-mail inválido.")
    .transform((val) => val.toLowerCase()),
});

export type ForgotPasswordInput = z.input<typeof ForgotPasswordInputSchema>;

export const ResetPasswordInputSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Formato de e-mail inválido.")
    .transform((val) => val.toLowerCase()),
  code: z
    .string()
    .trim()
    .min(6, "O código de recuperação deve ter 6 dígitos."),
  newPassword: z
    .string()
    .min(6, "A nova senha deve ter pelo menos 6 caracteres."),
});

export type ResetPasswordInput = z.input<typeof ResetPasswordInputSchema>;

export const ResendVerificationInputSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Formato de e-mail inválido.")
    .transform((val) => val.toLowerCase())
    .optional(),
});

export type ResendVerificationInput = z.input<typeof ResendVerificationInputSchema>;

export const VerifyEmailInputSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Formato de e-mail inválido.")
    .transform((val) => val.toLowerCase())
    .optional(),
  code: z
    .string()
    .trim()
    .min(6, "O código de verificação deve ter 6 dígitos."),
});

export type VerifyEmailInput = z.input<typeof VerifyEmailInputSchema>;

export const LogoutInputSchema = z.object({
  refreshToken: z.string().trim().min(1).optional(),
  revokeAll: z.boolean().optional().default(false),
});

export type LogoutInput = z.input<typeof LogoutInputSchema>;

// ============================================================================
// DTOs DE SAÍDA / RESPONSE (Sem dados sensíveis de credenciais)
// ============================================================================
export const AuthUserSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.string().email(),
  role: RoleSchema,
  emailVerified: z.boolean().optional(),
  emailVerifiedAt: z.union([z.coerce.date(), z.string()]).nullable().optional(),
  schoolId: z.string().nullable().optional(),
  xp: z.number().int().nonnegative().optional(),
  currentStreak: z.number().int().nonnegative().optional(),
  longestStreak: z.number().int().nonnegative().optional(),
  iceFreezes: z.number().int().nonnegative().optional(),
  lastStudyDate: z.union([z.coerce.date(), z.string()]).nullable().optional(),
  courseOrClass: z.string().optional(),
  school: z.string().optional(),
  avatar: z.string().nullable().optional(),
  createdAt: z.union([z.coerce.date(), z.string()]).optional(),
  updatedAt: z.union([z.coerce.date(), z.string()]).optional(),
});

export type AuthUser = z.infer<typeof AuthUserSchema>;
export const AuthUserResponseSchema = AuthUserSchema;
export type AuthUserResponse = AuthUser;

export const JwtPayloadSchema = z.object({
  sub: z.string().min(1),
  email: z.string().email(),
  role: RoleSchema,
  emailVerified: z.boolean().optional(),
  emailVerifiedAt: z.union([z.coerce.date(), z.string()]).nullable().optional(),
  schoolId: z.string().nullable().optional(),
  type: z.enum(["access", "refresh"]).optional(),
  iat: z.number().optional(),
  exp: z.number().optional(),
});

export type JwtPayloadData = z.infer<typeof JwtPayloadSchema>;

export const AuthTokensSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  token: z.string().min(1).optional(),
  expiresIn: z.number().int().positive().optional(),
});

export type AuthTokens = z.infer<typeof AuthTokensSchema>;
export const AuthTokensResponseSchema = AuthTokensSchema;
export type AuthTokensResponse = AuthTokens;

export const AuthStreakSummarySchema = z.object({
  missedDays: z.number().int().nonnegative(),
  iceFreezesUsed: z.number().int().nonnegative(),
  streakReset: z.boolean(),
});

export type AuthStreakSummary = z.infer<typeof AuthStreakSummarySchema>;

export const AuthResponseSchema = z.object({
  user: AuthUserSchema,
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  token: z.string().min(1), // Alias para accessToken garantindo retrocompatibilidade total
  streakStatus: AuthStreakSummarySchema.optional(),
});

export type AuthResponse = z.infer<typeof AuthResponseSchema>;

export const AuthMeResponseSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.string().email(),
  role: RoleSchema,
  emailVerified: z.boolean().optional(),
  emailVerifiedAt: z.union([z.coerce.date(), z.string()]).nullable().optional(),
  schoolId: z.string().nullable().optional(),
  schoolName: z.string().optional(),
  xp: z.number().int().nonnegative(),
  currentStreak: z.number().int().nonnegative(),
  longestStreak: z.number().int().nonnegative(),
  iceFreezes: z.number().int().nonnegative(),
  lastStudyDate: z.union([z.coerce.date(), z.string()]).nullable().optional(),
  createdAt: z.union([z.coerce.date(), z.string()]),
  updatedAt: z.union([z.coerce.date(), z.string()]).optional(),
  classroomCount: z.number().int().nonnegative().optional(),
  classrooms: z.array(z.any()).optional(),
  studentClassrooms: z.array(z.any()).optional(),
  _count: z
    .object({
      classrooms: z.number().optional(),
      studentClassrooms: z.number().optional(),
      attempts: z.number().optional(),
    })
    .optional(),
});

export type AuthMeResponse = z.infer<typeof AuthMeResponseSchema>;
