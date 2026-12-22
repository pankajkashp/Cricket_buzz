import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { authLimiter, failedLoginLimiter } from '../../middleware/rateLimit';
import { LoginBody, SignupBody } from './schemas';
import { login, signup } from './service';

export const authRouter = Router();

authRouter.post('/signup', authLimiter, async (req, res) => {
  const result = await signup(SignupBody.parse(req.body));
  res.status(201).json(result);
});

authRouter.post('/login', authLimiter, failedLoginLimiter, async (req, res) => {
  const result = await login(LoginBody.parse(req.body));
  res.status(200).json(result);
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});
