#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
MySQL backup script — column-statistics explicitly disabled and SSH remote dump
for the task-bot connection.

What changed compared to your previous script:
- ALWAYS add --column-statistics=0 to avoid information_schema.COLUMN_STATISTICS errors.
- Support remote mysqldump over SSH (streaming remote mysqldump stdout to local file).
  Uses sshpass for password-based SSH automation; if sshpass is missing the script
  will log an error and skip that connection.
- Log full mysqldump stderr to the run log for debugging.
- Keep temporary dump files when failed for inspection (do NOT auto-delete).
- Credentials left as you provided (consider moving secrets to env vars).
"""

from __future__ import annotations
import os
import subprocess
import datetime
import logging
import shlex
import ssl
import smtplib
from email.message import EmailMessage
from html import escape
from typing import Dict, List, Tuple, Any
import shutil

# ========= CONFIG (VPS) - PLEASE REVIEW =========
MYSQLDUMP = "/usr/bin/mysqldump"  # remote host will also use this path when running via SSH
BASE_BACKUP_DIR = "/var/backups/mysql"
MIN_BYTES_OK = 200  # treat smaller as failed/empty (adjust if you legitimately have tiny DBs)

SOFTWARE_NAMES = {
    "u221987201_travel_main": "Travel",
    "code_genrator": "Code Generator",
    "task_manager": "Task Bot",
    "u221987201_flights": "Flight",
}

# CONNECTION PROFILES
# NOTE: task-bot connects locally since the script runs on the same server
CONNECTIONS = [
    {
        "name": "task-bot",
        "host": "localhost",  # running locally on the same server
        "port": 3306,
        "user": "botuser",
        "password": "strongpass",
        "databases": ["task_manager"],
        # No SSH needed - script runs on the same server as the database
    },
    {
        "name": "travel-manage",
        "host": "srv1674.hstgr.io",  # TCP host you previously used
        "port": 3306,
        "user": "u221987201_travel",
        "password": "Pfepl@786",
        "databases": ["u221987201_travel_main"],
        # No SSH here - we'll run mysqldump locally (so it will open a TCP connection)
    },
    {
        "name": "flights-db",
        "host": "srv1674.hstgr.io",
        "port": 3306,
        "user": "u221987201_flightshayan",
        "password": "ShayanFlight@123",
        "databases": ["u221987201_flightsystem"],
    },
]

# Email (Gmail with 2-Step Verification + App Password)
EMAIL_ENABLED = True
SMTP_FROM = "harshsav18@gmail.com"
SMTP_TO = ["savharsh18@gmail.com"]
SMTP_CC = []  # optional CC list
SMTP_APP_PASSWORD = "ineuwtfmviqnlmlv"
SMTP_HOST = "smtp.gmail.com"
SMTP_PORT = 587
# ================================================

# ----------------- Utilities -----------------
def month_folder_name(dt: datetime.datetime) -> str:
    return f"{dt.strftime('%B')} DB Backup"

def ensure_dir(path: str) -> None:
    os.makedirs(path, exist_ok=True)

def file_stamp() -> str:
    return datetime.datetime.now().strftime("%Y-%m-%d_%H-%M-%S")

def pretty_stamp() -> str:
    now = datetime.datetime.now()
    return f"({now.strftime('%d_%B_%Y')})_({now.strftime('%I_%M_%p')})"

def _conn_label(conn: Dict[str, Any]) -> str:
    if conn.get("name"):
        return str(conn["name"]).replace(":", "-")
    host = str(conn.get("host", "localhost")).replace(":", "-")
    port = str(conn.get("port", 3306)).replace(":", "-")
    user = str(conn.get("user", "user")).replace(":", "-")
    return f"{user}@{host}-{port}"

# ----------------- Logging -----------------
def setup_logger(run_dir: str, run_stamp: str) -> logging.Logger:
    logger = logging.getLogger("mysql_backup")
    logger.setLevel(logging.DEBUG)
    # remove old handlers
    if logger.handlers:
        for h in logger.handlers[:]:
            logger.removeHandler(h)

    fmt = logging.Formatter("%(asctime)s | %(levelname)-7s | %(message)s",
                            datefmt="%Y-%m-%d %H:%M:%S")

    sh = logging.StreamHandler()
    sh.setLevel(logging.INFO)
    sh.setFormatter(fmt)
    logger.addHandler(sh)

    ensure_dir(run_dir)
    fh_path = os.path.join(run_dir, f"backup-run-{run_stamp}.log")
    fh = logging.FileHandler(fh_path, encoding="utf-8")
    fh.setLevel(logging.DEBUG)
    fh.setFormatter(fmt)
    logger.addHandler(fh)

    logger.debug("Logger initialized. Log file: %s", fh_path)
    return logger

# ----------------- SSH helpers -----------------
def _sshpass_available() -> bool:
    return shutil.which("sshpass") is not None

def _build_remote_mysqldump_command(remote_mysqldump: str, db_user: str, db_pass: str, db_name: str) -> str:
    """
    Returns a remote shell command string to run on the SSH host which executes mysqldump.
    We set MYSQL_PWD in the remote environment so the password is not echoed by mysqldump
    (note: MYSQL_PWD usage is deprecated but commonly used for non-interactive scripts).
    We explicitly disable column-statistics to avoid information_schema errors.
    """
    # quote user / db values for safety
    ru = shlex.quote(db_user)
    rp = shlex.quote(db_pass)
    rd = shlex.quote(db_name)
    md = shlex.quote(remote_mysqldump)
    # Use host=127.0.0.1 to ensure local connection on remote machine (use socket/local if needed)
    # Add --column-statistics=0 to suppress column statistics queries that cause unknown-table issues.
    cmd = (
        f"MYSQL_PWD={rp} {md} --no-defaults --user={ru} "
        f"--host=localhost --port=3306 --column-statistics=0 "
        f"--no-tablespaces "
        f"--databases {rd} "
        f"--single-transaction --quick --skip-lock-tables"
    )
    return cmd

def run_remote_mysqldump_via_ssh(ssh_host: str, ssh_user: str, ssh_password: str,
                                 remote_cmd: str, tmp_sql: str, logger: logging.Logger,
                                 ssh_connect_timeout: int = 10) -> Tuple[int, str]:
    """
    Uses sshpass + ssh to run remote_cmd on ssh_host as ssh_user and writes stdout to tmp_sql.
    Returns (returncode, stderr_text). If sshpass is missing returns (1, message).
    """
    if not _sshpass_available():
        msg = "sshpass not found on system; cannot perform password-based SSH. Install sshpass or use SSH keys."
        logger.error(msg)
        return 1, msg

    # Build ssh command array
    ssh_command = [
        "sshpass", "-p", ssh_password,
        "ssh",
        "-o", "StrictHostKeyChecking=no",
        "-o", f"ConnectTimeout={ssh_connect_timeout}",
        f"{ssh_user}@{ssh_host}",
        remote_cmd
    ]

    logger.debug("Running remote ssh command (sshpass masked): %s ...", " ".join(["sshpass", "-p", "******"] + ssh_command[3:]))
    try:
        with open(tmp_sql, "wb") as out_f:
            proc = subprocess.run(ssh_command, stdout=out_f, stderr=subprocess.PIPE, timeout=600)
        stderr_text = (proc.stderr or b"").decode(errors="ignore")
        logger.debug("Remote ssh returncode=%s", proc.returncode)
        return proc.returncode, stderr_text
    except subprocess.TimeoutExpired:
        msg = "SSH remote mysqldump timed out"
        logger.exception(msg)
        return 1, msg
    except Exception as e:
        logger.exception("SSH remote mysqldump error: %s", e)
        return 1, str(e)

# ----------------- Local mysqldump runner -----------------
def run_local_mysqldump(mysqldump_path: str, conn: Dict[str, Any], db_name: str, tmp_sql: str, logger: logging.Logger) -> Tuple[int, str]:
    """
    Run mysqldump locally to connect to remote MySQL via TCP (host/port from conn).
    Always adds --column-statistics=0 to avoid server/client mismatch problems.
    Returns (returncode, stderr_text).
    """
    args = [
        mysqldump_path,
        "--no-defaults",
        f"--host={conn.get('host', '127.0.0.1')}",
        f"--port={conn.get('port', 3306)}",
        f"--user={conn.get('user')}",
        "--column-statistics=0",
        "--no-tablespaces",
        "--databases", db_name,
        "--single-transaction", "--quick", "--skip-lock-tables",
        f"--result-file={tmp_sql}",
    ]

    if conn.get("password"):
        # For local run we keep --password= form (we sanitize logs)
        args.append(f"--password={conn['password']}")

    logger.debug("Running local mysqldump (sanitized): %s", sanitize_cmd_for_log(args))
    try:
        proc = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=300)
        stderr_text = (proc.stderr or b"").decode(errors="ignore")
        return proc.returncode, stderr_text
    except subprocess.TimeoutExpired:
        logger.exception("Local mysqldump timed out for %s@%s:%s/%s", conn.get("user"), conn.get("host"), conn.get("port"), db_name)
        return 1, "mysqldump timeout"
    except Exception as e:
        logger.exception("Local mysqldump error: %s", e)
        return 1, str(e)

def sanitize_cmd_for_log(args: List[Any]) -> str:
    safe = []
    for a in args:
        if isinstance(a, str) and a.startswith("--password="):
            safe.append("--password=******")
        else:
            safe.append(str(a))
    return " ".join(safe)

# ----------------- Dump single DB -----------------
def dump_one(conn: Dict[str, Any], db_name: str, run_dir: str, run_stamp: str, logger: logging.Logger) -> Dict[str, Any]:
    """Dump a single database. Supports optional SSH remote execution for the connection."""
    logger.info("Start dump: connection=%s db=%s", _conn_label(conn), db_name)
    conn_dir = os.path.join(run_dir, _conn_label(conn))
    ensure_dir(conn_dir)
    logger.debug("Connection dir: %s", conn_dir)

    final_sql = os.path.join(conn_dir, f"{db_name}-{run_stamp}.sql")
    tmp_sql = os.path.join(conn_dir, f"{db_name}-{run_stamp}.tmp.sql")

    # Remove old leftovers
    for p in (final_sql, tmp_sql):
        if os.path.exists(p):
            try:
                os.remove(p)
                logger.debug("Removed leftover file: %s", p)
            except Exception:
                logger.exception("Failed cleaning leftover file: %s", p)

    row_time = pretty_stamp()

    # If connection defines 'ssh', run remote mysqldump via SSH
    ssh_conf = conn.get("ssh")
    if ssh_conf:
        ssh_host = ssh_conf.get("ssh_host")
        ssh_user = ssh_conf.get("ssh_user")
        ssh_password = ssh_conf.get("ssh_password")
        remote_mysqldump = ssh_conf.get("remote_mysqldump", MYSQLDUMP)
        if not ssh_host or not ssh_user or not ssh_password:
            logger.error("SSH configuration incomplete for connection %s — skipping", _conn_label(conn))
            return {"software": SOFTWARE_NAMES.get(db_name, db_name), "db": db_name, "status": "FAILED (ssh config incomplete)", "time": row_time, "file": ""}

        # Build remote command that will run on SSH host
        remote_cmd = _build_remote_mysqldump_command(remote_mysqldump, conn.get("user"), conn.get("password", ""), db_name)
        retcode, stderr_text = run_remote_mysqldump_via_ssh(ssh_host, ssh_user, ssh_password, remote_cmd, tmp_sql, logger)
        logger.debug("Remote mysqldump stderr (truncated): %s", (stderr_text or "")[:2000])
    else:
        # Local run (mysqldump on this VPS)
        if not os.path.exists(MYSQLDUMP):
            logger.error("mysqldump binary not found at %s; skipping dump for %s", MYSQLDUMP, db_name)
            return {"software": SOFTWARE_NAMES.get(db_name, db_name), "db": db_name, "status": "FAILED (mysqldump missing)", "time": row_time, "file": ""}

        retcode, stderr_text = run_local_mysqldump(MYSQLDUMP, conn, db_name, tmp_sql, logger)
        logger.debug("Local mysqldump stderr (truncated): %s", (stderr_text or "")[:2000])

    # Log detailed info
    if retcode != 0:
        logger.warning("mysqldump returned non-zero exit code %s for %s. Full stderr (truncated):", retcode, db_name)
        logger.warning("%s", (stderr_text or "(no stderr)").strip())

    size = os.path.getsize(tmp_sql) if os.path.exists(tmp_sql) else 0
    logger.info("Dump finished for %s (size=%d bytes, returncode=%s)", db_name, size, retcode)

    # If dump failed or too small, keep the tmp file for inspection and return FAILED
    if retcode != 0 or size < MIN_BYTES_OK:
        if size < MIN_BYTES_OK:
            logger.warning("Dump looks too small (<%d bytes) for %s: %d bytes", MIN_BYTES_OK, db_name, size)
        if os.path.exists(tmp_sql):
            logger.info("Keeping temporary dump for inspection: %s", tmp_sql)
        return {"software": SOFTWARE_NAMES.get(db_name, db_name), "db": db_name, "status": "FAILED", "time": row_time, "file": ""}

    # Promote tmp to final
    try:
        os.replace(tmp_sql, final_sql)
        logger.info("Promoted tmp dump to final file: %s", final_sql)
    except Exception as e:
        logger.exception("Failed to promote tmp dump to final for %s: %s", db_name, e)
        return {"software": SOFTWARE_NAMES.get(db_name, db_name), "db": db_name, "status": "FAILED (promote error)", "time": row_time, "file": ""}

    return {"software": SOFTWARE_NAMES.get(db_name, db_name), "db": db_name, "status": "SUCCESS", "time": row_time, "file": final_sql}

# ----------------- Email rendering and send -----------------
def render_email_table(rows: List[Dict[str, Any]]) -> Tuple[str, str]:
    lines = ["MySQL backup report", f"Run time: {pretty_stamp()}", "", "Backup details:", ""]
    for r in rows:
        lines += [f"Software: {r['software']}", f"Database: {r['db']}", f"Status  : {r['status']}", f"Time    : {r['time']}", f"File    : {r['file'] or '-'}", ""]
    text_body = "\n".join(lines)

    row_html = []
    for r in rows:
        status_color = "#16a34a" if r["status"] == "SUCCESS" else "#dc2626"
        row_html.append(
            "<tr>"
            f"<td style='padding:8px;border:1px solid #e5e7eb'>{escape(r['software'])}</td>"
            f"<td style='padding:8px;border:1px solid #e5e7eb'>{escape(r['db'])}</td>"
            f"<td style='padding:8px;border:1px solid #e5e7eb;color:{status_color};font-weight:600'>{escape(r['status'])}</td>"
            f"<td style='padding:8px;border:1px solid #e5e7eb'>{escape(r['time'])}</td>"
            f"<td style='padding:8px;border:1px solid #e5e7eb'><code>{escape(r['file'] or '-')}</code></td>"
            "</tr>"
        )
    html_body = f"""
    <div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#111827">
      <h2 style="margin:0 0 8px 0">MySQL backup report</h2>
      <div style="margin:0 0 16px 0">Run time: {escape(pretty_stamp())}</div>
      <div style="margin:0 0 8px 0;font-weight:600">Backup details:</div>
      <table style="border-collapse:collapse;min-width:700px">
        <thead>
          <tr style="background:#f3f4f6">
            <th style="text-align:left;padding:8px;border:1px solid #e5e7eb">Software</th>
            <th style="text-align:left;padding:8px;border:1px solid #e5e7eb">Database</th>
            <th style="text-align:left;padding:8px;border:1px solid #e5e7eb">Status</th>
            <th style="text-align:left;padding:8px;border:1px solid #e5e7eb">Time of backup</th>
            <th style="text-align:left;padding:8px;border:1px solid #e5e7eb">File</th>
          </tr>
        </thead>
        <tbody>
          {''.join(row_html)}
        </tbody>
      </table>
    </div>
    """.strip()
    return text_body, html_body

def send_email(text_body: str, html_body: str, logger: logging.Logger):
    if not EMAIL_ENABLED:
        logger.info("EMAIL_ENABLED is False — skipping email send.")
        return
    logger.info("Preparing to send email report to: %s (cc: %s)", SMTP_TO, SMTP_CC or [])
    msg = EmailMessage()
    msg["From"] = SMTP_FROM
    msg["To"] = ", ".join(SMTP_TO)
    if SMTP_CC:
        msg["Cc"] = ", ".join(SMTP_CC)
    msg["Subject"] = f"MySQL backup report - {pretty_stamp()}"
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    recipients = SMTP_TO + (SMTP_CC or [])
    ctx = ssl.create_default_context()
    try:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=60) as s:
            logger.info("Connecting to SMTP server %s:%s", SMTP_HOST, SMTP_PORT)
            s.ehlo()
            s.starttls(context=ctx)
            s.ehlo()
            logger.info("Logging in as %s (app password masked)", SMTP_FROM)
            s.login(SMTP_FROM, SMTP_APP_PASSWORD)
            s.send_message(msg, from_addr=SMTP_FROM, to_addrs=recipients)
            logger.info("Email successfully sent to %s", recipients)
    except Exception as e:
        logger.exception("Failed to send email: %s", e)

# ----------------- Main -----------------
def main():
    now = datetime.datetime.now()
    month_dir = os.path.join(BASE_BACKUP_DIR, month_folder_name(now))
    run_stamp = file_stamp()
    ensure_dir(month_dir)
    logger = setup_logger(month_dir, run_stamp)

    logger.info("=== MySQL backup run started ===")
    logger.info("Base backup dir: %s", BASE_BACKUP_DIR)
    logger.info("Monthly run dir: %s", month_dir)
    logger.info("Run stamp: %s", run_stamp)
    logger.info("Connections to process: %d", len(CONNECTIONS))

    # Inform about sshpass availability (helpful)
    if any(conn.get("ssh") for conn in CONNECTIONS):
        logger.debug("sshpass present: %s", _sshpass_available())
        if not _sshpass_available():
            logger.warning("Some connections require password-based SSH but sshpass is not installed. "
                           "Install sshpass (sudo apt install sshpass) or switch to SSH keys.")

    rows = []
    for idx, conn in enumerate(CONNECTIONS, start=1):
        logger.info("Processing connection %d/%d: %s", idx, len(CONNECTIONS), _conn_label(conn))
        if not conn.get("databases"):
            logger.warning("Connection %s has no 'databases' list — skipping", _conn_label(conn))
            continue
        for db in conn["databases"]:
            logger.info("Starting dump for database '%s' on connection '%s'", db, _conn_label(conn))
            result = dump_one(conn, db, month_dir, run_stamp, logger)
            rows.append(result)
            logger.info("Result for %s: %s", db, result.get("status"))

    text_body, html_body = render_email_table(rows)

    logger.info("Attempting to send email report (if enabled)...")
    try:
        send_email(text_body, html_body, logger)
    except Exception as e:
        logger.exception("send_email raised an unexpected exception: %s", e)

    logger.info("=== MySQL backup run finished ===")

if __name__ == "__main__":
    main()
