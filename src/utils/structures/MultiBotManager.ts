import { type Guild, type Snowflake } from "discord.js";
import { discordTokens, isMultiBot } from "../../config/index.js";
import { type DiscordBot } from "../../structures/DiscordBot.js";

export interface BotInstance {
    client: DiscordBot;
    tokenIndex: number;
    botId: Snowflake;
    isPrimary: boolean;
}

export class MultiBotManager {
    private readonly bots: Map<number, BotInstance> = new Map();
    private primaryBot: BotInstance | null = null;
    private static instance: MultiBotManager | null = null;

    public constructor() {
        if (!isMultiBot) {
            return;
        }
    }

    public static getInstance(): MultiBotManager {
        if (!MultiBotManager.instance) {
            MultiBotManager.instance = new MultiBotManager();
        }

        return MultiBotManager.instance;
    }

    public registerBot(client: DiscordBot, tokenIndex: number, botId: Snowflake): void {
        const isPrimary = tokenIndex === 0;
        const instance: BotInstance = {
            client,
            tokenIndex,
            botId,
            isPrimary,
        };

        this.bots.set(tokenIndex, instance);
        if (isPrimary) {
            this.primaryBot = instance;
        }
    }

    public getBots(): BotInstance[] {
        return Array.from(this.bots.values());
    }

    public getPrimaryBot(): DiscordBot | null {
        return this.primaryBot?.client ?? null;
    }

    public getBotByIndex(index: number): BotInstance | null {
        return this.bots.get(index) ?? null;
    }

    public getBotById(botId: Snowflake): BotInstance | null {
        for (const bot of this.bots.values()) {
            if (bot.botId === botId) {
                return bot;
            }
        }
        return null;
    }

    public getBotByClient(client: DiscordBot): BotInstance | null {
        for (const bot of this.bots.values()) {
            if (bot.client === client) {
                return bot;
            }
        }
        return null;
    }

    public getResponsibleBot(guild: Guild): DiscordBot | null {
        if (!isMultiBot) {
            return guild.client as DiscordBot;
        }

        const primary = this.primaryBot;
        if (primary) {
            const primaryGuild = primary.client.guilds.cache.get(guild.id);
            if (primaryGuild?.members.cache.has(primary.botId)) {
                return primary.client;
            }
        }

        for (let i = 0; i < discordTokens.length; i++) {
            const bot = this.bots.get(i);
            if (bot) {
                const botGuild = bot.client.guilds.cache.get(guild.id);
                if (botGuild?.members.cache.has(bot.botId)) {
                    return bot.client;
                }
            }
        }

        return guild.client as DiscordBot;
    }

    public getBotsInGuild(guild: Guild): BotInstance[] {
        if (!isMultiBot) {
            const botInstance = this.getBotByClient(guild.client as DiscordBot);
            return botInstance ? [botInstance] : [];
        }

        const botsInGuild: BotInstance[] = [];
        for (let i = 0; i < discordTokens.length; i++) {
            const bot = this.bots.get(i);
            if (bot) {
                const botGuild = bot.client.guilds.cache.get(guild.id);
                if (botGuild) {
                    const member = botGuild.members.cache.get(bot.botId);
                    if (member) {
                        botsInGuild.push(bot);
                    } else {
                        botGuild.members
                            .fetch(bot.botId)
                            .then(() => {
                                bot.client.logger.debug(
                                    `[MultiBot] Fetched member ${bot.botId} for guild ${guild.id}`,
                                );
                            })
                            .catch(() => {
                                bot.client.logger.warn(
                                    `[MultiBot] Bot ${bot.botId} is not a member of guild ${guild.id}`,
                                );
                            });
                        botsInGuild.push(bot);
                    }
                } else {
                    bot.client.logger.debug(
                        `[MultiBot] Bot ${bot.client.user?.tag} does not have guild ${guild.id} in cache`,
                    );
                }
            }
        }
        return botsInGuild.sort((a, b) => a.tokenIndex - b.tokenIndex);
    }

    public shouldRespond(client: DiscordBot, guild: Guild): boolean {
        if (!isMultiBot) {
            return true;
        }
        const thisBot = this.getBotByClient(client);
        if (!thisBot) {
            return true;
        }
        const clientGuild = client.guilds.cache.get(guild.id);
        if (!clientGuild?.members.cache.has(thisBot.botId)) {
            return false;
        }

        const responsibleBot = this.getResponsibleBot(guild);
        if (!responsibleBot) {
            return true;
        }
        return responsibleBot === client;
    }

    public static isEnabled(): boolean {
        return isMultiBot;
    }
}
