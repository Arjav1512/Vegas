# Engine test support

Test-only helpers (for example the seeded test RNG). Never exported from `@vegas/engine`
and never importable by production code: the package `exports` map hides this folder, and
ESLint rejects any `test-support` import outside test files (`tests/lint-rules.test.ts`,
`apps/server/test/test-support-isolation.test.ts`).
