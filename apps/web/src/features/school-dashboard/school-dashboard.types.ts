import type { SchoolAnnouncementItem } from '@/components/SchoolMuralCard';

export type { SchoolAnnouncementItem };

export type TabType = 'OVERVIEW' | 'CLASSROOMS' | 'TEACHERS' | 'ANNOUNCEMENTS';

export type AnnouncementAudience = 'ALL' | 'TEACHERS_ONLY' | 'CLASSROOM';

export type AnnouncementScheduleMode = 'NOW' | 'TOMORROW' | 'CUSTOM';

export interface SchoolAreaAccuracyStat {
  totalAttempts: number;
  correctCount: number;
  accuracyPercent: number;
}

export interface SchoolInfo {
  id: string;
  name: string;
  code: string;
  slug: string;
  cnpj?: string | null;
  isActive: boolean;
}

export interface SchoolMetrics {
  totalClassrooms: number;
  totalStudents: number;
  activeStudentsWeekly: number;
  weeklyEngagementRate: number;
  generalAccuracyByArea: Record<string, SchoolAreaAccuracyStat>;
}

export interface SchoolClassroomComparison {
  id: string;
  name: string;
  code: string;
  teacherId: string;
  teacherName: string;
  studentsCount: number;
  tasksCount: number;
  materialsCount: number;
  totalSubmissions: number;
  averageAccuracy: number;
  averageScore: number;
  taskCompletionRate: number;
}

export interface SchoolOverviewResponse {
  school: SchoolInfo;
  metrics: SchoolMetrics;
  classroomComparisons: SchoolClassroomComparison[];
}

export interface TeacherItem {
  id: string;
  name: string;
  email: string;
  classroomsCount: number;
  createdAt: string;
}

export interface ReassignStudentItem {
  id: string;
  name: string;
  email: string;
}

export interface TransferClassroomTarget {
  id: string;
  name: string;
  teacherId: string;
  teacherName: string;
}

export interface SchoolWeeklyDigestResponse {
  weeklyExecutiveSummary?: string;
  announcementDraft?: {
    title?: string;
    content?: string;
  };
}

export const SCHEDULE_MODE_OPTIONS: Array<{
  key: AnnouncementScheduleMode;
  label: string;
}> = [
  { key: 'NOW', label: 'Imediato' },
  { key: 'TOMORROW', label: 'Amanhã às 08h' },
  { key: 'CUSTOM', label: 'Data/Hora específica' },
];

export function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (
    typeof err === 'object' &&
    err !== null &&
    'message' in err &&
    typeof (err as { message?: unknown }).message === 'string' &&
    (err as { message: string }).message.trim().length > 0
  ) {
    return (err as { message: string }).message;
  }
  return fallback;
}
