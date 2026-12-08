const ensureEnv = (arr) => arr.every((x) => process.env[x] !== undefined);

const isGithub = ensureEnv([
  "GITHUB_ENV",
  "GITHUB_REPOSITORY_OWNER",
  "GITHUB_HEAD_REF",
  "GITHUB_API_URL",
  "GITHUB_REPOSITORY",
  "GITHUB_SERVER_URL"
]);

if(isGithub) {
  console.warn("[WARN] Running this bot using Github is not recommended");
}

console.info("[INFO] Starting the bot...")

import("./dist/index.js");
