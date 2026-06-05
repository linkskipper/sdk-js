# Releasing

`@linkskipper/sdk` (npm) and `linkskipper/sdk` (Packagist) are versioned in LOCKSTEP: the same
SemVer version ships for both whenever the API surface changes, so `sdk-js@X.Y.Z` and
`sdk-php@X.Y.Z` always expose the same features.

## Semantic Versioning
- MAJOR - a backward-incompatible API change.
- MINOR - backward-compatible new functionality.
- PATCH - backward-compatible bug fixes.

Pre-1.0 (`0.x`): the public API may still change in MINOR releases; cut `1.0.0` when it is stable.
Commit messages use Conventional Commits (`feat:` -> MINOR, `fix:` -> PATCH, `feat!:` /
`BREAKING CHANGE:` -> MAJOR) so the bump is unambiguous.

## Cutting release `X.Y.Z`
1. In BOTH repos move the `Unreleased` notes under a new `## [X.Y.Z] - <date>` heading in
   `CHANGELOG.md`.
2. JS only: `npm version X.Y.Z --no-git-tag-version` (updates `package.json`). PHP has no `version`
   field in `composer.json` - Packagist derives the version from the git tag.
3. Commit, then create an ANNOTATED tag in each repo with the SAME tag and push it:
   `git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z`
4. npm: the `release` workflow publishes on the `v*` tag (repo secret `NPM_TOKEN`) AND creates the
   GitHub Release from this version's `CHANGELOG.md` section. Manual fallback: `npm publish --access public`.
5. Packagist: auto-updates from the new tag via the GitHub webhook set up when the package was
   submitted. Nothing else to do.

Never move or reuse a published tag - cut a new PATCH instead.
