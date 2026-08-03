import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [".next/**", "next-env.d.ts", "node_modules/**"],
  },
  {
    rules: {
      // Three.js scenes attach many props; spreading is intentional there.
      "react/jsx-props-no-spreading": "off",
    },
  },
];

export default config;
