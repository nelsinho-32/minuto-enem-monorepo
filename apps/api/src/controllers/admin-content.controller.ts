import { Request, Response } from "express";
import { adminContentService } from "../services/admin-content.service";

function getRouteParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export class AdminContentController {
  async listCatalog(_req: Request, res: Response): Promise<Response> {
    return res.json(await adminContentService.listCatalog());
  }

  async createSubject(req: Request, res: Response): Promise<Response> {
    const subject = await adminContentService.createSubject(
      req.user!.id,
      req.body
    );
    return res.status(201).json(subject);
  }

  async saveSubjectDraft(req: Request, res: Response): Promise<Response> {
    return res.json(
      await adminContentService.saveSubjectDraft(
        req.user!.id,
        getRouteParam(req.params.subjectId),
        req.body
      )
    );
  }

  async publishSubject(req: Request, res: Response): Promise<Response> {
    return res.json(
      await adminContentService.publishSubject(
        req.user!.id,
        getRouteParam(req.params.subjectId)
      )
    );
  }

  async archiveSubject(req: Request, res: Response): Promise<Response> {
    return res.json(
      await adminContentService.archiveSubject(
        req.user!.id,
        getRouteParam(req.params.subjectId)
      )
    );
  }

  async createTopic(req: Request, res: Response): Promise<Response> {
    const topic = await adminContentService.createTopic(
      req.user!.id,
      getRouteParam(req.params.subjectId),
      req.body
    );
    return res.status(201).json(topic);
  }

  async saveTopicDraft(req: Request, res: Response): Promise<Response> {
    return res.json(
      await adminContentService.saveTopicDraft(
        req.user!.id,
        getRouteParam(req.params.topicId),
        req.body
      )
    );
  }

  async publishTopic(req: Request, res: Response): Promise<Response> {
    return res.json(
      await adminContentService.publishTopic(
        req.user!.id,
        getRouteParam(req.params.topicId)
      )
    );
  }

  async archiveTopic(req: Request, res: Response): Promise<Response> {
    return res.json(
      await adminContentService.archiveTopic(
        req.user!.id,
        getRouteParam(req.params.topicId)
      )
    );
  }

  async createLesson(req: Request, res: Response): Promise<Response> {
    const lesson = await adminContentService.createLesson(
      req.user!.id,
      getRouteParam(req.params.topicId),
      req.body
    );
    return res.status(201).json(lesson);
  }

  async saveLessonDraft(req: Request, res: Response): Promise<Response> {
    return res.json(
      await adminContentService.saveLessonDraft(
        req.user!.id,
        getRouteParam(req.params.lessonId),
        req.body
      )
    );
  }

  async publishLesson(req: Request, res: Response): Promise<Response> {
    return res.json(
      await adminContentService.publishLesson(
        req.user!.id,
        getRouteParam(req.params.lessonId)
      )
    );
  }

  async archiveLesson(req: Request, res: Response): Promise<Response> {
    return res.json(
      await adminContentService.archiveLesson(
        req.user!.id,
        getRouteParam(req.params.lessonId)
      )
    );
  }
}

export const adminContentController = new AdminContentController();
