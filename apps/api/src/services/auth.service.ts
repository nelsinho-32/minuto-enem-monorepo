import crypto from "crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { AuthTokenPurpose, Role } from "@prisma/client";
import {
  RegisterInputSchema,
  LoginInputSchema,
  RefreshTokenInputSchema,
  ChangePasswordInputSchema,
  ForgotPasswordInputSchema,
  ResetPasswordInputSchema,
  ResendVerificationInputSchema,
  VerifyEmailInputSchema,
  LogoutInputSchema,
  CreateStaffInviteInputSchema,
  AcceptStaffInviteInputSchema,
  BootstrapAdminInputSchema,
  type RegisterInput,
  type LoginInput,
  type RefreshTokenInput,
  type ChangePasswordInput,
  type ForgotPasswordInput,
  type ResetPasswordInput,
  type ResendVerificationInput,
  type VerifyEmailInput,
  type LogoutInput,
  type CreateStaffInviteInput,
  type AcceptStaffInviteInput,
  type BootstrapAdminInput,
  type JwtPayloadData,
} from "@minuto-enem/shared";
import { prisma } from "../lib/prisma";
import { AppError } from "../errors/AppError";
import { streakService } from "./streak.service";
import { mailService } from "./mail.service";
import { getJwtSecret, getJwtRefreshSecret } from "../config/security";

export {
  RegisterInputSchema,
  LoginInputSchema,
  RefreshTokenInputSchema,
  ChangePasswordInputSchema,
  ForgotPasswordInputSchema,
  ResetPasswordInputSchema,
  ResendVerificationInputSchema,
  VerifyEmailInputSchema,
  LogoutInputSchema,
  CreateStaffInviteInputSchema,
  AcceptStaffInviteInputSchema,
  BootstrapAdminInputSchema,
  type RegisterInput,
  type LoginInput,
  type RefreshTokenInput,
  type ChangePasswordInput,
  type ForgotPasswordInput,
  type ResetPasswordInput,
  type ResendVerificationInput,
  type VerifyEmailInput,
  type LogoutInput,
  type CreateStaffInviteInput,
  type AcceptStaffInviteInput,
  type BootstrapAdminInput,
  type JwtPayloadData,
} from "@minuto-enem/shared";

const SALT_ROUNDS = 10;

// Tokens de acesso duram 2 horas; Refresh Tokens duram 7 dias
const ACCESS_TOKEN_EXPIRES_IN = (process.env.JWT_ACCESS_EXPIRES_IN ||
  "2h") as jwt.SignOptions["expiresIn"];
const REFRESH_TOKEN_EXPIRES_IN = (process.env.JWT_REFRESH_EXPIRES_IN ||
  "7d") as jwt.SignOptions["expiresIn"];

export interface AuthTokensResult {
  accessToken: string;
  refreshToken: string;
  token: string;
}

export class AuthService {
  private hashSecret(raw: string): string {
    return crypto.createHash("sha256").update(raw).digest("hex");
  }

  private generateSixDigitCode(): string {
    return String(crypto.randomInt(100000, 1000000));
  }

  private async issueEmailVerificationCode(
    userId: string,
    email: string,
    name: string
  ): Promise<{ code: string; delivered: boolean }> {
    const normalizedEmail = email.trim().toLowerCase();
    const code = this.generateSixDigitCode();
    const expiresInMinutes = 30;
    const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);
    const tokenHash = this.hashSecret(`verify:${normalizedEmail}:${code}`);

    await prisma.authToken.updateMany({
      where: {
        userId,
        purpose: AuthTokenPurpose.EMAIL_VERIFICATION,
        usedAt: null,
      },
      data: { usedAt: new Date() },
    });

    await prisma.authToken.create({
      data: {
        userId,
        purpose: AuthTokenPurpose.EMAIL_VERIFICATION,
        tokenHash,
        expiresAt,
      },
    });

    const { delivered } = await mailService.sendEmailVerificationCode({
      to: normalizedEmail,
      name,
      code,
      expiresInMinutes,
    });

    return { code, delivered };
  }
  /**
   * Emite o par de tokens JWT: Access Token (curto/médio prazo) e Refresh Token (longo prazo).
   */
  generateTokens(
    userId: string,
    email: string,
    role: Role,
    schoolId?: string | null,
    tokenVersion = 0
  ): AuthTokensResult {
    const payload = {
      email,
      role,
      schoolId: schoolId || undefined,
      tokenVersion,
    };

    const accessToken = jwt.sign(
      {
        ...payload,
        type: "access",
      },
      getJwtSecret(),
      {
        subject: userId,
        expiresIn: ACCESS_TOKEN_EXPIRES_IN,
      }
    );

    const refreshToken = jwt.sign(
      {
        ...payload,
        type: "refresh",
      },
      getJwtRefreshSecret(),
      {
        subject: userId,
        expiresIn: REFRESH_TOKEN_EXPIRES_IN,
      }
    );

    return {
      accessToken,
      refreshToken,
      token: accessToken, // Alias para compatibilidade total com clientes antigos
    };
  }

  /**
   * Registra um novo usuário no cadastro público com senha criptografada via bcrypt (salt 10).
   * Segurança: força exclusivamente papel `STUDENT` e `schoolId: null`, ignorando qualquer
   * privilégio ou vínculo de escola enviado pelo cliente.
   */
  async register(data: RegisterInput) {
    const validatedData = RegisterInputSchema.parse(data);
    const { name, email, password } = validatedData;

    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      throw new AppError("Este e-mail já está cadastrado.", 409);
    }

    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

    const user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        password: hashedPassword,
        role: Role.STUDENT,
        schoolId: null,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        emailVerified: true,
        emailVerifiedAt: true,
        schoolId: true,
        xp: true,
        currentStreak: true,
        longestStreak: true,
        iceFreezes: true,
        lastStudyDate: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    // Dispara envio assíncrono do código de verificação de e-mail sem bloquear o cadastro
    this.issueEmailVerificationCode(user.id, user.email, user.name).catch((err) => {
      console.warn("[AuthService] Falha não-bloqueante ao enviar verificação de e-mail:", err);
    });

    const tokens = this.generateTokens(user.id, user.email, user.role, user.schoolId);

    return {
      user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      token: tokens.token,
    };
  }

  /**
   * Autentica o usuário validando a senha com bcrypt,
   * executa a verificação dinâmica da ofensiva no login e gera Access + Refresh Token.
   */
  async login(data: LoginInput) {
    const validatedData = LoginInputSchema.parse(data);
    const { email, password } = validatedData;

    const normalizedEmail = email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      throw new AppError("Credenciais inválidas.", 401);
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      throw new AppError("Credenciais inválidas.", 401);
    }

    if (user.isActive === false) {
      throw new AppError("Conta desativada pela direção escolar.", 403);
    }

    // Verifica e atualiza dinamicamente a ofensiva do usuário no momento do login
    const streakStatus = await streakService.verifyStreakOnLogin(user.id);

    const tokens = this.generateTokens(
      user.id,
      user.email,
      user.role,
      user.schoolId,
      user.tokenVersion ?? 0
    );

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
        emailVerified: user.emailVerified,
        emailVerifiedAt: user.emailVerifiedAt,
        schoolId: user.schoolId,
        targetCourse: user.targetCourse,
        targetInstitution: user.targetInstitution,
        targetModality: user.targetModality || "AC",
        targetScore: user.targetScore,
        triHistory: Array.isArray(user.triHistory) ? user.triHistory : [],
        xp: user.xp,
        currentStreak: streakStatus.currentStreak,
        longestStreak: streakStatus.longestStreak,
        iceFreezes: streakStatus.iceFreezes,
        lastStudyDate: streakStatus.lastStudyDate,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
      streakStatus: {
        missedDays: streakStatus.missedDays,
        iceFreezesUsed: streakStatus.iceFreezesUsed,
        streakReset: streakStatus.streakReset,
      },
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      token: tokens.token,
    };
  }

  /**
   * Renova os tokens a partir de um Refresh Token válido.
   */
  async refresh(refreshTokenInput: string) {
    if (!refreshTokenInput || typeof refreshTokenInput !== "string") {
      throw new AppError("Refresh token não informado.", 400);
    }

    try {
      const decoded = jwt.verify(
        refreshTokenInput,
        getJwtRefreshSecret()
      ) as JwtPayloadData & { type?: string };

      if (decoded.type && decoded.type !== "refresh") {
        throw new AppError("Token fornecido não é um Refresh Token válido.", 401);
      }

      const incomingHash = this.hashSecret(refreshTokenInput);
      const revokedRecord = await prisma.authToken.findUnique({
        where: { tokenHash: incomingHash },
      });

      if (revokedRecord && revokedRecord.purpose === AuthTokenPurpose.REVOKED_REFRESH) {
        throw new AppError("Sessão encerrada ou Refresh Token já utilizado. Faça login novamente.", 401);
      }

      const user = await prisma.user.findUnique({
        where: { id: decoded.sub },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          tokenVersion: true,
          emailVerified: true,
          emailVerifiedAt: true,
          xp: true,
          targetCourse: true,
          targetInstitution: true,
          targetModality: true,
          targetScore: true,
          triHistory: true,
          currentStreak: true,
          longestStreak: true,
          iceFreezes: true,
          lastStudyDate: true,
          schoolId: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      if (!user) {
        throw new AppError("Usuário não encontrado ou sessão revogada.", 401);
      }

      if (user.isActive === false) {
        throw new AppError("Conta desativada pela direção escolar.", 403);
      }

      const decodedWithVersion = decoded as JwtPayloadData & {
        tokenVersion?: number;
      };
      if (
        typeof decodedWithVersion.tokenVersion === "number" &&
        decodedWithVersion.tokenVersion !== user.tokenVersion
      ) {
        throw new AppError("Sessão encerrada ou revogada. Faça login novamente.", 401);
      }

      // Rotaciona o refresh token revogando o token anterior
      const oldTokenExpiry = decoded.exp
        ? new Date(decoded.exp * 1000)
        : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      await prisma.authToken
        .upsert({
          where: { tokenHash: incomingHash },
          update: { usedAt: new Date() },
          create: {
            userId: user.id,
            purpose: AuthTokenPurpose.REVOKED_REFRESH,
            tokenHash: incomingHash,
            expiresAt: oldTokenExpiry,
            usedAt: new Date(),
          },
        })
        .catch(() => {});

      const tokens = this.generateTokens(
        user.id,
        user.email,
        user.role,
        user.schoolId,
        user.tokenVersion
      );

      return {
        user,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        token: tokens.token,
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError("Refresh Token inválido ou expirado.", 401);
    }
  }

  /**
   * Retorna os dados completos e atualizados do usuário autenticado (/auth/me),
   * incluindo turmas vinculadas e métricas segundo o papel (STUDENT ou TEACHER).
   */
  async getMe(userId: string) {
    if (!userId) {
      throw new AppError("ID de usuário inválido ou não autenticado.", 401);
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        emailVerified: true,
        emailVerifiedAt: true,
        schoolId: true,
        targetCourse: true,
        targetInstitution: true,
        targetModality: true,
        targetScore: true,
        triHistory: true,
        school: {
          select: {
            id: true,
            name: true,
            code: true,
            slug: true,
          },
        },
        xp: true,
        currentStreak: true,
        longestStreak: true,
        iceFreezes: true,
        lastStudyDate: true,
        createdAt: true,
        updatedAt: true,
        createdClassrooms: {
          select: {
            id: true,
            name: true,
            code: true,
            createdAt: true,
            _count: {
              select: {
                students: true,
                tasks: true,
              },
            },
          },
        },
        enrolledClassrooms: {
          select: {
            id: true,
            name: true,
            code: true,
            createdAt: true,
            teacher: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
        _count: {
          select: {
            createdClassrooms: true,
            enrolledClassrooms: true,
            questionAttempts: true,
          },
        },
      },
    });

    if (!user) {
      throw new AppError("Usuário não encontrado.", 404);
    }

    if (user.isActive === false) {
      throw new AppError("Conta desativada pela direção escolar.", 403);
    }

    const isTeacherRole = user.role === Role.TEACHER;

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      emailVerified: user.emailVerified,
      emailVerifiedAt: user.emailVerifiedAt,
      schoolId: user.schoolId,
      school: user.school,
      targetCourse: user.targetCourse,
      targetInstitution: user.targetInstitution,
      targetModality: user.targetModality || "AC",
      targetScore: user.targetScore,
      triHistory: Array.isArray(user.triHistory) ? user.triHistory : [],
      xp: user.xp,
      currentStreak: user.currentStreak,
      longestStreak: user.longestStreak,
      iceFreezes: user.iceFreezes,
      lastStudyDate: user.lastStudyDate,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      classroomCount: isTeacherRole
        ? user._count.createdClassrooms
        : user._count.enrolledClassrooms,
      classrooms: isTeacherRole
        ? user.createdClassrooms
        : user.enrolledClassrooms,
      createdClassrooms: user.createdClassrooms,
      enrolledClassrooms: user.enrolledClassrooms,
      totalAttempts: user._count.questionAttempts,
      _count: user._count,
    };
  }

  /**
   * Atualiza a meta universitária do aluno (Curso, Instituição e Nota de Corte SISU).
   */
  async updateGoals(
    userId: string,
    input: {
      targetCourse?: string | null;
      targetInstitution?: string | null;
      targetModality?: string | null;
      targetScore?: number | null;
    }
  ) {
    if (!userId) {
      throw new AppError("Usuário não autenticado.", 401);
    }

    const parsedScore =
      input.targetScore !== undefined && input.targetScore !== null
        ? Math.min(1000, Math.max(300, Math.round(Number(input.targetScore))))
        : input.targetScore === null
          ? null
          : undefined;

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.targetCourse !== undefined
          ? { targetCourse: input.targetCourse?.trim() || null }
          : {}),
        ...(input.targetInstitution !== undefined
          ? { targetInstitution: input.targetInstitution?.trim() || null }
          : {}),
        ...(input.targetModality !== undefined
          ? { targetModality: input.targetModality?.trim().toUpperCase() || "AC" }
          : {}),
        ...(parsedScore !== undefined ? { targetScore: parsedScore } : {}),
      },
      select: {
        id: true,
        targetCourse: true,
        targetInstitution: true,
        targetModality: true,
        targetScore: true,
      },
    });

    return updated;
  }

  /**
   * Registra um ponto na curva histórica de evolução de Nota TRI do aluno.
   */
  async appendTriHistory(
    userId: string,
    entry: { score: number; label?: string; accuracyPercent?: number }
  ) {
    if (!userId) {
      throw new AppError("Usuário não autenticado.", 401);
    }
    const safeScore = Math.min(1000, Math.max(300, Math.round(Number(entry.score) || 300)));
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { triHistory: true },
    });

    const current = Array.isArray(user?.triHistory) ? (user.triHistory as any[]) : [];
    const nextPoint = {
      score: safeScore,
      label: entry.label?.trim() || "Simulado",
      accuracyPercent:
        typeof entry.accuracyPercent === "number" ? Math.round(entry.accuracyPercent) : null,
      date: new Date().toISOString(),
    };

    const updatedList = [...current, nextPoint].slice(-20);
    await prisma.user.update({
      where: { id: userId },
      data: { triHistory: updatedList as any },
    });

    return { triHistory: updatedList };
  }

  /**
   * Encerra a sessão revogando explicitamente o Refresh Token informado.
   */
  async logout(input: LogoutInput, authenticatedUserId?: string) {
    const validated = LogoutInputSchema.parse(input || {});

    if (validated.refreshToken) {
      try {
        const decoded = jwt.verify(
          validated.refreshToken,
          getJwtRefreshSecret()
        ) as JwtPayloadData & { type?: string };

        const targetUserId = decoded.sub || authenticatedUserId;
        if (targetUserId) {
          const tokenHash = this.hashSecret(validated.refreshToken);
          const expiresAt = decoded.exp
            ? new Date(decoded.exp * 1000)
            : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

          await prisma.authToken.upsert({
            where: { tokenHash },
            update: { usedAt: new Date() },
            create: {
              userId: targetUserId,
              purpose: AuthTokenPurpose.REVOKED_REFRESH,
              tokenHash,
              expiresAt,
              usedAt: new Date(),
            },
          });
        }
      } catch {
        // Se o refresh token já expirou ou é inválido, o logout ainda conclui de forma idempotente
      }
    }

    return {
      success: true,
      message: "Sessão encerrada com sucesso.",
    };
  }

  /**
   * Solicita código de 6 dígitos para recuperação de senha (sem enumeração de contas).
   */
  async requestPasswordReset(input: ForgotPasswordInput) {
    const { email } = ForgotPasswordInputSchema.parse(input);
    const genericMessage =
      "Se o e-mail estiver cadastrado, enviamos um código de 6 dígitos para redefinir sua senha.";

    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, name: true, email: true, isActive: true },
    });

    if (!user || user.isActive === false) {
      return { message: genericMessage };
    }

    await prisma.authToken.updateMany({
      where: {
        userId: user.id,
        purpose: AuthTokenPurpose.PASSWORD_RESET,
        usedAt: null,
      },
      data: { usedAt: new Date() },
    });

    const code = this.generateSixDigitCode();
    const expiresInMinutes = 15;
    const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);
    const tokenHash = this.hashSecret(`reset:${email}:${code}`);

    await prisma.authToken.create({
      data: {
        userId: user.id,
        purpose: AuthTokenPurpose.PASSWORD_RESET,
        tokenHash,
        expiresAt,
      },
    });

    const { delivered } = await mailService.sendPasswordResetCode({
      to: user.email,
      name: user.name,
      code,
      expiresInMinutes,
    });

    return {
      message: genericMessage,
      ...(process.env.NODE_ENV !== "production" && !delivered
        ? { devPreviewCode: code }
        : {}),
    };
  }

  /**
   * Redefine a senha do usuário mediante código de 6 dígitos válido e não expirado.
   */
  async resetPassword(input: ResetPasswordInput) {
    const { email, code, newPassword } = ResetPasswordInputSchema.parse(input);
    const cleanCode = code.trim();
    const tokenHash = this.hashSecret(`reset:${email}:${cleanCode}`);

    const authToken = await prisma.authToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: { id: true, email: true, isActive: true },
        },
      },
    });

    if (
      !authToken ||
      authToken.purpose !== AuthTokenPurpose.PASSWORD_RESET ||
      authToken.usedAt !== null ||
      authToken.expiresAt <= new Date() ||
      authToken.user.email !== email
    ) {
      throw new AppError(
        "Código de recuperação inválido ou expirado. Solicite um novo código.",
        400
      );
    }

    if (authToken.user.isActive === false) {
      throw new AppError("Conta desativada pela direção escolar.", 403);
    }

    const hashedPassword = await bcrypt.hash(newPassword, SALT_ROUNDS);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: authToken.user.id },
        data: { password: hashedPassword },
      }),
      prisma.authToken.update({
        where: { id: authToken.id },
        data: { usedAt: new Date() },
      }),
    ]);

    return {
      success: true,
      message: "Senha redefinida com sucesso! Você já pode entrar com a nova senha.",
    };
  }

  /**
   * Altera a senha de um usuário autenticado validando a senha atual.
   */
  async changePassword(userId: string, input: ChangePasswordInput) {
    if (!userId) {
      throw new AppError("Usuário não autenticado.", 401);
    }

    const { currentPassword, newPassword } = ChangePasswordInputSchema.parse(input);

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, password: true, isActive: true },
    });

    if (!user) {
      throw new AppError("Usuário não encontrado.", 404);
    }

    if (user.isActive === false) {
      throw new AppError("Conta desativada pela direção escolar.", 403);
    }

    const valid = await bcrypt.compare(currentPassword, user.password);
    if (!valid) {
      throw new AppError("A senha atual informada está incorreta.", 400);
    }

    const hashedPassword = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await prisma.user.update({
      where: { id: user.id },
      data: { password: hashedPassword },
    });

    return {
      success: true,
      message: "Senha atualizada com sucesso.",
    };
  }

  /**
   * Envia ou reenvia o código de 6 dígitos para verificação de e-mail.
   */
  async sendEmailVerification(
    input: ResendVerificationInput,
    authenticatedUserId?: string
  ) {
    const validated = ResendVerificationInputSchema.parse(input || {});

    const user = authenticatedUserId
      ? await prisma.user.findUnique({
          where: { id: authenticatedUserId },
          select: { id: true, name: true, email: true, emailVerified: true, isActive: true },
        })
      : validated.email
        ? await prisma.user.findUnique({
            where: { email: validated.email },
            select: { id: true, name: true, email: true, emailVerified: true, isActive: true },
          })
        : null;

    if (!user || user.isActive === false) {
      return {
        message: "Se a conta existir e estiver pendente, enviamos o código de verificação.",
      };
    }

    if (user.emailVerified) {
      return {
        alreadyVerified: true,
        message: "Seu e-mail já está verificado.",
      };
    }

    const { code, delivered } = await this.issueEmailVerificationCode(
      user.id,
      user.email,
      user.name
    );

    return {
      message: "Enviamos um código de 6 dígitos para confirmar seu e-mail.",
      ...(process.env.NODE_ENV !== "production" && !delivered
        ? { devPreviewCode: code }
        : {}),
    };
  }

  /**
   * Confirma o endereço de e-mail usando o código de 6 dígitos recebido.
   */
  async verifyEmail(input: VerifyEmailInput, authenticatedUserId?: string) {
    const validated = VerifyEmailInputSchema.parse(input);

    let targetEmail = validated.email;
    if (authenticatedUserId) {
      const authUser = await prisma.user.findUnique({
        where: { id: authenticatedUserId },
        select: { email: true },
      });
      if (authUser?.email) {
        targetEmail = authUser.email;
      }
    }

    if (!targetEmail) {
      throw new AppError("Informe o e-mail que deseja verificar.", 400);
    }

    const normalizedEmail = targetEmail.trim().toLowerCase();
    const tokenHash = this.hashSecret(`verify:${normalizedEmail}:${validated.code.trim()}`);

    const authToken = await prisma.authToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: { id: true, email: true },
        },
      },
    });

    if (
      !authToken ||
      authToken.purpose !== AuthTokenPurpose.EMAIL_VERIFICATION ||
      authToken.usedAt !== null ||
      authToken.expiresAt <= new Date() ||
      authToken.user.email !== normalizedEmail
    ) {
      throw new AppError("Código de verificação inválido ou expirado.", 400);
    }

    const now = new Date();
    await prisma.$transaction([
      prisma.user.update({
        where: { id: authToken.user.id },
        data: {
          emailVerified: true,
          emailVerifiedAt: now,
        },
      }),
      prisma.authToken.update({
        where: { id: authToken.id },
        data: { usedAt: now },
      }),
    ]);

    return {
      success: true,
      emailVerified: true,
      emailVerifiedAt: now.toISOString(),
      message: "E-mail verificado com sucesso!",
    };
  }

  /**
   * Provisionamento controlado do PRIMEIRO administrador da plataforma, fora do cadastro público.
   * Exige `ADMIN_BOOTSTRAP_SECRET` (>= 16 chars) e que nenhum outro ADMIN exista no banco.
   */
  async bootstrapAdmin(input: BootstrapAdminInput) {
    const validated = BootstrapAdminInputSchema.parse(input);
    const configuredSecret = (process.env.ADMIN_BOOTSTRAP_SECRET || "").trim();

    if (configuredSecret.length < 16) {
      throw new AppError(
        "Provisionamento inicial de administrador não está habilitado neste ambiente.",
        403
      );
    }

    const providedBuf = Buffer.from(validated.bootstrapSecret, "utf8");
    const expectedBuf = Buffer.from(configuredSecret, "utf8");
    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      throw new AppError("Segredo de provisionamento inválido.", 403);
    }

    const existingAdminCount = await prisma.user.count({
      where: { role: Role.ADMIN },
    });
    if (existingAdminCount > 0) {
      throw new AppError(
        "Já existe um administrador provisionado na plataforma.",
        409
      );
    }

    const existingEmail = await prisma.user.findUnique({
      where: { email: validated.email },
      select: { id: true },
    });
    if (existingEmail) {
      throw new AppError("Este e-mail já está cadastrado.", 409);
    }

    const hashedPassword = await bcrypt.hash(validated.password, SALT_ROUNDS);
    const now = new Date();

    const admin = await prisma.user.create({
      data: {
        name: validated.name.trim(),
        email: validated.email,
        password: hashedPassword,
        role: Role.ADMIN,
        schoolId: null,
        emailVerified: true,
        emailVerifiedAt: now,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        schoolId: true,
        emailVerified: true,
        createdAt: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: admin.id,
        actorName: admin.name,
        action: "ADMIN_BOOTSTRAP",
        targetType: "User",
        targetId: admin.id,
        details: { email: admin.email },
      },
    });

    const tokens = this.generateTokens(admin.id, admin.email, admin.role, null);

    return {
      user: admin,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      token: tokens.token,
    };
  }

  /**
   * Emite convite de uso único e com expiração para cadastro controlado de TEACHER ou SCHOOL.
   * - ADMIN: pode convidar SCHOOL ou TEACHER para qualquer escola válida.
   * - SCHOOL: pode convidar apenas TEACHER para a sua própria escola.
   */
  async createStaffInvite(
    actor: { id: string; role: Role; schoolId?: string | null },
    input: CreateStaffInviteInput
  ) {
    if (!actor?.id) {
      throw new AppError("Usuário não autenticado.", 401);
    }
    if (actor.role !== Role.ADMIN && actor.role !== Role.SCHOOL) {
      throw new AppError(
        "Apenas administradores ou gestores escolares podem emitir convites.",
        403
      );
    }

    const validated = CreateStaffInviteInputSchema.parse(input);
    const targetRole = validated.role === "SCHOOL" ? Role.SCHOOL : Role.TEACHER;

    let effectiveSchoolId = validated.schoolId?.trim() || "";

    if (actor.role === Role.SCHOOL) {
      if (targetRole !== Role.TEACHER) {
        throw new AppError(
          "Gestor escolar só pode convidar professores (TEACHER). Contas SCHOOL são criadas apenas pelo administrador.",
          403
        );
      }
      const manager = await prisma.user.findUnique({
        where: { id: actor.id },
        select: { schoolId: true },
      });
      const actorSchoolId = actor.schoolId || manager?.schoolId || "";
      if (!actorSchoolId) {
        throw new AppError("Gestor escolar sem escola vinculada.", 403);
      }
      if (effectiveSchoolId && effectiveSchoolId !== actorSchoolId) {
        throw new AppError(
          "Não é permitido emitir convite para outra instituição de ensino.",
          403
        );
      }
      effectiveSchoolId = actorSchoolId;
    }

    if (!effectiveSchoolId) {
      throw new AppError("O identificador da escola (schoolId) é obrigatório.", 400);
    }

    const school = await prisma.school.findUnique({
      where: { id: effectiveSchoolId },
      select: { id: true, name: true, isActive: true },
    });
    if (!school || !school.isActive) {
      throw new AppError("Escola não encontrada ou inativa.", 404);
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: validated.email },
      select: { id: true },
    });
    if (existingUser) {
      throw new AppError("Já existe uma conta cadastrada com este e-mail.", 409);
    }

    const now = new Date();
    await prisma.staffInvite.updateMany({
      where: {
        email: validated.email,
        schoolId: effectiveSchoolId,
        usedAt: null,
      },
      data: { usedAt: now },
    });

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = this.hashSecret(`staff-invite:${rawToken}`);
    const expiresAt = new Date(
      now.getTime() + validated.expiresInHours * 60 * 60 * 1000
    );

    const invite = await prisma.staffInvite.create({
      data: {
        email: validated.email,
        role: targetRole,
        schoolId: effectiveSchoolId,
        tokenHash,
        invitedById: actor.id,
        expiresAt,
      },
    });

    await prisma.auditLog.create({
      data: {
        schoolId: effectiveSchoolId,
        actorId: actor.id,
        actorName: actor.role,
        action: "STAFF_INVITE_CREATED",
        targetType: "StaffInvite",
        targetId: invite.id,
        details: {
          invitedEmail: validated.email,
          invitedRole: targetRole,
          expiresAt: expiresAt.toISOString(),
        },
      },
    });

    return {
      id: invite.id,
      email: invite.email,
      role: invite.role,
      schoolId: invite.schoolId,
      schoolName: school.name,
      expiresAt: invite.expiresAt,
      inviteToken: rawToken,
    };
  }

  /**
   * Aceita um convite de TEACHER ou SCHOOL (uso único e dentro do prazo de validade)
   * e cria a conta vinculada à escola do convite.
   */
  async acceptStaffInvite(input: AcceptStaffInviteInput) {
    const validated = AcceptStaffInviteInputSchema.parse(input);
    const tokenHash = this.hashSecret(`staff-invite:${validated.token.trim()}`);
    const now = new Date();

    const invite = await prisma.staffInvite.findUnique({
      where: { tokenHash },
      include: {
        school: { select: { id: true, name: true, isActive: true } },
      },
    });

    if (!invite || invite.usedAt !== null || invite.expiresAt <= now) {
      throw new AppError(
        "Convite inválido, já utilizado ou expirado.",
        400
      );
    }

    if (invite.role !== Role.TEACHER && invite.role !== Role.SCHOOL) {
      throw new AppError("Papel do convite inválido.", 400);
    }

    if (!invite.school?.isActive) {
      throw new AppError("A escola vinculada ao convite está inativa.", 403);
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: invite.email },
      select: { id: true },
    });
    if (existingUser) {
      throw new AppError("Já existe uma conta cadastrada com este e-mail.", 409);
    }

    const hashedPassword = await bcrypt.hash(validated.password, SALT_ROUNDS);

    const createdUser = await prisma.$transaction(async (tx) => {
      // Marca o convite como usado atomicamente apenas se ainda não foi usado
      const markUsed = await tx.staffInvite.updateMany({
        where: { id: invite.id, usedAt: null },
        data: { usedAt: now },
      });

      if (markUsed.count !== 1) {
        throw new AppError("Este convite já foi utilizado.", 409);
      }

      const user = await tx.user.create({
        data: {
          name: validated.name.trim(),
          email: invite.email,
          password: hashedPassword,
          role: invite.role,
          schoolId: invite.schoolId,
          emailVerified: true,
          emailVerifiedAt: now,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          schoolId: true,
          emailVerified: true,
          emailVerifiedAt: true,
          xp: true,
          currentStreak: true,
          longestStreak: true,
          iceFreezes: true,
          lastStudyDate: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          schoolId: invite.schoolId,
          actorId: user.id,
          actorName: user.name,
          action: "STAFF_INVITE_ACCEPTED",
          targetType: "User",
          targetId: user.id,
          details: {
            inviteId: invite.id,
            role: user.role,
          },
        },
      });

      return user;
    });

    const tokens = this.generateTokens(
      createdUser.id,
      createdUser.email,
      createdUser.role,
      createdUser.schoolId,
      0
    );

    return {
      user: createdUser,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      token: tokens.token,
    };
  }
}

export const authService = new AuthService();
