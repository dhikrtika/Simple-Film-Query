-- 05_transaksi.sql
-- Percobaan transaksi: COMMIT/ROLLBACK, SAVEPOINT, dirty read, dan locking.
-- Bagian 1-2 bisa langsung dijalankan dan tidak mengubah data akhir.
-- Bagian 3-4 butuh dua terminal MySQL (Sesi A dan Sesi B).

SET NAMES utf8mb4;

USE streaming_db;

-- ===== 1. COMMIT vs ROLLBACK =====

-- ROLLBACK: perubahan dibatalkan
SELECT paket_id, nama_paket, harga FROM paket_langganan WHERE paket_id = 2;  -- 120000
START TRANSACTION;
UPDATE paket_langganan SET harga = 999999.00 WHERE paket_id = 2;
SELECT paket_id, nama_paket, harga FROM paket_langganan WHERE paket_id = 2;  -- 999999 (belum permanen)
ROLLBACK;
SELECT paket_id, nama_paket, harga FROM paket_langganan WHERE paket_id = 2;  -- kembali 120000

-- COMMIT: perubahan menjadi permanen
START TRANSACTION;
UPDATE film SET sinopsis = CONCAT(sinopsis, ' [EDISI KHUSUS]') WHERE film_id = 4;
COMMIT;
SELECT film_id, judul, sinopsis FROM film WHERE film_id = 4;  -- tersimpan permanen

-- Kembalikan seperti semula
START TRANSACTION;
UPDATE film SET sinopsis = REPLACE(sinopsis, ' [EDISI KHUSUS]', '') WHERE film_id = 4;
COMMIT;
SELECT film_id, judul, sinopsis FROM film WHERE film_id = 4;

-- ===== 2. SAVEPOINT: membatalkan sebagian perubahan =====
START TRANSACTION;

UPDATE film SET durasi_menit = durasi_menit + 10 WHERE film_id = 1;   -- perubahan A
SAVEPOINT setelah_ubah_film1;

UPDATE film SET durasi_menit = durasi_menit + 10 WHERE film_id = 2;   -- perubahan B
SELECT film_id, judul, durasi_menit FROM film WHERE film_id IN (1, 2); -- 122 & 138

ROLLBACK TO SAVEPOINT setelah_ubah_film1;                             -- batalkan B saja
SELECT film_id, judul, durasi_menit FROM film WHERE film_id IN (1, 2); -- 122 & 128

ROLLBACK;                                                             -- batalkan A juga
SELECT film_id, judul, durasi_menit FROM film WHERE film_id IN (1, 2); -- 112 & 128 (semula)

-- ===== 3. Dirty read (2 terminal, ikuti nomor langkah) =====
/*
--- 3.1 READ UNCOMMITTED: dirty read terjadi ---

[SESI B] langkah 1
    USE streaming_db;
    SET SESSION TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
    SELECT @@transaction_isolation;

[SESI A] langkah 2
    USE streaming_db;
    START TRANSACTION;
    UPDATE paket_langganan SET harga = 1.00 WHERE paket_id = 3;
    -- belum di-COMMIT

[SESI B] langkah 3
    SELECT paket_id, nama_paket, harga FROM paket_langganan WHERE paket_id = 3;
    -- harga = 1.00: membaca data yang belum di-commit

[SESI A] langkah 4
    ROLLBACK;

[SESI B] langkah 5
    SELECT paket_id, nama_paket, harga FROM paket_langganan WHERE paket_id = 3;
    -- harga = 186000.00: nilai 1.00 tadi tidak pernah tersimpan

--- 3.2 READ COMMITTED: dirty read tidak terjadi ---

[SESI B] langkah 1
    SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;
    SELECT @@transaction_isolation;

[SESI A] langkah 2
    START TRANSACTION;
    UPDATE paket_langganan SET harga = 1.00 WHERE paket_id = 3;
    -- belum di-COMMIT

[SESI B] langkah 3
    SELECT paket_id, nama_paket, harga FROM paket_langganan WHERE paket_id = 3;
    -- harga = 186000.00: perubahan yang belum di-commit tidak terlihat

[SESI A] langkah 4
    ROLLBACK;

[SESI B] langkah 5: kembali ke default MySQL
    SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ;
*/

-- ===== 4. Locking SELECT ... FOR UPDATE (2 terminal) =====
-- Dua proses memperpanjang langganan user yang sama secara bersamaan.
/*
[SESI A] langkah 1: kunci baris langganan aktif user 1
    USE streaming_db;
    START TRANSACTION;
    SELECT * FROM langganan WHERE user_id = 1 AND status = 'aktif' FOR UPDATE;

[SESI B] langkah 2: coba kunci baris yang sama
    USE streaming_db;
    START TRANSACTION;
    SELECT * FROM langganan WHERE user_id = 1 AND status = 'aktif' FOR UPDATE;
    -- Sesi B menunggu lock. Lewat 50 detik (innodb_lock_wait_timeout):
    -- ERROR 1205 (HY000): Lock wait timeout exceeded; try restarting transaction

[SESI A] langkah 3: ubah lalu lepaskan lock
    UPDATE langganan SET status = 'berakhir' WHERE user_id = 1 AND status = 'aktif';
    COMMIT;

[SESI B] langkah 4
    -- Setelah A COMMIT, query B selesai dengan Empty set (langganan sudah 'berakhir').
    -- Mekanisme ini yang dipakai sp_perpanjang_langganan.
    ROLLBACK;

[Pemulihan] kembalikan data user 1
    UPDATE langganan SET status = 'aktif' WHERE langganan_id = 2;

Melihat lock yang sedang menunggu (terminal ketiga, sebagai root):
    SELECT * FROM performance_schema.data_lock_waits;
    SELECT * FROM sys.innodb_lock_waits\G
*/
