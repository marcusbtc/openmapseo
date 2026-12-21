module.exports = {
  apps: [
    { name: "openmapseo", script: "scripts/start.mjs", args: "-p 3000", env: { NODE_ENV: "production" } },
  ],
};
