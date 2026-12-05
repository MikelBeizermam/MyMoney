/**
 * Home-screen web apps on iOS keep the old page in memory (and in cache) after a deploy,
 * so a new version could take a long time to show up. When the app opens or comes back to
 * the foreground, fetch the latest index.html, and if it points to a different bundle,
 * load the new version. The URL gets a one-off query string so the cache can't serve the
 * old page again; a session flag makes sure this happens at most once per new version.
 */
const BUNDLE_RE = /<script[^>]+type="module"[^>]+src="([^"]+)"/
const ATTEMPT_KEY = 'mymoney-update-attempt'

function loadedBundle(): string | null {
  return document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')?.getAttribute('src') ?? null
}

export function startUpdateCheck() {
  if (import.meta.env.DEV) return
  const mine = loadedBundle()
  if (!mine) return

  let checking = false
  const check = async () => {
    if (checking || document.visibilityState !== 'visible') return
    checking = true
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}index.html?check=${Date.now()}`, { cache: 'no-store' })
      const latest = res.ok ? (await res.text()).match(BUNDLE_RE)?.[1] : undefined
      if (latest && latest !== mine) {
        let tried: string | null = null
        try { tried = sessionStorage.getItem(ATTEMPT_KEY) } catch { /* storage unavailable */ }
        if (tried !== latest) {
          try { sessionStorage.setItem(ATTEMPT_KEY, latest) } catch { /* storage unavailable */ }
          window.location.replace(`${window.location.pathname}?v=${Date.now()}${window.location.hash}`)
          return
        }
      }
    } catch {
      // Offline or blocked: try again next time the app comes to the foreground.
    }
    checking = false
  }

  void check()
  document.addEventListener('visibilitychange', () => void check())
  window.addEventListener('pageshow', () => void check())
}
