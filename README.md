# Employee Referral Portal (MVP)

## Stack
- Frontend: HTML, CSS, browser JavaScript
- Backend: Node.js + Express
- Database: MySQL

## 1. Requirements
Install Node.js (LTS) and MySQL Server / MySQL Workbench.

## 2. Create the database
1. Open MySQL Workbench.
2. Open `schema.sql`.
3. Run the complete script. It creates the `employee_referral` database and its two tables.

## 3. Configure the app
1. Open this project folder in VS Code.
2. Copy `.env.example` and rename the copy to `.env`.
3. Put your actual MySQL password in `DB_PASSWORD`.
4. Change `SESSION_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.

## 4. Install and start
Open a terminal in this folder and run:

```bash
npm install
npm run seed
npm start
```

Open http://localhost:3000

## 5. Demo workflow
1. Log in as admin using the email/password in `.env`.
2. In the Admin Dashboard, create an employee with a unique referral code, e.g. `EMP001`.
3. Log out.
4. Submit the public Client Registration form using `EMP001`.
5. Log in as that employee using the employee email/password you created.
6. The employee sees only their own referrals.
7. Log back in as admin to see all clients and update client status.

## Important
- This is a local learning/demo MVP, not a production-ready deployment.
- The default Express session store is in-memory. Use a persistent session store in production.
- Use HTTPS, secure cookies, CSRF protection, rate limiting, input validation, backups, and a proper production session store before deployment.
- Never upload `.env` or share passwords. Do not use the sample admin password in a real deployment.
- Only collect client details with appropriate notice/consent and restrict access to authorized staff.
