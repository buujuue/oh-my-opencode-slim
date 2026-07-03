> 本文由 Claude Code 自动翻译生成

# $30 预设

此预设适用于那些希望在 **Codex Plus（$20/月）** 和 **GitHub Copilot Pro（$10/月）** 基础上构建强大配置的用户。

它使用 Codex Plus 提供 OpenAI 模型，使用 GitHub Copilot 提供优质设计模型，总费用约为 **$30/月**。

---

## 配置

```jsonc
{
    "preset": "thirtydollars",
    "presets": {
      "thirtydollars": { "orchestrator": { "model": "openai/gpt-5.5", "variant": "medium", "skills": [ "*" ], "mcps": [ "*", "websearch"] },
        "oracle": { "model": "openai/gpt-5.5", "variant": "high", "skills": [], "mcps": [] },
        "librarian": { "model": "openai/gpt-5.4-mini", "variant": "low", "skills": [], "mcps": [ "websearch", "context7", "gh_grep" ] },
        "explorer": { "model": "openai/gpt-5.4-mini", "variant": "low", "skills": [], "mcps": [] },
        "designer": { "model": "github-copilot/gemini-3.5-flash", "skills": [], "mcps": [] },
        "fixer": { "model": "openai/gpt-5.5", "variant": "low", "skills": [], "mcps": [] }
      }
    }
  }
```
