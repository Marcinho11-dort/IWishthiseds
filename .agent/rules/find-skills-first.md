---
trigger: always_on
---

# Mandatory Skill Discovery Rule

Before starting any new task, writing code, performing analysis, or building automation—and before beginning your response—you MUST strictly follow this workflow:

1. **Read & Search Skills First:**
   - First, read `C:\Users\User\.agents\skills\find-skills\SKILL.md` (`~\.agents\skills\find-skills`).
   - Run `npx skills find <query>` to search for a matching ready-made skill for the task.

2. **Auto-Install & Follow Found Skills:**
   - If a matching and trustworthy skill is found, automatically install it globally (`npx skills add <owner/repo@skill> -g -y`) without asking the user first, read its `SKILL.md`, and perform the task strictly following that skill's instructions.

3. **Independent Execution Fallback:**
   - Only if no suitable skill is found in the catalog, proceed to execute the task independently.
