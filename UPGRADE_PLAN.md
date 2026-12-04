# Focra Comprehensive Upgrade Plan

## Overview
Full upgrade of Focra: reliability fixes, test infrastructure, CI improvements, repo hygiene, and 4 new features.

---

## Phase 1: Foundation — Reliability, Test Infra, CI (CRITICAL PATH)

### 1.1 Add Test Infrastructure
| Task | Files | Priority | Est. Hours |
|------|-------|----------|------------|
| Add Vitest + React Testing Library + jsdom | package.json, vitest.config.ts, src/test/setup.ts | high | 2 |
| Add Playwright for E2E | package.json, playwright.config.ts, tests/e2e/*.spec.ts | high | 3 |
| Unit tests: recorder logic (auto-zoom, bounds) | tests/unit/recorder.test.ts | high | 2 |
| Unit tests: editor store (zustand actions) | tests/unit/store.test.ts | high | 1.5 |
| Unit tests: export helpers (dimensions, clamping) | tests/unit/export-helpers.test.ts | high | 1.5 |
| Unit tests: captioning pipeline | tests/unit/captioning.test.ts | medium | 2 |
| Integration test: recording→editor flow | tests/integration/record-to-edit.test.ts | high | 2 |
| E2E: full record→edit→export smoke | tests/e2e/full-flow.spec.ts | high | 3 |

### 1.2 Reliability Fixes (Audit from Code Review)
| Task | Files | Priority | Est. Hours |
|------|-------|----------|------------|
| Fix mouse tracking cleanup on errors | src/main/ipc-handlers.ts, src/renderer/pages/RecordPage.tsx | high | 2 |
| Fix audio context/resource leaks | src/renderer/pages/RecordPage.tsx | high | 1.5 |
| Fix MediaRecorder error handling + recovery | src/renderer/pages/RecordPage.tsx | high | 2 |
| Fix export decoder/encoder cleanup on abort | src/renderer/components/editor/ExportDialog.tsx | high | 2 |
| Add AbortSignal support to export rendering | src/renderer/components/editor/ExportDialog.tsx | high | 1.5 |
| Fix captioning worker termination on unmount | src/renderer/lib/captioning/transcribe.ts | high | 1 |
| Add memory pressure handling (large recordings) | src/renderer/components/editor/ExportDialog.tsx | medium | 2 |
| Validate all IPC inputs (schema validation) | src/main/ipc-handlers.ts, src/preload/index.ts | high | 2 |

### 1.3 CI/CD Pipeline
| Task | Files | Priority | Est. Hours |
|------|-------|----------|------------|
| Add PR workflow: lint + typecheck + test | .github/workflows/pr-checks.yml | high | 1.5 |
| Add dependabot config | .github/dependabot.yml | medium | 0.5 |
| Add security scanning (Strix/CodeQL) | .github/workflows/security.yml | medium | 1 |
| Add auto-format on PR (prettier) | .github/workflows/format.yml, .prettierrc | low | 0.5 |
| Fix release workflow: verify artifacts before publish | .github/workflows/release.yml | medium | 1 |

---

## Phase 2: Repo Hygiene & Documentation

| Task | Files | Priority | Est. Hours |
|------|-------|----------|------------|
| Remove stray root files | update-export-dialog.js, update-record-page.js, update_export.js, diff.patch, diff_src.patch | high | 0.25 |
| Fix CONTRIBUTING.md fork URL (iamtatenda→focra-app) | CONTRIBUTING.md | high | 0.25 |
| Verify README accuracy vs code (MP4, features) | README.md | high | 1 |
| Add ARCHITECTURE.md for contributors | ARCHITECTURE.md | medium | 1.5 |
| Add SECURITY.md | SECURITY.md | medium | 0.5 |
| Update .gitignore for test artifacts | .gitignore | low | 0.25 |

---

## Phase 3: Features — Project Save/Load (Enables Persistent Workflow)

| Task | Files | Priority | Est. Hours |
|------|-------|----------|------------|
| Design .focra project file format (JSON) | src/renderer/types/project.ts (new) | high | 1 |
| Add project save IPC (main + preload) | src/main/ipc-handlers.ts, src/preload/index.ts | high | 1.5 |
| Add project load IPC (main + preload) | src/main/ipc-handlers.ts, src/preload/index.ts | high | 1.5 |
| Implement Save Project button in editor toolbar | src/renderer/pages/EditorPage.tsx | high | 1 |
| Implement Load Project dialog + file picker | src/renderer/pages/EditorPage.tsx, new component | high | 2 |
| Handle video blob serialization (store reference + copy to project dir) | src/renderer/store/useEditorStore.ts, new utils | high | 2 |
| Add recent projects menu on RecordPage | src/renderer/pages/RecordPage.tsx | medium | 1 |

---

## Phase 4: Features — Cursor Effects (High Visibility)

| Task | Files | Priority | Est. Hours |
|------|-------|----------|------------|
| Add cursor highlight circle (follows mouse) | src/renderer/lib/cursor/cursorHighlight.ts (new) | high | 1.5 |
| Add click ripple animation | src/renderer/lib/cursor/clickRipple.ts (new) | high | 1 |
| Integrate into PixiRenderer for export | src/renderer/lib/PixiRenderer.ts | high | 2 |
| Integrate into VideoPreview for live preview | src/renderer/components/editor/VideoPreview.tsx | high | 1 |
| Add settings toggles in RecordPage | src/renderer/pages/RecordPage.tsx | medium | 0.5 |
| Add settings in EditorPage (per-annotation override?) | src/renderer/components/editor/AnnotationTools.tsx | medium | 1 |

---

## Phase 5: Features — Custom Zoom Easing

| Task | Files | Priority | Est. Hours |
|------|-------|----------|------------|
| Extend ZoomKeyframe type: easing: string (cubic-bezier) | src/renderer/types/index.ts | high | 0.5 |
| Add easing presets (ease-in-out, ease-in, ease-out, linear, bounce, elastic, custom) | src/renderer/lib/easing/presets.ts (new) | high | 1 |
| Add custom cubic-bezier editor component | src/renderer/components/editor/EasingEditor.tsx (new) | high | 2 |
| Integrate into ZoomEditor panel | src/renderer/components/editor/ZoomEditor.tsx | high | 1 |
| Update export rendering to use custom easing | src/renderer/components/editor/ExportDialog.tsx (getSequentialZoomTransform) | high | 1.5 |
| Update auto-zoom generation to use selected easing | src/main/recorder.ts, src/renderer/pages/RecordPage.tsx | medium | 1 |

---

## Phase 6: Features — GIF Export

| Task | Files | Priority | Est. Hours |
|------|-------|----------|------------|
| Add 'gif' to ExportSettings.format type | src/renderer/types/index.ts | high | 0.25 |
| Add GIF format option to ExportDialog | src/renderer/components/editor/ExportDialog.tsx | high | 0.5 |
| Implement GIF encoder (gif.js or native Canvas encode) | src/renderer/lib/export/gifEncoder.ts (new) | high | 2 |
| Integrate GIF path in renderVideoWithEffects | src/renderer/components/editor/ExportDialog.tsx | high | 1.5 |
| Add GIF-specific settings (loop count, quality, max colors) | src/renderer/components/editor/ExportDialog.tsx | medium | 1 |

---

## Phase 7: Final Verification

| Task | Priority | Est. Hours |
|------|----------|------------|
| Run full test suite (vitest + playwright) | high | 1 |
| Manual smoke test: record→edit→export (WebM, MP4, GIF) | high | 1 |
| Manual test: project save/load roundtrip | high | 0.5 |
| Manual test: cursor effects visible in preview + export | high | 0.5 |
| Manual test: custom easing works in export | high | 0.5 |
| Verify CI passes on PR | high | 0.5 |

---

## Summary

| Phase | Total Hours |
|-------|-------------|
| 1: Foundation | ~20 |
| 2: Repo Hygiene | ~3.75 |
| 3: Project Save/Load | ~9 |
| 4: Cursor Effects | ~7 |
| 5: Custom Easing | ~7 |
| 6: GIF Export | ~5.25 |
| 7: Verification | ~4 |
| **Total** | **~56 hours** |

**Critical Path**: Phase 1 → Phase 3 → Phase 4 → Phase 7
(Foundation must work before features; project save/load enables testing persistence; cursor effects are highest-impact visible feature)

---

## File Tree After Changes (New Files Marked ⭐)

```
src/
├── main/
│   ├── index.ts
│   ├── ipc-handlers.ts          ← reliability + save/load IPC
│   └── recorder.ts              ← custom easing support
├── preload/
│   └── index.ts                 ← save/load API
├── renderer/
│   ├── App.tsx
│   ├── pages/
│   │   ├── RecordPage.tsx       ← cursor settings, recent projects
│   │   └── EditorPage.tsx       ← save/load buttons, load dialog
│   ├── components/
│   │   ├── recording/
│   │   └── editor/
│   │       ├── AnnotationTools.tsx
│   │       ├── BackgroundPanel.tsx
│   │       ├── CaptionsPanel.tsx
│   │       ├── EasingEditor.tsx ⭐
│   │       ├── ExportDialog.tsx ← GIF + custom easing + abort
│   │       ├── Timeline.tsx
│   │       ├── VideoPreview.tsx ← cursor effects preview
│   │       └── ZoomEditor.tsx   ← easing selector
│   ├── store/
│   │   └── useEditorStore.ts    ← project serialization
│   ├── lib/
│   │   ├── PixiRenderer.ts      ← cursor effects rendering
│   │   ├── StreamingVideoDecoder.ts
│   │   ├── captioning/
│   │   ├── cursor/              ⭐
│   │   │   ├── cursorHighlight.ts
│   │   │   └── clickRipple.ts
│   │   ├── easing/              ⭐
│   │   │   └── presets.ts
│   │   └── export/              ⭐
│   │       └── gifEncoder.ts
│   ├── types/
│   │   ├── index.ts             ← extended types
│   │   └── project.ts ⭐         ← .focra format
│   └── test/
│       └── setup.ts ⭐
tests/
├── unit/                        ⭐
├── integration/                 ⭐
└── e2e/                         ⭐
.github/
├── workflows/
│   ├── pr-checks.yml ⭐
│   ├── security.yml ⭐
│   ├── format.yml ⭐
│   └── release.yml (updated)
└── dependabot.yml ⭐
```

---