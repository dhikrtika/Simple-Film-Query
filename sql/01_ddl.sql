-- 01_ddl.sql
-- Membuat database streaming_db: 7 tabel, constraint, dan index.
-- Urutan: 01 -> 02 -> 03 -> 04 -> 06 (05 untuk percobaan transaksi).
-- Database dihapus dan dibuat ulang setiap file ini dijalankan.

SET NAMES utf8mb4;

DROP DATABASE IF EXISTS streaming_db;
CREATE DATABASE streaming_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE streaming_db;

-- Akun pengguna
CREATE TABLE users (
    user_id        INT            NOT NULL AUTO_INCREMENT,
    nama           VARCHAR(100)   NOT NULL,
    email          VARCHAR(100)   NOT NULL,
    password_hash  VARCHAR(255)   NOT NULL,
    tgl_lahir      DATE           NULL,
    tgl_daftar     DATETIME       DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_users PRIMARY KEY (user_id),
    CONSTRAINT uq_users_email UNIQUE (email)
) ENGINE = InnoDB;

-- Paket langganan (Basic / Standard / Premium)
CREATE TABLE paket_langganan (
    paket_id        INT            NOT NULL AUTO_INCREMENT,
    nama_paket      VARCHAR(50)    NOT NULL,
    harga           DECIMAL(10,2)  NOT NULL,
    durasi_hari     INT            NOT NULL,
    kualitas_maks   VARCHAR(10)    NOT NULL,
    maks_perangkat  INT            NOT NULL,
    CONSTRAINT pk_paket_langganan PRIMARY KEY (paket_id),
    CONSTRAINT uq_paket_nama UNIQUE (nama_paket),
    CONSTRAINT chk_paket_harga CHECK (harga > 0),
    CONSTRAINT chk_paket_durasi CHECK (durasi_hari > 0),
    CONSTRAINT chk_paket_perangkat CHECK (maks_perangkat > 0)
) ENGINE = InnoDB;

-- Langganan milik user. 'menunggu' = belum dibayar.
-- tgl_berakhir boleh NULL saat INSERT, diisi trigger trg_set_tgl_berakhir.
CREATE TABLE langganan (
    langganan_id  INT   NOT NULL AUTO_INCREMENT,
    user_id       INT   NOT NULL,
    paket_id      INT   NOT NULL,
    tgl_mulai     DATE  NOT NULL,
    tgl_berakhir  DATE  NULL,
    status        ENUM('menunggu','aktif','berakhir','dibatalkan') NOT NULL DEFAULT 'menunggu',
    CONSTRAINT pk_langganan PRIMARY KEY (langganan_id),
    CONSTRAINT fk_langganan_user FOREIGN KEY (user_id)
        REFERENCES users (user_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_langganan_paket FOREIGN KEY (paket_id)
        REFERENCES paket_langganan (paket_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT chk_langganan_tanggal CHECK (tgl_berakhir IS NULL OR tgl_berakhir > tgl_mulai)
) ENGINE = InnoDB;

-- Untuk mencari langganan aktif per user; juga dipakai FK fk_langganan_user
CREATE INDEX idx_langganan_user_status ON langganan (user_id, status);

-- Pembayaran untuk setiap langganan
CREATE TABLE pembayaran (
    pembayaran_id  INT            NOT NULL AUTO_INCREMENT,
    langganan_id   INT            NOT NULL,
    jumlah         DECIMAL(10,2)  NOT NULL,
    metode         ENUM('transfer','e-wallet','kartu_kredit') NOT NULL,
    tgl_bayar      DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status         ENUM('berhasil','gagal','pending') NOT NULL DEFAULT 'pending',
    CONSTRAINT pk_pembayaran PRIMARY KEY (pembayaran_id),
    CONSTRAINT fk_pembayaran_langganan FOREIGN KEY (langganan_id)
        REFERENCES langganan (langganan_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT chk_pembayaran_jumlah CHECK (jumlah > 0)
) ENGINE = InnoDB;

-- Untuk query rentang tanggal pembayaran
CREATE INDEX idx_pembayaran_tgl ON pembayaran (tgl_bayar);

-- Katalog film
CREATE TABLE film (
    film_id       INT           NOT NULL AUTO_INCREMENT,
    judul         VARCHAR(150)  NOT NULL,
    tahun_rilis   YEAR          NULL,
    durasi_menit  INT           NULL,
    rating_usia   VARCHAR(5)    NULL,
    sinopsis      TEXT          NULL,
    CONSTRAINT pk_film PRIMARY KEY (film_id),
    CONSTRAINT chk_film_durasi CHECK (durasi_menit > 0),
    CONSTRAINT chk_film_rating_usia CHECK (rating_usia IN ('SU','13+','17+','21+'))
) ENGINE = InnoDB;

-- Genre film
CREATE TABLE genre (
    genre_id    INT          NOT NULL AUTO_INCREMENT,
    nama_genre  VARCHAR(50)  NOT NULL,
    CONSTRAINT pk_genre PRIMARY KEY (genre_id),
    CONSTRAINT uq_genre_nama UNIQUE (nama_genre)
) ENGINE = InnoDB;

-- Penghubung many-to-many film <-> genre (ikut terhapus jika film/genre dihapus)
CREATE TABLE film_genre (
    film_id   INT  NOT NULL,
    genre_id  INT  NOT NULL,
    CONSTRAINT pk_film_genre PRIMARY KEY (film_id, genre_id),
    CONSTRAINT fk_film_genre_film FOREIGN KEY (film_id)
        REFERENCES film (film_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_film_genre_genre FOREIGN KEY (genre_id)
        REFERENCES genre (genre_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE = InnoDB;

SHOW TABLES;
