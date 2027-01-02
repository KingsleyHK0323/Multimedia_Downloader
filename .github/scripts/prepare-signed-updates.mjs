// OpenAI-Codex_GitHub_REPO_Manager: prepare an offline, verified Tauri update manifest.
import { createHash, createPublicKey, verify } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const REPO = 'KingsleyHK0323/Multimedia_Downloader';
const MAX_ASSET = 4 * 1024 ** 3;
const SHA = /^[0-9a-f]{40}$/;
const DIGEST = /^[0-9a-f]{64}$/;
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');

function requireThat(condition, message) {
  if (!condition) throw new Error(message);
}

export function validVersion(version) {
  return typeof version === 'string' && version.length <= 50 &&
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version) &&
    version.split('.').every(part => Number.isSafeInteger(Number(part)));
}

export function assetNames(version) {
  requireThat(validVersion(version), 'Invalid version');
  const base = 'Multimedia.Downloader_';
  return {
    installers: [
      'Multimedia.Downloader-' + version + '-1.x86_64.rpm',
      base + version + '_amd64.AppImage',
      base + version + '_amd64.deb',
      base + version + '_aarch64.dmg',
      base + version + '_x64-setup.exe',
      base + version + '_x64_en-US.msi',
    ],
    platforms: {
      'windows-x86_64-msi': base + version + '_x64_en-US.msi',
      'windows-x86_64-nsis': base + version + '_x64-setup.exe',
      'linux-x86_64-appimage': base + version + '_amd64.AppImage',
      'darwin-aarch64-app': base + version + '_aarch64.app.tar.gz',
    },
  };
}

function exactKeys(object, keys, label) {
  requireThat(object && typeof object === 'object' && !Array.isArray(object) &&
    Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key)),
  'Unexpected ' + label + ' fields');
}

// Reject links in every path component, including Windows junctions.
function plainPath(input, directory) {
  requireThat(typeof input === 'string' && input.length > 0 &&
    !input.split(/[\\/]/).includes('..'), 'Invalid path');
  const absolute = path.resolve(input);
  const root = path.parse(absolute).root;
  let current = root;
  const parts = path.relative(root, absolute).split(path.sep).filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    current = path.join(current, parts[i]);
    const st = fs.lstatSync(current);
    requireThat(!st.isSymbolicLink() && (i === parts.length - 1 && !directory
      ? st.isFile() : st.isDirectory()), 'Non-regular path');
  }
  return absolute;
}

function openPlain(input) {
  const file = plainPath(input, false);
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    requireThat(fs.fstatSync(fd).isFile(), 'Non-regular file');
    return fd;
  } catch (error) {
    fs.closeSync(fd);
    throw error;
  }
}

function readSmall(input, limit) {
  const fd = openPlain(input);
  try {
    const st = fs.fstatSync(fd);
    requireThat(st.size > 0 && st.size <= limit, 'Invalid metadata size');
    const data = Buffer.alloc(st.size);
    let offset = 0;
    while (offset < data.length) {
      const count = fs.readSync(fd, data, offset, data.length - offset, null);
      requireThat(count > 0, 'Incomplete metadata');
      offset += count;
    }
    requireThat(fs.fstatSync(fd).size === st.size, 'Metadata changed');
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } finally {
    fs.closeSync(fd);
  }
}

function hashAsset(input) {
  const fd = openPlain(input);
  try {
    const before = fs.fstatSync(fd);
    requireThat(before.size > 0 && before.size <= MAX_ASSET, 'Invalid asset size');
    const sha = createHash('sha256');
    const blake = createHash('blake2b512');
    const chunk = Buffer.allocUnsafe(1024 * 1024);
    let total = 0;
    for (;;) {
      const count = fs.readSync(fd, chunk, 0, chunk.length, null);
      if (!count) break;
      total += count;
      requireThat(total <= before.size, 'Asset changed');
      sha.update(chunk.subarray(0, count));
      blake.update(chunk.subarray(0, count));
    }
    const after = fs.fstatSync(fd);
    requireThat(total === before.size && after.size === before.size &&
      after.mtimeMs === before.mtimeMs && after.ctimeMs === before.ctimeMs, 'Asset changed');
    return { sha256: sha.digest('hex'), blake: blake.digest() };
  } finally {
    fs.closeSync(fd);
  }
}

function decode64(value) {
  requireThat(typeof value === 'string' && value.length > 0 &&
    /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value),
  'Invalid base64');
  const decoded = Buffer.from(value, 'base64');
  requireThat(decoded.toString('base64') === value, 'Non-canonical base64');
  return decoded;
}

function tauriLines(encoded, count) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(decode64(encoded.trim()));
  const lines = text.replace(/\r?\n$/, '').split(/\r?\n/);
  requireThat(lines.length === count && lines[0].startsWith('untrusted comment: '),
    'Invalid Tauri signature format');
  return lines;
}

export function parsePublicKey(encoded) {
  const lines = tauriLines(encoded, 2);
  const packet = decode64(lines[1]);
  requireThat(packet.length === 42 && packet.subarray(0, 2).toString('ascii') === 'Ed',
    'Invalid Tauri public key');
  return {
    id: packet.subarray(2, 10),
    key: createPublicKey({
      key: Buffer.concat([SPKI_ED25519, packet.subarray(10)]),
      format: 'der', type: 'spki',
    }),
  };
}

// Minisign specifies the packet framing. Node supplies Ed25519 and BLAKE2b.
export function verifySignature(encoded, publicKey, blake, filename, version) {
  const lines = tauriLines(encoded, 4);
  const packet = decode64(lines[1]);
  const global = decode64(lines[3]);
  requireThat(packet.length === 74 && packet.subarray(0, 2).toString('ascii') === 'ED' &&
    packet.subarray(2, 10).equals(publicKey.id) && global.length === 64 &&
    blake.length === 64 && lines[2].startsWith('trusted comment: '), 'Invalid signature packet');
  const comment = lines[2].slice('trusted comment: '.length);
  const signature = packet.subarray(10);
  requireThat(verify(null, blake, publicKey.key, signature) &&
    verify(null, Buffer.concat([signature, Buffer.from(comment, 'utf8')]), publicKey.key, global),
  'Signature verification failed');
  const fields = /^timestamp:[0-9]+\tfile:([^\t\r\n]+)\tversion:([^\t\r\n]+)$/.exec(comment);
  requireThat(fields && fields[1] === filename && fields[2] === version,
    'Signed filename or version mismatch');
  return encoded.trim();
}

export function validateSourceVersions(version, packageText, tauriText, cargoText) {
  const packageVersion = JSON.parse(packageText).version;
  const tauriVersion = JSON.parse(tauriText).version;
  const sections = cargoText.split(/^\[([^\]\r\n]+)\]\s*$/m);
  const indexes = [];
  for (let i = 1; i < sections.length; i += 2) if (sections[i] === 'package') indexes.push(i);
  requireThat(indexes.length === 1, 'Invalid Cargo package section');
  const versions = [...sections[indexes[0] + 1].matchAll(/^version\s*=\s*"([^"]+)"\s*(?:#.*)?$/gm)];
  requireThat(validVersion(version) && packageVersion === version && tauriVersion === version &&
    versions.length === 1 && versions[0][1] === version, 'Source version mismatch');
}

export function parseInventory(text, version, sourceCommit, expected) {
  const inventory = JSON.parse(text);
  // A canonical representation also rejects duplicate JSON keys.
  requireThat(JSON.stringify(inventory, null, 2) + '\n' === text, 'Non-canonical inventory');
  exactKeys(inventory, ['schema', 'version', 'source_commit', 'assets'], 'inventory');
  requireThat(inventory.schema === 1 && inventory.version === version &&
    SHA.test(sourceCommit) && inventory.source_commit === sourceCommit, 'Inventory source mismatch');
  exactKeys(inventory.assets, expected, 'inventory asset');
  requireThat(expected.every(name => typeof inventory.assets[name] === 'string' &&
    DIGEST.test(inventory.assets[name])), 'Invalid inventory digest');
  return inventory;
}

// The caller must verify every signature before passing these records here.
export function createManifest(version, verified) {
  const targets = assetNames(version).platforms;
  exactKeys(verified, Object.keys(targets), 'verified platform');
  const platforms = {};
  for (const [target, name] of Object.entries(targets)) {
    const record = verified[target];
    exactKeys(record, ['filename', 'signedVersion', 'signature'], 'verified asset');
    requireThat(record.filename === name && record.signedVersion === version,
      'Verified filename or version mismatch');
    requireThat(typeof record.signature === 'string' && record.signature.length > 0,
      'Missing signature');
    tauriLines(record.signature, 4);
    platforms[target] = {
      url: 'https://github.com/' + REPO + '/releases/download/v' + version + '/' + name,
      signature: record.signature,
    };
  }
  return { version, platforms };
}

function git(root, args) {
  return execFileSync('git', ['-C', root, ...args], {
    encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  });
}

export function writeNewManifest(dest, body) {
  const fd = fs.openSync(dest, 'wx', 0o644);
  try {
    fs.writeFileSync(fd, body, 'utf8');
  } finally {
    fs.closeSync(fd);
  }
}

export function prepare(options) {
  const { version, sourceCommit, sourceRoot, inventory, assets, pubkey, output } = options;
  requireThat(validVersion(version) && SHA.test(sourceCommit), 'Invalid source identity');
  const root = plainPath(sourceRoot, true);
  requireThat(fs.realpathSync(git(root, ['rev-parse', '--show-toplevel']).trim()) === fs.realpathSync(root) &&
    git(root, ['rev-parse', '--verify', 'HEAD^{commit}']).trim() === sourceCommit,
  'Source checkout mismatch');
  validateSourceVersions(version,
    git(root, ['show', 'HEAD:package.json']),
    git(root, ['show', 'HEAD:src-tauri/tauri.conf.json']),
    git(root, ['show', 'HEAD:src-tauri/Cargo.toml']));
  const embedded = git(root, ['show', 'HEAD:src-tauri/updater.pub']).trim();
  const supplied = readSmall(pubkey, 4096).trim();
  requireThat(embedded.length > 0 && embedded === supplied, 'Public key differs from source');
  const publicKey = parsePublicKey(supplied);
  const names = assetNames(version);
  const all = [...names.installers, names.platforms['darwin-aarch64-app']];
  const receipt = parseInventory(readSmall(inventory, 65536), version, sourceCommit, all);
  const directory = plainPath(assets, true);
  const signed = Object.values(names.platforms);
  const expectedFiles = [...all, ...signed.map(name => name + '.sig')].sort();
  const actual = fs.readdirSync(directory).sort();
  requireThat(JSON.stringify(actual) === JSON.stringify(expectedFiles), 'Unexpected asset inventory');
  const hashes = new Map();
  for (const name of all) {
    const hash = hashAsset(path.join(directory, name));
    requireThat(hash.sha256 === receipt.assets[name], 'Asset digest mismatch');
    hashes.set(name, hash);
  }
  const verified = {};
  for (const [target, name] of Object.entries(names.platforms)) {
    const signature = verifySignature(readSmall(path.join(directory, name + '.sig'), 16384),
      publicKey, hashes.get(name).blake, name, version);
    verified[target] = { filename: name, signedVersion: version, signature };
  }
  requireThat(typeof output === 'string' && !output.split(/[\\/]/).includes('..') &&
    path.basename(output) === 'latest.json', 'Invalid output path');
  const dest = path.resolve(output);
  plainPath(path.dirname(dest), true);
  requireThat(path.dirname(dest) !== directory, 'Output must be outside the asset directory');
  const body = JSON.stringify(createManifest(version, verified), null, 2) + '\n';
  writeNewManifest(dest, body);
}

function argumentsFrom(argv) {
  const keys = ['version', 'source-root', 'source-commit', 'inventory', 'assets', 'pubkey', 'output'];
  const values = {};
  requireThat(argv.length === keys.length * 2, 'Expected all seven named options');
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i].slice(2);
    requireThat(argv[i].startsWith('--') && keys.includes(key) &&
      !Object.hasOwn(values, key) && argv[i + 1] && !argv[i + 1].startsWith('--'), 'Invalid options');
    values[key] = argv[i + 1];
  }
  return {
    version: values.version, sourceRoot: values['source-root'], sourceCommit: values['source-commit'],
    inventory: values.inventory, assets: values.assets, pubkey: values.pubkey, output: values.output,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    prepare(argumentsFrom(process.argv.slice(2)));
    console.log('Verified update manifest created.');
  } catch (error) {
    console.error('Signed update preparation failed:', error.message);
    process.exitCode = 1;
  }
}
