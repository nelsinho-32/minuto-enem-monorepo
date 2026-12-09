import { describe, it, expect, vi } from "vitest";

vi.mock("expo-sqlite", () => ({
  openDatabaseAsync: vi.fn(),
}));

vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
}));

import {
  LOCAL_SQLITE_SCHEMA_VERSION,
  migrateLocalSqliteSchema,
  type SqliteMigrationDriver,
} from "../database/schema";

function createInMemorySqliteMock(options: {
  initialVersion: number;
  initialColumns: string[];
  failOnColumn?: string;
  failErrorMessage?: string;
}) {
  let userVersion = options.initialVersion;
  const columns = new Set(options.initialColumns);
  const executedSql: string[] = [];

  const driver: SqliteMigrationDriver = {
    async execAsync(source: string) {
      executedSql.push(source);
      const versionMatch = source.match(/PRAGMA\s+user_version\s*=\s*(\d+)/i);
      if (versionMatch) {
        userVersion = Number(versionMatch[1]);
        return;
      }
      const alterMatch = source.match(/ALTER TABLE\s+SyncQueue\s+ADD COLUMN\s+([a-zA-Z0-9_]+)/i);
      if (alterMatch) {
        const colName = alterMatch[1];
        if (options.failOnColumn && colName === options.failOnColumn) {
          throw new Error(options.failErrorMessage || "SQLITE_IOERR: disk I/O error");
        }
        if (columns.has(colName)) {
          throw new Error(`duplicate column name: ${colName}`);
        }
        columns.add(colName);
      }
    },
    async getFirstAsync<T>(source: string): Promise<T | null> {
      if (/PRAGMA\s+user_version/i.test(source)) {
        return { user_version: userVersion } as unknown as T;
      }
      return null;
    },
    async getAllAsync<T>(source: string): Promise<T[]> {
      if (/PRAGMA\s+table_info\('SyncQueue'\)/i.test(source)) {
        return Array.from(columns).map((name) => ({ name })) as unknown as T[];
      }
      return [];
    },
  };

  return {
    driver,
    getUserVersion: () => userVersion,
    getColumns: () => Array.from(columns),
    getExecutedSql: () => executedSql,
  };
}

describe("P1-6: Migração segura do SQLite local (SyncQueue)", () => {
  it("aplica todas as colunas em banco novo (v0) e atualiza user_version somente ao final", async () => {
    const db = createInMemorySqliteMock({
      initialVersion: 0,
      initialColumns: ["id", "mutationType", "payload", "status", "createdAt"],
    });

    const res = await migrateLocalSqliteSchema(db.driver);

    expect(res.previousVersion).toBe(0);
    expect(res.currentVersion).toBe(LOCAL_SQLITE_SCHEMA_VERSION);
    expect(res.addedColumns).toEqual(["attempts", "nextRetryAt", "lastError", "clientVersion"]);
    expect(db.getUserVersion()).toBe(LOCAL_SQLITE_SCHEMA_VERSION);
    expect(db.getColumns()).toEqual(
      expect.arrayContaining(["attempts", "nextRetryAt", "lastError", "clientVersion"])
    );
  });

  it("é idempotente ao reexecutar e não duplica colunas já existentes", async () => {
    const db = createInMemorySqliteMock({
      initialVersion: 1,
      initialColumns: ["id", "mutationType", "payload", "status", "createdAt", "attempts", "lastError"],
    });

    const first = await migrateLocalSqliteSchema(db.driver);
    expect(first.addedColumns).toEqual(["nextRetryAt", "clientVersion"]);
    expect(db.getUserVersion()).toBe(LOCAL_SQLITE_SCHEMA_VERSION);

    const second = await migrateLocalSqliteSchema(db.driver);
    expect(second.addedColumns).toEqual([]);
    expect(db.getUserVersion()).toBe(LOCAL_SQLITE_SCHEMA_VERSION);
  });

  it("propaga erros inesperados sem atualizar PRAGMA user_version", async () => {
    const onError = vi.fn();
    const db = createInMemorySqliteMock({
      initialVersion: 1,
      initialColumns: ["id", "mutationType", "payload", "status", "createdAt"],
      failOnColumn: "lastError",
      failErrorMessage: "SQLITE_CORRUPT: database disk image is malformed",
    });

    await expect(
      migrateLocalSqliteSchema(db.driver, { onError })
    ).rejects.toThrow(/SQLITE_CORRUPT/);

    expect(onError).toHaveBeenCalledTimes(1);
    expect(db.getUserVersion()).toBe(1);
    expect(db.getExecutedSql().some((sql) => /PRAGMA\s+user_version\s*=/.test(sql))).toBe(false);
  });
});
