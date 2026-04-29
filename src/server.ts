import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
/**
 * `src/data/users.json`, resolved from this module’s location (not cwd — MCP stdio spawns often use another cwd).
 * When running compiled `dist/server.js`, walk from `dist/` up into `src/data/`.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const USERS_FILE =
	path.basename(here) === "dist"
		? path.join(here, "..", "src", "data", "users.json")
		: path.join(here, "data", "users.json");

/** Stable MCP resource URI (must match list/read requests). */


const server = new McpServer(
	{
		name: "my-mcp-server",
		version: "1.0.0",
	},
	{
		capabilities: {
			logging: {},
			tools: {},
			prompts: {},
			resources: {},
		},
	},
);

server.registerResource(
	"users",
	"users://all",
	{
		title: "Users",
		description: "User records from users.json",
		mimeType: "application/json",
	},
	async (uri) => {
		const raw = fs.readFileSync(USERS_FILE, "utf8");
		return {
			contents: [
				{
					uri: uri.toString(),
					mimeType: "application/json",
					text: raw,
				},
			],
		};
	},
);

server.registerResource("user-details", 
    new ResourceTemplate("users://{id}/profile", { list: undefined}),{
        title: "User Details",
        description: "User details",
        mimeType: "application/json",
    },
    async (uri, variables) => {
		const raw = fs.readFileSync(USERS_FILE, "utf8");
		const users = JSON.parse(raw) as Array<{
			id: string;
			name: string;
			email: string;
			address: string;
			phone: string;
		}>;
		const user = users.find((u) => u.id === variables.id);
		if (!user) {
			throw new Error(`User not found: ${variables.id}`);
		}

		return {
			contents: [
				{
					uri: uri.toString(),
					mimeType: "application/json",
					text: JSON.stringify(user, null, 2),
				},
			],
		};
    }
);

server.registerTool("create-user", {
	description: "Create a new user",
	inputSchema: z.object({
		name: z.string(),
		email: z.string(),
		address: z.string(),
		phone: z.string(),
	}),
	annotations: {
		title: "Create user",
		readOnlyHint: false,
		destructiveHint: false,
		idempotentHint: false,
		openWorldHint: true,
	},
}, async ({ name, email, address, phone }) => {

	try {
		const raw = fs.readFileSync(USERS_FILE, "utf8");
		const users = JSON.parse(raw) as Array<{
			id: string;
			name: string;
			email: string;
			address: string;
			phone: string;
		}>;
		users.push({
			id: crypto.randomUUID(),
			name,
			email,
			address,
			phone,
		});
		fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
	} catch (error) {
		throw error instanceof Error ? error : new Error(String(error));
	}

	return {
		content: [
			{
				type: "text",
				text: `User ${name} created successfully`,
			},
		],
	};
});

server.registerPrompt("generate-user", {
	description: "Generate a new user based on a given name",
	argsSchema: {
		name: z.string().describe("The name of the user to generate"),
	},
},  ({ name }) => {
    return {
        messages: [
            {
                role: "user",
                content: {
                    type: "text" as const,
                    text: `Generate a new user based on the name: ${name}. It should have a realistic name, email, address and phone number.`,
                },
            },
        ],
    };
})

server.registerTool(
	"generate-random-user",
	{
		title: "Generate Random User",
		description: "Create random user with fake data",
		annotations: {
			readOnlyHint: false,
			destructiveHint: false,
			idempotentHint: false,
			openWorldHint: true,
		},
	},
	async () => {
		const response = await server.server.createMessage({
			messages: [
				{
					role: "user",
					content: {
						type: "text",
						text: "Generate a new user with realistic name, email, address, and phone number.",
					},
				},
			],
			maxTokens: 1000,
		});

		return {
			content: [
				{
					type: "text",
					text:
						response.content.type === "text"
							? response.content.text
							: "Unable to generate user",
				},
			],
		};
	},
);
    
async function main() {
	const transport = new StdioServerTransport();
	await server.connect(transport);
	// Do not use console.log here — stdout is the MCP wire. Use console.error for debugging.
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
