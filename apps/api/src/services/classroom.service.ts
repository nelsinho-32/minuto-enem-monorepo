import {
  CreateClassroomInputSchema,
  EnrollStudentInputSchema,
  CreateClassroomLessonInputSchema,
  type CreateClassroomInput,
  type CreateClassroomLessonInput,
} from "@minuto-enem/shared";
import {
  classroomCoreService,
  type UpdateClassroomData,
} from "./classroom/classroom-core.service";
import {
  classroomMaterialsService,
  isValidYouTubeUrl,
  type CreateClassroomMaterialPayload,
} from "./classroom/classroom-materials.service";
import {
  classroomTrackingService,
  type MissedQuestionSummary,
  type StoredSubmissionAnswerRecord,
} from "./classroom/classroom-tracking.service";
import {
  classroomAssignmentsService,
  type AssignTaskOrTrailPayload,
} from "./classroom/classroom-assignments.service";

export {
  CreateClassroomInputSchema,
  EnrollStudentInputSchema,
  CreateClassroomLessonInputSchema,
  type CreateClassroomInput,
  type CreateClassroomLessonInput,
};

export {
  isValidYouTubeUrl,
  type UpdateClassroomData,
  type CreateClassroomMaterialPayload,
  type MissedQuestionSummary,
  type StoredSubmissionAnswerRecord,
  type AssignTaskOrTrailPayload,
};

/**
 * Fachada unificada de salas de aula (`ClassroomService`), delegando casos de uso
 * aos submódulos especializados em `./classroom/`.
 */
export class ClassroomService {
  async listClassrooms(userId?: string, role?: string) {
    return classroomCoreService.listClassrooms(userId, role);
  }

  async getClassroomById(identifier: string, userId?: string) {
    return classroomCoreService.getClassroomById(identifier, userId);
  }

  async createClassroom(input: CreateClassroomInput) {
    return classroomCoreService.createClassroom(input);
  }

  async updateClassroom(
    id: string,
    data: UpdateClassroomData,
    teacherId?: string
  ) {
    return classroomCoreService.updateClassroom(id, data, teacherId);
  }

  async deleteClassroom(id: string, teacherId?: string) {
    return classroomCoreService.deleteClassroom(id, teacherId);
  }

  async enrollStudent(code: string, studentId: string) {
    return classroomCoreService.enrollStudent(code, studentId);
  }

  async unenrollStudent(classroomId: string, studentId: string) {
    return classroomCoreService.unenrollStudent(classroomId, studentId);
  }

  async listStudents(classroomId: string, teacherId?: string) {
    return classroomCoreService.listStudents(classroomId, teacherId, (id) =>
      this.getClassroomById(id)
    );
  }

  async validateTeacherClassroomAccess(classroomId: string, teacherId: string) {
    return classroomCoreService.validateTeacherClassroomAccess(
      classroomId,
      teacherId
    );
  }

  async createLesson(
    classroomId: string,
    teacherId: string,
    data: CreateClassroomMaterialPayload
  ) {
    return classroomMaterialsService.createLesson(
      classroomId,
      teacherId,
      data,
      (cId, tId) => this.validateTeacherClassroomAccess(cId, tId)
    );
  }

  async createClassroomLesson(
    classroomId: string,
    teacherId: string,
    data: CreateClassroomMaterialPayload
  ) {
    return this.createLesson(classroomId, teacherId, data);
  }

  async createMaterial(
    classroomId: string,
    teacherId: string,
    data: CreateClassroomMaterialPayload
  ) {
    return this.createLesson(classroomId, teacherId, data);
  }

  async listClassroomLessons(classroomId: string, userId?: string) {
    return classroomMaterialsService.listClassroomLessons(
      classroomId,
      userId,
      (cId, uId) => this.getClassroomById(cId, uId)
    );
  }

  async generateCopilotAnalyticsAndTask(
    classroomId: string,
    teacherId?: string
  ) {
    return classroomAssignmentsService.generateCopilotAnalyticsAndTask(
      classroomId,
      teacherId
    );
  }

  async approveTask(taskId: string, teacherId?: string) {
    return classroomAssignmentsService.approveTask(taskId, teacherId);
  }

  async getTeacherTracking(teacherId?: string, classroomId?: string) {
    return classroomTrackingService.getTeacherTracking(teacherId, classroomId);
  }

  async getClassroomAnalytics(classroomId: string) {
    return classroomTrackingService.getClassroomAnalytics(classroomId);
  }

  async assignTaskOrTrail(
    classroomId: string,
    teacherId: string,
    payload: AssignTaskOrTrailPayload
  ) {
    return classroomAssignmentsService.assignTaskOrTrail(
      classroomId,
      teacherId,
      payload
    );
  }
}

export const classroomService = new ClassroomService();
