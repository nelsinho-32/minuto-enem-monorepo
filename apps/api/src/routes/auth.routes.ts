import { Router } from "express";
import { authController } from "../controllers/auth.controller";
import { auth, optionalAuth } from "../middlewares/auth.middleware";
import { requireAnyCapability } from "../middlewares/authorization.middleware";
import { authRateLimiter } from "../middlewares/rate-limit.middleware";

const authRoutes = Router();

// ==========================================
// ROTAS PÚBLICAS DE CADASTRO, LOGIN E RECUPERAÇÃO
// ==========================================

// Cadastro de usuário (suporta /register, /signup e /users)
authRoutes.post("/register", authRateLimiter, (req, res) =>
  authController.register(req, res)
);
authRoutes.post("/signup", authRateLimiter, (req, res) =>
  authController.register(req, res)
);
authRoutes.post("/users", authRateLimiter, (req, res) =>
  authController.register(req, res)
);

// Login e sessão (suporta /login e /sessions)
authRoutes.post("/login", authRateLimiter, (req, res) =>
  authController.login(req, res)
);
authRoutes.post("/sessions", authRateLimiter, (req, res) =>
  authController.login(req, res)
);

// Renovação de sessão via Refresh Token
authRoutes.post("/refresh", authRateLimiter, (req, res) =>
  authController.refresh(req, res)
);
authRoutes.post("/refresh-token", authRateLimiter, (req, res) =>
  authController.refresh(req, res)
);

// Logout e revogação explícita de Refresh Token
authRoutes.post("/logout", authRateLimiter, optionalAuth, (req, res) =>
  authController.logout(req, res)
);

// Esqueci minha senha e Redefinição de senha
authRoutes.post("/forgot-password", authRateLimiter, (req, res) =>
  authController.forgotPassword(req, res)
);
authRoutes.post("/reset-password", authRateLimiter, (req, res) =>
  authController.resetPassword(req, res)
);

// Verificação de e-mail (funciona autenticado ou informando email + código)
authRoutes.post("/send-verification", authRateLimiter, optionalAuth, (req, res) =>
  authController.sendVerification(req, res)
);
authRoutes.post("/resend-verification", authRateLimiter, optionalAuth, (req, res) =>
  authController.sendVerification(req, res)
);
authRoutes.post("/verify-email", authRateLimiter, optionalAuth, (req, res) =>
  authController.verifyEmail(req, res)
);

// Provisionamento controlado do primeiro administrador (fora do cadastro público)
authRoutes.post("/bootstrap-admin", authRateLimiter, (req, res) =>
  authController.bootstrapAdmin(req, res)
);

// Aceite de convite de professor ou gestor escolar (token único + expiração + vínculo à escola)
authRoutes.post("/invites/accept", authRateLimiter, (req, res) =>
  authController.acceptStaffInvite(req, res)
);

// ==========================================
// ROTAS PROTEGIDAS VIA MIDDLEWARE JWT
// ==========================================

// Emissão de convite para TEACHER (ADMIN/SCHOOL) ou SCHOOL (somente ADMIN)
authRoutes.post(
  "/invites",
  auth,
  requireAnyCapability(["invite.teacher.create", "invite.school.create"]),
  authRateLimiter,
  (req, res) => authController.createStaffInvite(req, res)
);

// Perfil do usuário autenticado atual
authRoutes.get("/me", auth, (req, res) => authController.me(req, res));

// Alteração de senha autenticado
authRoutes.post("/change-password", auth, authRateLimiter, (req, res) =>
  authController.changePassword(req, res)
);

// Atualização da meta universitária / SISU do aluno
authRoutes.patch("/goals", auth, (req, res) => authController.updateGoals(req, res));
authRoutes.patch("/me/goals", auth, (req, res) => authController.updateGoals(req, res));
authRoutes.post("/tri-history", auth, (req, res) => authController.appendTriHistory(req, res));

export { authRoutes };
