import { Router, type Request, type Response } from "express";
import { prisma } from "../lib/prisma";
import { auth, optionalAuth } from "../middlewares/auth.middleware";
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
      where: { contentStatus: "PUBLISHED" },
      include: {
        lessons: {
          where: {
            classroomId: null,
            contentStatus: "PUBLISHED",
            topic: { is: { contentStatus: "PUBLISHED" } },
          },
          select: { id: true, title: true, topicId: true, type: true },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        },
        topics: {
          where: { contentStatus: "PUBLISHED" },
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
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        },
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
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
    const publicSubject = await prisma.subject.findFirst({
      where: {
        contentStatus: "PUBLISHED",
        OR: [{ id }, { slug: id }],
      },
      select: { id: true },
    });

    if (!publicSubject) {
      return res.status(404).json({ error: "Matéria não encontrada" });
    }

    const syncedSubject = await questionService.ensureSubjectSynchronized(
      publicSubject.id
    );

    const subject = await prisma.subject.findFirst({
      where: {
        id: syncedSubject?.id || publicSubject.id,
        contentStatus: "PUBLISHED",
      },
      include: {
        lessons: {
          where: {
            classroomId: null,
            contentStatus: "PUBLISHED",
            topic: { is: { contentStatus: "PUBLISHED" } },
          },
          select: {
            id: true,
            title: true,
            type: true,
            topicId: true,
            subjectId: true,
            createdAt: true,
          },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        },
        topics: {
          where: { contentStatus: "PUBLISHED" },
          include: {
            _count: { select: { questions: true } },
          },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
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

    if (!lesson.classroomId && lesson.subjectId && !lesson.topicId) {
      await questionService.ensureSubjectSynchronized(lesson.subjectId);
      lesson = await prisma.lesson.findUnique({
        where: { id: lessonId },
        include: {
          subject: true,
          topic: true,
        },
      });
    }

    if (!lesson) return res.status(404).json({ error: "Aula não encontrada" });

    if (lesson.classroomId) {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(404).json({ error: "Aula não encontrada" });
      }
      const classroom = await prisma.classroom.findUnique({
        where: { id: lesson.classroomId },
        select: {
          teacherId: true,
          schoolId: true,
          students: { where: { id: userId }, select: { id: true } },
        },
      });
      const isSchoolAdmin =
        req.user?.role === "ADMIN" ||
        (req.user?.role === "SCHOOL" &&
          req.user.schoolId === classroom?.schoolId);
      if (
        !classroom ||
        (classroom.teacherId !== userId &&
          classroom.students.length === 0 &&
          !isSchoolAdmin)
      ) {
        return res.status(404).json({ error: "Aula não encontrada" });
      }
    } else if (
      lesson.contentStatus !== "PUBLISHED" ||
      lesson.subject?.contentStatus !== "PUBLISHED" ||
      lesson.topic?.contentStatus !== "PUBLISHED"
    ) {
      return res.status(404).json({ error: "Aula não encontrada" });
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

contentCatalogRoutes.get("/lessons/:id", optionalAuth, getLessonByIdHandler);
contentCatalogRoutes.get("/api/lessons/:id", optionalAuth, getLessonByIdHandler);

// 6. Catálogo relacional de Cursos, Instituições e Notas de Corte SISU
contentCatalogRoutes.get("/sisu/courses", (req, res) =>
  adminSchoolController.querySisuCatalog(req, res)
);
contentCatalogRoutes.get("/api/sisu/courses", (req, res) =>
  adminSchoolController.querySisuCatalog(req, res)
);

export { contentCatalogRoutes };
