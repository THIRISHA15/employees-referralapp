require("dotenv").config();
const express = require("express");
const session = require("express-session");
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 3000;

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 4000),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: {
    ca: fs.readFileSync(path.join(__dirname, "isrgrootx1.pem"))
  },
  waitForConnections: true,
  connectionLimit: 10
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  name: "referral.sid",
  secret: process.env.SESSION_SECRET || "development-only-change-me",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: false, // Set true when deployed behind HTTPS.
    maxAge: 1000 * 60 * 60 * 4
  }
}));
app.use(express.static(path.join(__dirname, "public")));

function requireLogin(req, res, next) {
  if (!req.session.user) return res.status(401).json({ message: "Please log in." });
  next();
}
function requireAdmin(req, res, next) {
  if (!req.session.user || req.session.user.role !== "admin") {
    return res.status(403).json({ message: "Admin access only." });
  }
  next();
}

app.get("/api/me", (req, res) => {
  res.json({ user: req.session.user || null });
});

// Public client registration. Referral code is checked on the server.
app.post("/api/clients", async (req, res) => {
  try {
    const { clientName, mobile, email, companyName, referralCode } = req.body;
    if (![clientName, mobile, companyName, referralCode].every(v => String(v || "").trim())) {
      return res.status(400).json({ message: "Please complete all required fields." });
    }
    const [employees] = await pool.execute(
      "SELECT id FROM employees WHERE referral_code = ? AND role = 'employee'",
      [String(referralCode).trim().toUpperCase()]
    );
    if (!employees.length) return res.status(400).json({ message: "Invalid employee referral code." });

    await pool.execute(
      `INSERT INTO clients (client_name, mobile, email, company_name, employee_id)
       VALUES (?, ?, ?, ?, ?)`,
      [
        String(clientName).trim(),
        String(mobile).trim(),
        String(email || "").trim() || null,
        String(companyName).trim(),
        employees[0].id
      ]
    );
    res.status(201).json({ message: "Client details submitted successfully." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Unable to submit details right now." });
  }
});

app.post("/api/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const [rows] = await pool.execute(
      "SELECT id, name, email, referral_code, password_hash, role FROM employees WHERE email = ?",
      [email]
    );
    if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash))) {
      return res.status(401).json({ message: "Incorrect email or password." });
    }
    const u = rows[0];
    req.session.user = {
      id: u.id, name: u.name, email: u.email,
      referralCode: u.referral_code, role: u.role
    };
    res.json({ message: "Login successful.", user: req.session.user });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Login failed. Please try again." });
  }
});

app.post("/api/logout", (req, res) => {
  req.session.destroy(() => res.json({ message: "Logged out." }));
});

// Employee can see only their own referral records.
app.get("/api/employee/clients", requireLogin, async (req, res) => {
  if (req.session.user.role !== "employee") {
    return res.status(403).json({ message: "Employee access only." });
  }
  try {
    const [rows] = await pool.execute(
      `SELECT client_name, mobile, email, company_name, status, submitted_at
       FROM clients WHERE employee_id = ? ORDER BY submitted_at DESC`,
      [req.session.user.id]
    );
    res.json({ clients: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load referrals." });
  }
});

// Admin can see all client and employee data.
app.get("/api/admin/summary", requireAdmin, async (req, res) => {
  try {
    const [[{ employeeCount }]] = await pool.query(
      "SELECT COUNT(*) AS employeeCount FROM employees WHERE role = 'employee'"
    );
    const [[{ clientCount }]] = await pool.query(
      "SELECT COUNT(*) AS clientCount FROM clients"
    );
    const [[{ successfulCount }]] = await pool.query(
      "SELECT COUNT(*) AS successfulCount FROM clients WHERE status = 'Successful'"
    );
    const [clients] = await pool.query(
      `SELECT c.id, c.client_name, c.mobile, c.email, c.company_name,
              c.status, c.submitted_at, e.name AS employee_name,
              e.referral_code
       FROM clients c JOIN employees e ON c.employee_id = e.id
       ORDER BY c.submitted_at DESC`
    );
    const [employees] = await pool.query(
      `SELECT e.id, e.name, e.email, e.referral_code,
              COUNT(c.id) AS referral_count,
              SUM(c.status = 'Successful') AS successful_count
       FROM employees e LEFT JOIN clients c ON c.employee_id = e.id
       WHERE e.role = 'employee'
       GROUP BY e.id ORDER BY e.name`
    );
    res.json({
      stats: { employeeCount, clientCount, successfulCount },
      clients,
      employees
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load admin dashboard." });
  }
});

app.patch("/api/admin/clients/:id/status", requireAdmin, async (req, res) => {
  const allowed = ["Pending", "Contacted", "Successful", "Rejected"];
  const status = req.body.status;
  if (!allowed.includes(status)) return res.status(400).json({ message: "Invalid status." });
  try {
    const [result] = await pool.execute(
      "UPDATE clients SET status = ? WHERE id = ?",
      [status, req.params.id]
    );
    if (!result.affectedRows) return res.status(404).json({ message: "Client not found." });
    res.json({ message: "Client status updated." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not update status." });
  }
});

// Admin creates employee accounts and unique referral codes.
app.post("/api/admin/employees", requireAdmin, async (req, res) => {
  const { name, email, password, referralCode } = req.body;
  if (![name, email, password, referralCode].every(v => String(v || "").trim())) {
    return res.status(400).json({ message: "Complete all employee fields." });
  }
  if (String(password).length < 8) {
    return res.status(400).json({ message: "Password must be at least 8 characters." });
  }
  try {
    const hash = await bcrypt.hash(password, 12);
    await pool.execute(
      `INSERT INTO employees (name, email, referral_code, password_hash, role)
       VALUES (?, ?, ?, ?, 'employee')`,
      [name.trim(), email.trim().toLowerCase(), referralCode.trim().toUpperCase(), hash]
    );
    res.status(201).json({ message: "Employee account created." });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "Email or referral code already exists." });
    }
    console.error(err);
    res.status(500).json({ message: "Could not create employee." });
  }
});

app.listen(PORT, () => console.log(`Referral app running at http://localhost:${PORT}`));
