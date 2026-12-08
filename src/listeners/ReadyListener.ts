import { setInterval, setTimeout } from "node:timers";
import { ApplyOptions } from "@sapphire/decorators";
import { Events, Listener, type ListenerOptions } from "@sapphire/framework";
import { ActivityType, type Presence } from "discord.js";
import i18n from "../config/index.js";
import { type DiscordBot } from "../structures/DiscordBot.js";
import { type EnvActivityTypes, type ExtendedDataManager } from "../typings/index.js";
import { formatMS } from "../utils/functions/formatMS.js";

function hasExtendedMethods(data: unknown): data is ExtendedDataManager {
    return (
        typeof data === "object" &&
        data !== null &&
        "getAllGuildIds" in data &&
        typeof (data as ExtendedDataManager).getAllGuildIds === "function" &&
        "deleteGuildData" in data &&
        typeof (data as ExtendedDataManager).deleteGuildData === "function"
    );
}

@ApplyOptions<ListenerOptions>({
    event: Events.ClientReady,
    once: true,
})
export class ReadyListener extends Listener<typeof Events.ClientReady> {
    private currentClient!: DiscordBot;

    public async run(readyClient: typeof this.container.client): Promise<void> {
        const client = readyClient as DiscordBot;
        this.currentClient = client;

        if (client.application?.owner) {
            this.container.config.devs.push(client.application.owner.id);
        }

        if (this.container.config.isMultiBot) {
            const primaryBot = client.multiBotManager.getPrimaryBot();
            if (primaryBot && primaryBot !== client && primaryBot.user) {
                const primaryPresence = primaryBot.user.presence;
                const status =
                    primaryPresence.status === "offline" ? "invisible" : primaryPresence.status;
                client.user?.setPresence({
                    activities: primaryPresence.activities.map((activity) => ({
                        name: activity.name,
                        type: activity.type,
                        url: activity.url ?? undefined,
                    })),
                    status,
                });
                this.container.logger.info(
                    `[MultiBot] Copied presence from primary bot: ${status}`,
                );
            } else {
                client.user?.setPresence({
                    activities: [
                        {
                            name: i18n.__("events.cmdLoading"),
                            type: ActivityType.Playing,
                        },
                    ],
                    status: "dnd",
                });
            }
        } else {
            client.user?.setPresence({
                activities: [
                    {
                        name: i18n.__("events.cmdLoading"),
                        type: ActivityType.Playing,
                    },
                ],
                status: "dnd",
            });
        }

        this.container.logger.info(`Ready took ${formatMS(Date.now() - client.startTimestamp)}`);

        await this.doPresence();

        this.container.logger.info(
            await this.formatString(
                "{username} is ready to serve {userCount} users on {serverCount} guilds in " +
                    "{textChannelCount} text channels and {voiceChannelCount} voice channels.",
            ),
        );

        await this.cleanupOrphanedGuildData();
    }

    private async cleanupOrphanedGuildData(): Promise<void> {
        const client = this.currentClient;

        const isPrimaryOrSingle =
            !this.container.config.isMultiBot || client.multiBotManager.getPrimaryBot() === client;
        if (!isPrimaryOrSingle) {
            return;
        }

        if (!hasExtendedMethods(this.container.data)) {
            return;
        }

        if (this.container.config.isMultiBot) {
            const maxWaitAttempts = 12;
            const waitMs = 5_000;

            for (let attempt = 1; attempt <= maxWaitAttempts; attempt++) {
                const bots = client.multiBotManager.getBots();
                const notReadyBots = bots.filter((bot) => !bot.client.isReady());

                if (notReadyBots.length === 0) {
                    break;
                }

                if (attempt === 1) {
                    this.container.logger.info(
                        `[Cleanup] Waiting for all bots to be ready before orphan cleanup (${notReadyBots.length} not ready)` +
                            `...`,
                    );
                }

                await new Promise((resolve) => setTimeout(resolve, waitMs));
            }

            const stillNotReady = client.multiBotManager
                .getBots()
                .filter((bot) => !bot.client.isReady());

            if (stillNotReady.length > 0) {
                this.container.logger.warn(
                    `[Cleanup] Skipping orphan cleanup because ${stillNotReady.length} bot(s) are still not ready`,
                );
                return;
            }
        }

        const dataManager = this.container.data;
        const dbGuildIds = dataManager.getAllGuildIds();
        const botGuildIds = new Set(client.guilds.cache.keys());

        if (this.container.config.isMultiBot) {
            const bots = client.multiBotManager.getBots();
            for (const bot of bots) {
                for (const guildId of bot.client.guilds.cache.keys()) {
                    botGuildIds.add(guildId);
                }
            }
        }

        let cleanedCount = 0;
        for (const dbGuildId of dbGuildIds) {
            if (!botGuildIds.has(dbGuildId)) {
                const guild = client.guilds.cache.get(dbGuildId);
                if (guild) {
                    this.container.logger.debug(
                        `[Cleanup] Guild ${dbGuildId} found in cache after all, skipping cleanup`,
                    );
                    continue;
                }

                if (this.container.config.isMultiBot) {
                    let foundInAnyBot = false;
                    const bots = client.multiBotManager.getBots();
                    for (const bot of bots) {
                        if (bot.client.guilds.cache.has(dbGuildId)) {
                            foundInAnyBot = true;
                            break;
                        }
                    }
                    if (foundInAnyBot) {
                        this.container.logger.debug(
                            `[Cleanup] Guild ${dbGuildId} found in another bot's cache, skipping cleanup`,
                        );
                        continue;
                    }
                }

                this.container.logger.info(
                    `[Cleanup] Removing orphaned data for guild ${dbGuildId} - bot is no longer a member`,
                );

                try {
                    await dataManager.deleteGuildData(dbGuildId);

                    cleanedCount++;
                } catch (error) {
                    this.container.logger.error(
                        `[Cleanup] Failed to clean up data for guild ${dbGuildId}:`,
                        error,
                    );
                }
            }
        }

        if (cleanedCount > 0) {
            this.container.logger.info(
                `[Cleanup] Cleaned up orphaned data for ${cleanedCount} guild(s)`,
            );
        }
    }

    private async formatString(text: string): Promise<string> {
        const client = this.currentClient;
        let newText = text;

        if (text.includes("{userCount}")) {
            const users = await client.utils.getUserCount();

            newText = newText.replaceAll("{userCount}", users.toString());
        }
        if (text.includes("{textChannelCount}")) {
            const textChannels = await client.utils.getChannelCount(true);

            newText = newText.replaceAll("{textChannelCount}", textChannels.toString());
        }
        if (text.includes("{voiceChannelCount}")) {
            const voiceChannels = await client.utils.getChannelCount(false, true);

            newText = newText.replaceAll("{voiceChannelCount}", voiceChannels.toString());
        }
        if (text.includes("{serverCount}")) {
            const guilds = await client.utils.getGuildCount();

            newText = newText.replaceAll("{serverCount}", guilds.toString());
        }

        return newText
            .replaceAll("{prefix}", this.container.config.mainPrefix)
            .replaceAll("{username}", client.user?.username ?? "");
    }

    private async setPresence(random: boolean): Promise<Presence> {
        const client = this.currentClient;
        const activityNumber = random
            ? Math.floor(Math.random() * this.container.config.presenceData.activities.length)
            : 0;
        const statusNumber = random
            ? Math.floor(Math.random() * this.container.config.presenceData.status.length)
            : 0;
        const activity: {
            name: string;
            type: EnvActivityTypes;
            typeNumber: number;
        } = await Promise.all(
            this.container.config.presenceData.activities.map(async (a) => {
                let type = ActivityType.Playing;

                if (a.type === "Competing") {
                    type = ActivityType.Competing;
                }
                if (a.type === "Watching") {
                    type = ActivityType.Watching;
                }
                if (a.type === "Listening") {
                    type = ActivityType.Listening;
                }

                return Object.assign(a, {
                    name: await this.formatString(a.name),
                    type: a.type,
                    typeNumber: type,
                });
            }),
        ).then((x) => x[activityNumber]);

        return client.user?.setPresence({
            activities: (activity as { name: string } | undefined)
                ? [
                      {
                          name: activity.name,
                          type: activity.typeNumber,
                      },
                  ]
                : [],
            status: this.container.config.presenceData.status[statusNumber],
        }) as Presence;
    }

    private async doPresence(): Promise<Presence | undefined> {
        const client = this.currentClient;
        try {
            if (this.container.config.isMultiBot) {
                const primaryBot = client.multiBotManager.getPrimaryBot();
                if (primaryBot && primaryBot !== client && primaryBot.user) {
                    const syncPresence = async (): Promise<void> => {
                        try {
                            const primaryPresence = primaryBot.user?.presence;
                            if (primaryPresence) {
                                const status =
                                    primaryPresence.status === "offline"
                                        ? "invisible"
                                        : primaryPresence.status;
                                client.user?.setPresence({
                                    activities: primaryPresence.activities.map((activity) => ({
                                        name: activity.name,
                                        type: activity.type,
                                        url: activity.url ?? undefined,
                                    })),
                                    status,
                                });
                            }
                        } catch (error) {
                            this.container.logger.error("PRESENCE_SYNC_ERR:", error);
                        }
                    };

                    await syncPresence();

                    setInterval(syncPresence, this.container.config.presenceData.interval);
                    return undefined;
                }
            }

            return await this.setPresence(false);
        } catch (error) {
            if ((error as Error).message !== "Shards are still being spawned.") {
                this.container.logger.error(String(error));
            }
            return undefined;
        } finally {
            if (
                !this.container.config.isMultiBot ||
                client.multiBotManager.getPrimaryBot() === client
            ) {
                setInterval(
                    async () => this.setPresence(true),
                    this.container.config.presenceData.interval,
                );
            }
        }
    }
}
