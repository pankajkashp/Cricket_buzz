import { z } from 'zod';

const email = z.string().trim().toLowerCase().max(254).email('Enter a valid email');
const password = z.string().min(8, 'Password must be at least 8 characters').max(128);

/** Any extra field (for example "role") is stripped, so nobody can sign themselves up as admin. */
export const SignupBody = z.object({
  email,
  password,
  name: z.string().trim().min(1, 'Name is required').max(60).regex(/^\P{Cc}+$/u, 'Name has invalid characters'),
});

export const LoginBody = z.object({
  email,
  password: z.string().min(1).max(128),
});

export type SignupInput = z.infer<typeof SignupBody>;
export type LoginInput = z.infer<typeof LoginBody>;
