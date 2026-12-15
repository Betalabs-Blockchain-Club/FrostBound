import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "apps/web/public/assets/polyfork/**",
      "apps/web/polyfork-source/**",
      "contracts/artifacts/**",
      "contracts/cache/**",
      "contracts/types/**",
    ],
  },
  ...tseslint.configs.recommended,
);
