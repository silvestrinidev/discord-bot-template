import { Command, type CommandOptions } from "@sapphire/framework";
import {
    type ChatInputCommandInteraction,
    type Client,
    type Guild,
    type InteractionReplyOptions,
    type Message,
    type MessageCreateOptions,
    type MessageEditOptions,
    type MessagePayload,
    type User,
} from "discord.js";

export type ReplyInput = string | MessagePayload | MessageCreateOptions | InteractionReplyOptions;

export class CommandContext {
    public readonly client: Client;
    public readonly guild: Guild | null;
    public readonly user: User;
    public readonly source: Message | ChatInputCommandInteraction;

    private lastSentMessage: Message | null = null;

    public constructor(source: Message | ChatInputCommandInteraction) {
        this.source = source;
        this.client = source.client;
        this.guild = source.guild;
        this.user = "author" in source ? source.author : source.user;
    }

    public isCommandInteraction(): this is { source: ChatInputCommandInteraction } {
        return "isChatInputCommand" in this.source && this.source.isChatInputCommand();
    }

    public isMessage(): this is { source: Message } {
        return "author" in this.source;
    }

    public get deferred(): boolean {
        return this.isCommandInteraction() ? this.source.deferred : false;
    }

    public get replied(): boolean {
        return this.isCommandInteraction() ? this.source.replied : Boolean(this.lastSentMessage);
    }

    public async deferReply(): Promise<void> {
        if (this.isCommandInteraction() && !this.source.deferred && !this.source.replied) {
            await this.source.deferReply();
        }
    }

    public async reply(options: ReplyInput): Promise<Message> {
        if (this.isCommandInteraction()) {
            const payload = options as InteractionReplyOptions | string;
            if (this.source.deferred || this.source.replied) {
                const msg = await this.source.followUp(payload as string | InteractionReplyOptions);
                this.lastSentMessage = msg as Message;
                return this.lastSentMessage;
            }
            const response = await this.source.reply(payload as string | InteractionReplyOptions);
            const msg = await response.fetch();
            this.lastSentMessage = msg;
            return msg;
        }

        const msg = await this.source.reply(
            options as string | MessagePayload | MessageCreateOptions,
        );
        this.lastSentMessage = msg;
        return msg;
    }

    public async send(options: ReplyInput): Promise<Message> {
        if (this.isCommandInteraction()) {
            const payload = options as InteractionReplyOptions | string;
            if (this.source.deferred || this.source.replied) {
                const msg = await this.source.editReply(payload as string | MessageEditOptions);
                this.lastSentMessage = msg as Message;
                return this.lastSentMessage;
            }
            const response = await this.source.reply(payload as string | InteractionReplyOptions);
            const msg = await response.fetch();
            this.lastSentMessage = msg;
            return msg;
        }

        if (this.lastSentMessage) {
            const edited = await this.lastSentMessage.edit(
                options as string | MessagePayload | MessageEditOptions,
            );
            this.lastSentMessage = edited;
            return edited;
        }

        return this.reply(options);
    }
}

export abstract class ContextCommand extends Command {
    public constructor(context: Command.LoaderContext, options: CommandOptions) {
        super(context, options);
    }

    public override async messageRun(message: Message): Promise<void> {
        const ctx = new CommandContext(message);
        await this.contextRun(ctx);
    }

    public override async chatInputRun(interaction: ChatInputCommandInteraction): Promise<void> {
        const ctx = new CommandContext(interaction);
        await this.contextRun(ctx);
    }

    public abstract contextRun(ctx: CommandContext): Promise<unknown>;
}
