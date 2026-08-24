import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  build: {
    target: "es2022",
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "firebase-auth",
              test: /node_modules[\\/]@firebase[\\/]auth/,
              priority: 25,
            },
            {
              name: "firebase-firestore",
              test: /node_modules[\\/]@firebase[\\/]firestore/,
              priority: 25,
            },
            {
              name: "firebase-core",
              test: /node_modules[\\/](?:@firebase|firebase)/,
              priority: 20,
            },
            {
              name: "mediapipe",
              test: /node_modules[\\/]@mediapipe/,
              priority: 20,
            },
            {
              name: "react",
              test: /node_modules[\\/](?:react|react-dom|scheduler)/,
              priority: 15,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: "node",
  },
});
