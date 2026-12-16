<p align="center">
  <img src="build/icon.png" alt="skManager logo" width="120" height="120" />
</p>

# skManager

一个本地运行的 AI API Key 余额与用量管理桌面工具，基于 Electron + React + TypeScript 开发，支持 macOS 与 Windows。

用于集中保存 DeepSeek、阿里百炼席位 Token 以及自定义余额接口的凭证，自动刷新余额、汇总资金总览、估算每日消耗，并在本地安全存储 API Key。

## 功能特性

- **多类型凭证管理**
  - **DeepSeek（余额型）**：自动读取总余额、充值余额、赠送余额，支持自定义接口地址（代理/中转）。
  - **阿里百炼（席位 Token 配额型）**：手动维护总额度、当前剩余与到期日，不计入资金总览。
  - **自定义接口（余额型）**：填写 GET 接口地址与 JSON 字段路径，适配任意返回余额的接口；也可以只填写名称、备注和 API Key，仅作本地保管。
  - **仅保管模式**：自定义接口凭据只填名称、备注和 API Key，不查询余额、不计入总览，列表归入「仅保管」分组，详情页可随时补充接口信息切换为余额查询。
- **首页总览**：汇总所有资金账户余额，按币种分别统计，展示「充值 + 赠送」构成；席位 Token 不计入。
- **行式密钥列表**：每行显示模型名字、SK、余额与备注，资金账户与 Token 配额分组展示，组内按余额从高到低排序。
- **自动更新**：默认每 1 分钟刷新，可在设置中自定义间隔，支持「秒」和「分钟」两种单位（5 秒 ~ 24 小时），修改后立即生效。
- **详情页**：余额构成、充值/赠送拆分、7 天 / 30 天每日消耗柱状图、Key 查看与复制、手动刷新、编辑与删除。
- **SK 显示方式**：界面不做脱敏，默认显示为 `sk-••••••••` + Key 末 4 位（如 `sk-••••••••7f2a`），点击眼睛图标显示完整 Key，再次点击隐藏；详情页支持一键复制。
- **编辑与删除**：列表行右侧与详情页均提供编辑、删除入口；修改名称、备注、API Key、接口地址或席位额度；删除需二次确认并清理关联数据。
- **本地安全存储**：API Key 使用系统安全存储加密后写入本地 SQLite；渲染进程默认接触不到明文 Key。
- **深浅色主题**：支持跟随系统、浅色、深色三种外观。

## 界面预览

| 主界面（总览 + 密钥列表） | DeepSeek 详情页 |
| --- | --- |
| ![主界面](assets/screenshot-main.png) | ![DeepSeek 详情页](assets/screenshot-detail.png) |

| 阿里百炼席位 Token 详情页 | 添加自定义接口凭证 |
| --- | --- |
| ![席位 Token 详情页](assets/screenshot-detail-token.png) | ![添加自定义接口](assets/screenshot-add-custom.png) |

| 设置自动刷新间隔（秒 / 分钟） |
| --- |
| ![设置自动刷新间隔](assets/screenshot-settings.png) |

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
- **Windows（x64）**：`skManager-<version>-setup-x64.exe`（NSIS 安装程序，由 GitHub Actions 的 `Build Windows Installer` 工作流构建）

Windows 安装包也可以在 Windows 环境本地执行 `npm run package` 构建。仓库内置 `.github/workflows/build-windows.yml`：推送 `v*` 标签或手动触发 `workflow_dispatch` 即可在 `windows-latest` 上生成 x64 安装程序并上传为构建产物。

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

点击首页右上角「＋ 添加」，选择供应商并填写信息后点击「测试并保存」。

| 供应商 | 类型 | 必填字段 | 可选字段 | 说明 |
| --- | --- | --- | --- | --- |
| DeepSeek | 余额型 | 名称、API Key | 备注、接口地址 | 接口地址留空时请求官方 `https://api.deepseek.com/user/balance`；填写代理/中转地址时会自动拼接 `/user/balance` |
| 阿里百炼 | 席位 Token | 名称、API Key、Token 总额度、当前剩余 | 备注、到期日 | 手动维护额度；在「编辑」中更新剩余额度时按差额记录当日消耗；不参与总览余额统计 |
| 自定义接口 | 余额型 / 仅保管 | 名称、API Key | 备注、接口地址、总余额字段路径、充值余额路径、赠送余额路径、币种 | 接口地址与总余额字段路径都留空时仅作本地保管，不请求接口；两者都填写后以 `GET` 请求接口并携带 `Authorization: Bearer <API Key>`，从返回 JSON 中读取余额 |

自定义接口支持两种用法：

- **仅保管**：只填写名称、备注和 API Key，接口地址与字段路径留空。不会发起任何请求，也不计入总览，列表归入「仅保管」分组，适合先集中保存 Key。
- **查询余额**：填写「接口地址 + 总余额字段路径」（以及可选的充值/赠送路径、币种）后保存，会先请求校验；成功后自动刷新余额并计入资金总览。在详情页点「编辑」可随时补充或清空接口信息，在两种模式之间切换。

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
2. 填写「名称」、可选的「备注」和「API Key」。
3. 「接口地址」与「总余额字段路径」保持留空；充值余额路径、赠送余额路径、币种也留空。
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

#### 从仅保管切换为查询余额

1. 在列表或详情页点击「编辑」。
2. 补全「接口地址」和「总余额字段路径」（可选填写充值/赠送余额路径与币种）。
3. 保存时会用已保存的 API Key 请求接口校验；校验通过后凭证转换为余额型，归入「资金账户」并计入总览，之后按设置的间隔自动刷新。

#### 从查询余额切换回仅保管

1. 点击「编辑」，清空「接口地址」「总余额字段路径」以及充值/赠送路径、币种。
2. 保存后凭证回到「仅保管」分组，不再请求接口、不计入总览，也不再自动刷新。

校验规则：接口地址与总余额字段路径必须**同时填写或同时留空**；如果只填写了充值/赠送路径，会提示先补全接口地址与总余额字段路径，避免出现半配置状态。

### 刷新与每日消耗估算

- 应用启动、系统唤醒和到达设定间隔时会自动采样余额（仅保管凭证与手动维护型席位不参与自动采样）；也可点击「刷新」手动触发。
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
│  DeepSeek / 阿里百炼 / 自定义接口                         │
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
│  └─ build-windows.yml           # GitHub Actions：在 Windows 上构建 x64 安装程序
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
│  │     ├─ bailian.ts            # 阿里百炼席位 Token 适配器
│  │     └─ custom.ts             # 自定义接口适配器（JSON 路径解析）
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
| `credentials` | 供应商、名称、备注、加密后的 Key、非敏感字段（接口地址、字段路径、席位额度等）、最近刷新状态 |
| `snapshots` | 每次采样的余额或额度快照 |
| `daily_usage` | 按天聚合的估算消耗与充值/调整金额 |
| `settings` | 自动刷新间隔、主题 |

说明：

- 数据库启用 WAL 模式，同时存在 `skmanager.db-wal`、`skmanager.db-shm` 伴生文件。
- 备份或迁移时建议在应用退出后一并复制这三个文件。
- 在界面中删除凭证会同时删除对应的快照与每日用量记录。

## 已知限制

- DeepSeek 官方余额接口只提供当前余额，不提供按日账单接口；因此每日消耗为采样差分估算值，应用未运行期间的消耗会归入下次采样所在日期。
- 多币种余额按币种分别汇总展示，不做汇率换算。
- 阿里百炼席位 Token 目前为手动维护额度，未对接自动额度查询接口。
- 自定义接口仅支持 `GET` + `Authorization: Bearer` 认证，以及从 JSON 中按路径读取数值字段。
- 自动启动、托盘常驻、数据导出等功能暂未包含。
- 当前 `electron-builder` 未配置代码签名与公证/Windows 代码签名，生成安装包仅用于本地验证/个人使用。
