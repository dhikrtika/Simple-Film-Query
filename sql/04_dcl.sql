-- 04_dcl.sql
-- Membuat 3 user MySQL dengan hak akses berbeda (least privilege).
-- Jalankan sebagai root. Password di bawah hanya untuk lingkungan lokal;
-- aplikasi membaca kredensial dari app/.env.

SET NAMES utf8mb4;

USE streaming_db;

DROP USER IF EXISTS 'admin_streaming'@'localhost';
DROP USER IF EXISTS 'app_streaming'@'localhost';
DROP USER IF EXISTS 'analis_streaming'@'localhost';

CREATE USER 'admin_streaming'@'localhost'  IDENTIFIED BY 'Admin_Streaming123!';
CREATE USER 'app_streaming'@'localhost'    IDENTIFIED BY 'App_Streaming123!';
CREATE USER 'analis_streaming'@'localhost' IDENTIFIED BY 'Analis_Streaming123!';

-- ===== GRANT =====

-- Admin: semua hak pada streaming_db
GRANT ALL PRIVILEGES ON streaming_db.* TO 'admin_streaming'@'localhost';

-- Aplikasi: baca, tambah, ubah, dan panggil function/procedure.
-- DELETE hanya untuk data katalog & akun; langganan dan pembayaran tidak boleh
-- dihapus agar riwayat transaksi tetap utuh. Tidak ada DROP/ALTER.
GRANT SELECT, INSERT, UPDATE, EXECUTE ON streaming_db.* TO 'app_streaming'@'localhost';
GRANT DELETE ON streaming_db.users      TO 'app_streaming'@'localhost';
GRANT DELETE ON streaming_db.film       TO 'app_streaming'@'localhost';
GRANT DELETE ON streaming_db.film_genre TO 'app_streaming'@'localhost';

-- Analis: hanya membaca 2 view, tidak bisa melihat tabel mentah (mis. password_hash)
GRANT SELECT ON streaming_db.v_langganan_aktif      TO 'analis_streaming'@'localhost';
GRANT SELECT ON streaming_db.v_pendapatan_per_paket TO 'analis_streaming'@'localhost';

-- ===== REVOKE =====

-- Cabut UPDATE dari aplikasi, lihat hasilnya, lalu berikan kembali
REVOKE UPDATE ON streaming_db.* FROM 'app_streaming'@'localhost';
SHOW GRANTS FOR 'app_streaming'@'localhost';

GRANT UPDATE ON streaming_db.* TO 'app_streaming'@'localhost';

-- Hak akses akhir
SHOW GRANTS FOR 'admin_streaming'@'localhost';
SHOW GRANTS FOR 'app_streaming'@'localhost';
SHOW GRANTS FOR 'analis_streaming'@'localhost';

-- ===== Uji akses =====
-- Login sebagai user terkait, misalnya:
--   mysql -u analis_streaming -p streaming_db
--   mysql -u app_streaming -p streaming_db
/*
-- Analis membaca tabel users -> ditolak
SELECT * FROM users;
-- ERROR 1142 (42000): SELECT command denied to user 'analis_streaming'@'localhost' for table 'users'

-- Analis membaca view -> berhasil
SELECT * FROM v_langganan_aktif;
SELECT * FROM v_pendapatan_per_paket;

-- Analis memanggil procedure -> ditolak
CALL sp_perpanjang_langganan(8, 2, 'e-wallet', TRUE);
-- ERROR 1370 (42000): execute command denied to user 'analis_streaming'@'localhost' for routine 'streaming_db.sp_perpanjang_langganan'

-- Aplikasi menghapus pembayaran -> ditolak
DELETE FROM pembayaran WHERE pembayaran_id = 1;
-- ERROR 1142 (42000): DELETE command denied to user 'app_streaming'@'localhost' for table 'pembayaran'

-- Aplikasi menghapus tabel -> ditolak
DROP TABLE pembayaran;
-- ERROR 1142 (42000): DROP command denied to user 'app_streaming'@'localhost' for table 'pembayaran'

-- Aplikasi memanggil function -> berhasil
SELECT fn_sisa_hari(1);
*/
