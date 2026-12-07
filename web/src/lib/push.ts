import { supabase } from './supabase'

/** Public half of the VAPID key pair (the private half is in Supabase Vault). */
const VAPID_PUBLIC_KEY = 'BCCMBrcFFpes7GX38nHMGRBrQsKU4kmeI-CBU3SMFS2GT21hmFuqPd2E2lQZYrjFCUec5Vt10rWeyWtJoEO2glI'
const SW_URL = `${import.meta.env.BASE_URL}sw.js`

export type PushStatus =
  | 'unsupported' // this browser can't receive web push at all
  | 'needs-home-screen' // iPhone: only works when opened from the home-screen icon
  | 'denied' // the user blocked notifications for the app
  | 'off'
  | 'on'

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

function supported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration(SW_URL)
  return (await reg?.pushManager.getSubscription()) ?? null
}

export async function getPushStatus(): Promise<PushStatus> {
  if (isIOS() && !isStandalone()) return 'needs-home-screen'
  if (!supported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  if (Notification.permission !== 'granted') return 'off'
  return (await currentSubscription()) ? 'on' : 'off'
}

/** Must be called straight from a tap: iOS only shows the permission prompt for a user action. */
export async function enablePush(): Promise<PushStatus> {
  if (!supported()) return 'unsupported'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'

  const reg = await navigator.serviceWorker.register(SW_URL, { scope: import.meta.env.BASE_URL })
  await navigator.serviceWorker.ready
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(VAPID_PUBLIC_KEY) }))

  const json = sub.toJSON()
  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      endpoint: sub.endpoint,
      p256dh: json.keys?.p256dh ?? '',
      auth: json.keys?.auth ?? '',
      user_agent: navigator.userAgent.slice(0, 300),
    },
    { onConflict: 'endpoint' },
  )
  if (error) throw new Error('שמירת המכשיר להתראות נכשלה. נסה שוב.')
  return 'on'
}

export async function disablePush(): Promise<PushStatus> {
  const sub = await currentSubscription()
  if (sub) {
    await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
    await sub.unsubscribe()
  }
  return 'off'
}

export async function sendTestPush() {
  const { data, error } = await supabase.functions.invoke('send-test-push')
  if (error) throw new Error('שליחת התראת הניסיון נכשלה.')
  return data as { sent: number }
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}
