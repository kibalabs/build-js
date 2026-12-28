# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/) with some additions:
- For all changes include one of [PATCH | MINOR | MAJOR] with the scope of the change being made.

## [Unreleased]

### Added

### Changed
- [PATCH] Changed type-check and type declaration generation to use typescript 7.1's js api (`typescript/sync`) instead of running `tsc` with a generated tsconfig and parsing its output

### Removed

## [0.15.2] - 2026-12-10

### Added
- [MINOR] Added `scripts/typing/tsconfig.base.json` with the compiler options used by `type-check`, type declarations and type-aware lint rules. Projects extend it in their `tsconfig.json` (`"extends": "@kibalabs/build/scripts/typing/tsconfig.base.json"`) so editors use the same settings
- [MINOR] Added the `typescript/no-misused-promises` lint rule (a promise-returning function passed where a void-returning callback is expected, e.g. `onClicked={asyncFunction}`)

### Changed
- [MINOR] Changed type-check to enable `noUncheckedIndexedAccess` (indexing an array or record gives `T | undefined`)

### Removed

## [0.15.1] - 2026-12-10

### Added
- [MINOR] Added lint rules that catch bugs and have no hits in our repos: `oxc/bad-comparison-sequence`, `oxc/const-comparisons`, `oxc/double-comparisons`, `oxc/missing-throw`, `oxc/uninvoked-array-callback`, `oxc/bad-min-max-func`, `oxc/number-arg-out-of-range`, `oxc/erasing-op`, `oxc/only-used-in-recursion`, `promise/no-callback-in-promise`, `promise/valid-params`, `promise/no-new-statics`, `promise/no-multiple-resolved`, `unicorn/no-await-in-promise-methods`, `unicorn/no-single-promise-in-promise-methods`, `unicorn/no-invalid-remove-event-listener`, `unicorn/no-invalid-fetch-options`, `unicorn/no-thenable`, `unicorn/no-unnecessary-await`, `unicorn/no-useless-spread`, `unicorn/no-useless-length-check`, `typescript/no-for-in-array`, `typescript/no-implied-eval`, `typescript/no-meaningless-void-operator`, `typescript/require-array-sort-compare`, `typescript/no-unsafe-unary-minus`, `typescript/switch-exhaustiveness-check`, `typescript/only-throw-error`, `jsx-a11y/anchor-is-valid`, `jsx-a11y/no-aria-hidden-on-focusable`, `preserve-caught-error`, `no-unmodified-loop-condition`, `no-unreachable-loop` and `no-unassigned-vars`
- [MINOR] Added lint rules that find a few problems in our repos, to fix when updating: `no-useless-assignment` (a value that's overwritten before it's read), `react/void-use-memo` (a `useMemo` whose result isn't used), `typescript/await-thenable` (awaiting something that isn't a promise), `typescript/no-duplicate-type-constituents` (e.g. `'h1' | 'h1'`), `typescript/no-misused-spread` (spreading a class instance loses its prototype) and `unicorn/no-empty-file`

### Changed
- [MINOR] Changed linting to also lint `.mts` and `.cts` files, and to treat `*.stories.ts` like the other stories files
- [MINOR] Changed Stylelint to allow consecutive fallbacks with different values (e.g. `height: 100vh; height: 100dvh`) and the `@while` and `@debug` SCSS at-rules
- [PATCH] Fixed `lint` leaving its `.oxlintrc.<pid>.json` and `tsconfig.json` in the project when interrupted (e.g. ctrl-c)
- [PATCH] Fixed the README's Node version, the description of `KRT_` variables (read at build time) and how type declarations are named with `entries`

### Removed
- [MINOR] Removed the `analyzeBundle`, `polyfill`, `polyfillTargets` and `shouldAliasModules` options from app and server builds, nothing used them
- [MINOR] Removed the unused `scripts/module/build.js`, `scripts/common/platformUtil.js` and `isExternalPackageRequest`
- [MINOR] Removed the leftover `myCustomGlobal` global and `es2018` env from the lint config
- [MINOR] Removed the `glob` and `chalk` dependencies (replaced by node's `fs.globSync` and `util.styleText`), which also removes the only `npm audit` advisory

## [0.15.0] - 2026-12-10

### Added
- [MINOR] Added `entries` to module builds for packages with several entries (e.g. subpath exports), e.g. `{ index: './src/index.ts', 'web3/index': './src/web3/index.ts' }` builds `dist/index.js` and `dist/web3/index.js` with the code they share in `dist/chunks/`. Each entry gets a css file with all the styles it uses, apart from the ones already in `dist/index.css` (so `dist/web3/index.css` is used on top of it)
- [MAJOR] Added type-aware linting (oxlint `--type-aware` with `oxlint-tsgolint`) and the `typescript/no-floating-promises` rule: a promise must be awaited, handled with `.catch`/`.then(_, onRejected)` or explicitly ignored with `void` (`no-void` now allows `void` as a statement for this). Type-aware rules use the project's nearest `tsconfig.json`; projects without one get the type-check compiler options for the duration of the lint
- [MAJOR] Added `import/no-cycle`, which reports modules that import each other (directly or through other modules). Type-only imports (`import type`) are ignored

### Changed
- [MINOR] Changed react-app-vite vendor chunks to only hold their own package's code: packages with at least 100KB of code get their own `vendor-<package>` chunk (plus `vendor-<package>-lazy` for the parts only lazily loaded code uses), smaller ones needed up front share `vendor-small` and smaller ones only used lazily stay with the code that uses them. Previously a vendor chunk also took the packages it imports, so lazily loaded packages could end up loaded up front and chunks changed whenever any of those packages did. Chunks are split with rolldown's `strictExecutionOrder` so code still runs in the same order
- [MINOR] Changed react-app-vite to put kibalabs packages in a chunk per entry (e.g. `vendor-kibalabs-core`, `vendor-kibalabs-core-web3`), so their releases don't change any third-party chunks
- [MINOR] Changed module builds to emit one css file per entry with the styles of everything it imports (statically or lazily) instead of one per chunk, so shared and lazily loaded chunks (e.g. with `multiEntry`) no longer get css files of their own that nothing loads
- [MINOR] Changed module builds to remove the output directory first, so files that are no longer built (e.g. chunks with old hashes) don't get published
- [MINOR] Updated @stylistic/eslint-plugin to v6, linting now uses its `list-style` rule (a multi-line list has each item on its own line, fixable with `--fix`) instead of `object-curly-newline`
- [MINOR] Updated type-check and declaration generation to typescript v7 (run through its `tsc`)
- [MINOR] Updated typescript to v6, type-check and declaration generation keep the v5 defaults for `types` and `noUncheckedSideEffectImports`
- [MINOR] Fixed build-module-rolldown and build-server ignoring output options, so production builds are now minified (and modules get source maps) as configured
- [PATCH] Fixed PACKAGE_NAME and PACKAGE_VERSION defines being dropped by Rolldown by moving them to transform.define
- [PATCH] Fixed build-module-rolldown failing on scss/css imports since Rolldown removed css bundling, the sass plugin now emits each chunk's styles as a css file (e.g. dist/index.css) as before
- [PATCH] Fixed app configs importing `MetaTag`/`Tag` from `@kibalabs/build/scripts/plugins/injectSeoPlugin.js` (moved to `scripts/react-app-vite/`)
- [MINOR] Updated type-check to use the automatic jsx runtime (`react-jsx`) to match the lint config and the builds, so `import React` is no longer needed just for jsx
- [MAJOR] Changed `lint` from ESLint to Oxlint, about 6× faster on our apps. Rules oxlint implements run natively. `@stylistic/eslint-plugin` (formatting, no line length limit as before, also covering the React JSX layout rules) runs through Oxlint's JS plugin support. The rules with no oxlint or `@stylistic` equivalent are implemented in `scripts/linting/rules/` with the same behaviour as the eslint rules with our options: `eslint-js/camelcase`, `eslint-js/consistent-return`, `import-js/order`, `import-js/no-extraneous-dependencies` and `react-js/no-unused-prop-types` (delete each one once oxlint has it natively). They're named `eslint-js/<rule>`, `import-js/<rule>` and `react-js/<rule>` because oxlint reserves the plain names, so `eslint-disable` comments for them need the new name (e.g. `// eslint-disable-next-line react-js/no-unused-prop-types`); other `eslint-disable` comments keep working and unused ones are reported. Dropped rules that oxlint doesn't have and that are covered elsewhere or rarely matter: `no-restricted-syntax` (`guard-for-in`, `no-labels` and `no-with` still apply), `dot-notation`, `no-restricted-exports`, `no-undef-init`, `no-unreachable-loop`, `import/export`, `import/no-useless-path-segments`, `react/jsx-no-bind`, `react/no-invalid-html-attribute`, `react/no-deprecated` and `react/require-render-return`. `eslintConfigOverride` is replaced by `oxlintConfigOverride` (`{ rules, ignorePatterns, overrides }` in oxlint's format) and an error says so if a config modifier still sets it. Remaining differences from ESLint: `import/no-cycle` is off (ESLint never resolved TypeScript imports so it never reported a cycle), an unused `import React` is not reported in files with JSX, `react/function-component-definition` also checks components wrapped in `React.memo`, `typescript/no-duplicate-enum-values` reports on the first member with the value, and a few findings are reported on a different line. The `json` output file format is now a list of `{ filePath, line, column, rule, message, severity }` and other ESLint formatter names are no longer supported
- [PATCH] Fixed `lint --directory` with a relative path (e.g. `./src`) failing to find its generated oxlint config
- [PATCH] Fixed `build-react-app-static-vite` and `build-react-app-ssr-vite` failing without an `entryFilePath` in the config, they now default to `src/index.tsx` like `build-react-app-vite`
- [MAJOR] Changed `lint` and `type-check` to exit with 1 when they find errors and no `--output-file` is given (e.g. `make lint-check` locally), so scripts, hooks and agents can rely on the exit code. With `--output-file` (the `-ci` targets) they still exit 0, so CI can upload the annotations and decide from those
- [MAJOR] Changed type-check to target ES2023 (ES2020 rejected APIs we already ship, e.g. `.at()`, `replaceAll`, `toSorted`, `Object.hasOwn`) and to enable `noImplicitReturns`, `noFallthroughCasesInSwitch`, `allowUnreachableCode: false` and `isolatedModules`, and to stop including every `@types` package automatically (`types: []`, the typescript 6+ default)
- [MINOR] Changed `build-module-rolldown --start` to watch and rebuild the library on changes (it threw "Dev mode not supported yet" before)
- [MINOR] Changed `prefer-arrow-callback` to allow named functions, so `React.memo(function Name() {...})` (which `react/function-component-definition` requires) is no longer flagged
- [PATCH] Fixed type errors in library type declarations being ignored: build-module-rolldown now fails and prints them
- [PATCH] Fixed type-check leaving errors that have no file (e.g. tsconfig errors) out of the annotations, so CI passed them; they're now reported against `package.json`
- [PATCH] Fixed `lint --directory` not linting styles: Stylelint looked in `<directory>/src`
- [PATCH] Fixed `KRT_*` runtime config values being written into the page's inline script unescaped (a value containing `</script>` could end the script)
- [PATCH] Fixed SEO tags being inserted before `<meta charset>`, which pushed it past the first 1024 bytes where browsers look for it

### Removed
- [MAJOR] Removed all webpack and babel support
- [MAJOR] Removed eslint, typescript-eslint, `@eslint/js`, `eslint-plugin-import`, `eslint-plugin-react`, `eslint-plugin-jsx-a11y`, `eslint-plugin-react-hooks`, `eslint-plugin-unused-imports`, `globals` and typescript v6 (eslint is still installed as a peer dependency of `@stylistic/eslint-plugin`, but nothing runs it)
- [MINOR] Removed the unused `getNodeModuleSize`, `findModulePath`, `calculateFolderSize`, `getFileSize` and `getFileSizes` from `scripts/util.js`
- [MINOR] Removed the unused `rimraf` dependency

## [0.14.1] - 2026-01-29

### Added
- [MINOR] Small fix to externalize node dependencies

### Changed

### Removed

## [0.14.0] - 2026-01-29

### Added
- [MINOR] Added module-rolldown to build modules (including react components) with rolldown
- [MINOR] Added react-app-vite to build apps with vite
- [MAJOR] Converted package into an es-module
- [MINOR] Added react-app-ssr-vite to build SSR apps with vite
- [MINOR] Added react-app-static-vite to build SSR apps with vite
- [MAJOR] Update ssr and static rendering to work with react 19 (requires setting NODE_ENV externally)
- [MINOR] Update to use eslint 9

### Changed

### Removed

## [0.13.2] - 2024-08-29

### Changed
- [MINOR] Updated dependencies


## [0.13.1] - 2023-08-22

### Added
- [MINOR] Added support for async configModifiers

### Changed
- [MINOR] Updated dependencies

## [0.13.0] - 2022-11-15

### Changed
- [MINOR] Allow specifying port for build-react-app --start
- [MAJOR] revert to being a non-ESM module

## [0.12.0] - 2022-11-15

### Added
- [MINOR] Added bundle build time analysis to react building

### Changed
- [MAJOR] Updated package to be an [ESM module](https://gist.github.com/sindresorhus/a39789f98801d908bbc7ff3ecc99d99c)

## [0.11.0] - 2022-10-11

### NOTE(krishan711): v0.10.0 skipped due to npm error

### Changed
- [MAJOR] Updated kiba-publish to bump workspace versions correctly
- [MAJOR] Ignore public files for linting
- [MINOR] Added next-type param to kiba-publish for publishing preminor and premajor versions

## [0.9.0] - 2022-06-21

### Added
- [MAJOR] Added react-app-ssr

### Changed
- [MINOR] Added reading browserslist from package.json if provided

## [0.8.3] - 2022-04-05

### Added
- [MINOR] Added build-react-app-static for building statically rendered apps (for testing only atm!)

## [0.8.2] - 2021-12-26

### Changed
- [MINOR] Switch isomorphic-css-loader for MiniCssExtractPlugin

## [0.8.1] - 2021-11-21

### Changed
- [MINOR] Stop showing full screen error overlay for react-apps
- [MINOR] Split vendor chunks for react-apps
- [MINOR] Switch css-loader for isomorphic-css-loader

## [0.8.0] - 2021-10-11

### Changed
- [MINOR] Updated to webpack-dev-server 4
- [MINOR] Updated to use react-refresh instead of hot-loader

## [0.7.1] - 2021-07-14

### Added
- [MINOR] Added `InjectSeoPlugin`

### Changed
- [MINOR] Add all `KRT_` envvars to `CreateRuntimeConfigPlugin` for react-apps by default

## [0.7.0] - 2021-07-06

### Added
- [MAJOR] Added `--config-modifier` param to specify all config (including `webpackConfigModifier`)
- [MAJOR] Added ability to remove unused imports (breaks existing eslint-ignores)
- [MINOR] Added support for npm 7

### Changed
- [MAJOR] Upgraded to webpack@5
- [MINOR] Updated PR title format to `[Feature | Fix | Task]: <desc>`
- [MINOR] Updated react app to use title from `package.name`
- [MINOR] Updated dev server to use `devServer` config settings if provided

### Removed
- [MAJOR] Removed `--webpack-config-modifier` in favour of `--config-modifier`

## [0.6.4] - 2021-01-07

### Added
- [MINOR] Created consistent format for type-check and lint outputs

### Changed
- [MINOR] Filter out node_modules for type checking
- [MINOR] Support opening the browser on any OS
- [PATCH] Added more linting rules for jsx
- [PATCH] Change linting to allow nested ternary declarations
- [PATCH] Ignore all build and dist folders for linting and type-checking

## [0.6.3] - 2020-12-30

### Added
- [MINOR] Added `lint` command
- [MINOR] Added `type-check` command

### Changed
- [MINOR] Update module and component to replace process.env correctly

## [0.6.2] - 2020-12-25

### Changed
- [MINOR] Updated `publish` to support publishing to next

## [0.6.1] - 2020-12-24

### Changed
- [MINOR] All node_modules passed through babel to get get the polyfilling correct

## [0.7.0] - 2020-12-23

Initial commit - extract from everypage
