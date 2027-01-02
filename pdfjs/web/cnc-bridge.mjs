// Lightweight bridge between Mozilla PDF.js viewer.html and the parent Tool Library React app.
// Loaded as an external module to satisfy PDF.js strict Content-Security-Policy (script-src 'self').
const params = new URLSearchParams(window.location.search)
const requestedLocale = params.get('locale')

function applyRequestedLocale() {
  const opts = window.PDFViewerApplicationOptions
  if (!opts || !requestedLocale) return
  try {
    opts.set('localeProperties', { lang: requestedLocale })
  } catch {
    // ignore if option not supported
  }
}

function sendState(app) {
  if (window.parent === window) return
  try {
    window.parent.postMessage(
      {
        type: 'pdfjs-state',
        page: app.page || 1,
        totalPages: app.pagesCount || null,
        scale: app.pdfViewer?.currentScaleValue ?? null,
        rotation: app.pdfViewer?.pagesRotation ?? 0,
      },
      window.location.origin,
    )
  } catch {
    // ignore cross-origin postMessage errors
  }
}

function wireApp() {
  applyRequestedLocale()
  const app = window.PDFViewerApplication
  if (!app) {
    window.setTimeout(wireApp, 50)
    return
  }

  const attach = () => {
    const bus = app.eventBus
    if (!bus) return
    const emit = () => sendState(app)
    bus.on('pagesloaded', emit)
    bus.on('pagechanging', emit)
    bus.on('scalechanging', emit)
    bus.on('rotationchanging', emit)
    emit()
  }

  if (app.initializedPromise) {
    app.initializedPromise.then(attach).catch(() => {})
  } else {
    window.setTimeout(attach, 200)
  }

  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return
    const data = event.data
    if (!data || typeof data !== 'object') return
    if (data.type === 'pdfjs-goto' && typeof data.page === 'number' && data.page >= 1) {
      app.page = data.page
      sendState(app)
    } else if (data.type === 'pdfjs-zoom' && data.scale !== undefined) {
      if (app.pdfViewer) {
        app.pdfViewer.currentScaleValue = String(data.scale)
        sendState(app)
      }
    } else if (data.type === 'pdfjs-rotate' && typeof data.rotation === 'number') {
      if (app.pdfViewer) {
        app.pdfViewer.pagesRotation = data.rotation
        sendState(app)
      }
    }
  })
}

document.addEventListener('webviewerloaded', applyRequestedLocale, { once: true })
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', wireApp, { once: true })
} else {
  wireApp()
}
