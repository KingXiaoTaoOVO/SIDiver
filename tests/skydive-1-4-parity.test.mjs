import test from 'node:test'
import assert from 'node:assert/strict'
import { action } from '../src/actions.mjs'
import { infer } from '../desktop/vision.mjs'
import { executionSettings } from '../desktop/native-route.mjs'
import { DEFAULT_FRAME_INTERVAL_MS, FASTEST_FRAME_INTERVAL_MS, liveFrameSettings, liveOptions } from '../desktop/live/index.mjs'
import { qwenConfig } from '../desktop/live/config.mjs'
import { isSummaryCommand, isUndoCommand, summarizeLastTask, undoDoneText } from '../src/quick-command.mjs'

test('action speed is stored independently from perception speed', () => {
  const runtime = { platform: 'win32', env: {} }
  const deliberate = executionSettings(
    { mode: 'local', desktop: false, speed: 'fast', actionSpeed: 'deliberate' },
    {},
    false,
    false,
    runtime,
  )
  assert.equal(deliberate.speed, 'fast')
  assert.equal(deliberate.actionSpeed, 'deliberate')
  const balanced = executionSettings(
    { mode: 'local', desktop: false, speed: 'slow', actionSpeed: 'balanced' },
    {},
    false,
    false,
    runtime,
  )
  assert.equal(balanced.speed, 'slow')
  assert.equal(balanced.actionSpeed, 'balanced')
  assert.equal(
    executionSettings({ mode: 'local', desktop: false, actionSpeed: 'warp' }, {}, false, false, runtime).actionSpeed,
    null,
    'unknown action speed values fall back to the legacy speed',
  )
})

test('live speed chooses a safe fastest cadence for Gemini and Qwen', () => {
  const qwenLive = qwenConfig({ DASHSCOPE_API_KEY: 'test-only', DASHSCOPE_WORKSPACE_ID: 'ws-123' })
  assert.equal(qwenLive.frameIntervalMs, 1000)
  const qwenDefault = liveOptions({ qwenLive }, { provider: 'qwen', inputMode: 'text' })
  const qwenFastest = liveOptions({ qwenLive }, { provider: 'qwen', inputMode: 'text', liveSpeed: 'fastest' })
  assert.equal(qwenDefault.frameIntervalMs, 1000)
  assert.equal(qwenFastest.frameIntervalMs, FASTEST_FRAME_INTERVAL_MS)
  assert.equal(FASTEST_FRAME_INTERVAL_MS, 500)

  const geminiLive = { geminiKey: 'gem-key', geminiLiveModel: 'gemini-live-test' }
  assert.equal(liveOptions(geminiLive, {}, null, null).frameIntervalMs, 1000)
  assert.equal(liveOptions(geminiLive, { liveSpeed: 'fastest' }, null, null).frameIntervalMs, 500)
  // Shared live frame settings cover OpenAI Realtime as well as Gemini Live.
  assert.deepEqual(liveFrameSettings({ liveSpeed: 'default' }), {
    frameIntervalMs: DEFAULT_FRAME_INTERVAL_MS,
    tagOptions: undefined,
  })
  assert.deepEqual(liveFrameSettings({ liveSpeed: 'fastest' }), {
    frameIntervalMs: FASTEST_FRAME_INTERVAL_MS,
    tagOptions: { width: 1280, height: 720, quality: 82 },
  })
  // Env-configured 2 FPS Qwen stays at 500 ms even in fastest mode.
  const fastQwen = qwenConfig({ DASHSCOPE_API_KEY: 'test-only', DASHSCOPE_WORKSPACE_ID: 'ws-123', LIVE_VIDEO_FPS: '2' })
  assert.equal(liveOptions({ qwenLive: fastQwen }, { provider: 'qwen', liveSpeed: 'fastest' }).frameIntervalMs, 500)
})

test('natural-language undo and summary commands stay exact', () => {
  for (const phrase of ['撤销', '撤销刚才的操作', '撤销上一步', '撤回刚才的', 'undo', 'undo that', 'Undo last step', 'deshacer', 'deshaz eso']) {
    assert.equal(isUndoCommand(phrase), true, phrase)
  }
  for (const phrase of ['撤销微信里的消息', 'undo the last email', 'deshaz la tarea de archivos', '你做了什么', '']) {
    assert.equal(isUndoCommand(phrase), false, phrase)
  }
  for (const phrase of ['你做了什么', '你刚才做了什么？', '刚才干了啥', '操作摘要', 'what did you do', 'What have you done?', 'what just happened', 'qué hiciste', 'resumen de la última tarea']) {
    assert.equal(isSummaryCommand(phrase), true, phrase)
  }
  for (const phrase of ['帮我看看这个按钮是做什么的', 'what does this button do', '撤销', '']) {
    assert.equal(isSummaryCommand(phrase), false, phrase)
  }
})

test('task summaries are localized and never expose sensitive input', () => {
  const last = {
    appHint: 'Notepad',
    steps: [
      { name: 'click', target: 'Save' },
      { name: 'type', target: 'Password', text: 'super-secret-value', sensitiveFocused: true },
      { name: 'type', target: 'Notes', text: 'private draft text' },
      { name: 'scroll', dy: 500 },
    ],
  }
  const zh = summarizeLastTask(last, { phase: 'done' }, { undoLabel: '/undo', language: 'zh' })
  assert.match(zh, /最近任务/)
  assert.match(zh, /点击「Save」/)
  assert.match(zh, /敏感输入（已隐藏）/)
  assert.match(zh, /滚动/)
  assert.match(zh, /Notepad/)
  assert.match(zh, /撤销/)
  assert.doesNotMatch(zh, /super-secret-value|private draft text/)

  for (const language of ['en', 'es']) {
    const text = summarizeLastTask(last, { phase: 'done' }, { undoLabel: '/undo', language })
    assert.doesNotMatch(text, /[\u4e00-\u9fff]/, language)
    assert.doesNotMatch(text, /super-secret-value|private draft text/)
    assert.match(text, /Notepad/)
  }
  assert.equal(summarizeLastTask(null, { phase: 'idle' }, { language: 'zh' }), '最近任务: 还没有已完成的任务。')
  assert.equal(summarizeLastTask(null, { phase: 'idle' }, { language: 'en' }), 'Recent task: No completed task yet.')
  assert.equal(undoDoneText('zh'), '已撤销上一步操作。')
  assert.equal(undoDoneText('en'), 'Undid the last step.')
  assert.equal(undoDoneText('es'), 'Se deshizo el último paso.')
})

test('Responses streaming tolerates commentary items, empty parts, and trailing whitespace', async () => {
  const payload = '{"actions":[{"name":"click","x":120,"y":240}]}'
  const sse = [
    { type: 'response.output_text.delta', delta: payload },
    { type: 'response.output_text.done', text: payload + '\n' },
    {
      type: 'response.completed',
      response: {
        status: 'completed',
        output: [
          { type: 'reasoning', summary: [] },
          { type: 'message', phase: 'commentary', content: [{ type: 'output_text', text: 'Checking target' }] },
          {
            type: 'message',
            phase: 'final_answer',
            content: [
              { type: 'output_text', text: '' },
              { type: 'output_text', text: payload + '\n' },
            ],
          },
        ],
      },
    },
  ]
    .map((event) => 'data: ' + JSON.stringify(event) + '\n\n')
    .join('')
  const preview = []
  const actions = await infer(
    { token: 'test-only', model: 'gpt-6.3-astra', responses: 'https://api.openai.com/v1/responses' },
    {
      goal: 'Click the button',
      config: { desktop: true, speed: 'fast', incremental: true },
      history: [],
      memory: [],
      rounds: 1,
      onStreamAction: (a) => preview.push(a),
    },
    'data:image/jpeg;base64,AAAA',
    new AbortController().signal,
    async () => new Response(sse, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } }),
  )
  assert.deepEqual(actions, [{ name: 'click', x: 120, y: 240 }])
  assert.deepEqual(preview, actions)
})

test('annotation palette accepts the added named colors and keeps a safe fallback', () => {
  for (const color of ['yellow', 'orange', 'purple', 'pink', 'cyan', 'gray']) {
    const mark = action({ name: 'mark', x: 500, y: 500, width: 120, height: 80, color, label: color })
    assert.equal(mark.color, color)
  }
  assert.equal(action({ name: 'mark', x: 500, y: 500, width: 120, height: 80, color: 'magenta' }).color, 'blue')
})