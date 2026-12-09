import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { Role } from "@prisma/client";
import { app } from "../server";
import { prisma } from "../lib/prisma";
import { authService } from "../services/auth.service";
import { realtimeNotificationService } from "../services/realtime-notification.service";
import { announcementService } from "../services/announcement.service";

const RUN_SUFFIX = `e2e_${Date.now()}`;

let schoolId = "";
let classroomId = "";
let classroomCode = "";
let schoolUserId = "";
let teacherUserId = "";
let studentUserId = "";
let importedEmail = `importado_${RUN_SUFFIX}@escola.test`;
let schoolToken = "";
let teacherToken = "";
let studentToken = "";

let customQuestionId = "";
let templateId = "";
let institutionalExamId = "";

describe("Integração E2E com PostgreSQL — Rotas Críticas do Minuto ENEM", () => {
  beforeAll(async () => {
    await prisma.$queryRaw`SELECT 1`;

    const passwordHash = await bcrypt.hash("SenhaForte123!", 8);

    const school = await prisma.school.create({
      data: {
        name: `Escola E2E ${RUN_SUFFIX}`,
        code: `ESC-${RUN_SUFFIX}`.slice(0, 24).toUpperCase(),
        slug: `escola-${RUN_SUFFIX}`,
        isActive: true,
      },
    });
    schoolId = school.id;

    const [schoolUser, teacherUser, studentUser] = await Promise.all([
      prisma.user.create({
        data: {
          name: "Direção E2E",
          email: `dir_${RUN_SUFFIX}@escola.test`,
          password: passwordHash,
          role: Role.SCHOOL,
          schoolId,
        },
      }),
      prisma.user.create({
        data: {
          name: "Prof. E2E",
          email: `prof_${RUN_SUFFIX}@escola.test`,
          password: passwordHash,
          role: Role.TEACHER,
          schoolId,
        },
      }),
      prisma.user.create({
        data: {
          name: "Aluno E2E",
          email: `aluno_${RUN_SUFFIX}@escola.test`,
          password: passwordHash,
          role: Role.STUDENT,
          schoolId,
          xp: 100,
          currentStreak: 0,
          longestStreak: 5,
        },
      }),
    ]);

    schoolUserId = schoolUser.id;
    teacherUserId = teacherUser.id;
    studentUserId = studentUser.id;

    classroomCode = `TURMA${Date.now().toString().slice(-5)}`;
    const room = await prisma.classroom.create({
      data: {
        name: "3º Ano E2E",
        code: classroomCode,
        schoolId,
        teacherId: teacherUserId,
        students: { connect: [{ id: studentUserId }] },
      },
    });
    classroomId = room.id;

    schoolToken = authService.generateTokens(
      schoolUser.id,
      schoolUser.email,
      Role.SCHOOL,
      schoolId
    ).accessToken;
    teacherToken = authService.generateTokens(
      teacherUser.id,
      teacherUser.email,
      Role.TEACHER,
      schoolId
    ).accessToken;
    studentToken = authService.generateTokens(
      studentUser.id,
      studentUser.email,
      Role.STUDENT,
      schoolId
    ).accessToken;
  });

  afterAll(async () => {
    // Limpa todos os dados criados durante o teste E2E
    if (institutionalExamId) {
      await prisma.institutionalExam.deleteMany({ where: { id: institutionalExamId } });
    }
    if (templateId) {
      await prisma.taskTemplate.deleteMany({ where: { id: templateId } });
    }
    if (customQuestionId) {
      await prisma.question.deleteMany({ where: { id: customQuestionId } });
    }
    if (classroomId) {
      await prisma.task.deleteMany({ where: { classroomId } });
      await prisma.classroom.deleteMany({ where: { id: classroomId } });
    }
    if (schoolId) {
      await prisma.auditLog.deleteMany({ where: { schoolId } });
      await prisma.announcement.deleteMany({ where: { schoolId } });
      await prisma.task.deleteMany({ where: { classroom: { schoolId } } });
      await prisma.classroom.deleteMany({ where: { schoolId } });
    }
    await prisma.sisuCutoffOverride.deleteMany({
      where: { institution: "USP", courseSlug: "medicina", modality: "L1" },
    });
    await prisma.user.deleteMany({
      where: {
        email: {
          in: [
            `dir_${RUN_SUFFIX}@escola.test`,
            `prof_${RUN_SUFFIX}@escola.test`,
            `prof2_${RUN_SUFFIX}@escola.test`,
            `admin_${RUN_SUFFIX}@escola.test`,
            `aluno_${RUN_SUFFIX}@escola.test`,
            importedEmail,
          ],
        },
      },
    });
    if (schoolId) {
      await prisma.school.deleteMany({ where: { id: schoolId } });
    }
  });

  it("GET /api/health responde 200 OK com métricas de infraestrutura", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.database).toBe("ok");
    expect(res.body.websocketAuth).toBe(true);
  });

  it("Isolamento de acesso: bloqueia 401 sem token e 403 quando STUDENT tenta rotas restritas", async () => {
    const noAuth = await request(app).get("/api/notifications");
    expect(noAuth.status).toBe(401);

    const studentPdf = await request(app)
      .get(`/api/classrooms/${classroomId}/report-pdf`)
      .set("Authorization", `Bearer ${studentToken}`);
    expect(studentPdf.status).toBe(403);

    const studentDropout = await request(app)
      .get("/api/schools/me/dropout-alerts")
      .set("Authorization", `Bearer ${studentToken}`);
    expect(studentDropout.status).toBe(403);

    const studentCustomQ = await request(app)
      .post("/api/teacher-bank/questions")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ text: "Bloqueado" });
    expect(studentCustomQ.status).toBe(403);
  });

  it("Persiste Push Token e Histórico de Notificações no PostgreSQL com leitura", async () => {
    const pushRes = await request(app)
      .post("/api/notifications/push-token")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ token: `ExponentPushToken[e2e-${RUN_SUFFIX}]`, platform: "android" });
    expect(pushRes.status).toBe(200);
    expect(pushRes.body.registered).toBe(true);

    const savedNotif = await realtimeNotificationService.notifyUser(studentUserId, {
      type: "ESSAY_GRADED",
      title: "Redação E2E corrigida: 920/1000",
      body: "Excelente desempenho nas 5 competências!",
      route: `/classes/${classroomId}`,
    });

    const listRes = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${studentToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.unreadCount).toBeGreaterThanOrEqual(1);
    expect(listRes.body.items.some((n: any) => n.id === savedNotif.id)).toBe(true);

    const readRes = await request(app)
      .patch(`/api/notifications/${savedNotif.id}/read`)
      .set("Authorization", `Bearer ${studentToken}`);
    expect(readRes.status).toBe(200);
    expect(readRes.body.updated).toBe(true);
  });

  it("Cronograma Semanal Adaptativo gera agenda da semana e marca conclusão com +20 XP", async () => {
    const genRes = await request(app)
      .post("/api/study-plan/generate")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ dailyMinutes: 90, targetCourse: "Medicina" });
    expect(genRes.status).toBe(200);
    expect(Array.isArray(genRes.body.items)).toBe(true);
    expect(genRes.body.items.length).toBeGreaterThanOrEqual(10);

    const firstItemId = genRes.body.items[0].id;
    const toggleRes = await request(app)
      .patch(`/api/study-plan/${firstItemId}/toggle`)
      .set("Authorization", `Bearer ${studentToken}`);
    expect(toggleRes.status).toBe(200);
    expect(toggleRes.body.item.completed).toBe(true);
    expect(toggleRes.body.xpAwarded).toBe(20);
  });

  it("Banco do Professor: cria questão autoral, salva modelo de lista e aplica na turma", async () => {
    const qRes = await request(app)
      .post("/api/teacher-bank/questions")
      .set("Authorization", `Bearer ${teacherToken}`)
      .send({
        area: "Matemática",
        subject: "Matemática",
        topic: "Funções",
        difficulty: "MEDIUM",
        text: "Uma função afim f(x) = 3x + 5 assume qual valor quando x = 4?",
        options: ["12", "15", "17", "19", "21"],
        correctAnswer: 2,
        explanation: "f(4) = 3(4) + 5 = 17.",
      });
    expect(qRes.status).toBe(201);
    expect(qRes.body.isCustom).toBe(true);
    customQuestionId = qRes.body.id;

    const tplRes = await request(app)
      .post("/api/teacher-bank/templates")
      .set("Authorization", `Bearer ${teacherToken}`)
      .send({
        title: "Lista Modelo E2E — Funções",
        topic: "Funções do 1º Grau",
        questionIds: [customQuestionId],
      });
    expect(tplRes.status).toBe(201);
    templateId = tplRes.body.id;

    const applyRes = await request(app)
      .post(`/api/teacher-bank/templates/${templateId}/apply`)
      .set("Authorization", `Bearer ${teacherToken}`)
      .send({ classroomIds: [classroomId] });
    expect(applyRes.status).toBe(201);
    expect(applyRes.body.appliedCount).toBe(1);
  });

  it("Simulado Institucional Unificado: agenda, aluno responde e escola exporta PDF comparativo", async () => {
    const now = Date.now();
    const createRes = await request(app)
      .post("/api/institutional-exams")
      .set("Authorization", `Bearer ${schoolToken}`)
      .send({
        title: `Simulado Geral E2E ${RUN_SUFFIX}`,
        durationMinutes: 60,
        startsAt: new Date(now - 60_000).toISOString(),
        endsAt: new Date(now + 86_400_000).toISOString(),
        classroomIds: [classroomId],
        questionIds: customQuestionId ? [customQuestionId] : undefined,
        autoQuestionCount: 5,
      });
    expect(createRes.status).toBe(201);
    institutionalExamId = createRes.body.id;

    const submitRes = await request(app)
      .post(`/api/institutional-exams/${institutionalExamId}/submit`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        answers: customQuestionId ? { [customQuestionId]: 2 } : {},
      });
    expect(submitRes.status).toBe(201);
    expect(submitRes.body.attempt.triScore).toBeGreaterThanOrEqual(300);

    const pdfRes = await request(app)
      .get(`/api/institutional-exams/${institutionalExamId}/report-pdf`)
      .set("Authorization", `Bearer ${schoolToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers["content-type"]).toContain("application/pdf");
    expect((pdfRes.body as Buffer).subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });

  it("Escola: Importação em massa, QR Code de convite e Alertas Preventivos de Evasão", async () => {
    const importRes = await request(app)
      .post("/api/schools/me/import-users")
      .set("Authorization", `Bearer ${schoolToken}`)
      .send({
        rawText: `Estudante Importado, ${importedEmail}, STUDENT, ${classroomCode}`,
      });
    expect(importRes.status).toBe(201);
    expect(importRes.body.createdCount).toBe(1);

    const qrRes = await request(app)
      .get(`/api/classrooms/${classroomId}/invite-qr`)
      .set("Authorization", `Bearer ${teacherToken}`);
    expect(qrRes.status).toBe(200);
    expect(qrRes.body.code).toBe(classroomCode);
    expect(qrRes.body.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);

    const alertsRes = await request(app)
      .get("/api/schools/me/dropout-alerts")
      .set("Authorization", `Bearer ${schoolToken}`);
    expect(alertsRes.status).toBe(200);
    expect(alertsRes.body.totalAlerts).toBeGreaterThanOrEqual(1);

    const nudgeRes = await request(app)
      .post("/api/schools/me/dropout-alerts/nudge")
      .set("Authorization", `Bearer ${schoolToken}`)
      .send({ studentIds: [studentUserId] });
    expect(nudgeRes.status).toBe(200);
    expect(nudgeRes.body.notifiedCount).toBe(1);
  });

  it("Agenda unificada, Devolutiva por questão, Permissões/Transferência, Comunicados agendados e Catálogo SISU", async () => {
    // 1. Agenda / Calendário Unificado de Entregas
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    const createdTaskRes = await request(app)
      .post(`/api/classrooms/${classroomId}/tasks`)
      .set("Authorization", `Bearer ${teacherToken}`)
      .send({
        title: "Lista Agenda E2E",
        topic: "Funções",
        total: 1,
        dueDate: tomorrow,
        questionIds: [customQuestionId],
      });
    expect(createdTaskRes.status).toBe(201);

    const calStudentRes = await request(app)
      .get("/api/tasks/calendar")
      .set("Authorization", `Bearer ${studentToken}`);
    expect(calStudentRes.status).toBe(200);
    expect(calStudentRes.body.items.some((t: any) => t.title === "Lista Agenda E2E")).toBe(true);

    // 2. Devolutiva comentada e em áudio por questão errada
    const fbCreateRes = await request(app)
      .post(`/api/classrooms/${classroomId}/question-feedback`)
      .set("Authorization", `Bearer ${teacherToken}`)
      .send({
        questionId: customQuestionId,
        commentText: "Atenção ao enunciado desta questão de Matemática!",
        audioUrl: "data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibQ==",
      });
    expect(fbCreateRes.status).toBe(201);

    const fbListRes = await request(app)
      .get(`/api/classrooms/${classroomId}/question-feedback`)
      .set("Authorization", `Bearer ${studentToken}`);
    expect(fbListRes.status).toBe(200);
    expect(fbListRes.body.feedbacks.length).toBeGreaterThanOrEqual(1);
    expect(fbListRes.body.feedbacks[0].commentText).toContain("Atenção ao enunciado");

    // 3. Agendamento e Segmentação de Comunicados por Turma
    const immediateClassroomAnn = await request(app)
      .post("/api/schools/me/announcements")
      .set("Authorization", `Bearer ${schoolToken}`)
      .send({
        title: "Aviso Turma Específica E2E",
        content: "Recado somente para esta turma.",
        targetAudience: "CLASSROOM",
        classroomId,
      });
    expect(immediateClassroomAnn.status).toBe(201);

    const futureDate = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const scheduledAnn = await request(app)
      .post("/api/schools/me/announcements")
      .set("Authorization", `Bearer ${schoolToken}`)
      .send({
        title: "Comunicado Futuro Agendado",
        content: "Só deve aparecer na semana que vem.",
        targetAudience: "ALL",
        scheduledFor: futureDate,
      });
    expect(scheduledAnn.status).toBe(201);

    const studentAnnList = await request(app)
      .get("/api/announcements")
      .set("Authorization", `Bearer ${studentToken}`);
    expect(studentAnnList.status).toBe(200);
    const titles = (studentAnnList.body || []).map((a: any) => a.title);
    expect(titles).toContain("Aviso Turma Específica E2E");
    expect(titles).not.toContain("Comunicado Futuro Agendado");

    // 4. Gestão de Permissões (desativar e reativar usuário) + Transferência de Turma
    const usersRes = await request(app)
      .get("/api/schools/me/users")
      .set("Authorization", `Bearer ${schoolToken}`);
    expect(usersRes.status).toBe(200);
    expect(usersRes.body.some((u: any) => u.id === studentUserId)).toBe(true);

    const disableRes = await request(app)
      .patch(`/api/schools/me/users/${studentUserId}/status`)
      .set("Authorization", `Bearer ${schoolToken}`)
      .send({ isActive: false });
    expect(disableRes.status).toBe(200);
    expect(disableRes.body.isActive).toBe(false);

    const blockedLogin = await request(app)
      .post("/api/auth/login")
      .send({
        email: `aluno_${RUN_SUFFIX}@escola.test`,
        password: "SenhaForte123!",
      });
    expect(blockedLogin.status).toBe(403);

    await request(app)
      .patch(`/api/schools/me/users/${studentUserId}/status`)
      .set("Authorization", `Bearer ${schoolToken}`)
      .send({ isActive: true });

    // Como a desativação revoga permanentemente as sessões anteriores (tokenVersion),
    // o aluno reativado obtém um novo Access Token ao autenticar novamente.
    const studentReloginRes = await request(app)
      .post("/api/auth/login")
      .send({
        email: `aluno_${RUN_SUFFIX}@escola.test`,
        password: "SenhaForte123!",
      });
    expect(studentReloginRes.status).toBe(200);
    studentToken = studentReloginRes.body.accessToken;

    const passwordHash2 = await bcrypt.hash("SenhaForte123!", 8);
    const secondTeacher = await prisma.user.create({
      data: {
        name: "Professor Substituto E2E",
        email: `prof2_${RUN_SUFFIX}@escola.test`,
        password: passwordHash2,
        role: Role.TEACHER,
        schoolId,
      },
    });
    const transferRes = await request(app)
      .patch(`/api/schools/me/classrooms/${classroomId}/transfer`)
      .set("Authorization", `Bearer ${schoolToken}`)
      .send({ newTeacherId: secondTeacher.id });
    expect(transferRes.status).toBe(200);
    expect(transferRes.body.teacherId).toBe(secondTeacher.id);

    // 5. Catálogo Relacional SISU & Metas do Aluno
    const sisuRes = await request(app).get("/api/sisu/courses?q=Medicina&institution=USP");
    expect(sisuRes.status, JSON.stringify(sisuRes.body)).toBe(200);
    expect(sisuRes.body.items).toHaveLength(0);

    const goalsRes = await request(app)
      .patch("/api/auth/goals")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        targetCourse: "Medicina",
        targetInstitution: "USP",
        targetModality: "L1",
        targetScore: 798,
      });
    expect(goalsRes.status).toBe(200);
    expect(goalsRes.body.targetInstitution).toBe("USP");
    expect(goalsRes.body.targetModality).toBe("L1");
    expect(goalsRes.body.targetScore).toBe(798);
  });

  it("Recursos avançados por role: Storage de áudio, Caderno de Erros, Rubricas, Remanejamento, Auditoria, PDF Executivo, Worker e Admin", async () => {
    // 1. Áudio em Storage (não base64) + Caderno de Erros com devolutiva
    const storedFeedbacks = await prisma.questionFeedback.findMany({
      where: { classroomId },
    });
    expect(storedFeedbacks.some((f) => f.audioUrl?.startsWith("/uploads/feedback-audio/"))).toBe(true);

    await prisma.questionAttempt.create({
      data: {
        userId: studentUserId,
        questionId: customQuestionId,
        selectedAnswer: 0,
        isCorrect: false,
      },
    });
    const notebookRes = await request(app)
      .get("/api/questions/error-notebook")
      .set("Authorization", `Bearer ${studentToken}`);
    expect(notebookRes.status).toBe(200);
    expect(notebookRes.body.items[0]?.teacherFeedbacks?.length).toBeGreaterThanOrEqual(1);

    // 2. Curva Histórica TRI + Cotas SISU
    const triRes = await request(app)
      .post("/api/auth/tri-history")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ score: 745, label: "Simulado Express E2E", accuracyPercent: 80 });
    expect(triRes.status).toBe(201);
    expect(triRes.body.triHistory.length).toBeGreaterThanOrEqual(1);

    const sisuQuotaRes = await request(app).get("/api/sisu/courses?q=Medicina&institution=USP&modality=L1");
    expect(sisuQuotaRes.status, JSON.stringify(sisuQuotaRes.body)).toBe(200);
    expect(sisuQuotaRes.body.items).toHaveLength(0);

    // 3. Rubricas de Redação + Lembrete de Pendências na Agenda
    const rubricRes = await request(app)
      .post("/api/essays/rubrics")
      .set("Authorization", `Bearer ${teacherToken}`)
      .send({ competency: 5, title: "Detalhar agente", content: "[C5] Detalhe o agente social." });
    expect(rubricRes.status).toBe(201);

    const rubricListRes = await request(app)
      .get("/api/essays/rubrics")
      .set("Authorization", `Bearer ${teacherToken}`);
    expect(rubricListRes.status).toBe(200);
    expect(rubricListRes.body.length).toBeGreaterThanOrEqual(1);

    const taskForRemind = await prisma.task.findFirst({ where: { classroomId } });
    expect(taskForRemind).toBeTruthy();
    const remindRes = await request(app)
      .post(`/api/tasks/${taskForRemind!.id}/remind-pending`)
      .set("Authorization", `Bearer ${schoolToken}`);
    expect(remindRes.status).toBe(200);
    expect(remindRes.body.notifiedCount).toBeGreaterThanOrEqual(1);

    // 4. Worker de Comunicados Agendados
    const dueScheduled = await prisma.announcement.create({
      data: {
        schoolId,
        title: "Comunicado Agendado Vencido E2E",
        content: "Deve ser disparado pelo worker.",
        targetAudience: "ALL",
        scheduledFor: new Date(Date.now() - 5_000),
        notificationSentAt: null,
      },
    });
    const workerResult = await announcementService.dispatchDueScheduledAnnouncements();
    expect(workerResult.dispatched).toBeGreaterThanOrEqual(1);
    const updatedAnn = await prisma.announcement.findUnique({ where: { id: dueScheduled.id } });
    expect(updatedAnn?.notificationSentAt).not.toBeNull();

    // 5. Escola: Remanejamento em lote de alunos, Log de Auditoria e Boletim Executivo PDF
    const secondRoom = await prisma.classroom.create({
      data: {
        name: "Turma Destino E2E",
        code: `DEST-${RUN_SUFFIX}`.slice(0, 18).toUpperCase(),
        schoolId,
        teacherId: teacherUserId,
      },
    });

    const reassignRes = await request(app)
      .post("/api/schools/me/classrooms/transfer-students")
      .set("Authorization", `Bearer ${schoolToken}`)
      .send({
        fromClassroomId: classroomId,
        toClassroomId: secondRoom.id,
        studentIds: [studentUserId],
      });
    expect(reassignRes.status).toBe(200);
    expect(reassignRes.body.movedCount).toBe(1);

    const auditRes = await request(app)
      .get("/api/schools/me/audit-logs")
      .set("Authorization", `Bearer ${schoolToken}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.some((l: any) => l.action === "STUDENTS_BATCH_REASSIGNED")).toBe(true);

    const execPdfRes = await request(app)
      .get("/api/schools/me/executive-report-pdf")
      .set("Authorization", `Bearer ${schoolToken}`);
    expect(execPdfRes.status).toBe(200);
    expect(execPdfRes.headers["content-type"]).toContain("application/pdf");

    // 6. Admin: Saúde das Questões, Recalibração, Override Dinâmico SISU e Monitoramento de Tenants
    const adminPass = await bcrypt.hash("SenhaForte123!", 8);
    const adminUser = await prisma.user.create({
      data: {
        name: "Admin E2E",
        email: `admin_${RUN_SUFFIX}@escola.test`,
        password: adminPass,
        role: Role.ADMIN,
      },
    });
    const adminToken = authService.generateTokens(adminUser.id, adminUser.email, Role.ADMIN, null).accessToken;

    const healthRes = await request(app)
      .get("/api/admin/questions/health")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(healthRes.status).toBe(200);
    expect(typeof healthRes.body.totalQuestions).toBe("number");

    const recalRes = await request(app).post("/api/admin/questions/recalibrate").set("Authorization", `Bearer ${adminToken}`);
    expect(recalRes.status).toBe(200);

    const overrideRes = await request(app)
      .put("/api/admin/sisu/overrides")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        institution: "USP",
        courseSlug: "medicina",
        modality: "L1",
        cutoffScore: 791,
        referenceEdition: "SISU 2026 Teste",
        sourceUrl: "https://sisu.mec.gov.br/",
      });
    expect(overrideRes.status).toBe(200);

    const sisuAfterOverride = await request(app).get("/api/sisu/courses?q=Medicina&institution=USP&modality=L1");
    expect(sisuAfterOverride.status).toBe(200);
    expect(sisuAfterOverride.body.items[0]).toMatchObject({ cutoffScore: 791, sourceUrl: "https://sisu.mec.gov.br/" });

    const tenantsRes = await request(app)
      .get("/api/admin/tenants/overview")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(tenantsRes.status).toBe(200);
    expect(tenantsRes.body.summary.schoolsTotal).toBeGreaterThanOrEqual(1);

    // 7. Metas Diárias/Semanais Personalizadas + Relatório de Tempo e Rendimento por Hora
    const focusRes = await request(app)
      .post("/api/study-plan/focus-session")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ subject: "Matemática", mode: "FOCUS_25", durationMinutes: 25 });
    expect(focusRes.status).toBe(201);
    expect(focusRes.body.xpEarned).toBeGreaterThanOrEqual(5);

    const studyGoalsRes = await request(app)
      .patch("/api/study-plan/goals")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ dailyStudyGoalMinutes: 90, weeklyStudyGoalMinutes: 450 });
    expect(studyGoalsRes.status).toBe(200);
    expect(studyGoalsRes.body.dailyStudyGoalMinutes).toBe(90);

    const timeReportRes = await request(app)
      .get("/api/study-plan/time-report")
      .set("Authorization", `Bearer ${studentToken}`);
    expect(timeReportRes.status).toBe(200);
    expect(timeReportRes.body.focusMinutesToday).toBeGreaterThanOrEqual(25);
    expect(typeof timeReportRes.body.questionsPerStudyHour).toBe("number");

    // 8. Comparativo de Desempenho Anônimo + Mapa de Calor de Dificuldades da Turma
    const benchmarkRes = await request(app)
      .get(`/api/classrooms/${secondRoom.id}/benchmark`)
      .set("Authorization", `Bearer ${studentToken}`);
    expect(benchmarkRes.status).toBe(200);
    expect(typeof benchmarkRes.body.percentileRank).toBe("number");

    const heatmapRes = await request(app)
      .get(`/api/classrooms/${secondRoom.id}/difficulty-heatmap`)
      .set("Authorization", `Bearer ${schoolToken}`);
    expect(heatmapRes.status).toBe(200);
    expect(Array.isArray(heatmapRes.body.cells)).toBe(true);

    // 9. Clonagem de Listas entre Turmas + Calendário Acadêmico Institucional + Headers de Paginação
    const cloneRes = await request(app)
      .post(`/api/tasks/${taskForRemind!.id}/clone`)
      .set("Authorization", `Bearer ${schoolToken}`)
      .send({
        targetClassroomId: secondRoom.id,
        title: "Lista Clonada para 2ª Turma E2E",
      });
    expect(cloneRes.status).toBe(201);
    expect(cloneRes.body.classroomId).toBe(secondRoom.id);

    const acadCalRes = await request(app)
      .get("/api/schools/me/academic-calendar")
      .set("Authorization", `Bearer ${schoolToken}`);
    expect(acadCalRes.status).toBe(200);
    expect(acadCalRes.body.totalEvents).toBeGreaterThanOrEqual(1);
    expect(acadCalRes.headers || auditRes.headers["x-page"]).toBeTruthy();
    expect(auditRes.headers["x-page"]).toBe("1");

    // 10. Agentes de IA: Tutor Socrático (STUDENT), Intervenção de Turma (TEACHER/SCHOOL) e Resumo Semanal (SCHOOL)
    const tutorE2eRes = await request(app)
      .post("/api/ai/tutor")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        message: "Por onde devo estudar esta semana para melhorar minha nota TRI?",
        stillSolving: false,
      });
    expect(tutorE2eRes.status).toBe(200);
    expect(Array.isArray(tutorE2eRes.body.toolsUsed)).toBe(true);
    expect(tutorE2eRes.body.toolsUsed.length).toBeGreaterThan(0);

    // Aluno não pode acionar intervenção pedagógica de turma (403)
    const forbiddenIntervention = await request(app)
      .post(`/api/ai/classrooms/${secondRoom.id}/intervention`)
      .set("Authorization", `Bearer ${studentToken}`);
    expect(forbiddenIntervention.status).toBe(403);

    const interventionRes = await request(app)
      .post(`/api/ai/classrooms/${secondRoom.id}/intervention`)
      .set("Authorization", `Bearer ${schoolToken}`);
    expect(interventionRes.status).toBe(200);
    expect(interventionRes.body.classroomId).toBe(secondRoom.id);
    expect(Array.isArray(interventionRes.body.topBottlenecks)).toBe(true);
    expect(interventionRes.body.suggestedTaskDraft).toBeTruthy();

    const digestRes = await request(app)
      .post("/api/ai/school/weekly-digest")
      .set("Authorization", `Bearer ${schoolToken}`);
    expect(digestRes.status).toBe(200);
    expect(digestRes.body.announcementDraft.title.length).toBeGreaterThan(3);
  });

  it("P0-1: Bloqueia elevação de papel no cadastro público e valida bootstrap admin + convites únicos", async () => {
    // 1. Tentar enviar ADMIN, SCHOOL, TEACHER ou schoolId no cadastro público cria apenas STUDENT sem schoolId
    for (const attemptedRole of ["ADMIN", "SCHOOL", "TEACHER"]) {
      const regRes = await request(app)
        .post("/api/auth/register")
        .send({
          name: `Tentativa ${attemptedRole}`,
          email: `elev_${attemptedRole.toLowerCase()}_${RUN_SUFFIX}@teste.com`,
          password: "SenhaForte123!",
          role: attemptedRole,
          schoolId,
        });
      expect(regRes.status).toBe(201);
      expect(regRes.body.user.role).toBe("STUDENT");
      expect(regRes.body.user.schoolId).toBeNull();
    }

    // 2. Remover auto-elevação de admin@gmail.com no register e no login
    const adminGmailReg = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Fake Admin Gmail",
        email: "admin@gmail.com",
        password: "SenhaForte123!",
      });
    expect(adminGmailReg.status).toBe(201);
    expect(adminGmailReg.body.user.role).toBe("STUDENT");

    const adminGmailLogin = await request(app)
      .post("/api/auth/login")
      .send({
        email: "admin@gmail.com",
        password: "SenhaForte123!",
      });
    expect(adminGmailLogin.status).toBe(200);
    expect(adminGmailLogin.body.user.role).toBe("STUDENT");

    // 3. Provisionamento controlado do primeiro ADMIN via bootstrap-admin
    // Garante estado inicial com 0 ADMINs (caso testes anteriores tenham criado um admin de teste)
    await prisma.user.deleteMany({ where: { role: Role.ADMIN } });

    const prevSecret = process.env.ADMIN_BOOTSTRAP_SECRET;
    process.env.ADMIN_BOOTSTRAP_SECRET = "bootstrap-secret-super-seguro-2026";
    try {
      const badBoot = await request(app)
        .post("/api/auth/bootstrap-admin")
        .send({
          name: "Admin Invalido",
          email: `adm_bad_${RUN_SUFFIX}@minutoenem.com`,
          password: "AdminPassword123!",
          bootstrapSecret: "errado",
        });
      expect(badBoot.status).toBe(403);

      const goodBoot = await request(app)
        .post("/api/auth/bootstrap-admin")
        .send({
          name: "Admin Oficial",
          email: `adm_ok_${RUN_SUFFIX}@minutoenem.com`,
          password: "AdminPassword123!",
          bootstrapSecret: "bootstrap-secret-super-seguro-2026",
        });
      expect(goodBoot.status).toBe(201);
      expect(goodBoot.body.user.role).toBe("ADMIN");
      const adminJwt = goodBoot.body.accessToken as string;

      // Segundo bootstrap deve falhar (409) pois já existe ADMIN
      const secondBoot = await request(app)
        .post("/api/auth/bootstrap-admin")
        .send({
          name: "Admin Segundo",
          email: `adm_2_${RUN_SUFFIX}@minutoenem.com`,
          password: "AdminPassword123!",
          bootstrapSecret: "bootstrap-secret-super-seguro-2026",
        });
      expect(secondBoot.status).toBe(409);

      // 4. Convites: STUDENT não convida; SCHOOL só convida TEACHER da sua escola; ADMIN convida SCHOOL
      const studentInviteAttempt = await request(app)
        .post("/api/auth/invites")
        .set("Authorization", `Bearer ${studentToken}`)
        .send({
          email: `conv_stu_${RUN_SUFFIX}@escola.com`,
          role: "TEACHER",
          schoolId,
        });
      expect(studentInviteAttempt.status).toBe(403);

      const schoolInvitingSchool = await request(app)
        .post("/api/auth/invites")
        .set("Authorization", `Bearer ${schoolToken}`)
        .send({
          email: `conv_sch_${RUN_SUFFIX}@escola.com`,
          role: "SCHOOL",
          schoolId,
        });
      expect(schoolInvitingSchool.status).toBe(403);

      const teacherInviteRes = await request(app)
        .post("/api/auth/invites")
        .set("Authorization", `Bearer ${schoolToken}`)
        .send({
          email: `conv_prof_${RUN_SUFFIX}@escola.com`,
          role: "TEACHER",
        });
      expect(teacherInviteRes.status).toBe(201);
      expect(teacherInviteRes.body.inviteToken).toBeTruthy();

      const acceptTeacherRes = await request(app)
        .post("/api/auth/invites/accept")
        .send({
          token: teacherInviteRes.body.inviteToken,
          name: "Professor Convidado",
          password: "ProfPassword123!",
        });
      expect(acceptTeacherRes.status).toBe(201);
      expect(acceptTeacherRes.body.user.role).toBe("TEACHER");
      expect(acceptTeacherRes.body.user.schoolId).toBe(schoolId);

      // Reuso do mesmo convite deve falhar (400)
      const reuseInviteRes = await request(app)
        .post("/api/auth/invites/accept")
        .send({
          token: teacherInviteRes.body.inviteToken,
          name: "Professor Reuso",
          password: "ProfPassword123!",
        });
      expect(reuseInviteRes.status).toBe(400);

      // ADMIN convida novo gestor SCHOOL
      const schoolInviteRes = await request(app)
        .post("/api/auth/invites")
        .set("Authorization", `Bearer ${adminJwt}`)
        .send({
          email: `conv_gestor_${RUN_SUFFIX}@escola.com`,
          role: "SCHOOL",
          schoolId,
        });
      expect(schoolInviteRes.status).toBe(201);

      const acceptSchoolRes = await request(app)
        .post("/api/auth/invites/accept")
        .send({
          token: schoolInviteRes.body.inviteToken,
          name: "Gestor Convidado",
          password: "GestorPassword123!",
        });
      expect(acceptSchoolRes.status).toBe(201);
      expect(acceptSchoolRes.body.user.role).toBe("SCHOOL");
      expect(acceptSchoolRes.body.user.schoolId).toBe(schoolId);
    } finally {
      if (prevSecret !== undefined) process.env.ADMIN_BOOTSTRAP_SECRET = prevSecret;
      else delete process.env.ADMIN_BOOTSTRAP_SECRET;
    }
  });

  it("P0-2: Isola leitura, listagem, correção e pré-correção de redações por aluno, turma e escola", async () => {
    const passHash = await bcrypt.hash("SenhaForte123!", 8);
    const otherSchool = await prisma.school.create({
      data: {
        name: `Outra Escola Essay ${RUN_SUFFIX}`,
        code: `OEE${Date.now().toString().slice(-5)}`,
        slug: `outra-escola-essay-${RUN_SUFFIX}`,
      },
    });
    const [p0Student, otherSchoolManager, sameSchoolOtherTeacher, otherStudent] = await Promise.all([
      prisma.user.create({
        data: {
          name: "Aluno Redação P0",
          email: `aluno_essay_p0_${RUN_SUFFIX}@escola.test`,
          password: passHash,
          role: Role.STUDENT,
          schoolId,
        },
      }),
      prisma.user.create({
        data: {
          name: "Gestor Outra Escola",
          email: `gestor_outro_${RUN_SUFFIX}@escola.test`,
          password: passHash,
          role: Role.SCHOOL,
          schoolId: otherSchool.id,
        },
      }),
      prisma.user.create({
        data: {
          name: "Prof Outra Turma",
          email: `prof_outra_turma_${RUN_SUFFIX}@escola.test`,
          password: passHash,
          role: Role.TEACHER,
          schoolId,
        },
      }),
      prisma.user.create({
        data: {
          name: "Outro Aluno",
          email: `outro_aluno_${RUN_SUFFIX}@escola.test`,
          password: passHash,
          role: Role.STUDENT,
          schoolId,
        },
      }),
    ]);

    const p0EssayRoom = await prisma.classroom.create({
      data: {
        name: "Turma Redação P0",
        code: `RP0${Date.now().toString().slice(-4)}`,
        schoolId,
        teacherId: teacherUserId,
        students: { connect: [{ id: p0Student.id }] },
      },
    });

    const essayTask = await prisma.task.create({
      data: {
        title: `Redação P0 ${RUN_SUFFIX}`,
        topic: "Desafios da Educação Digital",
        creationMode: "ESSAY",
        classId: p0EssayRoom.code,
        classroomId: p0EssayRoom.id,
      },
    });

    const p0StudentToken = authService.generateTokens(
      p0Student.id,
      p0Student.email,
      Role.STUDENT,
      schoolId
    ).accessToken;

    const essayRes = await request(app)
      .post("/api/essays")
      .set("Authorization", `Bearer ${p0StudentToken}`)
      .send({
        taskId: essayTask.id,
        imageUrl: "https://cdn.example.com/redacao-p0.jpg",
      });
    expect(essayRes.status).toBe(201);
    const essayId = essayRes.body.id as string;

    const otherSchoolToken = authService.generateTokens(
      otherSchoolManager.id,
      otherSchoolManager.email,
      Role.SCHOOL,
      otherSchool.id
    ).accessToken;
    const otherTeacherToken = authService.generateTokens(
      sameSchoolOtherTeacher.id,
      sameSchoolOtherTeacher.email,
      Role.TEACHER,
      schoolId
    ).accessToken;
    const otherStudentToken = authService.generateTokens(
      otherStudent.id,
      otherStudent.email,
      Role.STUDENT,
      schoolId
    ).accessToken;

    // Outro estudante recebe 403
    expect(
      (
        await request(app)
          .get(`/api/essays/${essayId}`)
          .set("Authorization", `Bearer ${otherStudentToken}`)
      ).status
    ).toBe(403);

    // Professor de outra turma recebe 403 na leitura, correção e pré-correção IA
    expect(
      (
        await request(app)
          .get(`/api/essays/${essayId}`)
          .set("Authorization", `Bearer ${otherTeacherToken}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/essays/${essayId}/grade`)
          .set("Authorization", `Bearer ${otherTeacherToken}`)
          .send({ competency1: 160, competency2: 160, competency3: 160, competency4: 160, competency5: 160 })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/essays/${essayId}/ai-pregrade`)
          .set("Authorization", `Bearer ${otherTeacherToken}`)
      ).status
    ).toBe(403);

    // Gestor de outra escola recebe 403 na leitura, correção e pré-correção IA
    expect(
      (
        await request(app)
          .get(`/api/essays/${essayId}`)
          .set("Authorization", `Bearer ${otherSchoolToken}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/essays/${essayId}/grade`)
          .set("Authorization", `Bearer ${otherSchoolToken}`)
          .send({ competency1: 160, competency2: 160, competency3: 160, competency4: 160, competency5: 160 })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/essays/${essayId}/ai-pregrade`)
          .set("Authorization", `Bearer ${otherSchoolToken}`)
      ).status
    ).toBe(403);

    // Gestor da mesma escola consegue ler e não recebe e-mail pessoal do aluno
    const sameSchoolRead = await request(app)
      .get(`/api/essays/${essayId}`)
      .set("Authorization", `Bearer ${schoolToken}`);
    expect(sameSchoolRead.status).toBe(200);
    expect(sameSchoolRead.body.student?.email).toBeUndefined();
  });

  it("P0-3: Protege entrega de tarefas, exige matrícula, calcula nota no servidor e garante idempotência", async () => {
    const passHash = await bcrypt.hash("SenhaForte123!", 8);
    const [enrolledStudent, outsiderStudent] = await Promise.all([
      prisma.user.create({
        data: {
          name: "Aluno Matriculado P0",
          email: `enrolled_task_${RUN_SUFFIX}@escola.test`,
          password: passHash,
          role: Role.STUDENT,
          schoolId,
        },
      }),
      prisma.user.create({
        data: {
          name: "Aluno Outra Turma",
          email: `outsider_task_${RUN_SUFFIX}@escola.test`,
          password: passHash,
          role: Role.STUDENT,
          schoolId,
        },
      }),
    ]);
    const enrolledToken = authService.generateTokens(
      enrolledStudent.id,
      enrolledStudent.email,
      Role.STUDENT,
      schoolId
    ).accessToken;
    const outsiderToken = authService.generateTokens(
      outsiderStudent.id,
      outsiderStudent.email,
      Role.STUDENT,
      schoolId
    ).accessToken;

    const p0TaskRoom = await prisma.classroom.create({
      data: {
        name: "Turma Tarefa P0",
        code: `TP0${Date.now().toString().slice(-4)}`,
        schoolId,
        teacherId: teacherUserId,
        students: { connect: [{ id: enrolledStudent.id }] },
      },
    });

    const q1 = await prisma.question.create({
      data: {
        year: 2025,
        area: "Matemática",
        subject: "Matemática",
        topic: "Funções",
        text: "Quanto é 2 + 2?",
        options: ["3", "4", "5", "6", "7"],
        correctAnswer: 1,
      },
    });
    const q2 = await prisma.question.create({
      data: {
        year: 2025,
        area: "Matemática",
        subject: "Matemática",
        topic: "Funções",
        text: "Quanto é 3 + 3?",
        options: ["5", "6", "7", "8", "9"],
        correctAnswer: 1,
      },
    });
    const unrelatedQ = await prisma.question.create({
      data: {
        year: 2025,
        area: "Humanas",
        subject: "História",
        topic: "Brasil",
        text: "Questão fora da tarefa",
        options: ["A", "B", "C", "D", "E"],
        correctAnswer: 0,
      },
    });

    const secureTask = await prisma.task.create({
      data: {
        title: `Lista Segura P0 ${RUN_SUFFIX}`,
        topic: "Funções",
        total: 2,
        questionIds: [q1.id, q2.id],
        classId: p0TaskRoom.code,
        classroomId: p0TaskRoom.id,
      },
    });

    // 1. Sem token -> 401
    expect(
      (await request(app).post(`/api/classrooms/tasks/${secureTask.id}/submit`).send({ answers: [] })).status
    ).toBe(401);

    // 2. Professor ou Gestor tentando entregar -> 403
    expect(
      (
        await request(app)
          .post(`/api/tasks/${secureTask.id}/submit`)
          .set("Authorization", `Bearer ${teacherToken}`)
          .send({ answers: [{ questionId: q1.id, selectedAnswer: 1 }] })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/classrooms/tasks/${secureTask.id}/submit`)
          .set("Authorization", `Bearer ${schoolToken}`)
          .send({ answers: [{ questionId: q1.id, selectedAnswer: 1 }] })
      ).status
    ).toBe(403);

    // 3. Estudante de outra turma -> 403
    expect(
      (
        await request(app)
          .post(`/api/tasks/${secureTask.id}/submit`)
          .set("Authorization", `Bearer ${outsiderToken}`)
          .send({ answers: [{ questionId: q1.id, selectedAnswer: 1 }] })
      ).status
    ).toBe(403);

    // 4. Questão que não pertence à tarefa -> 400
    expect(
      (
        await request(app)
          .post(`/api/tasks/${secureTask.id}/submit`)
          .set("Authorization", `Bearer ${enrolledToken}`)
          .send({ answers: [{ questionId: unrelatedQ.id, selectedAnswer: 0 }] })
      ).status
    ).toBe(400);

    // 5. Tentativa de manipular score/correctCount/totalQuestions é ignorada; servidor calcula 1/2 = 5.0
    const xpBefore = (
      await prisma.user.findUnique({ where: { id: enrolledStudent.id }, select: { xp: true } })
    )!.xp;

    const firstSubmit = await request(app)
      .post(`/api/classrooms/tasks/${secureTask.id}/submit`)
      .set("Authorization", `Bearer ${enrolledToken}`)
      .send({
        studentId: outsiderStudent.id,
        score: 10,
        correctCount: 99,
        totalQuestions: 1,
        answers: [
          { questionId: q1.id, selectedAnswer: 1 }, // certa
          { questionId: q2.id, selectedAnswer: 0 }, // errada
        ],
      });
    expect(firstSubmit.status).toBe(200);
    expect(firstSubmit.body.correctCount).toBe(1);
    expect(firstSubmit.body.totalQuestions).toBe(2);
    expect(firstSubmit.body.score).toBe(5);
    expect(firstSubmit.body.xpEarned).toBe(30); // 1*10 + 20

    const xpAfterFirst = (
      await prisma.user.findUnique({ where: { id: enrolledStudent.id }, select: { xp: true } })
    )!.xp;
    expect(xpAfterFirst).toBe(xpBefore + 30);

    // 6. Reenvio é idempotente: não duplica XP, histórico nem submissão
    const secondSubmit = await request(app)
      .post(`/api/tasks/${secureTask.id}/submit`)
      .set("Authorization", `Bearer ${enrolledToken}`)
      .send({
        score: 10,
        correctCount: 2,
        answers: [
          { questionId: q1.id, selectedAnswer: 1 },
          { questionId: q2.id, selectedAnswer: 1 },
        ],
      });
    expect(secondSubmit.status).toBe(200);
    expect(secondSubmit.body.idempotent).toBe(true);
    expect(secondSubmit.body.score).toBe(5);
    expect(secondSubmit.body.xpEarned).toBe(0);

    const xpAfterSecond = (
      await prisma.user.findUnique({ where: { id: enrolledStudent.id }, select: { xp: true } })
    )!.xp;
    expect(xpAfterSecond).toBe(xpAfterFirst);

    const attemptsCount = await prisma.questionAttempt.count({
      where: { userId: enrolledStudent.id, taskId: secureTask.id },
    });
    expect(attemptsCount).toBe(2);
  });

  it("P1-4, P1-5 e P1-7: Matriz de capacidades, revogação imediata de sessão, auditoria com motivo e privacidade LGPD", async () => {
    const passHash = await bcrypt.hash("SenhaForte123!", 8);
    const [p1SchoolMgr, p1TeacherA, p1TeacherB, p1Student] = await Promise.all([
      prisma.user.create({
        data: {
          name: "Gestor P1",
          email: `gestor_p1_${RUN_SUFFIX}@escola.test`,
          password: passHash,
          role: Role.SCHOOL,
          schoolId,
        },
      }),
      prisma.user.create({
        data: {
          name: "Professor P1 A",
          email: `prof_p1_a_${RUN_SUFFIX}@escola.test`,
          password: passHash,
          role: Role.TEACHER,
          schoolId,
        },
      }),
      prisma.user.create({
        data: {
          name: "Professor P1 B",
          email: `prof_p1_b_${RUN_SUFFIX}@escola.test`,
          password: passHash,
          role: Role.TEACHER,
          schoolId,
        },
      }),
      prisma.user.create({
        data: {
          name: "Aluno P1 LGPD",
          email: `aluno_p1_${RUN_SUFFIX}@escola.test`,
          password: passHash,
          role: Role.STUDENT,
          schoolId,
        },
      }),
    ]);

    const p1Classroom = await prisma.classroom.create({
      data: {
        name: `Turma P1 ${RUN_SUFFIX}`,
        code: `P1C${Date.now().toString().slice(-5)}`,
        teacherId: p1TeacherA.id,
        schoolId,
        students: { connect: [{ id: p1Student.id }] },
      },
    });

    const loginMgr = await request(app)
      .post("/api/auth/login")
      .send({ email: p1SchoolMgr.email, password: "SenhaForte123!" });
    expect(loginMgr.status).toBe(200);
    const mgrJwt = loginMgr.body.accessToken as string;

    const loginTeacher = await request(app)
      .post("/api/auth/login")
      .send({ email: p1TeacherA.email, password: "SenhaForte123!" });
    expect(loginTeacher.status).toBe(200);
    const teacherAJwt = loginTeacher.body.accessToken as string;

    const loginStudent = await request(app)
      .post("/api/auth/login")
      .send({ email: p1Student.email, password: "SenhaForte123!" });
    expect(loginStudent.status).toBe(200);
    const studentJwt = loginStudent.body.accessToken as string;
    const studentRefresh = loginStudent.body.refreshToken as string;

    // P1-4: Matriz de capacidades bloqueia acessos cruzados em rotas equivalentes
    const studentCreateTask = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${studentJwt}`)
      .send({ title: "Tentativa Indevida", topic: "Física", classroomId: p1Classroom.id });
    expect(studentCreateTask.status).toBe(403);

    const teacherManageSchool = await request(app)
      .post("/api/schools/me/classrooms")
      .set("Authorization", `Bearer ${teacherAJwt}`)
      .send({ name: "Turma Sem Escopo", teacherId: p1TeacherA.id });
    expect(teacherManageSchool.status).toBe(403);

    const mgrCreateSchool = await request(app)
      .post("/api/admin/schools")
      .set("Authorization", `Bearer ${mgrJwt}`)
      .send({ name: "Escola Indevida", managerName: "X", managerEmail: "x@x.com", managerPassword: "123" });
    expect(mgrCreateSchool.status).toBe(403);

    // P1-5: Transferência de turma registra auditoria com autor e motivo
    const transferRes = await request(app)
      .patch(`/api/schools/me/classrooms/${p1Classroom.id}/transfer`)
      .set("Authorization", `Bearer ${mgrJwt}`)
      .send({
        newTeacherId: p1TeacherB.id,
        reason: "Licença médica do professor titular",
      });
    expect(transferRes.status).toBe(200);

    const auditLogsRes = await request(app)
      .get("/api/schools/me/audit-logs")
      .set("Authorization", `Bearer ${mgrJwt}`);
    expect(auditLogsRes.status).toBe(200);
    const transferAudit = (auditLogsRes.body.logs || auditLogsRes.body || []).find(
      (l: { action: string; targetId?: string }) =>
        l.action === "CLASSROOM_TEACHER_TRANSFERRED" && l.targetId === p1Classroom.id
    );
    expect(transferAudit).toBeTruthy();
    expect(transferAudit.details.reason).toBe("Licença médica do professor titular");

    // P1-5: Desativação de conta revoga imediatamente Access Token e Refresh Token existentes
    const deactivateRes = await request(app)
      .patch(`/api/schools/me/users/${p1TeacherA.id}/status`)
      .set("Authorization", `Bearer ${mgrJwt}`)
      .send({ isActive: false, reason: "Fim de contrato semestral" });
    expect(deactivateRes.status).toBe(200);

    const teacherMeAfterDeactivate = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${teacherAJwt}`);
    expect(teacherMeAfterDeactivate.status).toBe(401);

    // P1-7: Consentimento LGPD de menor exige responsável + Exportação + Anonimização
    const minorConsentMissingGuardian = await request(app)
      .post("/api/privacy/consent")
      .set("Authorization", `Bearer ${studentJwt}`)
      .send({
        purpose: "Participação em simulados escolares e correção de redação",
        isMinor: true,
        guardianConsentConfirmed: false,
      });
    expect(minorConsentMissingGuardian.status).toBe(400);

    const minorConsentValid = await request(app)
      .post("/api/privacy/consent")
      .set("Authorization", `Bearer ${studentJwt}`)
      .send({
        purpose: "Participação em simulados escolares e correção de redação",
        isMinor: true,
        guardianConsentConfirmed: true,
      });
    expect(minorConsentValid.status).toBe(200);
    expect(minorConsentValid.body.guardianConsentAt).toBeTruthy();

    await prisma.note.create({
      data: {
        userId: p1Student.id,
        title: "Nota Pessoal LGPD",
        content: "Conteúdo pessoal que deve ser removido na exclusão",
      },
    });

    const exportRes = await request(app)
      .get("/api/privacy/export")
      .set("Authorization", `Bearer ${studentJwt}`);
    expect(exportRes.status).toBe(200);
    expect(exportRes.body.profile.id).toBe(p1Student.id);
    expect(exportRes.body.studyNotes.length).toBeGreaterThanOrEqual(1);

    const deleteRes = await request(app)
      .post("/api/privacy/delete-account")
      .set("Authorization", `Bearer ${studentJwt}`)
      .send({
        confirmDeletion: true,
        reason: "Solicitação do titular para encerramento da conta",
      });
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.status).toBe("ANONYMIZED");
    expect(deleteRes.body.preservedAcademicRecords).toBe(true);

    // Sessão antiga do aluno anonimizado é imediatamente invalidada
    const studentMeAfterDelete = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${studentJwt}`);
    expect(studentMeAfterDelete.status).toBe(401);

    const studentRefreshAfterDelete = await request(app)
      .post("/api/auth/refresh")
      .send({ refreshToken: studentRefresh });
    expect([401, 403]).toContain(studentRefreshAfterDelete.status);

    // Notas pessoais removidas e usuário anonimizado no banco
    const remainingNotes = await prisma.note.count({ where: { userId: p1Student.id } });
    expect(remainingNotes).toBe(0);
    const anonymizedUser = await prisma.user.findUnique({ where: { id: p1Student.id } });
    expect(anonymizedUser?.name).toBe("Usuário Anonimizado");
    expect(anonymizedUser?.anonymizedAt).toBeTruthy();
  });
});
