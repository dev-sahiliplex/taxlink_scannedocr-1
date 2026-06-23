# Install MySQL on Windows

## Option 1: Official installer (recommended)

1. **Download** the MySQL installer:
   - **MySQL Installer (includes server):** https://dev.mysql.com/downloads/installer/
   - Choose **Windows (x86, 64-bit), MSI Installer** (e.g. `mysql-installer-community-8.0.xx.0.msi`).
   - You can use “No thanks, just start my download” if you don’t want to log in.

2. **Run** the downloaded `.msi` and follow the wizard:
   - Choose **Developer Default** or **Server only**.
   - Complete the steps; when asked, set a **root password** (remember it for `.env`).
   - Allow **Start the MySQL Server at System Startup** so it runs automatically.
   - Finish the installation.

3. **Check** that MySQL is running:
   - Open **Services** (Win + R → `services.msc` → Enter).
   - Find **MySQL** or **MySQL80** (or similar) and confirm status is **Running**. Start it if needed.

4. **Configure the project:**
   - In your project folder, open `.env`.
   - Set `MYSQL_PASSWORD=` to the root password you set (leave empty only if you set no password).
   - Save the file.

5. **Create database and tables:**
   ```powershell
   npm run db:setup
   ```

## Option 2: Windows Package Manager (winget)

If you have **winget** (Windows Package Manager):

```powershell
winget install Oracle.MySQL --accept-package-agreements --accept-source-agreements
```

Then start the MySQL service (e.g. from Services or Start menu), set `MYSQL_PASSWORD` in `.env` if you set one during install, and run:

```powershell
npm run db:setup
```

## After MySQL is installed

- Start MySQL (Services or Start menu).
- Set `MYSQL_PASSWORD` in `.env` if you use a password.
- Run: `npm run db:setup`
