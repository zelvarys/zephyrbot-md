module.exports = {
  apps: [
    {
      name: 'zephyrbot-md',
      cwd: __dirname,
      script: 'index.ts',
      interpreter: 'node',
      node_args: '-r ts-node/register/transpile-only',
      autorestart: true,
      restart_delay: 5000,
      max_restarts: 20,
      kill_timeout: 5000,
      watch: false,
      time: true
    }
  ]
};
