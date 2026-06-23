const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const projectRoot = path.resolve(__dirname, '..');
const requireFromRoot = createRequire(path.join(projectRoot, 'package.json'));
const envPath = path.join(projectRoot, '.env');
const envExamplePath = path.join(projectRoot, '.env.example');

// Default env values (used if .env missing or to ensure all keys exist)
const DEFAULTS = {
  MYSQL_HOST: 'localhost',
  MYSQL_PORT: '3306',
  MYSQL_USER: 'root',
  MYSQL_PASSWORD: '',
  MYSQL_DATABASE: 'ocr_statements',
  UPLOAD_DIR: './data/uploads',
  ARTIFACTS_DIR: './data/artifacts',
  RETENTION_DAYS: '90',
  DEBUG_ARTIFACTS: 'false',
};

// const logger = require('pino')({level: process.env.LEVEL || 'info'}, process.stderr);
// debuglog(logger, {
//   levels: ['info', 'debug', 'warn', 'trace', 'error', 'fatal'],
//   format: 'logfmt'
// });

function ensureEnv() {
  const env = { ...DEFAULTS };
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split('\n');
    for (const line of lines) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
    }
  }
  const comment = '# MySQL and storage – edit .env to match your setup\n';
  const content = comment + Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n') + '\n';
  fs.writeFileSync(envPath, content, 'utf8');
  Object.assign(process.env, env);
  console.log('Environment set in .env.');
}

async function main() {
  ensureEnv();

  const mysql = requireFromRoot('mysql2/promise');
  const dbName = process.env.MYSQL_DATABASE || 'ocr_statements';
  const opts = {
    host: process.env.MYSQL_HOST || 'localhost',
    port: parseInt(process.env.MYSQL_PORT || '3306', 10),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
    multipleStatements: true,
  };

  console.log('Connecting to MySQL at', opts.host + ':' + opts.port, 'as', opts.user, '...');
  let conn;
  try {
    conn = await mysql.createConnection(opts);
  } catch (err) {
    const code = err.code || err.errno;
    const msg = code === 'ECONNREFUSED' || code === 'ENOTFOUND'
      ? 'MySQL is not running. Start MySQL, then run: npm run db:setup'
      : err.errno === 1045
        ? 'Access denied. Set MYSQL_USER and MYSQL_PASSWORD in .env'
        : (err.message && err.message !== 'Error' ? err.message : 'Cannot connect. Is MySQL running?');
    console.error('Connection failed:', msg);
    process.exit(1);
  }

  console.log('Creating database:', dbName);
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\``);
  await conn.changeUser({ database: dbName });
  await conn.end();

  console.log('Running migrations...');
  const migrationsDir = path.join(__dirname, 'migrations');
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  conn = await mysql.createConnection({
    ...opts,
    database: dbName,
    multipleStatements: true,
  });
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await conn.query(sql);
    console.log('  Ran', file);
  }
  await conn.end();
  console.log('Done. Database is ready.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
