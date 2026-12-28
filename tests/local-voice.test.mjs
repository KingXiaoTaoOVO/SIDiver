import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AdaptiveVad,
  TranscriptEcho,
  cleanTranscript,
  goalsMatch,
  isNoiseTranscript,
  isStopUtterance,
  normalizeMicPrefs,
} from '../desktop/live/local-voice.mjs'
import { isLocalLiveSequence } from '../desktop/live/tools.mjs'
import { createSapiSynthesizer } from '../desktop/live/sapi-tts.mjs'

test('normalizeMicPrefs clamps endpoint, validates sensitivity and boolean toggles', () => {
  assert.deepEqual(normalizeMicPrefs({ endpointMs: 50, sensitivity: 'weird', bargeIn: false }), {
    sensitivity: 'normal',
    endpointMs: 160,
    bargeIn: false,
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    hotwordsEnabled: true,
  })
  assert.equal(normalizeMicPrefs({ endpointMs: 9999 }).endpointMs, 900)
  assert.equal(normalizeMicPrefs({ echoCancellation: false, hotwordsEnabled: false }).echoCancellation, false)
  assert.equal(normalizeMicPrefs({}, { endpointMs: 500 }).endpointMs, 500)
})

test('cleanTranscript strips noise tags and filler prefixes', () => {
  assert.equal(cleanTranscript('  <|zh|>  [music] 嗯，点击保存按钮  '), '点击保存按钮')
  assert.equal(cleanTranscript('【咳嗽】'), '')
  assert.equal(isNoiseTranscript('[music] <|zh|>'), true)
  assert.equal(isNoiseTranscript('嗯嗯'), true)
  assert.equal(isNoiseTranscript('um'), true)
  assert.equal(isNoiseTranscript('点击保存'), false)
})

test('isStopUtterance matches whole-utterance stop words only', () => {
  for (const phrase of ['停止', '停下', '请停止', 'SIDiver 停止', '别说了', '停停停', '算了', 'stop', 'Stop it', 'never mind', '取消']) {
    assert.equal(isStopUtterance(phrase), true, phrase)
  }
  for (const phrase of ['停止计时器', 'stop the timer', '取消订单', '点击停止按钮', '请点击保存按钮']) {
    assert.equal(isStopUtterance(phrase), false, phrase)
  }
})

test('TranscriptEcho drops exact repeats and long bleed but protects short user commands', () => {
  const now = 10_000
  const echo = new TranscriptEcho()
  echo.add('好的我来帮你点击保存按钮', { at: now, durationMs: 3000 })
  assert.equal(echo.isEcho('点击保存按钮', { activeTts: true, now: now + 500 }), false)
  assert.equal(echo.isEcho('保存按钮', { activeTts: true, now: now + 500 }), false)
  assert.equal(echo.isEcho('好的我来帮你点击保存按钮', { activeTts: true, now: now + 500 }), true)
  assert.equal(echo.isEcho('停止', { activeTts: true, now: now + 500 }), false)

  const short = new TranscriptEcho()
  short.add('完成', { at: now, durationMs: 500 })
  assert.equal(short.isEcho('完成', { activeTts: false, now: now + 2200 }), true)
  assert.equal(short.isEcho('完成', { activeTts: false, now: now + 4000 }), false)

  const long = new TranscriptEcho()
  long.add('请先打开设置页面然后点击保存按钮再返回主界面', { at: now, durationMs: 4000 })
  assert.equal(long.isEcho('请先打开设置页面然后点击保存按钮再返回主界面', { activeTts: true, now: now + 1000 }), true)
  assert.equal(long.isEcho('点击保存按钮', { activeTts: true, now: now + 1000 }), false)
})

test('goalsMatch accepts prefix growth and amendments but rejects different goals', () => {
  assert.equal(goalsMatch('打开记事本', '打开记事本并输入'), true)
  assert.equal(goalsMatch('点击保存按钮', '点击保存按钮然后'), true)
  assert.equal(goalsMatch('点击保存', '点击取消'), false)
  assert.equal(goalsMatch('打开设置', '换个任务'), false)
})

test('isLocalLiveSequence batches safe multi-step input and rejects risky batches', () => {
  assert.equal(isLocalLiveSequence([
    { name: 'click', x: 1, y: 2 },
    { name: 'key', key: 'primary+a' },
    { name: 'type', text: 'hello' },
    { name: 'key', key: 'enter' },
    { name: 'done', text: '完成' },
  ]), true)
  assert.equal(isLocalLiveSequence([{ name: 'click', x: 1, y: 2 }, { name: 'click', x: 3, y: 4 }]), false)
  assert.equal(isLocalLiveSequence([{ name: 'type', text: 'hi' }, { name: 'click', x: 1, y: 2 }]), false)
  assert.equal(isLocalLiveSequence([{ name: 'done' }, { name: 'click', x: 1, y: 2 }]), false)
  assert.equal(isLocalLiveSequence([]), false)
})

function sine(ms, sampleRate = 16000, amplitude = 0.08, freq = 300) {
  const out = new Float32Array(Math.round((sampleRate * ms) / 1000))
  for (let i = 0; i < out.length; i++) out[i] = Math.sin((2 * Math.PI * freq * i) / sampleRate) * amplitude
  return out
}

test('AdaptiveVad detects speech onset, silence endpoint and ignores constant DC', () => {
  const vad = new AdaptiveVad({ sensitivity: 'normal', endpointMs: 380 })
  // Pure DC / constant input must never count as speech.
  const quiet = vad.push(new Float32Array(3200).fill(0.02))
  assert.equal(quiet.started, false)
  assert.equal(quiet.speechActive, false)

  let started = false
  let bargeStarted = false
  const speech = sine(520)
  for (let off = 0; off < speech.length; off += 160) {
    const res = vad.push(speech.subarray(off, Math.min(speech.length, off + 160)))
    if (res.started) started = true
    if (res.bargeStarted) bargeStarted = true
  }
  assert.equal(started, true)
  assert.equal(bargeStarted, true)
  assert.equal(vad.speechActive, true)

  let ended = false
  const sil = new Float32Array(16000 * 0.7)
  for (let off = 0; off < sil.length; off += 160) {
    const res = vad.push(sil.subarray(off, Math.min(sil.length, off + 160)))
    if (res.ended) ended = true
  }
  assert.equal(ended, true)
  assert.equal(vad.speechActive, false)
})

test('AdaptiveVad keeps detecting a long vowel from mic start without learning speech as noise floor', () => {
  const vad = new AdaptiveVad({ sensitivity: 'normal', endpointMs: 380 })
  const speech = sine(2400)
  let started = false
  for (let off = 0; off < speech.length; off += 160) {
    const res = vad.push(speech.subarray(off, Math.min(speech.length, off + 160)))
    if (res.started) started = true
    if (res.ended) assert.fail('continuous speech must not endpoint mid-utterance')
  }
  assert.equal(started, true)
  assert.equal(vad.speechActive, true)
  const quiet = vad.push(new Float32Array(16000 * 0.55))
  assert.equal(quiet.ended, true)
})

test('Windows warm SAPI synthesizer returns real 16k PCM quickly and recovers after abort', { skip: process.platform !== 'win32' }, async () => {
  const speak = createSapiSynthesizer({ platform: process.platform, readyTimeoutMs: 12000 })
  try {
    speak.warm()
    const first = await speak('你好，请点击保存按钮。', undefined, { language: 'zh' })
    assert.ok(Buffer.isBuffer(first) && first.length > 2000, 'first synthesis should return PCM')
    const second = await speak('已完成操作。', undefined, { language: 'zh' })
    assert.ok(Buffer.isBuffer(second) && second.length > 1000, 'second synthesis should reuse warm worker')

    const controller = new AbortController()
    const longText = '请帮我把这个窗口里的内容仔细检查一遍然后再点击右下角的保存按钮并确认所有设置都已经正确应用。'.repeat(3)
    const pending = speak(longText, controller.signal, { language: 'zh' })
    setTimeout(() => controller.abort(), 5)
    await assert.rejects(pending, { name: 'AbortError' })
    const recovered = await speak('好了。', undefined, { language: 'zh' })
    assert.ok(Buffer.isBuffer(recovered) && recovered.length > 500, 'worker should lazily restart after abort')
  } finally {
    speak.close()
  }
})