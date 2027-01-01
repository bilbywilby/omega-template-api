import { Router } from "express";
import { register, login } from "../controllers/authController.js";
import { validate, registerSchema, loginSchema } from "../middleware/validate.js";
import { authLimiter } from "../middleware/rateLimit.js";

const r = Router();
r.post("/auth/register", authLimiter, validate(registerSchema), register);
r.post("/auth/login", authLimiter, validate(loginSchema), login);
export default r;
