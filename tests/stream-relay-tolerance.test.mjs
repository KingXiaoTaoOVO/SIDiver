import assert from 'node:assert/strict'
import test from 'node:test'
import { infer } from '../desktop/vision.mjs'

const config = { token: 'test', responses: 'https://relay.example/v1/responses', model: 'relay-model' }
const task = {
  goal: 'Click the target',
  config: { desktop: true, speed: 'fast' },
  history: [],
  memory: [],
  rounds: 1,
  onStreamAction() {},
}
const click = { name: 'click', x: 420, y: 700 }
const actionText = JSON.stringify({ actions: [click], note: 'ok', message: 'clicked' })
const headers = { 'Content-Type': 'text/event-stream; charset=utf-8' }
const packet = (event) => 'data: ' + JSON.stringify(event) + '\n\n'
const complete = (text) => ({
  type: 'response.completed',
  response: {
    status: 'completed',
    usage: { input_tokens: 12, output_tokens: 4 },
    output: [
      { type: 'reasoning', summary: [{ type: 'summary_text', text: 'thinking' }] },
      {
        type: 'message',
        role: 'assistant',
        content: [
          { type: 'output_text', text: '  ' },
          { type: 'output_text', text: text + '\n' },
        ],
      },
    ],
  },
})

test('Responses relays tolerate trimmed done text, reasoning items, empty text parts, and trailing [DONE]', async () => {
  const events = [
    { type: 'response.created', sequence_number: 0, response: { id: 'resp_1', status: 'in_progress' } },
    { type: 'response.output_text.delta', sequence_number: 1, item_id: 'msg_1', delta: actionText.slice(0, 20) },
    { type: 'response.output_text.delta', sequence_number: 2, item_id: 'msg_1', delta: actionText.slice(20) },
    { type: 'response.output_text.done', sequence_number: 3, item_id: 'msg_1', text: actionText + ' \n' },
    { ...complete(actionText), sequence_number: 4 },
  ]
  const stream = events.map(packet).join('') + 'data: [DONE]\n\n'
  const previews = []
  const result = await infer(
    config,
    { ...task, onStreamAction: (action) => previews.push(action) },
    '',
    new AbortController().signal,
    () => new Response(stream, { headers }),
  )
  assert.deepEqual(result, [click])
  assert.deepEqual(previews, [click])
})

test('Responses relays that emit only output_text.done still yield a valid plan', async () => {
  const events = [
    { type: 'response.created', sequence_number: 0, response: { id: 'resp_2', status: 'in_progress' } },
    { type: 'response.output_text.done', sequence_number: 1, item_id: 'msg_2', text: actionText },
    { ...complete(actionText), sequence_number: 2 },
  ]
  const result = await infer(config, task, '', new AbortController().signal, () =>
    new Response(events.map(packet).join(''), { headers }),
  )
  assert.deepEqual(result, [click])
})

test('Responses stream quota errors surface an actionable message without leaking provider text', async () => {
  const stream =
    packet({
      type: 'error',
      error: { type: 'rate_limit_exceeded', message: 'api key 5小时限额已用完 key-must-stay-private' },
    })
  await assert.rejects(
    infer(config, task, '', new AbortController().signal, () => new Response(stream, { headers })),
    (error) => error.message === 'API 额度已用完，请等待额度恢复或更换 API Key',
  )
  assert.equal(stream.includes('key-must-stay-private'), true)
})