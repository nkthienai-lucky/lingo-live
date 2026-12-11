import type { D1DatabaseLike, D1PreparedStatementLike } from '../../functions/api/sync';
import type { SyncEntityType } from '../../src/core/storage/types';

export interface StoredSyncRow {
  entity_type: SyncEntityType;
  entity_id: string;
  payload_json: string;
  client_updated_at: number;
  server_updated_at: number;
  deleted_at: number | null;
}

export class InMemoryD1Mock implements D1DatabaseLike {
  readonly rows = new Map<string, StoredSyncRow>();

  async batch<T = Record<string, unknown>>(
    statements: D1PreparedStatementLike[],
  ): Promise<Array<{ success: boolean; meta?: { changes?: number }; results?: T[] }>> {
    const results: Array<{ success: boolean; meta?: { changes?: number }; results?: T[] }> = [];
    for (const stmt of statements) {
      const sql = (stmt as D1PreparedStatementLike & { __sql?: string }).__sql ?? '';
      if (sql.startsWith('SELECT')) {
        results.push(await stmt.all<T>());
      } else {
        results.push(await stmt.run<T>());
      }
    }
    return results;
  }

  prepare(query: string): D1PreparedStatementLike {
    const normalized = query.replace(/\s+/g, ' ').trim().toUpperCase();
    let boundValues: unknown[] = [];

    const stmt: D1PreparedStatementLike & { __sql?: string } = {
      __sql: normalized,
      bind: (...values: unknown[]) => {
        boundValues = values;
        return stmt;
      },
      first: async <T = Record<string, unknown>>() => {
        if (normalized.startsWith('SELECT MAX(SERVER_UPDATED_AT)')) {
          let maxTs: number | null = null;
          for (const row of this.rows.values()) {
            if (maxTs === null || row.server_updated_at > maxTs) {
              maxTs = row.server_updated_at;
            }
          }
          return { max_server_updated_at: maxTs } as T;
        }
        if (normalized.includes('WHERE ENTITY_TYPE = ?1 AND ENTITY_ID = ?2')) {
          const [entityType, entityId] = boundValues as [SyncEntityType, string];
          const found = this.rows.get(`${entityType}:${entityId}`);
          return (found ? { ...found } : null) as T | null;
        }
        return null;
      },
      run: async () => {
        if (normalized.startsWith('INSERT INTO SYNC_ITEMS')) {
          const [entityType, entityId, payloadJson, clientUpdatedAt, serverUpdatedAt, deletedAt] =
            boundValues as [SyncEntityType, string, string, number, number, number | null];
          const key = `${entityType}:${entityId}`;
          const existing = this.rows.get(key);
          const shouldWrite =
            !existing ||
            clientUpdatedAt > existing.client_updated_at ||
            (clientUpdatedAt === existing.client_updated_at &&
              deletedAt != null &&
              existing.deleted_at == null);
          if (!shouldWrite) {
            return { success: true, meta: { changes: 0 } };
          }
          this.rows.set(key, {
            entity_type: entityType,
            entity_id: entityId,
            payload_json: payloadJson,
            client_updated_at: clientUpdatedAt,
            server_updated_at: serverUpdatedAt,
            deleted_at: deletedAt ?? null,
          });
          return { success: true, meta: { changes: 1 } };
        }
        return { success: true, meta: { changes: 0 } };
      },
      all: async <T = Record<string, unknown>>() => {
        if (normalized.includes('WHERE ENTITY_TYPE = ?1 AND ENTITY_ID = ?2')) {
          const [entityType, entityId] = boundValues as [SyncEntityType, string];
          const found = this.rows.get(`${entityType}:${entityId}`);
          return {
            success: true,
            results: (found ? [{ ...found }] : []) as T[],
          };
        }

        const sorted = Array.from(this.rows.values()).sort((a, b) => {
          if (a.server_updated_at !== b.server_updated_at) {
            return a.server_updated_at - b.server_updated_at;
          }
          if (a.entity_type !== b.entity_type) {
            return a.entity_type < b.entity_type ? -1 : 1;
          }
          if (a.entity_id !== b.entity_id) {
            return a.entity_id < b.entity_id ? -1 : 1;
          }
          return 0;
        });

        if (normalized.includes('WHERE (SERVER_UPDATED_AT > ?1)')) {
          const [cursorTs, cursorType, cursorId, limit] = boundValues as [
            number,
            string,
            string,
            number,
          ];
          const filtered = sorted.filter(
            (row) =>
              row.server_updated_at > cursorTs ||
              (row.server_updated_at === cursorTs &&
                (row.entity_type > cursorType ||
                  (row.entity_type === cursorType && row.entity_id > cursorId))),
          );
          return {
            success: true,
            results: filtered.slice(0, limit).map((row) => ({ ...row })) as T[],
          };
        }

        const [limit] = boundValues as [number];
        return {
          success: true,
          results: sorted.slice(0, limit).map((row) => ({ ...row })) as T[],
        };
      },
    };
    return stmt;
  }
}
