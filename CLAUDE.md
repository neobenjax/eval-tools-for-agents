@AGENTS.md
@CONTEXT.md

## Claude Code

`AGENTS.md` and `CONTEXT.md` above are the shared rules for every harness. This file only imports them so that Claude Code sessions that do not read `AGENTS.md` directly still load them. Put new rules in `AGENTS.md` or `CONTEXT.md`, not here.

- Install the `pixel-perfect-gate` skill for Claude Code with the opt-in flag: `node tools/pixel-perfect-gate/scripts/install.mjs --claude-code`. It links the skill into `~/.claude/skills/pixel-perfect-gate` next to the three required v1 harness links. Check it with `node tools/pixel-perfect-gate/scripts/harness-smoke.mjs --harness claude-code`.
- The `powershell` blocks in `AGENTS.md` and `CONTEXT.md` are plain `node` and `git` commands and run unchanged in the Bash tool. Skip `$env:GIT_TERMINAL_PROMPT="0"` there; use `GIT_TERMINAL_PROMPT=0` instead.
