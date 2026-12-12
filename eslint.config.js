import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "apps/web/public/assets/polyfork/**",
    ],
  },
  ...tseslint.configs.recommended,
);
