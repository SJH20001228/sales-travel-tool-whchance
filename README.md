# Sales Travel Reimbursement

面向 ToG 销售人员的本地优先差旅报销工具。产品目标是在出差过程中快速记录费用，并按公司报销模板导出 Excel。

## 当前定位

- 使用方式：安卓 App 优先，浏览器开发调试
- 技术栈：Vue 3、TypeScript、Vite、Pinia、Capacitor、SQLite、SheetJS
- 数据策略：本地优先，核心数据保存在设备端
- 当前版本：`0.1.0`

## 快速开始

```bash
npm install
npm run dev
```

常用命令：

```bash
npm run test
npm run build
npm run preview
npm run cap:sync
npm run cap:open
```

## 项目结构

```text
src/
  domain/        领域类型与常量
  repositories/  本地数据访问层
  services/      导出、记录等业务服务
  stores/        Pinia 状态
  styles/        全局样式
  utils/         通用工具函数
android/         Capacitor Android 工程
demo/            独立演示页面
docs/            迭代、流程、模板文档
scripts/         本地脚本
```

## 文档入口

- [产品需求文档](./报销工具需求文档.md)
- [项目实施计划](./项目实施计划.md)
- [M7.1 语音录入需求规划](./M7.1-语音录入需求规划.md)
- [迭代待办](./TODO.md)
- [版本记录](./CHANGELOG.md)
- [个人开发 Git 工作流](./docs/GIT_WORKFLOW.md)

## 个人开发约定

- `main` 保持稳定可运行
- 每个功能从 `main` 新建 `feature/xxx` 分支
- 小步提交，提交信息使用 `feat:`、`fix:`、`docs:`、`refactor:`、`test:` 等前缀
- 稳定节点更新 `CHANGELOG.md`，并打版本 tag

## 上传前检查

```bash
npm run test
npm run build
git status
```
