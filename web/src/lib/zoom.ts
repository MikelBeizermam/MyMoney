/**
 * Keeps the app at a fixed scale, like a native app.
 *
 * iOS Safari ignores `user-scalable=no` in the viewport tag, so pinch and double-tap zoom
 * is blocked here as well. Double-tap zoom is disabled in CSS (`touch-action: manipulation`)
 * and focus zoom on inputs by keeping their font size at 16px.
 */
export function lockZoom() {
  // Pinch (Safari's proprietary gesture events).
  const stop = (e: Event) => e.preventDefault()
  document.addEventListener('gesturestart', stop, { passive: false })
  document.addEventListener('gesturechange', stop, { passive: false })
  document.addEventListener('gestureend', stop, { passive: false })

  // Pinch with two fingers on browsers that report it through touch events.
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1) e.preventDefault()
    },
    { passive: false },
  )
}
