# Releasing

1. Bump `version` in `package.json` and commit.
2. Publish the package (optional — the plugin installs from GitHub too):

   ```sh
   npm publish --access public
   ```

   Note: `dsh plugin add <pkg>` resolves to the newest release **at least 24 hours old**.
   To try a fresh release immediately, name the version: `dsh plugin add <pkg>@x.y.z`.
3. Tag the release so the market shows a version: `git tag vX.Y.Z && git push --tags`.
4. The marketplace entry lives in `awesome-dsh-plugin/awesome-dsh-plugin` under
   `data/plugins/<owner>__<repo>.yml`; update it there when the listing changes.
