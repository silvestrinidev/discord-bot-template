import { type Args, Command, type CommandOptions } from "@sapphire/framework";
import {
    ApplicationCommandType,
    type ChatInputCommandInteraction,
    type ContextMenuCommandInteraction,
    type Message,
} from "discord.js";
import { CommandContext } from "../../structures/CommandContext.js";

export abstract class ContextCommand extends Command {
    public constructor(context: Command.LoaderContext, options: CommandOptions) {
        super(context, options);
    }

    public override registerApplicationCommands(registry: Command.Registry): void {
        if (this.options.chatInputCommand) {
            registry.registerChatInputCommand((builder) =>
                this.options.chatInputCommand!(builder, this.options),
            );
        }

        if (this.options.contextChat) {
            registry.registerContextMenuCommand((builder) =>
                builder.setName(this.options.contextChat!).setType(ApplicationCommandType.Message),
            );
        }

        if (this.options.contextUser) {
            registry.registerContextMenuCommand((builder) =>
                builder.setName(this.options.contextUser!).setType(ApplicationCommandType.User),
            );
        }
    }

    public override async messageRun(message: Message, _args: Args): Promise<unknown> {
        if (this.options.disable) {
            return;
        }

        const rawContent = message.content.trim();
        const tokens = rawContent.length > 0 ? rawContent.split(/\s+/) : [];
        // Remove o primeiro token (prefixo + nome do comando) para manter apenas os argumentos
        const parsedArgs = tokens.slice(1);

        const ctx = new CommandContext(message, parsedArgs);
        return this.contextRun(ctx);
    }

    public override async chatInputRun(interaction: ChatInputCommandInteraction): Promise<unknown> {
        if (this.options.disable) {
            return;
        }

        const parsedArgs: string[] = [];
        for (const option of interaction.options.data) {
            if (option.value !== undefined && option.value !== null) {
                parsedArgs.push(String(option.value));
            }
            if (option.options) {
                for (const subOption of option.options) {
                    if (subOption.value !== undefined && subOption.value !== null) {
                        parsedArgs.push(String(subOption.value));
                    }
                }
            }
        }

        const ctx = new CommandContext(interaction, parsedArgs);
        return this.contextRun(ctx);
    }

    public override async contextMenuRun(
        interaction: ContextMenuCommandInteraction,
    ): Promise<unknown> {
        if (this.options.disable) {
            return;
        }

        const parsedArgs = interaction.targetId ? [interaction.targetId] : [];
        const ctx = new CommandContext(interaction, parsedArgs);
        return this.contextRun(ctx);
    }

    public abstract contextRun(ctx: CommandContext): Promise<unknown>;
}

export { CommandContext };
