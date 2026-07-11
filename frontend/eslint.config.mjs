import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    rules: {
      // We fetch data on mount via useEffect + async loaders that set loading
      // state. That's a legitimate "sync React with an external system" pattern
      // here; the rule's cascading-render warning does not apply.
      "react-hooks/set-state-in-effect": "off",
    },
  },
]);

export default eslintConfig;
