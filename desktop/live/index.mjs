import { LiveSession } from './session.mjs'
import { QwenRealtime } from './providers/qwen.mjs'
import { tagLiveFrame } from '../landmarks.mjs'

export const FASTEST_FRAME_INTERVAL_MS = 500
export const DEFAULT_FRAME_INTERVAL_MS = 1000
const FASTEST_TAG_OPTIONS = Object.freeze({ width: 1280, height: 720, quality: 82 })

function isFastest(options) {
  return options?.liveSpeed === 'fastest'
}

export function liveFrameSettings(options) {
  const fastest = isFastest(options)
  return {
    frameIntervalMs: fastest ? FASTEST_FRAME_INTERVAL_MS : DEFAULT_FRAME_INTERVAL_MS,
    tagOptions: fastest ? FASTEST_TAG_OPTIONS : undefined,
  }
}

export function liveOptions(config, options, nativeImage, capture, tagFrame) {
  const fastest = isFastest(options)
  const tag = tagFrame ?? ((frame, id, opts) => tagLiveFrame(nativeImage, frame, id, opts))
  if (options.provider === 'qwen') {
    const settings = config.qwenLive
    if (!settings) throw Error('请先配置 DASHSCOPE_API_KEY')
    const inputMode = options.inputMode ?? settings.inputMode
    if (!settings.modes.includes(inputMode)) throw Error('不支持的千问输入方式')
    const { apiKey, model, endpoint, frameIntervalMs, width, height, quality, voice, audioOutput } = settings
    return {
      apiKey,
      model,
      frameIntervalMs: fastest
        ? Math.min(frameIntervalMs, FASTEST_FRAME_INTERVAL_MS)
        : frameIntervalMs,
      endpoint: endpoint + '?model=' + encodeURIComponent(model),
      protocol: new QwenRealtime({ inputMode, voice, audioOutput }, capture),
      tagFrame: (frame, id) => tag(frame, id, { width, height, quality }),
    }
  }
  if (options.provider && options.provider !== 'gemini') throw Error('未知的实时模型')
  if (!config.geminiKey) throw Error('Gemini Live 需要先配置 Gemini API 密钥')
  if (!config.geminiLiveModel) throw Error('Gemini Live 模型名称无效')
  const { frameIntervalMs, tagOptions } = liveFrameSettings(options)
  return {
    apiKey: config.geminiKey,
    model: config.geminiLiveModel,
    frameIntervalMs,
    tagFrame: (frame, id) => tag(frame, id, tagOptions),
  }
}

export { LiveSession }
export { LIVE_INPUT_SAMPLE_RATE } from './session.mjs'
export { submitLiveProposal } from './tools.mjs'
