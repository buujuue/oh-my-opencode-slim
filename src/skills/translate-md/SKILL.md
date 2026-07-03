---
name: translate-md
description: Translate markdown files to Simplified Chinese while preserving all formatting
---

# 翻译 Markdown 文件

将指定的 markdown 文件翻译成**简体中文**，新文件命名为 `原文件名-cn.md`。

## 核心原则

1. **格式完全保留**：所有 markdown 语法结构不变
2. **翻译准确、自然**：使用流畅的中文表达
3. **不动代码和技术内容**：代码块、命令、URL、文件路径等保持原文

## 翻译规则

### 必须保留（不翻译）的内容
- **代码块**（``` ``` 包裹的内容）— 完全不动
- **内联代码**（`` ` `` 包裹的内容）— 完全不动
- **URL 链接地址** — `[文字](url)` 中的 url 部分不动
- **图片引用** — `![alt](url)` 格式完全保留
- **HTML 标签** — 保留原样
- **文件路径** — 如 `src/utils/helper.ts`
- **命令/CLI 示例** — 如 `npm install`

### 需要翻译的内容
- 标题文字（`#` `##` `###` 等后面的文字）
- 正文段落
- 列表项文字
- 表格中的文字内容
- 链接文字（`[文字](url)` 中的"文字"部分）
- 引用块（`>` ）中的文字
- **加粗/斜体**中的文字

### 特殊处理
- 如果原文已经是中文，保留不变
- YAML frontmatter 中的值酌情翻译（`description`、`title` 等字段）
- 专有名词（GitHub、React、TypeScript 等）保留英文

## 执行步骤

1. 使用 Read 工具读取用户指定的 markdown 文件
2. 按上述规则逐段翻译，确保不遗漏任何内容
3. 生成输出文件名：
   - `README.md` → `README-cn.md`
   - `docs/guide.md` → `docs/guide-cn.md`
   - 即：在原文件名（不含扩展名）后加 `-cn`，再加上原扩展名
4. 如果输入文件是 `README.md`，在文件顶部添加：
   ```
   > 本文由 AI 自动翻译生成
   >
   ```
5. 使用 Write 工具将翻译后的内容写入新文件
6. 告知用户输出文件路径

## 示例

输入 `README.md`：
```markdown
# Getting Started

This guide will help you **set up** the project.

## Prerequisites

- Node.js >= 18
- A GitHub account
```

输出 `README-cn.md`：
```markdown
# 快速开始

本指南将帮助你**搭建**项目。

## 前置条件

- Node.js >= 18
- 一个 GitHub 账号
```
