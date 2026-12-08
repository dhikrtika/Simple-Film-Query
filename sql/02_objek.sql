-- 02_objek.sql
-- View, function, trigger, dan stored procedure.
-- Function diberi READS SQL DATA karena binary log aktif (log_bin=ON).

SET NAMES utf8mb4;

USE streaming_db;

-- ===== VIEW =====

-- User dengan langganan aktif beserta paketnya
DROP VIEW IF EXISTS v_langganan_aktif;
CREATE VIEW v_langganan_aktif AS
SELECT
    u.user_id,
    u.nama,
    u.email,
    p.nama_paket,
    l.tgl_mulai,
    l.tgl_berakhir,
    DATEDIFF(l.tgl_berakhir, CURDATE()) AS sisa_hari
FROM langganan l
JOIN users u            ON u.user_id  = l.user_id
JOIN paket_langganan p  ON p.paket_id = l.paket_id
WHERE l.status = 'aktif';

-- Total pendapatan per paket dari pembayaran 'berhasil' (paket tanpa transaksi = 0)
DROP VIEW IF EXISTS v_pendapatan_per_paket;
CREATE VIEW v_pendapatan_per_paket AS
SELECT
    p.paket_id,
    p.nama_paket,
    COUNT(pb.pembayaran_id)       AS jumlah_transaksi,
    COALESCE(SUM(pb.jumlah), 0)   AS total_pendapatan
FROM paket_langganan p
LEFT JOIN langganan l   ON l.paket_id = p.paket_id
LEFT JOIN pembayaran pb ON pb.langganan_id = l.langganan_id
                       AND pb.status = 'berhasil'
GROUP BY p.paket_id, p.nama_paket;

DELIMITER $$

-- ===== FUNCTION =====

-- Sisa hari langganan aktif user; 0 jika tidak ada
DROP FUNCTION IF EXISTS fn_sisa_hari $$
CREATE FUNCTION fn_sisa_hari(p_user_id INT)
RETURNS INT
READS SQL DATA
BEGIN
    DECLARE v_sisa INT DEFAULT NULL;

    SELECT MAX(DATEDIFF(tgl_berakhir, CURDATE()))
      INTO v_sisa
      FROM langganan
     WHERE user_id = p_user_id
       AND status  = 'aktif';

    RETURN GREATEST(IFNULL(v_sisa, 0), 0);
END $$

-- ===== TRIGGER =====

-- Isi tgl_berakhir = tgl_mulai + durasi paket jika kosong
DROP TRIGGER IF EXISTS trg_set_tgl_berakhir $$
CREATE TRIGGER trg_set_tgl_berakhir
BEFORE INSERT ON langganan
FOR EACH ROW
BEGIN
    DECLARE v_durasi INT;

    IF NEW.tgl_berakhir IS NULL THEN
        SELECT durasi_hari INTO v_durasi
          FROM paket_langganan
         WHERE paket_id = NEW.paket_id;

        SET NEW.tgl_berakhir = DATE_ADD(NEW.tgl_mulai, INTERVAL v_durasi DAY);
    END IF;
END $$

-- Pembayaran berubah menjadi 'berhasil' -> langganan menjadi 'aktif'
DROP TRIGGER IF EXISTS trg_pembayaran_berhasil $$
CREATE TRIGGER trg_pembayaran_berhasil
AFTER UPDATE ON pembayaran
FOR EACH ROW
BEGIN
    IF OLD.status <> 'berhasil' AND NEW.status = 'berhasil' THEN
        UPDATE langganan
           SET status = 'aktif'
         WHERE langganan_id = NEW.langganan_id;
    END IF;
END $$

-- ===== PROCEDURE =====

-- Membuat langganan baru + pembayaran dalam satu transaksi.
-- p_metode: 'transfer' / 'e-wallet' / 'kartu_kredit'
-- p_bayar_berhasil: TRUE = pembayaran sukses, FALSE = gagal
-- Mengembalikan langganan_id baru.
DROP PROCEDURE IF EXISTS sp_perpanjang_langganan $$
CREATE PROCEDURE sp_perpanjang_langganan(
    IN p_user_id        INT,
    IN p_paket_id       INT,
    IN p_metode         VARCHAR(20),
    IN p_bayar_berhasil BOOLEAN
)
BEGIN
    DECLARE v_jumlah_aktif   INT DEFAULT 0;
    DECLARE v_harga          DECIMAL(10,2) DEFAULT NULL;
    DECLARE v_langganan_id   INT DEFAULT NULL;
    DECLARE v_pembayaran_id  INT DEFAULT NULL;

    -- Error apa pun -> batalkan semua perubahan, teruskan error ke pemanggil
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    -- Kunci baris langganan user ini agar sesi lain menunggu;
    -- mencegah dua langganan aktif dibuat bersamaan.
    SELECT COUNT(*)
      INTO v_jumlah_aktif
      FROM langganan
     WHERE user_id = p_user_id
       AND status  = 'aktif'
       FOR UPDATE;

    IF v_jumlah_aktif > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'User masih memiliki langganan aktif';
    END IF;

    -- Ambil harga sekaligus memastikan paket ada
    SELECT harga INTO v_harga
      FROM paket_langganan
     WHERE paket_id = p_paket_id;

    IF v_harga IS NULL THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Paket langganan tidak ditemukan';
    END IF;

    -- tgl_berakhir diisi oleh trigger trg_set_tgl_berakhir
    INSERT INTO langganan (user_id, paket_id, tgl_mulai, status)
    VALUES (p_user_id, p_paket_id, CURDATE(), 'menunggu');

    SET v_langganan_id = LAST_INSERT_ID();

    -- Titik kembali jika pembayaran gagal; langganan tetap tercatat
    SAVEPOINT sp_bayar;

    INSERT INTO pembayaran (langganan_id, jumlah, metode, tgl_bayar, status)
    VALUES (v_langganan_id, v_harga, p_metode, NOW(), 'pending');

    SET v_pembayaran_id = LAST_INSERT_ID();

    IF p_bayar_berhasil THEN
        -- Trigger trg_pembayaran_berhasil mengaktifkan langganan
        UPDATE pembayaran
           SET status = 'berhasil'
         WHERE pembayaran_id = v_pembayaran_id;
    ELSE
        -- Batalkan pembayaran 'pending', catat sebagai 'gagal'
        ROLLBACK TO SAVEPOINT sp_bayar;

        INSERT INTO pembayaran (langganan_id, jumlah, metode, tgl_bayar, status)
        VALUES (v_langganan_id, v_harga, p_metode, NOW(), 'gagal');

        UPDATE langganan
           SET status = 'dibatalkan'
         WHERE langganan_id = v_langganan_id;
    END IF;

    COMMIT;

    SELECT v_langganan_id AS langganan_id;
END $$

DELIMITER ;

SHOW FULL TABLES WHERE Table_type = 'VIEW';
SHOW FUNCTION STATUS WHERE Db = 'streaming_db';
SHOW PROCEDURE STATUS WHERE Db = 'streaming_db';
SHOW TRIGGERS FROM streaming_db;
