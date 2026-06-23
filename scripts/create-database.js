const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const projectRoot = path.resolve(__dirname, '..');
const requireFromRoot = createRequire(path.join(projectRoot, 'package.json'));

// Load .env
const envPath = path.join(projectRoot, '.env');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  for (const line of envContent.split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (m) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
  }
}

const mysql = requireFromRoot('mysql2/promise');

async function main() {
  const dbName = process.env.MYSQL_DATABASE || 'ocr_statements';
  const opts = {
    host: process.env.MYSQL_HOST || 'localhost',
    port: parseInt(process.env.MYSQL_PORT || '3306', 10),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
    multipleStatements: true,
  };

  try {
    const conn = await mysql.createConnection(opts);
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\``);
    await conn.end();
    console.log('Database created (or already exists):', dbName);
  } catch (err) {
    if (err.code === 'ECONNREFUSED') {
      console.error('MySQL server not reachable. Is MySQL running?');
    } else if (err.code === 'ER_ACCESS_DENIED_ERROR' || err.errno === 1045) {
      console.error('Access denied. Check MYSQL_USER and MYSQL_PASSWORD in .env');
    } else {
      console.error(err.message);
    }
    process.exit(1);
  }
}

main();
