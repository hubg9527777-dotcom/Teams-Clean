const test = require('node:test')
const assert = require('node:assert/strict')
const harness = require('./dom-harness.cjs')

function scene (mode = 'errors') {
  const h = harness()
  const root = h.make('div', { id: 'fixture-list', role: 'list' })
  h.document.body.append(root)
  const attempts = {}
  const close = () => h.document.querySelectorAll('[role="menu"], [role="dialog"], [role="alertdialog"]').filter(node => !node.contains(root)).forEach(node => node.remove())
  const button = (label, operation) => { const control = h.make('button', { 'data-tid': 'popup-button' }, label); control.addEventListener('click', operation); return control }
  const error = label => { close(); const layer = h.make('div', { role: 'alertdialog' }, label); layer.append(button('OK', close)); h.document.body.append(layer) }
  for (const id of ['manual', 'temporary', 'normal', 'refused']) {
    const row = h.make('div', { role: 'listitem', 'data-contact-id': id }, id + ' ')
    const more = button('More options', () => h.schedule(700, () => {
      close(); const menu = h.make('div', { role: 'menu' });
      menu.append(button('Delete', () => {
        close(); const dialog = h.make('div', { role: 'dialog' }, 'Delete this contact? ')
        dialog.append(button('Cancel', close), button('Delete', () => {
          close(); attempts[id] = (attempts[id] || 0) + 1
          h.schedule(300, () => {
            if (mode === 'errors' && id === 'temporary' && attempts[id] === 1) error('Inténtalo de nuevo más tarde')
            else if (mode === 'errors' && id === 'refused') error('Cannot delete this contact')
            else if (mode === 'uncertain' && id === 'temporary') {} // accepted click, no confirmed effect
            else {
              row.remove()
              if (id === 'temporary' && ['duplicate-during-sync', 'persistent-duplicate'].includes(mode)) {
                const duplicate = h.make('div', { role: 'listitem', 'data-contact-id': 'normal' }, 'Temporary React duplicate')
                root.append(duplicate)
                if (mode === 'duplicate-during-sync') h.schedule(1200, () => duplicate.remove())
              }
              if (id === 'temporary' && ['unmount-during-sync','late-unmount-during-sync'].includes(mode)) {
                root.remove()
                h.schedule(mode === 'late-unmount-during-sync' ? 16000 : 1800, () => h.document.body.append(root))
              }
              if (id === 'temporary' && mode === 'structure-during-sync') {
                root.setAttribute('role', 'grid')
                h.schedule(1200, () => root.setAttribute('role', 'list'))
              }
            }
          })
        })); h.document.body.append(dialog)
      })); h.document.body.append(menu)
    }))
    row.append(more); root.append(row)
  }
  const record = async () => {
    h.api.record(); h.user(root.children[0].children[0]); await h.clock(1500)
    h.user(h.document.querySelector('[role="menu"]').children[0]); await h.clock(200)
    h.user(h.document.querySelectorAll('[role="dialog"]').find(node => !node.contains(root)).children[1]); await h.clock(1000)
  }
  return { ...h, root, attempts, record }
}

test('实际内容脚本模型：录制→延迟菜单→确认→失败弹窗恢复→逐条核验→三遍复扫', async () => {
  const h = scene()
  await h.record(); await h.api.save()
  assert.equal(h.api.progress().success, 2)
  assert.equal(h.api.progress().unresolved, 1)
  assert.equal(h.api.progress().paused, true) // finished all sweeps; unresolved progress stays resumable
  assert.deepEqual(h.attempts, { manual: 1, temporary: 2, normal: 1, refused: 3 })
  assert.equal(h.root.children.length, 1)
  assert.equal(h.root.children[0].getAttribute('data-contact-id'), 'refused')
  assert.match(h.api.status(), /未完成 1/)
})
test('完整流程的提交无效果只隔离该条，不重复删除或虚报成功', async () => {
  const h = scene('uncertain')
  await h.record(); await h.api.save()
  assert.equal(h.api.progress().success, 2)
  assert.equal(h.api.progress().uncertain, 1)
  assert.equal(h.api.progress().paused, true)
  assert.equal(h.attempts.temporary, 1)
  assert.equal(h.root.children.length, 1)
  await h.api.resume()
  assert.equal(h.attempts.temporary, 1)
  assert.equal(h.api.progress().uncertain, 1)
})
test('录制后窗口变化仍按记录定位，拒绝使用旧屏幕坐标盲点', async () => {
  const h = scene('success')
  await h.record(); h.context.innerWidth = 1000; h.context.innerHeight = 700; h.context.devicePixelRatio = 1.25
  await h.api.save()
  assert.equal(h.api.progress().success, 3)
  assert.equal(h.root.children.length, 0)
})
test('多个相同删除按钮无法唯一判断时不随意选第一个', () => {
  const h = harness(); const menu = h.make('div', { role: 'menu' }); menu.append(h.make('button', {}, 'Delete'), h.make('button', {}, 'Delete')); h.document.body.append(menu)
  assert.equal(h.api.find({ label: 'Delete', control: { label: 'Delete' }, scope: { role: 'menu' } }), null)
})
test('同data-tid的隐藏、取消、封锁按钮不能冒充录制的删除按钮', () => {
  const h = harness()
  const step = { label: 'Delete', control: { label: 'Delete', tid: 'popup-button' } }
  for (const label of ['Cancel', 'Hide', 'Block']) assert.equal(h.api.matching(h.make('button', { 'data-tid': 'popup-button' }, label), step), false)
})
test('重复记录标识、错误列表、页面跳转时拒绝继续', async () => {
  const h = scene('success'); const row = h.root.children[0]; const anchor = h.D.capture(row)
  h.root.children[1].setAttribute('data-contact-id', 'manual')
  assert.throws(() => h.D.scan(anchor), /可区分/)
  h.root.children[1].setAttribute('data-contact-id', 'temporary')
  await h.record(); h.context.location.hash = '#other-page'; await h.api.save()
  assert.equal(h.api.progress().success, 0)
  assert.match(h.api.status(), /页面与录制时不同/)
})
test('旧录制所在列表消失时不在整个网页寻找同名删除', () => {
  const h = scene('success'); const anchor = h.D.capture(h.root.children[0]); h.root.remove()
  h.document.body.append(h.make('button', {}, 'Delete'))
  assert.throws(() => h.D.scan(anchor), /列表未找到/)
})

test('设置弹窗内的联系人列表可清理，不把承载列表的弹窗当成异常', async () => {
  const h = scene('success'); const settings = h.make('div', { role: 'dialog' }, 'Settings ')
  h.root.remove(); settings.append(h.root); h.document.body.append(settings)
  await h.record(); await h.api.save()
  assert.equal(h.api.progress().success, 3)
  assert.equal(settings.isConnected, true)
  assert.equal(h.root.children.length, 0)
})

test('分组聊天树只扫描叶子记录，不把收藏夹分组当作一条聊天', () => {
  const h = harness(); const tree = h.make('div', { id: 'fixture-list', role: 'tree' })
  const group = h.make('div', { role: 'treeitem' }, 'Favorites ')
  const a = h.make('div', { role: 'treeitem', 'data-id': 'chat-a' }, 'Chat A')
  const b = h.make('div', { role: 'treeitem', 'data-id': 'chat-b' }, 'Chat B')
  group.append(a, b); tree.append(group); h.document.body.append(tree)
  const snapshot = h.D.scan(h.D.capture(a))
  assert.equal(snapshot.items.length, 2)
  assert.equal(snapshot.items[0].element, a)
})

test('组件data-tid更新后，在当前弹层唯一的同意图控件仍能定位', () => {
  const h = harness(); const menu = h.make('div', { role: 'menu' }); const control = h.make('button', { 'data-tid': 'new-delete-button' }, 'Remove contact')
  menu.append(control); h.document.body.append(menu)
  assert.equal(h.api.find({ label: 'Delete', control: { tid: 'old-delete-button', label: 'Delete' }, scope: { role: 'menu' } }), control)
})


function panel635 (h, attrs, rect, style = {}) {
  const layer = h.make('div', attrs, 'private-name-not-for-diagnostics')
  layer.getBoundingClientRect = () => ({ left: rect[0], top: rect[1], width: rect[2], height: rect[3], right: rect[0] + rect[2], bottom: rect[1] + rect[3] })
  Object.assign(layer.style, style)
  h.document.body.append(layer)
  return layer
}

test('联络人弹层修复：独立静态联络人侧栏不会阻止开始或误删', async () => {
  const h = scene('success'); await h.record()
  const layer = panel635(h, { role: 'listbox' }, [650,80,160,250]); let clicks = 0
  const option = h.make('div', { role: 'option' }, 'private-person'); option.addEventListener('click', () => clicks++); layer.append(option)
  await h.api.save(); assert.equal(h.api.progress().success,3); assert.equal(h.root.children.length,0); assert.equal(layer.isConnected,true); assert.equal(clicks,0)
  const macro = h.storage['teams-clean-macro-v6-contacts']; const report = h.api.inspect(macro)
  assert.equal(report.layers[0].reason,'separate-static-panel'); assert.equal(JSON.stringify(report).includes('private-'),false)
})

test('联络人弹层修复：屏幕外无焦点的非模态残留层不阻止联系人核验', async () => {
  const h = scene('success'); await h.record(); panel635(h,{role:'menu'},[-500,100,80,80],{position:'absolute'})
  await h.api.save(); assert.equal(h.api.progress().success,3)
})

test('联络人弹层修复：真实模态层即使不重叠也必须停止，关闭后继续原任务', async () => {
  const h = scene('success'); await h.record(); const layer = panel635(h,{role:'dialog','aria-modal':'true'},[650,100,160,80]); let clicks=0
  const cancel = h.make('button',{},'Cancel'); cancel.addEventListener('click',()=>clicks++); layer.append(cancel)
  await h.api.save(); assert.equal(h.api.progress().rounds,0); assert.equal(h.api.progress().paused,true); assert.equal(clicks,0); assert.equal(h.root.children.length,3)
  layer.remove(); await h.api.resume(); assert.equal(h.api.progress().success,3); assert.equal(h.root.children.length,0)
})

test('联络人弹层修复：重叠的非模态未知列表仍然阻断操作', async () => {
  const h = scene('success'); await h.record(); panel635(h,{role:'listbox'},[100,100,200,150]); await h.api.save(); assert.equal(h.api.progress().rounds,0); assert.equal(h.api.progress().paused,true)
})

test('联络人弹层修复：独立浮动弹层不当作静态侧栏跳过', async () => {
  const h = scene('success'); await h.record(); panel635(h,{role:'listbox'},[650,100,100,100],{position:'absolute'}); await h.api.save(); assert.equal(h.api.progress().rounds,0)
})

test('联络人弹层修复：短暂未知弹层自行消失后继续，不需要再次录制', async () => {
  const h = scene('success'); await h.record(); const layer = panel635(h,{role:'listbox'},[100,100,200,150]); h.schedule(1150,()=>layer.remove()); await h.api.save(); assert.equal(h.api.progress().success,3)
})


// Reproduce the reported Teams activity layout: listbox containing the rows,
// a hidden listbox, and a connected 0x0 nonmodal dialog.
function activityScene () {
  const h = harness('activity')
  const root = h.make('div', { id: 'fixture-list', role: 'listbox' })
  h.document.body.append(root)
  const attempts = {}
  for (const id of ['manual', 'first', 'second']) {
    const row = h.make('div', { role: 'listitem', 'data-notification-id': id }, id)
    row.addEventListener('contextmenu', () => {
      const menu = h.make('div', { role: 'menu' })
      const remove = h.make('button', { 'data-tid': 'remove-notification' }, 'Remove')
      remove.addEventListener('click', () => { attempts[id] = (attempts[id] || 0) + 1; menu.remove(); row.remove() })
      menu.append(remove); h.document.body.append(menu)
    })
    root.append(row)
  }
  const record = async () => {
    h.api.record(); h.user(root.children[0], 2); await h.clock(200)
    h.user(h.document.querySelector('[role="menu"]').children[0]); await h.clock(1000)
  }
  return { ...h, root, attempts, record }
}

test('活动回归：零尺寸非模态残留对话框不阻止右键清理，列表承载层不会被关闭', async () => {
  const h = activityScene()
  const hidden = panel635(h, {role:'listbox'}, [0,0,0,0], {display:'none', position:'absolute'})
  const placeholder = panel635(h, {role:'dialog'}, [0,0,0,0])
  await h.record(); await h.api.save()
  assert.equal(h.api.progress().success, 2)
  assert.deepEqual(h.attempts, {manual:1, first:1, second:1})
  assert.equal(h.root.children.length, 0)
  assert.equal(placeholder.isConnected, true)
  assert.equal(hidden.isConnected, true)
  const report = h.api.inspect(h.storage['teams-clean-macro-v6-activity'])
  assert.equal(report.blocking, 0)
  assert.ok(report.layers.some(entry => entry.reason === 'outside-viewport'))
  assert.ok(report.layers.some(entry => entry.reason === 'list-container'))
})

test('活动回归：零尺寸真正模态对话框不能跳过，关闭后继续旧进度', async () => {
  const h = activityScene(); await h.record()
  const modal = panel635(h, {role:'dialog', 'aria-modal':'true'}, [0,0,0,0])
  await h.api.save(); assert.equal(h.api.progress().rounds, 0); assert.equal(h.api.progress().paused, true)
  assert.deepEqual(h.attempts, {manual:1})
  modal.remove(); await h.api.resume()
  assert.equal(h.api.progress().success, 2)
  assert.deepEqual(h.attempts, {manual:1, first:1, second:1})
})

test('活动回归：零尺寸外层有可见按钮时不得当成空弹层或擅自点击', async () => {
  const h = activityScene(); await h.record()
  const popup = panel635(h, {role:'dialog'}, [0,0,0,0])
  const button = h.make('button', {}, 'Continue'); let clicks = 0
  button.addEventListener('click', () => clicks++); popup.append(button)
  button.getBoundingClientRect = () => ({left:200, top:100, right:300, bottom:140, width:100, height:40})
  await h.api.save(); assert.equal(h.api.progress().rounds, 0); assert.equal(h.api.progress().paused, true)
  assert.equal(clicks, 0); assert.deepEqual(h.attempts, {manual:1})
})

test('活动回归：存在无关但与列表分离的静态筛选区域仍可继续', async () => {
  const h = activityScene(); await h.record()
  const sidebar = panel635(h, {role:'listbox'}, [650,80,160,250])
  await h.api.save(); assert.equal(h.api.progress().success, 2); assert.equal(sidebar.isConnected,true)
})

for (const [mode, issue] of [
  ['duplicate-during-sync','duplicate-row-identity'],
  ['unmount-during-sync','missing-or-ambiguous-list'],
  ['structure-during-sync','list-structure-changed']
]) test('联系人回归：已提交删除后暂时异常的原列表恢复，再核验和继续：' + mode, async () => {
  const h = scene(mode); await h.record(); await h.api.save()
  assert.equal(h.api.progress().success, 3)
  assert.equal(h.api.progress().unresolved, 0)
  assert.equal(h.api.progress().paused, false)
  assert.deepEqual(h.attempts, {manual:1, temporary:1, normal:1, refused:1})
  assert.equal(h.root.children.length, 0)
  assert.equal(h.api.listVerification().issue, issue)
  assert.equal(h.api.listVerification().recovered, true)
})

test('联系人回归：持续重复身份的列表必须停止，不把缺席当成功或删除其他记录', async () => {
  const h = scene('persistent-duplicate'); await h.record(); await h.api.save()
  assert.equal(h.api.progress().success, 0)
  assert.equal(h.api.progress().uncertain, 1)
  assert.equal(h.api.progress().paused, true)
  assert.deepEqual(h.attempts, {manual:1, temporary:1})
  assert.equal(h.api.listVerification().issue, 'duplicate-row-identity')
  assert.equal(h.api.listVerification().recovered, false)
  assert.equal(h.api.diagnostic().reason, 'list-not-stable')
})

test('联系人回归：超过首轮核验时间的列表恢复后，可从待核对证据补确认且不重发', async () => {
  const h = scene('late-unmount-during-sync'); await h.record(); await h.api.save()
  assert.equal(h.api.progress().success, 3)
  assert.equal(h.api.progress().unresolved, 0)
  assert.deepEqual(h.attempts, {manual:1, temporary:1, normal:1, refused:1})
})
