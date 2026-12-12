const test = require('node:test')
const assert = require('node:assert/strict')
const harness = require('./dom-harness.cjs')
require('../api-policy.js'); require('../network-api.js')
const Capture = globalThis.TeamsCleanNetworkCapture
const sender = { tab: { id: 10 }, documentId: 'document-10' }
const id = '19:manual@thread.skype'
function captureFixture (extra = {}, ids = [id]) {
  const c = new Capture(); c.begin(sender, ids)
  const details = { requestId: 'r1', tabId: 10, frameId: 0, documentId: sender.documentId, initiator: 'https://teams.live.com', method: 'DELETE', url: 'https://teams.live.com/api/groups/v1/threads/' + encodeURIComponent(id), ...extra }
  c.before(details); c.headers({ ...details, requestHeaders: [{name:'Authentication',value:'fixture-only'}] })
  return {c, details, item: c.run.requests.get('r1')}
}
test('非校准列表内的删除不保留认证头', () => { const {item} = captureFixture({}, []); assert.equal(item.headers, null) })
test('不支持的带请求体删除不保留认证头', () => { const {item} = captureFixture({requestBody:{raw:[{bytes:new Uint8Array([1]).buffer}]}}); assert.equal(item.headers, null) })
test('失败响应立即清除已捕获认证头', () => { const {c,details,item} = captureFixture(); assert.ok(item.headers); c.completed({...details,statusCode:403}); assert.equal(item.headers,null) })
test('重定向清除认证头，且后续请求头不能恢复', () => { const {c,details,item} = captureFixture(); c.redirect(details); c.headers({...details,requestHeaders:[{name:'Authentication',value:'fixture-only'}]}); assert.equal(item.headers,null) })
test('同名多个隐藏按钮不随意选择，禁用按钮不点击', () => {
  const h=harness(); const menu=h.make('div',{role:'menu'}); const one=h.make('button',{},'Hide'); const two=h.make('button',{},'Hide'); menu.append(one,two); h.document.body.append(menu)
  assert.equal(h.api.exactHide(menu),null); two.disabled=true; assert.equal(h.api.exactHide(menu),one); one.disabled=true; assert.equal(h.api.exactHide(menu),null)
})
function chatFixture () {
  const h=harness(); const root=h.make('div',{id:'fixture-list',role:'list'}); const row=h.make('div',{role:'listitem',id:'chat-list-item_19:original@thread.skype'},'Original'); root.append(row); h.document.body.append(root); return {...h,root,row,item:{id:'19:original@thread.skype',element:row}}
}
test('隐藏前已存在无关菜单则拒绝，未派发右键',async()=>{
  const h=chatFixture(); const menu=h.make('div',{role:'menu'}); menu.append(h.make('button',{},'Hide')); h.document.body.append(menu); let clicked=0; h.row.addEventListener('contextmenu',()=>clicked++); await assert.rejects(h.api.hideOne(h.item),/未关闭/); assert.equal(clicked,0)
})
test('虚拟列表在悬停时复用聊天行，隐藏不得点到其他聊天',async()=>{
  const h=chatFixture(); let clicked=0; h.row.addEventListener('mouseover',()=>{h.row.id='chat-list-item_19:other@thread.skype'}); h.row.addEventListener('contextmenu',()=>clicked++); await assert.rejects(h.api.hideOne(h.item),/隐藏目标已变化/); assert.equal(clicked,0)
})
test('唯一隐藏菜单正常执行，不影响有效路径',async()=>{
  const h=chatFixture(); let clicked=0; h.row.addEventListener('contextmenu',()=>{ const menu=h.make('div',{role:'menu'}); const action=h.make('button',{},'Hide'); action.addEventListener('click',()=>{clicked++;h.row.remove();menu.remove()}); menu.append(action);h.document.body.append(menu) }); await h.api.hideOne(h.item); assert.equal(clicked,1)
})
test('录制按钮在pointerdown时改变意图，后续click被阻止',async()=>{
  const h=harness(); const list=h.make('div',{id:'fixture-list',role:'list'}); const row=h.make('div',{role:'listitem','data-contact-id':'a'},'Original'); const button=h.make('button',{'data-tid':'more-options'},'More options'); row.append(button); list.append(row); h.document.body.append(list); const rowAnchor=h.D.capture(row); const item=h.D.scan(rowAnchor).items[0]
  const macro={version:6,kind:'contacts',rowSchema:3,rowAnchor,page:{pathname:'/v2/',hash:''},trigger:{type:'click',rowTarget:false,relativeToRow:true,rowX:0.9,rowY:0.3,delayMs:0,control:{tid:'more-options',label:'More options'}},actions:[],trailingDelayMs:0}; let clicks=0; button.addEventListener('pointerdown',()=>{button.disabled=true}); button.addEventListener('click',()=>clicks++); const result=await h.api.executeOne(macro,item); assert.equal(clicks,0);assert.notEqual(result,'success');assert.match(result.reason,/控件已改变或禁用/)
})
