# Teams Clean 6.3.3 — 录制修复版安全复审
日期：2026-12-28。基线：Teams-Clean-v6.3.3-recording-fix-source.zip。构建标识：chat-recording-audit-20261228。

## 本轮实测与范围
原始源码36个文件；无 npm 清单或锁文件，运行及开发第三方包均为0。Node 22.16.0，Manifest V3，原生 JS。原始152项测试通过，修复后153项通过。原构建脚本完成语法、测试、源码及11项安装包扫描、ZIP字节一致性验证。扫描仅发现两处已知测试假值，待核对匹配0。临时初始化 Git 索引验证忽略规则及当前文件，无敏感路径被跟踪；临时索引不是原仓库历史，已移除。无真实 Teams 环境、远程 Git 历史或 CI 执行权限。未运行 npm audit（无清单）。

## 本轮问题表
| 编号 | 类别 | 严重级别 | 位置 | 状态 |
|---|---|---|---|---|
| R01 | 代码 | Medium | inject.js:636–637 | 已修复 |
| R02 | 依赖 | High | .github/workflows/build.yml:49–60 | 默认禁用，待上游升级 |
| R03 | 依赖 | Medium | 同上 | 默认禁用，待上游升级 |
| R04 | 密钥 | 待确认 | 真实 Git 历史 | 未取得 |
| R05 | 代码 | Medium | network-api.js:14–28,84–106 | 保留既定账号切换方案 |

R01：录制修复版允许辅助标签参与删除识别，但可见文字为静音或其他未列入冲突表的操作时，仍可能误认删除。利用条件是宿主 DOM 出现错误或冲突标签，且其余菜单/确认校验通过。现在可见非空文字必须与删除意图一致；无文字图标仍可使用辅助标签。新增 tests/chat-scope.test.cjs:233 回归测试，验证菜单和确认窗口均拒绝冲突。该限制可能使未知翻译安全暂停，不自动放宽。未改变联系人、活动、接口或权限。

R02：重新核对 GHSA-xjj6-f33q-929c，undici 6.23.0 至低于6.29.1受影响，特制服务端响应可造成进程退出。R03：重新核对 GHSA-gh4j-gqv2-49f6，fast-xml-parser 5.4.1 在受影响范围，5.x修复版本5.7.0；需不可信输入进入 XMLBuilder 注释或 CDATA。官方 upload-artifact 发布页仍列7.0.2。本项目固定 SHA 未变，默认不执行。实际 bundle 可达性及完整上游锁版本未重新取得，待确认。不能将单个公告修复下限当作全部漏洞已修复。

参考：https://github.com/advisories/GHSA-xjj6-f33q-929c 、https://github.com/advisories/GHSA-gh4j-gqv2-49f6 、https://github.com/actions/upload-artifact/releases 。其余上游依赖逐项最新检索未完成，以下历史报告中的版本及公告仅作基线，不视为本轮独立验证。

## 剩余风险与决策
保留默认禁用上传 Action、手动 Release、Teams 单站权限、账号切换刷新校准、录制兼容性及暂停恢复机制。未发现需立即轮换的实际密钥；如真实历史发现泄露，必须作废并重新生成。无必要新增 .env.example（无环境凭据配置）。建议更新本地 Node 22 至受支持的最新安全补丁，并在真实 Teams 验证个人/群组录制、接口校准、联络人、活动和暂停恢复。接口零捕获问题未修复。未推送或发布 GitHub。不能宣称全量上游依赖或历史安全审核已完成。

## 附录：上一轮完整审核基线（历史内容，非本轮实测）
# Teams Clean v6.3.3 安全审核报告（2026-12-17）

## 1. 审核结论和范围

本轮基于本地 Teams Clean v6.3.3 源码（原目录名仍为 6.3.2），保留版本、全部/仅群组聊天功能、原联系人与活动清理、手动 Release 及默认禁用上传 Action 的决策。未推送仓库、未发布、未更改账号或实际聊天。审核范围为 34 个原始项目文件，包括运行脚本、配置、文档、图标、测试、脚本和两份 CI 配置；安装包共 11 个条目。另附本轮报告。未取得真实 Git 元数据、远程历史或 Teams 登录环境。安全结论仅限上述范围。

- 语言：原生 JavaScript，Chrome/Edge Manifest V3；Node.js 内置测试框架（node:test）、Node 文件/密码学/子进程 API，Git、Info-ZIP zip/unzip；无 npm、Python、Go、Rust、Java 或 Pod 依赖清单与锁文件。
- 扩展直接第三方运行依赖：0；项目 npm 开发依赖：0；项目锁定传递依赖：0。不能对无 package.json / lockfile 的项目有效运行 npm audit，亦不应为扫描而创建虚假清单。未发现 gitleaks、Semgrep、OSV-Scanner 或 actionlint。本地 Node v24.24.0、Git 2.56.1、zip 3.0、unzip 6.00；CI 采用 ubuntu-24.04 预装 Node 22.x，其补丁版本及各工具发行版补丁随镜像变化。
- 本轮未发现运行脚本中已证实的 Critical 或 High 漏洞；修复录制控件匹配、歧义检查和扫描覆盖缺口。上游 CI 仍有已知 High 风险，未修复上游，默认隔离。不是全生命周期无漏洞证明。

## 2. 依赖清单及上游公告

锁版本取自前次审核对固定 SHA 上游清单的记录；本轮重新查询公告，未完整重新下载每个上游锁文件或分发 bundle，因此精确版本与全部实际可达性待确认。项目自身无包管理器依赖；上游直接依赖如下（活动 workflow 中仅第 1 项，且默认不执行）。

| Action | 版本 / 固定 SHA | 已知关键锁定间接依赖 | 状态 |
|---|---|---|---|
| actions/upload-artifact | 7.0.2 / cf430e030ddbb5b0abf93d22962f4752f3646cd9 | undici 6.23.0、fast-xml-parser 5.4.1 | 默认禁用 |
| actions/checkout | 7.0.1 / 3d3c42e5aac5ba805825da76410c181273ba90b1 | undici 6.27.0 | 归档 |
| actions/setup-node | 7.2.0 / 8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce | undici 6.29.1 | 归档 |
| softprops/action-gh-release | 3.0.5 / 88b783939ccdbabad21b9a37510aed7fad5f2e60 | undici 6.29.1、glob 14.0.6（minimatch ^11.0.5，确切锁版本待确认） | 归档 |

upload-artifact 自身的直接 npm 依赖（前次锁记录）：@actions/artifact 6.3.1、@actions/core 3.0.1、@actions/github 9.1.1、@actions/glob 0.6.1、@actions/io 3.0.2、minimatch 10.2.4。关键传递版本：@actions/http-client 4.0.1 / 3.0.2、undici 6.23.0、@azure/storage-blob 12.31.0、fast-xml-parser 5.4.1、archiver 7.0.1、minimatch 3.1.5 / 9.0.8 / 5.1.8。另三份归档 Action 的完整内部清单未重新核实，待确认。

逐项搜索结果：GitHub Advisory Database、项目官方安全公告及 releases 为优先来源。对 @actions/artifact、@actions/core、@actions/github、@actions/glob、@actions/io、@actions/http-client 的独立检索未确认匹配当前版本的专属公告；对 @azure/storage-blob、archiver 的检索未确认当前版本匹配公告（不等于无漏洞）。这些包均是已知上游工具链名称，未发现仿冒迹象；没有确认停止维护的项目直接依赖。Info-ZIP 上游版本较旧，须依赖操作系统供应商补丁；不根据裸版本认定漏洞。完整上游维护状态、间接依赖树、SBOM 与本地/CI Node 和系统工具补丁状态待确认。

| 上游包 / 公告 | 已知影响与修复下限 | 项目实际可达性 |
|---|---|---|
| undici GHSA-xjj6-f33q-929c、GHSA-2m5v-pch6-74hx、GHSA-qrxm-fqhp-jwvm（High） | 6.23.0、6.27.0 受影响；相应 6.x 修复为 6.29.1。官方 6.29.2 另修复网络/TLS 和代理相关问题，因此建议至少 6.29.2，并重新检查最新公告。 | 可选 Action 和归档 Action 使用网络；恶意或异常响应、TLS/代理条件及特定 bundle 调用路径待确认。默认工作流不执行这些 Action，扩展浏览器 fetch 不依赖其 npm undici。不能直接在本项目升级 Action 内部依赖。 |
| glob GHSA-hp5p-9wvv-f553 | 14.0.6–14.0.7 受影响；14.0.8 修复。公告标签 Low，正文 Medium。此前 GHSA-qxr8-q827-836c 在 14.0.6 已修复。 | 旧发布已归档；利用需特定包含大括号的路径与 Windows 路径选项、绝对 ignore 规则等；当前 Linux 固定附件路径不符合已知场景，待确认。 |
| fast-xml-parser GHSA-gh4j-gqv2-49f6（Medium） | 5.4.1 落在 5.0.0–5.5.12 范围；5.x 修复 5.7.0。XMLBuilder 注释或 CDATA 的输入可引入额外 XML 结构。 | 上传 Action 打包依赖可能含该版本，但是否将不可信数据传入 XMLBuilder 的受影响选项待确认；当前默认不执行。 |
| minimatch GHSA-23c5-xmqv-rm74、GHSA-3ppc-4f35-3m26（High） | 搜索命中 ReDoS 公告；10.2.4 超过该两项 10.x 修复下限，不把这些公告误报为当前直接版本漏洞。 | 传递版本及其他公告逐项全面可达性待确认；附件为固定路径，用户不控制 glob 输入。 |

官方参考（本轮检索及此前固定锁参考）：

- https://github.com/advisories/GHSA-xjj6-f33q-929c
- https://github.com/advisories/GHSA-2m5v-pch6-74hx
- https://github.com/advisories/GHSA-qrxm-fqhp-jwvm
- https://github.com/nodejs/undici/releases/tag/v6.29.2
- https://github.com/isaacs/node-glob/security/advisories/GHSA-hp5p-9wvv-f553
- https://github.com/advisories/GHSA-qxr8-q827-836c
- https://github.com/NaturalIntelligence/fast-xml-parser/security/advisories/GHSA-gh4j-gqv2-49f6
- https://github.com/advisories/GHSA-23c5-xmqv-rm74
- https://github.com/advisories/GHSA-3ppc-4f35-3m26
- https://github.com/actions/upload-artifact/releases/tag/v7.0.2
- https://github.com/actions/toolkit/security
- https://github.com/actions/setup-node/releases
- https://github.com/actions/checkout/releases
- https://github.com/softprops/action-gh-release/releases
- https://raw.githubusercontent.com/actions/upload-artifact/cf430e030ddbb5b0abf93d22962f4752f3646cd9/package-lock.json
- https://github.com/advisories
- https://docs.github.com/en/actions/reference/security/secure-use

## 3. 问题总表（位置为本轮修复后行号）

| 编号 | 类别 | 严重级别 | 位置 | 状态 |
|---|---|---|---|---|
| S01 | 代码 | Medium | inject.js:1515–1540 | 已修复：更多按钮匹配误命中 |
| S02 | 代码 | Medium | inject.js:608–657 | 已修复：菜单重复或矛盾、确认标题冲突 |
| S03 | 密钥 | Low | scripts/security-scan.cjs:9–11,43–56；scripts/ci-build.cjs:44–46 | 已修复：独立扫描安装 ZIP 与更多凭据模式 |
| S04 | 密钥 | Low | .gitignore:28–36；scripts/security-scan.cjs:75–84 | 已修复：扩展敏感配置规则 |
| S05 | 依赖 | High | .github/workflows/build.yml:49–60；.github/disabled-workflows/release.yml:18–24,43–65 | 待开发者决定：上游 undici，既有默认停用/归档 |
| S06 | 依赖 | Medium | .github/workflows/build.yml:49–60 | 待开发者决定：上游 fast-xml-parser；默认停用 |
| S07 | 依赖 | Low | .github/disabled-workflows/release.yml:61–65 | 待开发者决定：glob 上游，归档 |
| S08 | 代码 | Medium | network-api.js:14–28,84–106；inject.js:1015 | 建议关注：同文档账号切换及内存认证 |
| S09 | 代码 | Low | inject.js:108,239,1741,1816；dom-engine.js:38–110 | 建议关注：录制元数据及 UI 错误文本隐私 |
| S10 | 代码 | Medium | core.js:105–190；inject.js:405–440,670–725 | 建议关注：异步提交与暂停、宿主 DOM 变化 |
| S11 | CI/CD | Medium | .github/workflows/build.yml:18–39 | 建议关注：预装工具与镜像不是不可变供应链 |
| S12 | 密钥 | Low（范围限制；实际风险待确认） | 真实 Git 历史 / 仓库配置 | 建议关注：无历史、未能确认已删除文件或远端秘密 |

### 已修复内容和利用条件

S01：原录制控件判定中，更多按钮通过意图判断失败后仍可能按相同 data-tid 回退匹配；若宿主页面复用标识，把菜单入口换成删除、封锁或退出控件，可能自动点击错误操作。现在菜单入口必须实际识别为菜单意图，且可见文字、title 或 aria-label 中不得存在互斥的破坏性意图。未知入口停止，不改变正常路径。

S02：原类型识别按启用的匹配项计数，可能把两项离开和一项封锁错误理解为个人，或忽略禁用但可见的矛盾标识；标题存在时可能忽略 aria-label 的另一个类型。现在可见的所有标识均计数，个人与群组必须严格互斥，删除/取消各只允许一个且启用，确认窗口的标题、aria-label 与文本均参与冲突检查；同一操作按钮的可见文字与可访问性标签也不得指向不同操作。若 Teams UI 出现重复控件或未知翻译，安全暂停；避免继续盲点。

S03：原工作树扫描排除 dist，虽已有源文件与 ZIP 字节一致性校验，但没有直接扫描安装文件。现在构建先检验精确白名单与一致性，再读取 ZIP 内每个文件逐项执行脱敏密钥扫描；拒绝异常路径与条目，扫描失败阻断构建。添加 Google API Key、Slack token 与云存储密钥识别模式，不输出匹配值。

S04：增加本地凭据文件的忽略规则、git check-ignore 抽查与已跟踪敏感路径判定（.envrc、.netrc、.npmrc、.pypirc、.aws/credentials、SSH 私钥默认名称等）。仅改变 Git 提交保护，不移动或删除任何本地配置。若未来有需公开的 .npmrc，审查后仅提交不含秘密的模板。

## 4. 逐文件及攻击面审查摘要

| 文件/范围 | 核查内容与结论 |
|---|---|
| manifest.json:1–35 | 仅 storage、webRequest；内容脚本/host_permissions 限定 HTTPS Teams 单站；无 externally_connectable、无通配全部网站、无远程代码，MV3 CSP 限制 self。webRequest 仍为站点级观察权限，开发者选保留。 |
| api-policy.js:3–125 | 严格 origin、方法、路径及 ID 格式、禁止跨类型模板复用；认证头白名单；限制响应大小，未知响应不认定成功。未发现 SQL/NoSQL、命令注入或 TLS 禁用。 |
| network-api.js:7–108 | 绑定 tab/document、校准前 ID、有效时间、单候选、重定向拒绝、认证不持久化。未归属 Worker 不自动用于删除。同文档账户切换待确认，见 S08；不能将同一 ID 后缀视为群组识别证据。 |
| network-observer.js:14–110 | 检查扩展 sender.id、顶层活动文档、Teams origin、消息动作和输入形状；诊断仅保存有限白名单元数据，认证留内存，页面外无消息桥。诊断 session 元数据仍可能反映使用行为。 |
| inject.js | closed Shadow DOM，文本使用 textContent；无 eval/Function/HTML 注入。原生 fetch 固定受限请求，redirect:error；录制控件的安全边界经 S01/S02 修正。原生异常文本可能在本地状态栏出现，非已证实外泄。页面自身可信性和账户状态不能由 DOM 自动证明。 |
| dom-engine.js | 记录行身份、滚动定位、移除证据、已知错误和控件意图；未发现远程加载。宿主虚拟列表复用及同名记录不保证唯一身份，未知结果保留核对。 |
| core.js | 校验宏形状，限制队列、重试及等待，尊重 abort，待核对结果不计成功；提交之后的网络/UI 证据竞态依然需真实网页验收。 |
| scripts/package.cjs | 固定文件白名单、tag 与 manifest 相符、路径与文件类型校验、spawnSync 不经 shell；不接收用户上传解压。 |
| scripts/ci-build.cjs、security-scan.cjs | 扫描前后门禁、语法检查、node:test、ZIP 条目/内容一致性以及新产物扫描；Git/zip 命令使用参数数组。启发式扫描不能替代专业历史扫描。 |
| .github/workflows/build.yml | main/目标仓库限定、只读权限、受限环境变量、精确 commit SHA、无 pull_request_target、无 checkout 凭据持久化，上传 Action 完整 SHA 且默认禁用。 |
| .github/disabled-workflows/release.yml | 旧发布模板不在有效工作流目录；固定 Action SHA，发布任务曾用写权限，恢复前必须另审。 |
| tests/（13 个 .test.cjs、dom-harness.cjs、browser-fixture.html） | 测试模拟页面和失败路径；两处明确测试假值，其他启发式匹配为零；不进入安装包。 |
| README、CHANGELOG、RELEASE-GUIDE、历史 SECURITY-AUDIT、LICENSE、icon.png、.gitignore | 审查文档、配置、公开地址及二进制字符串；未发现实际凭据。图片未 OCR；历史报告保留用于追踪此前决策。 |

非适用攻击面：无数据库服务、登录服务、文件上传、服务端模板、邮件服务、Electron/移动 WebView、桌面 IPC、自定义加密/固定 IV 或盐；不适用传统服务端 CORS、SQL 注入、服务端 SSRF 等。CSRF/授权层面，项目代表用户发起自身站点操作，授权最终由 Teams 服务端负责，客户端不得绕过未知校验。没有测试 Microsoft 的服务端权限控制。

## 5. 密钥与凭据结果

工作树 35 个文件和二进制字符串扫描（含测试、示例、注释、文档、配置、图标）及安装 ZIP 文件独立扫描；两个已知测试假值，其余待核对匹配为零，无需迁移真实凭据，故不新增无用的 .env.example。未找到实际 .env 或私钥文件。现有 .env 与 .env.* 被规则忽略，.env.example 例外；本轮新增凭据文件规则。在独立临时 Git 仓库验证本轮新增忽略规则全部生效，且 .env.example 仍允许。真实项目目录无 .git，无法验证真实已跟踪文件、历史提交或 remote secrets，待确认。扫描不涵盖删除的 Git 对象、远端、图片 OCR、压缩或编码隐藏秘密等。

请在真实仓库运行：
- node scripts/security-scan.cjs
- git ls-files
- git check-ignore --no-index .env .env.local .netrc .npmrc

任何曾经提交、上传或泄露的真实密钥，必须在对应平台作废且重新生成；仅删除源码或提交不能撤销凭据。若发现实际密钥，应立即停止发布并由开发者批准轮换。

## 6. 需要开发者决定的项目和建议

- S05–S07：A：维持默认不执行上传 Action，自动测试/扫描/打包、本地取得 ZIP、手动发布（推荐，遵循已有决策）；B：明确接受当前固定 Action 风险并开启 opt-in（不推荐）；C：上游正式安全发行后验证固定 SHA、完整锁、最新公告和实际 bundle 再替换（推荐长期方案）。未确认当前已有完整安全上游发行，不擅自升级、重编或开启。
- S08：A：保持现有内存认证，切换账号先停止、刷新并重新校准（已批准）；B：以后新增可靠账户绑定及更严格的失效机制（需用户批准并验证 Teams 的身份数据，可能提高重新校准频率）。
- S09：A：保留录制兼容性（已批准）；B：减少持久化标签、增加录制清除入口或撤销旧格式（需决定兼容性）。诊断共享需继续避免原始 HAR、认证头或个人标识。
- S10：A：保留停止、续跑、成功证据和待核对机制（已批准）；B：另行设计更加保守的提交日志并跨刷新恢复，可能引入持久化隐私和业务变化（待决定）。新群组清理需显式同意退出群组，发现不一致停止，不改为自动“离开”。
- S11/S12：建议在真实 GitHub 仓库另行启用 Dependabot（针对 Actions）、秘密保护及可信 SAST，检查主分支保护；预装 Node 使用受维护安全补丁，复核镜像工具；在真实克隆中执行专业历史扫描。当前未修改远端设置或实际发布。

## 7. 本地验证与发布限制

- 原有完整构建加五项新回归，共 149 项测试通过（0 失败）；包含全部聊天、仅群组、联系人/活动、接口校准、权限边界、暂停/恢复、打包一致性和扫描门禁。
- node scripts/ci-build.cjs 成功：运行前后扫描、JavaScript 语法、测试、ZIP 白名单/字节一致性、安装包 11 条目独立密钥扫描、SHA-256。
- 本轮不扩大权限，不新增依赖，不变更正式版本号 6.3.3，不开启自动 Release 或默认上传。发布仍需真实 Teams 小规模验收和真实仓库 CI 通过；建议先测试 1 条个人、1 条群组、1 条联系人、1 条活动，以及暂停后恢复。未知界面必须安全暂停；全删以 Teams 当前账号可加载且允许删除的记录为限，并非删除他人副本或服务器留存。
- 测试为本地模拟，未连接真实 Teams、未真实删除聊天/退出群组、未审计 Teams 服务端、未在 GitHub 运行新的工作流。历史审计报告 SECURITY-AUDIT.md 保留为此前记录，本文件为当前轮次。
