import { Request, Response } from "express";
import { streakService } from "../services/streak.service";
import { AppError } from "../errors/AppError";
import {
  requireAuthenticatedUserId,
  resolveScopedTargetUserId,
} from "../utils/request-identity";

export class StreakController {
  private resolveUserId(req: Request): string {
    return requireAuthenticatedUserId(req);
  }

  /**
   * POST /api/streak/complete-lesson
   */
  async completeLesson(req: Request, res: Response): Promise<Response> {
    try {
      const userId = this.resolveUserId(req);
      const result = await streakService.completeLesson(userId);
      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /api/streak/verify-login
   */
  async verifyOnLogin(req: Request, res: Response): Promise<Response> {
    try {
      const userId = this.resolveUserId(req);
      const result = await streakService.verifyStreakOnLogin(userId);
      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * GET /api/streak/:userId/week ou GET /api/streak/week
   */
  async getWeekly(req: Request, res: Response): Promise<Response> {
    try {
      const userId = await resolveScopedTargetUserId(
        req,
        req.params.userId as string | undefined
      );
      const result = await streakService.getWeeklyStreak(userId);
      return res.status(200).json(result);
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

    console.error("[StreakController Error]:", error);
    return res.status(500).json({
      error: "Erro interno ao processar a ofensiva do usuário.",
    });
  }
}

export const streakController = new StreakController();
