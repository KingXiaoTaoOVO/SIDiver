import React from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'

function Glyph({ name, size = 18 }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
  const paths = {
    arrow: <><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></>,
    desktop: <><rect x="3" y="4" width="18" height="12" rx="1.6" /><path d="M8 20h8M12 16v4" /></>,
    trial: <><path d="M4 12a8 8 0 1 0 8-8" /><path d="M4 4l3 3M4 4l3-1M4 4l-1 3" /><path d="M12 8v4l2.5 1.5" /></>,
    voice: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8" /></>,
    workflow: <><circle cx="6" cy="6" r="2" /><circle cx="18" cy="6" r="2" /><circle cx="12" cy="18" r="2" /><path d="M8 6h8M7 8l4 8M17 8l-4 8" /></>,
    settings: <><path d="M4 7h10M18 7h2M4 12h3M11 12h9M4 17h9M17 17h3" /><circle cx="16" cy="7" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="15" cy="17" r="2" /></>,
    mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8" /></>,
    canvas: <><rect x="3" y="4" width="18" height="16" rx="1.6" /><path d="M7 15l3-4 3 3 2-2 3 4" /></>,
    close: <><path d="M6 6l12 12M18 6L6 18" /></>,
  }
  return <svg {...p}>{paths[name] || paths.arrow}</svg>
}

const BrandMark = React.memo(function BrandMark() {
  return (
    <svg className="brandMark" viewBox="0 0 64 64" aria-hidden="true">
      <g transform="translate(-14 -9) scale(3.8)">
        <path
          d="M4.4 3.3 20 11.5c.7.4.5 1.4-.3 1.5l-5.8.9-2.6 5.4c-.3.7-1.3.6-1.6-.1L4 4.6c-.2-.7.2-1.5.4-1.3Z"
          fill="#050607"
          stroke="#ffffff"
          strokeWidth="0.62"
          strokeLinejoin="round"
          strokeLinecap="round"
          paintOrder="stroke fill"
        />
      </g>
    </svg>
  )
})

function LanguageMenu() {
  return (
    <div className="languageMenu" id="languageMenu" data-i18n-skip>
      <button
        id="language"
        className="languageTrigger"
        type="button"
        aria-haspopup="listbox"
        aria-expanded="false"
        aria-controls="languageOptions"
        title="切换语言"
      >
        <svg className="languageGlobe" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="8.2" />
          <path d="M3.8 12h16.4M12 3.8c2.5 2.2 3.9 4.9 3.9 8.2s-1.4 6-3.9 8.2c-2.5-2.2-3.9-4.9-3.9-8.2s1.4-6 3.9-8.2z" />
        </svg>
        <span id="languageCurrent">中文</span>
        <svg className="languageCaret" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6.5 9.5 12 15l5.5-5.5" />
        </svg>
      </button>
      <div id="languageOptions" className="languageOptions" role="listbox" aria-label="界面语言" hidden>
        <button type="button" className="languageOption" role="option" data-lang="zh" aria-selected="false" tabIndex="-1">
          <span className="languageCode">ZH</span>
          <span className="languageNative">简体中文</span>
          <svg className="languageCheck" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12.6l4.3 4.3L19 7.2" />
          </svg>
        </button>
        <button type="button" className="languageOption" role="option" data-lang="en" aria-selected="false" tabIndex="-1">
          <span className="languageCode">EN</span>
          <span className="languageNative">English</span>
          <svg className="languageCheck" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12.6l4.3 4.3L19 7.2" />
          </svg>
        </button>
        <button type="button" className="languageOption" role="option" data-lang="es" aria-selected="false" tabIndex="-1">
          <span className="languageCode">ES</span>
          <span className="languageNative">Español</span>
          <svg className="languageCheck" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12.6l4.3 4.3L19 7.2" />
          </svg>
        </button>
      </div>
    </div>
  )
}

export function Header() {
  return (
    <header className="studio atlHeader sdHeader">
      <div className="brand">
        <BrandMark />
        <span className="atlBrandWord">SIDiver</span>
      </div>
      <button id="home" hidden>
        返回首页
      </button>
      <div className="right">
        <button id="updateBadge" className="outline" hidden></button>
        <LanguageMenu />
        <button id="launchSettings" hidden>
          <i data-icon="tune"></i>更多设置
        </button>
        <button id="connection" className="atlStatus">
          <span className="dot"></span>
          <span id="model">本地模式</span>
          <span id="connectLabel" hidden>
            连接模型
          </span>
        </button>
        <button className="outline atlHeaderCta" id="computer">
          <Glyph name="desktop" size={16} />
          控制电脑
        </button>
      </div>
      <div className="windowControls" role="group" aria-label="窗口控制">
        <button id="minimize" type="button" title="最小化" aria-label="最小化">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
          </svg>
        </button>
        <button id="maximize" type="button" title="最大化" aria-label="最大化">
          <svg className="maximize-glyph" viewBox="0 0 16 16" aria-hidden="true">
            <rect x="3.2" y="3.2" width="9.6" height="9.6" rx="1.1" fill="none" stroke="currentColor" strokeWidth="1.15" />
          </svg>
          <svg className="restore-glyph" viewBox="0 0 16 16" aria-hidden="true">
            <rect x="5.2" y="2.6" width="8.2" height="8.2" rx="1.1" fill="none" stroke="currentColor" strokeWidth="1.15" />
            <path d="M3.2 5.4v6.3c0 .6.5 1.1 1.1 1.1h6.3" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
          </svg>
        </button>
        <button id="quit" type="button" title="关闭窗口" aria-label="关闭窗口">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </header>
  )
}

export function Welcome() {
  return (
    <section id="welcome" className="atlWelcome sdWelcome">
      <div className="sdWelcomeMain">
        <div className="sdHero">
          <p className="heroMeta">桌面智能体 · 本地优先</p>
          <h1 id="launchTitle">
            <span>开始一项任务，</span>
            <span className="atlHeroAccent">其余交给 SIDiver。</span>
          </h1>
          <p className="lead">连接模型，在真实桌面上规划并执行操作；每一步都可预演、可中断、可接管。</p>
        </div>
        <div className="atlRoutes sdRoutes">
          <div className="sdActionList">
            <button id="welcomeDesktop" className="atlRoute atlRoutePrimary sdAction sdActionPrimary">
              <span className="sdActionIcon">
                <Glyph name="desktop" size={20} />
              </span>
              <span className="sdActionCopy">
                <span className="sdActionTitle">连接模型，开始桌面控制</span>
                <span className="sdActionDesc">支持 API Key、ChatGPT 账号或本机模型</span>
              </span>
              <span className="sdActionBadge">推荐</span>
              <span className="sdActionArrow">
                <Glyph name="arrow" size={17} />
              </span>
            </button>
            <button id="welcomeTrial" className="atlRoute sdAction">
              <span className="sdActionIcon">
                <Glyph name="trial" size={20} />
              </span>
              <span className="sdActionCopy">
                <span className="sdActionTitle">先试用真实桌面</span>
                <span className="sdActionDesc">无需账号或密钥 · 60 秒透明预演，再执行一次可逆滚动</span>
              </span>
              <span className="sdActionArrow">
                <Glyph name="arrow" size={17} />
              </span>
            </button>
          </div>
          <div className="atlQuiet sdQuiet">
            <button id="welcomeVoice" className="sdQuietBtn">
              <Glyph name="voice" size={17} />
              <span className="sdQuietCopy">
                <b>语音设置</b>
                <small>麦克风与离线播报</small>
              </span>
              <Glyph name="arrow" size={15} />
            </button>
          </div>
          <button id="launchDemo" className="setupLink" type="button" hidden>
            进入练习画布
          </button>
        </div>
      </div>
      <aside className="sdPrinciples" aria-label="工作方式">
        <div className="sdPrincipleHead">
          <span className="sdMono">HOW IT WORKS</span>
          <span className="sdPrincipleRule"></span>
        </div>
        <ol className="sdPrincipleList">
          <li>
            <span className="sdStep">01</span>
            <div>
              <b>操作前透明预演</b>
              <p>先展示将要执行的动作，确认后才触碰桌面。</p>
            </div>
          </li>
          <li>
            <span className="sdStep">02</span>
            <div>
              <b>随时打断与接管</b>
              <p>按 Esc 即可中止，鼠标和键盘始终归你。</p>
            </div>
          </li>
          <li>
            <span className="sdStep">03</span>
            <div>
              <b>本机优先处理</b>
              <p>敏感信息尽量留在本机，云端只接收必要内容。</p>
            </div>
          </li>
        </ol>
        <div className="sdPrincipleFoot">
          <span className="sdKeycap">ESC</span>
          <span>随时停止当前动作</span>
        </div>
      </aside>
    </section>
  )
}

export function Footer() {
  return (
    <footer className="studio atlFooter sdFooter">
      <div className="atlFootStatus">
        <span className="atlPulse" aria-hidden="true"></span>
        <span id="help">在画布上移动鼠标可接管</span>
      </div>
      <div className="row shortcuts atlDock">
        <button id="setupVoice" hidden>
          <span className="atlDockIcon"><Glyph name="mic" size={16} /></span>
          <span>设置语音</span>
        </button>
        <button id="guideDesktop" hidden>
          <span className="atlDockIcon"><Glyph name="canvas" size={16} /></span>
          <span>桌面标注</span>
        </button>
        <span className="atlDockRule" aria-hidden="true"></span>
        <button id="workflowsBtn" type="button" className="atlDockBtn">
          <span className="atlDockIcon">
            <Glyph name="workflow" size={16} />
          </span>
          <span>工作流</span>
        </button>
        <button id="more" className="atlDockBtn atlDockBtn--ink">
          <span className="atlDockIcon">
            <Glyph name="settings" size={16} />
          </span>
          <span>设置</span>
        </button>
      </div>
    </footer>
  )
}

function mount(id, Component) {
  const el = document.getElementById(id)
  if (!el) return
  flushSync(() => createRoot(el).render(<Component />))
}

mount('reactHeader', Header)
mount('reactWelcome', Welcome)
mount('reactFooter', Footer)