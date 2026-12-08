-- 06_optimasi.sql
-- Membandingkan EXPLAIN sebelum dan sesudah index (lihat kolom type & key).
-- Butuh MySQL 8.0.18+ untuk EXPLAIN ANALYZE. Selesai dengan semua index terpasang.

SET NAMES utf8mb4;

USE streaming_db;

-- ===== Index langganan(user_id, status) =====
-- Index ini juga dipakai FK fk_langganan_user, jadi FK dilepas dulu (ERROR 1553 jika tidak).
ALTER TABLE langganan DROP FOREIGN KEY fk_langganan_user;
DROP INDEX idx_langganan_user_status ON langganan;
ANALYZE TABLE langganan;

-- Sebelum index
EXPLAIN
SELECT langganan_id, paket_id, tgl_mulai, tgl_berakhir
FROM langganan
WHERE user_id = 3 AND status = 'aktif';
-- type = ALL, key = NULL, rows = 13 (full table scan)

-- Sesudah index
CREATE INDEX idx_langganan_user_status ON langganan (user_id, status);
ANALYZE TABLE langganan;

EXPLAIN
SELECT langganan_id, paket_id, tgl_mulai, tgl_berakhir
FROM langganan
WHERE user_id = 3 AND status = 'aktif';
-- type = ref, key = idx_langganan_user_status, rows = 1

-- Pasang kembali FK
ALTER TABLE langganan
    ADD CONSTRAINT fk_langganan_user FOREIGN KEY (user_id)
        REFERENCES users (user_id)
        ON UPDATE CASCADE ON DELETE RESTRICT;

-- ===== Index pembayaran(tgl_bayar): pembayaran 7 hari terakhir =====
DROP INDEX idx_pembayaran_tgl ON pembayaran;
ANALYZE TABLE pembayaran;

-- Sebelum index
EXPLAIN
SELECT pembayaran_id, langganan_id, jumlah, tgl_bayar
FROM pembayaran
WHERE tgl_bayar >= NOW() - INTERVAL 7 DAY;
-- type = ALL, key = NULL, rows = 15 (full table scan)

-- Sesudah index
CREATE INDEX idx_pembayaran_tgl ON pembayaran (tgl_bayar);
ANALYZE TABLE pembayaran;

EXPLAIN
SELECT pembayaran_id, langganan_id, jumlah, tgl_bayar
FROM pembayaran
WHERE tgl_bayar >= NOW() - INTERVAL 7 DAY;
-- type = range, key = idx_pembayaran_tgl, rows = 4

-- ===== EXPLAIN ANALYZE: rencana eksekusi + waktu sebenarnya =====
EXPLAIN ANALYZE
SELECT u.nama, p.nama_paket, pb.jumlah, pb.tgl_bayar
FROM users u
JOIN langganan l        ON l.user_id = u.user_id AND l.status = 'aktif'
JOIN paket_langganan p  ON p.paket_id = l.paket_id
JOIN pembayaran pb      ON pb.langganan_id = l.langganan_id AND pb.status = 'berhasil'
WHERE u.user_id = 1;
-- Baris "Index lookup on l using idx_langganan_user_status" = index dipakai pada JOIN

-- Pastikan semua index terpasang
SHOW INDEX FROM langganan;
SHOW INDEX FROM pembayaran;
