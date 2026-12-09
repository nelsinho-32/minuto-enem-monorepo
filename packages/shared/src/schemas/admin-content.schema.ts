import { z } from "zod";
import { MaterialTypeSchema } from "./lesson.schema";

const slugSchema = z
  .string()
  .trim()
  .min(1, "O slug é obrigatório.")
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use letras minúsculas, números e hífens.");

const sortOrderSchema = z.number().int().min(0).default(0);

export const ContentStatusSchema = z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]);
export type ContentStatus = z.infer<typeof ContentStatusSchema>;

export const SubjectContentFieldsSchema = z.object({
  name: z.string().trim().min(1).max(120),
  slug: slugSchema,
  icon: z.string().trim().min(1).max(60).default("book"),
  sortOrder: sortOrderSchema,
});
export const CreateSubjectContentSchema = SubjectContentFieldsSchema;
export const UpdateSubjectContentSchema =
  SubjectContentFieldsSchema.partial().strict();

export const TopicContentFieldsSchema = z.object({
  name: z.string().trim().min(1).max(160),
  slug: slugSchema,
  description: z.string().trim().max(10000).nullable().default(null),
  sortOrder: sortOrderSchema,
});
export const CreateTopicContentSchema = TopicContentFieldsSchema;
export const UpdateTopicContentSchema = TopicContentFieldsSchema.partial().strict();

export const LessonContentFieldsSchema = z.object({
  title: z.string().trim().min(1).max(200),
  type: MaterialTypeSchema.default("ARTICLE"),
  description: z.string().trim().max(10000).nullable().default(null),
  content: z.string().max(200000).default(""),
  fileUrl: z.string().trim().max(2048).nullable().default(null),
  youtubeUrl: z.string().trim().max(2048).nullable().default(null),
  videos: z.array(z.string().trim().min(1).max(2048)).max(30).default([]),
  references: z.array(z.string().trim().min(1).max(2000)).max(50).default([]),
  sortOrder: sortOrderSchema,
});
export const CreateLessonContentSchema = LessonContentFieldsSchema;
export const UpdateLessonContentSchema = LessonContentFieldsSchema.partial().strict();

export type SubjectContentFields = z.infer<typeof SubjectContentFieldsSchema>;
export type TopicContentFields = z.infer<typeof TopicContentFieldsSchema>;
export type LessonContentFields = z.infer<typeof LessonContentFieldsSchema>;
