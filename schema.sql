CREATE TABLE users(id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
 password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN('employee','hr')));
CREATE TABLE leave_types(id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, annual_quota INT NOT NULL);
CREATE TABLE holidays(day DATE PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE leave_requests(id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users,
 leave_type_id INT NOT NULL REFERENCES leave_types, from_date DATE NOT NULL, to_date DATE NOT NULL,
 days INT NOT NULL CHECK(days>0), reason TEXT, status TEXT NOT NULL DEFAULT 'pending'
 CHECK(status IN('pending','approved','rejected')), decided_by INT REFERENCES users,
 decided_at TIMESTAMPTZ, created_at TIMESTAMPTZ DEFAULT now(), CHECK(to_date>=from_date));
CREATE TABLE refresh_tokens(token_hash TEXT PRIMARY KEY, user_id INT NOT NULL REFERENCES users ON DELETE CASCADE,
 expires_at TIMESTAMPTZ NOT NULL);
INSERT INTO leave_types(name,annual_quota) VALUES('Annual',18),('Sick',10),('Casual',8);
INSERT INTO holidays VALUES('2027-01-26','Republic Day'),('2027-08-15','Independence Day'),('2027-10-02','Gandhi Jayanti');
