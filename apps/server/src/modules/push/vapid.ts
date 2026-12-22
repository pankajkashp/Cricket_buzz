import { createECDH, hkdfSync } from 'node:crypto';
import { config } from '../../config';

/**
 * The key pair that identifies our server to the push services (VAPID). Browsers store the public key with the subscription,
 * so the pair must be the same after every restart. We derive it from JWT_SECRET with HKDF: one secret less to configure,
 * and the label 'vapid' keeps it independent of the login tokens. A new JWT_SECRET means fans switch their alerts on again.
 */
export function vapidKeys(secret = config.JWT_SECRET): { publicKey: string; privateKey: string } {
  const privateKey = Buffer.from(hkdfSync('sha256', secret, '', 'krikbuzz vapid', 32));
  const curve = createECDH('prime256v1');
  curve.setPrivateKey(privateKey);
  return { publicKey: curve.getPublicKey('base64url'), privateKey: privateKey.toString('base64url') };
}
