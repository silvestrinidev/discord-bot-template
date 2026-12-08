import { ApplyOptions } from "@sapphire/decorators";
import { Events, Listener, type ListenerOptions } from "@sapphire/framework";
import { ChannelType, type Message, type User } from "discord.js";
import { type DiscordBot } from "../structures/DiscordBot.js";
import { createEmbed } from "../utils/functions/createEmbed.js";
import { formatBoldCodeSpan } from "../utils/functions/formatCodeSpan.js";
import { i18n__mf } from "../utils/functions/i18n.js";

@ApplyOptions<ListenerOptions>({
    event: Events.MessageCreate,
})
export class MessageCreateListener extends Listener<typeof Events.MessageCreate> {
    private readonly processedMessages = new Map<string, number>();
    private readonly CACHE_TTL = 5000;

    private cleanupCache(): void {
        const now = Date.now();
        for (const [key, timestamp] of this.processedMessages) {
            if (now - timestamp > this.CACHE_TTL) {
                this.processedMessages.delete(key);
            }
        }
    }

    public async run(message: Message): Promise<void> {
        const client = message.client as DiscordBot;

        console.log("test");

        const cacheKey = `${message.id}:${client.user?.id}`;
        if (this.processedMessages.has(cacheKey)) {
            this.container.logger.debug(
                `[MessageCreate] DEDUP: ${client.user?.tag} skipping already processed message ${message.id}`,
            );
            return;
        }
        this.processedMessages.set(cacheKey, Date.now());

        if (this.processedMessages.size > 100) {
            this.cleanupCache();
        }

        this.container.debugLog.logData("info", "MESSAGE_CREATE", [
            ["Bot", client.user?.tag ?? "unknown"],
            ["ID", message.id],
            ["Guild", message.guild ? `${message.guild.name}(${message.guild.id})` : "DM"],
            [
                "Channel",
                message.channel.type === ChannelType.DM
                    ? "DM"
                    : `${message.channel.name}(${message.channel.id})`,
            ],
            ["Author", `${message.author.tag}(${message.author.id})`],
        ]);

        if (message.guild) {
            this.container.logger.debug(
                `[MultiBot] ${client.user?.tag} received messageCreate event in guild ${message.guild.id}`,
            );
        }

        this.container.logger.debug(
            `[MessageCreate] ${client.user?.tag} Processing message from ${message.author.tag}: "${message.content.slice(0, 30)}"`,
        );

        if (
            message.author.bot ||
            message.channel.type === ChannelType.DM ||
            !client.commands.isReady
        ) {
            this.container.logger.debug(
                `[MessageCreate] ${client.user?.tag} EARLY RETURN - bot:${message.author.bot}, DM:${message.channel.type === ChannelType.DM}, ready:${client.commands.isReady}`,
            );
            if (!client.commands.isReady) {
                this.container.logger.debug(
                    `[MultiBot] ${client.user?.tag} commands not ready yet, skipping`,
                );
            }
            return;
        }

        let isMentionPrefix = false;

        const guildPrefix = message.guild
            ? (client.data.data?.[message.guild.id]?.prefix ?? null)
            : null;

        const prefixList: string[] = [];
        if (guildPrefix) {
            prefixList.push(guildPrefix);
        } else {
            prefixList.push(...this.container.data.botSettings.altPrefix);
            prefixList.push(this.container.config.mainPrefix);
        }

        this.container.logger.debug(
            `[MessageCreate] ${client.user?.tag} Prefix list: ${JSON.stringify(prefixList)}, message starts with: "${message.content.slice(0, 10)}"`,
        );

        let actualPrefix = "";
        const prefixMatch = prefixList.find((pr) => {
            if (pr === "{mention}") {
                const userMention = /<@(!)?\d*?>/u.exec(message.content);
                if (userMention?.index !== 0) {
                    return false;
                }
                const user = this.getUserFromMention(userMention[0], message);
                if (user?.id === client.user?.id) {
                    isMentionPrefix = true;
                    actualPrefix = userMention[0];
                    return true;
                }
                return false;
            }
            if (message.content.startsWith(pr)) {
                actualPrefix = pr;
                return true;
            }
            return false;
        });

        this.container.logger.debug(
            `[MessageCreate] ${client.user?.tag} prefixMatch: "${prefixMatch}", actualPrefix: "${actualPrefix}", isMentionPrefix: ${isMentionPrefix}`,
        );

        if (message.guild) {
            this.container.logger.debug(
                `[MultiBot] ${client.user?.tag} checking request channel: channelId=${message.channel.id}`,
            );
        }

        const __mf = i18n__mf(client, message.guild);

        const mentionedBot = this.getUserFromMention(message.content, message);
        const shouldRespondToMention = mentionedBot && mentionedBot.id === client.user?.id;

        if (shouldRespondToMention) {
            let prefixToShow = guildPrefix || this.container.config.mainPrefix;
            if (!guildPrefix && this.container.config.isMultiBot) {
                const primaryBot = client.multiBotManager.getPrimaryBot();
                if (primaryBot) {
                    prefixToShow = primaryBot.config.mainPrefix;
                }
            }

            await message
                .reply({
                    embeds: [
                        createEmbed(
                            "info",
                            `👋 **|** ${__mf("events.createMessage", {
                                author: message.author.toString(),
                                prefix: formatBoldCodeSpan(prefixToShow),
                            })}`,
                        ),
                    ],
                })
                .catch((error: unknown) => this.container.logger.error("PROMISE_ERR:", error));
        }

        if ((prefixMatch?.length ?? 0) > 0) {
            if (message.guild && this.container.config.isMultiBot) {
                const thisBotGuild = client.guilds.cache.get(message.guild.id);
                if (!thisBotGuild) {
                    return;
                }

                const cmdContent = message.content.slice(actualPrefix.length).trim();
                const cmdName = cmdContent.split(/ +/u)[0]?.toLowerCase();

                if (
                    !isMentionPrefix &&
                    !client.multiBotManager.shouldRespond(client, thisBotGuild)
                ) {
                    this.container.logger.debug(
                        `[MultiBot] ${client.user?.tag} skipping prefix command "${cmdName}" - not responsible bot`,
                    );
                    return;
                }
            }
            this.container.logger.debug(
                `[MessageCreate] Calling commands.handle() for message "${message.content.slice(0, 30)}" with prefix "${actualPrefix}"`,
            );
            await client.commands.handle(message, actualPrefix);
        }
    }

    private getUserFromMention(mention: string, message: Message): User | undefined {
        const client = message.client as DiscordBot;
        const matches = /^<@!?(\d+)>$/u.exec(mention);
        if (!matches) {
            return undefined;
        }

        const id = matches[1];
        return client.users.cache.get(id);
    }
}
