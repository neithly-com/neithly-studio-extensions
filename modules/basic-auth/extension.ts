// What the SDK reads to write the plans (ADR 0051); the tool reads extension.json and plans/.
import { defineExtension, setting } from "@repo/extension-sdk";

export default defineExtension({
  id: "neithly-com/basic-auth",
  name: "Basic Auth",
  version: "2.0.0",
  targets: ["nestjs"],
  settings: {
    registration: setting.boolean({
      default: true,
      label: { en: "Let people sign up", fr: "Laisser les gens s'inscrire" },
    }),
    secret: setting.secret({ env: "BASIC_AUTH_SECRET", generate: 32 }),
    tokenTtl: setting.number({ env: "BASIC_AUTH_TOKEN_TTL", default: 3600 }),
    passwordPage: setting.string({
      env: "BASIC_AUTH_PASSWORD_PAGE",
      default: "",
      label: {
        en: "Address of your password page, for access links",
        fr: "Adresse de votre page de mot de passe, pour les liens d'accès",
      },
    }),
  },
  include: { "src/register.route.ts": ({ settings }) => settings.registration },
  exclude: ["**/*.test.ts", "witness/**"],
});
