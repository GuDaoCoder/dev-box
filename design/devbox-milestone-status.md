# DevBox 开发里程碑状态

> 更新日期：2026-09-19

## M0：工程基线

状态：**已完成，已验收**

- [x] pnpm workspace、Tauri 2、React、TypeScript、Vite 和 Rust workspace
- [x] ESLint、Prettier、Vitest、Rust test、Playwright 和 CI matrix
- [x] 版本同步、Changelog 与产物命名

## M1：Shell 与平台骨架

状态：**已完成，已验收**

- [x] 语义色、深浅主题、公共 UI、Shell 和命令面板
- [x] `zh-CN` / `en-US` 国际化与设置持久化
- [x] Plugin SDK、版本化 IPC、Command Gateway 和结构化错误
- [x] SQLite migration、Settings Repository 和 revision 冲突检测

## M2：插件分发基础

状态：**已完成，已验收**

- [x] Plugin API 1.0、manifest、包解析、checksum 和 Ed25519 验证
- [x] 安全解包、兼容性检查、staging、原子安装和启动恢复
- [x] 启用、禁用、回退、运行时失败恢复和卸载
- [x] SQLite 插件、版本、权限和安装事件
- [x] 隔离 WebView、Host 身份绑定、scoped settings 和剪贴板网关

说明：M2 验收时实现过在线目录与专用包扩展名；产品路线已在 M3 调整为仅本地 ZIP，安全安装和运行时基础继续复用。

## 路线调整（2026-09-18）

- JSON、Timestamp、Encoding、UUID/Hash 改为 `dev-box` 平台内置功能。
- 四个工具从 `devbox-tools` 迁回，完成验证后删除旧项目。
- 插件仅支持用户添加本地 ZIP，不提供在线安装或目录。
- 允许未签名 ZIP；无开发者模式，但安装前后必须持续警告。
- 左侧改为分类/功能二级树，移除工具/插件活动栏切换按钮。
- 功能统一以多 Tab 打开；同功能单例、支持关闭和拖动排序，重启不恢复。
- 插件在主窗口附属 WebView 中运行，不创建独立功能窗口。
- 语言切换只放在设置页，支持中文和英文。

## M3：工作区与内置工具重构

状态：**已完成，已验收**

已完成：

- [x] 建立内置功能分类和注册表
- [x] 左侧改为分类/功能二级树
- [x] 建立仅内存的多 Tab 工作区、单例打开、关闭和拖放排序
- [x] JSON、Timestamp、Encoding、UUID/Hash 迁入平台并接入中英文
- [x] 删除插件在线目录和在线安装 UI/API
- [x] 文件选择器与 Host 只接受 `.zip`
- [x] 允许未签名 ZIP，并在安装确认和列表中展示警告
- [x] 插件 manifest 视图增加分类、图标和顺序
- [x] 插件从独立窗口改为工作区 child WebView

验证与收口：

- [x] 完成前端组件、Tab、工具算法和 Rust 安装回归
- [x] 更新 fixture、README、设计说明和开发任务
- [x] 通过完整 lint、类型、单测、构建、clippy 和 E2E
- [x] 确认迁移完整后将 `devbox-tools` 移入废纸篓
- [x] 提交代码并进入用户验收

旧项目恢复位置：`/Users/zane.zou/.Trash/devbox-tools-20260919`。

## M4：稳定性与发布

状态：**已完成，已验收**

- [ ] Windows、macOS、Linux 安装、升级和卸载实机验证
- [x] macOS `.app` 与 DMG 本机发布构建
- [x] ZIP 解析、IPC 越权、CSP 与身份绑定安全回归
- [x] 前端产物预算、首屏和 Tab 切换性能冒烟
- [x] 中英文键盘、焦点关系和读屏语义回归
- [x] 用户安装说明、插件 ZIP 制作说明和安全说明
- [x] 三平台发布产物流水线与最终检查表

说明：M4 实现已于 2026-09-19 验收。三平台编译与安装包生成已进入 CI；本机已生成 macOS `.app` 与 DMG。安装、升级和卸载作为首次发布操作项，仍需在对应平台执行后勾选。

## 独立扩展：Java Snippet Runner

状态：**J-M3 已完成，待验收**

- [x] `devbox-plugins/plugins/java-runner` 官方 UI 插件、Java 语法高亮和中英文界面
- [x] `java:execute` Plugin API、安装安全警告和一次性用户手势校验
- [x] 系统 JDK 11+ / JShell 发现、当前版本展示、固定启动参数和结构化结果
- [x] 64 KiB 输入、5 秒超时、256 KiB 输出和单插件单并发限制
- [x] 正常输出、语法错误、运行异常、死循环和身份伪造回归
- [x] J-M3 可重复构建的 ZIP、安装授权、启停、执行、语言切换和卸载集成验收

## 内置扩展：文本对比

状态：**已完成，待用户验收**（2026-10-04）。

- [x] “文件与文本”二级菜单、双栏可编辑面板、行与字符差异高亮、循环跳转
- [x] 文件选择、编码检测、输入限制、错误保留原文及过期读取保护
- [x] 交换、清空、两侧复制、忽略空白、同步滚动、自动换行
- [x] 中英文、共享 UI 与设计/架构规范同步
- [x] 11 项新增单测、94 项完整前端单测、16 项浏览器回归、构建和产物预算验证
- [x] 深浅主题截图核验；640–1920 px 窗口缩放与短文本满高检查
- [ ] Windows/macOS 实机验收
