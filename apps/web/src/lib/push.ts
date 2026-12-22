import { api } from './api';

export type AlertState = 'unsupported' | 'blocked' | 'on' | 'off';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function alertState(): Promise<AlertState> {
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ? 'on' : 'off';
}

/** Asks the browser for permission (only ever after a tap) and gives the address of this browser to our server. */
export async function turnOnAlerts(): Promise<AlertState> {
  if ((await Notification.requestPermission()) !== 'granted') return alertState();
  const registration = await navigator.serviceWorker.ready;
  const { publicKey } = await api<{ publicKey: string }>('/push/public-key');
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  try {
    const { endpoint, keys } = subscription.toJSON();
    await api('/push/subscribe', { endpoint, keys });
  } catch (err) {
    await subscription.unsubscribe(); // or the button would say "on" while the server knows nothing
    throw err;
  }
  return 'on';
}

export async function turnOffAlerts(): Promise<AlertState> {
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await api('/push/subscribe', { endpoint: subscription.endpoint }, 'DELETE');
    await subscription.unsubscribe();
  }
  return 'off';
}
