// Local and hosted verification pipeline. No package installation or Release API.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { spawnSync } = require('node:child_process')
const { files, validateTag, build } = require('./package.cjs')
const root = path.resolve(__dirname, '..')

function run (command, args, cwd, capture = false) {
  const result = spawnSync(command, args, { cwd, shell: false, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit', maxBuffer: 16 * 1024 * 1024 })
  if (result.error || result.status !== 0) throw new Error(`${command} verification failed`)
  return result.stdout
}
function gateScan (report, requireGit = false) {
  if (!report || (requireGit && report.trackedPathsChecked !== true) || !Number.isInteger(report.workingFiles) || report.workingFiles < 1 || !Array.isArray(report.candidates) || !Array.isArray(report.trackedSensitivePaths) || report.reviewRequired !== 0 || report.candidates.some(c => c.classification !== 'known-test-fixture') || report.trackedSensitivePaths.length) throw new Error('Secret scan blocked build; review locally without exposing values')
}
function verifyEntries (archive, projectRoot = root) {
  run('unzip', ['-tq', archive], projectRoot, true)
  const listing = run('unzip', ['-Z1', archive], projectRoot, true).trim().split('\n')
  if (listing.length !== files.length || new Set(listing).size !== files.length || [...listing].sort().join('\n') !== [...files].sort().join('\n')) throw new Error('Unexpected ZIP entries')
  for (const file of files) {
    const result = spawnSync('unzip', ['-p', archive, file], { cwd: projectRoot, shell: false, maxBuffer: 16 * 1024 * 1024 })
    if (result.error || result.status !== 0 || !result.stdout.equals(fs.readFileSync(path.join(projectRoot, file)))) throw new Error('ZIP contents mismatch')
  }
}
function main () {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'))
  const tag = `v${manifest.version}`
  validateTag(tag, manifest.version)
  if (process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_REF !== 'refs/heads/main') throw new Error('Unexpected build ref')
  const report = JSON.parse(run(process.execPath, ['scripts/security-scan.cjs', '--working-tree'], root, true))
  gateScan(report, process.env.GITHUB_ACTIONS === 'true')
  console.log(`Heuristic secret scan passed (${report.workingFiles} files; history not scanned)`)
  for (const name of files.filter(f => f.endsWith('.js'))) run(process.execPath, ['--check', name], root)
  const tests = fs.readdirSync(path.join(root, 'tests')).filter(f => f.endsWith('.test.cjs')).sort().map(f => path.join('tests', f))
  if (!tests.length) throw new Error('No regression tests')
  run(process.execPath, ['--test', ...tests], root)
  // Repeat scan after tests to catch any generated changes in source inputs.
  gateScan(JSON.parse(run(process.execPath, ['scripts/security-scan.cjs', '--working-tree'], root, true)), process.env.GITHUB_ACTIONS === 'true')
  if (process.env.GITHUB_ACTIONS === 'true') run('git', ['diff', '--exit-code', 'HEAD', '--'], root, true)
  const archive = build({ root, tag })
  verifyEntries(archive)
  const name = path.basename(archive)
  const artifactReport = JSON.parse(run(process.execPath, ['scripts/security-scan.cjs', '--working-tree', '--archive', name], root, true))
  gateScan(artifactReport, process.env.GITHUB_ACTIONS === 'true')
  if (artifactReport.archiveFiles !== files.length) throw new Error('Incomplete installation archive scan')
  const digest = crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex')
  const checksum = path.join(path.dirname(archive), 'SHA256SUMS.txt')
  if (fs.existsSync(checksum)) {
    if (!fs.lstatSync(checksum).isFile()) throw new Error('Unsafe checksum path')
    fs.unlinkSync(checksum)
  }
  fs.writeFileSync(checksum, `${digest}  ${name}\n`, { flag: 'wx' })
  if (process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `archive=${name}\n`)
  if (process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `Verified build: \`${name}\`\n\nSHA-256: \`${digest}\`\n\nRelease must be created manually.\n`)
  console.log(`Verified ${name} (SHA-256 ${digest})`)
}
module.exports = { gateScan, verifyEntries }
if (require.main === module) {
  try { main() } catch (error) { console.error(error.message); process.exitCode = 1 }
}
