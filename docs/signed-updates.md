# Signed desktop updates

OpenAI-Codex_GitHub_REPO_Manager

## Scope

The offline preparation tool creates only `latest.json`. It never signs,
uploads, downloads, installs, or changes the six existing installers. It
requires the six canonical installer names plus one macOS application archive
and four matching Tauri `.sig` files. DEB, RPM, and DMG are not automatic
update targets. No key is generated or stored by this tool.

The source checkout must be at the exact approved release commit. The
committed `src-tauri/updater.pub` must contain the same nonempty Tauri
base64-encoded public key supplied to the tool. An empty key leaves updates
unconfigured. Existing releases can continue without this optional process.
Enabling signing, adding assets, and publishing require separate authorization.

## Key custody and release order

Tauri updater keys are free and separate from operating-system code-signing
certificates. The maintainer must generate and use the private key only in a
protected environment. Never put private keys or passwords in source code,
CI or PR inputs, conversations, or logs. Embed only the public key through
`src-tauri/updater.pub`. Make a secure offline backup and verify recovery in
the protected environment before enabling updates. Losing the key or its
password can prevent updates to installed copies, including after a machine
change. The first version containing the public key must be installed
manually. Subsequent compatible versions can use signed updates.

Publication requires separate authorization. The existing workflow does not
sign updates. For the same authorized stable GitHub Release, verify the
approved source commit, exact tag SHA, and all six existing installer digests
against the trusted build receipt. Confirm the release identity and version
again before adding only the matching signed macOS application archive, then
add `latest.json` last. Verify the uploaded bytes and tag again. On retry,
reuse only byte-identical assets and stop on any mismatch or duplicate.
Never overwrite assets or attach files to a different version. The four
`.sig` values are embedded in the manifest and need no separate upload.

## Trusted inputs

Use a clean, trusted build of the approved commit. After platform packaging
and any OS code signing, stage the six installers under the exact names
returned by `assetNames(version)` in the tool. Also stage
`Multimedia.Downloader_<version>_aarch64.app.tar.gz`, containing the macOS
application bundle. Prefer the archive produced by Tauri's v2 bundler. If
packaging manually on macOS, preserve the application bundle, symlinks, and
permissions, for example

```sh
tar -czf "$ASSETS/Multimedia.Downloader_${VERSION}_aarch64.app.tar.gz" \
  -C "$MACOS_BUNDLE_DIR" "Multimedia Downloader.app"
```

Validate the resulting archive on macOS before signing. Renaming or changing
an asset after signing invalidates the filename or content checks.

The trusted builder must produce an inventory before handing files to the
signer. Transfer the receipt through an authenticated, integrity-checked
channel tied to the approved build and commit. Do not regenerate it from
untrusted files after transfer. A receipt alone does not prove build
provenance. The following example runs in that trusted builder from the
checked-out source root, with `VERSION`, `COMMIT`, `ASSETS`, and
`INVENTORY` set to the approved values. The inventory path must be outside
the asset directory and must not already exist.

```sh
node --input-type=module - "$VERSION" "$COMMIT" "$ASSETS" "$INVENTORY" <<'NODE'
import { createHash } from 'node:crypto';
import { createReadStream, writeFileSync } from 'node:fs';
import path from 'node:path';
import { assetNames } from './.github/scripts/prepare-signed-updates.mjs';
const [version, source_commit, directory, output] = process.argv.slice(2);
if (!/^[0-9a-f]{40}$/.test(source_commit)) throw new Error('Invalid commit');
const names = assetNames(version);
const assets = {};
for (const name of [...names.installers, names.platforms['darwin-aarch64-app']]) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path.join(directory, name))) hash.update(chunk);
  assets[name] = hash.digest('hex');
}
writeFileSync(output, JSON.stringify({ schema: 1, version, source_commit, assets }, null, 2) + '\n',
  { flag: 'wx', mode: 0o644 });
NODE
```

## Signing and preparation

The trusted maintainer signs only the four final, canonically named files in
an approved signing environment. The locked Tauri CLI is 2.13.1. Its
`signer sign --app-version` records the version in the authenticated trusted
comment. The plugin's `requireSignedVersion` check must remain enabled.
Use the project's locked CLI and provide its signing credentials only in the
protected signing environment. Never pass private key material in command
arguments, commit it, or expose it to a PR or build job.

```sh
for name in \
  "Multimedia.Downloader_${VERSION}_x64_en-US.msi" \
  "Multimedia.Downloader_${VERSION}_x64-setup.exe" \
  "Multimedia.Downloader_${VERSION}_amd64.AppImage" \
  "Multimedia.Downloader_${VERSION}_aarch64.app.tar.gz"
do
  npm run tauri -- signer sign --app-version "$VERSION" "$ASSETS/$name" || exit 1
done
```

The CLI writes `<asset>.sig` beside each file. The public key must match the
one embedded in the approved application. Return only the signatures and
public key from the signer. The asset directory must contain exactly the
seven files and four signatures. Use an existing, non-linked output directory
and a new `latest.json` path.

```sh
node .github/scripts/prepare-signed-updates.mjs \
  --version "$VERSION" --source-root "$PWD" --source-commit "$COMMIT" \
  --inventory "$INVENTORY" --assets "$ASSETS" --pubkey "$PUBKEY" \
  --output "$OUT/latest.json"
```

Paths may be absolute or relative without `..` components. The tool rejects
links, unexpected files, missing or duplicate inventory fields, mismatched
source versions and commit, wrong digests, malformed signatures, unversioned
or wrong-version signatures, and existing output. The output contains fixed
same-repository, version-specific URLs and the original Tauri signatures.
The tool verifies Ed25519 signatures and the authenticated trusted comment
using Node's standard cryptographic APIs. It accepts only prehashed minisign
signatures. It never reads a private key.

Keep the staged files immutable after verification and recheck their digests
at upload time. The update manifest is not itself signed. The client must
enforce the signed version, allowed platform and exact URL, and verify the
artifact before installation. The build receipt is a separate provenance
control and must come from the trusted builder. A valid signature alone does
not establish which source commit produced an artifact.

## Offline checks

```sh
node --test .github/scripts/prepare-signed-updates.test.mjs
node --check .github/scripts/prepare-signed-updates.mjs
```

The tests use public Tauri test vectors and synthetic metadata. They do not
generate keys, sign files, access the network, or run a workflow. They cover
valid and invalid signatures, signed-version enforcement, source versions,
inventory validation, and path rejection. Real platform packaging,
installation, protected signing, and publication remain unverified until
separately authorized acceptance.

## References

- [Tauri updater](https://v2.tauri.app/plugin/updater/)
- [Locked CLI signing option](https://github.com/tauri-apps/tauri/blob/tauri-cli-v2.13.1/crates/tauri-cli/src/signer/sign.rs)
- [Tauri signing format](https://github.com/tauri-apps/tauri/blob/tauri-cli-v2.13.1/crates/tauri-cli/src/helpers/updater_signature.rs)
- [Minisign format](https://jedisct1.github.io/minisign/)

## Same-build macOS update archive

The authorized v4.4.0 tag push retains a separate short-lived
updater-macos-<run>-<attempt> artifact. It contains the arm64 application
archive and receipt, not an additional installer in release-stage. PR
verification, other tags, manual dispatch, and partial builds do not opt in.
The receipt records the source, run, attempt, check-run ID, archive digest, and app
tree digest. Match the check-run ID to the Actions job's `check_run_url`; it is
not the Actions job REST ID. Safe archive hard links are checked against the
original bundle's inode, permissions, and verified file content. The publisher logs the six verified installer digests and the
updater artifact identity. Retrieve only the artifact from that exact macOS
job and attempt, and verify its GitHub artifact digest and receipt before
signing. Check the tag and release identity again before any authorized
upload. Signing remains offline with the maintainer. No workflow receives
the updater private key.
