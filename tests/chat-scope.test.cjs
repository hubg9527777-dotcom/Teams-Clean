const test = require('node:test')
const assert = require('node:assert/strict')
const harness = require('./dom-harness.cjs')

function chats (scope = 'macro', behavior = '', moreButton = false) {
  const h = harness('chat')
  const root = h.make('div', { id: 'fixture-list', role: 'list' })
  h.document.body.append(root)
  h.api.selectChat(scope, true)
  const deletes = {}
  const menuDeletes = {}
  let forbidden = 0
  const action = (label, op) => {
    const btn = h.make('button', {}, label)
    btn.addEventListener('click', op)
    return btn
  }
  const add = (id, kind) => {
    const row = h.make('div', { role: 'listitem', 'data-id': id }, id)
    const openMenu = () => {
      const menu = h.make('div', { role: 'menu' })
      menu.addEventListener('keydown', e => { if (e.key === 'Escape') menu.remove() })
      if (kind === 'group') {
        menu.append(action('透過連結邀請', () => forbidden++))
        if (!(behavior === 'unknown-menu' && id === 'g1')) menu.append(action('離開', () => forbidden++))
      } else menu.append(action('封鎖', () => forbidden++))
      menu.append(action('隱藏', () => forbidden++))
      menu.append(action('刪除', () => {
        menuDeletes[id] = (menuDeletes[id] || 0) + 1; menu.remove()
        const actual = behavior === 'mismatch' && id === 'g1' ? 'personal' : kind
        const title = actual === 'group' ? '刪除此群組聊天? 這只會為您刪除聊天，而且您將會離開此群組。' : '刪除此聊天? 這只會為您刪除聊天。'
        const dialog = h.make('div', { role: 'dialog', 'aria-modal': 'true' }, behavior === 'unknown-confirm' && id === 'g1' ? 'Unrecognized destructive prompt?' : title)
        const confirm = action('刪除', () => {
          deletes[id] = (deletes[id] || 0) + 1
          dialog.remove(); row.remove()
        })
        if (behavior === 'mutate-confirm' && id === 'g1') confirm.addEventListener('pointerdown', () => { confirm.textContent = '離開' })
        dialog.append(action('取消', () => dialog.remove()))
        if (behavior === 'nested') {
          confirm.setAttribute('aria-label',actual === 'group' ? '刪除此群組聊天' : '確認操作')
          const inner = h.make('div',{role:'listbox'})
          inner.append(confirm); dialog.append(inner)
        } else dialog.append(confirm)
        h.document.body.append(dialog)
      }))
      if (behavior === 'nested') {
        const del = menu.children.find(e => e.textContent === '刪除')
        del.remove(); del.setAttribute('aria-label','刪除此聊天')
        const inner = h.make('div',{role:'listbox'})
        inner.append(del); menu.append(inner)
      }
      h.document.body.append(menu)
    }
    row.addEventListener('contextmenu', openMenu)
    if (moreButton) row.append(action('更多選項', openMenu))
    root.append(row)
  }
  add('manual', scope === 'group' ? 'group' : 'personal')
  add('g1','group'); add('p1','personal'); add('g2','group')
  const record = async () => {
    h.api.record(); if (moreButton) h.user(root.children[0].children[0]); else h.user(root.children[0], 2); await h.clock(150)
    h.user(h.document.querySelector('[role="menu"]').querySelectorAll('button').find(e => e.textContent === '刪除')); await h.clock(150)
    h.user(h.document.querySelector('[role="dialog"]').querySelectorAll('button').find(e => e.textContent === '刪除')); await h.clock(1000)
    await h.api.save()
  }
  return {...h, root, deletes, menuDeletes, record, forbidden: () => forbidden}
}
test('全部聊天：从个人聊天录制，自动识别群组和个人两类真实中文确认窗口', async () => {
  const h = chats(); await h.record()
  assert.deepEqual(h.deletes, { manual:1, g1:1, p1:1, g2:1 })
  assert.equal(h.api.progress().success, 3)
  assert.equal(h.root.children.length, 0)
  assert.equal(h.forbidden(), 0)
  assert.equal(h.storage['teams-clean-macro-v6-chat-all'].chatScope,'all')
})
test('仅群组：只处理群组，个人聊天仅检查菜单并退出，不点击删除', async () => {
  const h = chats('group'); await h.record()
  assert.deepEqual(h.deletes, { manual:1, g1:1, g2:1 })
  assert.equal(h.menuDeletes.p1, undefined)
  assert.equal(h.api.excluded(), 1)
  assert.equal(h.api.progress().success, 2)
  assert.equal(h.root.children[0].getAttribute('data-id'), 'p1')
  assert.equal(h.forbidden(), 0)
  assert.equal(h.storage['teams-clean-macro-v6-chat-group'].chatScope,'group')
})
test('群组菜单与个人确认窗口不一致时绝不确认删除，保留待核对进度', async () => {
  const h = chats('group','mismatch'); await h.record()
  assert.deepEqual(h.deletes, { manual:1 })
  assert.deepEqual(h.menuDeletes, { manual:1, g1:1 })
  assert.equal(h.api.progress().paused, true)
  assert.equal(h.api.progress().uncertain, 1)
  assert.equal(h.forbidden(), 0)
})
test('未知群组菜单不能通过模糊同名删除按钮执行', async () => {
  const h = chats('macro','unknown-menu'); await h.record()
  assert.deepEqual(h.deletes, { manual:1 })
  assert.deepEqual(h.menuDeletes, { manual:1 })
  assert.equal(h.api.progress().paused, true)
})
test('未知确认窗口不自动确认', async () => {
  const h = chats('macro','unknown-confirm'); await h.record()
  assert.deepEqual(h.deletes, { manual:1 })
  assert.equal(h.api.progress().paused, true)
  assert.equal(h.api.progress().uncertain, 1)
})
test('确认按钮意图在pointerdown改变时禁止click', async () => {
  const h = chats('macro','mutate-confirm'); await h.record()
  assert.equal(h.deletes.g1, undefined)
  assert.equal(h.forbidden(), 0)
  assert.ok(h.api.progress().uncertain >= 1)
})
test('未勾选群组退出确认不能开始录制', () => {
  const h = chats(); h.api.selectChat('group', false)
  h.api.record()
  assert.match(h.api.status(), /请先确认/)
  assert.equal(Object.keys(h.deletes).length, 0)
})
test('仅群组录制误删了一条个人聊天时拒绝保存和批量执行', async () => {
  const h = chats('macro')
  h.api.selectChat('group', true)
  await h.record()
  assert.deepEqual(h.deletes, { manual:1 })
  assert.match(h.api.status(), /重新录制/)
  assert.equal(h.storage['teams-clean-macro-v6-chat-group'], undefined)
})
test('菜单同时有封锁和离开或多个删除按钮时拒绝识别', () => {
  const h = chats()
  const menu = h.make('div', {role:'menu'})
  menu.append(h.make('button',{},'封鎖'),h.make('button',{},'離開'),h.make('button',{},'刪除'))
  h.document.body.append(menu)
  assert.equal(h.api.chatMenu(menu),null)
  menu.children[0].remove()
  menu.append(h.make('button',{},'刪除'))
  assert.equal(h.api.chatMenu(menu),null)
})
test('确认标题个人、正文却写明离开群组时拒绝识别', () => {
  const h = chats()
  const layer = h.make('div',{role:'dialog'},'刪除此聊天? 您將會離開此群組。')
  layer.append(h.make('button',{},'取消'),h.make('button',{},'刪除'))
  h.document.body.append(layer)
  assert.equal(h.api.chatConfirm(layer),null)
})

test('全部聊天：从更多选项按钮录制也可按记录定位并处理两种确认窗口', async () => {
  const h = chats('macro','',true)
  await h.record()
  assert.deepEqual(h.deletes, { manual:1,g1:1,p1:1,g2:1 })
  assert.equal(h.api.progress().success,3)
  assert.equal(h.forbidden(),0)
})

test('更多选项复用 data-tid 或 aria 标签时不能命中删除、离开、封锁控件', () => {
  const h = chats()
  const step = { label: '更多選項', control: { tid: 'shared-menu', label: '更多選項' } }
  for (const label of ['刪除','離開','封鎖','Delete','Leave','Block','Unrelated']) {
    assert.equal(h.api.matching(h.make('button', {'data-tid':'shared-menu'}, label), step), false)
  }
  assert.equal(h.api.matching(h.make('button', {'data-tid':'shared-menu', 'aria-label':'更多選項'}, '刪除'), step), false)
  assert.equal(h.api.matching(h.make('button', {'data-tid':'shared-menu'}, '更多選項'), step), true)
})
test('重复、禁用但可见的冲突标识及禁用删除不能通过群组识别', () => {
  const h = chats()
  const menu = h.make('div', {role:'menu'})
  const leave = h.make('button',{},'離開')
  const block = h.make('button',{'aria-disabled':'true'},'封鎖')
  const del = h.make('button',{},'刪除')
  menu.append(leave, block, del); h.document.body.append(menu)
  assert.equal(h.api.chatMenu(menu),null)
  menu.append(h.make('button',{},'離開'))
  assert.equal(h.api.chatMenu(menu),null)
  block.remove(); menu.children[2].remove()
  del.setAttribute('aria-disabled','true')
  assert.equal(h.api.chatMenu(menu),null)
})
test('检查确认标题和 aria 标签矛盾，不接受隐藏在可访问性标识中的另一类型', () => {
  const h = chats()
  const layer = h.make('div',{role:'dialog','aria-label':'刪除群組聊天?'},'刪除此聊天?')
  layer.setAttribute('aria-label','刪除此群組聊天?')
  layer.append(h.make('button',{},'取消'),h.make('button',{},'刪除'))
  h.document.body.append(layer)
  assert.equal(h.api.chatConfirm(layer),null)
})

test('删除控件的可见文字与 aria-label 指向不同破坏性操作时拒绝', () => {
  const h = chats()
  const menu = h.make('div',{role:'menu'})
  menu.append(h.make('button',{},'離開'),h.make('button',{'aria-label':'刪除'},'封鎖'))
  h.document.body.append(menu)
  assert.equal(h.api.chatMenu(menu),null)
  const layer = h.make('div',{role:'dialog'},'刪除此聊天?')
  layer.append(h.make('button',{},'取消'),h.make('button',{'aria-label':'刪除'},'離開'))
  h.document.body.append(layer)
  assert.equal(h.api.chatConfirm(layer),null)
})


test('嵌套列表框与不同 aria 标签：录制后完成个人及群组删除', async () => {
  const h = chats('macro','nested')
  await h.record()
  assert.deepEqual(h.deletes,{manual:1,g1:1,p1:1,g2:1})
  assert.equal(h.forbidden(),0)
})
test('录制期间可复制当前聊天模式诊断，未识别步骤不会泄露原始标签', async () => {
  const h = chats()
  h.api.record()
  h.user(h.root.children[0],2)
  const menu = h.document.querySelector('[role="menu"]')
  const unknown = h.make('button',{},'fixture-private-label')
  menu.append(unknown); h.user(unknown)
  assert.equal(h.api.canDiagnose(),true)
  await h.api.export()
  const text = h.api.diagnosticText()
  const d = JSON.parse(text)
  assert.equal(d.mode,'macro')
  assert.equal(d.chatScope,'all')
  assert.equal(d.recordingDiagnostic.stepCount,1)
  assert.equal(d.recordingDiagnostic.steps[0].stage,null)
  assert.ok(!text.includes('fixture-private-label'))
  await h.api.save()
  assert.match(h.api.status(),/实际记录 1 次/)
})
test('先选中普通聊天行，再打开菜单，不会多录一个选择步骤', async () => {
  const h = chats()
  h.api.record()
  h.user(h.root.children[0])
  h.user(h.root.children[0],2)
  h.user(h.document.querySelector('[role="menu"]').querySelectorAll('button').find(e => e.textContent === '刪除'))
  h.user(h.document.querySelector('[role="dialog"]').querySelectorAll('button').find(e => e.textContent === '刪除'))
  await h.api.save()
  assert.deepEqual(h.deletes,{manual:1,g1:1,p1:1,g2:1})
})

test('辅助删除标签不得覆盖不同的可见操作文字', () => {
  const h = chats()
  const menu = h.make('div',{role:'menu'})
  menu.append(h.make('button',{},'離開'),h.make('button',{'aria-label':'刪除'},'靜音'))
  h.document.body.append(menu)
  assert.equal(h.api.chatMenu(menu),null)
  const layer = h.make('div',{role:'dialog'},'刪除此聊天?')
  layer.append(h.make('button',{},'取消'),h.make('button',{'aria-label':'刪除'},'確定其他操作'))
  h.document.body.append(layer)
  assert.equal(h.api.chatConfirm(layer),null)
})
