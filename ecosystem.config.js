const path = require('path');

const root = __dirname;

/** PM2 — backend + frontend (funciona em /var/www/provix e /var/www/html/provix) */
module.exports = {
  apps: [
    {
      name: 'provix-backend',
      cwd: path.join(root, 'apps/backend'),
      script: 'dist/main.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '500M',
      env: {
        NODE_ENV: 'production',
      },
    },
    {
      name: 'provix-frontend',
      cwd: path.join(root, 'apps/frontend'),
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3000',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '500M',
      env: {
        NODE_ENV: 'production',
      },
    },
    {
      name: 'olt-service',
      cwd: path.join(root, 'olt-service'),
      script: path.join(root, 'olt-service/.venv/bin/python3'),
      args: 'app.py',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '200M',
    },
  ],
};
