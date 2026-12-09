import { Request, Response } from "express";
import { taskService } from "../services/task.service";
import { AppError } from "../errors/AppError";
import { resolveAuthenticatedUserId } from "../utils/request-identity";

/**
 * Identidade vem exclusivamente do JWT verificado (nunca de body/query).
 */
function extractUserIdFromRequest(req: Request): string | undefined {
  return resolveAuthenticatedUserId(req);
}

export class TaskController {
  /**
   * GET /tasks/questions ou GET /tasks/questions/filter
   * Permite ao professor filtrar questões do banco do ENEM por matéria, ano, assunto ou dificuldade
   * para o modo de Seleção Manual.
   */
  async filterQuestions(req: Request, res: Response): Promise<Response> {
    try {
      const {
        subject,
        subjectId,
        topic,
        topicId,
        year,
        difficulty,
        area,
        search,
        limit,
      } = req.query;

      const questions = await taskService.filterQuestionsForSelection({
        subject: subject as string | undefined,
        subjectId: subjectId as string | undefined,
        topic: topic as string | undefined,
        topicId: topicId as string | undefined,
        year: year as string | undefined,
        difficulty: difficulty as string | undefined,
        area: area as string | undefined,
        search: search as string | undefined,
        limit: limit as string | undefined,
      });

      return res.status(200).json(questions);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * GET /tasks ou GET /tasks/classroom/:classId
   * Listagem de tarefas com escopo estritamente isolado por aluno e turma
   */
  async list(req: Request, res: Response): Promise<Response> {
    try {
      const classId = (req.params.classId ||
        req.params.id ||
        req.query.classId ||
        req.query.classroomId) as string | undefined;
      const user = req.user || extractUserIdFromRequest(req);

      const tasks = await taskService.listTasks(classId, user);
      return res.status(200).json(tasks);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * GET /tasks/:id
   */
  async getById(req: Request, res: Response): Promise<Response> {
    try {
      const user = req.user || extractUserIdFromRequest(req);
      const task = await taskService.getTaskById(
        req.params.id as string,
        user
      );
      return res.status(200).json(task);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /tasks
   * Cria uma nova tarefa suportando Seleção Manual (MANUAL_SELECTION),
   * Sorteio Inteligente por Assunto (RANDOM_BY_TOPIC) e Questão Autoral (CUSTOM_TEACHER_QUESTIONS).
   */
  async create(req: Request, res: Response): Promise<Response> {
    try {
      const classIdFromParams = (req.params.classId || req.params.id) as
        | string
        | undefined;
      const payload = {
        ...req.body,
        ...(classIdFromParams && !req.body?.classId && !req.body?.classroomId
          ? { classroomId: classIdFromParams, classId: classIdFromParams }
          : {}),
      };

      const task = await taskService.createTask(payload);
      return res.status(201).json(task);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /tasks/:taskId/submit
   * Registra a conclusão da tarefa pelo aluno, salva a nota para o painel do professor
   * e dispara a atualização de TRI, Repetição Espaçada (SM-2) e Ofensiva (Streak sem duplicar no dia).
   */
  async submit(req: Request, res: Response): Promise<Response> {
    try {
      const taskId = (req.params.taskId || req.params.id) as string;
      const userId = extractUserIdFromRequest(req);
      if (!userId) {
        throw new AppError("Usuário não autenticado.", 401);
      }
      if (req.user?.role !== "STUDENT") {
        throw new AppError(
          "Apenas estudantes matriculados podem entregar tarefas.",
          403
        );
      }

      const result = await taskService.submitTask(taskId, {
        userId,
        answers: req.body?.answers,
        timeSpentMs: req.body?.timeSpentMs,
      });

      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * PUT / PATCH /tasks/:id
   */
  async update(req: Request, res: Response): Promise<Response> {
    try {
      const task = await taskService.updateTask(
        req.params.id as string,
        req.body
      );
      return res.status(200).json(task);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * DELETE /tasks/:id
   */
  async delete(req: Request, res: Response): Promise<Response> {
    try {
      const result = await taskService.deleteTask(req.params.id as string);
      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * GET /tasks/calendar
   */
  async calendar(req: Request, res: Response): Promise<Response> {
    try {
      const user = req.user;
      if (!user) {
        throw new AppError("Usuário não autenticado.", 401);
      }
      const data = await taskService.getTaskCalendar({
        userId: user.id,
        role: user.role,
        schoolId: req.schoolId || user.schoolId,
        classroomId: typeof req.query?.classroomId === "string" ? req.query.classroomId : undefined,
      });
      return res.status(200).json(data);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /tasks/:taskId/remind-pending
   */
  async remindPending(req: Request, res: Response): Promise<Response> {
    try {
      const user = req.user;
      if (!user) throw new AppError("Usuário não autenticado.", 401);
      const result = await taskService.remindPendingStudents({
        taskId: String(req.params.taskId),
        requesterId: user.id,
        role: user.role,
        schoolId: req.schoolId || user.schoolId,
      });
      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /tasks/:taskId/clone
   */
  async clone(req: Request, res: Response): Promise<Response> {
    try {
      const user = req.user;
      if (!user) throw new AppError("Usuário não autenticado.", 401);
      const cloned = await taskService.cloneTaskToClassroom({
        taskId: String(req.params.taskId),
        targetClassroomId: String(req.body?.targetClassroomId || req.body?.classroomId || ""),
        dueDate: req.body?.dueDate,
        title: req.body?.title,
        requesterId: user.id,
        role: user.role,
        schoolId: req.schoolId || user.schoolId,
      });
      return res.status(201).json(cloned);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  private handleError(error: unknown, res: Response): Response {
    if (error instanceof AppError) {
      return res.status(error.statusCode).json({ error: error.message });
    }

    console.error("[TaskController Error]:", error);
    return res
      .status(500)
      .json({ error: "Erro interno ao gerenciar tarefas da turma." });
  }
}

export const taskController = new TaskController();
