import { ContentStatus, Prisma } from "@prisma/client";
import {
  CreateLessonContentSchema,
  CreateSubjectContentSchema,
  CreateTopicContentSchema,
  LessonContentFieldsSchema,
  SubjectContentFieldsSchema,
  TopicContentFieldsSchema,
  UpdateLessonContentSchema,
  UpdateSubjectContentSchema,
  UpdateTopicContentSchema,
} from "@minuto-enem/shared";
import { z } from "zod";
import { AppError } from "../errors/AppError";
import { prisma } from "../lib/prisma";

type JsonRecord = Record<string, unknown>;

function readJsonRecord(value: Prisma.JsonValue | null): JsonRecord {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value;
  }
  return {};
}

function parseInput<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  input: unknown
): z.infer<TSchema> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("Os dados do conteúdo são inválidos.", 400, {
      details: parsed.error.flatten(),
    });
  }
  return parsed.data;
}

function ensureNotArchived(status: ContentStatus) {
  if (status === ContentStatus.ARCHIVED) {
    throw new AppError("Conteúdo arquivado não pode ser editado.", 409);
  }
}

async function writeAuditLog(
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  details: Prisma.InputJsonObject
) {
  await prisma.auditLog.create({
    data: {
      actorId,
      actorName: "ADMIN",
      action,
      targetType,
      targetId,
      details,
    },
  });
}

function subjectFields(subject: {
  name: string;
  slug: string;
  icon: string;
  sortOrder: number;
}) {
  return {
    name: subject.name,
    slug: subject.slug,
    icon: subject.icon,
    sortOrder: subject.sortOrder,
  };
}

function topicFields(topic: {
  name: string;
  slug: string;
  description: string | null;
  sortOrder: number;
}) {
  return {
    name: topic.name,
    slug: topic.slug,
    description: topic.description,
    sortOrder: topic.sortOrder,
  };
}

function lessonFields(lesson: {
  title: string;
  type: "VIDEO" | "PDF" | "ARTICLE" | "TIP" | "EXTERNAL_LINK";
  description: string | null;
  content: string;
  fileUrl: string | null;
  youtubeUrl: string | null;
  videos: string[];
  references: string[];
  sortOrder: number;
}) {
  return {
    title: lesson.title,
    type: lesson.type,
    description: lesson.description,
    content: lesson.content,
    fileUrl: lesson.fileUrl,
    youtubeUrl: lesson.youtubeUrl,
    videos: lesson.videos,
    references: lesson.references,
    sortOrder: lesson.sortOrder,
  };
}

export class AdminContentService {
  async listCatalog() {
    return prisma.subject.findMany({
      include: {
        topics: {
          include: {
            lessons: {
              where: { classroomId: null },
              orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
            },
          },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        },
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
  }

  async createSubject(actorId: string, input: unknown) {
    const fields = parseInput(CreateSubjectContentSchema, input);
    const subject = await prisma.subject.create({
      data: { ...fields, contentStatus: ContentStatus.DRAFT },
    });
    await writeAuditLog(actorId, "CONTENT_DRAFT_CREATED", "Subject", subject.id, {
      slug: subject.slug,
    });
    return subject;
  }

  async saveSubjectDraft(actorId: string, subjectId: string, input: unknown) {
    const subject = await prisma.subject.findUnique({ where: { id: subjectId } });
    if (!subject) throw new AppError("Matéria não encontrada.", 404);
    ensureNotArchived(subject.contentStatus);

    const patch = parseInput(UpdateSubjectContentSchema, input);
    if (patch.slug !== undefined && patch.slug !== subject.slug) {
      throw new AppError("O slug da matéria não pode ser alterado após a criação.", 400);
    }
    const fields = parseInput(SubjectContentFieldsSchema, {
      ...subjectFields(subject),
      ...readJsonRecord(subject.draftData),
      ...patch,
    });
    const updated =
      subject.contentStatus === ContentStatus.DRAFT
        ? await prisma.subject.update({
            where: { id: subjectId },
            data: { ...fields, draftData: Prisma.DbNull },
          })
        : await prisma.subject.update({
            where: { id: subjectId },
            data: { draftData: fields },
          });
    await writeAuditLog(actorId, "CONTENT_DRAFT_SAVED", "Subject", subject.id, {
      changedFields: Object.keys(patch),
    });
    return updated;
  }

  async publishSubject(actorId: string, subjectId: string) {
    const subject = await prisma.subject.findUnique({ where: { id: subjectId } });
    if (!subject) throw new AppError("Matéria não encontrada.", 404);
    ensureNotArchived(subject.contentStatus);
    if (
      subject.contentStatus === ContentStatus.PUBLISHED &&
      subject.draftData === null
    ) {
      throw new AppError("Não há rascunho pendente para publicar.", 409);
    }
    const fields = parseInput(SubjectContentFieldsSchema, {
      ...subjectFields(subject),
      ...readJsonRecord(subject.draftData),
    });
    const published = await prisma.subject.update({
      where: { id: subjectId },
      data: {
        ...fields,
        contentStatus: ContentStatus.PUBLISHED,
        draftData: Prisma.DbNull,
        publishedAt: new Date(),
      },
    });
    await writeAuditLog(actorId, "CONTENT_PUBLISHED", "Subject", subject.id, {});
    return published;
  }

  async archiveSubject(actorId: string, subjectId: string) {
    const subject = await prisma.subject.findUnique({ where: { id: subjectId } });
    if (!subject) throw new AppError("Matéria não encontrada.", 404);
    const archived = await prisma.subject.update({
      where: { id: subjectId },
      data: { contentStatus: ContentStatus.ARCHIVED, draftData: Prisma.DbNull },
    });
    await writeAuditLog(actorId, "CONTENT_ARCHIVED", "Subject", subject.id, {});
    return archived;
  }

  async createTopic(actorId: string, subjectId: string, input: unknown) {
    const subject = await prisma.subject.findUnique({ where: { id: subjectId } });
    if (!subject || subject.contentStatus === ContentStatus.ARCHIVED) {
      throw new AppError("Matéria não encontrada ou arquivada.", 404);
    }
    const fields = parseInput(CreateTopicContentSchema, input);
    const topic = await prisma.topic.create({
      data: {
        ...fields,
        subjectId,
        contentStatus: ContentStatus.DRAFT,
      },
    });
    await writeAuditLog(actorId, "CONTENT_DRAFT_CREATED", "Topic", topic.id, {
      subjectId,
      slug: topic.slug,
    });
    return topic;
  }

  async saveTopicDraft(actorId: string, topicId: string, input: unknown) {
    const topic = await prisma.topic.findUnique({ where: { id: topicId } });
    if (!topic) throw new AppError("Assunto não encontrado.", 404);
    ensureNotArchived(topic.contentStatus);

    const patch = parseInput(UpdateTopicContentSchema, input);
    if (patch.slug !== undefined && patch.slug !== topic.slug) {
      throw new AppError("O slug do assunto não pode ser alterado após a criação.", 400);
    }
    const fields = parseInput(TopicContentFieldsSchema, {
      ...topicFields(topic),
      ...readJsonRecord(topic.draftData),
      ...patch,
    });
    const updated =
      topic.contentStatus === ContentStatus.DRAFT
        ? await prisma.topic.update({
            where: { id: topicId },
            data: { ...fields, draftData: Prisma.DbNull },
          })
        : await prisma.topic.update({
            where: { id: topicId },
            data: { draftData: fields },
          });
    await writeAuditLog(actorId, "CONTENT_DRAFT_SAVED", "Topic", topic.id, {
      changedFields: Object.keys(patch),
    });
    return updated;
  }

  async publishTopic(actorId: string, topicId: string) {
    const topic = await prisma.topic.findUnique({
      where: { id: topicId },
      include: { subject: { select: { contentStatus: true } } },
    });
    if (!topic) throw new AppError("Assunto não encontrado.", 404);
    ensureNotArchived(topic.contentStatus);
    if (topic.subject.contentStatus !== ContentStatus.PUBLISHED) {
      throw new AppError("Publique a matéria antes de publicar o assunto.", 409);
    }
    if (
      topic.contentStatus === ContentStatus.PUBLISHED &&
      topic.draftData === null
    ) {
      throw new AppError("Não há rascunho pendente para publicar.", 409);
    }
    const fields = parseInput(TopicContentFieldsSchema, {
      ...topicFields(topic),
      ...readJsonRecord(topic.draftData),
    });
    const published = await prisma.topic.update({
      where: { id: topicId },
      data: {
        ...fields,
        contentStatus: ContentStatus.PUBLISHED,
        draftData: Prisma.DbNull,
        publishedAt: new Date(),
      },
    });
    await writeAuditLog(actorId, "CONTENT_PUBLISHED", "Topic", topic.id, {});
    return published;
  }

  async archiveTopic(actorId: string, topicId: string) {
    const topic = await prisma.topic.findUnique({ where: { id: topicId } });
    if (!topic) throw new AppError("Assunto não encontrado.", 404);
    const archived = await prisma.topic.update({
      where: { id: topicId },
      data: { contentStatus: ContentStatus.ARCHIVED, draftData: Prisma.DbNull },
    });
    await writeAuditLog(actorId, "CONTENT_ARCHIVED", "Topic", topic.id, {});
    return archived;
  }

  async createLesson(actorId: string, topicId: string, input: unknown) {
    const topic = await prisma.topic.findUnique({
      where: { id: topicId },
      select: { id: true, subjectId: true, contentStatus: true },
    });
    if (!topic || topic.contentStatus === ContentStatus.ARCHIVED) {
      throw new AppError("Assunto não encontrado ou arquivado.", 404);
    }
    const fields = parseInput(CreateLessonContentSchema, input);
    const lesson = await prisma.lesson.create({
      data: {
        ...fields,
        subjectId: topic.subjectId,
        topicId,
        classroomId: null,
        contentStatus: ContentStatus.DRAFT,
      },
    });
    await writeAuditLog(actorId, "CONTENT_DRAFT_CREATED", "Lesson", lesson.id, {
      topicId,
      title: lesson.title,
    });
    return lesson;
  }

  async saveLessonDraft(actorId: string, lessonId: string, input: unknown) {
    const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
    if (!lesson || lesson.classroomId !== null) {
      throw new AppError("Material do catálogo não encontrado.", 404);
    }
    ensureNotArchived(lesson.contentStatus);

    const patch = parseInput(UpdateLessonContentSchema, input);
    const fields = parseInput(LessonContentFieldsSchema, {
      ...lessonFields(lesson),
      ...readJsonRecord(lesson.draftData),
      ...patch,
    });
    const updated =
      lesson.contentStatus === ContentStatus.DRAFT
        ? await prisma.lesson.update({
            where: { id: lessonId },
            data: { ...fields, draftData: Prisma.DbNull },
          })
        : await prisma.lesson.update({
            where: { id: lessonId },
            data: { draftData: fields },
          });
    await writeAuditLog(actorId, "CONTENT_DRAFT_SAVED", "Lesson", lesson.id, {
      changedFields: Object.keys(patch),
    });
    return updated;
  }

  async publishLesson(actorId: string, lessonId: string) {
    const lesson = await prisma.lesson.findUnique({
      where: { id: lessonId },
      include: {
        subject: { select: { contentStatus: true } },
        topic: { select: { contentStatus: true } },
      },
    });
    if (!lesson || lesson.classroomId !== null) {
      throw new AppError("Material do catálogo não encontrado.", 404);
    }
    ensureNotArchived(lesson.contentStatus);
    if (
      lesson.subject?.contentStatus !== ContentStatus.PUBLISHED ||
      lesson.topic?.contentStatus !== ContentStatus.PUBLISHED
    ) {
      throw new AppError("Publique a matéria e o assunto antes da aula.", 409);
    }
    if (
      lesson.contentStatus === ContentStatus.PUBLISHED &&
      lesson.draftData === null
    ) {
      throw new AppError("Não há rascunho pendente para publicar.", 409);
    }
    const fields = parseInput(LessonContentFieldsSchema, {
      ...lessonFields(lesson),
      ...readJsonRecord(lesson.draftData),
    });
    if (!fields.content.trim()) {
      throw new AppError("Adicione o conteúdo da aula antes de publicar.", 400);
    }
    if (fields.type === "PDF" && !fields.fileUrl) {
      throw new AppError("Informe o link do PDF antes de publicar.", 400);
    }
    const published = await prisma.lesson.update({
      where: { id: lessonId },
      data: {
        ...fields,
        contentStatus: ContentStatus.PUBLISHED,
        draftData: Prisma.DbNull,
        publishedAt: new Date(),
      },
    });
    await writeAuditLog(actorId, "CONTENT_PUBLISHED", "Lesson", lesson.id, {});
    return published;
  }

  async archiveLesson(actorId: string, lessonId: string) {
    const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });
    if (!lesson || lesson.classroomId !== null) {
      throw new AppError("Material do catálogo não encontrado.", 404);
    }
    const archived = await prisma.lesson.update({
      where: { id: lessonId },
      data: { contentStatus: ContentStatus.ARCHIVED, draftData: Prisma.DbNull },
    });
    await writeAuditLog(actorId, "CONTENT_ARCHIVED", "Lesson", lesson.id, {});
    return archived;
  }
}

export const adminContentService = new AdminContentService();
