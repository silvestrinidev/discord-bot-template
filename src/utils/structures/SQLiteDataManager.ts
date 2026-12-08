import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { type BotSettings, type GuildData } from "../../typings/index.js";
import { OperationManager } from "./OperationManager.js";

export const BOT_SETTINGS_DEFAULTS: BotSettings = {
    embedColor: "22C9FF",
    yesEmoji: "✅",
    noEmoji: "❌",
    altPrefix: ["{mention}"],
};

export class SQLiteDataManager<T extends Record<string, GuildData> = Record<string, GuildData>> {
    private readonly db: Database.Database;
    private readonly manager = new OperationManager();
    private _data: T | null = null;
    private _botSettings: BotSettings = { ...BOT_SETTINGS_DEFAULTS };

    public constructor(public readonly dbPath: string) {
        this.ensureDirectory();
        this.db = new Database(this.dbPath, {
            verbose: undefined,
        });

        this.db.pragma("journal_mode = WAL");
        this.db.pragma("foreign_keys = ON");

        this.initSchema();
        this.loadBotSettings();
        void this.load();
    }

    private ensureDirectory(): void {
        const dir = path.dirname(this.dbPath);
        if (!existsSync(dir)) {
            mkdirSync(dir, { recursive: true });
        }
    }

    private initSchema(): void {
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS guilds (
                guild_id TEXT PRIMARY KEY,
                locale TEXT,
                prefix TEXT DEFAULT ''
            )
        `);

        const tableInfo = this.db.prepare("PRAGMA table_info(guilds)").all() as Array<{
            name: string;
        }>;

        if (!tableInfo.some((col) => col.name === "prefix")) {
            this.db.exec(`
                ALTER TABLE guilds ADD COLUMN prefix TEXT DEFAULT '';
            `);
        }

        if (!tableInfo.some((col) => col.name === "locale")) {
            this.db.exec(`
                ALTER TABLE guilds ADD COLUMN locale TEXT;
            `);
        }

        this.db.exec(`
            CREATE TABLE IF NOT EXISTS bot_settings (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                embed_color TEXT,
                yes_emoji TEXT,
                no_emoji TEXT,
                alt_prefix TEXT
            )
        `);

        this.db.exec(`
            INSERT OR IGNORE INTO bot_settings (id) VALUES (1)
        `);
    }

    public get data(): T | null {
        return this._data;
    }

    public get botSettings(): BotSettings {
        return this._botSettings;
    }

    public async load(): Promise<T | null> {
        try {
            await this.manager.add(async () => {
                const guilds = this.db.prepare("SELECT * FROM guilds").all() as Array<{
                    guild_id: string;
                    locale: string | null;
                    prefix: string | null;
                }>;

                const data: Record<string, GuildData> = {};

                for (const guild of guilds) {
                    data[guild.guild_id] = {
                        locale: guild.locale ?? undefined,
                        prefix: guild.prefix ?? undefined,
                    };
                }

                this._data = data as T;
            });

            return this._data;
        } catch (error) {
            console.error("Failed to load data from SQLite:", error);
            return this.data;
        }
    }

    public async save(data: () => T): Promise<T | null> {
        await this.manager.add(async () => {
            const dat = data();

            const transaction = this.db.transaction(() => {
                for (const [guildId, guildData] of Object.entries(dat) as [string, GuildData][]) {
                    const guildStmt = this.db.prepare(`
                        INSERT INTO guilds (guild_id, locale, prefix)
                        VALUES (?, ?, ?)
                        ON CONFLICT(guild_id) DO UPDATE SET
                            locale = excluded.locale,
                            prefix = excluded.prefix
                    `);

                    guildStmt.run(guildId, guildData.locale ?? null, guildData.prefix ?? null);
                }
            });

            transaction();
        });

        return this.load() as Promise<T | null>;
    }

    public getAllGuildIds(): string[] {
        const stmt = this.db.prepare("SELECT guild_id FROM guilds");
        const rows = stmt.all() as { guild_id: string }[];
        return rows.map((row) => row.guild_id);
    }

    public getPrefix(guildId: string): string | null {
        const result = this.db
            .prepare("SELECT prefix FROM guilds WHERE guild_id = ?")
            .get(guildId) as { prefix: string | null } | undefined;
        return result?.prefix ?? null;
    }

    public async setPrefix(guildId: string, prefix: string | null): Promise<void> {
        await this.manager.add(async () => {
            const updateStmt = this.db.prepare(`
                UPDATE guilds SET prefix = ? WHERE guild_id = ?
            `);
            const changes = updateStmt.run(prefix, guildId).changes;

            if (changes === 0) {
                const insertStmt = this.db.prepare(`
                    INSERT INTO guilds (guild_id, locale, prefix)
                    VALUES (?, ?, ?)
                `);
                insertStmt.run(guildId, null, prefix);
            }

            if (!this._data) {
                this._data = {} as T;
            }
            const data = this._data as Record<string, GuildData>;
            if (!data[guildId]) {
                data[guildId] = {};
            }
            if (prefix === null) {
                delete data[guildId].prefix;
            } else {
                data[guildId].prefix = prefix;
            }
        });
    }

    public getLocale(guildId: string): string | null {
        const result = this.db
            .prepare("SELECT locale FROM guilds WHERE guild_id = ?")
            .get(guildId) as { locale: string | null } | undefined;
        return result?.locale ?? null;
    }

    public async setLocale(guildId: string, locale: string | null): Promise<void> {
        await this.manager.add(async () => {
            const updateStmt = this.db.prepare(`
                UPDATE guilds SET locale = ? WHERE guild_id = ?
            `);
            const changes = updateStmt.run(locale, guildId).changes;

            if (changes === 0) {
                const insertStmt = this.db.prepare(`
                    INSERT INTO guilds (guild_id, locale, prefix)
                    VALUES (?, ?, ?)
                `);
                insertStmt.run(guildId, locale, null);
            }

            if (!this._data) {
                this._data = {} as T;
            }
            const data = this._data as Record<string, GuildData>;
            if (!data[guildId]) {
                data[guildId] = {};
            }
            if (locale === null) {
                delete data[guildId].locale;
            } else {
                data[guildId].locale = locale;
            }
        });
    }

    public async deleteGuildData(guildId: string): Promise<void> {
        await this.manager.add(async () => {
            this.db.prepare("DELETE FROM guilds WHERE guild_id = ?").run(guildId);

            if (this._data) {
                const data = this._data as Record<string, GuildData>;
                delete data[guildId];
            }
        });
    }

    private loadBotSettings(): void {
        const row = this.db.prepare("SELECT * FROM bot_settings WHERE id = 1").get() as
            | {
                  embed_color: string | null;
                  yes_emoji: string | null;
                  no_emoji: string | null;
                  alt_prefix: string | null;
              }
            | undefined;

        if (!row) {
            this._botSettings = { ...BOT_SETTINGS_DEFAULTS };
            return;
        }

        this._botSettings = {
            embedColor: row.embed_color ?? BOT_SETTINGS_DEFAULTS.embedColor,
            yesEmoji: row.yes_emoji ?? BOT_SETTINGS_DEFAULTS.yesEmoji,
            noEmoji: row.no_emoji ?? BOT_SETTINGS_DEFAULTS.noEmoji,
            altPrefix: row.alt_prefix
                ? row.alt_prefix
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean)
                : [...BOT_SETTINGS_DEFAULTS.altPrefix],
        };
    }

    public async setBotSetting(key: string, value: string | number | null): Promise<void> {
        const validColumns = new Set(["embed_color", "yes_emoji", "no_emoji", "alt_prefix"]);

        if (!validColumns.has(key)) {
            throw new Error(`Invalid setting key: ${key}`);
        }

        await this.manager.add(async () => {
            const stmt = this.db.prepare(`UPDATE bot_settings SET ${key} = ? WHERE id = 1`);
            stmt.run(value);
            this.loadBotSettings();
        });
    }

    public exportAllTables(): Record<string, unknown[]> {
        const tables = this.db
            .prepare(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
            )
            .all() as { name: string }[];

        const result: Record<string, unknown[]> = {};
        for (const { name } of tables) {
            result[name] = this.db.prepare(`SELECT * FROM "${name}"`).all();
        }
        return result;
    }

    public importAllTables(tables: Record<string, unknown[]>): {
        stats: Record<string, number>;
        total: number;
    } {
        const stats: Record<string, number> = {};
        let total = 0;

        const existingTables = new Set(
            (
                this.db
                    .prepare(
                        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
                    )
                    .all() as { name: string }[]
            ).map((t) => t.name),
        );

        const transaction = this.db.transaction(() => {
            for (const [tableName, rows] of Object.entries(tables)) {
                if (!existingTables.has(tableName) || !Array.isArray(rows) || rows.length === 0) {
                    continue;
                }

                const columns = (
                    this.db.prepare(`PRAGMA table_info("${tableName}")`).all() as {
                        name: string;
                    }[]
                ).map((c) => c.name);

                const placeholders = columns.map(() => "?").join(", ");
                const updateSet = columns.map((c) => `"${c}" = excluded."${c}"`).join(", ");
                const stmt = this.db.prepare(
                    `INSERT INTO "${tableName}" (${columns.map((c) => `"${c}"`).join(", ")}) VALUES (${placeholders}) ON CONFLICT DO UPDATE SET ${updateSet}`,
                );

                let count = 0;
                for (const row of rows) {
                    const record = row as Record<string, unknown>;
                    const values = columns.map((c) => record[c] ?? null);
                    try {
                        stmt.run(...values);
                        count++;
                    } catch {}
                }
                stats[tableName] = count;
                total += count;
            }
        });

        transaction();
        this.loadBotSettings();
        void this.load();

        return { stats, total };
    }

    public close(): void {
        this.db.close();
    }
}
