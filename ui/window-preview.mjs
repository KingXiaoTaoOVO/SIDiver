export async function openWindowPreview(call, handoff = false) {
  const zh = document.documentElement.lang.startsWith('zh')
  const t = (cn, en) => (zh ? cn : en)
  const dialog = document.createElement('dialog')
  dialog.id = 'windowPreview'
  dialog.className = 'sdDialog'
  dialog.setAttribute('aria-labelledby', 'windowPreviewTitle')
  const request = (action, data) => call('windowShare', { action, ...data })
  const { windows, model } = await request('list', { handoff })

  const make = (tag, className, text) => {
    const element = document.createElement(tag)
    if (className) element.className = className
    if (text != null) element.textContent = text
    return element
  }

  const head = make('header', 'sdDialogHead')
  const titleWrap = make('div', 'sdDialogTitleWrap')
  const title = make('h2', '', (handoff ? t('报错交接', 'Report an error') : t('只读窗口问答', 'Read-only window')) + ' · ' + model)
  title.id = 'windowPreviewTitle'
  const subtitle = make(
    'p',
    'sdDialogSub',
    handoff ? t(
      '先拖框裁出报错，再拖动遮挡隐私。选择可信项目。确认后会在 Codex 保留只读线程，代码写入需另行授权。',
      'Drag to crop the error, then drag to redact. Choose a trusted project. Codex keeps the read-only thread. Approve code changes separately.',
    ) : t(
      '拖动遮挡敏感内容。刷新会清除遮挡。仅在确认后发送预览图和问题。',
      'Drag to mask. Refresh removes masks. Only the preview and question are sent on confirmation.',
    ),
  )
  titleWrap.append(title, subtitle)
  const close = make('button', 'sdDialogClose')
  close.type = 'button'
  close.title = t('关闭', 'Close')
  close.setAttribute('aria-label', t('关闭', 'Close'))
  close.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg><span></span>'
  close.lastChild.textContent = t('关闭', 'Close')
  head.append(titleWrap, close)

  const body = make('div', 'sdDialogBody')

  const windowField = make('div', 'sdDialogField')
  const windowLabel = make('label', '', t('目标窗口', 'Window'))
  windowLabel.htmlFor = 'windowPreviewSelect'
  const windowRow = make('div', 'sdDialogControlRow')
  const select = make('select')
  select.id = 'windowPreviewSelect'
  for (const item of windows) select.add(new Option(item.name, item.id))
  const refresh = make('button', 'outline sdBtn', t('获取预览', 'Preview'))
  refresh.type = 'button'
  windowRow.append(select, refresh)
  windowField.append(windowLabel, windowRow)
  body.append(windowField)

  const shot = make('div', 'sdDialogShot')
  const image = make('img', 'sdDialogImage')
  image.alt = t('窗口预览', 'Window preview')
  image.draggable = false
  image.hidden = true
  shot.append(image)
  body.append(shot)

  const askField = make('div', 'sdDialogField')
  const askLabel = make('label', '', handoff ? t('报错描述', 'Error description') : t('关于这个窗口的问题', 'Ask about this window'))
  askLabel.htmlFor = 'windowPreviewInput'
  const input = make(handoff ? 'textarea' : 'input')
  input.id = 'windowPreviewInput'
  input.maxLength = 2000
  input.placeholder = t('关于这个窗口的问题', 'Ask about this window')
  if (handoff) {
    input.rows = 4
    input.value = t('请排查截图中的报错。\n复现步骤\n1. ', 'Diagnose the error in this crop.\nSteps to reproduce\n1. ')
  }
  askField.append(askLabel, input)
  body.append(askField)

  const projectRow = make('div', 'sdDialogProjectRow')
  const choose = handoff ? make('button', 'outline sdBtn', t('选择 Codex 项目', 'Choose Codex project')) : null
  const destination = handoff ? make('p', 'sdDialogDestination') : null
  if (handoff) {
    choose.type = 'button'
    choose.disabled = true
    choose.onclick = () => run('project')
    destination.style.overflowWrap = 'anywhere'
    projectRow.append(choose, destination)
    body.append(projectRow)
  }

  const status = make('p', 'sdDialogStatus', windows.length ? '' : t('没有可用窗口', 'No windows available'))
  status.setAttribute('role', 'status')
  body.append(status)

  const foot = make('footer', 'sdDialogFoot')
  const cancel = make('button', 'outline sdBtn', t('取消', 'Cancel'))
  cancel.type = 'button'
  cancel.onclick = () => dialog.close()
  const send = make('button', 'solid sdBtn', handoff ? t('确认交给 Codex', 'Send to Codex') : t('确认发送此图', 'Send this preview'))
  send.type = 'button'
  foot.append(cancel, send)

  dialog.append(head, body, foot)
  close.onclick = () => dialog.close()

  let version, start
  let cropped = false,
    project = ''
  send.disabled = true
  refresh.disabled = !windows.length

  async function run(action, data = {}) {
    if (refresh.disabled) return
    start = null
    send.disabled = refresh.disabled = select.disabled = true
    if (handoff) {
      choose.disabled = input.disabled = true
      if (action === 'capture' || action === 'project') project = destination.textContent = ''
    }
    status.textContent = handoff && action === 'ask' ? t('已提交，等待只读分析…', 'Waiting for read-only analysis…') : '…'
    try {
      const result = await request(action, {
        id: select.value,
        version,
        ...data,
      })
      if (!dialog.open) return
      if (result.frame) {
        version = null
        image.src = result.frame
        image.hidden = false
        await image.decode()
        cropped = result.cropped
        version = result.revision
        refresh.textContent = t('刷新并清除遮挡', 'Refresh and clear masks')
      }
      if (handoff && action === 'project' && result.project) {
        project = result.project
        destination.textContent = 'Codex · ' + project
      }
      if (handoff && action === 'ask') {
        version = null
        status.textContent = t('已完成 · 线程 ', 'Completed · Thread ') + result.thread + ' · ' + result.answer
      } else status.textContent = result.answer || ''
    } catch (error) {
      version = null
      image.removeAttribute('src')
      image.hidden = true
      status.textContent = error.message
    } finally {
      refresh.disabled = false
      if (handoff) {
        input.disabled = false
        choose.disabled = !version || !cropped
      }
      send.disabled = !version || (handoff && (!project || !cropped))
    }
  }

  refresh.onclick = () => run('capture')
  send.onclick = () => run('ask', { question: input.value })
  input.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !send.disabled) {
      event.preventDefault()
      run('ask', { question: input.value })
    }
  })

  function point(event) {
    const r = image.getBoundingClientRect()
    const clamp = (n) => Math.min(1, Math.max(0, n))
    return [clamp((event.clientX - r.left) / r.width), clamp((event.clientY - r.top) / r.height)]
  }
  image.onpointerdown = (event) => {
    if (!version || refresh.disabled) return
    image.setPointerCapture(event.pointerId)
    start = point(event)
  }
  image.onpointercancel = () => {
    start = null
  }
  image.onpointerup = (event) => {
    if (!start) return
    const [x, y] = point(event)
    const [a, b] = start
    run(handoff && !cropped ? 'crop' : 'mask', {
      rect: {
        x: Math.min(a, x),
        y: Math.min(b, y),
        right: Math.max(a, x),
        bottom: Math.max(b, y),
      },
    })
  }

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close()
  })
  dialog.onclose = () => {
    dialog.remove()
    void request('close')
  }
  document.body.append(dialog)
  dialog.showModal()
}