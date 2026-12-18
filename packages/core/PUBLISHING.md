# Core package release

Publishing is a separate, owner-authorized action. The registry currently does
not expose `@frouaix/vitrine`; a 404 does not establish scope ownership or
availability. Confirm both before publishing.

1. Choose the next version in `package.json`.
2. From the repository root, run `pnpm install --frozen-lockfile`,
   `pnpm build`, and `pnpm --filter @frouaix/vitrine test:packed`.
3. Pack with `pnpm --filter @frouaix/vitrine pack --pack-destination <directory>`.
   Inspect the tarball and confirm it contains `package.json`, `README.md`,
   `LICENSE.md`, JavaScript, and declarations.
4. With authorized npm access, publish from `packages/core` using
   `npm publish --access public`. No registry credentials belong in the repo.
5. Verify the exact release from a fresh consumer:
   `pnpm --filter @frouaix/vitrine test:packed -- @frouaix/vitrine@<version>`.
6. Record the package name, version, registry URL, and release tag or commit.

The GUI, tables, and texta workspace packages have separate publication work
and are not prerequisites for releasing core.
