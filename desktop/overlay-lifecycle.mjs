// Keep the full-screen transparent annotation overlay out of the compositor
// when there is nothing to draw. A permanently visible transparent window
// forces extra composition on Windows and can slow desktop capture; this state
// machine mirrors the overlay renderer so the window is shown only for active
// annotations, preview marks, a pointer, or control numbers.
export function createOverlayLifecycle({
  onChange = () => {},
  onPointerFade = () => {},
  clickFadeMs = 500,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  let annotations = false
  let preview = false
  let pointer = false
  let pointerState = ''
  let numbers = false
  let timer = null
  let visible = false

  function stopTimer() {
    if (timer != null) clearTimer(timer)
    timer = null
  }

  function refresh() {
    const next = annotations || preview || pointer || numbers
    if (next === visible) return
    visible = next
    onChange(visible)
  }

  function note(action) {
    if (!action || typeof action !== 'object' || action.name === 'overlayVisibility') return
    if (action.name === 'clear') {
      annotations = preview = pointer = numbers = false
      pointerState = ''
      stopTimer()
    } else if (action.name === 'clearPreview') {
      preview = pointer = false
      pointerState = ''
      stopTimer()
    } else if (action.name === 'clearControlNumbers') {
      numbers = false
    } else if (action.name === 'controlNumbers') {
      numbers = Array.isArray(action.items) && action.items.length > 0
    } else if (action.name === 'pointer') {
      stopTimer()
      pointer = action.state !== 'clear'
      pointerState = pointer ? String(action.state || '') : ''
      if (action.state === 'click' && clickFadeMs > 0) {
        timer = setTimer(() => {
          timer = null
          // Only fade the transient click pulse; a newer pointer action wins.
          if (pointerState !== 'click') return
          pointer = false
          pointerState = ''
          refresh()
          onPointerFade()
        }, clickFadeMs)
        timer?.unref?.()
      }
    } else if (action.preview) {
      preview = true
    } else {
      annotations = true
    }
    refresh()
  }

  function reset() {
    stopTimer()
    annotations = preview = pointer = numbers = false
    pointerState = ''
    visible = false
  }

  return {
    note,
    reset,
    get visible() {
      return visible
    },
    status: () => ({ annotations, preview, pointer, numbers, visible }),
  }
}