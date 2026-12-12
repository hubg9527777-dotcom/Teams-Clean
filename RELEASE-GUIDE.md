# Teams Clean 6.3.2 半自动构建、手动 Release

## 1. 更新仓库（一次性）

目标： https://github.com/hubg9527777-dotcom/Teams-Clean 。本包未远程推送。

1. 在 Actions 中停用旧 Package & Release Extension 工作流，并取消不需要的在途运行。
2. 解压源码 ZIP，将顶层目录内文件（含隐藏的 `.github`、`.gitignore`）复制到现有仓库根目录，保留 `.git`。检查 `git status` / `git diff`，不要覆盖远端独有文件或提交私人截图、日志、凭据。
3. 必须删除旧 `.github/workflows/release.yml`（仍存在时执行 `git rm -- .github/workflows/release.yml`）。确认 `.github/workflows/build.yml` 已提交，旧配置只在 `.github/disabled-workflows/release.yml`。检查其他活动工作流及旧标签；新文件不会自动删除远程旧配置。
4. 将审核后的更新推送到 main（若默认分支不是 main，需要先核实并调整构建分支限制；本流程仅针对上述公开仓库）。仓库启用 GitHub Actions 后，推送会触发 Verify and Package Extension，也可以在 Actions 选择该工作流、Run workflow、main 手动运行。

## 2. 自动检查与打包

工作流无 Release 写权限，不安装 npm 依赖，不执行旧三个 Action。按触发 commit 精确拉取公开源码，使用 Ubuntu 24.04 托管镜像预装的 Node 22、Git、zip/unzip。运行 `node scripts/ci-build.cjs`：扫描当前工作树、语法检查、回归测试、再次扫描、白名单 ZIP 打包、校验 ZIP 文件列表与每个文件字节，输出 SHA256。检测到未确认密钥候选、已跟踪敏感路径、测试失败或 ZIP 校验失败则停止。该扫描为启发式，不代表专业 SAST 或完整 Git 历史审核。

### 云端安装包下载：默认关闭，需额外风险授权

官方 actions/upload-artifact v7.0.2 的锁文件包含 undici 6.23.0 等存在已知漏洞的上游依赖。此上传步骤默认不执行；工作流仍自动完成扫描、测试和构建，摘要显示 ZIP 名及 SHA256，但临时 runner 上的 ZIP 不会自动保存。**没有设置变量时，不会出现可下载的 Artifacts。**

- 推荐：等待核实安全的官方上传 Action 版本，再更新固定 SHA、重新审核其锁文件及公告，然后启用上传。现在先使用本地已构建的安装包，或运行下述本地命令。
- 若开发者明确接受此固定版本在无发布写权限、固定路径及受信 main 分支下的剩余风险：在仓库 Settings → Secrets and variables → Actions → Variables 创建 `ALLOW_ARTIFACT_UPLOAD_7_0_2`，值为 `true`。这不是密钥，不使用 Secrets。重新运行工作流后，成功页面 Artifacts 中下载 `Teams-Clean-verified-<commit SHA>`；解开外层 ZIP，取得内层安装 ZIP 与 SHA256SUMS.txt。默认保留 7 天。恢复默认保护时删除变量。不得把此选择理解为漏洞已修复。

本地替代：Node 22 安全补丁版本 + git、zip、unzip，执行 `node scripts/ci-build.cjs`，在 `dist/` 获得正式 ZIP 和 SHA256SUMS.txt。无需手工输入版本号。ZIP 时间戳等元数据可能导致不同环境的摘要不同；应与对应构建的 SHA256SUMS 核对。

## 3. 手动创建 Release

先用真实 Teams 测试账号验证三个模块的少量记录、暂停及恢复，并检查实际删除数与插件统计。先核对 `git fetch origin --tags`、`git tag -l v6.3.2`、`git ls-remote --tags origin refs/tags/v6.3.2`。已存在标签或 Release 时不要强推或覆盖，先确认发布策略。

访问 https://github.com/hubg9527777-dotcom/Teams-Clean/releases/new ，选择通过检查的准确 commit，创建标签 `v6.3.2`，标题 `Teams Clean v6.3.2`，粘贴 CHANGELOG 更新说明。上传内层 `Teams-Clean-v6.3.2.zip` 与相应的 `SHA256SUMS.txt`，而不是源码 ZIP 或外层 artifact ZIP。建议先草稿或预发布，再正式发布。再次核对下载的安装包和摘要。

完整 Git 历史需另行在真实克隆中扫描（`node scripts/security-scan.cjs` 仅启发式）；真实泄露的密钥必须撤销并轮换。未修改 Teams 认证、录制、网络权限和清理逻辑。云端首次运行、远端标签和真实账户兼容性均待确认。
