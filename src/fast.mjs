import { action } from './actions.mjs'
import { parseControlNumberCommand, shortcut, withdrawn } from './local.mjs'
import { quickPhrase } from './quick-phrases.mjs'
import { TLDS } from './tlds.mjs'

// Exact shortcuts only. The broad offline grammar must not swallow
// conditions or negate a user's model request ("scroll down if ...").
const point = /^(click|move|mark|circle|点击|移动|标注|圈出)\s*(-?\d+)\s*[,，]\s*(-?\d+)$/i
const more = /^(?:a (?:little|bit) more|scroll a little more|再多一点|再滚一点|再滚动一点)$/i
const again = /^(?:again|once more|one more time|keep going|keep scrolling|scroll more|再来一次|再滚一次|继续滚|重复)$/i
const anotherPage = /^(?:another (?:full )?(?:page|screen)|one more page|再翻一页)$/i
const copyScreen = /^(?:copy (?:the )?(?:screen|screenshot)(?: to (?:the )?clipboard)?|screenshot to clipboard|复制屏幕(?:截图)?(?:到剪贴板)?|复制截图|截屏到剪贴板)$/i
const quotedLabel = /^(click |circle |mark |点击|圈出|标注)\s*("[^"\n]*"|“[^”\n]*”|「[^」\n]*」)$/i

// The only two-step shortcut. Require a single matching pair and consume the
// whole command so a trailing condition or third action cannot be dropped.
const findQuery = /^(?:find then type "([^"“”「」]*)"|查找，然后输入“([^"“”「」]*)”)$/i

const chineseAddress = /^(?:请(?:帮我)?\s*)?(?:(在|用)\s*(?:Microsoft\s+)?Edge(?:\s*浏览器)?\s*(?:里|中)?\s*)?打开\s*(.+)$/i
const englishAddress = /^(?:please\s+)?open\s+(.+?)(?:\s+in\s+((?:Microsoft\s+)?Edge)(?:\s+browser)?)?$/i

// URL.parse silently encodes trailing instructions as part of a path. Only
// dispatch a single conservative ASCII token (or a percent-encoded address).
const delimiter = /[^a-z0-9._~:/?#\[\]@&=+%$*-]/i

function addressRequest(text) {
  const command = text.trim().replace(/[。！]$/, '')
  const chinese = chineseAddress.exec(command)
  const english = chinese ? null : englishAddress.exec(command)
  const address = chinese?.[2] ?? english?.[1] ?? ''
  return { address, edge: Boolean(chinese?.[1] ?? english?.[2]) }
}

export function withdrawnAddress(text) {
  const { address } = addressRequest(text)
  if (!/^(?:https?:\/\/|www\.)/i.test(address)) return false
  const tail = address.search(delimiter)
  return tail >= 0 && withdrawn(address.slice(tail))
}

function bareDomainAddress(address) {
  if (/^www\./i.test(address)) return null
  const host = address.split(/[/?#]/, 1)[0]
  const [domain, port, ...rest] = host.split(':')
  if (rest.length || (port && !/^\d{1,5}$/.test(port))) return null
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(domain)) return null
  const lower = domain.toLowerCase()
  // Preserve local app, document and reverse-DNS names: only real IANA TLDs
  // become links (Freefall open_links.py / tlds.py).
  if (lower.startsWith('com.') || lower.startsWith('org.') || lower.startsWith('net.') || lower.startsWith('io.'))
    if (domain.split('.').length >= 3) return null
  if (/\.(?:app|exe|txt|md|pdf|docx|xlsx)$/i.test(lower)) return null
  if (!TLDS.has(lower.slice(lower.lastIndexOf('.') + 1))) return null
  return 'https://' + address
}

export function browserAddress(text) {
  // Opensky phrasebook: "open browser" and its translations open the default
  // browser on the home page, without a model round-trip.
  const phrase = quickPhrase(text)
  if (phrase?.action === 'open' && phrase.text === 'browser')
    return { url: 'https://www.google.com/', edge: false }
  const { address, edge } = addressRequest(text)
  if (!address || address.length > 2048 || delimiter.test(address)) return null
  if (/%(?![a-f0-9]{2})|%(?:00|0a|0d)|[?]$/i.test(address)) return null
  const input = /^www\./i.test(address) ? 'https://' + address : address
  const target = /^https?:\/\//i.test(input) ? input : bareDomainAddress(address)
  if (!target) return null
  const url = URL.parse(target)
  if (!url || url.username || url.password) return null
  return { url: url.href, edge }
}

export function quickPlan(text, cfg, previous, now = performance.now()) {
  if (!cfg.desktop || !['vision', 'local'].includes(cfg.mode)) return null
  const s = text.trim().replace(/[。.!！]$/, '')
  const done = { name: 'done', text: '已完成' }
  const one = (a) => [action(a), done]
  if (more.test(s)) {
    if (cfg.quick !== false && previous && now >= previous.time && now - previous.time < 15000)
      return one(
        previous.axis === 'x'
          ? { name: 'scroll', dx: previous.direction * 200 }
          : { name: 'scroll', dy: previous.direction * 200 },
      )
    // The offline grammar would otherwise interpret "scroll a little more" as down.
    if (cfg.mode === 'local') throw Error('请指定向上或向下滚动')
    return null
  }
  if (again.test(s)) {
    if (cfg.quick !== false && previous && now >= previous.time && now - previous.time < 15000 && previous.direction) {
      const amount = Number.isFinite(previous.amount) && previous.amount > 0 ? Math.min(previous.amount, 1200) : 600
      return one(
        previous.axis === 'x'
          ? { name: 'scroll', dx: previous.direction * amount }
          : { name: 'scroll', dy: previous.direction * amount },
      )
    }
    if (cfg.mode === 'local') throw Error('请指定向上或向下滚动')
    return null
  }
  if (anotherPage.test(s)) {
    const repeat = cfg.quick !== false && previous && now >= previous.time && now - previous.time < 15000 &&
      previous.axis === 'y' && previous.direction
    return one({ name: 'scroll', dy: (repeat ? previous.direction : 1) * 600 })
  }
  if (cfg.quick === false) return null
  if (copyScreen.test(s)) return [{ name: 'copyScreen' }, done]
  const find = cfg.mode === 'vision' && findQuery.exec(text.trim())
  if (find) {
    const query = find[1] ?? find[2]
    if (!query.trim() || query.length > 120) throw Error('请提供 1 到 120 个字符的查找内容')
    return [action({ name: 'key', key: 'primary+f' }), action({ name: 'type', text: query }), done]
  }
  const quick = shortcut(s)
  if (quick) return one(quick)
  const numbered = parseControlNumberCommand(s)
  if (numbered && (numbered.name === 'controlNumbers' || numbered.explicit || cfg.mode === 'local' || cfg.localAx)) {
    const { explicit: _e, ...cmd } = numbered
    return [cmd, done]
  }
  const dest = point.exec(s)
  if (dest) {
    const name = /^(click|点击)$/i.test(dest[1]) ? 'click' : /^(move|移动)$/i.test(dest[1]) ? 'move' : 'mark'
    return one({ name, x: Number(dest[2]), y: Number(dest[3]) })
  }
  // Only explicit quoted labels on a configured OCR route can avoid the model.
  // An ambiguous label stops locally instead of falling back to coordinates.
  const target = cfg.localOcr && quotedLabel.exec(s)
  if (target) {
    // Strip one layer only. Quotes or separators inside the label are literal.
    const label = target[2].slice(1, -1).trim()
    if (!label || label.length > 90) throw Error('请提供简短的控件文字')
    const gesture = /^(click |点击)$/i.test(target[1]) ? 'click' : 'mark'
    return [{ name: 'locate', gesture, label }, done]
  }
  return null
}
