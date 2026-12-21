# Templates for when something goes wrong or you want a check

## A) Bug fix
```
Bug: <what I did> → <what happened> → <what I expected>.
Error/logs: <paste>
Reproduce it first with a failing test, then fix the root cause (not the symptom), run the full test suite, and explain the cause to me in simple Hinglish. Commit message in the format `fix(<area>): ...`. Then stop and tell me to push.
```

## B) Phase review (run after any phase if unsure)
```
Review Phase <N> against its prompt in prompts/ and against CLAUDE.md.
For each requirement, mark: done / partly done / missing, with the file reference.
Run the tests and paste the real output. Fix whatever is missing, then show me the diff summary.
Do not start new features.
```

## C) Explain like a walkthrough
```
I need to explain <file or function> in my walkthrough. Explain it line by line in simple Hinglish, then ask me 3 questions about it and check my answers.
```

## D) Out of time — cut scope safely
```
I have <N> hours left. Using PLAN.md §13 cut order, tell me what to drop and what must be finished, and make sure everything already deployed still passes the contract test.
```
