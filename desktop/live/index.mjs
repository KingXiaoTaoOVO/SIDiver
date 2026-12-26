import { LiveSession } from './session.mjs'
import { QwenRealtime } from './providers/qwen.mjs'
import { tagLiveFrame } from '../landmarks.mjs'

export const FASTEST_FRAME_INTERVAL_MS = 500
const DEFAULT_FRAME_INTERVAL_MS = 1000

function isFastest(options) {
  return options?.liveSpeed === 'fastest'
}

export function liveOptions(config, options, nativeImage, capture) {
  const fastest = isFastest(options)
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
      tagFrame: (frame, id) => tagLiveFrame(nativeImage, frame, id, { width, height, quality }),
    }
  }
  if (options.provider && options.provider !== 'gemini') throw Error('未知的实时模型')
  if (!config.geminiKey) throw Error('Gemini Live 需要先配置 Gemini API 密钥')
  if (!config.geminiLiveModel) throw Error('Gemini Live 模型名称无效')
  return {
    apiKey: config.geminiKey,
    model: config.geminiLiveModel,
    frameIntervalMs: fastest ? FASTEST_FRAME_INTERVAL_MS : DEFAULT_FRAME_INTERVAL_MS,
    tagFrame: (frame, id) =>
      tagLiveFrame(nativeImage, frame, id, fastest ? { width: 1280, height: 720, quality: 82 } : undefined),
  }
}

export { LiveSession }
export { LIVE_INPUT_SAMPLE_RATE } from './session.mjs'
export { submitLiveProposal } from './tools.mjs'
