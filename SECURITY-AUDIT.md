# Teams Clean 6.3.2 — 发布前安全审核
审核日期：2026-12-12。基线：本地 Teams-Clean-v6.3.5-source.zip（内部修订），正式版本统一为 6.3.2，不回退任何清理功能。远端仓库 https://github.com/hubg9527777-dotcom/Teams-Clean 的公开首页显示 README 6.3.1；远端 Git 连接 DNS 失败，标签、完整提交历史、仓库设置、私有告警、实际 CI 运行待确认。未向远端提交、创建标签、上传附件或发布。

## 1. 项目概况及审核边界
- 原生 JavaScript，Chrome Manifest V3，最低 Chrome 111，Chrome/Edge。无 package.json、各类 lockfile、requirements.txt、go.mod、Cargo.toml、pom.xml、Podfile，项目运行时第三方直接和间接 npm 包均为 0；无服务端、数据库或移动端。六个核心 JS 文件共 2409 行。11 个运行时打包文件（含 README、CHANGELOG、LICENSE、图标）。
- 开发/发布：Node.js、Git、zip/unzip；三个直接 GitHub Actions，均固定完整 40 位 SHA。Node 本地 22.16.0、npm 10.9.2、Git 2.47.3、zip 3.0。CI Node 22 且 check-latest: true。无 npm 清单，npm audit 不适用；未安装 gitleaks、osv-scanner，环境无法下载完整上游依赖或克隆 Git 历史，不能声称全部间接包扫描完成。
- 本轮重新检查 manifest、核心 JS、打包/扫描脚本、CI、测试、配置、文档、图标原始字节及生成 ZIP；基线 115 项测试通过，前轮修改后 119 项通过，本次决策落实后 120 项通过。测试为本地隔离模型，不是 Teams 真实账号或浏览器安全渗透测试。

## 2. 依赖与供应链
| 直接依赖 | 固定版本 / SHA | 核实的关键间接依赖（上游锁文件） | 状态 |
|---|---|---|---|
| actions/checkout | 7.0.1 / 3d3c42e5aac5ba805825da76410c181273ba90b1 | undici 6.27.0 | High，归档停用，待上游修复 |
| actions/setup-node | 7.2.0 / 8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce | undici 6.29.1 | High，归档停用，待上游修复 |
| softprops/action-gh-release | 3.0.5 / 88b783939ccdbabad21b9a37510aed7fad5f2e60 | undici 6.29.1；glob 14.0.6（其 minimatch 依赖要求 ^11.0.5，确切锁定版本待独立核验） | High / Low，归档停用，待上游修复 |
| Node.js | 本地 22.16.0 / CI 22.x | Node 内置模块及自带工具链 | 建议升级受支持安全补丁；本地系统未改 |
| Git, zip, unzip | 系统提供 | 系统包依赖待确认 | 建议关注 |

**重要：截至本轮查阅，旧的 undici 6.29.1 和 glob 14.0.6 不是最新安全修复下限。**
- D01：checkout 的 undici 6.27.0 命中 GHSA-xjj6-f33q-929c（CVE-2026-109869，High，旧公告修复 6.29.1），并落入下列 12 月公告所述版本范围。checkout 发布页显示 7.0.1 为最新可见版本，未核实到修复后的官方 Action 发布。
- D02：undici 官方 6.29.2（12 月 4 日发布）修复 CVE-2026-141996（跨源重定向 TLS servername，High；fetch 不受该项影响）、CVE-2026-141997（HTTP/1.1 响应流异常导致进程退出，High；request/fetch 受影响）、CVE-2026-139849（代理路由 TLS 配置，High）、以及代理认证头跨对象复用问题。三个 Action 锁文件中的 undici 版本低于该修复版本。是否在分发 bundle 中真正运行、是否使用特定代理或重定向选项、是否能连接恶意对端均待确认。CI 通常与 GitHub 可信端点通信，不能据此认定已被攻击，也不能认定绝对不可利用。项目没有自己的 npm 清单，不能直接升级 Action 内部 npm 包。建议等待官方 Action 更新并复核 SHA；可先本地构建手动发布。
- D03：glob 14.0.6 已修复 GHSA-c6wh-w8c3-cv3g 和 GHSA-qxr8-q827-836c 原公告所列问题；但 12 月 6 日 GHSA-hp5p-9wvv-f553 指出不完整修复，影响 >=14.0.6 <14.0.8，修复 14.0.8。公告页面标 Low（正文评估 Medium）。风险条件是绝对 ignore、包含大括号的 root/cwd、Windows 路径选项和受影响 bundle。当前 Ubuntu CI 不设置 ignore，附件改为精确路径，因此未确认可达。未核实到含修复版本的正式发布 Action，保留 SHA。
- 三个 Action 属于原维护仓库，未发现直接依赖仿冒或停更证据。全部上游嵌套依赖维护状态和漏洞覆盖待确认；未执行上游 npm audit、OSV/NVD 全量扫描。

核实来源：
- https://raw.githubusercontent.com/actions/checkout/3d3c42e5aac5ba805825da76410c181273ba90b1/package-lock.json
- https://raw.githubusercontent.com/actions/setup-node/8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce/package-lock.json
- https://raw.githubusercontent.com/softprops/action-gh-release/88b783939ccdbabad21b9a37510aed7fad5f2e60/package-lock.json
- https://github.com/actions/checkout/releases ; https://github.com/actions/setup-node/releases ; https://github.com/softprops/action-gh-release/releases
- https://github.com/advisories/GHSA-xjj6-f33q-929c ; https://github.com/nodejs/undici/releases/tag/v6.29.2
- https://github.com/advisories/GHSA-c6wh-w8c3-cv3g ; https://github.com/advisories/GHSA-qxr8-q827-836c ; https://github.com/isaacs/node-glob/security/advisories/GHSA-hp5p-9wvv-f553
- https://nodejs.org/en/blog/vulnerability/december-2026-security-releases
- https://docs.github.com/en/actions/reference/security/secure-use

## 3. 风险汇总（级别是风险评估，不等于存在实际攻击）
| 编号 | 类别 | 级别 | 位置 | 状态 |
|---|---|---|---|---|
| D01 | 依赖 | High | .github/disabled-workflows/release.yml:18,44 | 已缓解（归档停用），checkout 的旧 undici |
| D02 | 依赖 | High | .github/disabled-workflows/release.yml:23,49,61 | 已缓解（归档停用），12月新增 undici 公告 |
| D03 | 依赖 | Low | .github/disabled-workflows/release.yml:61–64 | 已缓解（归档停用），glob 不完整修复 |
| C01 | 代码 | Medium | network-api.js:50–65 | 已修复，网络完成/重定向文档归属 |
| C02 | 代码/CI | Medium | .github/disabled-workflows/release.yml:63 | 已修复，附件通配符范围 |
| C03 | 密钥 | Medium | scripts/security-scan.cjs:26 | 已修复，测试假值例外过宽 |
| C04 | 密钥 | Low | .gitignore:17–26 | 已加固，忽略敏感证书与日志 |
| C05 | 代码/凭据 | Medium | network-api.js:70–110；inject.js:655–820 | 已决定保留，账号切换和认证模板 |
| C06 | 代码 | Medium | manifest.json:9–30；network-observer.js:7,66–86 | 已决定保留，网络观察权限 |
| C07 | 密钥/隐私 | Medium | inject.js:154,217 | 已决定保留，录制持久化隐私 |
| C08 | 代码 | Medium | core.js:100–200；dom-engine.js:112–163；inject.js:439–510 | 已决定保留，暂停、延迟确认及未知弹层 |
| C09 | 代码 | Low | inject.js:29–93,147–153 | 建议关注，宿主页面仍能覆盖扩展 UI，closed shadow DOM 非安全沙箱 |
| S01 | 密钥 | Low | scripts/security-scan.cjs:31–末尾 | 建议关注，历史扫描范围不足 |
| R01 | 发布 | Medium | manifest.json:4；README.md；CHANGELOG.md | 已统一版本；远端标签冲突待确认 |

没有确认 Critical 漏洞。旧版安全修复（目标身份、隐藏菜单、消息来源校验、失败凭据清除、禁用控件阻断、脱敏日志、固定 SHA）均保留。

## 4. 本次修改、风险与条件
- C01：完成事件原先只校验 tabId，重定向原先仅查 requestId。若同一分页文档切换或不匹配事件到达，可能影响模板状态；未证明真实跨文档请求 ID 冲突或外部利用。追加 tab/document 检查，文档 ID 缺失的合法 worker 仍兼容。不会改变成功路径及接口范围。测试覆盖跨文档完成、跨分页/文档重定向。
- C02：发布 Action 原先使用 dist/Teams-Clean-*.zip，若仓库强制提交或构建目录残留另一 ZIP，可能误上传。改为 dist/Teams-Clean-${{ github.ref_name }}.zip；前序打包必须严格验证 tag 与 manifest 一致，未将 ref 插入 shell。发布仅一个预期附件，前轮未改变 CI 触发规则与权限；本轮已将其归档停用。
- C03：原扫描器以包含假值字符串作为例外，不限文件。若真实候选恰好包含假值片段可被忽略。改为明确 tests/*.test.cjs 及精确假值匹配，历史路径后缀也支持；扫描不输出秘密原文。测试检查非测试文件和假值加后缀均保留人工复核。
- C04：补充证书容器与日志、生成扫描报告忽略规则；不移除任何已跟踪文件，不声称 Git 忽略可消除历史泄露。
- R01：manifest、面板/诊断、README、CHANGELOG 均统一正式 6.3.2；保留录制 schema 3、三个清理模块、storage/webRequest 权限及 Teams URL 范围。合并内部 6.3.2–6.3.5 更新说明，移除旧生成测试日志和扫描 JSON（不是运行功能）。原始输入 ZIP 不改写。

## 5. 逐文件审核
- manifest.json：MV3，本地脚本，无外部消息开放、无 web_accessible_resources、无任意域权限；CSP self，object-src/base-uri none。webRequest 和单站 host 权限用途为现有校准，开发者已选择保留现有范围。
- core.js：任务队列、重试、取消、计数、结果隔离；未知不重试，仍有提交/暂停竞争及虚拟列表边界，见 C08。
- dom-engine.js：身份、选择器、列表锚点、相邻补位证据。未发现 HTML 作为代码执行；选择器匹配并非可信身份认证。缺少服务端删除回执，页面状态可变化。
- inject.js：面板以 textContent 写入、closed shadow、用户事件检查；回放、隐藏及确认有身份检查；保留联络人弹层分类和安全阻断。未见 eval/new Function/远程脚本。宿主页面被控制时 DOM 仍不可信；页面账号切换不能凭 tab/document 完全判定身份。录制配置可能含标签/路径，诊断虽脱敏仍应审阅再分享。
- api-policy.js：限定同源 HTTPS、路由、方法、会话 ID；请求头白名单、响应读取上限、禁止重定向的 fetch（inject.js:799 附近）。无任意地址请求代理。未发现 TLS 校验关闭或自造加密；Teams 服务端 CSRF/CORS/鉴权及留存政策无法审核。
- network-api.js：校准会话绑定 tab/document，认证信息仅内存保留、有限有效期及租约；不合格、失败及重定向清除凭据。C01 修复事件归属，C05 尚未绑定账号。
- network-observer.js：校验同扩展 ID、HTTPS Teams origin、frame 0、文档和消息参数；观察诊断保存脱敏 session 元数据。未见任意外部消息接口。观察范围见 C06。
- scripts/package.cjs：固定运行文件白名单、tag 精确匹配、拒绝符号链接、spawnSync shell:false、拒绝危险输出目录；没有运行时用户上传/解压功能。ZIP 条目复核无绝对路径或上级路径。
- scripts/security-scan.cjs：启发式扫描，不输出匹配原文；假值例外收窄。仍不能替代专业扫描或完整历史审核。
- .github/disabled-workflows/release.yml：tag push，非 pull_request_target；固定 SHA、测试只读、独立发布写权限，checkout persist-credentials:false。发布附件路径收窄。此为归档模板，不在活动工作流目录；仍含风险依赖，恢复前必须复审。
- tests/*.cjs、browser-fixture.html：本地假数据、模型、测试文件；无真实账户凭据。README/CHANGELOG/LICENSE、图标及配置检查未发现已确认真实密钥；图像只扫描原始字节，未 OCR。无数据库、SQL/NoSQL、桌面 IPC、移动 WebView 或反序列化服务等对应攻击面。没有发现明显 SQL、命令、模板注入、远程代码加载、任意 URL SSRF、开放重定向入口；不等于穷尽全部代码漏洞。

## 6. 已确认决策与剩余风险
1. D01–D03：开发者选择暂时手动发布。原 `.github/workflows/release.yml` 原样移至 `.github/disabled-workflows/release.yml`，不再是活动工作流，也未新增 workflow_dispatch 或其他云端触发。保留本地测试和打包；归档依赖仍未修复。更新已有仓库必须删除原路径，推送标签前在 GitHub 停用旧工作流，检查其他分支及旧标签；既有运行需单独取消。待官方 Action 安全升级并核验 SHA、上游锁文件及最新公告后，另行恢复（前轮公告修复下限 undici 6.29.2、glob 14.0.8，不代表其后无新漏洞）。
2. C05：开发者选择保留现有认证模式。切换账号前暂停，刷新并重新校准；未新增账号自动识别，风险仍存在。
3. C06：开发者选择保留 Teams 单站权限及当前观察范围；未移除或扩大权限。
4. C07：开发者选择保留录制兼容和持久化机制。录制数据可能含标签或标识，应避免公开分享；未实施进一步脱敏迁移。
5. C08：开发者选择保留内部 6.3.5 清理及暂停恢复机制。未改变删除事务和防误删保护；真实页面验收仍需完成。
6. R01：发布前确认远端 v6.3.2 tag 尚不存在、main 未存在更新版本。若存在，不强制覆盖标签或重写历史；请开发者选择新版本或正式替换策略。对已安装内部 6.3.5 的用户，6.3.2 是版本号降低，解压扩展可按本地加载流程测试；自动更新不会把它当作更高版本。

## 7. 密钥及测试验证
- 本地扫描只覆盖可取得文件、二进制原始字节；Git 历史与跟踪状态不可取得。没有确认真实硬编码密钥。测试中的假凭据及动态生成的测试字符串按人工复核处理；不把任何测试扫描命中视为真实凭据。
- 没有需要迁移的真实硬编码凭据，不新增空 .env.example；.gitignore 保留 .env、.env.*（允许 .env.example）、*.pem、*.key、*.har，并补充其他规则。需要在真实克隆仓库运行 git ls-files 和历史密钥扫描；已跟踪文件不受 .gitignore 自动移除。真实凭据一旦泄露，必须在对应平台撤销或轮换，不能只删代码。
- 基线 115/115，前轮修改后 119/119，本次 120/120；前轮新增四项：跨文档完成、跨分页/文档重定向、统一版本/附件路径、扫描例外边界。原 6 项联系人弹层专项测试保留。本次新增一项归档工作流隔离测试，并更新两个原有测试的归档路径。构建和 ZIP 验证详见随包验证摘要。
- 发布前仍需真实 Chrome/Edge 安装、测试账号少量聊天/联系人/活动删除、暂停恢复、重渲染、最后一条、账号切换；并核对实际清理数量与插件统计。公开仓库历史、现有截图/诊断日志是否含隐私、完整上游 SBOM、CI 实测与 Teams 服务端安全仍待确认。

## 8. 本次决策落实记录
- 本次仅更新发布配置位置、测试引用及文档，不改动 manifest.json、六个运行 JS 文件、图标、许可证、打包或密钥扫描脚本。版本仍为 6.3.2。
- 新增测试位于 tests/release-security.test.cjs 末尾，确认不存在活动工作流文件，并验证归档文件。原 SHA、权限及精确附件测试仍运行。
- 本地归档属于风险缓解而非依赖漏洞修复；未变更远端设置，未推送、打标签或发布。依赖公告为前轮审核记录，本轮未重新执行全量漏洞搜索。
- 官方参考：https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax；https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows

## 9. 半自动构建增量审核（2026-12-12，正式版本仍为 6.3.2）

本节覆盖前文“仅本地构建”的旧决策。前文为历次运行代码与归档工作流的审核记录；本次重新打开最终手动发布源码包，保留六个运行 JS、manifest、图标、许可证和原打包脚本，不重做已确认的业务取舍。无 npm 运行时依赖、无项目锁文件；npm audit 无法审计本项目或已打包的 Action。此前三个 Action 仍归档，未执行。新增流程使用 GitHub Ubuntu 24.04 托管镜像的 Node 22、Git、zip/unzip（镜像内工具随更新变化，不可视为不可变供应链）。官方镜像清单在本次查看时列出 Node 22.23.5 和 Git 2.56.1；本地验证使用 Node 22.16.0，后者应升级安全补丁。未完成托管镜像全量 SBOM 或云端测试。

### 新增的可选 Action 依赖与核验

官方 `actions/upload-artifact` v7.0.2，已核对发布页指向完整提交 `cf430e030ddbb5b0abf93d22962f4752f3646cd9`；该 Action 安全公告页未列出其自身已发布公告，不代表上游依赖安全。固定提交的 package.json 和 package-lock.json 核对得到 Action 直接依赖的实际版本：@actions/artifact 6.3.1、@actions/core 3.0.1、@actions/github 9.1.1、@actions/glob 0.6.1、@actions/io 3.0.2、minimatch 10.2.4。关键传递依赖：@actions/http-client 4.0.1（另有 3.0.2）、undici 6.23.0、@azure/storage-blob 12.31.0、fast-xml-parser 5.4.1、archiver 7.0.1、嵌套 minimatch 3.1.5 / 9.0.8 / 5.1.8。实际打包 JS 的全部可达依赖、完整上游审计及 npm audit 结果待确认。

undici 6.23.0 落在 CVE-2026-141996 和 CVE-2026-139849 已公布的受影响范围内（6.x 修复版本 6.29.2），也早于 GHSA-xjj6-f33q-929c 的修复版本 6.29.1。特定重定向、代理、异常响应是触发条件；本流程仅向 GitHub Artifact 服务传输验证后的固定文件，但没有证明打包 Action 不会调用受影响路径。XML 解析器、minimatch、brace-expansion 等也有新公告；各精确受影响版本范围及可达性尚未全部核实，不将搜索命中直接定为已证实漏洞。未核实有包含全部所需补丁的正式上传 Action 版本，不自行重编第三方代码或采用未验证提交。没有确定仿冒包；上游完整维护性、传递依赖及漏洞逐项审计待确认。

参考（本次查看）：
- https://github.com/actions/upload-artifact/releases/tag/v7.0.2
- https://github.com/actions/upload-artifact/commit/cf430e030ddbb5b0abf93d22962f4752f3646cd9
- https://raw.githubusercontent.com/actions/upload-artifact/cf430e030ddbb5b0abf93d22962f4752f3646cd9/package-lock.json
- https://github.com/actions/upload-artifact/security/advisories
- https://github.com/nodejs/undici/releases/tag/v6.29.2
- https://github.com/advisories/GHSA-xjj6-f33q-929c
- https://github.com/NaturalIntelligence/fast-xml-parser/security/advisories
- https://github.com/advisories?query=minimatch
- https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md
- https://docs.github.com/en/actions/reference/security/secure-use
- https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts

### 本轮问题与处理

| 编号 | 类别 | 级别 | 位置 | 风险/条件及处理状态 |
|---|---|---|---|---|
| CI01 | 依赖 | High | .github/workflows/build.yml:21–39 | 旧 checkout/setup-node/发布 Action 含风险依赖；新构建使用预装工具、无 npm 安装；旧发布继续归档。已缓解，非上游补丁。 |
| CI02 | 依赖 | High | .github/workflows/build.yml:49–60 | 新上传 Action 含已知 undici 漏洞；默认不执行，固定 SHA；另行风险授权或修复后复审。待开发者决定。 |
| CI03 | CI/CD | Medium | .github/workflows/build.yml:3–31 | 非受信分支、标签、PR 或错 commit 构建风险；限制目标公开仓库和 main、精确 SHA、无 credential helper、无 submodule 拉取、无写权限、超时和并发取消。已加固。 |
| CI04 | 密钥 | Medium | scripts/ci-build.cjs:14–16,31–39；scripts/security-scan.cjs:41–69 | 旧扫描仅报告候选、未阻断；新增失败即停止的门禁、工作树模式和跟踪敏感路径检查（含子目录）；不输出匹配原值。CI 必须能取得跟踪路径。已修复。 |
| CI05 | CI/CD | Medium | scripts/ci-build.cjs:17–24,40–52 | ZIP 额外文件、被改动的条目、未测试源码发布；增加测试后 Git diff、条目精确白名单、逐文件字节对比及 SHA256；上传仅安装 ZIP 与对应校验文件。已加固。 |
| CI06 | 密钥 | Low | tests/release-security.test.cjs:20 | 旧测试构造字符串被扫描器误报；改用字符串拼接保留同样的运行时假值，不增加扫描器豁免。已修复。 |
| CI07 | CI/CD | Medium | .github/workflows/build.yml:18,32–39 | runner 预装工具会变化，可能出现新漏洞或镜像更新兼容性问题；限制 Node 主版本，缺工具失败，不自动安装。待关注。 |

### 安全边界与验证

- 上传风险变量默认未配置；没有额外授权时自动测试、扫描和打包成功，但云端产物不会保存。仅在明确接受 CI02 风险后设置 `ALLOW_ARTIFACT_UPLOAD_7_0_2` 为 `true`，以后应换成核实的安全 SHA 并复审，不自动接受风险。GitHub 运行器可能在作业初始化下载 Action，即使执行步骤被跳过；默认不执行该 Action。只读 GITHUB_TOKEN 不等于隔离 Artifact 服务自身的短期运行令牌。
- 受信 main 分支是安全前提；拥有仓库写权限者可修改工作流、测试和扫描脚本，因此建议开启分支保护、代码审核及 GitHub Secret Protection（如可用）。禁止在此流程使用个人 PAT、账户 Cookie 或 Teams 认证材料。现有仓库里的其他活动工作流必须另行审核并停用旧 Release。
- 123 项本地测试（120 项基线，其中一项更新为半自动模式断言，新增三项测试组）。工作流 YAML 解析及 bash -n 通过；不等同 GitHub actionlint 或云端验收。CI 模拟在独立本地 Git 仓库运行；正式 GitHub checkout、上传与 Release 待确认。源码工作树启发式扫描未发现待核对凭据；两项既有精确测试假值仍被识别。无真实密钥需迁移，未新增 .env.example。未取得真实 Git 历史；无完整专业 SAST、全量传递依赖扫描、真实 Teams 测试。已泄露的凭据须轮换。
- 未改动三个清理模块、权限、认证模式、录制格式、暂停恢复。正式版本 6.3.2，不是旧 6.3.2 内部版本。此前未解决的业务/隐私风险保持原决定。未推送仓库或启用风险变量，不自动创建 Release。

## 2026-12-17 · 联络人/活动回放测试修订（dom-recovery-20261217）

此修订仍使用 manifest 6.3.2，供真实 Teams 页面验收，未重新发布 Release。

| 变更位置 | 审核结论 |
| --- | --- |
| inject.js：layerInspection / findRecordedScope / recoverRecordedUi | 联络人与活动采用一致的非阻塞层分类；模态、聚焦、已录制、带可见交互子元素的零尺寸层及未知重叠层不作无条件豁免。恢复仍仅尝试可唯一识别的取消控件或录制菜单的 Escape。 |
| inject.js：verificationScan / waitForSafeList / requireSafeList | 原列表暂时缺失、歧义或重复身份时不执行点击；在有限同步窗口内等待同一录制定位恢复。不会切换到其他列表或按旧全屏坐标点击。 |
| inject.js：waitForRecordRemoved / executeRecordedItem | 继续要求正向移除证据且稳定观察；提交异常先核验、不重复发送待核对项。 |
| inject.js：exportDiagnostics | 新增固定构建标识、固定类别、计数和布尔值，不导出行身份、选择器、凭据或原始网络数据。 |

本地回归 132/132 通过（包含新增 9 项活动弹层及联系人列表同步场景）；原项目构建工作流本地入口 `node scripts/ci-build.cjs` 成功，工作区启发式密钥扫描通过、ZIP 内容与允许列表一致。Git 历史未扫描；没有新增依赖、网络权限或修改聊天接口认证、后台观察与发布工作流。活动零尺寸弹层问题与真实诊断一致；联系人提交后异常的具体底层原因仍待真实网页复测，不以本地模拟宣称全面兼容。


## 6.3.3 · 全部聊天与群组录制增量审核（2026-12-17）

- 开发者确认允许删除群组并退出群组。扩展中仍需用户勾选明确确认后才能开始录制或恢复批量。
- 全部/仅群组聊天录制分别保存；执行前验证录制用途与当前模式；仅群组模式依据明确菜单类型跳过个人聊天。
- 新回放仅从选定记录进入唯一聊天菜单，匹配独立的删除动作，校验菜单与确认窗口类型一致且删除按钮唯一；已识别取消控件再次复核。未知或不一致窗口不自动确认，结果待核对不重复提交。
- 未新增任何依赖、认证方式、网络域名权限、后台消息或发布权限。既有上游 CI 风险决策不变：手动 Release；默认关闭产物上传。
- 本地新增 12 项针对混合群聊、仅群组、明确授权、动态控件变化及接口零捕获的测试；全部 144 项通过。现有启发式密钥扫描和 ZIP 允许列表校验通过；Git 历史及真实 Teams 页面尚未重新验证。
- 真实页面可能出现未覆盖的菜单标记、翻译、虚拟列表或不可删除项。扩展不能承诺服务器全删或清除他人副本；未知场景保持安全暂停。
