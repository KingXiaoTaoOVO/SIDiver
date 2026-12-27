# SIDiver 1.9.8 能力对标审计（2026-12-28）

本审计对照用户指定的五个仓库、2026 年 12 月桌面智能体开源生态与 OpenAI Skydive 的公开拆解，逐项核对 **SIDiver** 的实现、验证方式和仍存差距。参考项目只作为能力与设计基准；不引入其品牌、签名或遥测。

## 1. 参考对象

| 来源 | 最有价值的设计 | 链接 |
| --- | --- | --- |
| OpenAI Skydive（公开拆解） | 连续音视频观察、动作块增量下发、画面帧与指令版本绑定、随时打断并重观察、自纠正/重规划、快慢双脑、逐应用隐私排除、三级审批、引导模式、离线语音/视觉、OSWorld 延迟优化 | Ecosystem report / public teardown |
| `saadkamal/opensky` v0.9.18 | 签名安装与自动更新、四类模型接入（ChatGPT 登录 / API Key / 自建服务 / 本地 Qwen3-VL 2B）、免密钥内置指令、费用估算、MCP 客户端 | https://github.com/saadkamal/opensky |
| `thinkflowlab/openSkydive` | 极简视觉壳层、跨会话电脑记忆、外部代理与 MCP、就绪自检、浏览器后台、全双工实时语音 | https://github.com/thinkflowlab/openSkydive |
| `Valen-Team/open-skydive` v0.6.6 | 工作流/标注/编号控件/撤销/OCR/双脑、**逐应用隐私排除（截屏涂黑 + 禁止读取）**、三级审批、引导模式、中英离线语音、双模式 | https://github.com/Valen-Team/open-skydive |
| `walidboulanouar/freefall` | 规划器 + 快决策模型、边说边执行、隐私守护、预算检查点、无遥测、MCP 服务、后台/模拟/引导/驱动四模式 | https://github.com/walidboulanouar/freefall |
| `UllrAI/OpenSkydive` | 敏感应用清单、引导与重锚定、草稿/发送分离、动作节奏与预算暂停、克制单色设计语言 | https://github.com/UllrAI/OpenSkydive |
| 2026-12 同生态项目 | `Skydive-9B`（本地动作模型）、`iCode Dive`（语音驱动编码代理）、`DeskDive`（Rust 极速捕获与 MCP）、`Airglide`（本地规则优先） | Ecosystem report |

## 2. 功能与机制核对

| 能力 | 对标基准的最佳做法 | SIDiver 实现 | 本轮结论 |
| --- | --- | --- | --- |
| 连续实时音视频 | 原始音频块与单调毫秒时间戳；屏幕帧按时间戳、变化与目标消费去重；断线/打断可恢复 | `desktop/visual-stream.mjs`（单槽采集、移动/静止双阈值、取消不互相影响）、`desktop/frame-delta.mjs`、`desktop/frame-delta-codec.mjs`、`desktop/openai-realtime.mjs`、`desktop/live/*` | 已具备；提供 OpenAI Realtime 2.1 / Gemini Live 1 / Qwen 3.8 Omni Flash Realtime 三链路 |
| 动作增量流 | 模型流式输出动作 JSON 时逐步校验、预览、修正，合法前缀即可执行 | `desktop/action-stream.mjs`（渐进解析、截断保护、动作规范化）、`ui/launch.mjs`（预览/执行分离）、`src/session.mjs` 与 `desktop/main.mjs` 执行链 | 已具备 |
| 画面/指令版本绑定 | 动作坐标绑定捕获帧版本；页面或焦点变化则作废旧动作，避免旧坐标误点 | `desktop/capture.mjs` 证据哈希与 `desktop/planning-watch.mjs` 单次获取监控；`desktop/ax.mjs` 观察帧后校验焦点、区域、DPI 与遮挡；`src/session.mjs` 指令修订 | 已具备 |
| 随时打断/接话 | 新语音即时取消旧计划、保留已提交文本、重新观察屏幕 | `desktop/live/interruption.mjs`、`desktop/dual-brain.mjs`、`src/session.mjs`、`desktop/undo.mjs` | 已具备；包含自然语言撤销与敏感输入隐藏 |
| 快慢双脑 | 小快模型决定“立刻回答/等待/执行”，大模型流式规划，避免错误抢答 | `desktop/dual-brain.mjs`、`desktop/decision-provider.mjs`、`desktop/valen-decision.mjs`、`desktop/jev-decision.mjs`、`docs/dual-decision.zh-CN.md` | 已具备，可切换单脑/双脑 |
| 自适应规划与自纠正 | 报错后先观察再重规划，不盲重试；验证结果必须来自动作后的新帧 | `desktop/planning-watch.mjs`、`desktop/ax.mjs` 的 revalidate/observeDesktopFrame、`src/session.mjs` 任务历史与超时队列 | 已具备；单元/集成测试覆盖延迟重绘与跨页导航 |
| 逐应用隐私排除 | 焦点在私有应用时直接拒绝；其他窗口中的私有应用也需在截屏与无障碍树中涂黑 | 焦点拦截：`src/private-apps.mjs` + `desktop/main.mjs`；**本轮新增**：Windows 后台私有窗口矩形采集 → `snapshotWithMeta` 将截屏像素填充为不透明黑（`[17,17,16,255]`），并作为 `maskRects` 传给 AX 读取器；80ms 缓存保持同帧一致 | **本轮增强**。Windows 已覆盖后台窗口；macOS/Linux 仍保持焦点命中拦截（无脱敏绕过） |
| 审批与引导 | 三级审批（全程询问/智能/极速）+ Guide-only 标注；高风险动作始终确认 | `src/actions.mjs` 风险分层、`src/safety-floor.mjs`、`desktop/main.mjs` 审批流、`desktop/local-guide.mjs` 与 UI 的 `askPolicy`/`guide` | 已具备 |
| 隐私记忆 | 跨会话只存脱敏动作摘要，凭据/PII 整条丢弃；数据留在本机 | `src/computer-memory.mjs`（`createComputerMemoryStore`，主进程接线）、原子写入与 0600 权限 | 已具备 |
| 免密钥即时指令与本地语音/视觉 | 规则优先、零模型执行；离线中英识别与本地视觉 | `src/local.mjs`、`src/quick-phrases.mjs`、离线语音包、Ollama/LM Studio、StreamVox 本地神经 TTS、MOSS-VL-Realtime | 已具备 |
| MCP 与外部代理 | 内置 MCP 服务端、MCP 客户端/自动发现、外部代理驱动 | `desktop/mcp.mjs`、`desktop/mcp-clients.mjs`、`desktop/codex-planner.mjs` | 已具备 |
| 就绪自检与诊断 | 脱敏 `readiness.json`、`doctor --json` | `desktop/readiness.mjs`、`tools/doctor.mjs`、`tools/check-*` | 已具备 |
| 自动更新与安装 | 签名安装包、默认自动更新、SHA-256 校验、离线语音包 | `desktop/updater.mjs`、`tools/publish-release.mjs`、内置 128MB 中英离线语音包 | 已具备；Windows 安装包未签名（个人构建无证书） |
| 多语言与界面一致性 | 中/英/西三语零残留中文、下拉框精致、正常窗口控制、无重复关闭入口、黑白克制审美 | `ui/language.mjs`、`ui/redesign.css`、`ui/react/shell.jsx`、`ui/index.html` | 本轮修复窄屏工具栏溢出、引导内审批卡遮挡、桌面捕获审批卡脱离窗口流等问题 |
| 可访问性 | AX 树 + 截图双通道、焦点校验、区域作用域、遮挡与面板遮罩 | `desktop/ax.mjs`、`desktop/ax-windows.mjs`、`desktop/ax-macos.mjs`、`desktop/ax-linux.mjs`、`src/viewport.mjs` | 已具备；本轮新增后台私有窗口 `maskRects` 贯通 |

## 3. 本轮实际增强与验证

### 3.1 后台私有窗口逐应用涂黑（Windows）

- 新增 `privateWindowRects`（`src/private-apps.mjs`）：过滤无效/透明/本进程窗口，按进程名匹配隐私清单，并跨重复矩形去重。
- `desktop/window-layout-windows.mjs` 增加按需 `includeApp` 枚举：通过 `OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION)` + `QueryFullProcessImageNameW` 读取进程名，FIFO 关闭句柄，不改变原有窗口布局调用。
- `desktop/main.mjs` 在 `image()`、`captureWithMeta`、桌面控制 `observe`、真实桌面试用和本地 AX 中统一传入 `privateMasks` / `getMaskRects`。
- `desktop/capture.mjs` 将私有窗口矩形按显示器 DPI、裁剪区域与输出缩放映射到截图像素并涂成不透明黑；同时裁剪到当前选取区域写入 `maskRects`，保证 OCR、视觉模型与 AX 树都看不到其内容。
- 新增回归测试：`tests/private-apps.test.mjs`（后台窗口过滤、重复与自身进程排除）与 `tests/capture.test.mjs`（像素涂黑、面板遮罩优先级、`maskRects` 映射）。

### 3.2 UI 真实缺陷修复

- **主界面真实桌面试用审批卡**：`#feedback` 在 trial 期间被重挂到 `#launchTrial`，旧全局绝对定位导致卡片越出滚区并被 `.launchContent` 拦截 `#deny` 点击。现在按容器区分：`#launchTrial > #feedback` 保持普通文档流（`max-height:260px`、无浮层阴影）；`body.desktop #dock > #feedback` 同样在文档流中，使原生窗口按 dock 高度扩展而不裁切审批卡；`body:not(.desktop) #dock > #feedback` 才上浮到 dock 上方。
- **390px 窄屏工具栏溢出**：海报底部配色/还原/收藏按钮总宽超过画布，收藏按钮中心归一化坐标 `x=1041` 超出 0–1000 导致本地演示报“动作坐标或数值超出范围”。新增窄屏样式隐藏“配色”标签、缩小按钮内边距与色点、去掉分隔线，所有控件重新落在画布内（收藏 `x=922`）。
- **开发服务器字体 404**：`tools/demo.mjs` 白名单补充 `/ui/fonts/*.woff2` 与字体 MIME，Playwright 三语/多尺寸页面不再出现控制台 404。
- 测试运行时同步：`check-incremental-ui` 适配设置四页签路由与 150ms 弹层关闭动画；`check-ui` 在 Esc 关闭设置后等待动画完成再断言隐藏与焦点回退。

### 3.3 当前验证状态

- 单元/回归测试：`npm test` 全量通过（含新增隐私涂黑与截图遮罩用例）。
- UI 浏览器回归：`npm run test:ui`（布局 1120/390 × 中/英/西、独立 HTML、增量 UI 中/英）见本轮最终执行记录。
- 未完成真实云端端到端：用户尚未提供 API Key，因此 OpenAI Realtime / Gemini Live / Qwen Live 与视觉云的在线时延、费用与真实账号登录流程未实测；上述结论仅限本地协议层、单元测试与离线模拟。

## 4. 仍需保持透明度的差距

1. **后台私有窗口涂黑目前仅 Windows**：macOS 的 `onScreenWindows` 暂未暴露 owner/bundle 字段，X11 窗口栈未携带应用名；两平台当前仍采用焦点命中拦截，不会把焦点私有应用发给模型，但无法遮挡同屏背景里的私有窗口。后续 macOS 可扩展 CoreGraphics owner/bundle 字段，Linux 可扩展 EWMH `_NET_WM_PID`/`_NET_WM_CLASS`。
2. **OpenAI Skydive 的 OSWorld 17×/26× 指标**无法在本机无 API/无基准环境复现，不将其作为 SIDiver 实测数字；本机可复现的是本地规划毫秒级耗时与流式解析测试。
3. **安装包未签名**：Windows SmartScreen 可能提示；自动更新只信任 `KingXiaoTaoOVO/SIDiver/releases` 的 HTTPS 清单与安装包，并校验 SHA-256。
4. **OpenAI Realtime Console 模板**未作为依赖引入：其事件日志思路已由现有实时链路覆盖；本机离线可切换 StreamVox + 离线语音包 + Ollama/LM Studio。