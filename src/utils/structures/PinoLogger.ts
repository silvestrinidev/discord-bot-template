import pino, { type LevelWithSilent, type LoggerOptions } from "pino";

export interface CustomLoggerOptions extends Omit<LoggerOptions, "level"> {
    name?: string;
    level?: LevelWithSilent | (string & {});
}

export class PinoLogger {
    private readonly logger: pino.Logger;

    public constructor(options: CustomLoggerOptions = {}) {
        const { name, level = "info", formatters, timestamp = true, ...rest } = options;

        this.logger = pino({
            ...rest,
            name,
            level: level as LevelWithSilent,
            timestamp,
            formatters: {
                ...formatters,
                bindings: (bindings) => {
                    const customBindings = formatters?.bindings?.(bindings) ?? bindings;
                    return {
                        ...customBindings,
                        ...(name ? { name } : {}),
                    };
                },
            },
        });
    }

    public write(level: unknown, ...values: readonly unknown[]): void {
        const message = values
            .map((v) => {
                if (typeof v === "string") {
                    return v;
                }
                if (v instanceof Error) {
                    return v.stack ?? v.message;
                }
                try {
                    return JSON.stringify(v);
                } catch {
                    return String(v);
                }
            })
            .join(" ");

        const normalized =
            typeof level === "string"
                ? level.toLowerCase()
                : typeof level === "number"
                  ? ({
                        10: "trace",
                        20: "debug",
                        30: "info",
                        40: "warn",
                        50: "error",
                        60: "fatal",
                    }[level] ?? "info")
                  : "info";

        switch (normalized) {
            case "trace":
                this.trace(message);
                break;
            case "debug":
                this.debug(message);
                break;
            case "warn":
                this.warn(message);
                break;
            case "error":
                this.error(message);
                break;
            case "fatal":
                this.fatal(message);
                break;
            case "info":
                break;
            default:
                this.info(message);
                break;
        }
    }

    public has(level: unknown): boolean {
        if (typeof level !== "string") {
            return false;
        }

        const normalized = level.toLowerCase();
        if (this.logger.level === "silent") {
            return false;
        }

        if (typeof this.logger.isLevelEnabled === "function") {
            return this.logger.isLevelEnabled(normalized);
        }

        const levels = this.logger.levels?.values;
        if (!levels || !(normalized in levels)) {
            return false;
        }

        const targetLevel = levels[normalized];
        const currentLevel = levels[this.logger.level] ?? 30;
        return targetLevel >= currentLevel;
    }

    public trace(msg: string, obj?: Record<string, unknown>): void {
        obj ? this.logger.trace(obj, msg) : this.logger.trace(msg);
    }

    public debug(msg: string, obj?: Record<string, unknown>): void {
        obj ? this.logger.debug(obj, msg) : this.logger.debug(msg);
    }

    public info(msg: string, obj?: Record<string, unknown>): void {
        obj ? this.logger.info(obj, msg) : this.logger.info(msg);
    }

    public warn(msg: string, obj?: Record<string, unknown>): void {
        obj ? this.logger.warn(obj, msg) : this.logger.warn(msg);
    }

    public error(msg: string | Error, obj?: Record<string, unknown>): void {
        if (msg instanceof Error) {
            this.logger.error({ err: msg, ...obj }, msg.message);
            return;
        }
        obj ? this.logger.error(obj, msg) : this.logger.error(msg);
    }

    public fatal(msg: string | Error, obj?: Record<string, unknown>): void {
        if (msg instanceof Error) {
            this.logger.fatal({ err: msg, ...obj }, msg.message);
            return;
        }
        obj ? this.logger.fatal(obj, msg) : this.logger.fatal(msg);
    }

    public child(bindings: Record<string, unknown>): pino.Logger {
        return this.logger.child(bindings);
    }

    public get raw(): pino.Logger {
        return this.logger;
    }
}
