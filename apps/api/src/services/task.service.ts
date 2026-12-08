import { type SubmitTaskInput } from "./task/task-submission.service";
import { taskBankService, type TaskFilterQuestionsParams } from "./task/task-bank.service";
import {
  taskCrudService,
  type TaskRequesterInput,
  type CreateTaskPayload,
  type UpdateTaskPayload,
  type TaskCalendarParams,
  type CloneTaskToClassroomParams,
} from "./task/task-crud.service";
import {
  taskSubmissionService,
  type RemindPendingStudentsParams,
} from "./task/task-submission.service";

export {
  CreateTaskInputSchema,
  UpdateTaskInputSchema,
  type CreateTaskInput,
  type UpdateTaskInput,
} from "@minuto-enem/shared";

export type {
  TaskFilterQuestionsParams,
  SubmitTaskInput,
  TaskRequesterInput,
  CreateTaskPayload,
  UpdateTaskPayload,
  TaskCalendarParams,
  CloneTaskToClassroomParams,
  RemindPendingStudentsParams,
};
export type { SubmitTaskAnswerItem } from "./task/task-submission.service";

/**
 * Fachada de tarefas: delega cada caso de uso a um submódulo
 * (banco de questões, CRUD/calendário, submissão/cobrança, redações).
 */
export class TaskService {
  filterQuestionsForSelection(params: TaskFilterQuestionsParams) {
    return taskBankService.filterQuestionsForSelection(params);
  }

  listTasks(classId?: string, userOrUserId?: TaskRequesterInput) {
    return taskCrudService.listTasks(classId, userOrUserId);
  }

  getTaskById(id: string, userOrUserId?: TaskRequesterInput) {
    return taskCrudService.getTaskById(id, userOrUserId);
  }

  createTask(...args: Parameters<typeof taskCrudService.createTask>) {
    return taskCrudService.createTask(...args);
  }

  updateTask(...args: Parameters<typeof taskCrudService.updateTask>) {
    return taskCrudService.updateTask(...args);
  }

  deleteTask(id: string) {
    return taskCrudService.deleteTask(id);
  }

  getTaskCalendar(params: TaskCalendarParams) {
    return taskCrudService.getTaskCalendar(params);
  }

  cloneTaskToClassroom(params: CloneTaskToClassroomParams) {
    return taskCrudService.cloneTaskToClassroom(params);
  }

  submitTask(taskId: string, input: SubmitTaskInput) {
    return taskSubmissionService.submitTask(taskId, input);
  }

  remindPendingStudents(params: RemindPendingStudentsParams) {
    return taskSubmissionService.remindPendingStudents(params);
  }
}

export const taskService = new TaskService();