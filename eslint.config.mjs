import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  { rules: { "@typescript-eslint/no-unused-vars": ["warn", { ignoreRestSiblings: true }] } },
  // CommonJS Node scripts (require hooks, seed generator) must use require().
  {
    files: ["scripts/**/*.cjs", "scripts/**/*.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Capacitor native shells (generated Gradle/Xcode projects and synced web assets).
    "android/**",
    "ios/**",
    "mobile/**",
    // Cloudflare build output.
    ".open-next/**",
    ".wrangler/**",
  ]),
]);

export default eslintConfig;
