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
  const opts = {
    host: process.env.MYSQL_HOST || 'localhost',
    port: parseInt(process.env.MYSQL_PORT || '3306', 10),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || 'ocr_statements',
    multipleStatements: true,
  };

  let conn;
  try {
    conn = await mysql.createConnection(opts);
  } catch (err) {
    const isAccessDenied = err.code === 'EACCES' || err.code === 'ER_ACCESS_DENIED_ERROR' || err.errno === 1045;
    const msg = err.code === 'ECONNREFUSED'
      ? 'MySQL server not reachable. Is MySQL running?'
      : isAccessDenied
        ? 'Access denied. Check MYSQL_USER and MYSQL_PASSWORD in .env, and that the user can connect from this host.'
        : err.message || String(err);
    console.error('Connection failed:', msg);
    console.error('Attempted: %s@%s:%s/%s', opts.user, opts.host, opts.port, opts.database);
    if (err.code === 'ER_BAD_DB_ERROR') {
      console.error('Create the database first: CREATE DATABASE ' + opts.database + ';');
    }
    throw err;
  }

  const migrationsDir = path.join(__dirname, 'migrations');
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await conn.query(sql);
    console.log('Ran migration:', file);
  }

  await conn.end();
  console.log('Migrations complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
