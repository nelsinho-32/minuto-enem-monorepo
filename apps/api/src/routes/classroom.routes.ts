import { Router } from "express";
import { classroomController } from "../controllers/classroom.controller";
import { taskController } from "../controllers/task.controller";
import {
  auth,
  requireClassroomTeacherScope,
} from "../middlewares/auth.middleware";
import {
  requireCapability,
  requireAnyCapability,
} from "../middlewares/authorization.middleware";
import { uploadRateLimiter } from "../middlewares/rate-limit.middleware";
import {
  uploadPdfMiddleware,
  uploadOptionalAudioMiddleware,
} from "../middlewares/upload.middleware";
import { pdfReportService } from "../services/pdf-report.service";
import { schoolOpsService } from "../services/school-ops.service";
import { classroomFeedbackService } from "../services/classroom-feedback.service";

const classroomRoutes = Router();

// Listagem de salas do usuário (professor ou aluno)
classroomRoutes.get("/", auth, (req, res) => classroomController.list(req, res));

// Painel do Professor: Acompanhamento de Listas e Materiais
classroomRoutes.get(
  "/teacher-tracking",
  auth,
  requireCapability("classroom.analytics.read"),
  (req, res) => classroomController.teacherTracking(req, res)
);

// Aprovação da Tarefa de Reforço pelo Professor
classroomRoutes.patch(
  "/tasks/:taskId/approve",
  auth,
  requireCapability("task.manage"),
  (req, res) => classroomController.approveTask(req, res)
);
classroomRoutes.post(
  "/tasks/:taskId/approve",
  auth,
  requireCapability("task.manage"),
  (req, res) => classroomController.approveTask(req, res)
);

// Matrícula de aluno autenticado em uma sala existente (N:N)
classroomRoutes.post("/enroll", auth, (req, res) =>
  classroomController.enroll(req, res)
);

// Desmatrícula do aluno da sala
classroomRoutes.post("/:id/unenroll", auth, (req, res) =>
  classroomController.unenroll(req, res)
);

// Alunos matriculados na sala
classroomRoutes.get("/:id/students", auth, (req, res) =>
  classroomController.listStudents(req, res)
);

// Aulas e Materiais multimídia customizados da sala de aula (Criados por professores para a turma)
classroomRoutes.post(
  "/:id/lessons",
  auth,
  requireCapability("classroom.manage"),
  (req, res) => classroomController.createLesson(req, res)
);
classroomRoutes.get("/:id/lessons", auth, (req, res) =>
  classroomController.listLessons(req, res)
);
classroomRoutes.post(
  "/:id/materials",
  auth,
  requireCapability("classroom.manage"),
  (req, res) => classroomController.createLesson(req, res)
);
classroomRoutes.get("/:id/materials", auth, (req, res) =>
  classroomController.listLessons(req, res)
);

// Upload autenticado de arquivos PDF de materiais didáticos (exclusivo para professor)
classroomRoutes.post(
  "/:id/materials/upload-pdf",
  auth,
  requireCapability("classroom.manage"),
  uploadRateLimiter,
  uploadPdfMiddleware,
  (req, res) => classroomController.uploadPdf(req, res)
);
classroomRoutes.post(
  "/:id/upload-pdf",
  auth,
  requireCapability("classroom.manage"),
  uploadRateLimiter,
  uploadPdfMiddleware,
  (req, res) => classroomController.uploadPdf(req, res)
);

// Análise detalhada da turma (Dashboard do Professor: Top 5 erros, lista de alunos e alunos em risco)
classroomRoutes.get(
  "/:id/analytics",
  auth,
  requireCapability("classroom.analytics.read"),
  requireClassroomTeacherScope,
  (req, res) => classroomController.analytics(req, res)
);

// Tarefas da sala de aula e atribuição pelo professor com data de entrega
classroomRoutes.post(
  "/:id/tasks",
  auth,
  requireCapability("task.create"),
  requireClassroomTeacherScope,
  (req, res) => classroomController.assignTask(req, res)
);
classroomRoutes.get("/:id/tasks", auth, (req, res) =>
  taskController.list(req, res)
);
classroomRoutes.post(
  "/tasks/:taskId/submit",
  auth,
  requireCapability("task.submit"),
  (req, res) => taskController.submit(req, res)
);

// Convite por Link + QR Code para matrícula rápida na turma
classroomRoutes.get(
  "/:id/invite-qr",
  auth,
  requireAnyCapability(["classroom.manage", "invite.student.create"]),
  (req, res) => classroomController.inviteQr(req, res)
);

// Exportação do Relatório Pedagógico da Turma exclusivamente em PDF
classroomRoutes.get(
  "/:id/report-pdf",
  auth,
  requireCapability("classroom.analytics.read"),
  requireClassroomTeacherScope,
  (req, res) => classroomController.exportReportPdf(req, res)
);

// Devolutiva em Áudio ou Comentário por Questão Errada da Turma
classroomRoutes.get("/:id/question-feedback", auth, (req, res) =>
  classroomController.listQuestionFeedback(req, res)
);

classroomRoutes.post(
  "/:id/question-feedback",
  auth,
  requireCapability("task.manage"),
  uploadRateLimiter,
  uploadOptionalAudioMiddleware,
  (req, res) => classroomController.createQuestionFeedback(req, res)
);

// Comparativo de Desempenho Anônimo na Turma (Aluno / Professor)
classroomRoutes.get("/:id/benchmark", auth, (req, res) =>
  classroomController.anonymousBenchmark(req, res)
);

// Mapa de Calor de Dificuldades por Assunto da Turma (Professor / Escola)
classroomRoutes.get(
  "/:id/difficulty-heatmap",
  auth,
  requireCapability("classroom.analytics.read"),
  (req, res) => classroomController.difficultyHeatmap(req, res)
);

// Detalhes da sala por ID ou Código
classroomRoutes.get("/:id", auth, (req, res) =>
  classroomController.getById(req, res)
);

// Criação de sala (exclusivo para TEACHER / SCHOOL / ADMIN)
classroomRoutes.post(
  "/",
  auth,
  requireCapability("classroom.manage"),
  (req, res) => classroomController.create(req, res)
);

// Atualização de sala (exclusivo para TEACHER proprietário)
classroomRoutes.put(
  "/:id",
  auth,
  requireCapability("classroom.manage"),
  (req, res) => classroomController.update(req, res)
);
classroomRoutes.patch(
  "/:id",
  auth,
  requireCapability("classroom.manage"),
  (req, res) => classroomController.update(req, res)
);

// Exclusão de sala (exclusivo para TEACHER proprietário)
classroomRoutes.delete(
  "/:id",
  auth,
  requireCapability("classroom.manage"),
  (req, res) => classroomController.delete(req, res)
);

// Diagnóstico Analítico da Turma e Geração de Tarefa de Reforço baseada em erros reais
classroomRoutes.get(
  "/:id/copilot-analytics",
  auth,
  requireCapability("classroom.analytics.read"),
  (req, res) => classroomController.copilotAnalytics(req, res)
);
classroomRoutes.post(
  "/:id/copilot-analytics",
  auth,
  requireCapability("classroom.analytics.read"),
  (req, res) => classroomController.copilotAnalytics(req, res)
);
classroomRoutes.post(
  "/:id/copilot-reinforce",
  auth,
  requireCapability("task.create"),
  (req, res) => classroomController.copilotAnalytics(req, res)
);

export { classroomRoutes };
