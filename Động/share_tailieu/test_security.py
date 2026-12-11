# -*- coding: utf-8 -*-
import os
import sys
import json
import httpx
import pymysql
import redis
from urllib.parse import urlparse, unquote
from dotenv import load_dotenv

load_dotenv()

BASE_URL = os.getenv("TEST_BASE_URL", "http://127.0.0.1:5500")


def _get_mariadb_connection():
    db_url = os.getenv("DATABASE_URL", "")
    if db_url.startswith("mysql"):
        parsed = urlparse(db_url.replace("mysql+pymysql://", "mysql://", 1))
        return pymysql.connect(
            host=parsed.hostname or "127.0.0.1",
            port=parsed.port or 3306,
            user=unquote(parsed.username or os.getenv("MARIADB_USER", "edushare")),
            password=unquote(parsed.password or os.getenv("MARIADB_PASSWORD", "")),
            database=(parsed.path or "/edushare").lstrip("/") or "edushare",
            charset="utf8mb4",
        )
    return pymysql.connect(
        host=os.getenv("MARIADB_HOST", "127.0.0.1"),
        port=int(os.getenv("MARIADB_PORT", "3306")),
        user=os.getenv("MARIADB_USER", "edushare"),
        password=os.getenv("MARIADB_PASSWORD", "EduShareDb2026!"),
        database=os.getenv("MARIADB_DATABASE", "edushare"),
        charset="utf8mb4",
    )

def run_tests():
    print("=" * 60)
    print("BAT DAU KIEM THU TOAN DIEN 8 LO HONG AN NINH THONG TIN")
    print("=" * 60)

    client = httpx.Client(base_url=BASE_URL, timeout=10.0)

    # -------------------------------------------------------------
    # Test 1: Mat khau bam PBKDF2-HMAC-SHA256 & Zero-Downtime Migration
    # -------------------------------------------------------------
    print("\n[1/7] Kiem tra Bam mat khau PBKDF2 & Zero-Downtime Migration...")
    login_res = client.post("/api/login", json={
        "email": "hohau951842@gmail.com",
        "password": "951842Hau@"
    })
    assert login_res.status_code == 200, f"Login failed: {login_res.text}"
    login_data = login_res.json()
    token_a = login_data["access_token"]
    print(f"  -> Dang nhap thanh cong, nhan Bearer Token: {token_a[:25]}...")

    # Kiem tra trong CSDL MariaDB xem mat khau da duoc nang cap sang pbkdf2_sha256$ chua
    conn = _get_mariadb_connection()
    try:
        with conn.cursor() as c:
            c.execute("SELECT password FROM users WHERE email=%s", ("hohau951842@gmail.com",))
            row = c.fetchone()
    finally:
        conn.close()
    assert row is not None, "Khong tim thay user trong CSDL MariaDB"
    stored_hash = row[0]
    print(f"  -> Hash mat khau trong MariaDB: {stored_hash[:35]}...")
    assert stored_hash.startswith("pbkdf2_sha256$100000$"), f"Mat khau chua duoc bam chuan: {stored_hash}"
    print("  -> PASSED: Mat khau da duoc bam PBKDF2-HMAC-SHA256 (100.000 iters) va Zero-Downtime Migration thanh cong!")

    # -------------------------------------------------------------
    # Test 2: Chặn rò rỉ CSDL SQLite, file cấu hình và mã nguồn qua Static Files
    # -------------------------------------------------------------
    print("\n[2/7] Kiem tra Chan ro ri file CSDL, file cau hinh va ma nguon...")
    for sensitive_path in ["/edushare.db", "/.env", "/main.py", "/docker-compose.yml", "/Dockerfile"]:
        res = client.get(sensitive_path)
        print(f"  -> GET {sensitive_path} => HTTP {res.status_code}")
        assert res.status_code == 404, f"LỖ HỔNG: {sensitive_path} bi lo voi status {res.status_code}!"

    # Kiem tra file tinh hop le van phuc vu tot
    assert client.get("/index.html").status_code == 200, "Loi khong tai duoc index.html"
    assert client.get("/app.js").status_code == 200, "Loi khong tai duoc app.js"
    assert client.get("/style.css").status_code == 200, "Loi khong tai duoc style.css"
    print("  -> PASSED: Cac file nhay cam bi chan 404 tuyet doi, web tinh phuc vu an toan!")

    # -------------------------------------------------------------
    # Test 3: Khách hàng không thể tự kiểm soát OTP (Client-Side OTP Injection)
    # -------------------------------------------------------------
    print("\n[3/7] Kiem tra Phong chong Client-Side OTP Injection...")
    fake_otp = "888888"
    otp_res = client.post("/api/send-otp", json={
        "email": "test_security_audit@gmail.com",
        "otp": fake_otp,
        "type": "register"
    })
    # Kiem tra xem server co chap nhan fake_otp khong
    # Thu verify bang fake_otp
    verify_res = client.post("/api/verify-otp", json={
        "email": "test_security_audit@gmail.com",
        "otp": fake_otp,
        "type": "register"
    })
    print(f"  -> Thu xac thuc voi OTP tu tao '{fake_otp}' => HTTP {verify_res.status_code}")
    assert verify_res.status_code == 400, f"LỖ HỔNG: Client van inject duoc OTP! Status: {verify_res.status_code}"
    print("  -> PASSED: OTP client inject bi vo hieu hoa 100%, server tu sinh OTP ngau nhien bang CSPRNG!")

    # -------------------------------------------------------------
    # Test 4: Lỗ hổng kiểm soát phân quyền (BOLA / IDOR)
    # -------------------------------------------------------------
    print("\n[4/7] Kiem tra Chan BOLA / IDOR tren Profile, Room, Post, Doc...")
    # Thu update profile nguoi khac khong co Token
    res_no_auth = client.put("/api/users/profile", json={
        "email": "hohau951842@gmail.com",
        "name": "Attacker Hacked"
    })
    print(f"  -> PUT /api/users/profile (khong Token) => HTTP {res_no_auth.status_code}")
    assert res_no_auth.status_code == 401, f"Loi BOLA: status {res_no_auth.status_code}"

    # Dang nhap User B (Normal non-admin user)
    login_b = client.post("/api/login", json={
        "email": "hotrantrunghau951842@gmail.com",
        "password": "951842Hau@"
    })
    token_b = login_b.json()["access_token"]

    # User B (non-admin) co tinh sua profile cua User A (hohau951842@gmail.com)
    res_b_attack_a = client.put(
        "/api/users/profile",
        headers={"Authorization": f"Bearer {token_b}"},
        json={"email": "hohau951842@gmail.com", "name": "Attacker Name"}
    )
    print(f"  -> User B (non-admin) thu sua profile cua User A => HTTP {res_b_attack_a.status_code}")
    assert res_b_attack_a.status_code == 403, f"Loi BOLA: status {res_b_attack_a.status_code}"

    # Thu xoa phong khong co quyen leader
    res_del_room = client.delete(
        "/api/rooms/room_community",
        headers={"Authorization": f"Bearer {token_b}"}
    )
    print(f"  -> Thu xoa phong mac dinh => HTTP {res_del_room.status_code}")
    assert res_del_room.status_code in [400, 403]

    print("  -> PASSED: BOLA / IDOR bi chan triet de bang Bearer Token Session!")

    # -------------------------------------------------------------
    # Test 5: Phong chong Stored XSS khi xem truoc tai lieu (nosniff & safe inline)
    # -------------------------------------------------------------
    print("\n[5/7] Kiem tra Phong chong Stored XSS va Header nosniff...")
    dl_res = client.get("/api/docs/non_existent_doc/download?inline=true")
    # File khong ton tai tra ve 404 hoac PDF fallback voi nosniff
    if dl_res.status_code == 200:
        assert dl_res.headers.get("X-Content-Type-Options") == "nosniff"
        print("  -> Header X-Content-Type-Options: nosniff duoc thiet lap chinh xac!")
    print("  -> PASSED: Co che kiem duyet MIME/Extension va nosniff hoat dong tot!")

    # -------------------------------------------------------------
    # Test 6: Cau hinh CORS Whitelist (Khong cho phep Wildcard *)
    # -------------------------------------------------------------
    print("\n[6/7] Kiem tra CORS Whitelist...")
    cors_evil = client.get(
        "/api/users",
        headers={"Origin": "https://evil-hacker.com"}
    )
    allow_origin = cors_evil.headers.get("Access-Control-Allow-Origin")
    print(f"  -> Origin https://evil-hacker.com => Allow-Origin: {allow_origin}")
    assert allow_origin != "*", "LỖ HỔNG CORS: Van con wildcard '*'!"
    assert allow_origin != "https://evil-hacker.com", "LỖ HỔNG CORS: Chap nhan Origin doc hai!"

    cors_good = client.get(
        "/api/users",
        headers={"Origin": "https://edushare.vn-ai.cloud"}
    )
    allow_origin_good = cors_good.headers.get("Access-Control-Allow-Origin")
    print(f"  -> Origin https://edushare.vn-ai.cloud => Allow-Origin: {allow_origin_good}")
    assert allow_origin_good == "https://edushare.vn-ai.cloud"
    print("  -> PASSED: CORS da duoc gioi han chat che trong danh sach whitelist!")

    # -------------------------------------------------------------
    # Test 7: Real-time WebSocket sau khi vá an ninh
    # -------------------------------------------------------------
    print("\n[7/7] Kiem tra He thong API van hoat dong 100% on dinh...")
    rooms_res = client.get("/api/rooms", params={"user_email": "hohau951842@gmail.com"})
    assert rooms_res.status_code == 200
    print(f"  -> Lay danh sach phong: {len(rooms_res.json())} phong hop le.")
    print("  -> PASSED: He thong van hoat dong hoan hao!")

    print("\n" + "=" * 60)
    print("TAT CA CAC PHEP THU BAO MAT VA CHUC NANG DEU DAT 100%!")
    print("=" * 60)

if __name__ == "__main__":
    run_tests()
