import type { Classroom, MaterialType } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import { questionService, slugifyText } from "../question.service";
import { classroomCoreService } from "./classroom-core.service";

export interface CreateClassroomMaterialPayload {
  title: string;
  type?: MaterialType | string;
  description?: string;
  content?: string;
  fileUrl?: string;
  externalUrl?: string;
  youtubeUrl?: string;
  subjectId?: string;
  topicId?: string;
  subject?: string;
  topic?: string;
}

/**
 * Valida se uma string é uma URL válida do YouTube.
 * Suporta formatos:
 * - https://www.youtube.com/watch?v=VIDEO_ID
 * - https://youtube.com/watch?v=VIDEO_ID
 * - https://youtu.be/VIDEO_ID
 * - https://www.youtube.com/embed/VIDEO_ID
 * - https://www.youtube.com/shorts/VIDEO_ID
 * - https://m.youtube.com/watch?v=VIDEO_ID
 * - youtu.be/VIDEO_ID
 */
export function isValidYouTubeUrl(url: string): boolean {
  if (!url || typeof url !== "string") return false;
  let trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }

  try {
    const parsed = new URL(trimmed);
    const hostname = parsed.hostname.toLowerCase();

    const isYouTubeDomain =
      hostname === "youtube.com" ||
      hostname === "www.youtube.com" ||
      hostname === "m.youtube.com" ||
      hostname === "music.youtube.com" ||
      hostname === "youtu.be";

    if (!isYouTubeDomain) {
      return false;
    }

    if (hostname === "youtu.be") {
      const videoId = parsed.pathname.slice(1).split("/")[0];
      return Boolean(videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId));
    }

    if (parsed.pathname === "/watch") {
      const v = parsed.searchParams.get("v");
      return Boolean(v && /^[a-zA-Z0-9_-]{11}$/.test(v));
    }

    const pathParts = parsed.pathname.split("/").filter(Boolean);
    if (
      pathParts.length >= 2 &&
      ["embed", "v", "shorts", "live"].includes(pathParts[0])
    ) {
      const videoId = pathParts[1];
      return Boolean(videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId));
    }

    return false;
  } catch {
    return false;
  }
}

export class ClassroomMaterialsService {
  /**
   * Cria um novo material/aula multimídia customizado vinculado especificamente à turma informada,
   * bem como a uma Matéria (Subject) e a um Tópico/Conteúdo (Topic).
   * Suporta todos os formatos de MaterialType: VIDEO, PDF, ARTICLE, TIP, EXTERNAL_LINK.
   * Exclusivo para o professor proprietário da sala de aula.
   */
  async createLesson(
    classroomId: string,
    teacherId: string,
    data: CreateClassroomMaterialPayload,
    validateAccess?: (cId: string, tId: string) => Promise<Classroom>
  ) {
    const classroom = validateAccess
      ? await validateAccess(classroomId, teacherId)
      : await classroomCoreService.validateTeacherClassroomAccess(
          classroomId,
          teacherId
        );

    const title = data.title?.trim();
    if (!title) {
      throw new AppError("O título do material/aula é obrigatório.", 400);
    }
    if (title.length < 3) {
      throw new AppError(
        "O título do material/aula deve ter pelo menos 3 caracteres.",
        400
      );
    }

    const rawYoutubeUrl =
      typeof data.youtubeUrl === "string" ? data.youtubeUrl.trim() : "";
    const rawFileUrl =
      typeof data.fileUrl === "string" && data.fileUrl.trim().length > 0
        ? data.fileUrl.trim()
        : typeof data.externalUrl === "string" && data.externalUrl.trim().length > 0
        ? data.externalUrl.trim()
        : "";
    const rawDescription =
      typeof data.description === "string" ? data.description.trim() : "";
    const rawContent =
      typeof data.content === "string" ? data.content.trim() : "";

    const rawTypeUpper = (data.type || "").toString().trim().toUpperCase();
    let materialType: MaterialType = "VIDEO";

    if (
      rawTypeUpper === "VIDEO" ||
      rawTypeUpper === "PDF" ||
      rawTypeUpper === "ARTICLE" ||
      rawTypeUpper === "TIP" ||
      rawTypeUpper === "EXTERNAL_LINK"
    ) {
      materialType = rawTypeUpper;
    } else if (rawTypeUpper === "LINK") {
      materialType = "EXTERNAL_LINK";
    } else if (!rawTypeUpper) {
      if (rawYoutubeUrl) {
        materialType = "VIDEO";
      } else if (rawFileUrl && /\.pdf(\?.*)?$/i.test(rawFileUrl)) {
        materialType = "PDF";
      } else if (rawFileUrl) {
        materialType = "EXTERNAL_LINK";
      } else {
        materialType = "VIDEO";
      }
    } else {
      throw new AppError(
        "Formato de material inválido. Use VIDEO, PDF, ARTICLE, TIP ou EXTERNAL_LINK.",
        400
      );
    }

    let resolvedYoutubeUrl = rawYoutubeUrl;
    let resolvedFileUrl = rawFileUrl;

    if (materialType === "VIDEO") {
      const candidateVideoUrl = resolvedYoutubeUrl || resolvedFileUrl;
      if (!candidateVideoUrl || !isValidYouTubeUrl(candidateVideoUrl)) {
        throw new AppError(
          "URL do YouTube inválida. Forneça um link válido do YouTube (ex: https://www.youtube.com/watch?v=... ou https://youtu.be/...).",
          400
        );
      }
      resolvedYoutubeUrl = candidateVideoUrl;
    } else if (materialType === "PDF") {
      let candidatePdfUrl = resolvedFileUrl;
      if (
        !candidatePdfUrl &&
        rawContent &&
        (rawContent.startsWith("http") || rawContent.startsWith("/uploads"))
      ) {
        candidatePdfUrl = rawContent;
      }

      if (!candidatePdfUrl) {
        throw new AppError(
          "Para materiais em formato PDF, forneça o arquivo PDF enviado (upload) ou um link externo para o documento.",
          400
        );
      }

      const isLocalPath =
        candidatePdfUrl.startsWith("/uploads/") ||
        candidatePdfUrl.startsWith("uploads/") ||
        candidatePdfUrl.includes("/uploads/pdfs/");
      const isExternalHttp = /^https?:\/\//i.test(candidatePdfUrl);

      if (!isLocalPath && !isExternalHttp) {
        throw new AppError(
          "URL do arquivo PDF inválida. Forneça uma URL pública (ex: https://...) ou o link do arquivo salvo localmente (/uploads/pdfs/...).",
          400
        );
      }

      resolvedFileUrl = candidatePdfUrl.startsWith("uploads/")
        ? `/${candidatePdfUrl}`
        : candidatePdfUrl;

      if (resolvedYoutubeUrl && !isValidYouTubeUrl(resolvedYoutubeUrl)) {
        throw new AppError("URL do YouTube inválida.", 400);
      }
    } else if (materialType === "EXTERNAL_LINK") {
      const linkUrl = resolvedFileUrl || resolvedYoutubeUrl;
      if (!linkUrl) {
        throw new AppError(
          "Para materiais do tipo EXTERNAL_LINK, informe a URL de destino (fileUrl).",
          400
        );
      }
      resolvedFileUrl = linkUrl;
    } else if (materialType === "ARTICLE" || materialType === "TIP") {
      if (!rawContent && !rawDescription) {
        throw new AppError(
          `Para materiais do tipo ${materialType}, o texto/conteúdo é obrigatório.`,
          400
        );
      }
      if (resolvedYoutubeUrl && !isValidYouTubeUrl(resolvedYoutubeUrl)) {
        throw new AppError("URL do YouTube inválida.", 400);
      }
    }

    const description = rawDescription || null;
    const content =
      rawContent ||
      rawDescription ||
      "Conteúdo disponibilizado pelo professor da turma.";

    const videos = resolvedYoutubeUrl ? [resolvedYoutubeUrl] : [];

    const subjectInput = (data.subjectId || data.subject || "").trim();
    const topicInput = (data.topicId || data.topic || "").trim();

    let resolvedSubject = subjectInput
      ? await questionService.ensureSubjectSynchronized(subjectInput)
      : null;

    let resolvedTopicId: string | null = null;

    if (topicInput) {
      const existingTopic = await prisma.topic.findFirst({
        where: {
          OR: [
            { id: topicInput },
            { slug: { equals: topicInput, mode: "insensitive" } },
            { slug: { equals: slugifyText(topicInput), mode: "insensitive" } },
            { name: { equals: topicInput, mode: "insensitive" } },
          ],
          ...(resolvedSubject ? { subjectId: resolvedSubject.id } : {}),
        },
        include: { subject: true },
      });

      if (existingTopic) {
        resolvedTopicId = existingTopic.id;
        if (!resolvedSubject) {
          resolvedSubject = existingTopic.subject;
        }
      } else {
        const sysLesson = await prisma.lesson.findUnique({
          where: { id: topicInput },
        });
        if (sysLesson?.subjectId) {
          if (!resolvedSubject) {
            resolvedSubject = await questionService.ensureSubjectSynchronized(
              sysLesson.subjectId
            );
          }
          const refreshedSysLesson = await prisma.lesson.findUnique({
            where: { id: topicInput },
          });
          resolvedTopicId = refreshedSysLesson?.topicId || null;
        } else if (resolvedSubject) {
          const customTopicSlug =
            slugifyText(topicInput) || `${resolvedSubject.slug}-topico`;
          const upsertedTopic = await prisma.topic.upsert({
            where: {
              subjectId_slug: {
                subjectId: resolvedSubject.id,
                slug: customTopicSlug,
              },
            },
            create: {
              name: topicInput,
              slug: customTopicSlug,
              description,
              subjectId: resolvedSubject.id,
            },
            update: {},
          });
          resolvedTopicId = upsertedTopic.id;
        }
      }
    }

    if (!resolvedSubject) {
      resolvedSubject =
        (await questionService.resolveSubject(classroom.name)) ||
        (await questionService.resolveSubject(title)) ||
        (await prisma.subject.findFirst({ orderBy: { name: "asc" } }));

      if (resolvedSubject) {
        await questionService.ensureSubjectSynchronized(resolvedSubject.id);
      }
    }

    if (resolvedSubject && !resolvedTopicId) {
      const existingTopics = await prisma.topic.findMany({
        where: { subjectId: resolvedSubject.id },
        orderBy: { createdAt: "asc" },
      });

      if (existingTopics.length > 0) {
        resolvedTopicId = existingTopics[0].id;
      } else {
        const createdTopic = await prisma.topic.create({
          data: {
            name: title,
            slug: slugifyText(title) || `${resolvedSubject.slug}-geral`,
            description,
            subjectId: resolvedSubject.id,
          },
        });
        resolvedTopicId = createdTopic.id;
      }
    }

    return prisma.lesson.create({
      data: {
        title,
        description,
        content,
        type: materialType,
        fileUrl: resolvedFileUrl || null,
        youtubeUrl: resolvedYoutubeUrl || null,
        videos,
        classroomId: classroom.id,
        subjectId: resolvedSubject?.id || null,
        topicId: resolvedTopicId,
      },
      include: {
        classroom: {
          select: { id: true, name: true, code: true, teacherId: true },
        },
        subject: {
          select: { id: true, name: true, slug: true, icon: true },
        },
        topic: {
          select: { id: true, name: true, slug: true },
        },
      },
    });
  }

  /**
   * Alias de compatibilidade para criação de aula/material customizado da turma.
   */
  async createClassroomLesson(
    classroomId: string,
    teacherId: string,
    data: CreateClassroomMaterialPayload,
    validateAccess?: (cId: string, tId: string) => Promise<Classroom>
  ) {
    return this.createLesson(classroomId, teacherId, data, validateAccess);
  }

  /**
   * Alias semântico para criação de material multimídia da turma.
   */
  async createMaterial(
    classroomId: string,
    teacherId: string,
    data: CreateClassroomMaterialPayload,
    validateAccess?: (cId: string, tId: string) => Promise<Classroom>
  ) {
    return this.createLesson(classroomId, teacherId, data, validateAccess);
  }

  /**
   * Lista as aulas customizadas da turma para o professor ou alunos matriculados.
   */
  async listClassroomLessons(
    classroomId: string,
    userId?: string,
    ensureClassroomAccess?: (cId: string, uId?: string) => Promise<unknown>
  ) {
    if (!classroomId?.trim()) {
      throw new AppError("O ID da turma é obrigatório.", 400);
    }

    const cleanId = classroomId.trim();
    if (ensureClassroomAccess) {
      await ensureClassroomAccess(cleanId, userId);
    } else {
      await classroomCoreService.getClassroomById(cleanId, userId);
    }

    return prisma.lesson.findMany({
      where: {
        classroomId: cleanId,
      },
      include: {
        subject: {
          select: { id: true, name: true, slug: true, icon: true },
        },
        topic: {
          select: { id: true, name: true, slug: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }
}

export const classroomMaterialsService = new ClassroomMaterialsService();
