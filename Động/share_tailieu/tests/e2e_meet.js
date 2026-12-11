const { chromium } = require('playwright')

const BASE = process.env.BASE || 'http://localhost:5500'
const ROOM = 'EduShare-e2e-' + Date.now()
const RELAY = process.env.RELAY === '1'

async function openPeer(browser, label) {
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1200, height: 800 } })
  const page = await ctx.newPage()
  const logs = []
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) logs.push(`[${label}] ${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => logs.push(`[${label}] PAGEERROR: ${e.message}`))
  if (RELAY) {
    // Ép mọi RTCPeerConnection chỉ dùng TURN relay để kiểm tra đường relay
    await page.addInitScript(() => {
      const Orig = window.RTCPeerConnection
      window.RTCPeerConnection = function (cfg) {
        return new Orig({ ...(cfg || {}), iceTransportPolicy: 'relay' })
      }
      window.RTCPeerConnection.prototype = Orig.prototype
    })
  }
  await page.addInitScript(() => {
    const Orig = window.RTCPeerConnection
    window.__pcs = []
    window.RTCPeerConnection = function (cfg) {
      const pc = new Orig(cfg)
      window.__pcs.push(pc)
      return pc
    }
    window.RTCPeerConnection.prototype = Orig.prototype
  })
  await page.goto(`${BASE}/?meet=${ROOM}`)
  return { ctx, page, logs }
}

async function inspect(page) {
  return page.evaluate(async () => {
    const pcs = window.__pcs || []
    const out = []
    for (const pc of pcs) {
      if (pc.connectionState === 'closed') continue
      let inAudio = 0
      let inVideo = 0
      let pair = ''
      const stats = await pc.getStats()
      stats.forEach((r) => {
        if (r.type === 'inbound-rtp' && r.kind === 'audio') inAudio += r.bytesReceived || 0
        if (r.type === 'inbound-rtp' && r.kind === 'video') inVideo += r.bytesReceived || 0
        if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') {
          const l = stats.get(r.localCandidateId)
          const rm = stats.get(r.remoteCandidateId)
          pair = `${l?.candidateType}->${rm?.candidateType}`
        }
      })
      out.push({ conn: pc.connectionState, ice: pc.iceConnectionState, sig: pc.signalingState, inAudio, inVideo, pair })
    }
    const audios = [...document.querySelectorAll('audio.meet-remote-audio')].map((a) => ({
      paused: a.paused,
      muted: a.muted,
      tracks: a.srcObject ? a.srcObject.getAudioTracks().map((t) => t.readyState) : [],
    }))
    const tiles = [...document.querySelectorAll('.meet-tile')].map((t) => ({
      cls: t.className.replace(/\s+/g, ' ').trim(),
      name: t.querySelector('.meet-tile-name')?.textContent,
      video: (() => {
        const v = t.querySelector('video')
        return v ? { w: v.videoWidth, h: v.videoHeight, paused: v.paused } : null
      })(),
      badge: t.querySelector('.meet-conn-badge')?.textContent || '',
    }))
    const err = document.querySelector('.meeting-error')?.textContent || ''
    return { pcs: out, audios, tiles, err }
  })
}

;(async () => {
  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
      '--auto-select-desktop-capture-source=Entire screen',
      '--auto-accept-this-tab-capture',
    ],
  })
  const a = await openPeer(browser, 'A')
  await a.page.waitForTimeout(2500)
  const b = await openPeer(browser, 'B')
  await b.page.waitForTimeout(9000)
  const ra = await inspect(a.page)
  const rb = await inspect(b.page)
  console.log('MODE', RELAY ? 'RELAY-ONLY' : 'DEFAULT', 'ROOM', ROOM)
  console.log('A', JSON.stringify(ra, null, 1))
  console.log('B', JSON.stringify(rb, null, 1))
  if (process.env.STEPS === '1') {
    const click = (p, label) => p.locator('.meet-ctrl', { hasText: label }).first().click()
    const remoteTile = (p) =>
      p.evaluate(() => {
        const t = [...document.querySelectorAll('.meet-tile:not(.self)')][0]
        const v = t?.querySelector('video')
        return {
          cls: t?.className.replace(/\s+/g, ' '),
          mic: !!t?.querySelector('.meet-mic-badge'),
          w: v?.videoWidth || 0,
          present: !!document.querySelector('.meet-present-stage video'),
          presentW: document.querySelector('.meet-present-stage video')?.videoWidth || 0,
          caption: document.querySelector('.meet-present-caption')?.textContent || '',
        }
      })
    await click(a.page, 'Camera')
    await a.page.waitForTimeout(2000)
    console.log('B thấy A sau khi A TẮT cam:', JSON.stringify(await remoteTile(b.page)))
    await click(a.page, 'Camera')
    await a.page.waitForTimeout(3000)
    console.log('B thấy A sau khi A BẬT lại cam:', JSON.stringify(await remoteTile(b.page)))
    await click(a.page, 'Micro')
    await a.page.waitForTimeout(1500)
    console.log('B thấy A sau khi A tắt mic:', JSON.stringify(await remoteTile(b.page)))
    await click(a.page, 'Trình bày')
    await a.page.waitForTimeout(4000)
    console.log('B thấy A đang trình chiếu:', JSON.stringify(await remoteTile(b.page)))
    console.log('A error banner:', await a.page.evaluate(() => document.querySelector('.meeting-error')?.textContent || ''))
    await b.page.screenshot({ path: __dirname + '/peerB_share.png' })
    await click(a.page, 'Dừng chiếu')
    await a.page.waitForTimeout(2500)
    console.log('B thấy A sau khi DỪNG trình chiếu:', JSON.stringify(await remoteTile(b.page)))
  }
  await a.page.screenshot({ path: __dirname + `/peerA${RELAY ? '_relay' : ''}.png` })
  await b.page.screenshot({ path: __dirname + `/peerB${RELAY ? '_relay' : ''}.png` })
  console.log('LOGS\n' + [...a.logs, ...b.logs].slice(0, 40).join('\n'))
  await browser.close()
})().catch((e) => {
  console.error('E2E_FAIL', e)
  process.exit(1)
})
