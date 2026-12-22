<p align="center">
  <img src="build/icon.png" alt="skManager logo" width="120" height="120" />
</p>

# skManager

一个本地运行的 AI API Key 余额与用量管理桌面工具，基于 Electron + React + TypeScript 开发，支持 macOS 与 Windows。

用于集中保存 DeepSeek、内置模型接口以及自定义接口凭证，自动刷新余额、汇总资金总览、估算每日消耗，并在本地安全存储 API Key。

## 功能特性

- **多类型凭证管理**
  - **DeepSeek（余额型）**：自动读取总余额、充值余额、赠送余额，支持自定义接口地址（代理/中转）。
  - **内置模型接口**：提供火山引擎、MiniMax CN / Global、Bigmodel、阿里云、Xiaomi MiMo、硅基流动、Z.ai、OpenRouter、Kimi CN / Global、BytePlus、腾讯云、模力方舟、PPIO、小马算力等常用接口，选择后自动填入 Base URL，通过模型列表接口校验并保存模型列表，随后自动尝试列表中的多个可用模型发送最小推理请求校验。
  - **自定义接口（三种保存方式）**：仅保管（只保存 Key）、校验有效性（模型列表校验并自动附加推理请求校验，或自定义 GET/POST 请求校验订阅类 Key）、查询余额（按 JSON 字段路径解析余额并计入总览）。
  - **仅保管 / 校验有效性**：仅保管不发任何请求；校验有效性按设定间隔请求校验接口并显示 `正常` / `401` 标识，模型列表校验还会保存返回的模型列表。两者均不计入总览。
- **首页总览**：汇总所有资金账户余额，按币种分别统计，展示「充值 + 赠送」构成；仅保管/校验凭证不计入。
- **行式密钥列表**：每行显示模型名字、SK、状态标识、余额与备注，资金账户、有效性校验与仅保管凭证分组展示，资金账户组内按余额从高到低排序。
- **自动更新**：默认每 1 分钟刷新，可在设置中自定义间隔，支持「秒」和「分钟」两种单位（5 秒 ~ 24 小时），修改后立即生效。
- **流量代理**：可在设置中启用 HTTP / HTTPS / SOCKS5 代理，所有校验、余额查询、模型列表与自定义请求都会通过该代理转发，保存后立即生效。
- **详情页**：余额构成、充值/赠送拆分、7 天 / 30 天每日消耗柱状图、Key 查看与复制、手动刷新、编辑与删除。
- **SK 显示方式**：界面不做脱敏，默认显示为 `sk-••••••••` + Key 末 4 位（如 `sk-••••••••7f2a`），点击眼睛图标显示完整 Key，再次点击隐藏；详情页支持一键复制。
- **编辑与删除**：列表行右侧与详情页均提供编辑、删除入口；修改名称、备注、API Key、接口地址或字段路径；删除需二次确认并清理关联数据。
- **本地安全存储**：API Key 使用系统安全存储加密后写入本地 SQLite；渲染进程默认接触不到明文 Key。
- **深浅色主题**：支持跟随系统、浅色、深色三种外观。

## 界面预览

| 主界面（总览 + 密钥列表） | DeepSeek 详情页 |
| --- | --- |
| ![主界面](assets/screenshot-main.png) | ![DeepSeek 详情页](assets/screenshot-detail.png) |

| 仅保管凭证详情页 | 添加自定义接口凭证 |
| --- | --- |
| ![仅保管凭证详情页](assets/screenshot-detail-stored.png) | ![添加自定义接口](assets/screenshot-add-custom.png) |

| 内置模型接口选择 | 设置自动刷新间隔（秒 / 分钟） |
| --- | --- |
| ![内置模型接口选择](assets/screenshot-providers.png) | ![设置自动刷新间隔](assets/screenshot-settings.png) |

## 快速开始

### 环境要求

- Node.js 20.19+（推荐 22 / 24）
- npm

### 安装与运行

```bash
npm install
npm run dev
```

### 下载安装包

GitHub Releases 中提供构建好的安装包（见仓库右侧 Releases）：

- **macOS（Apple Silicon / arm64）**：`skManager-<version>-arm64.dmg`
- **Windows（x64）**：`skManager-<version>-setup-x64.exe`（NSIS 安装程序，可通过下方方式自行构建）

Windows 安装包可以在 Windows 环境本地执行 `npm run package` 构建，或在 GitHub Actions 中手动触发 `Build Windows Installer` 工作流（`workflow_dispatch`）于 `windows-latest` 上生成 x64 安装程序并上传为构建产物。当前 Release 仅提供 macOS 安装包，Windows 版本暂不在本地构建。

> 注意：当前安装包未配置 Apple 代码签名/公证与 Windows 代码签名，首次运行时系统可能弹出安全提示，请选择允许或右键打开。

### 常用脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动开发模式（Vite 开发服务器 + Electron） |
| `npm run build` | 构建主进程、预加载脚本与渲染层产物到 `out/` |
| `npm run start` | 预览已构建的生产产物 |
| `npm run typecheck` | TypeScript 类型检查 |
| `npm run package` | 构建并使用 electron-builder 生成安装包（输出到 `release/`） |

## 使用说明

### 添加凭证

点击首页右上角「＋ 添加」，在弹出的供应商列表中选择对应接口，填写信息后点击「测试并保存」。

| 供应商 | 类型 | 必填字段 | 可选字段 | 说明 |
| --- | --- | --- | --- | --- |
| DeepSeek | 余额型 | 名称、API Key | 备注、接口地址 | 接口地址留空时请求官方 `https://api.deepseek.com/user/balance`；填写代理/中转地址时会自动拼接 `/user/balance` |
| 内置模型接口 | 校验有效性 | 名称、API Key、接口地址（Base URL） | 备注、推理校验模型（可选） | 预置常用 OpenAI 兼容接口地址，通过模型列表校验 Key 并保存模型列表，随后自动尝试多个可用模型发送 `max_tokens: 1` 的最小推理请求；可在「推理校验模型」中指定模型（留空自动尝试、填写后仅校验该模型）；Base URL 可修改 |
| 自定义接口 | 余额型 / 仅保管 / 校验有效性 | 名称、API Key | 备注；按所选保存方式填写 Base URL、推理校验模型（可选）、校验地址、请求方式、请求体或余额字段路径 | 新增「保存方式」选择：仅保管不请求接口；校验有效性支持「模型列表」（GET `{Base URL}/models`，需返回合法模型列表，可附加推理校验）和「自定义请求」（GET/POST）两种校验方式；查询余额以 GET 请求并按 JSON 字段路径解析余额 |

### 内置模型接口

添加凭证时内置了以下常用模型接口，选择后自动填入 Base URL 并切换到「校验有效性 → 模型列表」，只需填写名称、可选备注和 API Key 即可保存：

| 供应商 | 默认 Base URL |
| --- | --- |
| DeepSeek | 使用官方余额接口（余额型），见上表 |
| 火山引擎 | `https://ark.cn-beijing.volces.com/api/v3` |
| MiniMax CN | `https://api.minimax.cn/v1` |
| MiniMax Global | `https://api.minimax.io/v1` |
| Bigmodel | `https://open.bigmodel.cn/api/paas/v4` |
| 阿里云 | `https://dashscope.aliyuncs.com/compatible-mode/v1` |
| Xiaomi MiMo | `https://api.xiaomimimo.com/v1` |
| 硅基流动 | `https://api.siliconflow.cn/v1` |
| Z.ai | `https://api.z.ai/api/paas/v4` |
| OpenRouter | `https://openrouter.ai/api/v1` |
| Kimi CN | `https://api.moonshot.cn/v1` |
| Kimi Global | `https://api.moonshot.ai/v1` |
| BytePlus | `https://ark.ap-southeast.bytepluses.com/api/v3` |
| 腾讯云 | `https://tokenhub.tencentmaas.com/v1` |
| 模力方舟 | `https://ai.gitee.com/v1` |
| PPIO | `https://api.ppio.com/openai` |
| 小马算力 | `https://api.tokenpony.cn/v1` |

- **请求与校验**：与自定义接口的「模型列表」校验一致，请求 `GET {Base URL}/models` 并携带 `Authorization: Bearer <API Key>`，2xx 且返回合法非空模型列表才判定有效，同时保存模型列表；不计入总览，按设置间隔自动重新校验。
- **自动推理校验**：模型列表校验通过后，会自动按「可用状态 + 创建时间」筛选并排序候选对话模型（过滤明显的非对话模型），依次发送最多 5 次 `POST {Base URL}/chat/completions`，请求体为 `{"model":"<模型 ID>","messages":[{"role":"user","content":"ping"}],"max_tokens":1,"stream":false}`；任一模型返回成功即判定有效，避免因列表中某个模型已退休/被禁用而误报。它可以发现 `/models` 无法暴露的账户欠费（如阿里云 `Arrearage`）、余额不足、模型权限不足等问题，失败时会展示模型、HTTP 状态、错误码与原始信息；每次自动刷新都会重复调用并消耗极少量 token。可在「推理校验模型（可选）」中指定优先使用的模型，留空自动尝试多个模型、填写后仅校验该模型。
- **公开模型列表的额外校验**：OpenRouter 与 PPIO 的 `/models` 为公开接口，内置校验会先分别请求 `/key`（OpenRouter）与 `/v3/user`（PPIO）确认 API Key 有效，再获取并保存模型列表。
- **修改地址**：接口地址（Base URL）在表单中可编辑，方便使用代理、中转或不同地域节点；更复杂的请求方式可使用「自定义接口」。

自定义接口的「名称」为可选：填写后列表与详情页优先显示所填名称，未填写时默认显示「自定义接口」。

自定义接口支持三种保存方式（添加/编辑时通过「保存方式」切换）：

- **仅保管**：只填写名称、备注和 API Key，不发送任何请求，不计入总览，列表归入「仅保管」分组。
- **校验有效性**：支持两种校验方式（携带 `Authorization: Bearer <API Key>`）：
  - **模型列表**（默认）：填写接口地址（Base URL），自动请求 `GET {Base URL}/models`；返回 2xx 且 JSON 中包含合法模型列表（`data` 数组或 `models` 数组/对象）即判定有效，同时保存模型列表，随后自动尝试列表中的多个可用模型发送 `max_tokens: 1` 的最小推理请求校验（任一成功即判定有效）。
  - **自定义请求**：填写完整校验接口地址，可选 GET/POST 与 POST JSON 请求体；返回 2xx 即判定有效、401/403 判定失效。
  - 适合订阅类 Key，不查询余额、不计入总览。
- **查询余额**：填写「接口地址 + 总余额字段路径」（以及可选的充值/赠送路径、币种）后保存，会先请求校验；成功后自动刷新余额并计入资金总览。

自定义接口的字段路径使用点号或方括号，例如：

```text
data.total_balance
balance_infos[0].total_balance
data.account.balance
```

- 余额值支持数字（如 `86.4`）或带货币符号的字符串（如 `"¥86.60"`）。
- 未填写充值/赠送路径时：不填赠送路径则赠送为 `0`、充值等于总余额；只填赠送路径时充值按「总余额 − 赠送余额」计算。
- 币种留空默认 `CNY`。

### 仅保管模式（自定义接口）

如果只是想把 Key 集中保存下来、暂时不接入余额查询（例如其他厂商的 SK、备用 Key、待接入的第三方 Key），可以使用「仅保管」模式，仅保存凭证信息，不请求接口。

#### 添加仅保管凭证

1. 点击首页右上角「＋ 添加」，供应商选择「自定义接口」。
2. 「保存方式」保持默认的「仅保管」。
3. 填写「名称」、可选的「备注」和「API Key」。
4. 点击「测试并保存」，凭证会直接保存到本地，不会发起网络请求，也不会校验 Key 是否有效。

#### 界面表现

- **列表分组**：仅保管凭证归入「仅保管」分组；筛选栏会额外出现「仅保管」筛选项。
- **余额列**：显示 `—` 和 `仅保管 · 不查询余额`。
- **总览统计**：不计入首页「全部资金余额」，也不影响资金账户数量。
- **自动刷新**：不参与定时刷新和手动「刷新」，不会产生刷新失败状态，也不会记录每日消耗。
- **详情页**：显示「仅保管凭证」说明，不展示余额构成和消耗图表；顶部只保留「编辑」「删除」。
- **Key 管理**：默认显示 `sk-••••••••` + Key 末 4 位，点击眼睛图标显示完整 Key，再次点击隐藏；详情页支持一键复制。
- **本地存储**：与其它凭证一样，API Key 经系统安全存储（macOS Keychain / Windows DPAPI）加密后写入本地 SQLite。

#### 通过仅保管凭证保存其他厂商的 Key

- 名称可填写模型或平台名（如「Kimi」「Claude」），备注填写用途（如「个人主力」「团队共享」），API Key 填入对应 Key 即可。
- 仅保管模式不会验证 Key 格式或有效性，也不会向该厂商发送任何请求。
- 删除凭证时会二次确认，并一并清除本地保存的密文；建议定期自行备份数据库。

#### 切换保存方式

在列表或详情页点击「编辑」，通过「保存方式」在三种方式之间切换：

- **切换为查询余额**：选择「查询余额」，填写「接口地址」和「总余额字段路径」（可选填写充值/赠送余额路径与币种）。保存时会用已保存的 API Key 请求接口校验；校验通过后凭证转换为余额型，归入「资金账户」并计入总览，之后按设置的间隔自动刷新。
- **切换为校验有效性**：选择「校验有效性」，再选择校验方式「模型列表」（填写接口地址 Base URL）或「自定义请求」（填写校验接口地址与请求方式/请求体）；保存时立即校验，通过后归入「有效性校验」分组并按间隔自动校验。
- **切换回仅保管**：选择「仅保管」并保存，凭证不再请求接口、不计入总览，也不再自动刷新。

校验规则（查询余额）：接口地址与总余额字段路径必须**同时填写或同时留空**；如果只填写了充值/赠送路径，会提示先补全接口地址与总余额字段路径，避免出现半配置状态。

### 校验有效性模式（自定义接口，适合订阅类 Key）

如果持有的是订阅制或不便查询余额的 Key（例如 OpenAI 兼容模型接口、Claude、第三方中转等），可以用「校验有效性」模式：只判断 Key 当前是否可用，不查询余额、不写入余额快照。

#### 添加校验凭证

1. 点击「＋ 添加」，供应商选择「自定义接口」。
2. 「保存方式」选择「校验有效性」。
3. 填写名称、可选的备注和 API Key。
4. 选择「校验方式」：
   - **模型列表（默认）**：填写「接口地址（Base URL）」，例如 `https://api.example.com/v1`（或直接填写 `.../v1/models`）。系统会以 `GET` 请求 `{Base URL}/models`（如果 Base URL 已以 `/models` 结尾则不重复拼接），携带 `Authorization: Bearer <API Key>`；返回 2xx 且响应 JSON 包含合法模型列表才判定有效，并保存模型列表供列表与详情页展示。
     - 模型列表校验通过后，会自动按可用状态与创建时间筛选候选对话模型，并依次尝试最多 5 个模型发送 `POST {Base URL}/chat/completions`（`max_tokens: 1`，`messages` 为单条 `ping`）验证实际可调用性；任一模型成功即判定有效，适合发现欠费、余额不足、模型权限不足或模型 ID 不存在等问题，同时避免因列表中个别模型已退休/被禁用而误报。可在「推理校验模型（可选）」中指定优先使用的模型（留空自动尝试、填写后仅校验该模型）。每次自动刷新会重复发送最小请求，消耗极少量 token，失败时会展示模型、错误码与原始信息。
   - **自定义请求**：填写完整「校验接口地址」，选择「请求方式」：
     - **GET**：适合只验证 Key 的接口，无需请求体。
     - **POST**：适合模型请求接口，例如 `https://api.example.com/v1/chat/completions`，可在「请求体 JSON（POST 可选）」中填写最小请求体，如 `{"model":"gpt-4o-mini","messages":[{"role":"user","content":"ping"}],"max_tokens":1}`。
5. 点击「测试并保存」：会立即请求校验接口；通过后才会保存，401/403 会提示 `API Key 无效或已失效（401）` 且不会写入。

#### 模型列表校验说明

- **支持的响应格式**：
  - OpenAI 兼容：`{ "data": [{ "id": "deepseek-chat" }, ...] }`
  - `models` 数组：`{ "models": [{ "id": "..." }, ...] }`
  - `models` 对象：`{ "models": { "claude-3-5-sonnet": { ... }, ... } }`（以键名作为模型 id，忽略非对象值）
- **严格校验**：仅返回 2xx 不够；若响应不是 JSON、没有 `data`/`models` 字段或模型列表为空，均判定校验失败并提示原因，避免把 200 HTML 页面当成有效 Key。
- **模型列表展示**：最近一次校验成功后保存模型列表——列表余额列显示 `仅校验有效性 · N 个模型`，详情页展示「模型列表接口」与模型名称标签；仅当模型列表发生变化时才写入新快照，避免自动刷新导致数据库膨胀。
- **失效与刷新**：401/403 时列表显示红色 `401` 标识，详情页保留上一次成功获取的模型列表并提示校验失败；恢复后再次刷新会恢复 `正常`。

#### 校验规则与界面表现

- **有效性判定**：模型列表校验要求 2xx + 合法非空模型列表，且自动推理校验返回 2xx 且无 `error` 字段；自定义请求校验以 2xx 判定有效、401/403 判定失效；429、5xx、超时、欠费或网络错误按校验失败处理并保留上次状态。
- **列表分组**：校验凭证归入「有效性校验」分组，筛选栏出现「校验」筛选项；SK 前显示绿色 `正常` 或红色 `401` 小标识。
- **余额列**：显示 `—` 和 `仅校验有效性`（模型列表校验成功时附带 `· N 个模型`）。
- **总览统计**：不计入首页「全部资金余额」，也不写入余额快照和每日消耗。
- **自动刷新**：按设置的自动刷新间隔重新校验，也可在详情页点击「刷新」手动校验。
- **详情页**：模型列表校验展示「模型列表接口」「推理校验接口」（POST）、「推理校验模型」（未指定时提示自动尝试多个模型）与模型标签；自定义请求展示校验接口、请求方式与请求体（POST 时）；均提供「刷新」「编辑」「删除」。
- **请求体与校验提示**：GET 方式不能填写请求体；POST 请求体必须是合法 JSON；同一凭证不能同时配置「校验有效性」和「查询余额」，也不能同时配置「模型列表」与「自定义请求」。自定义请求只判断 HTTP 状态，POST 模型请求可能会产生少量 token 消耗，建议使用 `max_tokens: 1` 等最小请求。
- **API Key 格式校验**：仅接受可打印 ASCII 字符，不允许包含空格、换行；粘贴时需去掉首尾引号，避免把 `NAME=value` 形式的环境变量行误当作 Key。

### 刷新与每日消耗估算

- 应用启动、系统唤醒和到达设定间隔时会自动采样余额（仅保管凭证不参与自动采样；校验有效性凭证只重新校验 Key，模型列表无变化时不写入新快照）；也可点击「刷新」手动触发。
- 每次采样写入一条快照，相邻两次快照的差额用于估算消耗：
  - 余额/剩余额度下降：计入当日消耗；
  - 余额/额度上升：记为充值或调整，不计入消耗；
  - 时间跨日误差不超过一个采样间隔。
- 详情页标注「估算」，并展示最近一次采样时间与自动采样间隔。
- 不同计量单位不会混算：金额按币种汇总，Token 独立统计；金额与 Token 不进行相加或汇率换算。
- 刷新失败时保留最近一次成功采样的数据，并在列表/详情页显示「刷新失败」及错误原因。

### 设置

点击首页右上角齿轮进入设置：

- **自动刷新间隔**：输入数值并选择「秒」或「分钟」，范围 5 秒 ~ 86400 秒（24 小时），保存后立即生效。
- **外观**：跟随系统 / 浅色 / 深色。
- **流量代理**：勾选「启用代理」并填写代理地址，支持 `http://`、`https://`、`socks5://`，例如 `http://127.0.0.1:7890` 或 `socks5://127.0.0.1:1080`；保存后所有校验与查询请求立即走该代理。

## 自定义接口示例

假设接口 `GET https://example.com/api/balance` 返回：

```json
{
  "code": 0,
  "data": {
    "currency": "CNY",
    "total": "¥58.60",
    "top_up": 50,
    "bonus": "8.60"
  }
}
```

则可以在「自定义接口」中填写：

- 接口地址：`https://example.com/api/balance`
- 总余额字段路径：`data.total`
- 充值余额路径：`data.top_up`
- 赠送余额路径：`data.bonus`
- 币种：`CNY`

请求会携带 `Authorization: Bearer <API Key>`，超时时间为 10 秒；接口返回 401/403 会提示 Key 无效，返回非 JSON 或路径无有效数字时会给出明确错误提示，且不会保存失败的数据。

## 架构概览

```text
┌─────────────────────────────────────────────────────────┐
│ Renderer 渲染进程（React + TypeScript）                  │
│  列表页 / 详情页 / 添加编辑弹窗 / 设置弹窗                │
└──────────────────────────┬──────────────────────────────┘
                           │ contextBridge + IPC 白名单
┌──────────────────────────▼──────────────────────────────┐
│ Preload 桥接层（window.sk）                              │
└──────────────────────────┬──────────────────────────────┘
                           │ ipcMain.handle
┌──────────────────────────▼──────────────────────────────┐
│ Main 主进程                                              │
│  IPC 接口层 · 轮询调度 · Provider 适配器 · 本地存储       │
│  DeepSeek / 内置模型接口 / 自定义接口                     │
└───────────┬──────────────────────────┬──────────────────┘
            │ safeStorage 加解密        │ SQLite（node:sqlite）
   系统密钥库（Keychain / DPAPI）      credentials / snapshots
                                       daily_usage / settings
```

### 进程与安全设计

- **Renderer**：只负责展示与交互，不直接访问 Node、文件系统或网络。
- **Preload**：通过 `contextBridge` 暴露受限的 `window.sk` API（凭证增删改查、显示明文 Key、总览、用量、刷新、设置、剪贴板）。
- **Main**：持有密钥明文与数据库连接，负责供应商请求、轮询调度、用量估算与加解密。
- **加密存储**：API Key 经 Electron `safeStorage` 加密后以 `enc:<base64>` 存入 SQLite，macOS 由 Keychain 保管密钥、Windows 由 DPAPI 保管密钥；若系统安全存储不可用，会回退到本地编码并在主进程日志中告警。
- **按需显示**：列表接口不返回明文 Key；点击眼睛或复制时由主进程按需解密并通过 IPC 返回。
- **窗口安全**：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`；打包后启用严格 CSP，并限制窗口跳转与外部链接处理。
- **网络请求**：仅在主进程发起，只请求用户配置的供应商接口；无遥测、无云同步。

### 技术栈

- Electron 45 + electron-vite 6 + Vite 8
- React 19 + TypeScript 5
- Node 内置 `node:sqlite`（`DatabaseSync`）持久化
- Electron `safeStorage` 加密
- electron-builder 打包（macOS dmg / Windows NSIS）

## 项目结构

```text
skManager/
├─ .github/workflows/
│  └─ build-windows.yml           # GitHub Actions：手动触发构建 Windows x64 安装程序
├─ assets/                        # README 界面预览截图
├─ build/                         # 应用图标（icon.svg / icon.png / icon.icns / icon.ico）
├─ src/
│  ├─ shared/
│  │  └─ types.ts                 # 主进程 / Preload / 渲染层共享类型与 API 契约
│  ├─ main/
│  │  ├─ index.ts                 # 应用生命周期、窗口创建、CSP、调度启动
│  │  ├─ ipc.ts                   # IPC handler 注册
│  │  ├─ service.ts               # 凭证业务逻辑、刷新、用量查询、设置
│  │  ├─ scheduler.ts             # 定时轮询调度
│  │  ├─ db.ts                    # SQLite 表结构、快照与日聚合查询
│  │  ├─ crypto.ts                # safeStorage 加解密
│  │  ├─ events.ts                # 数据变更广播
│  │  └─ providers/
│  │     ├─ index.ts              # Provider 注册表
│  │     ├─ deepseek.ts           # DeepSeek 余额接口适配器
│  │     ├─ builtin.ts            # 内置模型接口预设（Base URL / 模型列表校验）
│  │     └─ custom.ts             # 自定义接口适配器（余额解析 / Key 有效性校验）
│  ├─ preload/
│  │  └─ index.ts                 # contextBridge 白名单 API
│  └─ renderer/
│     ├─ index.html
│     └─ src/
│        ├─ main.tsx / App.tsx
│        ├─ styles.css            # 主题变量与全部界面样式
│        ├─ format.ts             # 金额、Token、时间格式化
│        └─ components/
│           ├─ ListPage.tsx       # 总览 + 密钥列表 + 筛选 + 行操作
│           ├─ DetailPage.tsx     # 详情页、余额/额度面板、图表
│           ├─ CredentialModal.tsx# 添加 / 编辑凭证（按 Provider 动态字段）
│           ├─ SettingsModal.tsx  # 刷新间隔与主题设置
│           ├─ DeleteCredentialModal.tsx
│           ├─ DailyChart.tsx     # 每日消耗柱状图
│           ├─ KeyText.tsx        # SK 隐藏 / 显示 / 复制
│           ├─ Modal.tsx
│           └─ Icons.tsx
├─ electron.vite.config.ts
├─ electron-builder.yml
├─ tsconfig.json
└─ package.json
```

### 扩展新供应商

在 `src/main/providers/` 下新增适配器并注册到 `src/main/providers/index.ts` 即可：

1. 定义 `ProviderMeta`：显示名称、资产类型（`money` / `quota`）、是否需要自动刷新、表单字段（在添加/编辑弹窗中自动渲染）与提示文案。
2. 实现 `fetchPayload({ apiKey, fields })`：返回 `SnapshotPayload`（`money` 或 `quota`）。
3. 将供应商加入 `ProviderId` 类型与 Provider 注册表。

界面表单、详情面板、总览与调度无需额外修改即可适配。

## 数据存储

本地 SQLite 数据库位于 Electron 的 `userData` 目录：

| 平台 | 路径 |
| --- | --- |
| macOS（开发/未打包） | `~/Library/Application Support/skmanager/skmanager.db` |
| macOS（打包后） | `~/Library/Application Support/skManager/skmanager.db`（以 `app.getPath('userData')` 为准） |
| Windows | `%APPDATA%\skmanager\skmanager.db` |

数据表：

| 表 | 内容 |
| --- | --- |
| `credentials` | 供应商、名称、备注、加密后的 Key、非敏感字段（接口地址、字段路径等）、最近刷新状态 |
| `snapshots` | 每次采样的余额或额度快照 |
| `daily_usage` | 按天聚合的估算消耗与充值/调整金额 |
| `settings` | 自动刷新间隔、主题、流量代理 |

说明：

- 数据库启用 WAL 模式，同时存在 `skmanager.db-wal`、`skmanager.db-shm` 伴生文件。
- 备份或迁移时建议在应用退出后一并复制这三个文件。
- 在界面中删除凭证会同时删除对应的快照与每日用量记录。

## 已知限制

- DeepSeek 官方余额接口只提供当前余额，不提供按日账单接口；因此每日消耗为采样差分估算值，应用未运行期间的消耗会归入下次采样所在日期。
- 多币种余额按币种分别汇总展示，不做汇率换算。
- 自定义接口统一使用 `Authorization: Bearer` 认证：查询余额为 `GET` + JSON 字段路径解析；校验有效性的「模型列表」预设请求 `GET {Base URL}/models` 并按 `data`/`models` 解析模型列表；「自定义请求」支持 `GET`/`POST` 并按 HTTP 状态判断。Anthropic/Gemini 等需要专用认证头的接口可使用自定义请求并按其协议自行填写地址。
- 模型列表校验按 OpenAI 兼容的 Bearer 认证与 `data`/`models` 结构解析；接口大小上限 4 MB。
- 模型列表校验会自动调用 `POST /chat/completions` 并发送 `max_tokens: 1` 的最小请求：会按可用状态与创建时间筛选候选对话模型并依次尝试最多 5 个，任一成功即判定有效，避免列表中存在已退休/被禁用模型时误报；能发现欠费、余额不足、模型权限不足等问题，但每次校验（包括自动刷新）都会产生极少量 token 消耗；若模型列表均为非对话模型则跳过该推理请求；部分模型可能要求更大的 token 限制或使用专用参数，遇到该类模型可在「推理校验模型」指定合适模型，或改用「自定义请求」。
- 内置模型接口默认使用上方表格中的地址，厂商可能调整域名或接口路径，如失效可在表单中修改 Base URL 或改用「自定义接口」。
- 需要非 Bearer 鉴权的接口（如 AWS Bedrock 的 Signature V4）暂未内置。
- 自动启动、托盘常驻、数据导出等功能暂未包含。
- 当前 `electron-builder` 未配置代码签名与公证/Windows 代码签名，生成安装包仅用于本地验证/个人使用。
