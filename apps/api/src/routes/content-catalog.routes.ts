import { Router, type Request, type Response } from "express";
import { prisma } from "../lib/prisma";
import { auth } from "../middlewares/auth.middleware";
import { questionService } from "../services/question.service";
import { realtimeNotificationService } from "../services/realtime-notification.service";
import { questionController } from "../controllers/question.controller";
import { adminSchoolController } from "../controllers/admin-school.controller";

const contentCatalogRoutes = Router();

// 1. Registro persistente de Expo Push Token para notificações móveis
const registerPushTokenHandler = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;
    const token = String(req.body?.token || "").trim();
    const platform = String(req.body?.platform || "expo");
    if (!userId || !token) {
      return res
        .status(400)
        .json({ error: "Token de notificação push inválido." });
    }
    const ok = await realtimeNotificationService.registerPushToken(
      userId,
      token,
      platform
    );
    return res.json({ registered: ok });
  } catch (err: any) {
    return res
      .status(500)
      .json({ error: err?.message || "Erro ao registrar push token." });
  }
};

contentCatalogRoutes.post("/users/push-token", auth, registerPushTokenHandler);
contentCatalogRoutes.post(
  "/api/users/push-token",
  auth,
  registerPushTokenHandler
);

// 2. Retorna todas as matérias, seus tópicos (com ipeScore/priorityTier) e os títulos das aulas do sistema
const getSubjectsHandler = async (_req: Request, res: Response) => {
  try {
    const subjects = await prisma.subject.findMany({
      include: {
        lessons: {
          where: { classroomId: null },
          select: { id: true, title: true, topicId: true, type: true },
          orderBy: { createdAt: "asc" },
        },
        topics: {
          select: {
            id: true,
            name: true,
            slug: true,
            ipeScore: true,
            priorityTier: true,
            isEmerging: true,
            studyCycle: true,
            _count: { select: { questions: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { name: "asc" },
    });
    return res.json(subjects);
  } catch {
    return res.status(500).json({ error: "Erro ao buscar matérias" });
  }
};

contentCatalogRoutes.get("/subjects", getSubjectsHandler);
contentCatalogRoutes.get("/api/subjects", getSubjectsHandler);

// 3. Retorna os conteúdos completos da matéria: tópicos, aulas do sistema,
// materiais extras da turma do aluno daquela matéria e contagem exata de questões por tópico
contentCatalogRoutes.get("/subjects/:id/contents", (req, res) =>
  questionController.getSubjectContents(req, res)
);
contentCatalogRoutes.get("/api/subjects/:id/contents", (req, res) =>
  questionController.getSubjectContents(req, res)
);

// 4. Retorna uma matéria específica por ID ou Slug
const getSubjectByIdHandler = async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const syncedSubject = await questionService.ensureSubjectSynchronized(id);

    const subject = await prisma.subject.findFirst({
      where: syncedSubject
        ? { id: syncedSubject.id }
        : {
            OR: [{ id }, { slug: id }],
          },
      include: {
        lessons: {
          where: { classroomId: null },
          select: {
            id: true,
            title: true,
            type: true,
            topicId: true,
            subjectId: true,
            createdAt: true,
          },
          orderBy: { createdAt: "asc" },
        },
        topics: {
          include: {
            _count: { select: { questions: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!subject) {
      return res.status(404).json({ error: "Matéria não encontrada" });
    }

    return res.json(subject);
  } catch {
    return res
      .status(500)
      .json({ error: "Erro ao buscar detalhes da matéria" });
  }
};

contentCatalogRoutes.get("/subjects/:id", getSubjectByIdHandler);
contentCatalogRoutes.get("/api/subjects/:id", getSubjectByIdHandler);

// 5. Retorna o conteúdo completo de uma aula específica (incluindo matéria e tópico vinculados)
const getLessonByIdHandler = async (req: Request, res: Response) => {
  try {
    const lessonId = String(req.params.id);
    let lesson = await prisma.lesson.findUnique({
      where: { id: lessonId },
      include: {
        subject: true,
        topic: true,
      },
    });

    if (!lesson) return res.status(404).json({ error: "Aula não encontrada" });

    if (lesson.subjectId && !lesson.topicId) {
      await questionService.ensureSubjectSynchronized(lesson.subjectId);
      lesson = await prisma.lesson.findUnique({
        where: { id: lessonId },
        include: {
          subject: true,
          topic: true,
        },
      });
    }

    const questionsCount = lesson?.topicId
      ? await prisma.question.count({
          where: {
            OR: [{ topicId: lesson.topicId }, { lessonId: lesson.id }],
          },
        })
      : 0;

    return res.json({
      ...lesson,
      questionsCount,
    });
  } catch {
    return res.status(500).json({ error: "Erro ao buscar aula" });
  }
};

contentCatalogRoutes.get("/lessons/:id", getLessonByIdHandler);
contentCatalogRoutes.get("/api/lessons/:id", getLessonByIdHandler);

// 6. Catálogo relacional de Cursos, Instituições e Notas de Corte SISU
contentCatalogRoutes.get("/sisu/courses", (req, res) =>
  adminSchoolController.querySisuCatalog(req, res)
);
contentCatalogRoutes.get("/api/sisu/courses", (req, res) =>
  adminSchoolController.querySisuCatalog(req, res)
);

export { contentCatalogRoutes };
