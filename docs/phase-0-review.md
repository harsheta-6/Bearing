# Evaluate Phase 0

Run setup and verification from the README, then run `python -m app` using the virtual environment.

1. Open `http://127.0.0.1:8000`: Bearing's foundations page should appear with the education-only statement.
2. Open `/health`: expect `status: ok`, project `Bearing` and phase `0`.
3. Open `/api/contracts`: expect 11 named contracts. Follow `event` and `inference_output` to inspect their schemas.
4. Open `/docs`: try the read-only endpoints. There are no record-writing or inference endpoints yet.
5. Review `docs/scope.md`, particularly the stack, gap trigger, maturity counting and abstention decisions.
6. Review `config/`: rules and prior points must be empty; the quality settings are explicitly engineering assumptions.
7. Review the synthetic-data spec and clinical-review register. No medical content has been represented as reviewed.
8. Run the test suite and `git diff --check`. Inspect the untracked files with `git status --short` because ordinary `git diff` does not show new files until staged.

Expected limitations at this checkpoint: no stored health data, CSV import, trained model, product UI or clinical guidance. Those belong to later phases.

## Verification recorded

On 2026-12-05, using Python 3.13 on Windows:

- 12 tests passed, including API routes, 11 exported contracts, inactive configuration and inference-output guardrails.
- The running Uvicorn server returned `Bearing`, `ok`, phase `0` and 11 contract links; the event schema endpoint returned `Event`.
- `pip check` reported no broken requirements.
- Repository text files passed the whitespace check. `git diff --check` also passed; all new project files remain untracked and unstaged for owner review.
- One dependency deprecation warning comes from Starlette's test-client use of an AnyIO alias. It does not affect the test result or server startup.

If satisfied, stage only the files you reviewed, then create your own commit and push. No commit message or attribution is added automatically. Tell the assistant to continue with Phase 1 after your review.
