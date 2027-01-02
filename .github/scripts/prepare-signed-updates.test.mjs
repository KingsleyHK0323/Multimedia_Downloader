// OpenAI-Codex_GitHub_REPO_Manager: offline tests using public Tauri test vectors.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  assetNames, createManifest, parseInventory, parsePublicKey, prepare, validVersion,
  validateSourceVersions, verifySignature, writeNewManifest,
} from './prepare-signed-updates.mjs';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { validateAssets } from './verify-release-assets.mjs';

// Public test vectors from tauri-apps/plugins-workspace, updater offline_tests.
// These are never used as a project key or to sign anything.
const publicText = 'untrusted comment: minisign public key: A49EF4746FA6E6D7\n' +
  'RWTX5qZvdPSepDGWg2bz8n6ArQnBMwgQK1geVosorcbLzcunD+KJ+cYe';
const signatureText = 'untrusted comment: signature from tauri secret key\n' +
  'RUTX5qZvdPSepPF2zsjvP/L/TQtBLRnWRvaq+4omK1UEugtQp/USrGiI1v762sDy3id3aor7bRC9ETyeot6lMHHrWoZ5hjUM1Qc=\n' +
  'trusted comment: timestamp:1791649051\tfile:payload\tversion:2.0.0\n' +
  'DDq2CLOEl5cQmC2eJRHlnZPVViOZsu1CjpPKQoei4A/XBfkDqGO0B+QMrcrHgEQ5qV3mne75tdFWhJpqUXh9AA==';
const oldPublic = 'untrusted comment: minisign public key E7620F1842B4E81F\n' +
  'RWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3';
const oldSignature = 'untrusted comment: signature from tauri secret key\n' +
  'RUQf6LRCGA9i559r3g7V1qNyJDApGip8MfqcadIgT9CuhV3EMhHoN1mGTkUidF/z7SrlQgXdy8ofjb7bNJJylDOocrCo8KLzZwo=\n' +
  'trusted comment: timestamp:1633700835\tfile:test\tprehashed\n' +
  'wLMDjy9FLAuxZ3q4NlEvkgtyhrr0gtTu6KC4KBJdITbbOeAi1zBIYo0v4iTgt8jJpIidRJnp94ABQkJAgAooBQ==';
const encode = text => Buffer.from(text, 'utf8').toString('base64');
const digest = text => createHash('blake2b512').update(text).digest();
const key = parsePublicKey(encode(publicText));

test('verifies the public versioned Tauri vector and both signatures', () => {
  assert.equal(verifySignature(encode(signatureText), key, digest('test'), 'payload', '2.0.0'),
    encode(signatureText));
});

test('rejects wrong payload, filename, version, key, and altered trusted comment', () => {
  const check = (signature, publicKey, hash, file, version) =>
    verifySignature(encode(signature), publicKey, hash, file, version);
  assert.throws(() => check(signatureText, key, digest('other'), 'payload', '2.0.0'));
  assert.throws(() => check(signatureText, key, digest('test'), 'other', '2.0.0'));
  assert.throws(() => check(signatureText, key, digest('test'), 'payload', '2.0.1'));
  assert.throws(() => check(signatureText, parsePublicKey(encode(oldPublic)), digest('test'), 'payload', '2.0.0'));
  assert.throws(() => check(signatureText.replace('version:2.0.0', 'version:2.0.1'),
    key, digest('test'), 'payload', '2.0.1'));
});

test('rejects a valid older signature without a signed version', () => {
  assert.throws(() => verifySignature(encode(oldSignature), parsePublicKey(encode(oldPublic)),
    digest('test'), 'test', '2.0.0'), /Signed filename or version mismatch/);
});

test('rejects malformed encodings and signature packets', () => {
  assert.throws(() => parsePublicKey('not a public key'));
  assert.throws(() => verifySignature('!!!!', key, digest('test'), 'payload', '2.0.0'));
  assert.throws(() => verifySignature(encode(signatureText.replace('RUTX', 'AAAA')),
    key, digest('test'), 'payload', '2.0.0'));
});

test('allows only canonical versions and the exact platform inventory', () => {
  assert.equal(validVersion('4.3.31'), true);
  for (const version of ['v4.3.31', '04.3.31', '4.3', '4.3.31-beta', '../4.3.31', '9007199254740992.0.0']) {
    assert.equal(validVersion(version), false);
  }
  const { installers, platforms } = assetNames('4.3.31');
  assert.equal(installers.length, 6);
  assert.deepEqual(Object.keys(platforms), [
    'windows-x86_64-msi', 'windows-x86_64-nsis', 'linux-x86_64-appimage', 'darwin-aarch64-app',
  ]);
  assert.equal(platforms['darwin-aarch64-app'], 'Multimedia.Downloader_4.3.31_aarch64.app.tar.gz');
});

test('checks all source versions', () => {
  const pkg = '{"version":"2.0.0"}';
  const cargo = '[package]\nname = "app"\nversion = "2.0.0"\n[dependencies]\nother = "1"\n';
  assert.doesNotThrow(() => validateSourceVersions('2.0.0', pkg, pkg, cargo));
  assert.throws(() => validateSourceVersions('2.0.1', pkg, pkg, cargo));
  assert.throws(() => validateSourceVersions('2.0.0', pkg, '{"version":"2.0.1"}', cargo));
  assert.throws(() => validateSourceVersions('2.0.0', pkg, pkg, cargo.replace('2.0.0', '2.0.1')));
});

test('rejects duplicate, missing, extra, malformed, and wrong-source inventory fields', () => {
  const version = '2.0.0';
  const commit = 'a'.repeat(40);
  const names = assetNames(version);
  const expected = [...names.installers, names.platforms['darwin-aarch64-app']];
  const receipt = {
    schema: 1, version, source_commit: commit,
    assets: Object.fromEntries(expected.map(name => [name, 'b'.repeat(64)])),
  };
  const canonical = value => JSON.stringify(value, null, 2) + '\n';
  assert.doesNotThrow(() => parseInventory(canonical(receipt), version, commit, expected));
  assert.throws(() => parseInventory(canonical(receipt), version, 'c'.repeat(40), expected));
  assert.throws(() => parseInventory(canonical({ ...receipt, extra: 1 }), version, commit, expected));
  assert.throws(() => parseInventory(canonical(receipt).replace('"schema": 1', '"schema": 1, "schema": 1'),
    version, commit, expected));
  const missing = { ...receipt.assets };
  delete missing[expected[0]];
  assert.throws(() => parseInventory(canonical({ ...receipt, assets: missing }), version, commit, expected));
  assert.throws(() => parseInventory(canonical({ ...receipt, assets: { ...receipt.assets, [expected[0]]: 'invalid' } }),
    version, commit, expected));
});

test('rejects invalid source identity and traversal before any output', () => {
  assert.throws(() => prepare({ version: '2.0.0', sourceCommit: 'bad' }), /Invalid source identity/);
  assert.throws(() => prepare({ version: '2.0.0', sourceCommit: 'a'.repeat(40), sourceRoot: '../outside' }),
    /Invalid path/);
});

test('creates the complete manifest from simulated verified records', () => {
  const version = '4.3.31';
  const names = assetNames(version).platforms;
  // These are synthetic records, not cryptographic signatures or keys.
  const signature = encode('untrusted comment: synthetic\npacket\ntrusted comment: synthetic\nglobal');
  const records = Object.fromEntries(Object.entries(names).map(([target, filename]) =>
    [target, { filename, signedVersion: version, signature }]));
  const manifest = createManifest(version, records);
  assert.equal(manifest.version, version);
  assert.deepEqual(Object.keys(manifest.platforms), Object.keys(names));
  for (const [target, filename] of Object.entries(names)) {
    assert.deepEqual(manifest.platforms[target], {
      url: 'https://github.com/KingsleyHK0323/Multimedia_Downloader/releases/download/v4.3.31/' + filename,
      signature,
    });
  }
  const target = 'windows-x86_64-msi';
  const changed = patch => ({ ...records, [target]: { ...records[target], ...patch } });
  assert.throws(() => createManifest(version, changed({ signature: '' })), /Missing signature/);
  assert.throws(() => createManifest(version, changed({ filename: 'other.msi' })), /filename or version/);
  assert.throws(() => createManifest(version, changed({ signedVersion: '4.3.30' })), /filename or version/);
  const missing = { ...records };
  delete missing[target];
  assert.throws(() => createManifest(version, missing), /verified platform/);
});

test('does not overwrite an existing file', () => {
  const existing = fileURLToPath(import.meta.url);
  const before = readFileSync(existing);
  assert.throws(() => writeNewManifest(existing, 'synthetic'), { code: 'EEXIST' });
  assert.deepEqual(readFileSync(existing), before);
});

test('release inventory allows update attachments but requires exactly six installers', () => {
  const version = '4.3.31';
  const names = assetNames(version);
  const installers = names.installers.map(name => ({ name, size: 1 }));
  const extra = [
    { name: names.platforms['darwin-aarch64-app'], size: 1 },
    { name: 'latest.json', size: 1 },
  ];
  assert.doesNotThrow(() => validateAssets('v' + version, { assets: [...installers, ...extra] }));
  assert.throws(() => validateAssets('v' + version, { assets: [...installers.slice(1), ...extra] }));
  assert.throws(() => validateAssets('v' + version, {
    assets: [...installers, ...extra, { name: 'other_1.0.0_amd64.deb', size: 1 }],
  }));
  assert.throws(() => validateAssets('v' + version, {
    assets: [...installers.slice(1), installers[1], ...extra],
  }));
});

test('uses fixed release URLs for all four update targets', () => {
  const version = '4.3.31';
  const filenames = {
    'windows-x86_64-msi': 'Multimedia.Downloader_4.3.31_x64_en-US.msi',
    'windows-x86_64-nsis': 'Multimedia.Downloader_4.3.31_x64-setup.exe',
    'linux-x86_64-appimage': 'Multimedia.Downloader_4.3.31_amd64.AppImage',
    'darwin-aarch64-app': 'Multimedia.Downloader_4.3.31_aarch64.app.tar.gz',
  };
  const signature = encode('untrusted comment: synthetic\npacket\ntrusted comment: synthetic\nglobal');
  const records = Object.fromEntries(Object.entries(filenames).map(([target, filename]) =>
    [target, { filename, signedVersion: version, signature }]));
  const manifest = createManifest(version, records);
  assert.deepEqual(Object.keys(manifest.platforms), Object.keys(filenames));
  for (const [target, filename] of Object.entries(filenames)) {
    assert.equal(manifest.platforms[target].url,
      'https://github.com/KingsleyHK0323/Multimedia_Downloader/releases/download/v4.3.31/' + filename);
  }
});
