import next from "eslint-config-next";

const config = [
  { ignores: [".next/**", "node_modules/**", "drizzle/**", "data/**", "playwright-report/**"] },
  ...next,
];

export default config;
