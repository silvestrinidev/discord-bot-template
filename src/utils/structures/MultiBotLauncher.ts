import process from "node:process";
import { clientOptions, discordTokens, isMultiBot, isProd } from "../../config/index.js";
import { DiscordBot } from "../../structures/DiscordBot.js";
import { createScopedLogger } from "./createLogger.js";
import { MultiBotManager } from "./MultiBotManager.js";

const log = createScopedLogger("MultiBot", isProd);

export class MultiBotLauncher {
    private readonly clients: DiscordBot[] = [];
    private readonly multiBotManager = MultiBotManager.getInstance();

    private async gracefulShutdown(signal: string): Promise<void> {
        log.info(`Received ${signal}, shutting down gracefully...`);
        const shutdownStart = Date.now();

        for (const client of this.clients) {
            client.destroy();
        }
        log.info(`[Shutdown] Complete in ${Date.now() - shutdownStart}ms`);

        process.exit(0);
    }

    private setupProcessHandlers(): void {
        process.on("SIGINT", () => void this.gracefulShutdown("SIGINT"));
        process.on("SIGTERM", () => void this.gracefulShutdown("SIGTERM"));

        process
            .on("exit", (code) => log.info(`NodeJS process exited with code ${code}`))
            .on("unhandledRejection", (reason) => {
                const message = (reason as Error).stack ?? String(reason);
                log.error(`UNHANDLED_REJECTION: ${message}`);
            })
            .on("warning", (warning) => log.warn(`NODE_WARNING: ${warning}`))
            .on("uncaughtException", (err) => {
                log.error(`UNCAUGHT_EXCEPTION: ${err.stack ?? err}`);
                log.warn(
                    "Uncaught Exception detected, attempting to save queue states before exit...",
                );
                process.exit(1);
            });
    }

    private async createBotInstance(
        token: string,
        tokenIndex: number,
        options: typeof clientOptions,
    ): Promise<DiscordBot> {
        const client = new DiscordBot(options);
        client.on("clientReady", () => {
            log.info(
                `[MultiBot] Bot #${tokenIndex} (${client.user?.tag}) is ready! (${client.guilds.cache.size} guilds)`,
            );

            for (const guild of client.guilds.cache.values()) {
                const member = guild.members.cache.get(client.user!.id);
                log.debug(
                    `[MultiBot] Bot #${tokenIndex} (${client.user?.tag}) is in guild ${guild.name} (${guild.id}), member cached: ${member !== undefined}`,
                );
            }
        });

        client.on("error", (error) => {
            log.error({ err: error }, `[MultiBot] Bot #${tokenIndex} error`);
        });

        client.on("warn", (warning) => {
            log.warn(`[MultiBot] Bot #${tokenIndex} warning: ${warning}`);
        });
        await client.build(token);
        if (client.user) {
            this.multiBotManager.registerBot(client, tokenIndex, client.user.id);
            log.info(
                `[MultiBot] Registered bot instance ${client.user.tag} (${client.user.id}) at index ${tokenIndex}`,
            );
        }

        return client;
    }

    public async start(): Promise<void> {
        this.setupProcessHandlers();

        if (!isMultiBot || discordTokens.length <= 1) {
            const token = discordTokens[0] ?? process.env.DISCORD_TOKEN;
            if (!token) {
                log.error("[FATAL] DISCORD_TOKEN is not set!");
                process.exit(1);
            }

            const client = await this.createBotInstance(token, 0, clientOptions);
            this.clients.push(client);
            log.info("[MultiBot] Single bot mode - Started 1 bot instance.");
            return;
        }
        log.info(`[MultiBot] Starting ${discordTokens.length} bot instances...`);

        for (let i = 0; i < discordTokens.length; i++) {
            const token = discordTokens[i];

            if (!token) {
                log.warn(`[MultiBot] Token #${i} is empty, skipping...`);
                continue;
            }

            try {
                const client = await this.createBotInstance(token, i, clientOptions);
                this.clients.push(client);
            } catch (error: unknown) {
                log.error(`[MultiBot] Error starting bot #${i}: ${error}`);
                throw error;
            }
        }

        log.info(`[MultiBot] Successfully started ${this.clients.length} bot instances!`);
    }

    public getClients(): DiscordBot[] {
        return this.clients;
    }

    public async shutdown(): Promise<void> {
        log.info("[MultiBot] Shutting down all bot instances...");

        const destroyPromises = this.clients.map(async (client) => {
            try {
                return await client.destroy();
            } catch (error) {
                log.error(`[MultiBot] Error destroying client: ${error}`);
            }
        });

        await Promise.all(destroyPromises);
        log.info("[MultiBot] All bot instances shut down.");
    }
}
