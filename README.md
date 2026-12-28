# SIDiver

SIDiver 是面向 Windows 的本地优先桌面 AI 副驾驶。它以 **Valen-Team/open-skydive**（Apache-2.0，v0.6.5）为稳定底座，吸收 **MiniSkydive** 的跨会话电脑记忆思路与 **Freefall** 的隐私最小化原则，融合 **ybouane/liquidglass** 的液态玻璃渲染、**saadkamal/opensky** 的多语言快捷指令，以及 **ThinkFlowLab/openSkydive**、**UllrAI/OpenSkydive** 的单色克制设计语言，并把界面、安装包和运行身份统一为 SIDiver。

## 1.9.15 全自动执行档：点击、移动、输入、打开应用全程连续执行

- **新增持久化「全自动」审批档（默认）**：常规桌面操作——单击、双击、右击、移动鼠标、滚动、输入、拖拽、打开应用与 Enter——按计划连续执行，不再逐步弹确认；仅密码/敏感字段、受保护区域、终端、删除/支付/发布/授权、显式消息发送和被模型标记为需人工确认的操作仍停下确认。
- **旧版「智能」偏好自动升级**：此前保存在本机的默认智能档会一次迁移到全自动，重启后保持；控制条与启动页仍可随时切回「每次询问」或仅本次生效的 Turbo（额外允许自动发送消息）。
- **双脑保持独立复核**：双脑 + 全自动仍要求独立定位、低风险票和焦点/画面有效才连续执行，复核不通过绝不降级。
- **对标上游 open-skydive**：核对并保留上游 always / smart / turbo 三档作为兼容能力，同时补上上游缺失的持久化日常全自动档；全量单元测试覆盖点击、移动、输入、拖拽、按键无确认连续执行与安全底线拦截。

## 1.9.14 DawnUI 全站交互层：弹性导航、灵动语音与命令面板

- **DawnUI 精选交互全覆盖**：从公开项目 DawnUI 的 387 个组件中挑选与桌面 AI 副驾驶最匹配的交互语言，以零依赖、原创实现的方式叠加到 SIDiver 全部页面（欢迎页、练习画布、设置四个 tab、工作流、语音岛、反馈时间线、下拉框与底部 Dock），不引入框架或运行时，不改写既有原生下拉框与业务流程。
- **设置页**：左侧 tab 使用 gooey-tab-bar 风格的纵向弹性“墨迹”滑块，切换时先蓄力拉伸再回弹落位；右侧面板采用统一的分段模糊入场（已移除重复动画，避免二次闪淡）；所有开关升级为可按压拉长的 elastic-switch，尺寸和点击手感与既有 38×22 规格一致。
- **输入与命令**：输入 `/` 呼出 DawnUI prompt-composer 风格的快捷指令面板（支持方向键、Enter/Tab/Esc、前缀过滤），把结果填入输入框供确认后再发送；空输入按 ↑ 召回最近 8 条历史输入；`Ctrl/Cmd+K` 打开全站命令面板（DawnUI command-search 风格），可搜索并执行设置、工作流、语言切换、语音、返回首页、练习画布与更新等当前可用操作。
- **下拉框与控件**：所有原生下拉框保留 Chromium base-select 的精致黑白面板，并为模型、操作范围、速度、语音、触发方式、审批档位等全部固定选项加上双语右侧提示（中文 / English / Español 随界面语言切换）；卡片加入磁吸倾斜与柔光高光，底部 Dock 图标悬停轻抬，按钮按压缩放。
- **语音与反馈**：语音岛 orb 改为纯黑白灰渐变并加入 DawnUI voice-pulse 扩散环，聆听 / 准备 / 处理三种状态有不同呼吸节奏；反馈卡片的状态文字轻触切换，步骤时间线与进度条统一为单色克制风格；工作流列表增加实时搜索（`/` 聚焦）与无匹配空态，复制 JSON 后弹出 toast 确认。
- **合规**：DawnUI 采用 PolyForm Noncommercial License 1.0.0（Required Notice: Copyright 2026 清晨方白晓 / Fang Baixiao in the morning）；`licenses/DawnUI-LICENSE.md`、`THIRD_PARTY_NOTICES.md` 与 `ui/dawn.*` 文件头均已保留声明，未打包 DawnUI 源码。
- **验证**：无头 Chromium 与真实桌面窗口路径检查，全量回归后发布 GitHub Release 与自动更新清单。

## 1.9.13 紧凑面板下拉菜单完整展开与停止按钮裁切修复

- **审批档位下拉菜单不再裁切/重叠**：悬浮面板改在页面顶层渲染完整黑白圆角菜单（每次询问 / 智能 / Turbo），打开时临时将透明窗口增高到刚好容纳菜单，关闭或选择后立即收回原高度；菜单不再依赖受限的小窗口原生弹层，不再出现顶部文字被裁、滚动条和覆盖输入行。
- **下拉菜单细节打磨**：选项左对齐、36px 舒适点击区、选中项浅灰背景 + 右侧对勾、悬停/键盘焦点统一浅灰反馈，支持方向键、Home/End、Esc 关闭与焦点返回；触发按钮与顶栏同一 24px 高度、11px 字号和旋转箭头动画。
- **暂停/执行中停止按钮修复**：输入栏右侧停止按钮固定为 32×32 黑白方形图标按钮，与发送按钮同一圆角、黑色背景、白色停止图标与按压缩放；隐藏溢出文字标签并保留 `aria-label`，不再出现“停止”文字被右边缘裁掉或按钮错位。
- **验证**：无头 Chromium 与桌面窗口路径检查，更新 GitHub Release 与自动更新清单。
## 1.9.12 模型流解析加固、额度提示与语音岛拖动/顶部居中

- **修复中转 Responses 流式响应误判**：兼容中转站常见的末尾元数据字段、`response.output_text.done` 文本首尾空白差异、仅发送 `done` 文本、`reasoning`/`reasoning_summary`/`thought` 输出项、空 `output_text` 分片、`text` 类型分片以及结尾 `[DONE]`，避免正常计划被误报为“模型流式响应无效”。
- **额度与限流错误可读化**：当服务端用 HTTP 429 或 SSE `error`/`response.failed` 返回“限额已用完/额度不足/频率受限”时，界面直接显示可操作的额度/频率提示，不再笼统报“模型流式响应无效”，也不会回显可能包含密钥的原始错误文本。
- **语音灵动岛可拖动**：语音聆听/准备/处理状态下，灵动岛与文字胶囊全部设为窗口拖动区，停止按钮保持独立的 `no-drag` 点击区；拖动状态使用抓取光标反馈。
- **默认位置改为屏幕顶部居中**：悬浮面板/语音窗口每次首次出现时位于主屏工作区顶部 14px、水平正中；后续状态切换只调整高度，保留用户拖动后的位置。
- **反馈卡片可读性修复**：模型错误反馈卡片改为不透明纯白表面与完整不透明度，避免底部内容透出造成文字发灰叠影。

## 1.9.11 执行选项去底色与黑白极简微调

- **移除执行模式浅蓝底槽**：`.launchModes` 旧版 `#eef3fa` 整条浅蓝背景、4px 内边距与 12px 外圆角已删除，改为全透明无轨道布局；单脑/双脑按钮继续保留已选黑底白字与未选白底细描边，与周围白色卡片、细发丝边框和黑白高对比整体统一。
- **验证**：真实样式计算确认容器背景为 `rgba(0, 0, 0, 0)`、`padding: 0`、`border-radius: 0`；Playwright 截图验收通过，全量单元测试 1957 项保持 0 失败。

## 1.9.10 透明背景鼠标箭头品牌图标

- **去除圆形底色徽章**：`assets/icon.svg` 重绘为透明背景的黑色鼠标箭头，白色细描边保证在深色任务栏与暗色壁纸上依旧清晰，全面贴近 OpenAI Skydive 的灵动指针气质；同步重新生成 `assets/icon.png`、`assets/icon.ico`、`assets/icon.icns`（`tools/icons.mjs` 现已直接产出 ICNS）。
- **全链路品牌一致**：Windows 安装包、开始菜单快捷方式、窗口/任务栏、系统托盘、macOS/Linux 图标全部使用新透明箭头；构建阶段通过 `resedit`（`tools/patch-exe.mjs`）把光标图标与 `SIDiver` 版本信息写入 `SIDiver.exe` 本身，不再沿用 Electron 默认文件图标。
- **界面品牌标识同步**：顶栏 React `BrandMark`、运行时 `logo` 图标与图标容器统一改为透明鼠标箭头，并移除 `.brandMark` 的圆形阴影/底色样式，保持黑白极简。
- **悬浮面板边框与细节打磨**：Windows 主窗口改用 `clearNativeWindowFrame` 关闭 DWM 系统圆角与描边并设置 `roundedCorners: false`，仅保留 CSS 自身圆角表面；同时收紧桌面面板顶栏/输入区层级与焦点态，实时画面循环改为自适应调度、复用未变化画面的视觉证据，并将极速档 1280×720 标记同步用于 OpenAI Realtime。

## 1.9.9 透明悬浮窗与灵动岛语音 HUD

- **桌面悬浮窗透明外框修复**：主窗口 `BrowserWindow` 显式使用全透明背景 `#00000000` 并在圆角窗口策略后再次设置背景色，移除 Windows 合成阶段残留的半透明/白雾矩形外框，仅保留悬浮面板自身圆角与柔和阴影。
- **灵动岛语音 HUD**：语音识别时切换为黑白极简 Dynamic Island 胶囊（银白有机球体 + 黑色透明背景鼠标箭头图标 + 无省略号状态文字 + 四段声波 + 白色圆形停止按钮），支持准备/聆听/处理状态切换、入场回弹与减弱动态效果降级，并隐藏原桌面控制面板内容。
- **语音链路修复**：打包版 AudioWorklet 改为内联源码 Blob 模块，规避 Electron `file://` 与 CSP 下无法加载麦克风 Worklet 的问题；CSP 允许 `blob:` 脚本/Worker；桌面悬浮面板与全局按住说话的可用性判断不再被隐藏的 `#launch` 状态误拦截。
- **验证**：1900+ 单元测试通过；真实安装版 Playwright 全流程验证面板布局、语音准备→正在聆听→停止回到面板、Cursor 图标与灵动岛截图；GitHub 1.9.9 Release 提供自动更新清单。

## 1.9.8 逐应用后台隐私涂黑与真实 UI 回归修复

- **Windows 后台私有窗口涂黑**：新增 `privateWindowRects` 与按需 `includeApp` 窗口枚举（`OpenProcess` + `QueryFullProcessImageNameW`），即使焦点在普通应用，只要隐私清单中的应用窗口仍在屏幕上可见，就会在 `snapshotWithMeta` 的截图像素中填充为不透明黑（`[17,17,16,255]`），并把裁剪到当前选区的矩形作为 `maskRects` 传给无障碍读取器；普通截屏、实时画面、桌面控制观察、真实桌面试用与本地 AX 全部走同一管线，枚举结果按 80ms 缓存保持同帧一致。
- **真实桌面试用审批卡修复**：`#feedback` 在 trial 期间重挂到 `#launchTrial` 后保持文档流，不再越出滚区或被 `.launchContent` 拦截「拒绝/允许」点击；`body.desktop` 下审批卡同样位于 dock 文档流中，使原生窗口按内容高度扩展；只有画布练习页（非 desktop）才把状态卡浮到 dock 上方。
- **390px 窄屏画布工具栏修复**：窄屏隐藏「配色」标签、收紧按钮内边距与色点、移除分隔线，配色/还原/收藏按钮不再横向溢出画布，收藏按钮归一化坐标从 `x=1041` 回到 `x=922`（0–1000 内），本地演示和真实点击均可命中。
- **开发服务器字体、设置入口与测试适配**：`tools/demo.mjs` 放行 `/ui/fonts/*.woff2` 并补齐字体/图片 MIME；修复从「桌面标注」「连接模型」「设置语音」、语音快捷键与自定义端点「更多设置」进入设置时未定位到对应页签的问题（统一由 `showSettingsTab` 处理打开动画竞态）；`check-incremental-ui.mjs` 适配设置四页签、`#advanced` 折叠面板、150ms 关闭动画与 trial 审批卡文档流断言；`check-ui.mjs`、`check-setup.mjs`、`check-dual-brain.mjs`、`check-moon.mjs` 适配四页签路由、新欢迎页与语言下拉。新增隐私窗口过滤、截图黑块像素与 `maskRects` 回归用例。
- **能力对标文档**：新增 [`docs/ecosystem-2026-12.md`](docs/ecosystem-2026-12.md)，逐项对照 OpenAI Skydive 与 `opensky`、`openSkydive`、`open-skydive`、`Freefall`、`UllrAI/OpenSkydive` 的有效机制，列明已实现项、本轮增强项与仍存透明度差距（后台涂黑目前仅 Windows；无 API Key 故未做云端真实链路实测）。

## 1.9.7 内置 GitHub 自动更新通道

- **默认启用自动更新**：主进程不再要求手动配置更新地址，默认连接 `https://github.com/KingXiaoTaoOVO/SIDiver/releases`（`KingXiaoTaoOVO/SIDiver`）。安装版启动约 15 秒后自动检查 `latest.json`，之后每 24 小时检查一次；发现新版本后自动下载 Windows 安装包并校验 SHA-256，校验通过即进入「已就绪」状态，点击「重启并更新」后由后台脚本静默覆盖安装并重新启动。
- **设置页可见可控**：设置 → 更多 中显示当前版本、检查更新按钮、自动检查并下载更新（每 24 小时）开关、下载/就绪/无更新/错误状态提示与「重启并更新」按钮；新安装默认开启自动检查，用户可随时关闭并持久化到 `updater.json`。
- **更新源安全约束**：仅接受 HTTPS 且位于 `KingXiaoTaoOVO/SIDiver/releases` 下的清单与安装包地址，严格校验版本号、SHA-256 与下载大小上限，防止误接收上游 Open Skydive 安装包；仍可用 `SIDIVER_UPDATE_URL` / `SKYDIVE_UPDATE_URL` 覆盖为测试或企业镜像通道。
- **发布工具**：新增 `tools/publish-release.mjs`，自动生成 `latest.json`、`latest.json.sha256` 与 `SHA256SUMS.txt`，支持用 `GITHUB_TOKEN` 创建或复用 GitHub Release 并流式上传安装包、便携版和最后的更新清单。
- **验证**：更新器单元测试覆盖默认通道地址、新安装自动检查默认开启、开关持久化、SHA-256 校验与签名防篡改；全量测试与 Windows 安装包构建通过，并在本机安装 1.9.7 后验证线上 Release 自动检查。

## 1.9.6 精致化可定制下拉框

- **原生下拉全面精修**：应用内全部 31 个 `<select>` 改用 Electron 45 / Chromium 156 原生 `appearance: base-select` 与 `::picker(select)` 定制弹层，保留原生键盘操作、无障碍与表单语义。触发框统一为白底、发丝描边、8px 圆角、34–35px 高度与手绘折线箭头（展开旋转），悬浮加深、聚焦/展开黑色描边加 3px 浅环。
- **弹层质感**：下拉弹层为白底 12px 圆角、5px 内边距、半透明发丝黑边与多层深阴影，带透明度与轻微位移的入场动画；选项 36px 高，悬浮浅灰、当前项浅灰加粗并带手绘勾选，禁用项降不透明度。弹层最小宽度跟随触发器，长选项自动伸展至 440px（视口安全钳制），不再裁切或撑破设置面板。
- **语言选择器统一**：顶栏语言触发器改为带地球图标的白色描边胶囊，展开时黑边浅环；菜单升级为白底 12px 圆角与深阴影，选项 38px，选中药丸改为纯黑底白字白勾并弱化语言代码，保留三语切换与完整键盘导航。
- **交互与布局修复**：下拉弹层展开时按 Esc 仅收起弹层，不再连带关闭设置弹窗；补全 `select[hidden]` 兜底；修复控制页长文本下拉造成的 20px 横向溢出，设置滚动区保持 `scrollWidth === clientWidth`。
- **验证**：Playwright 真实 Electron 审计覆盖欢迎页、语言下拉、语音设置引导（识别语言/离线引擎）、练习页、设置四页签（常用/模型/控制/更多）与 700×600 紧凑窗口，下拉弹层宽度、选中切换、Esc 行为与零控制台错误全部通过；`node --test --test-concurrency=1 tests/*.test.mjs` 全量回归通过。

## 1.9.5 全量测试审计与 UI 细节打磨

- **全量测试 0 失败**：串行执行 `node --test --test-concurrency=1 tests/*.test.mjs`，共 1954 项测试，1941 通过、13 项按平台/环境条件跳过、0 失败。同步修正更名后的测试夹具（`SIDiver` 状态路径、语音缓存、MCP 服务名与配置键、macOS bundle id、Linux 更新归档名），适配 Windows 无文件符号链接权限（目录改用 junction，文件符号链接探测到 EPERM 时跳过对应子断言）、Node v22 `AbortSignal.timeout`/`unref` 定时器不保持事件循环的问题，并补全 X11 驱动测试缺失的 `r/0/minus/plus` 扫描码。
- **设置弹窗遮罩恢复**：全局清理规则曾误删 `#dock::before`，导致设置与工作流弹层背景没有压暗；1.9.5 恢复该遮罩并保留淡入淡出过渡，弹层与背景层次重新清晰。
- **黑白胶囊开关**：设置中的复选框由 16px 小方块改为 38×22 胶囊开关（关闭浅灰底 + 白圆钮、开启纯黑底 + 白圆钮、240ms ease-out 滑动），整行可点击，保留 `focus-visible` 键盘焦点；符合 opensky 设计规范中“整行可点 + 开关状态明确 + 黑白强调”的原则。
- **弹窗关闭入口去重**：工作流弹层移除底部重复的「关闭」按钮与顶栏多余文字，仅保留右上 30×30 线性 X 按钮（与设置弹层一致）；空状态加入线性列表图标并居中排版，不再单调。
- **紧凑窗口与多语言**：700×600 下练习页「夜航现场 / 运行示例」按钮恢复并排且顺序正确，说明文字改为 `text-wrap: pretty` 避免孤字；页脚快捷键提示在窄窗口以清晰省略号收尾，并把西班牙语提示从英文硬编码改为 `para alternar / PTT global / para hablar / Doble Esc para salir`。
- **可读性与命中区**：设置页签标题、副标题、行标签、说明与输入控件字号整体提升 0.5px，英文语音包下拉最大宽度由 248px 增至 268px，滚动区改用稳定滚动槽与 10px 细滚动条；画布输入坞工具条按钮高度由 24px 提升到 28px，指针命中更可靠。
- **验证**：Playwright 真实 Electron 审计覆盖 1120×820、700×600、最大化，中/英/西三语，欢迎页/练习页/设置四页签/工作流弹层，全部视图 `scrollWidth === viewport`、无控制台或页面错误；上游参考项目 `opensky` / `openSkydive` / `open-skydive` / `Freefall` / `MiniSkydive` / `liquidglass` 仅作只读对标，不改变既有功能行为。

## 1.9.4 Windows 原生窗口布局与桌面控制审计增强

- **修复 Windows 窗口布局整条链路不可用**：原先 `/app left/right/maximize/restore`、`左半屏 / 右半屏 / 最大化 / 恢复布局` 与 `/app switch` 被 macOS 专用输入门控（`canDictate` 要求 macOS 与本地 AX）拦截，Windows 上必然报错；现在独立为 `canArrangeWindow` 门控：Windows 只需开启整屏桌面控制且无任务、框选、实时会话、录制快捷键或演示即可执行，macOS 仍保留本地 AX 要求。
- **新增 Windows 原生窗口布局后端（`desktop/window-layout-windows.mjs`）**：使用 Win32 `GetTopWindow/GetWindow` 遍历顶层窗口，过滤桌面 shell、工具窗、不可激活/透明窗、附属对话框、最小化窗口、DWM Cloaked 后台 UWP 窗、无标题与过小窗口；通过 DWM `DWMWA_EXTENDED_FRAME_BOUNDS` 获取真实可见边界，并在 `SetWindowPos` 时补偿 Windows 10/11 的不可见缩放边框，使半屏/最大化精确贴合工作区。
- **高 DPI 与窗口状态**：物理像素与 Electron DIP 之间统一转换（125% / 150% 单屏与混合 DPI 均按目标显示器工作区换算）；最大化使用原生 `ShowWindow(SW_MAXIMIZE)`，对已最大化窗口执行半屏/恢复时先还原再摆位；保存与撤销同时记录原始最大化状态，`恢复布局` 与 `/undo` 可把原本最大化的窗口真正恢复为最大化。
- **更可靠的中文名称匹配与核验**：优先精确匹配进程名（`Notepad` / `Chrome`），无精确匹配时回退匹配本地化窗口标题子串（如「无标题 - 记事本」「计算器」），候选仍以选择框显式确认（最多 8 个）；沿用 `{hwnd}:{pid}` 窗口令牌并核验 PID 与窗口句柄，失败即关闭。
- **验证**：新增 Windows 布局后端与状态恢复单元测试；实机 125% DPI Electron 探针验证左半屏 768×816、右半屏 768×816、最大化 1536×816、撤销与恢复原窗口 506×353 全部精确命中，并验证初始最大化窗口 → 左半屏 → 撤销/恢复后仍为原生最大化；控制/AX/输入核验/视觉/规划/本地指令相关 376 项回归测试全部通过。

## 1.9.3 设置导航重设计与关闭入口去重

- **设置分类栏重做**：左侧导航改用 16px 线性图标（调节滑杆 / 声波 / 指针 / 更多）+ 主标题与说明双行排版，选中态改为高对比黑白反色胶囊（`#111110` 底、白字、白色图标、浅白说明），未选中项悬浮为柔和灰底；移除原先的小圆点与白底描边卡片感，新增 9px 胶囊圆角与细腻悬浮阴影，过渡更克制顺滑。
- **关闭与取消去重**：移除底栏重复的「取消」按钮，底栏只保留左下「重置记忆」与右下「应用」；标题栏右上角保留唯一的关闭入口，改为纯线性 X 图标按钮（30×30 命中区、透明底、悬浮浅灰反馈、无边框无文字），避免“叉 + 关闭 + 取消”三重重复；点击遮罩与 Esc 仍按取消语义关闭并回滚主题预览、恢复触发前焦点。
- **可访问性与键盘**：设置对话框打开时焦点先落在对话框容器（不显示多余的黑色焦点框）；四个页签补齐 `aria-controls` / `aria-labelledby` 与 `Home` / `End` 快捷键，沿用方向键循环；图标全部 `aria-hidden`，无文字残留。
- **三语与紧凑布局**：中文 / English / Español 三语页签标签与说明均无溢出；≤760px 窗口下分类栏切为顶部横向四等分胶囊，选中态与图标保持一致；1120×816 与 700×600 真实 Electron 审计零控制台错误，49 项 Node 回归测试全部通过。

## 1.9.2 语言下拉切换与全站丝滑动效

- **语言切换改为下拉选择器**：顶栏原先点击循环 `EN/ES/ZH` 的按钮改为带地球图标、当前语言文字与旋转箭头的下拉触发器；展开后以悬浮列表展示 `简体中文 / English / Español`（附 `ZH / EN / ES` 语言码与选中勾），支持鼠标点选、方向键循环、Home/End、Enter 选择、Esc 关闭、Tab 收起与点击外部关闭；切换时主界面先柔和淡出再重新载入，且 `localize()` 会跳过语言菜单避免二次翻译原生语言名。
- **统一丝滑动效体系**：`ui/redesign.css` 建立 `--sd-ease / --sd-ease-quick / --sd-ease-spring` 缓动体系；应用启动、顶栏与底栏入场、欢迎页英雄区与路径卡片错峰上浮、原则列表逐条浮现；练习工作区的标题区与画布舞台、引导页各分页也分别拥有克制的入场动效。
- **弹层与页面切换**：设置对话框与工作流弹层使用带回弹的缩放上浮入场，关闭/取消时通过 WAAPI 做 150ms 淡出下移再隐藏，同时遮罩同步淡入淡出；关闭动画进行中再次打开会取消旧动画并平滑重新入场；设置页签内容切换、工作流子视图、选区预览、反馈状态卡与通用 `.sdDialog` / 夜航现场对话框均补齐入场动画与背景遮罩淡入。
- **全站控件触感**：按钮、路径卡、Dock、快捷词、工具条、设置标签与输入框统一加入悬浮位移、按压回弹、焦点/边框/阴影过渡；关闭按钮、页签圆点与输入框聚焦保持黑白极简风格，不改变既有布局。
- **可访问性与回归**：语言菜单带 `aria-haspopup="listbox"` / `aria-expanded` / `role="option"` / `aria-selected` 与完整键盘导航；`prefers-reduced-motion: reduce` 下所有新动画与过渡降至即时完成且悬浮位移取消；1180×780 与 700×600 中/英/西紧凑顶栏均无重叠溢出；49 项 Node 测试全部通过，Playwright 真实 Electron 验收覆盖三语切换、下拉键盘操作、设置/工作流打开与退出、中途重开、设置页签、练习切换、通用对话框、选区浮层、reduced-motion 与零控制台错误。

## 1.9.1 企业级窗口控制与弹窗交互补齐

- **标准窗口控制**：标题栏右侧新增最小化 / 最大化或还原 / 关闭三个原生按钮（38×32 热区、SVG 图标、键盘可达、关闭按钮悬停红色反馈）；主进程监听最大化/还原/全屏等状态并推送 `windowState`，最大化时窗口圆角归零、按钮切换为还原图标并更新 `aria-pressed` 与提示文案；桌面控制期间最小化/最大化自动禁用并说明原因，关闭按钮仍可正常结束窗口。
- **设置对话框**：改为全宽标题栏 + 208px 分类栏 + 右侧独立滚动 + 全宽底栏的统一 2×3 网格；新增右上「关闭」与底栏「取消」，取消会回滚主题实时预览并恢复触发前焦点；点击遮罩、Esc 均触发取消关闭；Tab 焦点在对话框内循环；窄屏四标签等宽一行，1180×780 / 900×640 / 700×600 均不遮挡标题栏且底栏按钮右对齐。
- **所有弹窗统一**：工作流弹层补齐 `role="dialog"` / `aria-modal`、右上与底部可见「关闭」按钮、Esc 关闭与焦点陷阱；窗口预览重写为统一 `.sdDialog` 结构（标题/正文/底栏、关闭/取消、Ctrl+Enter 发送、背景点击关闭、错误状态隐藏占位图）；选区预览与状态卡改为带图标和文字的「关闭 / 收起」按钮；离线练习「夜航现场」弹窗也改为可见「关闭」按钮并支持点击背景关闭。
- **中 / 英 / 西三语与验收**：新增窗口控制、选区预览等翻译，49 项 Node 测试全部通过；Playwright 无头验收覆盖真实最小化/最大化/还原/关闭、设置取消回滚、焦点陷阱、工作流/窗口预览/选区预览/状态卡、紧凑窗口布局与零控制台错误。

## 1.9.0 黑白高级感扁平化重构（Geist/Linear 设计语言）

- **真正的圆角窗口**：根窗口保持透明无框，`html/body` 透明，`main` 统一 16px 圆角裁剪 + 1px 发丝描边 + 独立堆叠上下文；主进程通过 `dwmapi.dll` 的 `DwmSetWindowAttribute(DWMWCP_ROUND)` 请求 Windows 11 原生圆角，弹层遮罩改为 `#dock::before` 且不覆盖圆角外区域，四角不再出现方形底色。
- **Geist 设计系统与黑白扁平层**：新增 `ui/fonts/` 本地 Geist / Geist Mono 可变字体；新增 `ui/redesign.css` 作为最终样式层，统一 `--sd-*` 变量、发丝线、6–12px 圆角、扁平白面、细微阴影与克制动效；停用 WebGL 液态玻璃背景引擎，移除 `#lgBackdrop` 与旧玻璃画布；应用图标改为黑色圆盘 + 白色伞弧/吊绳/墨点，底部 Dock 图标去除背景方框。
- **重写 React 壳层（`ui/react/shell.jsx`）**：Header 仅保留品牌、返回首页、语言与连接/控制 CTA；欢迎页改为左侧两段式主张 + 两条主路径（连接模型 / 真实桌面试用）+ 两条安静入口（练习画布 / 语音设置），右侧为透明预演、随时接管、本机优先三条原则说明，无卡片套卡片；Footer 保留状态、Dock 与 `#more` 黑色 CTA，全部历史 ID/契约保持可用。
- **设置、工作流与引导重构**：设置弹层改为 208px 左侧导航 + 右侧独立滚动区 + 左下固定「应用」；设置行改为 46px 发丝分隔、细线 chevron、统一 34px 输入/下拉与 16px 方形复选；模型连接表单纵向紧凑；工作流弹层居中白面 14px 圆角；连接真实桌面/语音设置/免 Key 试用引导统一为 720px 扁平长页，按钮紧凑左对齐，无全宽巨型主按钮，滚动条改为细浅灰。
- **练习工作区与反馈浮层**：海报舞台 1000px 宽、12px 圆角单层；输入坞 56px 扁平淡灰工具条 + 白底输入区；快捷词 chip、设置/标注/发送按钮统一黑白控件；`#feedback` 状态浮层改为位于输入坞与底栏之间的 720px 白底浮卡，不遮挡输入面板；设置/工作流打开时由圆角遮罩统一压暗。
- **中 / 英 / 西三语与回归**：新增新文案翻译并保持 EN/ES 界面零中文残留；49 项 Node 测试全部通过；Playwright 无头验收覆盖 1180×780 与 940×680 两种窗口、四角透明命中、四个设置页签、工作流、连接/语音/试用引导、状态浮层与练习/欢迎页。

## 1.8.0 全界面设计系统重修（黑白铂银 · 液态玻璃）

- **双栏设置工作台**：设置弹层从单列长表单改为 214px 左侧分类导航 + 右侧独立滚动工作区 + 固定底栏；四个分类（常用 / 模型与语音 / 操控 / 更多）各自内聚，顶部标题、关闭按钮与底部「应用」形成稳定框架；`#connection` 直达「模型与语音」，`#setupVoice` 直达语音区，「更多设置 / 控制电脑 / 设置」直达「常用」；底栏仅在「更多」显示重置记忆，避免跨页签误导。
- **全界面统一玻璃面板与控件体系**：新增 `ui/studio-v2.css` 作为最终层设计系统——发丝边框 1px 冷灰描边、16–26px 圆角、冷白半透明表面、黑色药丸主按钮、统一下拉/输入/复选与焦点样式、发丝分割线、细滚动条；工作流弹层改为居中玻璃对话框 + 暗场遮罩，带粘性标题栏、统一工具条与空状态。
- **练习工作区去「卡中卡」**：移除包住整个练习区的白色大圆角卡片，标题/画布/输入坞/快捷提示/底部 Dock 统一到 1080px 中央轴线；海报画布保留单层白色圆角舞台与 500px 高度上限，配色工具条、输入坞与快捷词样式统一。
- **三大欢迎引导流程重做**：连接真实桌面、设置语音、免 Key 真实桌面试用统一为 860px 冷白玻璃面板（带圆角、细滚动区与薄滚动条）；四类连接路径卡片、服务商/模型 chips、密钥与测试动作行、语音包操作行、麦克风/短语音测试、试用步骤卡与底部操作全部重新排版，长内容在面板内滚动，不再铺在背景上。
- **欢迎页与背景再平衡**：右上 SIDiver 圆盘徽记缩小上移（中心 80% / 22.5%，半径 12.5%），与右侧主路径卡完全错开；移除 Header 的 `ATELIER` 小标签，品牌区只保留图标与 SIDiver 字标。
- **中 / 英 / 西三语验收**：自动化审计覆盖欢迎页、四类设置页签、练习画布、工作流、连接桌面、语音设置与试用的中/英/西三语界面，英文与西语零中文残留；`tests/language-es.test.mjs` 等 49 项测试全部通过。

## 1.7.1 全出血铂银液态玻璃背景

- **推翻重做整个背景层**：取消 1.7.0 的暖米色底 + 中央巨大白色 `.launchPane` 卡片及其边距、圆角、投影与半透明遮罩；所有页面改为全出血（full-bleed）直接铺在整窗背景上，彻底消除四周接缝与双层套娃留白。
- **黑白铂银画面（纯单色）**：新背景由 `ui/liquid-glass.mjs` 逐帧绘制并缓存底图——铂银冷灰天空、柔焦液态丝绸折面、细网格与十字定位标、右上角巨大的 SIDiver 哑光黑圆盘（白色降落伞弧线、吊绳与墨点徽记）与仪表轨道刻度、缓慢移动的白色卫星与呼吸光晕、底部层叠黑灰山脊和微尘颗粒；无任何彩色、无暖色残留。
- **全站控件悬浮玻璃**：Header、路径卡、底部 Dock 改为更通透的冷白液态玻璃，直接透出后方圆盘、轨道与山脊；设置弹层改用中性暗场遮罩与冷白实体表面，练习画布、工作流、语音面板及中/英/西三语布局全部保持零溢出、零中文残留。
- **保留 1.7.0 的布局与交互**：左主张 · 右路径欢迎页、四标签设置面板、发丝线图标家族、无方框底部 Dock 与黑色圆盘降落伞应用图标全部延续。
## 1.6.0 本地神经语音与实时视觉观察（StreamVox + MOSS-VL）

- **StreamVox 本地流式神经 TTS（`RoversCode/StreamVox` v3.1.2，Apache-2.0）**：设置 → 本机离线语音播报新增「语音引擎」三档——**自动（优先 StreamVox）** / **StreamVox 本地神经** / **系统语音**。StreamVox 运行在隔离的 Python 3.12 sidecar（`desktop/streamvox_worker.py`）中，通过逐行 JSON 协议流式回传 PCM16LE 音频块；主进程按「块」转发给渲染端独立的 `LiveAudioPlayer`（WebAudio）播放，形成「主进程回声门控 → 渲染端播放结束回执（`ttsAudioEnded`）→ 释放麦克风门控」的闭环。自动模式在 StreamVox 未安装、启动中或出错时立即回退系统语音，不阻塞播报；停止/新播报会即时 `cancel` 正在生成的任务。
- **内置可选模型只列 Apache-2.0 权重**：默认 `moss-tts-nano-onnx`（MOSS-TTS-Nano，100M，48 kHz，支持无参考音频纯文本直出，CPU 约 6× 实时 / CUDA 约 10× 实时，TTFB 约 17.6 ms CUDA），以及需要参考音频克隆的 `qwen3-tts-clone-0.6b-gguf`、`qwen3-tts-clone-1.7b-gguf`；研究/非商用模型（`breeze-tts-2-gguf`、`s2-pro-4b-gguf`）不进入默认列表。支持选择推理设备（自动 / CPU / GPU）与填写参考音频、参考文本；模型权重首次使用时由 StreamVox 从 ModelScope 拉取到 `%LOCALAPPDATA%\SIDiver\streamvox`。
- **安装 StreamVox 运行时**：在源码目录执行 `npm run streamvox:install`（自动检测 NVIDIA 显卡并安装 `[onnx-cuda,llama-cuda]`，否则安装 CPU 版；也可加 `-- --cpu` / `-- --directml` / `-- --cuda`，或用 `-- --python <python.exe>` 接管自建环境）。脚本会用 `uv` 准备 Python 3.12 并创建隔离虚拟环境 `%LOCALAPPDATA%\SIDiver\streamvox-venv`，不污染系统 Python；设置面板点击「检测本地引擎」即可热重试。
- **MOSS-VL-Realtime 实时视觉观察（`OpenMOSS/MOSS-VL`，Apache-2.0，可选本地/远程）**：设置中新增「MOSS-VL 实时视觉观察（本地 / 远程）」折叠面板。开启后 SIDiver 按 1/2 FPS 抓取当前屏幕 JPEG，按官方 WebSocket 协议（`/v1/realtime`，`start` / `frame` / `prompt` / `stop`）把带单调时间戳的画面推送给 `run_online_inference.py --serve`；解析原始输出并按 `<|silence|>` / `<|round_start|>` / `<|round_end|>` 协议聚合观察结果（过滤 `<|response|>`、`<|assistant|>`、`<go>` 等控制 token），支持实时半句字幕、观察日志、向画面提问；主动观察在有文本转语音开启时会同步播报。启动前会先访问 `/health` 并针对服务不可达、模型未加载、会话占用给出可操作错误。11B 模型推荐 24 GB 显存；本机 6 GB 显卡请连接远程 MOSS-VL 服务，不替换现有 Gemini Live / Qwen Live / OpenAI Realtime 云端链路。
- **不再集成 OpenAI Realtime Console**：该仓库只是 2024 年的最小示例模板，其有效思路（事件日志）已由 SIDiver 现有实时链路覆盖，因此不作为依赖引入。

## 1.5.1 实时模型更新

- **OpenAI Realtime 默认升级到 `gpt-realtime-2.1`**：对齐 2026-07-06 OpenAI 最新 Realtime 旗舰（旧 `gpt-realtime` 计划 2027-01-20 下线），保留 128K 上下文、工具调用与可调推理；SIDiver 明确使用 `reasoning.effort=low`，在旗舰质量与实时低延迟间取平衡。需要更快、更低成本时设置 `OPENAI_REALTIME_MODEL=gpt-realtime-2.1-mini`。
- **输入转写升级到 `gpt-live-transcribe`（`delay=low`）**：替换旧的 `gpt-4o-mini-transcribe`，降低语音识别尾字延迟。
- **Gemini Live / Qwen Live 默认保持最新**：Gemini 默认 `gemini-live-1`（2026-12-16 生产级实时模型），Qwen 默认 `qwen3.8-omni-flash-realtime`（2026-12-17 更新推荐款）。OpenAI 的 GPT-Live-1.2 属于独立 `/v1/live/sessions` 协议，不在 Realtime WebSocket 链路内。

## 1.5.0 速度与算法增强（全仓深挖）

- **Codex 会话预热（对齐 Freefall「会话打开即启动 app-server」）**：当视觉规划槽位选中 Codex 时，进入会话配置阶段就在后台启动隔离的 Codex app-server 并完成登录与模型发现；首个真实任务直接复用已热进程，不再等待约 1.5 秒的 CLI 冷启动。预热失败保持静默，真正执行任务时照常显示错误；重复调用幂等，忙碌或关闭时不会额外拉起进程。
- **稳定前缀提示缓存（对齐 MiniSkydive KV/Prompt Cache 思路）**：Anthropic Messages 请求把稳定规划指令标记为 `cache_control: ephemeral`；官方 OpenAI Responses 请求按指令与会话尺寸计算稳定的 `prompt_cache_key`（`sidiver-<sha256 前 32 位>`），多轮规划复用同一缓存通道以降低首字延迟与输入费用。自定义代理/中转地址绝不发送该字段，避免兼容性问题。
- **空闲覆盖层彻底隐藏（对齐 ThinkFlowLab 薄层降载思路）**：全屏透明标注窗口不再常驻可见——只在存在持久标注、预览标注、虚拟指针或控件编号时显示；点击脉冲在 500ms 后自动淡出并同步清理截屏守卫状态，`clear` / `clearPreview` / `clearControlNumbers` 后立即隐藏。共享桌面空闲时少一层全屏合成，桌面捕获与视觉感知更省电、更稳定。
- **Windows 即时打开应用（对齐 OpenSky `open` 指令的安全白名单）**：`/app open 计算器` / `打开应用 记事本` / `打开应用 Chrome` / `打开应用 下载` 在 Windows 上零模型直达：支持设置、记事本、计算器、文件资源管理器与桌面 / 下载 / 文档 / 图片 / 视频文件夹，以及开始菜单里的 `.lnk` 快捷方式精确/包含匹配（最多 8 个候选先选择再打开）；拒绝路径分隔符、盘符、协议和点文件，不能任意执行外部路径。
- **对照结论**：`opensky` 的 1440px JPEG78 压缩、OCR 区域增量、最小目标放大、活动/可见性判定、超时队列在 1.4.0 已具备；`Freefall` 的即时指令、裸域名、隐私守护与预算检查点已具备，本轮补齐其 Codex 预热；`MiniSkydive` 的电脑记忆、双模与全双工已具备，本轮补齐提示缓存；`ThinkFlowLab` 的 MCP、外部代理、就绪报告与单色玻璃已具备，本轮补齐覆盖层降载；`Ullr` 的敏感应用、引导与重锚定已具备。

## 1.4.0 OpenAI Skydive 体验对齐

- **独立动作速度（对齐 Skydive Action speed）**：设置 → 语音与操作选项中新增「动作速度」：仔细（Deliberate）/ 均衡（Balanced）/ 快速（Fast），只控制虚拟指针移动、拖拽与点击节奏，与「感知速度」（截图采样与边说边规划）互不干扰；旧版速度档位在升级后自动映射。
- **极速实时画面（Live video speed）**：实时语音面板新增画面速度档：标准 1 FPS 自适应 / 极速最高 2 FPS（Gemini Live 与 Qwen Live 生效）。极速档按 500ms 帧间隔持续感知屏幕变化（Gemini Live 同时限制在 1280×720 档以降低传输与视觉编码延迟），语音追问与动作触发时仍会立即抓取新帧，不改变既有去重与强制刷新语义。
- **自然语言撤销与操作摘要**：空闲时直接说/输入「撤销」「撤销刚才的操作」「undo」即可回退最近一次可核验的滚动或窗口布局；说「你做了什么」「刚才做了什么」「what have you done」会播报并显示最近任务摘要（动作链、应用名与是否可撤销）。敏感输入只显示「敏感输入（已隐藏）」，不泄露文字；中 / 英 / 西输出按界面语言生成。
- **标注调色板扩展**：在原有蓝 / 红 / 绿 / 琥珀 / 白 / 黑之外新增黄、橙、紫、粉、青、灰 6 种颜色，动作校验、工作流、MCP 工具 schema 与覆盖层渲染一致支持，浅色标注自动改用深色文字。
- **三语同步**：新增设置项与快捷答复全部覆盖简体中文 / English / Español，英文与西语界面零中文残留。

## 1.3.0 五仓能力对齐矩阵

| 参考仓库 | 已对齐的最有效能力 |
| --- | --- |
| `saadkamal/opensky` | 桌面视觉 / 编号控件 / 工作流 / 独立浏览器窗口 / 语音批准与停止 / Ask 策略 / 截图复制到剪贴板（1.3.0 新增）/ Esc 停止 / 临时媒体与上下文清理 |
| `ThinkFlowLab/openSkydive` | MCP 外部代理驱动 / 多步代理 / 演示与 Dry-run / 多模型提供商 / `doctor --json` 与 `readiness.json`（1.3.0 新增）/ 实时语音暂停与继续 / 首次练习与设置断点续配 |
| `walidboulanouar/freefall` | Dry-run、Background、Drive、Guide 四模式 / 离线即时指令（reload、zoom in/out/reset、again、another page、copy screen，1.3.0 补齐）/ 裸域名 + IANA TLD 白名单安全打开（1.3.0 新增）/ 应用偏好（app notes）/ 隐私应用排除（1.3.0 新增）/ 预算检查点 / 撤销与流程守护 |
| `UllrAI/OpenSkydive` | 敏感应用清单（1.3.0 新增）/ 练习引导 / Guide 标注与窗口重锚定 / 草稿与发送分离 / 动作节奏与预算暂停 / 停止清理临时标注 |
| `Valen-Team/open-skydive` | SIDiver 底座：工作流、编号控件、虚拟指针、后台浏览器、撤销、Windows AX、OCR、双脑与离线语音 |

## 1.3.0 新版亮点

- **隐私应用清单（对齐 UllrAI/OpenSkydive SensitiveApps 与 Freefall `--exclude-app`）**：设置 → 语音与操作选项中可填写隐私应用（每行一个进程或应用名），也可用 `/private list | add 应用名 | remove 序号 | clear` 管理；命中应用时任务开始前、每次截屏与 AX 读取前都会直接拦截，不会把画面发给任何模型。
- **Freefall 即时指令补齐**：`zoom in` / `zoom out` / `reset zoom`、`reload`、`again`（15 秒内重复上一次滚动距离）、`another page` / `one more page`（沿用上次滚动方向或向下翻一页），全部零模型调用。
- **裸域名安全打开**：`open example.com` / `打开 example.com/path` 直接以 HTTPS 打开；只有后缀位于 IANA 根域 TLD 白名单（1284 个）且不是本地程序/文档名（`.exe`、`.app`、`.csv`、`com.` 反向域名等）时才会识别为链接。
- **复制屏幕到剪贴板（对齐 OpenSky `copy_region` / screenshot）**：桌面模式说「复制屏幕 / 截屏到剪贴板 / copy screen」即可把当前共享屏幕画面写入系统剪贴板，不经过模型。
- **脱敏就绪报告（对齐 Freefall `readiness.json` 与 ThinkFlowLab doctor）**：启动约 1.5 秒后及每次打开诊断时写入 `%APPDATA%/SIDiver/readiness.json`，只包含检查项 id、名称、状态与修复建议，绝不含密钥、端点或用户文本。
- **中 / 英 / 西文案同步**：新增设置项与错误提示全部三语覆盖，英文 / 西语界面仍保持零中文残留。

## 1.2.0 新版亮点

- **SIDiver Mono 黑白液态玻璃**：整站改为纯黑白 / 石墨灰的单色编辑部风格。背景是纸白天空、一枚石墨圆盘、缓慢漂移的雾气、三层灰度山脊细线与瑞士网格；顶栏、欢迎主面板与底栏仍由 `@ybouane/liquidglass` 的真实折射着色器驱动，但色散、饱和度与着色全部收束为单色。旧极光配色与所有彩色渐变均已移除。
- **React 19 UI 外壳**：新增 `ui/react/shell.jsx`，顶栏、欢迎页与底栏由 React 组件渲染，经 esbuild 打包为 `ui/react-shell.js`（`npm run build:ui`）并同步挂载后再交给 `app.mjs` 绑定行为；现有 id 与文案顺序完整保留。
- **全新黑白品牌图标**：`assets/icon.svg` 重绘为黑色圆角方块 + 白色滑翔伞翼与天点，并重新生成 `icon.png` / `icon.ico` / `icon.icns`；运行时线条图标统一为 24px 网格、1.7px 描边的单色图标集。
- **单色覆盖全部界面**：欢迎页、真实桌面试用、练习画布（海报画布自动灰度）、工作流 / 设置面板以及 Moon Beat 小工作室对话框均已黑白化。
- **多语言清理**：英文 / 西班牙语界面零中文残留（含 aria-label、Moon Beat 工作室按钮），语言切换按钮改为 `EN / ES / ZH` 代码。
- **OpenSky 融合**：67 种语言的精确快捷短语（滚动 / 打开浏览器）保持可用，13px 最小字号与每屏一个实心主按钮的可读性规范贯穿整套单色界面。
- WebGL 不可用时自动降级为 CSS `backdrop-filter` 玻璃；系统开启“减弱动态效果”时使用静态帧，不持续占用 GPU；可在“设置 → 液态玻璃主题”关闭玻璃退回经典界面。

## 已具备的能力

### 继承并验证过的底座能力（Open Skydive）

- 桌面视觉规划与操作：屏幕截图 + 可访问性树 + 本地/云端视觉模型，支持练习画布、区域选择、明确审批（Ask always / Smart / Turbo）。
- 本地离线能力：内置离线快捷指令（滚动、切换标签、复制、回车/取消、换行等，中英西多语言），本地 Ollama / LM Studio 视觉接入，以及离线中英文语音识别（语音包按需安装）。
- 全双工实时语音：内置 OpenAI Realtime、Gemini Live、Qwen Live 与双脑校验（Dual brain）模块，可实时打断、接话，适配屏幕上下文。
- 自动化工作流、后台浏览器、MCP 服务与客户端注册、多语言界面（English / 简体中文 / Español）。
- 安全底线：敏感字段、密码、支付、终端、危险快捷键等多层审批；高价值操作不会在 Smart/Turbo 下跳过确认。

### 来自 MiniSkydive 的融合能力

- **跨会话电脑记忆（Computer Memory）**：在设置页新增“电脑记忆”面板，本机持久化已完成任务的目标、应用名和脱敏动作摘要（最多 100 条）；开始新的桌面任务时自动检索相关记忆并注入规划上下文。
- 通过 `/memory`、`/memory search 关键词`、`/memory on|off`、`/memory clear` 或设置面板管理；支持一键关闭和清空。
- 与底座已有的全双工实时流、快慢双模（Dual brain / 速度档位）协同工作，无需额外 Python 服务。

### 来自 Freefall 的融合能力

- **隐私守护（Privacy Guard）**：
  - 输入的文本、粘贴内容不会写入持久化电脑记忆；动作摘要中统一替换为 `type [hidden]` / `paste [hidden]`。
  - 目标、应用名、动作摘要会脱敏 API Key、Token、密码、私钥、银行卡号、邮箱与手机号；一旦检测到凭据/PII，整条任务记忆直接丢弃而不落盘。
  - 记忆文件仅保存在本机用户目录（`computer-memory.json`），权限 0600，原子写入；照片/截图和模型回复从不写入记忆。
  - 本地离线模式（Local）不发送屏幕与记忆到云端；视觉模式使用在线模型时，仅相关记忆条目会随任务请求发送，设置面板中有明确提示。
  - 继承 Freefall 推崇的 Dry-run / 引导模式（练习与仅标注）、纯本地语音识别、无遥测；桌面控制始终需要当前焦点与审批。
- 快捷指令继续本地执行不经过模型，新增复制、回车、Esc、换行等常用无风险指令。

### 来自 ybouane/liquidglass 与 saadkamal/opensky 的融合能力

- **液态玻璃材质**：`ui/liquid-glass.mjs` 与 `ui/glass.css` 从 `@ybouane/liquidglass` 移植折射、色散、高光与投影着色器，改为单 WebGL 上下文 + scissor 分层渲染，无需 `html-to-image`；每个面板拥有独立 `<canvas>` 玻璃层并带 28px 阴影留白，不会裁掉投影。
- **67 语言快捷短语**：`src/quick-phrases.mjs` 收录 OpenSky 的滚动（上/下）与打开浏览器短语，接入 `shortcut()` 兜底与 `browserAddress()` 入口；`tests/quick-phrases.test.mjs` 覆盖语言数、精确匹配边界与优先级。
- **视觉与可读性**：纸白天空、石墨圆盘、雾气、bokeh 粒子与三层山脊来自 OpenSky 的夜空/山脊母题，但整体转为黑白单色；正文 15px、最小辅助文字 13px 的高对比字号规范同样沿用。
- **单色编辑部语言**：参考 UllrAI/OpenSkydive 的克制半透明、细边与清晰状态字（`docs/design.md`），以及 ThinkFlowLab/openSkydive 的“一种玻璃材质、两种形状、12px 网格线条图标”规则，统一为瑞士编辑部式的黑白扁平高端感。

## Windows 安装包

- `out/SIDiver-1.9.8-windows-x64-installer.exe`：NSIS 安装版（每用户安装到 `%LOCALAPPDATA%\Programs\SIDiver`，无需管理员权限），带开始菜单快捷方式、卸载器与 `install-voice.cmd`。
- `out/SIDiver-1.9.8-windows-x64-portable.zip`：免安装便携版，解压后运行 `SIDiver.exe`。
- 安装包未做代码签名（本机构建，无签名证书），Windows SmartScreen 可能提示，选择“仍要运行”即可。
- 已内置中英文离线语音包（约 128 MB，Streaming Zipformer int8，SHA-256 校验），首次启动即可离线语音识别，无需另装组件；`install-voice.cmd` 仍保留用于修复或重装语音包。
- **自动更新**：默认每 24 小时检查 GitHub Releases（启动后约 15 秒首次检查），自动下载并校验新版本，在设置 → 更多点击「重启并更新」完成静默安装；可在同一页面关闭自动检查，或设置 `SIDIVER_UPDATE_URL` 覆盖更新通道。

### 发布新版本

```powershell
node tools/build-sidiver-windows.mjs --with-voice <speech-pack-dir>
node tools/publish-release.mjs                 # 生成 out/latest.json 并校验 SHA-256
$env:GITHUB_TOKEN = '<token>'
node tools/publish-release.mjs --publish       # 上传 GitHub Release 与更新清单（latest.json 最后上传）
```

### 从源码构建

```powershell
npm ci
node tools/build-react-ui.mjs
node tools/build-sidiver-windows.mjs
# 可选：打入离线语音包
node tools/build-sidiver-windows.mjs --with-voice .cache\speech-pack\zh-en.tar.bz2
```

需要 Windows x64、Node.js 22+、NSIS 3.x（`C:\Program Files (x86)\NSIS\makensis.exe` 或 `MAKENSIS` 环境变量）。构建脚本会下载并校验官方 Electron 45.7.0 win32-x64 zip，调用 `tools/stage-app.mjs` 打包，执行 `ELECTRON_RUN_AS_NODE` 冒烟测试，并输出 installer + portable zip + SHA-256。

## 测试与验证

```powershell
node --test tests/computer-memory.test.mjs
node --test tests/quick-phrases.test.mjs
node --test tests/language-es.test.mjs
```

## 许可与上游归属

SIDiver 以 Apache-2.0 许可发布，保留上游版权与许可文本；详见 `LICENSE` 与 `THIRD_PARTY_NOTICES.md`。SIDiver 名称、图标与新增的电脑记忆/隐私守护/液态玻璃主题/多语言快捷短语模块为本项目新增，不标识上游来源；上游代码版权归其各自作者所有。