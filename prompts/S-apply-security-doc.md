# Prompt S — Apply my security doc (use any time after Phase 01)
First save the security document I give you as `docs/SECURITY.md` (paste it there yourself before running this prompt).

---

Read `docs/SECURITY.md` and `CLAUDE.md`.
1. Turn `docs/SECURITY.md` into a numbered checklist. For each item, say:
   - which part of our app it applies to
   - whether it is already done (with the file reference), partly done, or not done
   - the phase where it belongs if it is about something not built yet
2. Where it conflicts with the competition contract in `CLAUDE.md` (e.g. it asks for cookies but the contract requires Bearer tokens), **the contract wins**. List each such conflict and your proposed alternative.
3. Implement the items that apply to what already exists, with tests where possible.
4. Add the remaining items to the relevant future phase prompts' "Security" notes by appending them to `docs/SECURITY_TODO.md`, so they aren't forgotten.
5. Paste the real test output.

Commit: `chore(security): apply security guidelines to existing modules`

Stop: "✅ Security pass complete — ab push kar do".
