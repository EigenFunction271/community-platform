// Registers the /link and /working-on slash commands for the Discord module.
// DISCORD_APPLICATION_ID=… DISCORD_BOT_TOKEN=… node scripts/discord-commands.ts
const app = process.env.DISCORD_APPLICATION_ID;
const token = process.env.DISCORD_BOT_TOKEN;
if (!app || !token) {
  console.error("Set DISCORD_APPLICATION_ID and DISCORD_BOT_TOKEN.");
  process.exit(1);
}
const text = (name: string, description: string) => ({
  type: 3,
  name,
  description,
  required: true,
  max_length: 500,
});
const response = await fetch(
  `https://discord.com/api/v10/applications/${app}/commands`,
  {
    method: "PUT",
    headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify([
      { name: "link", description: "Link your Discord account to the community website", options: [text("code", "The code from the website")] },
      { name: "working-on", description: "Tell members what you're working on", options: [text("update", "What you're working on")] },
    ]),
  },
);
console.log(response.ok ? "Registered /link and /working-on." : `Failed: ${response.status} ${await response.text()}`);
if (!response.ok) process.exit(1);

export {};
