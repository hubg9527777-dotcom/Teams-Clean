(() => {
  'use strict'
  const Core = globalThis.TeamsCleanCore
  const Dom = globalThis.TeamsCleanDom
  const names = { chat: '聊天', contacts: '联络人', activity: '活动' }
  const STEP_APPEAR_TIMEOUT_MS = 15000
  const LIST_SYNC_TIMEOUT_MS = 15000
  const BUILD_ID = 'chat-recording-audit-20261228'
  let running = false
  let busy = false
  let activeController = null
  let recorder = null
  let savingRecording = false
  let activeMacro = null
  let pausedMacro = null
  let state = freshState()
  const taskStates = new Map()
  let taskKey = ''
  let ui
  const history = []
  const acknowledgedAlerts = new WeakMap()
  const isolatedFetch = typeof fetch === 'function' ? fetch.bind(globalThis) : null

  function freshState () {
    return { processed: new Set(), failed: new Set(), retries: new Map(), issues: new Map(), unadaptedIds: new Set(), success: 0, skipped: 0, rounds: 0, rejected: new Set(), hidden: new Set(), uncertainIds: new Set(), phase: 'delete', hideSubmitted: new Set(), pendingProof: new Map(), excluded: new Set(), listVerification: null, removalVerification: null }
  }

  function init () {
    if (document.getElementById('teams-clean-account-host')) return
    const host = document.createElement('div')
    host.id = 'teams-clean-account-host'
    host.style.cssText = 'position:fixed;bottom:12px;right:12px;z-index:2147483647;font-family:Segoe UI,Arial,sans-serif;max-width:calc(100vw - 24px)'
    const shadow = host.attachShadow({ mode: 'closed' })
    const style = document.createElement('style')
    style.textContent = '#steps{white-space:pre-line;line-height:1.6;margin-top:8px;padding:7px;background:#f4f6fb;border-radius:4px;max-height:28vh;overflow:auto}:host([data-working="true"]) #steps,:host([data-working="true"]) label{display:none} .panel{box-sizing:border-box;width:340px;max-width:calc(100vw - 24px);padding:9px;background:#fff;color:#242424;border:1px solid #ccc;border-radius:8px;box-shadow:0 2px 10px #0002;font-size:12px}.tools{display:flex;gap:6px;align-items:center;flex-wrap:wrap}button,select{height:30px;padding:0 10px;border-radius:5px;border:1px solid #ccc;font:inherit;font-size:12px;max-width:100%}button{cursor:pointer;background:#eee}button:disabled{cursor:default;opacity:.55}#start{background:#107c10;color:#fff}#stop{background:#d13438;color:#fff}#status{font-size:12px;margin-top:7px;overflow-wrap:anywhere;line-height:1.5}details{font-size:12px;margin-top:6px;max-height:38vh;overflow:auto}p{line-height:1.6}pre{max-height:150px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px}textarea{box-sizing:border-box;width:100%;font:11px monospace;margin-top:6px}:host([data-working="true"]) .panel{width:210px}:host([data-working="true"]) .tools>:not(#stop),:host([data-working="true"]) details,:host([data-working="true"]) #diagnostics{display:none!important}:host([data-working="true"]) #status{max-height:38px;overflow:hidden}'

    const panel = document.createElement('div')
    panel.className = 'panel'
    const tools = document.createElement('div')
    tools.className = 'tools'
    const mode = document.createElement('select')
    mode.setAttribute('aria-label', '手动选择清理区域')
    for (const [value, text] of Object.entries(names)) {
      const option = document.createElement('option')
      option.value = value
      option.textContent = text
      mode.append(option)
    }
    mode.value = sessionStorage.getItem('teams-clean-kind-v6') || 'contacts'
    if (!names[mode.value]) mode.value = 'contacts'
    const action = createButton('action', '录制操作')
    const start = createButton('start', '开始清理')
    const engine = document.createElement('select')
    engine.setAttribute('aria-label', '聊天清理方式')
    for (const [value, label] of [['api', '接口（实验）'], ['macro', '全部聊天（录制）'], ['group', '仅群组（录制）']]) {
      const option = document.createElement('option'); option.value = value; option.textContent = label; engine.append(option)
    }
    const calibrate = createButton('calibrate', '校准接口')
    const probe = createButton('probe', '选取验证目标')
    const verify = createButton('verify', '已核对，启用批量')
    verify.hidden = true
    const stop = createButton('stop', '暂停')
    const continueButton = createButton('continue', '继续执行')
    const status = document.createElement('div')
    status.id = 'status'
    const details = document.createElement('details')
    const summary = document.createElement('summary')
    summary.textContent = '接口支持说明 / 运行日志'
    const explanation = document.createElement('p')
    explanation.textContent = 'v6.3.3：新增全部聊天和仅群组录制模式（群组删除同时退出群组）；聊天仍优先使用已校准接口。录制改为按记录行和控件定位，自动等待菜单、确认移除、恢复已识别错误、从顶部复扫。窗口变化后重新定位，不按旧屏幕坐标盲点。联系人和活动的旧录制需要重新录制一次。未确认结果会单独列出，不计作成功。接口认证仅在内存中保留。'
    const log = document.createElement('pre')
    const diagnose = createButton('diagnose', '复制诊断')
    const diagnostics = document.createElement('textarea')
    diagnostics.id = 'diagnostics'
    diagnostics.readOnly = true
    diagnostics.rows = 6
    diagnostics.hidden = true
    details.append(summary, explanation, log)
    tools.append(mode, engine, calibrate, probe, verify, action, start, stop, continueButton)
    tools.append(diagnose)
    const hideLabel = document.createElement('label')
    const autoHide = document.createElement('input')
    autoHide.type = 'checkbox'; autoHide.checked = true
    const hideText = document.createElement('span'); hideText.textContent = '删除结束后隐藏明确无法删除的聊天'
    hideLabel.append(autoHide, hideText)
    const groupLabel = document.createElement('label')
    const groupConsent = document.createElement('input')
    groupConsent.type = 'checkbox'; groupConsent.checked = false
    const groupText = document.createElement('span')
    groupText.textContent = '我确认删除群组聊天会同时退出群组'
    groupLabel.append(groupConsent, groupText)
    const steps = document.createElement('div')
    steps.id = 'steps'
    steps.setAttribute('aria-live', 'polite')
    panel.append(tools, hideLabel, groupLabel, steps, status, details, diagnostics)
    shadow.append(style, panel)
    document.documentElement.append(host)
    ui = { host, mode, engine, calibrate, probe, verify, action, start, stop, continueButton, status, log, details, diagnose, diagnostics, steps, autoHide, hideLabel, groupLabel, groupConsent }
    onUser(action, 'click', event => recorder ? finishRecordingAndRun(event) : startRecording(event))
    onUser(start, 'click', async () => {
      try {
        if (apiMode()) {
          const preserve = Boolean(pausedMacro) || (apiVerified && (state.success > 0 || state.failed.size > 0 || state.hidden.size > 0))
          if (apiProbeSucceeded && !apiVerified) apiVerified = true
          return startRun({ kind: 'chat', engine: 'api' }, preserve)
        }
        const key = savedKey(mode.value, currentChatScope())
        const saved = (await chrome.storage.local.get(key))[key]
        if (!saved) return setStatus('该区域还没有录制，请先录制一条完整操作')
        if (recorder || busy) return
        const preserve = Boolean(pausedMacro && pausedMacro.engine !== 'api' && JSON.stringify(pausedMacro) === JSON.stringify(saved))
        await startRun(saved, preserve)
      } catch (error) { setStatus(error.message) }
    })
    onUser(diagnose, 'click', exportDiagnostics)
    onUser(calibrate, 'click', handleCalibration)
    onUser(probe, 'click', handleProbe)
    onUser(verify, 'click', handleAcknowledgement)
    taskKey = currentTaskKey()
    onUser(groupConsent, 'change', () => setRunningUi())
    onUser(engine, 'change', () => { groupConsent.checked = false; switchTaskState(); setRunningUi(); setStatus('已切换聊天方式，请按该方式校准或录制') })
    onUser(stop, 'click', stopRun)
    onUser(continueButton, 'click', () => pausedMacro && startRun(pausedMacro, true))
    onUser(autoHide, 'change', () => { if (pausedMacro) state.autoHide = autoHide.checked })
    onUser(mode, 'change', () => {
      sessionStorage.setItem('teams-clean-kind-v6', mode.value)
      groupConsent.checked = false
      switchTaskState()
      setRunningUi()
      setStatus(`${names[mode.value]}：请先手动打开对应页面，录制或执行已存录制`)
    })
    if (typeof MutationObserver === 'function') new MutationObserver(() => { if (apiCalibration) updateSteps() }).observe(document.body, { childList: true, subtree: true })
    window.addEventListener('keydown', event => {
      if (event.isTrusted && event.key === 'Escape' && (running || recorder || apiCalibration)) stopRun()
    }, true)
    setRunningUi()
    setStatus(apiMode() ? 'v6.3.3：按面板三步操作。接口删除优先，结束后再隐藏明确被拒绝的记录。' : 'v6.3.3：选择用途并打开列表，从一条记录开始录制完整删除。录制中的手动删除会立即生效。')
  }

  function currentChatScope () { return ui.mode.value === 'chat' && !apiMode() ? ui.engine.value === 'group' ? 'group' : 'all' : null }
  function currentTaskKey () { return `${ui.mode.value}:${apiMode() ? 'api' : currentChatScope() || 'macro'}` }
  function switchTaskState () {
    ui.diagnostics.value = ''; ui.diagnostics.hidden = true; recordingDiagnostic = null
    taskStates.set(taskKey, { state, pausedMacro, lastMacroDiagnostic })
    taskKey = currentTaskKey()
    const previous = taskStates.get(taskKey)
    state = previous?.state || freshState()
    pausedMacro = previous?.pausedMacro || null
    lastMacroDiagnostic = previous?.lastMacroDiagnostic || null
  }

  function createButton (id, text) {
    const button = document.createElement('button')
    button.id = id
    button.textContent = text
    return button
  }

  function onUser (control, name, handler) {
    control.addEventListener(name, event => {
      if (event?.isTrusted !== true || control.disabled) return
      return handler(event)
    })
  }

  function savedKey (kind, scope) { return `teams-clean-macro-v6-${kind}${kind === 'chat' && ['all','group'].includes(scope) ? '-' + scope : ''}` }
  function viewport () { return { width: innerWidth, height: innerHeight, ratio: devicePixelRatio } }

  function startRecording (event) {
    if (busy || recorder) return
    const chatScope = currentChatScope()
    if (chatScope && !ui.groupConsent.checked) return setStatus('请先确认删除群组聊天会退出群组')
    pausedMacro = null
    recordingDiagnostic = null
    ui.diagnostics.value = ''; ui.diagnostics.hidden = true
    ui.details.open = false
    recorder = { kind: ui.mode.value, chatScope, trigger: null, actions: [], viewport: viewport(), page: { pathname: location.pathname, hash: location.hash }, lastEventTime: event.timeStamp, eventName: typeof PointerEvent === 'function' ? 'pointerdown' : 'mousedown' }
    recorder.onMouseDown = event => {
      if (savingRecording || !event.isTrusted || isExtensionEvent(event) || ![0, 2].includes(event.button)) return
      if (recorder.actions.length >= 40) { cancelRecording(); setStatus('超过 40 个后续点击，请录制较短流程'); return }
      const step = recordedMouseStep(event)
      step.delayMs = recordedDelay(event.timeStamp - recorder.lastEventTime)
      recorder.lastEventTime = event.timeStamp
      if (!recorder.trigger) {
        const row = recorder.kind === 'chat' ? chatRowFor(event.target) : Dom.rowFor(event.target)
        if (recorder.chatScope && step.type !== 'contextmenu' && Dom.intent(step) !== 'menu') {
          const control = interactiveControlFor(event.target)
          if (row && (!control || !control.matches(Dom.ACTIONS)) && !Dom.destructive(step)) {
            setStatus('已选中聊天行；请右键或点击更多选项开始录制')
            return
          }
        }
        try {
          recorder.rowAnchor = Dom.capture(row)
          recorder.sourceIdentity = Dom.identity(row)?.id
          recorder.sourceSnapshot = Dom.scan(recorder.rowAnchor)
        } catch (error) { cancelRecording(); setStatus(error.message); return }
        const rect = row?.getBoundingClientRect()
        recorder.trigger = { ...step, relativeToRow: Boolean(rect), rowTarget: !event.target.closest(Dom.ACTIONS), rowX: (event.clientX - rect.left) / rect.width, rowY: (event.clientY - rect.top) / rect.height, x: Math.round(event.clientX - rect.left), y: Math.round(event.clientY - rect.top) }
      } else {
        if (recorder.chatScope) {
          const info = chatRecordingInfo(event.target)
          step.chatLayerChecks = chatRecordingLayerChecks(event.target)
          if (info) {
            step.chatStage = info.stage; step.chatKind = info.kind
            step.label = '删除'
            step.control = { ...step.control, label: '删除' }
          }
          recordingDiagnostic = chatRecordingReport(recorder, step)
          setStatus(info ? (info.stage === 'menu' ? '已记录删除菜单，请点击弹窗内的删除确认' : '已记录删除确认，请点击保存并执行') : '本次点击未识别为删除步骤；可复制诊断检查')
        }
        recorder.actions.push(step)
      }
    }
    window.addEventListener(recorder.eventName, recorder.onMouseDown, true)
    ui.action.textContent = '保存并执行'
    setRunningUi()
    setStatus(`正在录制${names[recorder.kind]}：请完整删除一条（包含确认），再点“保存并执行”；暂停可取消录制`)
  }

  function cancelRecording () {
    if (recorder) window.removeEventListener(recorder.eventName, recorder.onMouseDown, true)
    recorder = null
    ui.action.textContent = '录制操作'
    setRunningUi()
  }

  async function finishRecordingAndRun (event) {
    if (!recorder || savingRecording) return
    const recorded = recorder
    savingRecording = true
    setRunningUi()
    const macro = { version: 6, rowSchema: 3, kind: recorded.kind, trigger: recorded.trigger, actions: recorded.actions.map(({ chatLayerChecks, ...step }) => step), trailingDelayMs: recordedDelay(event.timeStamp - recorded.lastEventTime), viewport: recorded.viewport, rowAnchor: recorded.rowAnchor, page: recorded.page }
    if (recorded.chatScope) macro.chatScope = recorded.chatScope
    try {
      Core.validateMacro(macro)
      if (macro.chatScope) { recordingDiagnostic = chatRecordingReport(recorded); validateChatRecording(macro) }
      if (!macro.rowAnchor) throw new Error('请完整录制一条列表记录的删除操作')
      if (![macro.trigger, ...macro.actions].some(step => Dom.destructive(step))) throw new Error('未录到删除、移除或隐藏控件，请录制完整删除流程')
      setStatus('正在等待手动删除同步，确认后自动保存并执行…')
      let absent = 0
      for (let i = 0; i < 100; i++) {
        if (recorder !== recorded) return
        if (location.pathname !== macro.page.pathname || location.hash !== macro.page.hash) throw new Error('当前页面与录制时不同，请返回相应列表后继续')
        const snapshot = verificationScan(macro)
        if (snapshot && !getVisibleFailureDialog(macro) && Dom.removalEvidence(recorded.sourceSnapshot, snapshot, recorded.sourceIdentity)) {
          if (++absent >= 6) break
        } else absent = 0
        await Core.sleep(150)
      }
      if (recorder !== recorded) return
      if (absent < 6) throw new Error('尚未确认手动删除成功；请核对列表。若记录已消失，可再次点击保存；若删除失败，请取消后重新录制')
      if (macro.kind === 'chat' && !macro.trigger.relativeToRow) throw new Error('聊天后备必须从聊天列表的一行开始录制，请重新录制')
      const key = savedKey(macro.kind, macro.chatScope)
      await chrome.storage.local.set({ [key]: macro })
      if (recorder !== recorded) return
      cancelRecording()
      savingRecording = false
      setRunningUi()
      if (!busy && !recorder) await startRun(macro, false)
    } catch (error) { setStatus(error.message) }
    finally { savingRecording = false; setRunningUi() }
  }

  function assertEnvironment (macro) {
    Core.assertActive(activeController?.signal)
    const current = viewport()
    if (macro.rowSchema === 3) {
      if (location.pathname !== macro.page?.pathname || location.hash !== macro.page?.hash) throw new Error('当前页面与录制时不同，请返回相应列表后继续')
      Dom.rootFor(macro.rowAnchor)
      return
    }
    if (current.width !== macro.viewport.width || current.height !== macro.viewport.height || current.ratio !== macro.viewport.ratio) throw new Error('窗口大小或缩放已改变，已暂停；请恢复录制时的大小或重新录制')
  }

  async function startRun (macro, resumed) {
    if (busy || recorder) return
    try { if (macro.engine !== 'api') Core.validateMacro(macro) } catch (error) { setStatus(error.message); return }
    if (macro.engine !== 'api' && macro.rowSchema !== 3) return setStatus('新版采用逐条核验清理；请重新录制一次完整删除，以建立列表定位')
    if (macro.kind !== ui.mode.value) return setStatus('录制用途与当前选择不一致，请重新选择')
    if (macro.kind === 'chat' && macro.engine !== 'api') {
      if (!macro.chatScope || macro.chatScope !== currentChatScope()) return setStatus('6.3.3 聊天录制模式已更新，请重新录制')
      if (!ui.groupConsent.checked) return setStatus('请先确认删除群组聊天会退出群组')
      try { validateChatRecording(macro) } catch (error) { return setStatus(error.message) }
    }
    busy = true
    running = true
    activeMacro = macro
    activeController = new AbortController()
    const signal = activeController.signal
    if (!resumed) { state = freshState(); state.autoHide = Boolean(ui.autoHide.checked); lastMacroDiagnostic = null }
    pausedMacro = null
    recordingDiagnostic = null
    ui.diagnostics.value = ''; ui.diagnostics.hidden = true
    ui.details.open = false
    setRunningUi()
    setStatus(resumed ? '正在继续执行，请用“暂停”停止' : '正在执行，请用“暂停”停止')
    try {
      if (!navigator.locks) throw new Error('此浏览器不支持分页互斥，请使用新版 Chrome / Edge')
      await navigator.locks.request(`teams-clean-v6-${macro.kind}`, { ifAvailable: true }, async lock => {
        if (!lock) throw new Error('另一个分页正在执行同一区域，请先暂停那个分页')
        Core.assertActive(signal)
        if (macro.engine === 'api') { await runApiChat(macro, signal) }
        else await runRecordedList(macro, signal)
        activeMacro = null
      })
    } catch (error) {
      pausedMacro = macro
      setStatus(error.name === 'AbortError' ? `已暂停；成功响应/界面确认 ${state.success}，结果待核对 ${state.uncertainIds.size}；点击“继续清理（保留进度）”恢复接口任务；录制任务点击“继续执行”` : `${error.message}；任务已暂停`)
    } finally {
      running = false
      busy = false
      activeController = null
      setRunningUi()
    }
  }

  function stopRun () {
    if (apiCalibration) { calibrationSerial++; stopNetworkHeartbeat(); networkCommand('end').then(() => networkCommand('cancel-capture')).catch(() => {}); apiCalibration = false; apiCommand('cancel').catch(() => {}); setStatus('已取消接口校准'); setRunningUi(); return }
    if (recorder) { cancelRecording(); setStatus('已取消录制；以前保存的录制仍保留'); return }
    if (!busy) return
    running = false
    pausedMacro = activeMacro
    activeController?.abort()
    setStatus('正在暂停，等待当前步骤退出…')
    setRunningUi()
  }

  function setRunningUi () {
    if (!ui) return
    const isApi = apiMode()
    ui.host.setAttribute('data-working', busy ? 'true' : 'false')
    ui.diagnose.disabled = busy || savingRecording || apiCalibration
    ui.mode.disabled = busy || Boolean(recorder) || apiCalibration
    ui.engine.style.display = ui.mode.value === 'chat' ? '' : 'none'
    ui.engine.disabled = busy || Boolean(recorder) || apiCalibration
    ui.calibrate.style.display = isApi ? '' : 'none'
    ui.calibrate.textContent = apiCalibration ? '2. 手动删除成功，验证一条' : '1. 开始校准'
    ui.calibrate.disabled = busy || Boolean(recorder)
    ui.probe.style.display = 'none'
    ui.probe.textContent = apiVerified || apiProbeSucceeded ? '4. 单条已完成' : probeTarget ? '4. 用接口删除这条' : '4. 选择验证聊天'
    ui.probe.disabled = busy || !apiReady || apiCalibration || apiVerified || apiProbeSucceeded || Boolean(pausedMacro?.targetId)
    ui.verify.style.display = 'none'
    ui.verify.disabled = busy || apiCalibration || (!apiManualAck && !apiProbeSucceeded)
    ui.verify.textContent = apiManualAck ? '3. 确认手动删除成功' : '5. 已核对，启用批量'
    ui.action.style.display = isApi ? 'none' : ''
    const needsGroupConsent = Boolean(currentChatScope()) && !ui.groupConsent.checked
    ui.action.disabled = busy || savingRecording || needsGroupConsent
    ui.start.textContent = isApi && pausedMacro ? '继续清理（保留进度）' : isApi ? apiVerified ? '开始清理' : apiProbeSucceeded && apiReady ? '3. 验证成功，开始清理' : '3. 等待接口验证' : '开始清理'
    ui.start.disabled = busy || Boolean(recorder) || apiCalibration || needsGroupConsent || (isApi && (!apiReady || (!apiVerified && !apiProbeSucceeded)))
    ui.stop.style.display = busy || recorder || apiCalibration ? '' : 'none'
    ui.stop.textContent = recorder || apiCalibration ? '取消录制/校准' : '暂停'
    ui.continueButton.style.display = !isApi && !busy && pausedMacro ? '' : 'none'
    ui.continueButton.disabled = needsGroupConsent
    ui.groupLabel.style.display = currentChatScope() ? '' : 'none'
    ui.groupConsent.disabled = busy || Boolean(recorder) || savingRecording
    ui.hideLabel.style.display = isApi ? '' : 'none'
    ui.autoHide.disabled = busy || apiCalibration
    updateSteps()
  }

  async function runRecordedList (macro, signal) {
    await requireSafeList(macro)
    for (const issue of state.issues.values()) if (issue.outcome !== 'uncertain') issue.attempts = 0
    await Core.runAdaptiveQueue({
      scan: () => requireSafeList(macro),
      execute: item => executeRecordedItem(macro, item),
      reset: async () => { await requireSafeList(macro); return Dom.scroll(macro.rowAnchor, true) },
      scroll: async () => { await requireSafeList(macro); return Dom.scroll(macro.rowAnchor) },
      // A virtualized/filtered list not showing a record is not positive evidence of deletion.
      reconcile: async () => false,
      reconcileSnapshot: async snapshot => {
        const confirmed = []
        for (const [id, proof] of state.pendingProof) {
          if (!state.failed.has(id) && !state.uncertainIds.has(id)) { state.pendingProof.delete(id); continue }
          const evidence = Dom.removalEvidence(proof.before, snapshot, id, state.processed)
          if (!evidence || getVisibleFailureDialog(macro) || transientLayers(macro, snapshot.root).length) continue
          await delay(450)
          const again = verificationScan(macro)
          if (again && !getVisibleFailureDialog(macro) && !transientLayers(macro, again.root).length && Dom.removalEvidence(proof.before, again, id, state.processed)) {
            confirmed.push(id)
          }
        }
        return confirmed
      },
      maxConsecutiveUncertain: 3,
      wait: (ms, currentSignal) => Core.sleep(ms, currentSignal),
      state, signal,
      status: (progress, pass, outcome, reason) => {
        setStatus(`${names[macro.kind]}：第 ${pass}/3 遍，移除已确认 ${progress.success}，未完成 ${progress.failed.size}（待核对 ${progress.uncertainIds.size}）${macro.chatScope === 'group' ? '，保留个人聊天 ' + progress.excluded.size : ''}${reason ? `；${reason}` : ''}`)
      }
    })
    setStatus(`${names[macro.kind]}扫描结束：移除已确认 ${state.success}，未完成 ${state.failed.size}，其中结果待核对 ${state.uncertainIds.size}。已从顶部复扫3遍；请刷新核对同步结果。${state.failed.size ? '可在运行日志查看未完成原因，未计为清理成功。' : ''}`)
    for (const issue of state.issues.values()) setStatus(`未完成：${issue.reason}`)
    // Keep the summary visible; details retain per-record failure reasons.
    if (state.failed.size) setStatus(`${names[macro.kind]}扫描结束：移除已确认 ${state.success}，未完成 ${state.failed.size}（待核对 ${state.uncertainIds.size}）；详情见运行日志。`)
    if (macro.chatScope === 'group') setStatus(`群组扫描结束：移除已确认 ${state.success}，保留个人聊天 ${state.excluded.size}，未完成 ${state.failed.size}（待核对 ${state.uncertainIds.size}）。请刷新核对。`)
    if (state.failed.size) pausedMacro = macro
  }

  async function executeRecordedItem (macro, item) {
    const transaction = { submitted: false, possible: false, stage: 'trigger' }
    let result
    let before
    try {
      if (!await recoverRecordedUi(macro)) return { outcome: 'failure', fatal: true, reason: '无法关闭当前弹层，已保留进度，请检查页面' }
      const current = Dom.scan(macro.rowAnchor).items.find(candidate => candidate.id === item.id)
      if (!current || current.signature !== item.signature) return { outcome: 'failure', reason: '执行前记录已变化，未发送删除' }
      current.element.scrollIntoView({ block: 'nearest' })
      await delay(100)
      before = Dom.scan(macro.rowAnchor)
      if (before.loading || !before.items.some(candidate => candidate.id === item.id && candidate.signature === item.signature)) return { outcome: 'transient', reason: '列表正在同步，未发送删除' }
      const guard = () => {
        const root = Dom.rootFor(macro.rowAnchor)
        const live = Dom.identity(current.element)
        if (!current.element.isConnected || !root.contains(current.element) || !isVisible(current.element) || !live || live.id !== item.id || live.signature !== item.signature) throw new Error('等待期间记录已改变，已阻止点击变化后的记录')
      }
      result = await replayOne(macro, current.element, transaction, guard)
      if (result?.outcome === 'excluded' && macro.chatScope === 'group' && !transaction.possible && !transaction.submitted) return result
      if (macro.chatScope && result?.fatal) {
        if ((transaction.submitted || transaction.possible) && before) state.pendingProof.set(item.id, { before, stable: 0 })
        lastMacroDiagnostic = { stage: transaction.stage, submitted: transaction.submitted, possible: transaction.possible, reason: result.reason }
        return { outcome: (transaction.submitted || transaction.possible) ? 'uncertain' : 'failure', fatal: true, reason: result.reason }
      }
      const outcome = typeof result === 'string' ? result : result?.outcome
      if ((outcome === 'success' || transaction.submitted || transaction.possible) && await waitForRecordRemoved(macro, item, before, outcome === 'rejected' || outcome === 'transient' ? 2000 : LIST_SYNC_TIMEOUT_MS)) return 'success'
      const lateFailure = getVisibleFailureDialog()
      if (lateFailure) {
        result = await handleFailureDialog(lateFailure)
        if ((transaction.submitted || transaction.possible) && await waitForRecordRemoved(macro, item, before, 2000)) return 'success'
      }
      const finalOutcome = typeof result === 'string' ? result : result?.outcome
      if (finalOutcome === 'rejected' || finalOutcome === 'transient') {
        if ((transaction.submitted || transaction.possible) && before) state.pendingProof.set(item.id, { before, stable: 0 })
        if (!await recoverRecordedUi(macro)) return { outcome: 'failure', fatal: true, reason: '错误弹窗无法恢复' }
        return { outcome: finalOutcome === 'rejected' ? 'rejected' : 'transient', reason: finalOutcome === 'rejected' ? 'Teams 明确拒绝此记录，将在下一遍复扫重试' : 'Teams 暂时失败，已关闭提示，将在下一遍复扫重试' }
      }
      if ((transaction.submitted || transaction.possible) && before) state.pendingProof.set(item.id, { before, stable: 0 })
      if (!await recoverRecordedUi(macro)) return { outcome: (transaction.submitted || transaction.possible) ? 'uncertain' : 'failure', fatal: true, reason: '录制失败后弹层无法恢复' }
      const reason = result?.reason || ((transaction.submitted || transaction.possible) ? '已提交点击但未确认移除，本轮不重复提交' : '步骤尚未完成，下一遍从该记录重新定位')
      if (!result?.reason) lastMacroDiagnostic = { stage: transaction.stage, submitted: transaction.submitted, reason }
      return { outcome: (transaction.submitted || transaction.possible) ? 'uncertain' : 'failure', reason }
    } catch (error) {
      if (error.name === 'AbortError') {
        if (transaction.submitted || transaction.possible) { if (before) state.pendingProof.set(item.id, { before, stable: 0 }); state.uncertainIds.add(item.id); state.failed.add(item.id); state.issues.set(item.id, { outcome: 'uncertain', reason: '提交后暂停，结果待核对' }) }
        throw error
      }
      if ((transaction.submitted || transaction.possible) && before) state.pendingProof.set(item.id, { before, stable: 0 })
      // A pointer handler or React render can remove the row before the event
      // sequence returns. Verify first; do not try to close a popup against an
      // unmounted or ambiguous list, and never submit a second delete.
      if ((transaction.submitted || transaction.possible) && before && await waitForRecordRemoved(macro, item, before, LIST_SYNC_TIMEOUT_MS).catch(verifyError => { if (verifyError.name === 'AbortError') { state.uncertainIds.add(item.id); state.failed.add(item.id); state.issues.set(item.id, { outcome: 'uncertain', reason: '核验时暂停，结果待核对' }); throw verifyError }; return false })) { state.pendingProof.delete(item.id); return 'success' }
      const recovered = await recoverRecordedUi(macro).catch(recoveryError => { if (recoveryError.name === 'AbortError') { if (state.pendingProof.has(item.id)) { state.uncertainIds.add(item.id); state.failed.add(item.id); state.issues.set(item.id, { outcome: 'uncertain', reason: '恢复界面时暂停，结果待核对' }) }; throw recoveryError }; return false })
      if (recovered || lastMacroDiagnostic?.stage !== 'recover-ui') lastMacroDiagnostic = { stage: transaction.stage, submitted: transaction.submitted, possible: transaction.possible, errorCode: listScanIssue(error) || 'event-or-verification-error', reason: '回放事件或核验异常' }
      return { outcome: (transaction.submitted || transaction.possible) ? 'uncertain' : 'failure', fatal: !recovered, reason: error.message }
    }
  }

  function listScanIssue (error) {
    // Fixed, non-sensitive categories. Never expose selectors, record
    // identities, or raw browser exceptions in exported diagnostics.
    if (error?.message === '录制列表未找到或存在多个匹配，请打开录制时的列表') return 'missing-or-ambiguous-list'
    if (error?.message === '列表结构已改变，请重新录制') return 'list-structure-changed'
    if (error?.message === '多条记录缺少可区分标识，无法安全逐条清理，请改从记录行的右键菜单录制') return 'duplicate-row-identity'
    return null
  }

  function verificationScan (macro) {
    Core.assertActive(activeController?.signal)
    if (location.pathname !== macro.page?.pathname || location.hash !== macro.page?.hash) throw new Error('当前页面与录制时不同，请返回相应列表后继续')
    try {
      const snapshot = Dom.scan(macro.rowAnchor)
      if (state.listVerification && !snapshot.loading) state.listVerification.recovered = true
      return snapshot
    } catch (error) {
      const issue = listScanIssue(error)
      if (!issue) throw error
      const previous = state.listVerification
      state.listVerification = { issue, observations: previous?.issue === issue ? previous.observations + 1 : 1, recovered: false }
      // React may temporarily unmount the original list, render two copies,
      // change its wrapper, or duplicate a row during synchronization.
      // Do not broaden the anchor or act on an ambiguous snapshot.
      return null
    }
  }

  async function waitForSafeList (macro) {
    for (let attempt = 0; attempt < Math.ceil(LIST_SYNC_TIMEOUT_MS / 150); attempt++) {
      const snapshot = verificationScan(macro)
      if (snapshot && !snapshot.loading) return snapshot
      await delay(150)
    }
    return null
  }

  async function requireSafeList (macro) {
    const snapshot = await waitForSafeList(macro)
    if (!snapshot) throw new Error('列表仍在同步或无法唯一识别，已保留进度，请检查原列表后继续')
    return snapshot
  }

  async function waitForRecordRemoved (macro, item, before, timeoutMs) {
    let stable = 0
    let evidence = ''
    for (let attempt = 0; attempt < Math.ceil(timeoutMs / 150); attempt++) {
      Core.assertActive(activeController?.signal)
      const snapshot = verificationScan(macro)
      const failure = getVisibleFailureDialog(macro)
      const blocked = snapshot ? transientLayers(macro, snapshot.root).length : 0
      const targetPresent = snapshot ? snapshot.items.some(candidate => candidate.id === item.id) : null
      const proof = snapshot && !failure && !blocked && Dom.removalEvidence(before, snapshot, item.id)
      if (proof) {
        stable = proof === evidence ? stable + 1 : 1
        evidence = proof
      } else { stable = 0; evidence = '' }
      // Only aggregates and fixed categories are exported; no row labels/IDs.
      state.removalVerification = {
        status: failure ? 'failure-dialog' : !snapshot ? 'list-unavailable' : snapshot.loading ? 'loading' : blocked ? 'blocking-layer' : targetPresent ? 'target-present' : stable >= 6 ? 'confirmed' : proof ? 'stabilizing' : 'insufficient-evidence',
        beforeCount: before.items.length, currentCount: snapshot?.items.length ?? null,
        targetPresent, sameRoot: snapshot ? before.root === snapshot.root : null,
        virtual: snapshot?.virtual ?? null, scrollable: snapshot?.scrollable ?? null,
        blockingLayers: blocked, stableObservations: stable
      }
      if (failure) return false
      if (stable >= 6) { lastMacroDiagnostic = { stage: 'verified', evidence }; return true }
      await delay(150)
    }
    return false
  }

  const LAYER_SELECTOR = '[role="menu"], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="listbox"]'

  function layerInspection (macro, knownRoot) {
    const root = knownRoot || (macro.rowSchema === 3 ? Dom.rootFor(macro.rowAnchor) : null)
    const bounds = root?.getBoundingClientRect()
    const overlaps = (a, b) => a && b && a.right > a.left && a.bottom > a.top && b.right > b.left && b.bottom > b.top && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
    const viewportBounds = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
    const recordedList = macro.kind === 'contacts' || macro.kind === 'activity' || Boolean(macro.chatScope)
    return [...document.querySelectorAll(LAYER_SELECTOR)].map(layer => {
      const rect = layer.getBoundingClientRect()
      const style = getComputedStyle(layer)
      const role = layer.getAttribute('role')
      const modal = layer.getAttribute('aria-modal') === 'true' || role === 'alertdialog'
      const focus = layer.contains(document.activeElement)
      const inViewport = overlaps(rect, viewportBounds)
      const intersects = Boolean(overlaps(rect, bounds))
      const visible = isVisible(layer)
      const listContainer = Boolean(root && layer.contains(root))
      const recorded = visible && !listContainer && macro.actions.some(step => step.scope && (step.scope.role === role || (step.scope.modal && modal)) &&
        (Boolean(step.scope.label && scopeSimilarity(layer, step.scope) >= 30) || [...layer.querySelectorAll(Dom.ACTIONS)].some(element => isVisible(element) && matchesRecordedControl(element, step))))
      // A zero-sized portal can still have positioned, visible children.
      const visibleDescendants = (visible && !listContainer && recordedList && !modal && !focus && !recorded ? [...new Set([...layer.children, ...layer.querySelectorAll(Dom.ACTIONS + ', ' + LAYER_SELECTOR)])] : [])
        .filter(e => isVisible(e) && overlaps(e.getBoundingClientRect(), viewportBounds))
      const protectedLayer = modal || focus || recorded || Boolean(layer.closest('[aria-modal="true"], [role="alertdialog"], [popover]'))
      let reason = 'blocking'
      if (!visible) reason = 'hidden'
      else if (listContainer) reason = 'list-container'
      else if (recordedList && !protectedLayer && !inViewport && visibleDescendants.length === 0) reason = 'outside-viewport'
      else if (recordedList && !protectedLayer && style.pointerEvents === 'none' && Number(style.opacity) === 0 && !visibleDescendants.some(e => getComputedStyle(e).pointerEvents !== 'none')) reason = 'transparent-inactive'
      // Nonmodal, in-flow sidebars are not deletion popups. Do not exempt
      // active, recorded, floating, or overlapping controls.
      else if (recordedList && root && !protectedLayer && inViewport && !intersects && ['listbox', 'dialog'].includes(role) &&
        ['static', 'relative'].includes(style.position) && !visibleDescendants.some(e => overlaps(e.getBoundingClientRect(), bounds)) &&
        !layer.querySelector('[role="menuitem"]') && ![...layer.querySelectorAll(Dom.ACTIONS)].some(e => isVisible(e) && Dom.destructive({ label: getOwnVisibleText(e), control: { tid: e.getAttribute('data-tid'), aria: e.getAttribute('aria-label') } }))) reason = 'separate-static-panel'
      return { layer, reason, role: diagnosticRole(layer), modal, focus, inViewport: Boolean(inViewport), intersects, recorded, position: ['static','relative','absolute','fixed','sticky'].includes(style.position) ? style.position : null,
        rect: { x: Math.round(rect.left), y: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) } }
    })
  }

  function layerReport (macro) {
    try {
      const inspected = layerInspection(macro)
      return { total: inspected.length, blocking: inspected.filter(entry => entry.reason === 'blocking').length,
        layers: inspected.slice(0, 40).map(({ layer, ...entry }) => entry) }
    } catch (_) { return { unavailable: true, reason: 'list-or-layer-inspection-failed' } }
  }

  async function recoverRecordedUi (macro) {
    const blocked = reason => {
      lastMacroDiagnostic = { stage: 'recover-ui', reason, layers: layerReport(macro) }
      return false
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      const snapshot = macro.rowSchema === 3 ? await waitForSafeList(macro) : null
      if (macro.rowSchema === 3 && !snapshot) return blocked('list-not-stable')
      if (macro.rowSchema !== 3) assertEnvironment(macro)
      const failure = getVisibleFailureDialog(macro)
      if (failure) { await handleFailureDialog(failure); continue }
      const layers = transientLayers(macro, snapshot?.root)
      if (!layers.length) return true
      const layer = layers[layers.length - 1]
      if (macro.chatScope ? !chatMenuInfo(layer) && !chatConfirmInfo(layer) : (!macro.actions.some(step => step.scope && findRecordedScope(step.scope) === layer) ||
        (['contacts', 'activity'].includes(macro.kind) && !layerInspection(macro).some(entry => entry.layer === layer && entry.recorded)))) {
        // Give disappearing React portals one brief chance to settle. Unknown
        // live popups are never clicked or confirmed automatically.
        if (attempt < 2) { await delay(250); continue }
        return blocked('unrecognized-layer')
      }
      const cancels = macro.chatScope ? (chatConfirmInfo(layer)?.cancel ? [chatConfirmInfo(layer).cancel] : []) : [...layer.querySelectorAll(Dom.ACTIONS)].filter(element => Dom.enabled(element) && isVisible(element) && /^(cancel|close|dismiss|取消|关闭|關閉|cancelar|cerrar|fechar)$/i.test(getOwnVisibleText(element)))
      if (cancels.length === 1) {
        const cancel = cancels[0]
        const rect = cancel.getBoundingClientRect()
        const guardCancel = macro.chatScope ? controlGuard(cancel, () => {
          assertEnvironment(macro)
          const current = transientLayers(macro)
          if (current.length !== 1 || current[0] !== layer || chatConfirmInfo(layer)?.cancel !== cancel) throw new Error('取消控件已改变，请手动处理当前弹窗')
        }) : () => {}
        dispatchLeftClick(cancel, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, guardCancel)
      } else if (!cancels.length && (layer.getAttribute('role') === 'menu' || layer.getAttribute('role') === 'listbox')) {
        layer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, composed: true }))
      } else return blocked('no-unique-dismiss-control')
      await delay(300)
    }
    return transientLayers(macro).length === 0 || blocked('layer-still-open')
  }

  function transientLayers (macro, knownRoot) {
    return layerInspection(macro, knownRoot).filter(entry => entry.reason === 'blocking').map(entry => entry.layer)
  }

  const CHAT_DELETE_LABEL = /^(?:删除|刪除|删除(?:此)?聊天|刪除(?:此)?聊天|删除(?:此)?群组聊天|刪除(?:此)?群組聊天|delete|delete (?:this )?chat|delete (?:this )?group chat)$/i
  const CHAT_CANCEL_LABEL = /^(?:取消|cancel)$/i
  const CHAT_LEAVE_LABEL = /^(?:离开|離開|退出|离开聊天|離開聊天|离开群组|離開群組|leave|leave chat|leave group chat)$/i
  const CHAT_BLOCK_LABEL = /^(?:封锁|封鎖|阻止|取消封锁|取消封鎖|解除封锁|解除封鎖|封锁联系人|封鎖聯絡人|block|unblock|block contact|unblock contact)$/i

  function chatActionLabels (element) {
    return [element.innerText || element.textContent, element.getAttribute('aria-label'), element.getAttribute('title')].filter(Boolean).map(value => value.replace(/\s+/g, ' ').trim())
  }
  function exactChatActions (layer, expression) {
    return [...layer.querySelectorAll(Dom.ACTIONS)].filter(e => isVisible(e) && !isExtensionElement(e) && chatActionLabels(e).some(label => expression.test(label)))
  }
  function hasConflictingChatAction (layer) {
    const intents = [CHAT_DELETE_LABEL, CHAT_CANCEL_LABEL, CHAT_LEAVE_LABEL, CHAT_BLOCK_LABEL]
    return [...layer.querySelectorAll(Dom.ACTIONS)].filter(isVisible).some(element => {
      const labels = chatActionLabels(element)
      const visibleLabel = (element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim()
      if (labels.some(label => CHAT_DELETE_LABEL.test(label)) && visibleLabel && !CHAT_DELETE_LABEL.test(visibleLabel)) return true
      return intents.filter(expression => labels.some(label => expression.test(label))).length > 1 ||
        (labels.some(label => CHAT_DELETE_LABEL.test(label)) && labels.some(label => !CHAT_DELETE_LABEL.test(label) && ((Dom.destructive({ label }) && Dom.intent({ label }) !== 'delete') || /^(?:離開|离开|退出|leave|hide|隱藏|隐藏)$/i.test(label))))
    })
  }

  function chatRecordingInfo (target) {
    const candidates = []
    for (let node = target; node instanceof Element; node = node.parentElement) {
      if (!node.matches(LAYER_SELECTOR)) continue
      const info = chatMenuInfo(node) || chatConfirmInfo(node)
      if (info && info.action.contains(target)) candidates.push(info)
    }
    if (!candidates.length || candidates.some(info => info.kind !== candidates[0].kind || info.stage !== candidates[0].stage || info.action !== candidates[0].action)) return null
    return candidates[candidates.length - 1]
  }

  function chatRecordingLayerChecks (target) {
    const checks = []
    for (let node = target; node instanceof Element && checks.length < 8; node = node.parentElement) {
      if (!node.matches(LAYER_SELECTOR)) continue
      checks.push({ role: diagnosticRole(node), visible: isVisible(node),
        modal: node.getAttribute('aria-modal') === 'true',
        deleteCount: exactChatActions(node, CHAT_DELETE_LABEL).length,
        cancelCount: exactChatActions(node, CHAT_CANCEL_LABEL).length,
        leaveCount: exactChatActions(node, CHAT_LEAVE_LABEL).length,
        blockCount: exactChatActions(node, CHAT_BLOCK_LABEL).length,
        conflictingActions: hasConflictingChatAction(node),
        recognized: Boolean(chatMenuInfo(node) || chatConfirmInfo(node)) })
    }
    return checks
  }

  function chatRecordingReport (recorded, nextStep) {
    const actions = [...recorded.actions, ...(nextStep ? [nextStep] : [])]
    return { active: Boolean(recorder), scope: recorded.chatScope, triggerType: recorded.trigger?.type || null,
      triggerIsMenu: Dom.intent(recorded.trigger || {}) === 'menu', triggerRowTarget: recorded.trigger?.rowTarget ?? null,
      stepCount: actions.length, steps: actions.map(step => ({ type: step.type, stage: step.chatStage || null, kind: step.chatKind || null, intent: Dom.intent(step) || null, layerRole: ['menu','listbox','dialog','alertdialog'].includes(step.scope?.role) ? step.scope.role : null, layerChecks: step.chatLayerChecks || [] })) }
  }

  function chatMenuInfo (layer) {
    if (!layer || !['menu', 'listbox'].includes(layer.getAttribute('role')) || !isVisible(layer)) return null
    if (hasConflictingChatAction(layer)) return null
    const deletes = exactChatActions(layer, CHAT_DELETE_LABEL)
    if (deletes.length !== 1 || !Dom.enabled(deletes[0])) return null
    // Group membership is identified by the menu's explicit Leave action, not
    // a display name or the chat ID's suffix. Never click Leave or Block.
    const leaves = exactChatActions(layer, CHAT_LEAVE_LABEL).length
    const blocks = exactChatActions(layer, CHAT_BLOCK_LABEL).length
    const group = leaves === 1 && blocks === 0
    const personal = blocks === 1 && leaves === 0
    if (!group && !personal) return null
    return { stage: 'menu', kind: group ? 'group' : 'personal', action: deletes[0], layer }
  }

  function chatConfirmInfo (layer) {
    if (!layer || !isVisible(layer) || !(['dialog', 'alertdialog'].includes(layer.getAttribute('role')) || layer.getAttribute('aria-modal') === 'true')) return null
    if (hasConflictingChatAction(layer)) return null
    const deletes = exactChatActions(layer, CHAT_DELETE_LABEL)
    const cancels = exactChatActions(layer, CHAT_CANCEL_LABEL)
    if (deletes.length !== 1 || cancels.length !== 1 || !Dom.enabled(deletes[0]) || !Dom.enabled(cancels[0])) return null
    const heading = [...layer.querySelectorAll('h1,h2,h3,[role="heading"]')].filter(isVisible).map(getOwnVisibleText)
    const text = String(layer.innerText || layer.textContent || '').replace(/\s+/g, ' ').trim()
    const labelledBy = (layer.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).slice(0, 10).map(id => document.getElementById(id)).filter(node => node && layer.contains(node) && isVisible(node)).map(getOwnVisibleText)
    const candidates = [...heading, ...labelledBy, layer.getAttribute('aria-label') || '', text]
    const kinds = new Set()
    for (const candidate of candidates) {
      if (/^(?:删除此群组聊天|刪除此群組聊天|删除此群聊|Delete this group chat)\s*[?？]/i.test(candidate.trim())) kinds.add('group')
      else if (/^(?:删除此聊天|刪除此聊天|Delete this chat)\s*[?？]/i.test(candidate.trim())) kinds.add('personal')
    }
    if (kinds.size !== 1) return null
    const kind = [...kinds][0]
    // Refuse a personal title if the body explicitly announces departure.
    if (kind === 'personal' && /(?:離開此群組|离开此群组|退出此群组|leave (?:this|the) group)/i.test(text)) return null
    return { stage: 'confirm', kind, action: deletes[0], cancel: cancels[0], layer }
  }

  function validateChatRecording (macro) {
    const invalid = reason => { throw new Error('录制未通过：' + reason + '。请复制诊断或取消后重新录制') }
    if (!['all','group'].includes(macro.chatScope) || macro.kind !== 'chat' || macro.rowSchema !== 3) invalid('录制用途不匹配')
    if (!(macro.trigger.type === 'contextmenu' || (!macro.trigger.rowTarget && Dom.intent(macro.trigger) === 'menu'))) invalid('第一步不是聊天行右键/更多按钮')
    if (macro.actions.length !== 2) invalid('需要两次删除点击，实际记录 ' + macro.actions.length + ' 次')
    if (macro.actions[0].chatStage !== 'menu') invalid('未识别菜单内的删除按钮或聊天类型')
    if (macro.actions[1].chatStage !== 'confirm') invalid('未识别删除确认窗口')
    if (!['personal','group'].includes(macro.actions[0].chatKind) || macro.actions[0].chatKind !== macro.actions[1].chatKind) invalid('菜单与确认窗口的聊天类型不一致')
    if (macro.actions.some(step => step.type !== 'click' || Dom.intent(step) !== 'delete')) invalid('录制包含非删除操作')
    if (macro.chatScope === 'group' && macro.actions[0].chatKind !== 'group') invalid('仅群组模式必须重新录制一条群组聊天')

  }

  function uniqueChatLayer (macro, stage) {
    const layers = transientLayers(macro)
    const candidates = layers.map(layer => stage === 'menu' ? chatMenuInfo(layer) : chatConfirmInfo(layer)).filter(Boolean)
    if (!candidates.length) return null
    // A nested listbox/menu can be part of the same popup (not another
    // independent dialog). Never merge distinct actions or chat types.
    const info = candidates.find(candidate => candidates.every(other => candidate.layer.contains(other.layer) && candidate.action === other.action && candidate.kind === other.kind))
    if (!info || layers.some(layer => layer !== info.layer && (!info.layer.contains(layer) || layer.getAttribute('aria-modal') === 'true' || !['menu','listbox'].includes(layer.getAttribute('role'))))) return null
    return info
  }

  async function waitChatLayer (macro, stage) {
    for (let i = 0; i < Math.ceil(STEP_APPEAR_TIMEOUT_MS / 150); i++) {
      assertEnvironment(macro)
      const failure = getVisibleFailureDialog(macro)
      if (failure) return { failure }
      const info = uniqueChatLayer(macro, stage)
      if (info) return info
      await delay(150)
    }
    return null
  }

  async function replayScopedChat (macro, row, transaction, guard) {
    assertEnvironment(macro)
    validateChatRecording(macro)
    if (!ui.groupConsent.checked) return { outcome: 'failure', fatal: true, reason: '清理群组需明确确认退出群组' }
    row.scrollIntoView({ block: 'nearest' })
    await nextPaint()
    const target = await targetAtMacroPoint(macro, row)
    if (!target) return macroFailure('trigger', '无法定位聊天行菜单，请检查列表', macro.trigger, row)
    guard()
    await dispatchRecordedAction(target, replayPointForTrigger(target, macro, row), { ...macro.trigger, isTrigger: true }, guard)
    transaction.stage = 'chat-menu'
    const menu = await waitChatLayer(macro, 'menu')
    if (menu?.failure) return handleFailureDialog(menu.failure)
    if (!menu) return { outcome: 'failure', fatal: true, reason: '无法唯一确认个人或群组聊天菜单，已停止' }
    if (macro.chatScope === 'group' && menu.kind === 'personal') {
      guard()
      menu.layer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, composed: true }))
      for (let i = 0; i < 20; i++) { if (!transientLayers(macro).length) return { outcome: 'excluded', reason: '保留个人聊天（仅群组模式）' }; await delay(100) }
      return { outcome: 'failure', fatal: true, reason: '个人聊天菜单未关闭，请手动关闭后继续' }
    }
    const checkedMenu = () => {
      guard()
      const live = uniqueChatLayer(macro, 'menu')
      if (!live || live.layer !== menu.layer || live.kind !== menu.kind || live.action !== menu.action) throw new Error('聊天菜单已改变，阻止删除')
    }
    await dispatchRecordedAction(menu.action, replayPointForStep(menu.action, macro.actions[0]), macro.actions[0], checkedMenu, () => { transaction.possible = true })
    transaction.stage = 'chat-confirm'
    const confirmation = await waitChatLayer(macro, 'confirm')
    if (confirmation?.failure) return handleFailureDialog(confirmation.failure)
    if (!confirmation || confirmation.kind !== menu.kind || (macro.chatScope === 'group' && confirmation.kind !== 'group')) {
      return { outcome: 'uncertain', fatal: true, reason: '确认窗口与聊天类型不一致或未出现；不点击确认，请手动核对' }
    }
    const checkedConfirm = () => {
      guard()
      const live = uniqueChatLayer(macro, 'confirm')
      if (!ui.groupConsent.checked || !live || live.layer !== confirmation.layer || live.kind !== menu.kind || live.action !== confirmation.action) throw new Error('删除确认窗口已改变，阻止确认')
    }
    await dispatchRecordedAction(confirmation.action, replayPointForStep(confirmation.action, macro.actions[1]), macro.actions[1], checkedConfirm, () => { transaction.submitted = true })
    transaction.stage = 'verify-removal'
    await delay(300)
    const failure = await waitForFailureDialog(350)
    return failure ? handleFailureDialog(failure) : 'success'
  }

  async function replayOne (macro, row, transaction = { submitted: false }, guard = () => {}) {
    if (macro.chatScope) return replayScopedChat(macro, row, transaction, guard)
    assertEnvironment(macro)
    const failure = getVisibleFailureDialog()
    if (failure) return handleFailureDialog(failure)
    if (row) { row.scrollIntoView({ block: 'nearest' }); await nextPaint() }
    await delay(macro.rowSchema === 3 ? 100 : macro.trigger.delayMs)
    const target = await targetAtMacroPoint(macro, row)
    if (!target) return macroFailure('trigger', '首次点击未匹配录制控件（请重新录制；诊断将报告命中的节点）', macro.trigger, row)
    guard()
    await dispatchRecordedAction(target, replayPointForTrigger(target, macro, row), { ...macro.trigger, isTrigger: true }, guard, () => {
      if (macro.trigger.type === 'click' && !macro.trigger.rowTarget && Dom?.destructive(macro.trigger)) {
        if (macro.actions.length) transaction.possible = true; else transaction.submitted = true
      }
    })
    for (let stepIndex = 0; stepIndex < macro.actions.length; stepIndex++) {
      transaction.stage = `step-${stepIndex + 1}`
      const recordedStep = macro.actions[stepIndex]
      const step = normalizeRecordedStep(recordedStep)
      await delay(macro.rowSchema === 3 ? Math.min(step.delayMs, 500) : step.delayMs)
      assertEnvironment(macro)
      const dialog = getVisibleFailureDialog()
      if (dialog) return handleFailureDialog(dialog)
      const action = await waitForRecordedStep(step, STEP_APPEAR_TIMEOUT_MS)
      assertEnvironment(macro)
      const lateDialog = getVisibleFailureDialog()
      if (lateDialog) return handleFailureDialog(lateDialog)
      if (!action) return macroFailure(`step-${stepIndex + 1}`, `第 ${stepIndex + 1} 个后续步骤未出现或未匹配；可能菜单未打开或页面忽略脚本事件`, step, row)
      // If a recorded row navigation opens an unscoped destructive button,
      // require it to belong to this row or an explicit recorded popup.
      if (macro.rowSchema === 3 && (Dom.destructive(step) || transaction.submitted || transaction.possible) && !step.scope && !row?.contains(action)) return { outcome: 'failure', reason: '破坏性步骤不在当前记录或录制弹层内，请从记录菜单重新录制' }
      guard()
      await dispatchRecordedAction(action, replayPointForAction(action, step), step, guard, () => {
        // A confirmation may be labelled only OK/Yes. Once any destructive action was
        // dispatched, keep the result uncertain until positive evidence is available.
        if (Dom?.destructive(step) || (transaction.possible && stepIndex === macro.actions.length - 1)) {
          if (stepIndex === macro.actions.length - 1) transaction.submitted = true; else transaction.possible = true
        }
      })
    }
    transaction.stage = 'verify-removal'
    await delay(macro.rowSchema === 3 ? 300 : macro.trailingDelayMs)
    const finalFailure = await waitForFailureDialog(350)
    if (finalFailure) return handleFailureDialog(finalFailure)
    // The row-aware verifier already checks that dialogs are closed and the
    // result is stable; do not wait twice or fail on a temporary unmount.
    if (macro.rowSchema === 3) return 'success'
    if (!await waitForFixedPositionToSettle(macro, 10000)) throw new Error('菜单或确认弹窗长时间未关闭')
    return 'success'
  }

  async function handleFailureDialog (dialog) {
    const outcome = Dom?.failureKind(getAccessibleText(dialog)) || 'rejected'
    if (dialog.getAttribute('role') === 'alert' && dialog.getAttribute('aria-modal') !== 'true') {
      acknowledgedAlerts.set(dialog, getAccessibleText(dialog))
      return outcome
    }
    closeFailureDialog(dialog)
    for (let attempt = 0; attempt < 20; attempt++) {
      await delay(100)
      if (!getVisibleFailureDialog()) return outcome
    }
    throw new Error('失败弹窗无法关闭，请手动点击确定后继续')
  }

  async function verifyChatRemoved (item) {
    for (let attempt = 0; attempt < 100; attempt++) {
      Core.assertActive(activeController.signal)
      const dialog = getVisibleFailureDialog()
      if (dialog) return handleFailureDialog(dialog)
      if (!getChatItems().some(current => current.id === item.id)) return 'success'
      await delay(100)
    }
    throw new Error('点击已完成，但未确认该聊天从列表移除，请检查后继续')
  }

  // Recheck the selected control itself as well as the record. A page can
  // recycle the same button node synchronously during pointer/mouse events.
  function controlGuard (target, guard = () => {}, allowHover = false) {
    const fingerprint = () => JSON.stringify([target.tagName, target.getAttribute('role'), target.getAttribute('data-tid'), target.getAttribute('aria-label'), getOwnVisibleText(target)])
    const original = fingerprint()
    const layer = target.closest('[role="menu"], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="listbox"]')
    return () => {
      guard()
      if (!target.isConnected || !Dom.enabled(target) || (!isVisible(target) && !(allowHover && hoverControlAvailable(target))) ||
        fingerprint() !== original || target.closest('[role="menu"], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="listbox"]') !== layer) {
        throw new Error('点击期间控件已改变或禁用，已阻止后续点击')
      }
    }
  }

  async function dispatchRecordedAction (target, point, step, guard = () => {}, onDispatch = () => {}) {
    assertEnvironment(activeMacro)
    guard()
    if (Dom && !Dom.enabled(target)) throw new Error('控件尚未启用，将重新定位')
    if (!target?.isConnected || (!isVisible(target) && !(step.isTrigger && hoverControlAvailable(target)))) throw new Error('点击前控件已消失，请检查后继续')
    const checked = controlGuard(target, guard, step.isTrigger)
    checked()
    dispatchMouseMove(target, point)
    checked()
    return isRightMouseAction(step) ? dispatchRightClick(target, point, checked) : dispatchLeftClick(target, point, checked, onDispatch)
  }
  let localNetworkTemplate = null
  let calibrationSerial = 0
  let apiTransport = 'network'
  let apiManualAck = false
  let apiProbeSucceeded = false
  let apiProbeId = ''
  let lastNetworkResult = null
  let networkHeartbeat = null
  let networkDeadline = 0
  let templateExpiryTimer = null
  let calibrationIssue = null
  let apiCalibration = false
  let apiReady = false
  let apiVerified = false
  let apiFamily = ''
  let apiSourceId = ''
  let probeTarget = null
  let apiProbe = false

  function apiMode () { return ui.mode.value === 'chat' && ui.engine.value === 'api' }
  function apiCandidates () {
    return getChatItems().filter(item => TeamsCleanApiPolicy.chatId(item.id) && item.id !== apiSourceId && item.id !== apiProbeId && item.id.split('@')[1] === apiFamily)
  }

  async function handleCalibration () {
    if (busy || recorder) return
    for (const control of [ui.calibrate, ui.mode, ui.engine, ui.start, ui.probe, ui.verify]) control.disabled = true
    const serial = ++calibrationSerial
    try {
      if (!apiCalibration) {
        pausedMacro = null
        state = freshState()
        localNetworkTemplate = null
        apiTransport = 'network'
        apiReady = false
        apiVerified = false
        apiManualAck = false
        apiProbeSucceeded = false
        apiProbeId = ''
        lastNetworkResult = null
        calibrationIssue = null
        probeTarget = null
        ui.verify.hidden = true
        await networkCommand('begin', { ids: getChatItems().map(item => item.id).filter(TeamsCleanApiPolicy.chatId).slice(0, 2000) })
        networkDeadline = Date.now() + 120000
        if (serial !== calibrationSerial) return
        apiCalibration = true
        startNetworkHeartbeat()
        setStatus('下一步：手动删除且只删除一条普通聊天，确认列表已移除，再点击“2. 手动删除成功，验证一条”；这会通过接口删除面板所示的另一条聊天。校准时不会自动批量删除。')
      } else {
        await networkCommand('end')
        apiCalibration = false
        const info = await networkCommand('capture-status')
        if (serial !== calibrationSerial) return
        apiFamily = info.template?.family || ''
        apiSourceId = info.sourceId || ''
        apiManualAck = true
        ui.verify.hidden = false
        await handleAcknowledgement()
        if (serial !== calibrationSerial || !apiReady) return
        await handleProbe()
      }
    } catch (error) {
      calibrationIssue = error.pending ? 'pending' : 'calibration-failed'
      apiCalibration = Boolean(error.pending)
      apiReady = false
      apiManualAck = false
      ui.verify.hidden = true
      if (!apiCalibration) { await networkCommand('end').catch(() => {}); stopNetworkHeartbeat() }
      const count = networkDiagnostic?.observed
      setStatus(`${error.message}${Number.isFinite(count) ? `；浏览器观察 ${count} 条修改请求` : ''}；请点击“复制诊断”。仅剩群组或未捕获请求时，可改用全部聊天/仅群组（录制）`)
    } finally { setRunningUi() }
  }

  async function handleAcknowledgement () {
    if (busy || apiCalibration) return
    if (apiManualAck) {
      ui.verify.disabled = true
      try {
        if (apiTransport === 'network') {
          const info = await networkCommand('ack-calibration')
          localNetworkTemplate = info.executionTemplate || null
          if (!localNetworkTemplate) throw new Error('未取得分页内校准模板，请重新校准')
          networkDeadline = Date.now() + 300000
          armTemplateExpiry()
          stopNetworkHeartbeat()
        }
        apiManualAck = false
        apiReady = true
        ui.verify.hidden = true
        probeTarget = chooseProbeTarget()
        networkDeadline = Date.now() + 300000
        setStatus(probeTarget ? `正在自动接口验证：${shortText(getOwnVisibleText(probeTarget.element))}。完成后核对列表，再点第3步。` : '没有可验证聊天；请滚动加载普通聊天后重新校准。')
      } catch (error) {
        apiReady = false
        apiManualAck = false
        ui.verify.hidden = true
        setStatus(`${error.message}；请回到第1步重新校准`)
      } finally { setRunningUi() }
      return
    }
    if (!apiReady || !apiProbeSucceeded) return
    apiVerified = true
    ui.verify.hidden = true
    setRunningUi()
    setStatus('已核对单条删除。点击“开始清理”；暂停后点击“继续清理（保留进度）”。')
  }

  function updateSteps () {
    if (!ui.steps) return
    if (!apiMode()) {
      if (currentChatScope()) {
        ui.steps.textContent = `${currentChatScope() === 'group' ? '仅群组：保留个人聊天。' : '全部聊天：删除个人与群组聊天。'} 群组删除会退出群组。
勾选确认后，打开聊天列表；点击录制操作，录制一条${currentChatScope() === 'group' ? '群组' : ''}聊天：右键或更多 → 删除 → 确认删除。
保存并执行；无须接口校准。自动区分两类菜单和确认窗口。未知或不一致的弹窗会暂停。
停止：暂停；恢复：继续执行。`
        return
      }
      ui.steps.textContent = recorder ? '当前：完整手动删除一条，包含确认。\n下一步：点击“保存并执行”，会立即清理后续记录。' : `录制步骤：\n1. 手动打开${names[ui.mode.value]}列表。\n2. 点击“录制操作”，从一条记录的右键或更多按钮开始，完整删除一条。\n3. 等待该条消失，再点击“保存并执行”。\n自动逐条核验、关闭已识别错误、从顶部复扫3遍。旧录制需更新一次。\n停止：点击“暂停”；恢复：点击“继续执行”。`
      return
    }
    const preview = getChatItems().find(item => TeamsCleanApiPolicy.chatId(item.id) && !/只有我|only me|just me/i.test(getOwnVisibleText(item.element)))
    const next = busy ? (state.phase === 'hide' ? '当前：删除阶段已结束，正在隐藏明确被拒绝的记录。' : '当前：接口删除中。') : pausedMacro ? '当前：已暂停；点击继续清理，保留删除和隐藏进度。' : apiCalibration ? `当前：手动删除一条普通聊天，确认成功后点第2步。接口将验证剩余列表中的一条；当前候选：${preview ? shortText(getOwnVisibleText(preview.element)) : '请滚动列表加载普通聊天'}` : apiVerified ? '当前：可开始清理。' : apiProbeSucceeded ? '当前：核对刚才接口验证的聊天确实移除，再点第3步。' : '当前：点第1步开始校准。'
    ui.steps.textContent = `1. 开始校准 → 手动删除一条普通聊天。\n2. 确认手动删除成功 → 自动接口验证另一条。\n3. 核对接口验证成功 → 开始清理。\n接口直接发删除请求。先尝试删除全部已加载聊天，再隐藏明确被拒绝的记录。不会按“只有我”名称直接隐藏。\n${next}`

  }

  function stopNetworkHeartbeat () {
    if (networkHeartbeat !== null) clearInterval(networkHeartbeat)
    networkHeartbeat = null
  }
  function startNetworkHeartbeat () {
    stopNetworkHeartbeat()
    if (typeof setInterval !== 'function') return
    networkHeartbeat = setInterval(() => {
      if ((!apiCalibration && apiTransport !== 'network') || !apiMode() || Date.now() > networkDeadline) { stopNetworkHeartbeat(); return }
      networkCommand('keepalive').catch(() => {
        stopNetworkHeartbeat()
        if (apiTransport === 'network' && !localNetworkTemplate && !busy) {
          apiReady = false; apiManualAck = false; apiVerified = false; ui.verify.hidden = true
          setRunningUi(); setStatus('浏览器层校准已失效，请回到第1步重新校准')
        }
      })
    }, 20000)
  }

  function apiCommand (action, data = {}) {
    if (action === 'delete') return sendNetworkDelete(data.id)
    if (action === 'cancel') return Promise.resolve({ cancelled: true })
    if (action === 'status') return Promise.resolve({})
    return Promise.reject(new Error('未知接口操作'))
  }

  function expireNetworkTemplate () {
    clearTimeout(templateExpiryTimer)
    templateExpiryTimer = null
    localNetworkTemplate = null
    apiReady = false
    apiVerified = false
  }

  function armTemplateExpiry () {
    clearTimeout(templateExpiryTimer)
    if (!localNetworkTemplate) return
    templateExpiryTimer = setTimeout(() => {
      if (Date.now() < networkDeadline) return armTemplateExpiry()
      expireNetworkTemplate()
      if (!busy) { setRunningUi(); setStatus('接口校准已超过五分钟未成功使用，凭据已清除，请重新校准') }
    }, Math.max(1, networkDeadline - Date.now()))
    // Node-based isolated tests use timer objects; browsers return numeric IDs.
    templateExpiryTimer?.unref?.()
  }

  async function sendNetworkDelete (id) {
    if (!isolatedFetch) { const error = new Error('当前环境不支持独立接口请求'); error.notSent = true; throw error }
    if (localNetworkTemplate && Date.now() >= networkDeadline) {
      expireNetworkTemplate()
      const error = new Error('接口校准已过期，未发送请求，请重新校准')
      error.notSent = true
      throw error
    }
    let prepared
    try { prepared = localNetworkTemplate
      ? { request: TeamsCleanApiPolicy.requestFor(localNetworkTemplate, id), headers: localNetworkTemplate.headers }
      : await networkCommand('prepare-delete', { id }) } catch (error) { error.notSent = true; throw error }
    const controller = new AbortController()
    const abort = () => controller.abort()
    const parentSignal = activeController?.signal
    parentSignal?.addEventListener('abort', abort, { once: true })
    if (parentSignal?.aborted) controller.abort()
    const timeout = setTimeout(abort, 25000)
    let outcome = 'uncertain'
    try {
      const response = await isolatedFetch(prepared.request.url, { method: prepared.request.method, headers: prepared.headers,
        body: prepared.request.body, credentials: 'include', redirect: 'error', signal: controller.signal })
      const text = response.status === 200 ? await TeamsCleanApiPolicy.readResponse(response) : ''
      if (response.status !== 200) await response.body?.cancel().catch(() => {})
      outcome = TeamsCleanApiPolicy.result(response.status, text)
      lastNetworkResult = { status: response.status, outcome, responseKeys: TeamsCleanApiPolicy.schema(text) }
      if (outcome === 'success' && localNetworkTemplate) { networkDeadline = Date.now() + 300000; armTemplateExpiry() }
      return { status: response.status, outcome, retryMs: TeamsCleanApiPolicy.retryAfter(response.headers.get('Retry-After')) }
    } catch (_) { lastNetworkResult = { status: 0, outcome: 'uncertain', responseKeys: [] }; return { status: 0, outcome: 'uncertain', retryMs: 0 } }
    finally {
      clearTimeout(timeout)
      parentSignal?.removeEventListener('abort', abort)
      if (!localNetworkTemplate) await networkCommand('release-delete', { outcome }).catch(() => {})
      if (outcome === 'auth') expireNetworkTemplate()
    }
  }

  function chooseProbeTarget () {
    const candidates = apiCandidates()
    return candidates.find(item => !/只有我|only me|just me/i.test(getOwnVisibleText(item.element))) || candidates[0] || null
  }

  async function handleProbe () {
    if (busy || !apiReady || apiCalibration || recorder) return
    if (apiVerified || apiProbeSucceeded || pausedMacro?.targetId) return
    if (!probeTarget) {
      probeTarget = chooseProbeTarget()
      setStatus(probeTarget ? `单条验证将删除：${shortText(getOwnVisibleText(probeTarget.element))}；点击“4. 用接口删除这条”执行。` : '当前没有同类型聊天 ID，请滚动聊天列表后重试')
      setRunningUi()
      return
    }
    const item = apiCandidates().find(candidate => candidate.id === probeTarget.id)
    if (!item) { probeTarget = null; setStatus('指定验证聊天已不在当前列表，请重新选取'); setRunningUi(); return }
    apiProbe = true
    await startRun({ kind: 'chat', engine: 'api', targetId: item.id }, false)
    apiProbe = false
    setRunningUi()
  }

  async function runApiChat (macro, signal) {
    if (!apiReady || apiCalibration) throw new Error('请先校准一次实际成功的聊天删除')
    if (!apiVerified && !apiProbe) throw new Error('请完成第2步接口单条验证，核对聊天确实移除后再点击第3步')
    if (state.phase === 'hide' && !macro.targetId) return runHideRejected(signal)
    let emptyRounds = 0
    let sweep = 0
    if (!macro.targetId) { resetChatLists(); await delay(500) }
    let consecutiveRejected = 0
    const cancel = () => { apiCommand('cancel').catch(() => {}) }
    signal.addEventListener('abort', cancel, { once: true })
    try {
      for (;;) {
        Core.assertActive(signal)
        for (const candidate of getChatItems()) {
          if (!TeamsCleanApiPolicy.chatId(candidate.id) || candidate.id.split('@')[1] !== apiFamily) state.unadaptedIds.add(candidate.id)
        }
        const item = apiCandidates().find(candidate => (!macro.targetId || macro.targetId === candidate.id) && !state.failed.has(candidate.id) && !state.processed.has(candidate.id))
        if (!item) {
          if (macro.targetId) throw new Error('指定验证聊天已移除或当前未加载，请重新选择目标')
          const moved = scrollChatLists()
          emptyRounds = moved ? 0 : emptyRounds + 1
          if (emptyRounds >= 5) {
            if (++sweep < 3) { resetChatLists(); emptyRounds = 0; await delay(700); continue }
            const incompatible = state.unadaptedIds.size
            setStatus(`接口队列结束：返回成功 ${state.success}，跳过 ${state.skipped}，结果待核对 ${state.uncertain || 0}；当前另有 ${incompatible} 条未适配类型。请刷新核对，仅覆盖已加载的列表。`)
            if (state.autoHide && state.rejected.size && !state.uncertainIds.size) { state.phase = 'hide'; await runHideRejected(signal) }
            return
          }
          await delay(500)
          continue
        }
        emptyRounds = 0
        let response
        for (let attempt = 0; attempt < 4; attempt++) {
          Core.assertActive(signal)
          setStatus(`接口处理中；成功响应 ${state.success}，跳过 ${state.skipped}`)
          try { state.rounds++; response = await apiCommand('delete', { id: item.id }) } catch (error) {
            if (error.notSent) throw new Error(`未发送删除请求：${error.message}`)
            response = { outcome: 'uncertain', status: 0 }
          }
          if (signal.aborted) {
            if (response.outcome === 'success') { state.processed.add(item.id); state.success++ }
            else if (!['rejected', 'throttled', 'auth'].includes(response.outcome)) { state.failed.add(item.id); state.uncertainIds.add(item.id); state.uncertain = (state.uncertain || 0) + 1 }
            Core.assertActive(signal)
          }
          if (response.outcome !== 'throttled') break
          if (attempt === 3) throw new Error('连续四次限流，已暂停；请稍后继续')
          const seconds = Math.ceil(response.retryMs / 1000)
          setStatus(`Teams 限流，按服务端要求等待 ${seconds} 秒；可随时暂停`)
          await delay(response.retryMs)
        }
        if (response.outcome === 'success') {
          state.processed.add(item.id)
          state.success++
          consecutiveRejected = 0
          if (macro.targetId) {
            probeTarget = null
            apiProbeSucceeded = true
            apiProbeId = item.id
            ui.verify.hidden = true
            setStatus('接口验证返回成功。请核对刚才指定聊天确实移除，再点击“3. 验证成功，开始清理”。刷新整个网页需要重新校准。')
            return
          }
        } else if (response.outcome === 'auth') {
          localNetworkTemplate = null
          apiReady = false
          apiVerified = false
          throw new Error('认证失效（401），请刷新并重新校准；不会把所有聊天标记为不可删除')
        } else if (response.outcome === 'rejected') {
          state.failed.add(item.id)
          state.skipped++
          if ([200, 400, 403, 409, 422].includes(response.status)) state.rejected.add(item.id)
          consecutiveRejected = [404, 410].includes(response.status) ? consecutiveRejected + 1 : 0
          setStatus(`服务端拒绝 HTTP ${response.status}，已跳过当前聊天；成功 ${state.success}，跳过 ${state.skipped}`)
          if (macro.targetId) throw new Error('单条验证被拒绝，不能启用批量；请改选普通聊天重新校准')
          if (consecutiveRejected >= 3) throw new Error('连续三条返回 404/410，可能是接口发生变化，已暂停；请重新校准')
        } else {
          state.failed.add(item.id)
          state.uncertainIds.add(item.id)
          state.uncertain = (state.uncertain || 0) + 1
          if (macro.targetId) throw new Error(`单条验证结果无法确认（HTTP ${response.status}），不能启用批量，请先在 Teams 核对`)
          setStatus(`一条请求结果待核对（HTTP ${response.status}），已隔离且不自动重发；继续其他聊天。待核对 ${state.uncertainIds.size}`)
        }
        await delay(1000)
      }
    } finally { signal.removeEventListener('abort', cancel) }
  }
  // Only a completed delete rejection enters this phase. Names never decide eligibility.
  async function runHideRejected (signal) {
    for (const list of document.querySelectorAll('[data-tid*="chat-list"], [role="tree"], .fui-Tree')) {
      if (isVisible(list) && list.scrollHeight > list.clientHeight + 8) list.scrollTop = 0
    }
    await delay(200)
    let emptyRounds = 0
    for (;;) {
      Core.assertActive(signal)
      const item = getChatItems().find(candidate => state.rejected.has(candidate.id) && !state.hidden.has(candidate.id))
      if (!item) {
        const moved = scrollChatLists()
        emptyRounds = moved ? 0 : emptyRounds + 1
        if (emptyRounds >= 5) {
          state.phase = 'done'
          const remaining = state.rejected.size - state.hidden.size
          setStatus(`清理结束：批量删除成功响应 ${state.success}，隐藏界面确认 ${state.hidden.size}，拒绝删除但未确认隐藏 ${remaining}，结果待核对 ${state.uncertain || 0}。仅覆盖已加载且接口适配的聊天，请刷新核对。`)
          return
        }
        await delay(500)
        continue
      }
      emptyRounds = 0
      setStatus(`删除阶段已结束；正在隐藏无法删除的聊天；隐藏已确认 ${state.hidden.size}`)
      if (state.hideSubmitted.has(item.id)) throw new Error('这条聊天已发送隐藏点击但未确认移除，请手动核对；不会重复点击')
      await hideRejectedItem(item, signal)
      state.hidden.add(item.id)
      state.hideSubmitted.delete(item.id)
      await delay(300)
    }
  }

  function exactHideAction (root) {
    const matches = [...root.querySelectorAll('button, [role="menuitem"], [role="button"]')]
      .filter(element => !isExtensionElement(element) && isVisible(element) && Dom.enabled(element) && /^(隐藏|隱藏|隐藏聊天|隱藏聊天|hide|hide chat)$/i.test(getOwnVisibleText(element)))
    return matches.length === 1 ? matches[0] : null
  }

  async function hideRejectedItem (item, signal) {
    const layers = () => [...document.querySelectorAll('[role="menu"], [role="dialog"], [role="alertdialog"]')].filter(isVisible)
    const guard = () => {
      Core.assertActive(signal)
      if (!item.element.isConnected || !isVisible(item.element) || !getChatItems().some(current => current.id === item.id && current.element === item.element)) throw new Error('隐藏目标已变化，已阻止点击其他聊天')
    }
    guard()
    if (layers().length) throw new Error('存在未关闭的菜单或弹窗，请关闭后继续隐藏')
    item.element.scrollIntoView({ block: 'nearest' })
    revealTarget(item.element, item.element)
    await nextPaint()
    guard()
    if (layers().length) throw new Error('隐藏前出现其他菜单或弹窗，已停止')
    const rect = item.element.getBoundingClientRect()
    dispatchRightClick(item.element, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, guard)
    let action = null
    let menu = null
    for (let attempt = 0; attempt < 50; attempt++) {
      guard()
      const visible = layers()
      if (visible.length === 1 && visible[0].getAttribute('role') === 'menu') { menu = visible[0]; action = exactHideAction(menu) }
      if (action) break
      await delay(100)
    }
    if (!action) throw new Error('未找到唯一的聊天右键菜单“隐藏”，请手动核对界面后继续；未点击其他菜单项')
    const menuGuard = controlGuard(action, () => {
      guard()
      if (layers().length !== 1 || layers()[0] !== menu || exactHideAction(menu) !== action) throw new Error('隐藏菜单已变化，已阻止后续点击')
    })
    menuGuard()
    const point = action.getBoundingClientRect()
    dispatchLeftClick(action, { x: point.left + point.width / 2, y: point.top + point.height / 2 }, menuGuard, () => state.hideSubmitted.add(item.id))
    let absent = 0
    let confirmedDialog = false
    for (let attempt = 0; attempt < 100; attempt++) {
      // Do not confirm an unrelated dialog after the target has disappeared.
      if (!getChatItems().some(current => current.id === item.id)) {
        if (++absent >= 2 || item.element.isConnected === false) { state.hidden.add(item.id); state.hideSubmitted.delete(item.id); return }
        await delay(100)
        continue
      } else absent = 0
      guard()
      const dialogs = layers()
      if (!confirmedDialog && dialogs.length === 1 && ['dialog', 'alertdialog'].includes(dialogs[0].getAttribute('role'))) {
        const dialog = dialogs[0]
        const confirm = exactHideAction(dialog)
        if (confirm) {
          confirmedDialog = true
          const checked = controlGuard(confirm, () => {
            guard()
            if (layers().length !== 1 || layers()[0] !== dialog || exactHideAction(dialog) !== confirm) throw new Error('隐藏确认框已变化，已阻止后续点击')
          })
          const box = confirm.getBoundingClientRect()
          dispatchLeftClick(confirm, { x: box.left + box.width / 2, y: box.top + box.height / 2 }, checked)
        }
      }
      await delay(100)
    }
    throw new Error('已点击隐藏，但未确认聊天从列表移除；请手动核对，不会计为成功或重复点击')
  }

  function dispatchMouseMove (target, point) {
    if (!running || !target || typeof target.dispatchEvent !== 'function') return false
    dispatchPointerIfSupported(target, 'pointermove', point, -1, 0)
    target.dispatchEvent(mouseEvent('mousemove', point, -1, 0))
    return true
  }

  function mouseActionType (event) {
    return event.button === 2 ? 'contextmenu' : 'click'
  }

  function isRightMouseAction (step) {
    return step?.type === 'contextmenu' || step?.button === 2
  }

  function dispatchLeftClick (target, point, guard = () => {}, onDispatch = () => {}) {
    if (!running || !target || typeof target.dispatchEvent !== 'function') return false
    guard()
    onDispatch()
    dispatchPointerIfSupported(target, 'pointerdown', point, 0, 1)
    guard()
    if (!target.isConnected) return true
    target.dispatchEvent(mouseEvent('mousedown', point, 0, 1))
    guard()
    if (!target.isConnected) return true
    dispatchPointerIfSupported(target, 'pointerup', point, 0, 0)
    guard()
    if (!target.isConnected) return true
    target.dispatchEvent(mouseEvent('mouseup', point, 0, 0))
    guard()
    if (!target.isConnected) return true
    target.dispatchEvent(mouseEvent('click', point, 0, 0))
    return true
  }

  function dispatchRightClick (target, point, guard = () => {}) {
    if (!running || !target || typeof target.dispatchEvent !== 'function') return false
    guard()
    dispatchPointerIfSupported(target, 'pointerdown', point, 2, 2)
    guard()
    if (!target.isConnected) return true
    target.dispatchEvent(mouseEvent('mousedown', point, 2, 2))
    guard()
    if (!target.isConnected) return true
    dispatchPointerIfSupported(target, 'pointerup', point, 2, 0)
    guard()
    if (!target.isConnected) return true
    target.dispatchEvent(mouseEvent('mouseup', point, 2, 0))
    guard()
    if (!target.isConnected) return true
    target.dispatchEvent(mouseEvent('contextmenu', point, 2, 0))
    return true
  }

  function mouseEvent (type, point, button, buttons) {
    return new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      button,
      buttons,
      clientX: Number.isFinite(point?.x) ? point.x : 0,
      clientY: Number.isFinite(point?.y) ? point.y : 0
    })
  }

  function dispatchPointerIfSupported (target, type, point, button, buttons) {
    if (typeof PointerEvent !== 'function') return
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      pointerType: 'mouse',
      isPrimary: true,
      button,
      buttons,
      clientX: point.x,
      clientY: point.y
    }))
  }

  function macroPoint (macro, row) {
    if (macro.trigger.relativeToRow && row) {
      const rect = row.getBoundingClientRect()
      if (macro.rowSchema === 3) return { x: Math.round(rect.left + Math.max(0.02, Math.min(0.98, macro.trigger.rowX)) * rect.width), y: Math.round(rect.top + Math.max(0.05, Math.min(0.95, macro.trigger.rowY)) * rect.height) }
      return { x: Math.round(rect.left + macro.trigger.x), y: Math.round(rect.top + macro.trigger.y) }
    }
    return { x: macro.trigger.x, y: macro.trigger.y }
  }

  async function targetAtMacroPoint (macro, row = null) {
    if (row && macro.trigger.relativeToRow) {
      row.scrollIntoView({ block: 'nearest' })
      await nextPaint()
      if (!running) return null
    }
    let point = macroPoint(macro, row)
    let target = pageElementFromPoint(point.x, point.y)
    if (macro.rowSchema === 3 && row) {
      revealTarget(row, row)
      for (let attempt = 0; attempt < 30; attempt++) {
        await delay(150)
        if (!running || !row.isConnected) return null
        point = macroPoint(macro, row)
        target = pageElementFromPoint(point.x, point.y)
        if (macro.trigger.type === 'contextmenu' || macro.trigger.rowTarget) {
          if (row.contains(target)) return target
        } else {
          const control = findMatchingTriggerControl(row, macro.trigger.control, point)
          if (control) return control
        }
      }
      return null
    }
    if (!target || !isVisible(target)) return null
    const rowCandidate = row || interactionRowFor(target)
    revealTarget(target, rowCandidate)
    await nextPaint()
    if (!running) return null
    point = macroPoint(macro, row)
    target = pageElementFromPoint(point.x, point.y)
    if (!target || !isVisible(target)) return null
    if (!macro.trigger.relativeToRow && macro.trigger.type === 'contextmenu') return target
    const direct = interactiveControlFor(target)
    if (!macro.trigger.control) return direct || target
    const step = { control: macro.trigger.control, label: macro.trigger.control.label }
    if (direct && (!row || row.contains(direct)) && matchesRecordedControl(direct, step)) return direct
    return findMatchingTriggerControl(rowCandidate || target, macro.trigger.control, point)
  }

  function interactionRowFor (element) {
    return element?.closest?.('tr, [role="row"], [role="listitem"], [data-tid*="contact"], [data-tid*="people"], [data-tid*="chat-list-item"]') || null
  }

  function interactiveControlFor (element) {
    return element?.closest?.('button, [role="button"], [role="menuitem"], [role="option"]') || element?.closest?.('[data-tid]') || null
  }

  function findMatchingTriggerControl (origin, control, point) {
    const root = origin instanceof Element ? origin : null
    if (!root) return null
    const candidates = [...root.querySelectorAll('button, [role="button"], [role="menuitem"], [role="option"], [data-tid]')]
      .filter(element => hoverControlAvailable(element) || isVisible(element))
      .filter(element => !isExtensionElement(element))
      .filter(element => !Dom || Dom.enabled(element))
      .filter(element => matchesRecordedControl(element, { control, label: control.label }))
      .sort((a, b) => distanceToPoint(a, point) - distanceToPoint(b, point))
    if (candidates.length === 1) return candidates[0]
    if (candidates.length > 1) {
      const direct = interactiveControlFor(pageElementFromPoint(point.x, point.y))
      if (candidates.includes(direct)) return direct
    }
    return null
  }

  function distanceToPoint (element, point) {
    const rect = element.getBoundingClientRect()
    return Math.hypot(rect.left + rect.width / 2 - point.x, rect.top + rect.height / 2 - point.y)
  }

  function revealTarget (target, row) {
    row?.scrollIntoView({ block: 'nearest' })
    const subject = row || target
    if (!subject || typeof subject.dispatchEvent !== 'function') return false
    if (typeof PointerEvent === 'function') subject.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }))
    subject.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    subject.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    return true
  }

  async function waitForRecordedStep (step, timeoutMs) {
    const attempts = Math.ceil(timeoutMs / 100)
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (!running) return null
      // 菜单和确认框的位置会随窗口、缩放和列表滚动而改变。弹层内优先
      // 以录制的控件特征定位，坐标只作为找不到控件时的后备。
      const action = step.scope
        ? findRecordedAction(step)
        : actionAtRecordedPoint(step) || findRecordedAction(step)
      if (getVisibleFailureDialog()) return null
      if (action && (!Dom || Dom.enabled(action))) return action
      await delay(100)
    }
    return null
  }

  function actionAtRecordedPoint (step) {
    if (!Number.isFinite(step.x) || !Number.isFinite(step.y) || step.x < 0 || step.y < 0) return null
    const target = pageElementFromPoint(step.x, step.y)
    const action = target?.closest?.('button, [role="button"], [role="menuitem"], [role="option"], [data-tid]') || target
    if (!action || !isVisible(action) || isExtensionElement(action)) return null
    // 当 Teams 未给弹层加 role 时仍允许坐标后备，但必须同时命中录制的
    // 控件特征或文字，不能把同一坐标上的其他按钮误当成“删除”。
    if (!matchesRecordedControl(action, step) &&
      (!step.label || getOwnVisibleText(action).toLocaleLowerCase() !== step.label.toLocaleLowerCase())) return null
    return action
  }

  async function waitForFixedPositionToSettle (macro, timeoutMs) {
    const startedAt = performance.now()
    while (running && performance.now() - startedAt < timeoutMs) {
      const point = macroPoint(macro, null)
      const target = pageElementFromPoint(point.x, point.y)
      const transientUi = transientLayers(macro)
      if ((macro.rowSchema === 3 || target) && transientUi.length === 0) {
        await delay(350)
        return true
      }
      await delay(100)
    }
    return false
  }

  function findRecordedAction (step) {
    const scope = findRecordedScope(step.scope)
    // 录制要求菜单/对话框时，弹层未出现就继续等待，不能查找页面其他按钮。
    if (step.scope && !scope) return null
    const candidates = [...(scope || document).querySelectorAll('button, [role="button"], [role="menuitem"], [role="option"], [data-tid]')]
      .filter(isVisible)
      .filter(element => !isExtensionElement(element))
      .filter(element => !Dom || Dom.enabled(element))
      .filter(element => matchesRecordedControl(element, step))
      .sort((a, b) => scoreRecordedControl(b, step) - scoreRecordedControl(a, step))
    if (candidates[0] && (candidates.length === 1 || scoreRecordedControl(candidates[0], step) > scoreRecordedControl(candidates[1], step))) return candidates[0]
    if (candidates.length > 1) return null

    if (scope && Dom?.destructive(step)) {
      const semantic = [...scope.querySelectorAll(Dom.ACTIONS)].filter(isVisible).filter(Dom.enabled)
        .filter(element => Dom.intent({ label: getOwnVisibleText(element) }) === Dom.intent(step))
      if (semantic.length === 1) return semantic[0]
    }

    // Teams 可能在小版本更新后改变 data-tid 或 aria 标签。仍限制在录制时
    // 的弹层内按按钮文字找，确保是“当前菜单的删除”，不是页面其他同名按钮。
    const textMatch = findExactAction(step.label, scope || document)
    if (textMatch) return textMatch

    // 旧录制没有控件特征时，仍保留坐标兼容；只接受可交互的祖先节点。
    if (!step.control) {
      const coordinateTarget = pageElementFromPoint(step.x, step.y)
      const interactive = coordinateTarget?.closest?.('button, [role="button"], [role="menuitem"], [role="option"], [data-tid]')
      if (interactive && (!scope || scope.contains(interactive)) && isVisible(interactive) && !isExtensionElement(interactive)) return interactive
    }
    return null
  }

  function findRecordedScope (scope) {
    if (!scope) return null
    const listRoot = activeMacro?.rowSchema === 3 ? Dom.rootFor(activeMacro.rowAnchor) : null
    const scopes = (['contacts', 'activity'].includes(activeMacro?.kind) && listRoot ? transientLayers(activeMacro, listRoot) : [...document.querySelectorAll(LAYER_SELECTOR)])
      .filter(isVisible)
      .filter(element => !listRoot || !element.contains(listRoot))
      .filter(element => scope.role ? element.getAttribute('role') === scope.role || (scope.modal && element.getAttribute('aria-modal') === 'true') : true)
    scopes.sort((a, b) => scopeSimilarity(b, scope) - scopeSimilarity(a, scope))
    return scopes.length === 1 || (scopes[0] && scopeSimilarity(scopes[0], scope) > scopeSimilarity(scopes[1], scope)) ? scopes[0] : null
  }

  function scopeSimilarity (element, scope) {
    const text = getAccessibleText(element).toLocaleLowerCase()
    let score = 0
    if (scope.label && text.includes(scope.label.toLocaleLowerCase())) score += 30
    if (scope.role && element.getAttribute('role') === scope.role) score += 10
    if (scope.modal && element.getAttribute('aria-modal') === 'true') score += 10
    return score
  }

  function matchesRecordedControl (element, step) {
    const control = step.control
    const actualLabel = getOwnVisibleText(element).toLocaleLowerCase()
    const expectedLabel = String(step.label || control?.label || control?.aria || '').trim().toLocaleLowerCase()
    const cancelLabel = /^(?:cancel|close|no|取消|关闭|關閉|否|cancelar|cerrar|não|fechar)$/i
    if (cancelLabel.test(actualLabel) && actualLabel !== expectedLabel) return false
    if (!control) return step.label && getOwnVisibleText(element).toLocaleLowerCase() === step.label.toLocaleLowerCase()
    if (Dom?.destructive(step) && Dom.intent(step) !== Dom.intent({ label: getOwnVisibleText(element), control: { tid: element.getAttribute('data-tid'), aria: element.getAttribute('aria-label') } })) return false
    if (Dom?.intent(step) === 'menu') {
      const labels = [element.innerText || element.textContent, element.getAttribute('aria-label'), element.getAttribute('title')].filter(Boolean)
      // A recycled data-tid cannot override an explicit conflicting label.
      if (labels.some(label => Dom.destructive({ label }) || /^(?:leave|離開|离开|退出|cancel|取消)$/i.test(label.trim()))) return false
      return Dom.intent({ label: getOwnVisibleText(element), control: { tid: element.getAttribute('data-tid'), aria: element.getAttribute('aria-label') } }) === 'menu'
    }
    if (control.tid && element.getAttribute('data-tid') === control.tid) {
      const expected = String(control.label || control.aria || step.label || '').trim().toLocaleLowerCase()
      const actual = getOwnVisibleText(element).toLocaleLowerCase()
      if (expected && actual && expected !== actual && !Dom?.intent(step)) return false
      return true
    }
    if (control.aria && element.getAttribute('aria-label') === control.aria) return true
    if (control.label && getOwnVisibleText(element).toLocaleLowerCase() === control.label.toLocaleLowerCase()) return true
    return false
  }

  function scoreRecordedControl (element, step) {
    const control = step.control || {}
    let score = 0
    if (control.tid && element.getAttribute('data-tid') === control.tid) score += 100
    if (control.aria && element.getAttribute('aria-label') === control.aria) score += 80
    if (control.label && getOwnVisibleText(element).toLocaleLowerCase() === control.label.toLocaleLowerCase()) score += 40
    const rect = element.getBoundingClientRect()
    if (Number.isFinite(step.relativeX) && Number.isFinite(step.relativeY)) {
      const dx = (rect.left + rect.width * step.relativeX) - (rect.left + rect.width / 2)
      const dy = (rect.top + rect.height * step.relativeY) - (rect.top + rect.height / 2)
      score -= Math.hypot(dx, dy) / 100
    }
    return score
  }

  function replayPointForStep (element, step) {
    const rect = element.getBoundingClientRect()
    const relativeX = Number.isFinite(step.relativeX) ? step.relativeX : 0.5
    const relativeY = Number.isFinite(step.relativeY) ? step.relativeY : 0.5
    return {
      x: Math.round(rect.left + Math.max(0.08, Math.min(relativeX, 0.92)) * rect.width),
      y: Math.round(rect.top + Math.max(0.08, Math.min(relativeY, 0.92)) * rect.height)
    }
  }

  function replayPointForAction (element, step) {
    const recordedTarget = actionAtRecordedPoint(step)
    if (recordedTarget === element || recordedTarget?.contains?.(element) || element.contains?.(recordedTarget)) {
      return { x: step.x, y: step.y }
    }
    return replayPointForStep(element, step)
  }

  function findExactAction (label, root = document) {
    if (!label || !root || typeof root.querySelectorAll !== 'function') return null
    const wanted = label.toLocaleLowerCase()
    const matches = [...root.querySelectorAll('button, [role="button"], [role="menuitem"]')]
      .filter(isVisible)
      .filter(element => !isExtensionElement(element) && (!Dom || Dom.enabled(element)))
      .filter(element => getOwnVisibleText(element).toLocaleLowerCase() === wanted)
      .sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)
    const match = matches.length === 1 ? matches[0] : null
    return match?.closest('button, [role="button"], [role="menuitem"], [data-tid*="menu"], [data-tid*="delete"], [data-tid*="remove"]') || match || null
  }

  function recordedMouseStep (event) {
    const control = recordedControlForEvent(event)
    const target = event.target instanceof Element ? event.target : null
    const element = interactiveControlFor(target) || target
    const rect = element?.getBoundingClientRect()
    const scopeElement = element?.closest('[role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"], [role="listbox"]')
    let label = ''
    for (const node of event.composedPath()) {
      if (node instanceof Element) {
        const text = getOwnVisibleText(node)
        if (text && text.length <= 80) {
          label = text
          if (node.matches('button, [role="button"], [role="menuitem"]')) break
        }
      }
    }
    return {
      type: mouseActionType(event),
      button: event.button,
      x: Math.round(event.clientX),
      y: Math.round(event.clientY),
      label,
      control,
      scope: scopeElement ? {
        role: scopeElement.getAttribute('role') || '',
        modal: scopeElement.getAttribute('aria-modal') === 'true',
        label: getAccessibleText(scopeElement).slice(0, 160)
      } : null,
      relativeX: rect?.width ? (event.clientX - rect.left) / rect.width : 0.5,
      relativeY: rect?.height ? (event.clientY - rect.top) / rect.height : 0.5
    }
  }

  function recordedControlForEvent (event) {
    const target = event.target instanceof Element ? event.target : null
    const control = interactiveControlFor(target) || target
    return control ? {
      tid: control.getAttribute('data-tid') || '',
      aria: control.getAttribute('aria-label') || '',
      label: getOwnVisibleText(control).slice(0, 120)
    } : null
  }

  function normalizeRecordedStep (step) {
    if (typeof step === 'string') return { label: step, x: -1, y: -1, delayMs: 300 }
    return { ...step, type: step.type || (step.button === 2 ? 'contextmenu' : 'click'), delayMs: recordedDelay(step.delayMs) }
  }

  function recordedDelay (value) {
    // 回放完整保留录制间隔；不再把长时间操作截断为固定上限。
    return Math.max(0, Number.isFinite(value) ? Math.round(value) : 300)
  }

  function getVisibleFailureDialog (macro = activeMacro) {
    let listRoot = null
    if (macro?.rowSchema === 3) { try { listRoot = Dom.rootFor(macro.rowAnchor) } catch (_) {} }
    const candidates = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="alert"], [aria-modal="true"]')]
      .filter(isVisible)
      .filter(element => !listRoot || !element.contains(listRoot))
      .filter(element => acknowledgedAlerts.get(element) !== getAccessibleText(element))
      .filter(dialog => {
        const text = (dialog.getAttribute('aria-label') || '') + ' ' + (dialog.innerText || dialog.textContent || '')
        return Dom ? Dom.failureKind(text) : /无法删除|無法刪除|不能删除|不能刪除|cannot delete|can't delete|try again|稍后再试|稍後再試/i.test(text)
      })
    return candidates.find(dialog => !candidates.some(other => other !== dialog && dialog.contains(other))) || null
  }

  async function waitForFailureDialog (timeoutMs) {
    const attempts = Math.ceil(timeoutMs / 100)
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (!running) return null
      const dialog = getVisibleFailureDialog()
      if (dialog) return dialog
      await delay(100)
    }
    return null
  }

  function closeFailureDialog (dialog) {
    const okay = ['确定', '確定', 'ok', 'close', 'dismiss', '关闭', '關閉', 'aceptar', 'cerrar', 'entendido', 'fechar'].map(label => findExactAction(label, dialog)).find(Boolean)
    if (okay && dialog.contains(okay)) {
      const rect = okay.getBoundingClientRect()
      dispatchLeftClick(okay, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
    }
    else {
      dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    }
  }

  function getChatItems () {
    const items = new Map()
    const candidates = document.querySelectorAll('[id*="chat-list-item_"], [data-tid*="chat-list-item"]')
    for (const candidate of candidates) {
      const element = chatRowFor(candidate) || candidate
      if (!isVisible(element) || isOwnAccountItem(element)) continue
      const raw = [element.id, element.getAttribute('data-tid'), candidate.id, candidate.getAttribute('data-tid')].filter(Boolean).join(' ')
      let id = raw.match(/(?:title-)?chat-list-item_([^\s"'<>]+)/)?.[1] || stableElementId(element)
      try { id = decodeURIComponent(id) } catch (_) {}
      if (id && !items.has(id)) items.set(id, { id, element })
    }
    return [...items.values()].sort((a, b) => a.element.getBoundingClientRect().top - b.element.getBoundingClientRect().top)
  }

  function chatRowFor (element) {
    if (!(element instanceof Element)) return null
    const row = element.closest('[role="treeitem"], [role="listitem"], .fui-TreeItem, [data-tid="chat-list-item"], [data-tid="chat-list-item-container"]')
    if (row) return row
    // A title span or ellipsis button is not the row. Look for their smallest
    // shared container, never use a whole tree/list as one chat item.
    let current = element.closest('[data-tid*="chat-list-item"]') || element
    for (let depth = 0; current && depth < 5; depth++, current = current.parentElement) {
      if (current.matches('[role="tree"], [role="list"]')) break
      if (current.querySelector('[id*="title-chat-list-item_"]') && current.querySelector('button, [role="button"]')) return current
    }
    return null
  }

  function stableElementId (element) {
    return [element.id, element.getAttribute('data-tid'), element.getAttribute('aria-label'), getAccessibleText(element).slice(0, 200)].filter(Boolean).join('|')
  }

  function isOwnAccountItem (element) {
    const label = getAccessibleText(element)
    return /[（(](?:您|你|you)[)）]/i.test(label) || /\bmy account\b|我的帳號|我的账号|你的個人資料|你的个人资料/i.test(label)
  }

  function isExtensionEvent (event) {
    return event.composedPath().includes(ui?.host)
  }

  function isExtensionElement (element) {
    return element === ui?.host || ui?.host?.contains(element)
  }

  function getOwnVisibleText (element) {
    return (element.getAttribute('aria-label') || element.getAttribute('title') || element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim()
  }

  function getAccessibleText (element) {
    return [element.getAttribute('aria-label'), element.getAttribute('title'), element.getAttribute('data-tid'), element.innerText, element.textContent].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
  }

  function isVisible (element) {
    if (!(element instanceof Element)) return false
    const style = getComputedStyle(element)
    return style.display !== 'none' && style.visibility !== 'hidden' && element.getClientRects().length > 0
  }

  function scrollChatLists () {
    let moved = false
    for (const element of document.querySelectorAll('[data-tid*="chat-list"], [role="tree"], .fui-Tree')) {
      if (!isVisible(element) || element.scrollHeight <= element.clientHeight + 8) continue
      const before = element.scrollTop
      element.scrollTop = Math.min(before + element.clientHeight * 0.8, element.scrollHeight - element.clientHeight)
      if (element.scrollTop > before + 1) moved = true
    }
    return moved
  }

  function resetChatLists () {
    for (const element of document.querySelectorAll('[data-tid*="chat-list"], [role="tree"], .fui-Tree')) {
      if (isVisible(element) && element.scrollHeight > element.clientHeight + 8) element.scrollTop = 0
    }
  }

  function setStatus (message) {
    if (!ui) return
    ui.status.textContent = message
    ui.status.title = message
    history.push(`${new Date().toLocaleTimeString()} ${message}`)
    if (history.length > 80) history.shift()
    ui.log.textContent = history.join('\n')
  }

  function shortText (text) { return text.length > 34 ? `${text.slice(0, 31)}…` : text }
  function delay (ms) { return Core.sleep(ms, activeController?.signal) }
  // requestAnimationFrame can suspend indefinitely in a background tab.
  function nextPaint () { return delay(40) }
  let recordingDiagnostic = null
  let lastMacroDiagnostic = null
  let networkDiagnostic = null

  function pageElementFromPoint (x, y) {
    const previous = ui?.host?.style.pointerEvents || ''
    if (ui) ui.host.style.pointerEvents = 'none'
    try { return document.elementFromPoint(x, y) } finally { if (ui) ui.host.style.pointerEvents = previous }
  }

  function hoverControlAvailable (element) {
    if (!(element instanceof Element) || !element.matches('button, [role="button"]') || element.disabled || element.getAttribute('aria-disabled') === 'true') return false
    const rect = element.getBoundingClientRect()
    return getComputedStyle(element).display !== 'none' && rect.width > 0 && rect.height > 0
  }

  function replayPointForTrigger (target, macro, row) {
    const point = macroPoint(macro, row)
    const rect = target.getBoundingClientRect()
    if (point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom) return point
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  }

  function macroFailure (stage, reason, step, row) {
    const point = stage === 'trigger' ? macroPoint(activeMacro, row) : { x: step.x, y: step.y }
    const hit = pageElementFromPoint(point.x, point.y)
    const known = new Set(['删除', '刪除', '删除聊天', '刪除聊天', 'delete', 'delete chat', '确定', '確定', 'ok', '更多', '更多选项', '更多選項', 'more options', '取消', 'cancel', 'remove', '移除'])
    const label = String(step.control?.label || step.label || '').toLowerCase()
    lastMacroDiagnostic = { stage, reason, point, expectedLabel: known.has(label) ? label : '{label}',
      hitTag: ['BUTTON', 'DIV', 'SPAN', 'LI', 'UL', 'SVG', 'PATH', 'INPUT', 'A'].includes(hit?.tagName?.toUpperCase()) ? hit.tagName.toUpperCase() : hit ? '{tag}' : null,
      hitRole: diagnosticRole(hit),
      rowRole: diagnosticRole(row), rowConnected: Boolean(row?.isConnected),
      visibleMenus: [...document.querySelectorAll('[role="menu"], [role="dialog"], [aria-modal="true"]')].filter(isVisible).length }
    return { outcome: 'failure', fatal: activeMacro?.rowSchema !== 3, reason }
  }

  function diagnosticRole (element) {
    const role = element?.getAttribute?.('role')
    return !role ? null : ['button', 'menuitem', 'row', 'listitem', 'treeitem', 'menu', 'dialog', 'alertdialog', 'option', 'listbox', 'tree'].includes(role) ? role : '{role}'
  }

  function networkCommand (action, data = {}) {
    if (!chrome.runtime?.sendMessage) return Promise.reject(new Error('浏览器网络诊断不可用；请确认新版扩展已完整加载'))
    return new Promise((resolve, reject) => {
      let settled = false
      const timer = setTimeout(() => { settled = true; const error = new Error('浏览器接口桥接超时，请重新加载扩展后刷新页面'); error.notSent = action === 'prepare-delete'; reject(error) }, 8000)
      chrome.runtime.sendMessage({ channel: 'teams-clean-network-v603', action, ...data }, response => {
        const runtimeError = chrome.runtime.lastError?.message
        if (settled) return
        settled = true
        clearTimeout(timer)
        const error = runtimeError || response?.error
        if (error) { const failure = new Error(error); failure.pending = Boolean(response?.pending); failure.notSent = Boolean(response?.notSent || action === 'prepare-delete'); reject(failure) }
        else { if (['begin', 'end', 'report'].includes(action)) networkDiagnostic = response?.data || null; resolve(response?.data) }
      })
    })
  }

  async function exportDiagnostics () {
    if (busy || savingRecording || apiCalibration) return
    const selectedTask = currentTaskKey()
    const isApi = apiMode()
    const page = isApi ? await apiCommand('status').catch(() => ({ unavailable: true })) : {}
    const network = isApi ? await networkCommand('report').catch(() => ({ unavailable: true, note: '请完成一次接口校准后再导出网络诊断' })) : { applicable: false, note: '当前使用录制回放，不需要接口校准' }
    const macro = [activeMacro, pausedMacro].find(item => item?.kind === ui.mode.value && (ui.mode.value !== 'chat' || (isApi ? item.engine === 'api' : item.chatScope === currentChatScope()))) || (isApi ? null : (await chrome.storage.local.get(savedKey(ui.mode.value, currentChatScope())).catch(() => ({})))[savedKey(ui.mode.value, currentChatScope())])
    if (selectedTask !== currentTaskKey()) return
    const outcomes = {}
    for (const issue of state.issues.values()) outcomes[issue.outcome] = (outcomes[issue.outcome] || 0) + 1
    const data = { version: '6.3.3', build: BUILD_ID, chatScope: currentChatScope(), kind: ui.mode.value, mode: isApi ? 'api' : 'macro', progress: { confirmed: state.success, unresolved: state.failed.size, uncertain: state.uncertainIds.size, attempts: state.rounds, hidden: state.hidden.size, pendingEvidence: state.pendingProof.size, excluded: state.excluded.size },
      viewport: viewport(), recordingDiagnostic: recorder?.chatScope ? chatRecordingReport(recorder) : recordingDiagnostic, recording: macro && macro.engine !== 'api' ? { kind: macro.kind, rowSchema: macro.rowSchema || null, triggerType: macro.trigger.type, stepCount: macro.actions.length, viewport: macro.viewport } : null,
      transport: isApi ? apiTransport : 'dom', calibrationIssue: isApi ? calibrationIssue : null, lastNetworkResult: isApi ? lastNetworkResult : null, outcomes, macroFailure: lastMacroDiagnostic, layerInspection: !isApi && macro?.rowSchema === 3 ? layerReport(macro) : null, listVerification: !isApi ? state.listVerification : null, removalVerification: !isApi ? state.removalVerification : null, page: { hooks: page.hooks || null, observation: page.observation || null, diagnostic: page.diagnostic || null }, network }
    const text = JSON.stringify(data, null, 2)
    ui.diagnostics.value = text
    ui.diagnostics.hidden = false
    try {
      if (!navigator.clipboard?.writeText) throw new Error('unavailable')
      await navigator.clipboard.writeText(text)
      if (!recorder) setStatus('脱敏诊断已复制；请把这段文字发给我，不需要原始网络日志')
    } catch (_) {
      ui.diagnostics.focus?.()
      ui.diagnostics.select?.()
      if (!recorder) setStatus('脱敏诊断已显示并选中，请复制下方文本发给我')
    }
  }

  init()
})()
