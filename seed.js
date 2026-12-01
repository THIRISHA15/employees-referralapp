require("dotenv").config();
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");

async function main() {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
  });

  const name = process.env.ADMIN_NAME || "Startup Admin";
  const email = (process.env.ADMIN_EMAIL || "admin@example.com").toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "Admin@12345";
  const hash = await bcrypt.hash(password, 12);

  await db.execute(
    `INSERT INTO employees (name, email, referral_code, password_hash, role)
     VALUES (?, ?, 'ADMIN001', ?, 'admin')
     ON DUPLICATE KEY UPDATE name = VALUES(name), password_hash = VALUES(password_hash), role = 'admin'`,
    [name, email, hash]
  );

  console.log("Admin account ready:");
  console.log("Email:", email);
  console.log("Password:", password);
  console.log("Change the default password before using this outside a local demo.");
  await db.end();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
