const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.resolve(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath);

function initDB() {
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            // Таблиця users
            db.run(`CREATE TABLE IF NOT EXISTS users (
                telegram_id INTEGER PRIMARY KEY,
                age INTEGER,
                weight REAL,
                height REAL,
                sex TEXT,
                activity_level TEXT,
                bmr REAL,
                tdee REAL,
                goal TEXT
            )`, (err) => {
                if (err) reject(err);
                else {
                    // Перевірка чи є колонка goal (якщо таблиця вже існує)
                    db.run(`ALTER TABLE users ADD COLUMN goal TEXT`, (err) => {
                        // Ігноруємо помилку, якщо колонка вже є
                        resolve();
                    });
                }
            });

            // Таблиця meals
            db.run(`CREATE TABLE IF NOT EXISTS meals (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                raw_text TEXT,
                calories_estimated REAL DEFAULT 0,
                notes TEXT,
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(user_id) REFERENCES users(telegram_id)
            )`, (err) => {
                if (err) {
                    reject(err);
                }
            });
        });
    });
}

function saveUser(user) {
    return new Promise((resolve, reject) => {
        const query = `INSERT OR REPLACE INTO users (telegram_id, age, weight, height, sex, activity_level, bmr, tdee, goal)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        db.run(query, [
            user.telegram_id,
            user.age,
            user.weight,
            user.height,
            user.sex,
            user.activity_level,
            user.bmr,
            user.tdee,
            user.goal
        ], (err) => {
            if (err) reject(err);
            else resolve();
        });
    });
}

function getUser(telegram_id) {
    return new Promise((resolve, reject) => {
        db.get(`SELECT * FROM users WHERE telegram_id = ?`, [telegram_id], (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

function addMeal(user_id, raw_text, calories = 0, notes = null) {
    return new Promise((resolve, reject) => {
        const query = `INSERT INTO meals (user_id, raw_text, calories_estimated, notes) VALUES (?, ?, ?, ?)`;
        db.run(query, [user_id, raw_text, calories, notes], (err) => {
            if (err) reject(err);
            else resolve();
        });
    });
}

function getTodayMeals(user_id) {
    return new Promise((resolve, reject) => {
        const query = `
            SELECT * FROM meals 
            WHERE user_id = ? 
            AND date(timestamp, '+3 hours') = date('now', '+3 hours')
        `;
        db.all(query, [user_id], (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

module.exports = {
    initDB,
    saveUser,
    getUser,
    addMeal,
    getTodayMeals
};
