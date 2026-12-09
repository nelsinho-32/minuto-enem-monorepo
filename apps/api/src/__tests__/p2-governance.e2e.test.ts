import request from "supertest";
import bcrypt from "bcrypt";
import { describe, it, expect, beforeAll } from "vitest";
import { Role } from "@prisma/client";
import { app } from "../server";
import { prisma } from "../lib/prisma";

const RUN_SUFFIX = Date.now().toString(36);

describe("P2 — Intervenção, Habilidades, Governança de Questões, Responsável e Operação Comercial", () => {
  let schoolId = "";
  let adminJwt = "";
  let schoolMgrJwt = "";
  let teacherAJwt = "";
  let teacherBJwt = "";
  let studentAJwt = "";
  let studentBJwt = "";
  let guardianJwt = "";

  let adminId = "";
  let schoolMgrId = "";
  let teacherAId = "";
  let teacherBId = "";
  let studentAId = "";
  let studentBId = "";
  let guardianId = "";
  let classroomAId = "";

  beforeAll(async () => {
    const passHash = await bcrypt.hash("SenhaForte123!", 8);
    const school = await prisma.school.create({
      data: {
        name: `Escola P2 ${RUN_SUFFIX}`,
        code: `P2S${Date.now().toString().slice(-5)}`,
        slug: `escola-p2-${RUN_SUFFIX}`,
        maxStudents: 5,
        maxTeachers: 5,
      },
    });
    schoolId = school.id;

    const [admin, mgr, tA, tB, sA, sB, guard] = await Promise.all([
      prisma.user.create({
        data: {
          name: "Admin P2",
          email: `admin_p2_${RUN_SUFFIX}@minutoenem.test`,
          password: passHash,
          role: Role.ADMIN,
        },
      }),
      prisma.user.create({
        data: {
          name: "Gestor P2",
          email: `mgr_p2_${RUN_SUFFIX}@escola.test`,
          password: passHash,
          role: Role.SCHOOL,
          schoolId,
        },
      }),
      prisma.user.create({
        data: {
          name: "Prof P2 A",
          email: `profa_p2_${RUN_SUFFIX}@escola.test`,
          password: passHash,
          role: Role.TEACHER,
          schoolId,
        },
      }),
      prisma.user.create({
        data: {
          name: "Prof P2 B",
          email: `profb_p2_${RUN_SUFFIX}@escola.test`,
          password: passHash,
          role: Role.TEACHER,
          schoolId,
        },
      }),
      prisma.user.create({
        data: {
          name: "Aluno P2 A",
          email: `alunoa_p2_${RUN_SUFFIX}@escola.test`,
          password: passHash,
          role: Role.STUDENT,
          schoolId,
        },
      }),
      prisma.user.create({
        data: {
          name: "Aluno P2 B",
          email: `alunob_p2_${RUN_SUFFIX}@escola.test`,
          password: passHash,
          role: Role.STUDENT,
          schoolId,
        },
      }),
      prisma.user.create({
        data: {
          name: "Responsável P2",
          email: `resp_p2_${RUN_SUFFIX}@familia.test`,
          password: passHash,
          role: Role.GUARDIAN,
        },
      }),
    ]);

    adminId = admin.id;
    schoolMgrId = mgr.id;
    teacherAId = tA.id;
    teacherBId = tB.id;
    studentAId = sA.id;
    studentBId = sB.id;
    guardianId = guard.id;

    const classA = await prisma.classroom.create({
      data: {
        name: `Turma P2 A ${RUN_SUFFIX}`,
        code: `P2A${Date.now().toString().slice(-5)}`,
        teacherId: teacherAId,
        schoolId,
        students: { connect: [{ id: studentAId }] },
      },
    });
    classroomAId = classA.id;

    await prisma.classroom.create({
      data: {
        name: `Turma P2 B ${RUN_SUFFIX}`,
        code: `P2B${Date.now().toString().slice(-5)}`,
        teacherId: teacherBId,
        schoolId,
        students: { connect: [{ id: studentBId }] },
      },
    });

    const login = async (email: string) => {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email, password: "SenhaForte123!" });
      return res.body.accessToken as string;
    };

    [adminJwt, schoolMgrJwt, teacherAJwt, teacherBJwt, studentAJwt, studentBJwt, guardianJwt] =
      await Promise.all([
        login(admin.email),
        login(mgr.email),
        login(tA.email),
        login(tB.email),
        login(sA.email),
        login(sB.email),
        login(guard.email),
      ]);
  });

  it("P2-8: Fluxo de intervenção pedagógica com escopo por turma/escola e histórico", async () => {
    // Prof B não pode abrir caso para aluno A (outra turma)
    const forbiddenCreate = await request(app)
      .post("/api/interventions")
      .set("Authorization", `Bearer ${teacherBJwt}`)
      .send({
        studentId: studentAId,
        signalType: "INACTIVITY",
        signalSummary: "7 dias sem acessar tarefas",
      });
    expect(forbiddenCreate.status).toBe(403);

    // Prof A abre caso para aluno A
    const createRes = await request(app)
      .post("/api/interventions")
      .set("Authorization", `Bearer ${teacherAJwt}`)
      .send({
        studentId: studentAId,
        classroomId: classroomAId,
        signalType: "INACTIVITY",
        signalSummary: "7 dias sem acessar tarefas",
        suggestedAction: "Contato com o estudante e lista de revisão curta",
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.signalSource).toBe("AUTOMATIC_SIGNAL");
    expect(createRes.body.educatorDecision).toBeNull();
    const caseId = createRes.body.id as string;

    // Prof B não enxerga o caso do aluno A na listagem
    const listProfB = await request(app)
      .get("/api/interventions")
      .set("Authorization", `Bearer ${teacherBJwt}`);
    expect(listProfB.status).toBe(200);
    expect(listProfB.body.items.some((c: { id: string }) => c.id === caseId)).toBe(false);

    // Gestor vê os casos da escola
    const listMgr = await request(app)
      .get("/api/interventions")
      .set("Authorization", `Bearer ${schoolMgrJwt}`);
    expect(listMgr.status).toBe(200);
    expect(listMgr.body.items.some((c: { id: string }) => c.id === caseId)).toBe(true);

    // Registra contato e decisão pedagógica humana
    const noteRes = await request(app)
      .post(`/api/interventions/${caseId}/notes`)
      .set("Authorization", `Bearer ${teacherAJwt}`)
      .send({
        entryType: "CONTACT",
        content: "Conversa realizada; aluno relatou dificuldade em funções.",
      });
    expect(noteRes.status).toBe(201);

    const resolveRes = await request(app)
      .patch(`/api/interventions/${caseId}`)
      .set("Authorization", `Bearer ${teacherAJwt}`)
      .send({
        status: "RESOLVED",
        educatorDecision: "MANTER_ACOMPANHAMENTO_REFORCO",
        outcomeSummary: "Retomou as atividades após reforço.",
      });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.status).toBe("RESOLVED");
    expect(resolveRes.body.educatorDecision).toBe("MANTER_ACOMPANHAMENTO_REFORCO");
  });

  it("P2-9: Diagnóstico de habilidades explicável distingue dados oficiais, estimativas e conteúdo inédito", async () => {
    const [officialQ, customQ] = await Promise.all([
      prisma.question.create({
        data: {
          year: 2025,
          area: "MT",
          subject: "Matemática",
          topic: "Porcentagem e Juros",
          difficulty: "EASY",
          text: "Questão oficial INEP P2-9",
          options: ["A", "B", "C", "D", "E"],
          correctAnswer: 0,
          applicationType: "REGULAR",
          calibrationStatus: "OFFICIAL_INEP",
          paramA: 1.15,
          paramB: 0.42,
          paramC: 0.18,
          isCustom: false,
        },
      }),
      prisma.question.create({
        data: {
          year: 2026,
          area: "CN",
          subject: "Física",
          topic: "Cinemática",
          difficulty: "MEDIUM",
          text: "Questão inédita P2-9",
          options: ["A", "B", "C", "D", "E"],
          correctAnswer: 1,
          applicationType: "INEDITO",
          calibrationStatus: "PEDAGOGICAL_ESTIMATE",
          isCustom: true,
        },
      }),
    ]);

    await prisma.questionAttempt.createMany({
      data: [
        { userId: studentAId, questionId: officialQ.id, selectedAnswer: 0, isCorrect: true },
        { userId: studentAId, questionId: officialQ.id, selectedAnswer: 0, isCorrect: true },
        { userId: studentAId, questionId: customQ.id, selectedAnswer: 0, isCorrect: false },
      ],
    });

    const diagRes = await request(app)
      .get("/api/study-plan/skill-mastery")
      .set("Authorization", `Bearer ${studentAJwt}`);
    expect(diagRes.status).toBe(200);
    expect(diagRes.body.strengths.length).toBeGreaterThanOrEqual(1);
    expect(diagRes.body.gaps.length).toBeGreaterThanOrEqual(1);
    expect(diagRes.body.strengths[0].dataProvenance.officialInepCount).toBe(2);
    expect(diagRes.body.gaps[0].dataProvenance.ineditoOrCustomCount).toBe(1);
    expect(diagRes.body.nextSteps.length).toBeGreaterThanOrEqual(1);

    // Aluno B não pode consultar diagnóstico do Aluno A
    const forbiddenDiag = await request(app)
      .get(`/api/study-plan/skill-mastery?studentId=${studentAId}`)
      .set("Authorization", `Bearer ${studentBJwt}`);
    expect(forbiddenDiag.status).toBe(403);
  });

  it("P2-10: Governança de questões impede publicação de IA/rascunho sem revisão e preserva histórico", async () => {
    const aiQuestionRes = await request(app)
      .post("/api/teacher-bank/questions")
      .set("Authorization", `Bearer ${teacherAJwt}`)
      .send({
        year: 2026,
        area: "CH",
        subject: "História",
        topic: "Brasil República",
        difficulty: "MEDIUM",
        text: "Enunciado exclusivo P2GOV999 gerado por IA aguardando revisão humana.",
        options: ["Alt A", "Alt B", "Alt C", "Alt D", "Alt E"],
        correctAnswer: 2,
        isAiGenerated: true,
      });
    expect(aiQuestionRes.status).toBe(201);
    expect(aiQuestionRes.body.reviewStatus).toBe("PENDING_REVIEW");
    expect(aiQuestionRes.body.isAiGenerated).toBe(true);
    const qId = aiQuestionRes.body.id as string;

    // Questão pendente NÃO aparece na busca comum de atividades
    const beforeApprove = await request(app)
      .get("/api/tasks/questions?search=P2GOV999")
      .set("Authorization", `Bearer ${teacherAJwt}`);
    expect(beforeApprove.status).toBe(200);
    expect(beforeApprove.body.some((q: { id: string }) => q.id === qId)).toBe(false);

    // Gestor aprova a questão
    const approveRes = await request(app)
      .post(`/api/teacher-bank/questions/${qId}/review`)
      .set("Authorization", `Bearer ${schoolMgrJwt}`)
      .send({ decision: "APPROVED", reviewNotes: "Gabarito e fonte validados." });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.reviewStatus).toBe("APPROVED");

    const afterApprove = await request(app)
      .get("/api/tasks/questions?search=P2GOV999")
      .set("Authorization", `Bearer ${teacherAJwt}`);
    expect(afterApprove.status).toBe(200);
    expect(afterApprove.body.some((q: { id: string }) => q.id === qId)).toBe(true);

    // Retirada (RETIRED) remove das atividades comuns mantendo histórico de revisões
    const retireRes = await request(app)
      .post(`/api/teacher-bank/questions/${qId}/review`)
      .set("Authorization", `Bearer ${schoolMgrJwt}`)
      .send({ decision: "RETIRED", reviewNotes: "Substituída por item atualizado." });
    expect(retireRes.status).toBe(200);

    const historyRes = await request(app)
      .get(`/api/teacher-bank/questions/${qId}/history`)
      .set("Authorization", `Bearer ${schoolMgrJwt}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.revisions.length).toBeGreaterThanOrEqual(3);
  });

  it("P2-11: Papel GUARDIAN com vínculo explícito, privacidade mínima e revogação auditada", async () => {
    const linkRes = await request(app)
      .post("/api/guardian/links")
      .set("Authorization", `Bearer ${schoolMgrJwt}`)
      .send({ guardianId, studentId: studentAId, relationship: "MAE" });
    expect(linkRes.status).toBe(201);
    const linkId = linkRes.body.id as string;

    const summaryRes = await request(app)
      .get(`/api/guardian/students/${studentAId}/summary`)
      .set("Authorization", `Bearer ${guardianJwt}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.student.id).toBe(studentAId);
    expect(summaryRes.body.privacyBoundaries.essaysExposed).toBe(false);
    expect(summaryRes.body.privacyBoundaries.messagesExposed).toBe(false);

    // Responsável NÃO tem privilégios escolares nem acesso a redações
    const forbiddenSchool = await request(app)
      .get("/api/schools/me/overview")
      .set("Authorization", `Bearer ${guardianJwt}`);
    expect(forbiddenSchool.status).toBe(403);

    const forbiddenEssays = await request(app)
      .get("/api/essays")
      .set("Authorization", `Bearer ${guardianJwt}`);
    expect(forbiddenEssays.status).toBe(403);

    // Revogação bloqueia acesso imediatamente
    const revokeRes = await request(app)
      .post(`/api/guardian/links/${linkId}/revoke`)
      .set("Authorization", `Bearer ${schoolMgrJwt}`)
      .send({ reason: "Solicitação de encerramento do vínculo familiar" });
    expect(revokeRes.status).toBe(200);

    const summaryAfterRevoke = await request(app)
      .get(`/api/guardian/students/${studentAId}/summary`)
      .set("Authorization", `Bearer ${guardianJwt}`);
    expect(summaryAfterRevoke.status).toBe(403);
  });

  it("Admin CMS: mantém rascunhos fora do catálogo até a publicação explícita", async () => {
    const subjectRes = await request(app)
      .post("/api/admin/content/subjects")
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({
        name: `Matéria CMS ${RUN_SUFFIX}`,
        slug: `materia-cms-${RUN_SUFFIX}`,
        icon: "book",
        sortOrder: 20,
      });
    expect(subjectRes.status).toBe(201);
    expect(subjectRes.body.contentStatus).toBe("DRAFT");
    const subjectId = subjectRes.body.id as string;
    const subjectSlug = subjectRes.body.slug as string;

    const forbiddenCreate = await request(app)
      .post("/api/admin/content/subjects")
      .set("Authorization", `Bearer ${teacherAJwt}`)
      .send({
        name: `Matéria não autorizada ${RUN_SUFFIX}`,
        slug: `materia-nao-autorizada-${RUN_SUFFIX}`,
      });
    expect(forbiddenCreate.status).toBe(403);

    const publicSubjectsBeforePublish = await request(app).get("/api/subjects");
    expect(publicSubjectsBeforePublish.status).toBe(200);
    expect(
      publicSubjectsBeforePublish.body.some(
        (subject: { id: string }) => subject.id === subjectId
      )
    ).toBe(false);

    const publishSubject = await request(app)
      .post(`/api/admin/content/subjects/${subjectId}/publish`)
      .set("Authorization", `Bearer ${adminJwt}`);
    expect(publishSubject.status).toBe(200);
    const publicSubjectsAfterPublish = await request(app).get("/api/subjects");
    expect(
      publicSubjectsAfterPublish.body.some(
        (subject: { slug: string }) => subject.slug === subjectSlug
      )
    ).toBe(true);

    const topicRes = await request(app)
      .post(`/api/admin/content/subjects/${subjectId}/topics`)
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({
        name: "Fundamentos CMS",
        slug: `fundamentos-cms-${RUN_SUFFIX}`,
        description: "Assunto de teste do editor de conteúdo.",
        sortOrder: 10,
      });
    expect(topicRes.status).toBe(201);
    const topicId = topicRes.body.id as string;

    const publishTopic = await request(app)
      .post(`/api/admin/content/topics/${topicId}/publish`)
      .set("Authorization", `Bearer ${adminJwt}`);
    expect(publishTopic.status).toBe(200);

    const lessonRes = await request(app)
      .post(`/api/admin/content/topics/${topicId}/lessons`)
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({
        title: "Sessão CMS",
        type: "ARTICLE",
        content: "Conteúdo publicado inicialmente.",
        sortOrder: 5,
      });
    expect(lessonRes.status).toBe(201);
    const lessonId = lessonRes.body.id as string;

    expect((await request(app).get(`/api/lessons/${lessonId}`)).status).toBe(404);
    const publishLesson = await request(app)
      .post(`/api/admin/content/lessons/${lessonId}/publish`)
      .set("Authorization", `Bearer ${adminJwt}`);
    expect(publishLesson.status).toBe(200);

    const initialPublicLesson = await request(app).get(`/api/lessons/${lessonId}`);
    expect(initialPublicLesson.status).toBe(200);
    expect(initialPublicLesson.body.content).toBe("Conteúdo publicado inicialmente.");

    const saveDraft = await request(app)
      .patch(`/api/admin/content/lessons/${lessonId}/draft`)
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({ content: "Nova versão em rascunho." });
    expect(saveDraft.status).toBe(200);

    const stillPublishedLesson = await request(app).get(`/api/lessons/${lessonId}`);
    expect(stillPublishedLesson.body.content).toBe("Conteúdo publicado inicialmente.");

    const publishDraft = await request(app)
      .post(`/api/admin/content/lessons/${lessonId}/publish`)
      .set("Authorization", `Bearer ${adminJwt}`);
    expect(publishDraft.status).toBe(200);
    const updatedPublicLesson = await request(app).get(`/api/lessons/${lessonId}`);
    expect(updatedPublicLesson.body.content).toBe("Nova versão em rascunho.");

    const archiveTopic = await request(app)
      .post(`/api/admin/content/topics/${topicId}/archive`)
      .set("Authorization", `Bearer ${adminJwt}`);
    expect(archiveTopic.status).toBe(200);
    expect((await request(app).get(`/api/lessons/${lessonId}`)).status).toBe(404);
    const publicSubjectAfterArchive = await request(app).get(
      `/api/subjects/${subjectSlug}`
    );
    expect(publicSubjectAfterArchive.body.lessons).toHaveLength(0);
  });

  it("P2-12: Operação comercial, limites verificados no servidor e acesso temporário de suporte auditado", async () => {
    const planRes = await request(app)
      .put(`/api/commercial/schools/${schoolId}/plan`)
      .set("Authorization", `Bearer ${adminJwt}`)
      .send({
        aiPlanTier: "PRO",
        maxStudents: 2, // já existem 2 alunos (studentA, studentB)
        maxTeachers: 10,
      });
    expect(planRes.status).toBe(200);
    expect(planRes.body.maxStudents).toBe(2);

    // Tentativa de importar mais 1 aluno acima do limite contratual deve ser barrada no servidor (402)
    const overLimitRes = await request(app)
      .post("/api/schools/me/import-users")
      .set("Authorization", `Bearer ${schoolMgrJwt}`)
      .send({
        users: [
          {
            name: "Aluno Excedente",
            email: `excedente_${RUN_SUFFIX}@escola.test`,
            role: "STUDENT",
          },
        ],
      });
    expect(overLimitRes.status).toBe(402);

    // Acesso temporário de suporte: negado antes da concessão, permitido após concessão e negado após revogação
    const deniedBefore = await request(app)
      .get(`/api/commercial/schools/${schoolId}/support-diagnostic`)
      .set("Authorization", `Bearer ${adminJwt}`);
    expect(deniedBefore.status).toBe(403);

    const grantRes = await request(app)
      .post(`/api/commercial/schools/${schoolId}/support-access`)
      .set("Authorization", `Bearer ${schoolMgrJwt}`)
      .send({
        supportUserId: adminId,
        reason: "Diagnóstico de cota de IA da escola",
        durationMinutes: 30,
      });
    expect(grantRes.status).toBe(201);
    const grantId = grantRes.body.id as string;

    const allowedDuringGrant = await request(app)
      .get(`/api/commercial/schools/${schoolId}/support-diagnostic`)
      .set("Authorization", `Bearer ${adminJwt}`);
    expect(allowedDuringGrant.status).toBe(200);
    expect(allowedDuringGrant.body.overview.usage.activeStudents).toBe(2);

    const revokeGrant = await request(app)
      .post(`/api/commercial/support-access/${grantId}/revoke`)
      .set("Authorization", `Bearer ${schoolMgrJwt}`);
    expect(revokeGrant.status).toBe(200);

    const deniedAfterRevoke = await request(app)
      .get(`/api/commercial/schools/${schoolId}/support-diagnostic`)
      .set("Authorization", `Bearer ${adminJwt}`);
    expect(deniedAfterRevoke.status).toBe(403);
  });
});
