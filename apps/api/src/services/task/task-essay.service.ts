import { prisma } from "../../lib/prisma";

export interface TaskDeliveryStudentRef {
  studentId: string;
}

export interface TaskEssayCalendarRecord {
  id: string;
  status?: string;
  finalScore?: number | null;
}

export class TaskEssayService {
  /**
   * Verifica se uma tarefa em modo `ESSAY` ou mista já foi entregue pelo estudante
   * considerando tanto entregas objetivas (`submissions`) quanto redações (`essaySubmissions`).
   */
  hasStudentDeliveredTask(params: {
    isStudentRole: boolean;
    objectiveSubmissionsCount: number;
    essaySubmissionsCount: number;
  }): boolean {
    return (
      params.isStudentRole &&
      (params.objectiveSubmissionsCount > 0 || params.essaySubmissionsCount > 0)
    );
  }

  /**
   * Consolida o total de entregas da turma somando listas objetivas e redações vinculadas à tarefa.
   */
  countCombinedTaskSubmissions(params: {
    objectiveSubmissionsCount: number;
    essaySubmissionsCount: number;
  }): number {
    return params.objectiveSubmissionsCount + params.essaySubmissionsCount;
  }

  /**
   * Reúne o conjunto de IDs de alunos que já entregaram a atividade (via lista objetiva ou redação).
   */
  collectDeliveredStudentIds(params: {
    objectiveSubmissions: TaskDeliveryStudentRef[];
    essaySubmissions: TaskDeliveryStudentRef[];
  }): Set<string> {
    return new Set<string>([
      ...params.objectiveSubmissions.map((s) => s.studentId),
      ...params.essaySubmissions.map((e) => e.studentId),
    ]);
  }

  /**
   * Lista entregas de redação vinculadas a uma tarefa específica.
   */
  async listEssaySubmissionsByTask(taskId: string) {
    return prisma.essaySubmission.findMany({
      where: { taskId },
      include: {
        student: {
          select: { id: true, name: true, email: true },
        },
      },
      orderBy: { submittedAt: "desc" },
    });
  }
}

export const taskEssayService = new TaskEssayService();
