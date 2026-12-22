import { z } from 'zod';

export const MAX_MESSAGE_LENGTH = 280;

export const ChatBody = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Write a message first')
    .max(MAX_MESSAGE_LENGTH)
    // Control characters, and the ones that reverse the direction of the text around them.
    .regex(/^[^\p{Cc}\u202A-\u202E\u2066-\u2069]*$/u, 'Message has invalid characters')
    .regex(/[^\p{C}\p{Z}]/u, 'Write a message first'), // not only invisible characters
});

export const HistoryQuery = z.object({
  before: z.string().max(64).optional(), // message id
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
