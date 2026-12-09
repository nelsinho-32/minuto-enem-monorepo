import { Router } from "express";
import { adminContentController } from "../controllers/admin-content.controller";
import { auth } from "../middlewares/auth.middleware";
import { requireCapability } from "../middlewares/authorization.middleware";

const adminContentRoutes = Router();

adminContentRoutes.use(auth, requireCapability("content.catalog.manage"));

adminContentRoutes.get("/catalog", (req, res) =>
  adminContentController.listCatalog(req, res)
);
adminContentRoutes.post("/subjects", (req, res) =>
  adminContentController.createSubject(req, res)
);
adminContentRoutes.patch("/subjects/:subjectId/draft", (req, res) =>
  adminContentController.saveSubjectDraft(req, res)
);
adminContentRoutes.post("/subjects/:subjectId/publish", (req, res) =>
  adminContentController.publishSubject(req, res)
);
adminContentRoutes.post("/subjects/:subjectId/archive", (req, res) =>
  adminContentController.archiveSubject(req, res)
);
adminContentRoutes.post("/subjects/:subjectId/topics", (req, res) =>
  adminContentController.createTopic(req, res)
);
adminContentRoutes.patch("/topics/:topicId/draft", (req, res) =>
  adminContentController.saveTopicDraft(req, res)
);
adminContentRoutes.post("/topics/:topicId/publish", (req, res) =>
  adminContentController.publishTopic(req, res)
);
adminContentRoutes.post("/topics/:topicId/archive", (req, res) =>
  adminContentController.archiveTopic(req, res)
);
adminContentRoutes.post("/topics/:topicId/lessons", (req, res) =>
  adminContentController.createLesson(req, res)
);
adminContentRoutes.patch("/lessons/:lessonId/draft", (req, res) =>
  adminContentController.saveLessonDraft(req, res)
);
adminContentRoutes.post("/lessons/:lessonId/publish", (req, res) =>
  adminContentController.publishLesson(req, res)
);
adminContentRoutes.post("/lessons/:lessonId/archive", (req, res) =>
  adminContentController.archiveLesson(req, res)
);

export { adminContentRoutes };
