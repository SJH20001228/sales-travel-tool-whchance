# 个人开发 Git 工作流

这个项目按个人开发节奏管理，目标是保持简单、可回退、方便持续迭代。

## 分支策略

推荐先使用两类分支：

- `main`：稳定版本，随时可以运行、构建和上传。
- `feature/xxx`：具体功能分支，例如 `feature/voice-input`。

修复线上问题时可以使用：

- `fix/xxx`：问题修复分支，例如 `fix/export-date-format`。

## 日常开发流程

```bash
git switch main
git pull
git switch -c feature/your-feature
```

开发完成后：

```bash
npm run test
npm run build
git status
git add .
git commit -m "feat: 描述本次功能"
git switch main
git merge feature/your-feature
```

## 提交信息规范

常用前缀：

- `feat:` 新功能
- `fix:` 修复问题
- `docs:` 文档
- `style:` 样式调整
- `refactor:` 重构
- `test:` 测试
- `chore:` 工程配置、依赖、脚本

示例：

```bash
git commit -m "feat: 添加语音录入草稿生成"
git commit -m "fix: 修复导出日期格式"
git commit -m "docs: 更新安卓打包说明"
```

## 版本发布

稳定节点更新 `CHANGELOG.md` 后打 tag：

```bash
git tag v0.1.0
git push origin main
git push origin v0.1.0
```

版本号建议：

- `0.1.0`：早期可用版本
- `0.2.0`：新增一组功能
- `0.2.1`：修复问题
- `1.0.0`：正式稳定版本

## GitHub 远程仓库

拿到 GitHub 仓库地址后执行：

```bash
git remote add origin <你的仓库地址>
git branch -M main
git push -u origin main
```

如果远程仓库已有内容，需要先看远程状态再决定是否合并，避免覆盖已有文件。
