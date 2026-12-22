// Browser smoke test for the Decision client bundle.
// Usage: node tools/smoke-client.mjs <dsh-web-url> <cdp-port>

const url = process.argv[2]
const port = process.argv[3] || '9333'
const clickText = process.argv[4] || ''
if (!url) throw new Error('Pass the DSH Web URL, including its token.')

const target = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json()
const socket = new WebSocket(target.webSocketDebuggerUrl)
const pending = new Map()
const errors = []
let nextId = 1

const opened = new Promise((resolve, reject) => {
  socket.onopen = resolve
  socket.onerror = reject
})

socket.onmessage = event => {
  const message = JSON.parse(event.data)
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id)
    pending.delete(message.id)
    if (message.error) reject(new Error(message.error.message))
    else resolve(message.result)
    return
  }
  if (message.method === 'Runtime.exceptionThrown') {
    const details = message.params?.exceptionDetails
    errors.push(`exception: ${details?.text || ''} ${details?.exception?.description || ''}`.trim())
  }
  if (message.method === 'Log.entryAdded') {
    const entry = message.params?.entry
    if (entry?.level === 'error') errors.push(`log: ${entry.text}`)
  }
}

function send(method, params = {}) {
  const id = nextId++
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    socket.send(JSON.stringify({ id, method, params }))
  })
}

await opened
await send('Runtime.enable')
await send('Log.enable')
await send('Page.enable')
await new Promise(resolve => setTimeout(resolve, 6000))
for (const step of clickText.split(';;').filter(Boolean)) {
  await send('Runtime.evaluate', {
    expression: `(() => {
      const wanted = ${JSON.stringify(step)}
      const button = [...document.querySelectorAll('button,[role=button],a')].find(item =>
        item.textContent.trim() === wanted || item.getAttribute('aria-label') === wanted)
      if (button) button.click()
      return Boolean(button)
    })()`,
    returnByValue: true,
  })
  await new Promise(resolve => setTimeout(resolve, 1200))
}
const result = await send('Runtime.evaluate', {
  expression: `(() => {
    const text = document.body.innerText || ''
    return {
      title: document.title,
      text: text.slice(0, 2500),
      loader: Boolean(window.__ModuleLoader__),
      dshBoot: Boolean(window.__DSH_BOOT__),
      buttons: [...document.querySelectorAll('button')].map(b => ({
        text: b.textContent.trim(),
        aria: b.getAttribute('aria-label'),
        title: b.getAttribute('title'),
      })).filter(item => item.text || item.aria || item.title).slice(0, 80),
    }
  })()`,
  returnByValue: true,
})
console.log(JSON.stringify(result.result.value, null, 2))
if (errors.length) {
  console.error(`runtime errors (${errors.length}):`)
  for (const error of errors.slice(0, 20)) console.error(error)
  process.exitCode = 1
}
socket.close()
