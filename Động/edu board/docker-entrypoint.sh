#!/bin/sh
set -eu

node --input-type=module <<'EOF'
import fs from 'fs';

const url = process.env.EDUSHARE_AUTH_URL || 'https://edushare.vn-ai.cloud/api/login';
const body = 'window.EDUSHARE_AUTH_URL = ' + JSON.stringify(url) + ';\n';
fs.writeFileSync('/app/public/config.js', body);
EOF

exec node /app/server/index.js
