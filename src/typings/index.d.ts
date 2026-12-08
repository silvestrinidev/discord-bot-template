import {
    type ApplicationCommandOptionData,
    type ApplicationCommandType,
    type ClientPresenceStatus,
    type ContextMenuCommandBuilder,
    type Client as OClient,
    type Guild as OG,
    type SlashCommandBuilder,
    type SlashCommandOptionsOnlyBuilder,
    type SlashCommandSubcommandsOnlyBuilder,
} from "discord.js";
import { type Got } from "got";
import { type DiscordBot } from "../structures/DiscordBot.ts";
import { type ClientUtils } from "../utils/structures/ClientUtils.ts";
import { type DebugLogManager } from "../utils/structures/DebugLogManager.ts";
import { type SQLiteDataManager } from "../utils/structures/SQLiteDataManager.ts";
import type * as config from "./config/index.js";

export type MessageInteractionAction = "editReply" | "followUp" | "reply";
export type EnvActivityTypes = "Competing" | "Listening" | "Playing" | "Watching";

export type PresenceData = {
    activities: { name: string; type: EnvActivityTypes }[];
    status: ClientPresenceStatus[];
    interval: number;
};

export type SlashOption = {
    options?: ApplicationCommandOptionData[];
    type?: ApplicationCommandType;
    defaultPermission?: boolean;
    description?: string;
    name?: string;
};

export type CommandComponent = {
    execute(context: CommandContext): Promise<void> | void;
    meta: {
        readonly category?: string;
        readonly path?: string;
        contextChat?: string;
        contextUser?: string;
        description?: string;
        slash?: SlashOption;
        aliases?: string[];
        cooldown?: number;
        disable?: boolean;
        devOnly?: boolean;
        usage?: string;
        name: string;
    };
};

export type CategoryMeta = {
    cmds: Collection<string, CommandComponent>;
    hide: boolean;
    name: string;
};

export type GuildData = {
    locale?: string;
    prefix?: string;
};

export type BotSettings = {
    embedColor: string;
    yesEmoji: string;
    noEmoji: string;
    altPrefix: string[];
};

export type NonAbstractConstructor<Result = unknown> = new (...args: any[]) => Result;
export type Constructor<Result = unknown> =
    | NonAbstractConstructor<Result>
    | (abstract new (
          ...args: any[]
      ) => Result);

export type MethodDecorator<Target, Result> = (
    target: Target,
    propertyKey: string,
    descriptor: PropertyDescriptor,
) => Result;
export type ClassDecorator<Target extends Constructor, Result = unknown> = (
    target: Target,
) => Result;
export type FunctionType<Args extends any[] = any[], Result = unknown> = (...args: Args) => Result;
export type Promisable<Output> = Output | Promise<Output>;

export interface ExtendedDataManager {
    getAllGuildIds(): string[];
    deleteGuildData(guildId: string): Promise<void>;
}

export type CommandMeta = {
    name: string;
    description?: string;
    aliases?: readonly string[];
    cooldown?: number;
    devOnly?: boolean;
    contextChat?: string;
    contextUser?: string;
    disable?: boolean;
    slash?: boolean;
};

declare module "@sapphire/framework" {
    interface Container {
        config: typeof config;
        data: SQLiteDataManager<Record<string, GuildData>>;
        debugLog: DebugLogManager;
        utils: ClientUtils;
        request: Got;
    }
}

declare module "discord.js" {
    export interface Client extends OClient {
        commands: DiscordBot["commands"];
        request: DiscordBot["request"];
        config: DiscordBot["config"];
        logger: DiscordBot["logger"];
        events: DiscordBot["events"];

        build(): Promise<this>;
    }

    export interface Guild extends OG {
        client: DiscordBot;
    }
}

declare module "@sapphire/framework" {
    interface CommandOptions {
        devOnly?: boolean;
        cooldown?: number;
        contextChat?: string;
        contextUser?: string;
        disable?: boolean;
        chatInputCommand?: (
            builder: SlashCommandBuilder,
            opts: CommandOptions,
        ) =>
            | SlashCommandBuilder
            | SlashCommandOptionsOnlyBuilder
            | SlashCommandSubcommandsOnlyBuilder;
        contextMenuCommand?: (
            builder: ContextMenuCommandBuilder,
            opts: CommandOptions,
        ) => ContextMenuCommandBuilder;
    }
}
