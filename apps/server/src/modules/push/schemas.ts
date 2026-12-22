import { z } from 'zod';

/**
 * Our server sends a request to the endpoint, and the endpoint comes from the client. So only the push services of the
 * browsers are allowed: otherwise anyone could make our server call any address, also inside its own network (SSRF).
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /\.push\.apple\.com$/];

const endpoint = z
  .url({ protocol: /^https$/ })
  .max(1000)
  .refine((value) => {
    const url = new URL(value);
    return url.port === '' && PUSH_HOSTS.some((host) => host.test(url.hostname));
  }, 'Not a known push service');

export const SubscribeBody = z.object({
  endpoint,
  keys: z.object({
    p256dh: z.string().regex(/^[\w-]{87}=?$/, 'Invalid key'), // a P-256 public key, 65 bytes
    auth: z.string().regex(/^[\w-]{22}(==)?$/, 'Invalid key'), // 16 bytes
  }),
});
export const UnsubscribeBody = z.object({ endpoint: z.string().max(1000) });
export type Subscription = z.infer<typeof SubscribeBody>;
