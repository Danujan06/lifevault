import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // The Claude connector must never be able to read secrets: it may not import decryption, files,
  // the vault, memos (secure bodies), auth, Google or the raw store. It reads through the timeline
  // services only. tests/mcp-canary.test.ts checks the output too. Loosening this needs a review.
  {
    files: ["src/server/mcp/**", "src/app/api/mcp/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^(@/server/|(\\.\\.?/)+(server/)?)(crypto|files|vault|memos|auth|google|store)(/|$)",
              message: "The Claude connector may not touch secrets, files or raw rows. Use a timeline service.",
            },
          ],
        },
      ],
      // Dynamic import() and require() would get round the ban above.
      "no-restricted-syntax": [
        "error",
        { selector: "ImportExpression", message: "No dynamic import() in the Claude connector: use a static, checked import." },
        { selector: "CallExpression[callee.name='require']", message: "No require() in the Claude connector: use a static, checked import." },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
