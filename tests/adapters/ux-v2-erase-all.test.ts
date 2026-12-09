import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import {
  CapacitorSqliteAdapter,
  type AudioFilesystemDriver,
  type SqliteDbDriver,
} from '../../src/adapters/capacitor/CapacitorSqliteAdapter';
import { IndexedDbAdapter } from '../../src/adapters/web/IndexedDbAdapter';
import type { SessionRecord, TurnAudioBlob } from '../../src/core/storage/types';

function makeSession(id: string): SessionRecord {
  return {
    id,
    createdAt: 1000,
    updatedAt: 1000,
    language: 'en',
    track: 'everyday',
    mode: 'roleplay',
    targetBand: 'B1',
    modelUsed: 'mock-live-model',
    scenarioId: 'sc-1',
    topicTitle: 'Erase me',
    activeSpeakingSec: 10,
    totalWordCount: 20,
    speedMetric: 120,
    speedUnit: 'wpm',
    fillerCount: 0,
    injectedMistakeIds: [],
    turns: [],
  };
}

function makeAudio(id: string, sessionId: string): TurnAudioBlob {
  return {
    id,
    sessionId,
    turnId: `${id}_t`,
    mimeType: 'audio/wav',
    sampleRate: 16000,
    sizeBytes: 64,
    durationSec: 1,
    blob: new Blob([new Uint8Array(64)], { type: 'audio/wav' }),
    createdAt: 1000,
  };
}

describe('UX v2 Settings: LocalDbAdapter.eraseAllData (Danger Zone)', () => {
  it('IndexedDbAdapter clears sessions, audio, mistakes, phrasebook, scenarios and settings but keeps the DB usable', async () => {
    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db.open();
    await db.saveSessionWithAudio(makeSession('s1'), [makeAudio('a1', 's1')]);
    await db.savePhrase({
      id: 'p1',
      language: 'en',
      phrase: 'x',
      meaningVi: 'y',
      targetBand: 'B1',
      createdAt: 1,
      updatedAt: 1,
    });
    const before = await db.getSettings();
    await db.saveSettings({ ...before, preferredLanguage: 'ja', updatedAt: 5_000 });

    await db.eraseAllData();

    expect(await db.listSessions()).toHaveLength(0);
    expect(await db.listPhrasebook()).toHaveLength(0);
    expect(await db.listMistakes()).toHaveLength(0);
    expect(await db.listCustomScenarios()).toHaveLength(0);
    expect(await db.getAudioBlob('a1')).toBeNull();
    expect((await db.getSettings()).preferredLanguage).toBe(before.preferredLanguage);

    await db.saveSessionWithAudio(makeSession('s2'), []);
    expect((await db.listSessions()).map((s) => s.id)).toEqual(['s2']);
    db.close();
  });

  it('CapacitorSqliteAdapter deletes every table row and every audio file', async () => {
    const statements: string[] = [];
    const deletedFiles: string[] = [];
    const sqliteDriver: SqliteDbDriver = {
      open: async () => undefined,
      execute: async () => undefined,
      run: async (statement) => {
        statements.push(statement.trim());
      },
      query: async <T extends Record<string, unknown>>() => [] as T[],
      close: async () => undefined,
    };
    const fsDriver: AudioFilesystemDriver = {
      ensureAudioDir: async () => undefined,
      writeBase64File: async () => undefined,
      readBase64File: async () => null,
      deleteFile: async (name: string) => {
        deletedFiles.push(name);
      },
      listFiles: async () => ['a.wav', 'b.wav'],
    };
    const adapter = new CapacitorSqliteAdapter({ sqliteDriver, fsDriver });

    await adapter.open();
    statements.length = 0;
    await adapter.eraseAllData();

    for (const table of [
      'settings',
      'sessions',
      'audio_blobs',
      'mistakes',
      'phrasebook',
      'custom_scenarios',
      'sync_meta',
    ]) {
      expect(statements).toContain(`DELETE FROM ${table}`);
    }
    expect(deletedFiles.sort()).toEqual(['a.wav', 'b.wav']);
  });
});
