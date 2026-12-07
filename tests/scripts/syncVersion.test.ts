import { describe, expect, it } from 'vitest';

const nodeProcess = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } })
  .process;

const fsMod = nodeProcess?.getBuiltinModule?.('node:fs') as typeof import('node:fs');
const osMod = nodeProcess?.getBuiltinModule?.('node:os') as typeof import('node:os');
const pathMod = nodeProcess?.getBuiltinModule?.('node:path') as typeof import('node:path');
const urlMod = nodeProcess?.getBuiltinModule?.('node:url') as typeof import('node:url');

interface SyncVersionModule {
  computeVersionCode(parts: { major: number; minor: number; patch: number; rc: number }): number;
  parseSemverTag(rawInput: string): {
    packageVersion: string;
    baseVersion: string;
    major: number;
    minor: number;
    patch: number;
    rc: number;
    versionCode: number;
  };
  syncVersionsInWorkspace(
    rawVersion: string,
    rootDir?: string,
  ): {
    packageVersion: string;
    baseVersion: string;
    versionCode: number;
    updatedFiles: string[];
  };
}

async function loadSyncVersionModule(): Promise<SyncVersionModule> {
  const scriptUrl = urlMod.pathToFileURL(
    pathMod.resolve(process.cwd(), 'scripts/sync-version.mjs'),
  ).href;
  return (await import(/* @vite-ignore */ scriptUrl)) as SyncVersionModule;
}

describe('scripts/sync-version.mjs', () => {
  it('computes monotonic versionCode (rc.1 < rc.2 < GA 1000099) and enforces bounds < 100', async () => {
    const mod = await loadSyncVersionModule();

    const rc1 = mod.parseSemverTag('v1.0.0-rc.1');
    const rc2 = mod.parseSemverTag('v1.0.0-rc.2');
    const ga = mod.parseSemverTag('v1.0.0');
    const mobile = mod.parseSemverTag('0.3.0-mobile.2');
    const desktop = mod.parseSemverTag('v0.3.0-desktop.2');
    const m3 = mod.parseSemverTag('v0.3.0-m3');

    expect(rc1.versionCode).toBe(1_000_001);
    expect(rc2.versionCode).toBe(1_000_002);
    expect(ga.versionCode).toBe(1_000_099);
    expect(rc1.versionCode).toBeLessThan(rc2.versionCode);
    expect(rc2.versionCode).toBeLessThan(ga.versionCode);
    expect(mobile.versionCode).toBe(30_002);
    expect(desktop.versionCode).toBe(30_002);
    expect(m3.versionCode).toBe(30_003);
    expect(ga.baseVersion).toBe('1.0.0');

    expect(() => mod.parseSemverTag('v1.100.0')).toThrow(/minor < 100/i);
    expect(() => mod.parseSemverTag('v1.0.100')).toThrow(/patch < 100/i);
    expect(() => mod.parseSemverTag('v1.0.0-rc.99')).toThrow(/< 99/i);
  });

  it('synchronizes package.json, Android Gradle, iOS Info.plist + pbxproj, and Tauri configs cleanly', async () => {
    const mod = await loadSyncVersionModule();
    const tmpRoot = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'lingo-sync-ver-'));

    try {
      fsMod.mkdirSync(pathMod.join(tmpRoot, 'android/app'), { recursive: true });
      fsMod.mkdirSync(pathMod.join(tmpRoot, 'ios/App/App'), { recursive: true });
      fsMod.mkdirSync(pathMod.join(tmpRoot, 'ios/App/App.xcodeproj'), { recursive: true });
      fsMod.mkdirSync(pathMod.join(tmpRoot, 'src-tauri'), { recursive: true });

      fsMod.writeFileSync(
        pathMod.join(tmpRoot, 'package.json'),
        '{"name":"x","version":"0.1.0"}\n',
      );
      fsMod.writeFileSync(
        pathMod.join(tmpRoot, 'android/app/build.gradle'),
        'defaultConfig {\n  versionCode 1\n  versionName "0.1.0"\n}\n',
      );
      fsMod.writeFileSync(
        pathMod.join(tmpRoot, 'ios/App/App/Info.plist'),
        '<dict>\n<key>CFBundleShortVersionString</key>\n<string>0.1.0</string>\n<key>CFBundleVersion</key>\n<string>1</string>\n</dict>\n',
      );
      fsMod.writeFileSync(
        pathMod.join(tmpRoot, 'ios/App/App.xcodeproj/project.pbxproj'),
        'CURRENT_PROJECT_VERSION = 1;\nMARKETING_VERSION = 0.1.0;\n',
      );
      fsMod.writeFileSync(
        pathMod.join(tmpRoot, 'src-tauri/tauri.conf.json'),
        '{"productName":"LingoLive","version":"0.1.0"}\n',
      );
      fsMod.writeFileSync(
        pathMod.join(tmpRoot, 'src-tauri/Cargo.toml'),
        '[package]\nname = "lingo-live"\nversion = "0.1.0"\n',
      );

      const res = mod.syncVersionsInWorkspace('v1.2.3-rc.4', tmpRoot);
      expect(res.versionCode).toBe(1_020_304);
      expect(res.updatedFiles).toHaveLength(6);

      expect(
        JSON.parse(fsMod.readFileSync(pathMod.join(tmpRoot, 'package.json'), 'utf8')).version,
      ).toBe('1.2.3-rc.4');
      expect(
        fsMod.readFileSync(pathMod.join(tmpRoot, 'android/app/build.gradle'), 'utf8'),
      ).toContain('versionCode 1020304');
      expect(
        fsMod.readFileSync(pathMod.join(tmpRoot, 'android/app/build.gradle'), 'utf8'),
      ).toContain('versionName "1.2.3"');
      expect(fsMod.readFileSync(pathMod.join(tmpRoot, 'ios/App/App/Info.plist'), 'utf8')).toContain(
        '<string>1020304</string>',
      );
      expect(
        fsMod.readFileSync(pathMod.join(tmpRoot, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8'),
      ).toContain('CURRENT_PROJECT_VERSION = 1020304;');
      expect(
        JSON.parse(fsMod.readFileSync(pathMod.join(tmpRoot, 'src-tauri/tauri.conf.json'), 'utf8'))
          .version,
      ).toBe('1.2.3');
      expect(fsMod.readFileSync(pathMod.join(tmpRoot, 'src-tauri/Cargo.toml'), 'utf8')).toContain(
        'version = "1.2.3"',
      );
    } finally {
      fsMod.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
