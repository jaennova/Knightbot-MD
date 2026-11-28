// Configuración de pm2 para Termux / servidores pequeños.
// Uso:  pm2 start ecosystem.config.js
const fs = require('fs')
const path = require('path')

// pm2 no crea los directorios de logs por sí solo.
fs.mkdirSync(path.join(__dirname, 'logs'), { recursive: true })

module.exports = {
  apps: [
    {
      name: 'knightbot',
      script: 'index.js',
      cwd: __dirname,
      node_args: '--max-old-space-size=512',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '450M',
      restart_delay: 5000,
      max_restarts: 50,
      kill_timeout: 5000,
      out_file: './logs/out.log',
      error_file: './logs/error.log',
      merge_logs: true,
      time: true,
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
}
