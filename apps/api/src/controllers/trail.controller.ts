import { Request, Response } from "express";
import { trailService } from "../services/trail.service";
import { AppError } from "../errors/AppError";
import {
  resolveAuthenticatedUserId,
  resolveScopedTargetUserId,
} from "../utils/request-identity";

export class TrailController {
  private resolveUserId(req: Request): string | undefined {
    return resolveAuthenticatedUserId(req);
  }

  async list(req: Request, res: Response): Promise<Response> {
    try {
      const userId = this.resolveUserId(req);
      const area = req.query.area as string | undefined;

      const trails = await trailService.listTrails(userId, area);
      return res.status(200).json(trails);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  async getById(req: Request, res: Response): Promise<Response> {
    try {
      const userId = this.resolveUserId(req);
      const trail = await trailService.getTrailById(
        req.params.id as string,
        userId
      );

      return res.status(200).json(trail);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  async create(req: Request, res: Response): Promise<Response> {
    try {
      const trail = await trailService.createTrail(req.body);
      return res.status(201).json(trail);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  async update(req: Request, res: Response): Promise<Response> {
    try {
      const trail = await trailService.updateTrail(
        req.params.id as string,
        req.body
      );
      return res.status(200).json(trail);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  async delete(req: Request, res: Response): Promise<Response> {
    try {
      const result = await trailService.deleteTrail(req.params.id as string);
      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  async updateProgress(req: Request, res: Response): Promise<Response> {
    try {
      const userId = this.resolveUserId(req);
      if (!userId) {
        throw new AppError(
          "ID de usuário não fornecido ou usuário não autenticado.",
          401
        );
      }
      const trailId = (req.params.id || req.body.trailId) as string;

      const progress = await trailService.upsertProgress({
        userId,
        trailId,
        completedSteps: req.body.completedSteps,
        completedLessonIds: req.body.completedLessonIds,
        lessonId: req.body.lessonId,
        status: req.body.status,
      });

      return res.status(200).json(progress);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  async listUserProgress(req: Request, res: Response): Promise<Response> {
    try {
      const userId = await resolveScopedTargetUserId(
        req,
        req.params.userId as string | undefined
      );
      const progresses = await trailService.listUserProgress(userId);
      return res.status(200).json(progresses);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  private handleError(error: unknown, res: Response): Response {
    if (error instanceof AppError) {
      return res.status(error.statusCode).json({ error: error.message });
    }

    console.error("[TrailController Error]:", error);
    return res
      .status(500)
      .json({ error: "Erro interno ao gerenciar trilhas de estudo." });
  }
}

export const trailController = new TrailController();

