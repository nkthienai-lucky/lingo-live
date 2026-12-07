/* global console, process */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');

/**
 * Computes the monotonic Android `versionCode` / iOS `CFBundleVersion` from SemVer + pre-release:
 * `X * 1_000_000 + Y * 10_000 + Z * 100 + RC` where GA uses `RC = 99` (`Y, Z, RC < 100`).
 */
export function computeVersionCode({ major, minor, patch, rc }) {
  for (const [label, val] of [
    ['major', major],
    ['minor', minor],
    ['patch', patch],
    ['rc', rc],
  ]) {
    if (!Number.isInteger(val) || val < 0) {
      throw new RangeError(`Invalid ${label} version component: ${val}`);
    }
  }
  if (minor >= 100 || patch >= 100 || rc >= 100) {
    throw new RangeError(
      `SemVer components must satisfy minor < 100, patch < 100, rc < 100 (got ${major}.${minor}.${patch} rc=${rc})`,
    );
  }
  return major * 1_000_000 + minor * 10_000 + patch * 100 + rc;
}

/**
 * Parses a SemVer tag/string (`v1.0.0`, `v1.0.0-rc.1`, `v0.3.0-mobile.2`, `v0.3.0-desktop.1`, `0.3.0-m3`)
 * and derives `baseVersion`, `packageVersion`, and `versionCode`.
 */
export function parseSemverTag(rawInput) {
  const cleaned = String(rawInput ?? '')
    .trim()
    .replace(/^v/i, '');
  const match =
    /^(\d+)\.(\d+)\.(\d+)(?:-(?:rc|mobile|desktop)\.(\d+)|-m(\d+)|-([0-9A-Za-z.-]+))?$/i.exec(
      cleaned,
    );
  if (!match) {
    throw new Error(`Invalid SemVer tag: "${rawInput}"`);
  }

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);

  let rc = 99;
  if (match[4] !== undefined) {
    rc = Number(match[4]);
    if (rc >= 99) {
      throw new RangeError(`Pre-release number must be < 99 (reserved for GA): ${rc}`);
    }
  } else if (match[5] !== undefined) {
    rc = Number(match[5]);
    if (rc >= 99) {
      throw new RangeError(`Milestone pre-release number must be < 99: ${rc}`);
    }
  } else if (match[6] !== undefined) {
    throw new Error(
      `Unsupported pre-release format in "${rawInput}" (use -rc.N, -mobile.N, -desktop.N, -mN)`,
    );
  }

  const baseVersion = `${major}.${minor}.${patch}`;
  const versionCode = computeVersionCode({ major, minor, patch, rc });
  return {
    raw: rawInput,
    packageVersion: cleaned,
    baseVersion,
    major,
    minor,
    patch,
    rc,
    versionCode,
  };
}

function replaceOrThrow(text, pattern, replacer, label) {
  if (!pattern.test(text)) {
    throw new Error(`Expected version pattern not found in ${label}`);
  }
  return text.replace(pattern, replacer);
}

/**
 * Synchronizes `version` and numeric `versionCode` across `package.json`, Android Gradle,
 * iOS `Info.plist` + `project.pbxproj`, and Tauri `tauri.conf.json` + `Cargo.toml`.
 */
export function syncVersionsInWorkspace(rawVersion, rootDir = REPO_ROOT) {
  const parsed = parseSemverTag(rawVersion);
  const updatedFiles = [];

  const pkgPath = resolve(rootDir, 'package.json');
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    pkg.version = parsed.packageVersion;
    writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
    updatedFiles.push('package.json');
  }

  const gradlePath = resolve(rootDir, 'android/app/build.gradle');
  if (existsSync(gradlePath)) {
    let gradle = readFileSync(gradlePath, 'utf8');
    gradle = replaceOrThrow(
      gradle,
      /(versionCode\s+)\d+/,
      `$1${parsed.versionCode}`,
      'android/app/build.gradle versionCode',
    );
    gradle = replaceOrThrow(
      gradle,
      /(versionName\s+)"[^"]+"/,
      `$1"${parsed.baseVersion}"`,
      'android/app/build.gradle versionName',
    );
    writeFileSync(gradlePath, gradle, 'utf8');
    updatedFiles.push('android/app/build.gradle');
  }

  const plistPath = resolve(rootDir, 'ios/App/App/Info.plist');
  if (existsSync(plistPath)) {
    let plist = readFileSync(plistPath, 'utf8');
    plist = replaceOrThrow(
      plist,
      /(<key>CFBundleShortVersionString<\/key>\s*<string>)[^<]+(<\/string>)/,
      `$1${parsed.baseVersion}$2`,
      'ios/App/App/Info.plist CFBundleShortVersionString',
    );
    plist = replaceOrThrow(
      plist,
      /(<key>CFBundleVersion<\/key>\s*<string>)[^<]+(<\/string>)/,
      `$1${parsed.versionCode}$2`,
      'ios/App/App/Info.plist CFBundleVersion',
    );
    writeFileSync(plistPath, plist, 'utf8');
    updatedFiles.push('ios/App/App/Info.plist');
  }

  const pbxPath = resolve(rootDir, 'ios/App/App.xcodeproj/project.pbxproj');
  if (existsSync(pbxPath)) {
    let pbx = readFileSync(pbxPath, 'utf8');
    pbx = pbx.replace(/(CURRENT_PROJECT_VERSION\s*=\s*)[^;]+(;)/g, `$1${parsed.versionCode}$2`);
    pbx = pbx.replace(/(MARKETING_VERSION\s*=\s*)[^;]+(;)/g, `$1${parsed.baseVersion}$2`);
    writeFileSync(pbxPath, pbx, 'utf8');
    updatedFiles.push('ios/App/App.xcodeproj/project.pbxproj');
  }

  const tauriConfPath = resolve(rootDir, 'src-tauri/tauri.conf.json');
  if (existsSync(tauriConfPath)) {
    const tauriConf = JSON.parse(readFileSync(tauriConfPath, 'utf8'));
    tauriConf.version = parsed.baseVersion;
    writeFileSync(tauriConfPath, `${JSON.stringify(tauriConf, null, 2)}\n`, 'utf8');
    updatedFiles.push('src-tauri/tauri.conf.json');
  }

  const cargoPath = resolve(rootDir, 'src-tauri/Cargo.toml');
  if (existsSync(cargoPath)) {
    let cargo = readFileSync(cargoPath, 'utf8');
    cargo = replaceOrThrow(
      cargo,
      /^(\[package\][\s\S]*?^version\s*=\s*)"[^"]+"/m,
      `$1"${parsed.baseVersion}"`,
      'src-tauri/Cargo.toml',
    );
    writeFileSync(cargoPath, cargo, 'utf8');
    updatedFiles.push('src-tauri/Cargo.toml');
  }

  return { ...parsed, updatedFiles };
}

const isCliEntry = process.argv[1] && resolve(process.argv[1]) === __filename;
if (isCliEntry) {
  const input = process.argv[2] || process.env.GITHUB_REF_NAME;
  if (!input) {
    console.error('Usage: node scripts/sync-version.mjs <version-or-tag>');
    process.exit(1);
  }
  const result = syncVersionsInWorkspace(input);
  console.log(
    `[sync-version] OK: ${result.packageVersion} (base=${result.baseVersion}, versionCode=${result.versionCode}) -> ${result.updatedFiles.join(', ')}`,
  );
}
