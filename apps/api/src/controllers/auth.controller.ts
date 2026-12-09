import { Request, Response } from "express";
import { authService } from "../services/auth.service";
import { AppError } from "../errors/AppError";

export class AuthController {
  /**
   * POST /api/auth/register
   * Cria um novo usuário com senha criptografada e retorna tokens de acesso.
   */
  async register(req: Request, res: Response): Promise<Response> {
    try {
      const result = await authService.register(req.body);
      return res.status(201).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /api/auth/login
   * Autentica com e-mail e senha, valida a ofensiva e emite Access + Refresh Token.
   */
  async login(req: Request, res: Response): Promise<Response> {
    try {
      const result = await authService.login(req.body);
      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /api/auth/refresh
   * Renova o par de tokens a partir de um Refresh Token válido.
   */
  async refresh(req: Request, res: Response): Promise<Response> {
    try {
      const refreshToken =
        req.body?.refreshToken ||
        (req.headers["x-refresh-token"] as string | undefined);

      if (!refreshToken) {
        throw new AppError("O refresh token é obrigatório.", 400);
      }

      const result = await authService.refresh(refreshToken);
      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * GET /api/auth/me
   * Retorna os dados completos do usuário logado através do token JWT verificado pelo middleware auth.
   */
  async me(req: Request, res: Response): Promise<Response> {
    try {
      const userId = req.user?.id;

      if (!userId) {
        throw new AppError("Usuário não autenticado.", 401);
      }

      const profile = await authService.getMe(userId);
      return res.status(200).json(profile);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * PATCH /api/auth/goals
   * Atualiza o curso, instituição e nota de corte desejada pelo usuário.
   */
  async updateGoals(req: Request, res: Response): Promise<Response> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        throw new AppError("Usuário não autenticado.", 401);
      }

      const result = await authService.updateGoals(userId, req.body || {});
      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /api/auth/tri-history
   * Registra uma nova nota TRI na curva histórica do aluno.
   */
  async appendTriHistory(req: Request, res: Response): Promise<Response> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        throw new AppError("Usuário não autenticado.", 401);
      }
      const result = await authService.appendTriHistory(userId, req.body || {});
      return res.status(201).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /api/auth/logout
   * Revoga explicitamente o Refresh Token informado.
   */
  async logout(req: Request, res: Response): Promise<Response> {
    try {
      const refreshToken =
        req.body?.refreshToken ||
        (req.headers["x-refresh-token"] as string | undefined);
      const result = await authService.logout(
        {
          refreshToken,
          revokeAll: Boolean(req.body?.revokeAll),
        },
        req.user?.id
      );
      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /api/auth/forgot-password
   * Dispara código de 6 dígitos para recuperação de senha.
   */
  async forgotPassword(req: Request, res: Response): Promise<Response> {
    try {
      const result = await authService.requestPasswordReset(req.body || {});
      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /api/auth/reset-password
   * Redefine a senha a partir do código de 6 dígitos válido.
   */
  async resetPassword(req: Request, res: Response): Promise<Response> {
    try {
      const result = await authService.resetPassword(req.body || {});
      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /api/auth/change-password
   * Altera a senha de um usuário logado validando a senha atual.
   */
  async changePassword(req: Request, res: Response): Promise<Response> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        throw new AppError("Usuário não autenticado.", 401);
      }
      const result = await authService.changePassword(userId, req.body || {});
      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /api/auth/resend-verification
   * Envia/reenvia o código de 6 dígitos para confirmação de e-mail.
   */
  async sendVerification(req: Request, res: Response): Promise<Response> {
    try {
      const result = await authService.sendEmailVerification(
        req.body || {},
        req.user?.id
      );
      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /api/auth/verify-email
   * Confirma o e-mail do usuário usando o código de 6 dígitos.
   */
  async verifyEmail(req: Request, res: Response): Promise<Response> {
    try {
      const result = await authService.verifyEmail(req.body || {}, req.user?.id);
      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /api/auth/bootstrap-admin
   * Provisiona o primeiro administrador da plataforma de forma controlada.
   */
  async bootstrapAdmin(req: Request, res: Response): Promise<Response> {
    try {
      const result = await authService.bootstrapAdmin(req.body || {});
      return res.status(201).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /api/auth/invites
   * Emite convite de uso único e com expiração para TEACHER ou SCHOOL.
   */
  async createStaffInvite(req: Request, res: Response): Promise<Response> {
    try {
      if (!req.user?.id) {
        throw new AppError("Usuário não autenticado.", 401);
      }
      const result = await authService.createStaffInvite(req.user, req.body || {});
      return res.status(201).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /api/auth/invites/accept
   * Aceita convite válido e cria conta TEACHER ou SCHOOL vinculada à escola.
   */
  async acceptStaffInvite(req: Request, res: Response): Promise<Response> {
    try {
      const result = await authService.acceptStaffInvite(req.body || {});
      return res.status(201).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  private handleError(error: unknown, res: Response): Response {
    if (error instanceof AppError) {
      return res.status(error.statusCode).json({
        error: error.message,
      });
    }

    if (error && typeof error === "object" && "issues" in error) {
      return res.status(400).json({
        error: "Dados de entrada inválidos.",
        details: (error as any).issues,
      });
    }

    console.error("[AuthController Error]:", error);
    return res.status(500).json({
      error: "Erro interno no servidor de autenticação.",
    });
  }
}

export const authController = new AuthController();
