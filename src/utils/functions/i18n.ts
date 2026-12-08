import { type Guild } from "discord.js";
import i18n from "i18n";
import { type DiscordBot } from "../../structures/DiscordBot.js";

export const supportedLocales = ["en-US", "pt-BR"] as const;

export type SupportedLocale = (typeof supportedLocales)[number];

export function isSupportedLocale(locale: string): locale is SupportedLocale {
    return supportedLocales.includes(locale as SupportedLocale);
}

export function getGuildLocale(client: DiscordBot, guildId: string | null | undefined): string {
    if (!guildId) {
        return client.config.lang;
    }
    const guildData = client.data.data?.[guildId];
    return guildData?.locale ?? client.config.lang;
}

export function i18n__(
    client: DiscordBot,
    guild: Guild | string | null | undefined,
): (phrase: string, ...replace: string[]) => string {
    const guildId = typeof guild === "string" ? guild : guild?.id;
    const locale = getGuildLocale(client, guildId);
    return (phrase: string, ...replace: string[]): string => {
        return i18n.__({ phrase, locale }, ...replace);
    };
}

export function i18n__mf(
    client: DiscordBot,
    guild: Guild | string | null | undefined,
): (phrase: string, replacements?: Record<string, unknown>) => string {
    const guildId = typeof guild === "string" ? guild : guild?.id;
    const locale = getGuildLocale(client, guildId);
    return (phrase: string, replacements?: Record<string, unknown>): string => {
        return i18n.__mf({ phrase, locale }, replacements ?? {});
    };
}
