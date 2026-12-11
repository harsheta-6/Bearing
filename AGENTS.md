# Bearing contributor notes

- Work on the phase the owner has authorized, then stop when it is ready for evaluation. The owner stages, commits and pushes; do not perform those Git actions.
- Before UI work, read `docs/design/implementation.md` and the canonical `docs/design/bearing-design-guideline.html`. This design system governs the whole app and future phases. Preserve its shared tokens and reusable components.
- Keep the page peach, use locally bundled Fraunces/Figtree, retain semantic stage colors and shapes, and show confidence honestly. Follow the documented accessibility and reduced-motion requirements.
- The design reference's clinical examples are illustrative. They do not enable clinical rules, establish medical thresholds or override the current backend review state.
- Keep invented examples separate from local records. Do not imply an upload changes a fixed example. Ordinary-profile stage estimates, plans and clinical alerts remain disabled pending qualified review.
- Browser storage may retain the active local profile UUID only. Do not persist health records, notes or import previews there. Keep local SQLite files and generated build outputs out of Git.
- The frontend uses React/TypeScript/Vite under `frontend/`; FastAPI serves its built assets. Preserve `/api`, `/docs` and `/health` independently of interface navigation.

Relevant checks from the repository root:

```powershell
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m pytest
git diff --check
```

Use an isolated database for interactive QA, for example `python -m app --database tmp/phase3-review.db --port 8001`. Record actual checks and limitations in the phase evaluation guide. Never manufacture clinical review or validation results.
