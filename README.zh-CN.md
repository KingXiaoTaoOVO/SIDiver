# SIDiver

SIDiver 是本地优先的桌面 AI 副驾驶：用语音、文字、屏幕画面和可访问性树理解并操作电脑，同时保留明确审批、逐应用隐私排除和本机储存的边界。当前发布版本 **1.9.16**，Windows 提供安装版与便携版，源码核心同时覆盖 macOS / Linux 的控制、AX 与打包模块。

## 1.9.16 最新改动

- **本地实时语音 Local Live**：无需 OpenAI / Gemini / Qwen 实时密钥，使用本机离线流式语音包持续识别麦克风，边说边显示中英文实时字幕；停顿即调用当前视觉模型规划，执行后等待动作之后的新画面再继续下一步，最多自动连续 12 步。
- **画面帧绑定与一致性**：通过 LiveSession 同一协议接入连续画面流，每帧带 8 位 frameId 与证据绑定；画面中途变化会安全重试或停止，执行前按最新截图校验目标稳定性，仍遵守全自动审批档与安全底线。
- **本机语音播报**：在本机合成语音回复并通过现有音频播放器播放，支持说话打断；未开启画面共享时只监听指令、不执行桌面输入。
- **验证**：新增本地实时语音协议测试与真实离线语音包端到端验证，全量单元测试通过；Windows 安装版与便携版内置离线语音包。

## 1.9.8 历史改动

- **逐应用隐私涂黑（Windows 增强）**：除继续在任务开始前、每次截屏/AX 读取前拦截焦点私有应用外，Windows 现在还会枚举同屏其他顶层窗口，把命中隐私清单的后台窗口在截图像素中涂成不透明黑，并把对应矩形作为 `maskRects` 传给无障碍读取器，避免后台窗口内容通过截图或 AX 树泄漏。枚举结果按 80ms 缓存，避免连续截帧时画面不一致。
- **真实桌面试用审批卡修复**：`#feedback` 在 trial 期间重挂到 `#launchTrial` 后保持文档流，不再被 `.launchContent` 遮挡或拦截「拒绝/允许」点击；`body.desktop` 下审批卡位于 dock 文档流内，原生窗口可随内容扩展；仅画布练习页才把状态卡浮在 dock 上方。
- **390px 窄屏画布工具栏修复**：配色、还原、收藏按钮在窄屏不再横向溢出画布，收藏按钮的中心坐标回到可见范围（0–1000 归一化坐标内），本地演示与真实点击均可命中。
- **开发服务器与回归测试修复**：`/ui/fonts/*.woff2` 补入白名单与 MIME，三语页面无字体 404；增量 UI 测试适配设置四页签、`#advanced` 折叠面板与 150ms 弹层关闭动画；新增隐私窗口过滤与截图像素/掩码回归用例。

完整对标矩阵见 [`docs/ecosystem-2026-12.md`](docs/ecosystem-2026-12.md)。

## 核心能力

- **桌面控制与视觉规划**：全屏/区域/显示器作用域、鼠标键盘滚动拖拽、截图与 AX 双通道、OCR 区域增量、遮挡与焦点校验、原生 Windows 窗口布局（半屏/最大化/恢复/撤销）。
- **实时语音全双工**：OpenAI Realtime（默认 `gpt-realtime-2.1`，转写 `gpt-live-transcribe`）、Gemini Live（默认 `gemini-live-1`）、Qwen Live（默认 `qwen3.8-omni-flash-realtime`）和本地实时语音 Local Live（离线流式 ASR + 当前视觉模型 + 本机 TTS，无实时密钥即可用）；支持实时打断、接话、连续音频块、屏幕帧增量与执行后新帧同步。
- **快慢双脑与流式规划**：小快模型判定“执行/回答/等待”，大模型流式输出动作 JSON，合法前缀可即时预览和执行；画面、指令版本与坐标绑定，场景变化会作废旧动作。
- **本地优先**：无需密钥的本地快捷指令（滚动、切标签、复制、缩放、重载、复制屏幕等）、中英离线语音包、StreamVox 本地神经 TTS、Ollama / LM Studio 本地视觉；Windows 应用与文件夹白名单直达。
- **隐私与审批**：隐私应用清单（Windows 下后台窗口涂黑；其他平台焦点拦截）、三级审批（全程询问/智能/极速）、引导仅标注模式、密码/支付/终端/高危快捷键强制确认、自然语言撤销与操作摘要。
- **跨会话电脑记忆**：只在本机保存脱敏后的目标、应用名与动作摘要（最多 100 条）；凭据/PII 检测命中整条丢弃，敏感输入统一显示为已隐藏；可在设置或 `/memory` 管理。
- **工作流与生态**：录制/回放工作流、后台浏览器、内置 MCP 服务端与 MCP 客户端自动发现、Codex 等外部规划器、就绪报告 `readiness.json` 与 `doctor --json`。
- **界面与交互**：黑白扁平高级极简设计、Geist/Geist Mono 本地字体、React 19 壳层、完整三语（简体中文 / English / Español）、语言下拉切换、设置四页签、原生窗口控制按钮、全站丝滑过渡与 150ms 弹层动画、`prefers-reduced-motion` 支持。

## 安全与隐私边界

- 锁屏、黑屏或屏幕未解锁时拒绝控制；桌面控制需要明确开启并校验焦点、作用域与遮挡。
- 截图、标注与 AX 缓存均为临时数据，任务结束或停止后清理；模型回复、截图不写入电脑记忆。
- 应用无遥测；更新只信任 `https://github.com/KingXiaoTaoOVO/SIDiver/releases` 的 HTTPS 清单与安装包，并校验版本、SHA-256 与大小上限。
- 本机构建未做商业代码签名，Windows SmartScreen 可能提示；请只从项目 GitHub Releases 下载安装包。

## 自动更新与发布

安装版启动约 15 秒后自动检查 GitHub Release 的 `latest.json`，之后每 24 小时检查一次；下载并校验 SHA-256 后，在设置 → 更多点击「重启并更新」完成静默覆盖安装。设置中可关闭自动检查，或通过 `SIDIVER_UPDATE_URL` 覆盖更新通道。

```powershell
node tools/build-sidiver-windows.mjs --with-voice <speech-pack-dir>
node tools/publish-release.mjs
$env:GITHUB_TOKEN = '<token>'
node tools/publish-release.mjs --publish
```

## 从源码运行与构建

需要 Node.js 22+、Windows x64（构建 Windows 安装包还需 NSIS 3.x）。

```powershell
npm ci
npm start                       # 启动 Electron 应用
npm run build:ui                # 重建 React 壳层 ui/react-shell.js
npm run build:demo              # 重建独立演示快照 out/open-skydive.html
npm run test                    # 单元与回归测试
npm run test:ui                 # 浏览器多尺寸/三语 UI 检查（可用 PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH 指定 Chrome）
npm run test:desktop            # Electron 桌面检查
```

可选：`npm run streamvox:install` 准备隔离的 StreamVox 本地神经 TTS 环境；`npm run voice:install` 安装离线中英语音包。

## 许可与上游

SIDiver 以 Apache-2.0 发布，保留上游版权与许可文本，详见 `LICENSE` 与 `THIRD_PARTY_NOTICES.md`。SIDiver 名称、图标、界面设计、电脑记忆、逐应用隐私涂黑与增强模块为本项目内容；参考的开源项目仅用于能力对标。