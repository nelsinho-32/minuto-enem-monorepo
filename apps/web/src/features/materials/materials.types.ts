import { z } from 'zod';

export type MaterialComment = {
  id: string;
  author: string;
  role: 'STUDENT' | 'TEACHER';
  date: string;
  text: string;
};

export type MaterialTypeOption = 'VIDEO' | 'ARTICLE' | 'TIP' | 'PDF';

export type MaterialFilterType = 'ALL' | MaterialTypeOption;

export type MaterialKind = 'video' | 'article' | 'tip' | 'pdf' | 'link';

export type PdfInputMode = 'UPLOAD' | 'LINK';

export type Material = {
  id: string;
  subject: string;
  subjectId?: string;
  topic: string;
  topicId?: string;
  teacher: string;
  type: MaterialKind;
  title: string;
  description: string;
  content?: string;
  color: string;
  folderIcon: string;
  hasRelatedTask?: boolean;
  comments: MaterialComment[];
  youtubeUrl?: string | null;
  fileUrl?: string | null;
  url?: string;
  createdAt?: string;
};

export interface MaterialIconConfig {
  icon: string;
  color: string;
  label: string;
}

export interface ViewingPdfState {
  visible: boolean;
  fileUrl: string;
  title: string;
  description?: string;
}

export interface GroupedMaterialFolder {
  color: string;
  icon: string;
  materials: Material[];
}

export interface RemoteSubject {
  id: string;
  name: string;
  color?: string | null;
  icon?: string | null;
}

export interface RemoteTopic {
  id: string;
  name: string;
}

export interface RemoteClassroomSummary {
  id: string;
  name: string;
  icon?: string | null;
}

export interface RemoteClassroomLesson {
  id: string;
  title: string;
  type?: string | null;
  description?: string | null;
  content?: string | null;
  youtubeUrl?: string | null;
  fileUrl?: string | null;
  subjectId?: string | null;
  subject?: RemoteSubject | null;
  topicId?: string | null;
  topic?: RemoteTopic | null;
  createdAt?: string;
  _roomName?: string;
}

export interface UploadPdfResponse {
  fileUrl: string;
  originalName: string;
  size: number;
}

export interface CreateLessonResponse {
  id?: string;
}

export interface FormatOptionItem {
  id: MaterialTypeOption;
  label: string;
  sub: string;
  icon: string;
  color: string;
}

export const FORMAT_OPTIONS: FormatOptionItem[] = [
  {
    id: 'VIDEO',
    label: 'Vídeo do YouTube',
    sub: 'Player embutido 16:9',
    icon: 'youtube',
    color: '#EF4444',
  },
  {
    id: 'ARTICLE',
    label: 'Artigo / Texto',
    sub: 'Leitura com Markdown',
    icon: 'newspaper',
    color: '#3B82F6',
  },
  {
    id: 'TIP',
    label: 'Macete Rápido',
    sub: 'Dica de ouro / Flash-tip',
    icon: 'lightbulb',
    color: '#F59E0B',
  },
  {
    id: 'PDF',
    label: 'Arquivo PDF / Link',
    sub: 'Apostilas e documentos',
    icon: 'file-pdf',
    color: '#10B981',
  },
];

export interface FormatFilterTabItem {
  id: MaterialFilterType;
  label: string;
  icon: string;
  inactiveColor: string;
}

export const FORMAT_FILTER_TABS: FormatFilterTabItem[] = [
  { id: 'ALL', label: 'Todos', icon: 'layer-group', inactiveColor: '#64748B' },
  { id: 'VIDEO', label: 'Vídeos', icon: 'youtube', inactiveColor: '#EF4444' },
  { id: 'ARTICLE', label: 'Artigos', icon: 'newspaper', inactiveColor: '#3B82F6' },
  { id: 'TIP', label: 'Macetes', icon: 'lightbulb', inactiveColor: '#F59E0B' },
  { id: 'PDF', label: 'PDFs', icon: 'file-pdf', inactiveColor: '#10B981' },
];

/**
 * Regex para validar e extrair o ID de 11 caracteres de URLs do YouTube.
 */
export function extractYouTubeVideoId(url: string): string | null {
  if (!url || typeof url !== 'string') return null;
  const match = url
    .trim()
    .match(
      /(?:youtube\.com\/(?:watch\?.*v=|embed\/|v\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i
    );
  return match ? match[1] : null;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getMaterialIcon(type: string): MaterialIconConfig {
  switch (type.toLowerCase()) {
    case 'pdf':
      return { icon: 'file-pdf', color: '#EF4444', label: 'PDF' };
    case 'video':
      return { icon: 'video', color: '#DC2626', label: 'VÍDEO' };
    case 'article':
      return { icon: 'newspaper', color: '#2563EB', label: 'ARTIGO' };
    case 'tip':
      return { icon: 'lightbulb', color: '#D97706', label: 'MACETE' };
    case 'link':
      return { icon: 'link', color: '#10B981', label: 'LINK' };
    default:
      return { icon: 'file-alt', color: '#64748B', label: 'MATERIAL' };
  }
}

export function mapFormTypeToMaterialKind(type: MaterialTypeOption): MaterialKind {
  switch (type) {
    case 'VIDEO':
      return 'video';
    case 'ARTICLE':
      return 'article';
    case 'TIP':
      return 'tip';
    case 'PDF':
      return 'pdf';
  }
}

export function mapLessonToMaterial(
  les: RemoteClassroomLesson,
  fallbackClassName?: string,
  fallbackUserName?: string
): Material {
  let mappedType: MaterialKind = 'video';
  const rawType = (les.type || '').toUpperCase();
  if (rawType === 'VIDEO') mappedType = 'video';
  else if (rawType === 'ARTICLE') mappedType = 'article';
  else if (rawType === 'TIP') mappedType = 'tip';
  else if (rawType === 'PDF') mappedType = 'pdf';
  else if (rawType === 'EXTERNAL_LINK' || rawType === 'LINK') mappedType = 'link';
  else if (les.youtubeUrl) mappedType = 'video';
  else if (les.fileUrl && /\.pdf/i.test(les.fileUrl)) mappedType = 'pdf';
  else if (les.fileUrl) mappedType = 'link';

  const subjectName =
    les.subject?.name || les._roomName || fallbackClassName || 'Aulas da Turma';
  const color = les.subject?.color || '#3B82F6';

  return {
    id: les.id,
    subject: subjectName,
    subjectId: les.subjectId || les.subject?.id || undefined,
    topic: les.topic?.name || les.title,
    topicId: les.topicId || undefined,
    teacher:
      les._roomName || fallbackClassName || fallbackUserName || 'Professor da Turma',
    type: mappedType,
    title: les.title,
    description: les.description || les.content?.substring(0, 140) || '',
    content: les.content || les.description || undefined,
    color,
    folderIcon: les.subject?.icon || 'chalkboard',
    hasRelatedTask: false,
    youtubeUrl: les.youtubeUrl,
    fileUrl: les.fileUrl,
    url: les.youtubeUrl || les.fileUrl || undefined,
    createdAt: les.createdAt,
    comments: [],
  };
}

export function getErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === 'object' && error !== null) {
    const maybeResponse = (
      error as { response?: { data?: { error?: string } }; message?: string }
    ).response;
    if (typeof maybeResponse?.data?.error === 'string' && maybeResponse.data.error) {
      return maybeResponse.data.error;
    }
    const maybeMessage = (error as { message?: string }).message;
    if (typeof maybeMessage === 'string' && maybeMessage) {
      return maybeMessage;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

/**
 * Schema Zod dinâmico para validação do formulário do professor.
 * Valida campos de acordo com o formato escolhido (VIDEO, ARTICLE, TIP, PDF).
 */
export const createMaterialSchema = z
  .object({
    classroomId: z.string().min(1, 'Selecione uma turma para vincular o material'),
    subjectId: z.string().optional(),
    type: z.enum(['VIDEO', 'ARTICLE', 'TIP', 'PDF']),
    title: z
      .string({ required_error: 'O título do material é obrigatório' })
      .trim()
      .min(3, 'O título deve ter no mínimo 3 caracteres'),
    description: z.string().optional(),
    content: z.string().optional(),
    youtubeUrl: z.string().optional(),
    fileUrl: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'VIDEO') {
      const url = (data.youtubeUrl || '').trim();
      if (!url) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['youtubeUrl'],
          message: 'O link do YouTube é obrigatório para videoaulas',
        });
      } else if (
        !/(?:youtube\.com\/(?:watch\?.*v=|embed\/|v\/|shorts\/)|youtu\.be\/)[a-zA-Z0-9_-]{11}/i.test(
          url
        )
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['youtubeUrl'],
          message:
            'Insira um link válido do YouTube (ex: https://www.youtube.com/watch?v=... ou https://youtu.be/...)',
        });
      }
    } else if (data.type === 'ARTICLE' || data.type === 'TIP') {
      const body = (data.content || data.description || '').trim();
      if (!body || body.length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['content'],
          message:
            data.type === 'TIP'
              ? 'Descreva a dica rápida / macete (mínimo de 5 caracteres)'
              : 'O conteúdo do artigo em texto/Markdown é obrigatório (mínimo de 5 caracteres)',
        });
      }
    } else if (data.type === 'PDF') {
      const url = (data.fileUrl || '').trim();
      if (!url) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['fileUrl'],
          message:
            'Selecione um arquivo PDF para upload ou informe uma URL externa.',
        });
      }
    }
  });

export type CreateMaterialFormData = z.infer<typeof createMaterialSchema>;
