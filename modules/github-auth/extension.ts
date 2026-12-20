// What the SDK reads to write the plans (ADR 0051); the tool reads extension.json and plans/.
import { defineExtension, setting } from "@repo/extension-sdk";

export default defineExtension({
  id: "neithly-com/github-auth",
  name: "GitHub Auth",
  version: "1.1.0",
  targets: ["nestjs"],
  settings: {
    clientId: setting.string({ env: "GITHUB_AUTH_CLIENT_ID" }),
    clientSecret: setting.secret({ env: "GITHUB_AUTH_CLIENT_SECRET" }),
    callbackUrl: setting.string({ env: "GITHUB_AUTH_CALLBACK_URL" }),
    appUrl: setting.string({ env: "GITHUB_AUTH_APP_URL" }),
    secret: setting.secret({ env: "GITHUB_AUTH_SECRET", generate: 32 }),
    tokenTtl: setting.number({ env: "GITHUB_AUTH_TOKEN_TTL", default: 3600 }),
  },
  exclude: ["**/*.test.ts"],
});
