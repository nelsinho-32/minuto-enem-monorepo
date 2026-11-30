import { Request, Response } from "express";
import { noteService } from "../services/note.service";
import { AppError } from "../errors/AppError";
import { requireAuthenticatedUserId } from "../utils/request-identity";

export class NoteController {
  private resolveUserId(req: Request): string {
    return requireAuthenticatedUserId(req);
  }

  async list(req: Request, res: Response): Promise<Response> {
    try {
      const userId = this.resolveUserId(req);
      const lessonId = req.query.lessonId as string | undefined;
      const search = req.query.search as string | undefined;

      const notes = await noteService.listByUser(userId, lessonId, search);
      return res.status(200).json(notes);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  async getById(req: Request, res: Response): Promise<Response> {
    try {
      const userId = this.resolveUserId(req);
      const note = await noteService.getById(req.params.id as string, userId);
      return res.status(200).json(note);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  async create(req: Request, res: Response): Promise<Response> {
    try {
      const userId = this.resolveUserId(req);
      if (!userId) {
        throw new AppError(
          "Usuário não autenticado ou userId não fornecido.",
          401
        );
      }
      const { title, content, tags, lessonId } = req.body;

      const note = await noteService.create({
        userId,
        title,
        content,
        tags,
        lessonId,
      });

      return res.status(201).json(note);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  async update(req: Request, res: Response): Promise<Response> {
    try {
      const userId = this.resolveUserId(req);
      const note = await noteService.update(
        req.params.id as string,
        req.body,
        userId
      );
      return res.status(200).json(note);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  async delete(req: Request, res: Response): Promise<Response> {
    try {
      const userId = this.resolveUserId(req);
      const result = await noteService.delete(
        req.params.id as string,
        userId
      );
      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  private handleError(error: unknown, res: Response): Response {
    if (error instanceof AppError) {
      return res.status(error.statusCode).json({ error: error.message });
    }

    console.error("[NoteController Error]:", error);
    return res
      .status(500)
      .json({ error: "Erro interno ao gerenciar anotações." });
  }
}

export const noteController = new NoteController();
