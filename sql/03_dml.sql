-- 03_dml.sql
-- Mengisi data awal, lalu contoh SELECT, UPDATE, DELETE, dan CALL.
-- Tanggal dibuat relatif terhadap hari ini (CURDATE/NOW) agar data selalu baru.
-- Semua tabel dikosongkan dulu, jadi file ini aman dijalankan ulang.

SET NAMES utf8mb4;

USE streaming_db;

-- FK dimatikan sementara agar TRUNCATE diizinkan
SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE film_genre;
TRUNCATE TABLE pembayaran;
TRUNCATE TABLE langganan;
TRUNCATE TABLE film;
TRUNCATE TABLE genre;
TRUNCATE TABLE paket_langganan;
TRUNCATE TABLE users;
SET FOREIGN_KEY_CHECKS = 1;

-- ===== INSERT: data master =====

INSERT INTO paket_langganan (paket_id, nama_paket, harga, durasi_hari, kualitas_maks, maks_perangkat) VALUES
(1, 'Basic',     54900.00, 30, '480p',  1),
(2, 'Standard', 120000.00, 30, '1080p', 2),
(3, 'Premium',  186000.00, 30, '4K',    4);

INSERT INTO genre (genre_id, nama_genre) VALUES
(1, 'Aksi'),
(2, 'Drama'),
(3, 'Komedi'),
(4, 'Horor'),
(5, 'Sci-Fi'),
(6, 'Animasi');

INSERT INTO film (film_id, judul, tahun_rilis, durasi_menit, rating_usia, sinopsis) VALUES
(1,  'Bayang di Ujung Senja',          2021, 112, '13+', 'Seorang pelukis tua mencari cucunya yang hilang di kota pesisir.'),
(2,  'Pasukan Garuda Merah',           2022, 128, '17+', 'Unit khusus menggagalkan sabotase bendungan raksasa.'),
(3,  'Gerbang Bintang Nusantara',      2023, 142, '13+', 'Ilmuwan muda menemukan portal antarbintang di bawah candi kuno.'),
(4,  'Tawa di Warung Kopi',            2020,  95, 'SU',  'Kisah lucu para pelanggan setia sebuah warung kopi kampung.'),
(5,  'Rumah Kosong Nomor 13',          2022, 101, '17+', 'Keluarga baru menempati rumah yang menyimpan rahasia kelam.'),
(6,  'Petualangan Si Kancil Digital',  2024,  88, 'SU',  'Kancil cerdik berpetualang di dunia permainan video.'),
(7,  'Misteri Kereta Malam',           2023, 119, '17+', 'Penumpang kereta malam menghilang satu per satu.'),
(8,  'Cinta di Bawah Hujan Bogor',     2021, 105, '13+', 'Dua mahasiswa dipertemukan oleh payung yang tertukar.'),
(9,  'Ekspedisi Mars Pertama',         2024, 136, '13+', 'Misi berawak pertama Indonesia menuju planet merah.'),
(10, 'Kampung Hantu Tertawa',          2019,  92, '13+', 'Hantu-hantu kampung yang lebih suka melucu daripada menakuti.'),
(11, 'Robot Penjaga Sawah',            2023,  85, 'SU',  'Robot kecil melindungi sawah desa dari hama dan pencuri.'),
(12, 'Detik Terakhir di Jakarta',      2022, 124, '17+', 'Negosiator polisi berpacu dengan waktu menyelamatkan sandera.'),
(13, 'Surat untuk Ibu',                2020, 110, 'SU',  'Perantau menulis surat yang tak pernah sempat terkirim.'),
(14, 'Laskar Pendekar Muda',           2024,  98, '13+', 'Sekelompok remaja belajar silat untuk menyelamatkan perguruan.'),
(15, 'Dimensi Ketujuh',                2025, 150, '21+', 'Eksperimen fisika membuka celah ke dimensi yang mengerikan.');

INSERT INTO film_genre (film_id, genre_id) VALUES
(1, 2),
(2, 1), (2, 2),
(3, 5), (3, 1),
(4, 3),
(5, 4),
(6, 6), (6, 3),
(7, 4), (7, 2),
(8, 2), (8, 3),
(9, 5),
(10, 4), (10, 3),
(11, 6), (11, 5),
(12, 1),
(13, 2),
(14, 1), (14, 6), (14, 3),
(15, 5), (15, 4), (15, 1);

-- password_hash berisi hash bcrypt contoh
INSERT INTO users (user_id, nama, email, password_hash, tgl_lahir, tgl_daftar) VALUES
(1,  'Andi Pratama',     'andi.pratama@example.com',     '$2b$12$PtYgjmUhBel31iEl2hpChYgCfrL1spNxnyVmihA/2O76UMFxFkM/R', '1998-03-14', NOW() - INTERVAL 200 DAY),
(2,  'Budi Santoso',     'budi.santoso@example.com',     '$2b$12$5Kjp1vRt.1fjORS/6ilI8ihN5KXSc7Tvo/hBKqFYY/kv5ZJr3J1TW', '1995-07-22', NOW() - INTERVAL 180 DAY),
(3,  'Citra Lestari',    'citra.lestari@example.com',    '$2b$12$DtkwtDDb.xHKas1VOqg6YYZYn9ZhyiA4uoRgnatmUdjAWtGSU8po.', '2000-11-05', NOW() - INTERVAL 170 DAY),
(4,  'Dewi Anggraini',   'dewi.anggraini@example.com',   '$2b$12$799NksnRH9ucAUsdMlHUvTCQCyEZDz/TddJ8HyS5SUkCnD8zRA9a9', '1997-01-30', NOW() - INTERVAL 150 DAY),
(5,  'Eko Saputra',      'eko.saputra@example.com',      '$2b$12$SkpXz9w3QlY7Zkuvqdt7s8Stqcbnr3yBdGBLEPH1qhT61qtc4xatw', '1993-09-12', NOW() - INTERVAL 140 DAY),
(6,  'Fitri Handayani',  'fitri.handayani@example.com',  '$2b$12$s8phP9nhFyJfm5di4PzJ59FHz5r1pY4OjE2jBMptUsGr7CmY.uCu3', '2001-04-18', NOW() - INTERVAL 130 DAY),
(7,  'Gilang Ramadhan',  'gilang.ramadhan@example.com',  '$2b$12$ZR1zTOlUcR64cXQLioDnkHIfxIq2HZt/PlJhx2jIclHkCiHp6bR1I', '1999-12-01', NOW() - INTERVAL 125 DAY),
(8,  'Hana Putri',       'hana.putri@example.com',       '$2b$12$qfEouHgxzNNAL5wIScGebcy8F5n3/YNBDRzrZSgqbjG3uhkWKFLf6', '1996-06-25', NOW() - INTERVAL 120 DAY),
(9,  'Indra Wijaya',     'indra.wijaya@example.com',     '$2b$12$xuI5aHUQPFeNBTxaQWk8JzFalHlsZfYcMMDktXP/tKsf2rcDkdfrU', '1994-02-09', NOW() - INTERVAL 110 DAY),
(10, 'Joko Susilo',      'joko.susilo@example.com',      '$2b$12$nW5gcF.Ha6ili8GjHEAD6/Wj9KfzjsQGMrb9h.ImB.LK777pzNk8c', '2002-08-17', NOW() - INTERVAL 20 DAY);

-- ===== INSERT: langganan & pembayaran =====
-- user 1-7 aktif (1-3 juga punya langganan lama), user 8-9 berakhir,
-- user 9 punya 1 langganan dibatalkan, user 10 belum pernah berlangganan.
INSERT INTO langganan (langganan_id, user_id, paket_id, tgl_mulai, tgl_berakhir, status) VALUES
(1,  1, 2, DATE_SUB(CURDATE(), INTERVAL 40 DAY), DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 40 DAY), INTERVAL 30 DAY), 'berakhir'),
(2,  1, 3, DATE_SUB(CURDATE(), INTERVAL 10 DAY), DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 10 DAY), INTERVAL 30 DAY), 'aktif'),
(3,  2, 1, DATE_SUB(CURDATE(), INTERVAL 35 DAY), DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 35 DAY), INTERVAL 30 DAY), 'berakhir'),
(4,  2, 2, DATE_SUB(CURDATE(), INTERVAL 5 DAY),  DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 5 DAY),  INTERVAL 30 DAY), 'aktif'),
(5,  3, 1, DATE_SUB(CURDATE(), INTERVAL 50 DAY), DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 50 DAY), INTERVAL 30 DAY), 'berakhir'),
(6,  3, 1, DATE_SUB(CURDATE(), INTERVAL 20 DAY), DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 20 DAY), INTERVAL 30 DAY), 'aktif'),
(7,  4, 3, DATE_SUB(CURDATE(), INTERVAL 3 DAY),  DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 3 DAY),  INTERVAL 30 DAY), 'aktif'),
(8,  5, 2, DATE_SUB(CURDATE(), INTERVAL 15 DAY), DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 15 DAY), INTERVAL 30 DAY), 'aktif'),
(9,  6, 1, DATE_SUB(CURDATE(), INTERVAL 8 DAY),  DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 8 DAY),  INTERVAL 30 DAY), 'aktif'),
(10, 7, 2, DATE_SUB(CURDATE(), INTERVAL 12 DAY), DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 12 DAY), INTERVAL 30 DAY), 'aktif'),
(11, 8, 2, DATE_SUB(CURDATE(), INTERVAL 60 DAY), DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 60 DAY), INTERVAL 30 DAY), 'berakhir'),
(12, 9, 1, DATE_SUB(CURDATE(), INTERVAL 90 DAY), DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 90 DAY), INTERVAL 30 DAY), 'berakhir'),
(13, 9, 3, DATE_SUB(CURDATE(), INTERVAL 25 DAY), DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 25 DAY), INTERVAL 30 DAY), 'dibatalkan');

-- Langganan 4 dan 7 sempat gagal bayar lalu berhasil; langganan 13 hanya gagal.
INSERT INTO pembayaran (pembayaran_id, langganan_id, jumlah, metode, tgl_bayar, status) VALUES
(1,  1,  120000.00, 'transfer',     TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 40 DAY), '09:15:00'), 'berhasil'),
(2,  2,  186000.00, 'kartu_kredit', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 10 DAY), '20:05:00'), 'berhasil'),
(3,  3,   54900.00, 'e-wallet',     TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 35 DAY), '07:45:00'), 'berhasil'),
(4,  4,  120000.00, 'kartu_kredit', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 5 DAY),  '12:00:00'), 'gagal'),
(5,  4,  120000.00, 'e-wallet',     TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 5 DAY),  '12:10:00'), 'berhasil'),
(6,  5,   54900.00, 'transfer',     TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 50 DAY), '10:30:00'), 'berhasil'),
(7,  6,   54900.00, 'e-wallet',     TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 20 DAY), '18:20:00'), 'berhasil'),
(8,  7,  186000.00, 'transfer',     TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 3 DAY),  '08:00:00'), 'gagal'),
(9,  7,  186000.00, 'kartu_kredit', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 3 DAY),  '08:25:00'), 'berhasil'),
(10, 8,  120000.00, 'transfer',     TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 15 DAY), '21:40:00'), 'berhasil'),
(11, 9,   54900.00, 'e-wallet',     TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 8 DAY),  '16:10:00'), 'berhasil'),
(12, 10, 120000.00, 'kartu_kredit', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 12 DAY), '11:55:00'), 'berhasil'),
(13, 11, 120000.00, 'transfer',     TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 60 DAY), '13:30:00'), 'berhasil'),
(14, 12,  54900.00, 'e-wallet',     TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 90 DAY), '19:00:00'), 'berhasil'),
(15, 13, 186000.00, 'kartu_kredit', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 25 DAY), '22:15:00'), 'gagal');

-- Jumlah baris per tabel
SELECT 'users' AS tabel, COUNT(*) AS jumlah FROM users
UNION ALL SELECT 'paket_langganan', COUNT(*) FROM paket_langganan
UNION ALL SELECT 'langganan',       COUNT(*) FROM langganan
UNION ALL SELECT 'pembayaran',      COUNT(*) FROM pembayaran
UNION ALL SELECT 'film',            COUNT(*) FROM film
UNION ALL SELECT 'genre',           COUNT(*) FROM genre
UNION ALL SELECT 'film_genre',      COUNT(*) FROM film_genre;

-- ===== SELECT =====

-- Riwayat langganan + pembayaran per user
SELECT u.nama, p.nama_paket, l.tgl_mulai, l.tgl_berakhir, l.status AS status_langganan,
       pb.jumlah, pb.metode, pb.status AS status_bayar
FROM users u
JOIN langganan l        ON l.user_id = u.user_id
JOIN paket_langganan p  ON p.paket_id = l.paket_id
JOIN pembayaran pb      ON pb.langganan_id = l.langganan_id
ORDER BY u.user_id, l.tgl_mulai, pb.tgl_bayar;

-- Film beserta daftar genrenya
SELECT f.film_id, f.judul, GROUP_CONCAT(g.nama_genre ORDER BY g.nama_genre SEPARATOR ', ') AS genre
FROM film f
JOIN film_genre fg ON fg.film_id = f.film_id
JOIN genre g       ON g.genre_id = fg.genre_id
GROUP BY f.film_id, f.judul
ORDER BY f.film_id;

-- Genre yang memiliki lebih dari 4 film
SELECT g.nama_genre, COUNT(*) AS jumlah_film
FROM genre g
JOIN film_genre fg ON fg.genre_id = g.genre_id
GROUP BY g.genre_id, g.nama_genre
HAVING COUNT(*) > 4
ORDER BY jumlah_film DESC;

-- User yang total pembayaran berhasilnya > 150.000
SELECT u.user_id, u.nama, SUM(pb.jumlah) AS total_bayar
FROM users u
JOIN langganan l   ON l.user_id = u.user_id
JOIN pembayaran pb ON pb.langganan_id = l.langganan_id
WHERE pb.status = 'berhasil'
GROUP BY u.user_id, u.nama
HAVING SUM(pb.jumlah) > 150000
ORDER BY total_bayar DESC;

-- User yang tidak pernah berlangganan sama sekali
SELECT user_id, nama, email
FROM users
WHERE user_id NOT IN (SELECT DISTINCT user_id FROM langganan);

-- Film dengan durasi di atas rata-rata
SELECT judul, durasi_menit
FROM film
WHERE durasi_menit > (SELECT AVG(durasi_menit) FROM film)
ORDER BY durasi_menit DESC;

-- Daftar langganan aktif
SELECT * FROM v_langganan_aktif ORDER BY sisa_hari;

-- Pendapatan per paket
SELECT * FROM v_pendapatan_per_paket ORDER BY total_pendapatan DESC;

-- Sisa hari langganan setiap user
SELECT user_id, nama, fn_sisa_hari(user_id) AS sisa_hari
FROM users
ORDER BY user_id;

-- ===== UPDATE =====

-- Naikkan harga paket Basic, lalu kembalikan
UPDATE paket_langganan SET harga = 59900.00 WHERE paket_id = 1;
SELECT paket_id, nama_paket, harga FROM paket_langganan WHERE paket_id = 1;
UPDATE paket_langganan SET harga = 54900.00 WHERE paket_id = 1;
SELECT paket_id, nama_paket, harga FROM paket_langganan WHERE paket_id = 1;

-- ===== DELETE =====

-- Tambah user sementara, lalu hapus permanen
INSERT INTO users (nama, email, password_hash)
VALUES ('User Sementara', 'sementara@example.com', '$2b$12$contohhashsementara');
SELECT user_id, nama, email FROM users WHERE email = 'sementara@example.com';
DELETE FROM users WHERE email = 'sementara@example.com';
SELECT COUNT(*) AS sisa_user_sementara FROM users WHERE email = 'sementara@example.com';

-- User yang masih punya langganan tidak bisa dihapus (FK ON DELETE RESTRICT):
-- DELETE FROM users WHERE user_id = 1;
-- ERROR 1451 (23000): Cannot delete or update a parent row: a foreign key constraint fails

-- DELETE di dalam transaksi lalu dibatalkan; film_genre ikut terhapus (CASCADE)
START TRANSACTION;
DELETE FROM film WHERE film_id = 15;
SELECT COUNT(*) AS jumlah_film_setelah_delete FROM film;
SELECT COUNT(*) AS genre_film15_setelah_delete FROM film_genre WHERE film_id = 15;
ROLLBACK;
SELECT COUNT(*) AS jumlah_film_setelah_rollback FROM film;
SELECT COUNT(*) AS genre_film15_setelah_rollback FROM film_genre WHERE film_id = 15;

-- ===== CALL procedure =====
-- Dijalankan manual karena mengubah data. Jalankan ulang file ini untuk mengembalikan data awal.
/*
-- User 1 masih aktif -> ditolak
CALL sp_perpanjang_langganan(1, 3, 'kartu_kredit', TRUE);
-- ERROR 1644 (45000): User masih memiliki langganan aktif

-- User 8, paket 2, pembayaran berhasil -> langganan baru 'aktif'
CALL sp_perpanjang_langganan(8, 2, 'e-wallet', TRUE);
SELECT * FROM langganan  WHERE user_id = 8 ORDER BY langganan_id;
SELECT * FROM pembayaran WHERE langganan_id = (SELECT MAX(langganan_id) FROM langganan WHERE user_id = 8);

-- User 9, paket 1, pembayaran gagal -> langganan 'dibatalkan', pembayaran 'gagal'
-- (pembayaran 'pending' dibatalkan oleh ROLLBACK TO SAVEPOINT)
CALL sp_perpanjang_langganan(9, 1, 'transfer', FALSE);
SELECT * FROM langganan  WHERE user_id = 9 ORDER BY langganan_id;
SELECT * FROM pembayaran WHERE langganan_id = (SELECT MAX(langganan_id) FROM langganan WHERE user_id = 9);
*/
