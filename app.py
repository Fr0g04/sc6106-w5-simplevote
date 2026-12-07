from contextlib import closing
import datetime
import os
import sqlite3

from flask import Flask, redirect, render_template, request, url_for

app = Flask(__name__)

DB_PATH = os.getenv("USER_DB_PATH", "user.db")
DEFAULT_CONTRACT_ADDRESS = "0x4c61b5d9782fB26C38CC90388E8EF91187DBd589"
DEFAULT_CHAIN_ID = "11155111"


def init_db():
    with closing(sqlite3.connect(DB_PATH)) as conn, conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                timestamp TEXT NOT NULL
            )
            """
        )


init_db()


@app.route("/", methods=["GET", "POST"])
def index():
    return render_template("index.html")


@app.route("/main", methods=["GET", "POST"])
def main():
    name = request.form.get("q")
    if name is not None and name.strip():
        now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        with closing(sqlite3.connect(DB_PATH)) as conn, conn:
            conn.execute(
                "INSERT INTO user (name, timestamp) VALUES (?, ?)",
                (name.strip(), now),
            )
    return render_template(
        "main.html",
        logs_cleared=request.args.get("logs_cleared") == "1",
    )


@app.get("/simpleVote")
def simple_vote():
    return render_template(
        "simpleVote.html",
        contract_address=os.getenv(
            "SIMPLE_VOTE_CONTRACT_ADDRESS", DEFAULT_CONTRACT_ADDRESS
        ).strip(),
        chain_id=os.getenv("SIMPLE_VOTE_CHAIN_ID", DEFAULT_CHAIN_ID).strip(),
    )


@app.route("/log", methods=["GET", "POST"])
def log():
    with closing(sqlite3.connect(DB_PATH)) as conn:
        rows = conn.execute(
            "SELECT id, name, timestamp FROM user ORDER BY id DESC"
        ).fetchall()
    return render_template("log.html", rows=rows)


@app.post("/log/clear")
def clear_logs():
    with closing(sqlite3.connect(DB_PATH)) as conn, conn:
        conn.execute("DELETE FROM user")
    return redirect(url_for("main", logs_cleared=1), code=303)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "5000")))
