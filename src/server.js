import express from 'express';
import helmet from 'helmet';
import cookies from 'cookie-parser';
import limit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import pg from 'pg';

pg.types.setTypeParser(1082, v => v); // keep DATE as YYYY-MM-DD
const { DATABASE_URL, JWT_SECRET, SMTP_HOST, HR_EMAIL, HR_PASSWORD } = process.env;
if (!JWT_SECRET || !HR_PASSWORD) throw new Error('Set JWT_SECRET and HR_PASSWORD');
const db = new pg.Pool({ connectionString: DATABASE_URL });
const mail = nodemailer.createTransport({ host: SMTP_HOST, port: 1025 });
const app = express();
app.use(helmet(), express.json({ limit: '10kb' }), cookies(), express.static('public'));
app.use('/api', limit({ windowMs: 60000, limit: 100 }));

const h = f => (req, res, next) => f(req, res).catch(next);
const fail = (status, message) => Object.assign(new Error(message), { status });
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const cookie = { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === 'true', path: '/api/auth' };
const auth = role => (req, res, next) => {
  try { req.user = jwt.verify((req.headers.authorization || '').slice(7), JWT_SECRET, { algorithms: ['HS256'] }); }
  catch { return res.status(401).json({ error: 'Unauthorized' }); }
  if (role && req.user.role !== role) return res.status(403).json({ error: 'Forbidden' });
  next();
};
async function issue(res, u) {
  const refresh = crypto.randomBytes(32).toString('hex');
  await db.query("INSERT INTO refresh_tokens VALUES($1,$2,now()+interval '7 days')", [sha(refresh), u.id]);
  res.cookie('rt', refresh, { ...cookie, maxAge: 7 * 864e5 });
  res.json({ access: jwt.sign({ id: u.id, role: u.role, name: u.name }, JWT_SECRET, { expiresIn: '15m' }), role: u.role });
}

app.post('/api/auth/login', limit({ windowMs: 15 * 60000, limit: 10 }), h(async (req, res) => {
  const { email = '', password = '' } = req.body;
  const { rows: [u] } = await db.query('SELECT * FROM users WHERE email=$1', [email]);
  if (!u || !(await bcrypt.compare(String(password), u.password_hash))) throw fail(401, 'Invalid credentials');
  await issue(res, u);
}));
app.post('/api/auth/refresh', h(async (req, res) => {
  const { rows: [t] } = await db.query('DELETE FROM refresh_tokens WHERE token_hash=$1 AND expires_at>now() RETURNING user_id', [sha(req.cookies.rt || '')]);
  if (!t) throw fail(401, 'Session expired');
  await issue(res, (await db.query('SELECT * FROM users WHERE id=$1', [t.user_id])).rows[0]);
}));
app.post('/api/auth/logout', h(async (req, res) => {
  await db.query('DELETE FROM refresh_tokens WHERE token_hash=$1', [sha(req.cookies.rt || '')]);
  res.clearCookie('rt', cookie).sendStatus(204);
}));
app.post('/api/employees', auth('hr'), h(async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || String(password || '').length < 8) throw fail(400, 'Name, email, password (8+) required');
  await db.query("INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,'employee')", [name, email, await bcrypt.hash(password, 12)]);
  res.sendStatus(201);
}));

app.get('/api/balances', auth('employee'), h(async (req, res) => {
  res.json((await db.query(`SELECT t.id,t.name,t.annual_quota - COALESCE(SUM(r.days),0)::int AS remaining
    FROM leave_types t LEFT JOIN leave_requests r ON r.leave_type_id=t.id AND r.user_id=$1 AND r.status<>'rejected'
    AND date_part('year',r.from_date)=date_part('year',now()) GROUP BY t.id ORDER BY t.id`, [req.user.id])).rows);
}));
app.get('/api/leaves', auth(), h(async (req, res) => {
  res.json((await db.query(`SELECT r.*,u.name,t.name AS type FROM leave_requests r JOIN users u ON u.id=r.user_id
    JOIN leave_types t ON t.id=r.leave_type_id WHERE $1='hr' OR r.user_id=$2 ORDER BY r.created_at DESC`, [req.user.role, req.user.id])).rows);
}));

app.post('/api/leaves', auth('employee'), h(async (req, res) => {
  const { typeId, from, to, reason = '' } = req.body;
  const valid = d => /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
  if (!valid(from) || !valid(to) || to < from || from.slice(0, 4) !== to.slice(0, 4)) throw fail(400, 'Dates must be valid, ordered, same year');
  const c = await db.connect();
  let days;
  try {
    await c.query('BEGIN');
    await c.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [req.user.id]); // stops double-spending balance
    days = (await c.query(`SELECT count(*)::int n FROM generate_series($1::date,$2::date,'1 day') d
      WHERE extract(isodow FROM d)<6 AND d::date NOT IN(SELECT day FROM holidays)`, [from, to])).rows[0].n;
    if (!days) throw fail(400, 'No working days selected');
    const overlap = await c.query("SELECT 1 FROM leave_requests WHERE user_id=$1 AND status<>'rejected' AND from_date<=$3 AND to_date>=$2", [req.user.id, from, to]);
    if (overlap.rowCount) throw fail(409, 'Overlaps an existing request');
    const { rows: [b] } = await c.query(`SELECT annual_quota-(SELECT COALESCE(SUM(days),0) FROM leave_requests
      WHERE user_id=$1 AND leave_type_id=$2 AND status<>'rejected' AND date_part('year',from_date)=$3) AS left
      FROM leave_types WHERE id=$2`, [req.user.id, typeId, from.slice(0, 4)]);
    if (!b || days > Number(b.left)) throw fail(409, 'Not enough leave balance');
    await c.query('INSERT INTO leave_requests(user_id,leave_type_id,from_date,to_date,days,reason) VALUES($1,$2,$3,$4,$5,$6)', [req.user.id, typeId, from, to, days, String(reason).slice(0, 500)]);
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  mail.sendMail({ from: 'pto@company.local', to: HR_EMAIL, subject: `Leave request: ${req.user.name}`,
    text: `${req.user.name} requested ${days} day(s), ${from} to ${to}. Review it in the dashboard.` }).catch(console.error);
  res.status(201).json({ days });
}));

app.patch('/api/leaves/:id', auth('hr'), h(async (req, res) => {
  const { status } = req.body;
  if (!['approved', 'rejected'].includes(status)) throw fail(400, 'Invalid status');
  const r = await db.query("UPDATE leave_requests SET status=$1,decided_by=$2,decided_at=now() WHERE id=$3 AND status='pending'", [status, req.user.id, Number(req.params.id) || 0]);
  if (!r.rowCount) throw fail(409, 'Request is not pending');
  res.sendStatus(204);
}));
app.use((e, req, res, next) => {
  if (!e.status) console.error(e);
  res.status(e.status || 500).json({ error: e.status ? e.message : 'Server error' });
});
await db.query("INSERT INTO users(name,email,password_hash,role) VALUES('HR',$1,$2,'hr') ON CONFLICT DO NOTHING", [HR_EMAIL, await bcrypt.hash(HR_PASSWORD, 12)]);
app.listen(3000);
