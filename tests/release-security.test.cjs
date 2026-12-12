const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync } = require('node:child_process')
require('../api-policy.js'); require('../network-api.js')
const root = path.resolve(__dirname,'..')
function captureFixture () {
  const c = new globalThis.TeamsCleanNetworkCapture()
  const id = '19:fixture@thread.skype'
  c.begin({tab:{id:10},documentId:'doc'},[id])
  const d = {requestId:'fixture',tabId:10,documentId:'doc',frameId:0,initiator:'https://teams.live.com',method:'DELETE',url:'https://teams.live.com/api/groups/v1/threads/'+encodeURIComponent(id)}
  c.before(d)
  return {c,d,item:c.run.requests.get(d.requestId)}
}
test('跨文档完成事件不得变更校准结果',()=>{const {c,d,item}=captureFixture(); c.completed({...d,documentId:'other',statusCode:200});assert.equal(item.status,null);c.completed({...d,statusCode:200});assert.equal(item.status,200)})
test('跨分页或跨文档重定向不影响当前模板',()=>{const {c,d,item}=captureFixture();c.redirect({...d,tabId:11});c.redirect({...d,documentId:'other'});assert.equal(item.rejected,false);c.redirect(d);assert.equal(item.rejected,true)})
test('正式版本统一且发布附件路径精确',()=>{const m=require('../manifest.json');assert.equal(m.version,'6.3.2');assert.match(fs.readFileSync(path.join(root,'inject.js'),'utf8'),/version: '6\.3\.2'/);const w=fs.readFileSync(path.join(root,'.github/disabled-workflows/release.yml'),'utf8');assert.match(w,/files: dist\/Teams-Clean-\$\{\{ github\.ref_name \}\}\.zip/);assert.doesNotMatch(w,/files:.*\*/);assert.match(fs.readFileSync(path.join(root,'README.md'),'utf8'),/^# Teams Clean 6\.3\.2/m)})
test('扫描仅允许明确测试文件中的精确假值，不忽略其他文件及追加字符串',()=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'tc-scan-'));try{fs.mkdirSync(path.join(d,'scripts'));fs.mkdirSync(path.join(d,'tests'));fs.copyFileSync(path.join(root,'scripts/security-scan.cjs'),path.join(d,'scripts/security-scan.cjs'));const fake='Bearer '+'test-secret';fs.writeFileSync(path.join(d,'source.js'),`${"author"+"ization"}: '${fake}'`);fs.writeFileSync(path.join(d,'tests/example.test.cjs'),`${"author"+"ization"}: '${fake}'\n${"author"+"ization"}: '${fake}-suffix'`);const r=JSON.parse(execFileSync(process.execPath,[path.join(d,'scripts/security-scan.cjs')],{encoding:'utf8',stdio:['ignore','pipe','ignore']}));assert.equal(r.candidates.filter(x=>x.file==='source.js'&&x.classification==='review-required').length,1);assert.equal(r.candidates.filter(x=>x.file==='tests/example.test.cjs'&&x.classification==='known-test-fixture').length,1);assert.equal(r.candidates.filter(x=>x.file==='tests/example.test.cjs'&&x.classification==='review-required').length,1)}finally{fs.rmSync(d,{recursive:true,force:true})}})

// The old write-capable release workflow must remain inactive.
test('半自动模式：仅允许审核过的构建工作流，原发布配置归档', () => {
  const active = path.join(root, '.github/workflows')
  assert.deepEqual(fs.readdirSync(active), ['build.yml'])
  const archived = path.join(root, '.github/disabled-workflows/release.yml')
  assert.equal(fs.lstatSync(archived).isFile(), true)
  assert.match(fs.readFileSync(archived, 'utf8'), /name: Package & Release Extension/)
})
