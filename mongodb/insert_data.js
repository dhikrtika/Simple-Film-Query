// insert_data.js
// Membuat 3 collection (dengan validasi $jsonSchema), mengisi data awal, dan membuat index.
// Jalankan: mongosh mongodb/insert_data.js
// Collection dihapus dulu, jadi aman dijalankan ulang. Tanggal relatif terhadap hari ini;
// data dibangkitkan dengan seed tetap sehingga hasilnya selalu sama.

db = db.getSiblingDB("streaming_log");

// Tanggal n hari lalu pada jam tertentu
const SATU_HARI_MS = 24 * 60 * 60 * 1000;

function hariLalu(n, jam = 19, menit = 0) {
  const d = new Date(Date.now() - n * SATU_HARI_MS);
  d.setHours(jam, menit, 0, 0);
  return d;
}

// Tambah n detik ke sebuah Date
function tambahDetik(tanggal, detik) {
  return new Date(tanggal.getTime() + detik * 1000);
}

// Pembangkit acak dengan seed tetap (mulberry32), agar data selalu sama
function buatPrng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const acak = buatPrng(20261201);
const acakInt = (min, max) => min + Math.floor(acak() * (max - min + 1)); // inklusif

// ===== Membuat collection =====
print("== Menyiapkan collection di database streaming_log ==");
["riwayat_tontonan", "ulasan_film", "log_aktivitas"].forEach((nama) => {
  db.getCollection(nama).drop();
});

// riwayat_tontonan: satu dokumen = satu sesi menonton
db.createCollection("riwayat_tontonan", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      title: "Validasi sesi menonton",
      required: ["user_id", "film_id", "mulai", "durasi_tonton_detik", "tamat"],
      properties: {
        user_id: { bsonType: "int", minimum: 1, description: "user_id dari MySQL, wajib int" },
        film_id: { bsonType: "int", minimum: 1, description: "film_id dari MySQL, wajib int" },
        judul: { bsonType: "string", description: "snapshot judul film saat ditonton" },
        mulai: { bsonType: "date", description: "waktu mulai menonton, wajib date" },
        selesai: { bsonType: "date" },
        posisi_terakhir_detik: { bsonType: "int", minimum: 0 },
        durasi_tonton_detik: { bsonType: "int", minimum: 0, description: "wajib int >= 0" },
        tamat: { bsonType: "bool", description: "true jika menonton >= 90% durasi film" },
        perangkat: {
          bsonType: "object",
          properties: {
            jenis: { bsonType: "string" },
            os: { bsonType: "string" },
          },
        },
        events: {
          bsonType: "array",
          items: {
            bsonType: "object",
            required: ["aksi", "detik", "waktu"],
            properties: {
              aksi: { enum: ["play", "pause", "seek", "stop"], description: "jenis aksi pemutar" },
              detik: { bsonType: "int", minimum: 0 },
              waktu: { bsonType: "date" },
            },
          },
        },
      },
    },
  },
});

// ulasan_film: ulasan + balasan bersarang + daftar user yang menyukai
db.createCollection("ulasan_film", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      title: "Validasi ulasan film",
      required: ["film_id", "user_id", "rating", "tanggal"],
      properties: {
        film_id: { bsonType: "int", minimum: 1 },
        user_id: { bsonType: "int", minimum: 1 },
        rating: { bsonType: "int", minimum: 1, maximum: 5, description: "rating wajib int 1-5" },
        komentar: { bsonType: "string" },
        tanggal: { bsonType: "date" },
        disukai_oleh: { bsonType: "array", items: { bsonType: "int" } },
        balasan: {
          bsonType: "array",
          items: {
            bsonType: "object",
            required: ["user_id", "isi", "tanggal"],
            properties: {
              user_id: { bsonType: "int" },
              isi: { bsonType: "string" },
              tanggal: { bsonType: "date" },
            },
          },
        },
      },
    },
  },
});

// log_aktivitas: isi field "detail" berbeda-beda per jenis aktivitas
db.createCollection("log_aktivitas", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      title: "Validasi log aktivitas",
      required: ["user_id", "aktivitas", "waktu"],
      properties: {
        user_id: { bsonType: "int", minimum: 1 },
        aktivitas: {
          enum: ["login", "logout", "cari", "ganti_paket", "perpanjang_langganan", "tonton"],
          description: "jenis aktivitas yang diizinkan",
        },
        waktu: { bsonType: "date" },
        detail: { bsonType: "object" },
      },
    },
  },
});

// ===== Insert riwayat_tontonan (60 sesi) =====
// Durasi film (menit) per film_id, sama dengan film.durasi_menit di MySQL
const DURASI_FILM_MENIT = {
  1: 112, 2: 128, 3: 142, 4: 95, 5: 101, 6: 88, 7: 119, 8: 105,
  9: 136, 10: 92, 11: 85, 12: 124, 13: 110, 14: 98, 15: 150,
};

// Snapshot judul film (sama dengan film.judul di MySQL saat data dibuat).
// Riwayat tetap bisa dibaca walaupun film nanti dihapus dari MySQL.
const JUDUL_FILM = {
  1: "Bayang di Ujung Senja",
  2: "Pasukan Garuda Merah",
  3: "Gerbang Bintang Nusantara",
  4: "Tawa di Warung Kopi",
  5: "Rumah Kosong Nomor 13",
  6: "Petualangan Si Kancil Digital",
  7: "Misteri Kereta Malam",
  8: "Cinta di Bawah Hujan Bogor",
  9: "Ekspedisi Mars Pertama",
  10: "Kampung Hantu Tertawa",
  11: "Robot Penjaga Sawah",
  12: "Detik Terakhir di Jakarta",
  13: "Surat untuk Ibu",
  14: "Laskar Pendekar Muda",
  15: "Dimensi Ketujuh",
};

const DAFTAR_PERANGKAT = [
  { jenis: "Smart TV", os: "Android TV" },
  { jenis: "Smart TV", os: "Tizen" },
  { jenis: "HP", os: "Android" },
  { jenis: "HP", os: "iOS" },
  { jenis: "Laptop", os: "Windows" },
  { jenis: "Laptop", os: "macOS" },
  { jenis: "Tablet", os: "iPadOS" },
  { jenis: "Tablet", os: "Android" },
];

// Jumlah sesi: film 3 = 9, film 7 = 8, film 1 = 7, film lain = 3 (total 60)
const kumpulanFilm = [];
const jumlahSesiFilm = { 3: 9, 7: 8, 1: 7 };
for (let f = 1; f <= 15; f++) {
  const n = jumlahSesiFilm[f] || 3;
  for (let i = 0; i < n; i++) kumpulanFilm.push(f);
}
// Acak urutan film (Fisher-Yates)
for (let i = kumpulanFilm.length - 1; i > 0; i--) {
  const j = Math.floor(acak() * (i + 1));
  [kumpulanFilm[i], kumpulanFilm[j]] = [kumpulanFilm[j], kumpulanFilm[i]];
}

// Rentang waktu sesi per user (hari lalu):
// user 1-5 dalam 28 hari terakhir, user 6-7 35-55 hari, user 8 45-60 hari,
// user 9 60-90 hari, user 10 tidak punya sesi.
const rencanaUser = [
  { user_id: 1, jumlah: 12, dari: 1, sampai: 28 },
  { user_id: 2, jumlah: 8, dari: 1, sampai: 28 },
  { user_id: 3, jumlah: 7, dari: 1, sampai: 20 },
  { user_id: 4, jumlah: 7, dari: 1, sampai: 3 },
  { user_id: 5, jumlah: 7, dari: 1, sampai: 15 },
  { user_id: 6, jumlah: 4, dari: 35, sampai: 55 },
  { user_id: 7, jumlah: 4, dari: 35, sampai: 55 },
  { user_id: 8, jumlah: 5, dari: 45, sampai: 60 },
  { user_id: 9, jumlah: 6, dari: 60, sampai: 90 },
];

const sesiTontonan = [];
let idxFilm = 0;
rencanaUser.forEach((r) => {
  const perangkatFavorit = DAFTAR_PERANGKAT[r.user_id % DAFTAR_PERANGKAT.length];
  for (let k = 0; k < r.jumlah; k++) {
    const filmId = kumpulanFilm[idxFilm++];
    const durasiFilmDetik = DURASI_FILM_MENIT[filmId] * 60;
    const mulai = hariLalu(acakInt(r.dari, r.sampai), acakInt(17, 22), acakInt(0, 59));

    // Sebagian besar tamat, sebagian berhenti di tengah
    const porsi = acak() < 0.6 ? 0.92 + acak() * 0.08 : 0.2 + acak() * 0.6;
    const ditonton = Math.round(durasiFilmDetik * porsi);
    const tamat = ditonton >= 0.9 * durasiFilmDetik;

    // Events: play -> (pause -> play) -> (seek) -> stop
    const events = [{ aksi: "play", detik: NumberInt(0), waktu: mulai }];
    let jeda = 0; // total detik jeda (pause) untuk menghitung waktu selesai
    if (acak() < 0.6) {
      const titikPause = Math.round(ditonton * (0.3 + acak() * 0.3));
      const lamaJeda = acakInt(120, 900);
      events.push({ aksi: "pause", detik: NumberInt(titikPause), waktu: tambahDetik(mulai, titikPause) });
      jeda += lamaJeda;
      events.push({ aksi: "play", detik: NumberInt(titikPause), waktu: tambahDetik(mulai, titikPause + jeda) });
    }
    if (acak() < 0.3) {
      // Mundur 60 detik di sekitar 70% tontonan
      const titikSeek = Math.round(ditonton * 0.7);
      events.push({ aksi: "seek", detik: NumberInt(Math.max(0, titikSeek - 60)), waktu: tambahDetik(mulai, titikSeek + jeda) });
    }
    const selesai = tambahDetik(mulai, ditonton + jeda);
    events.push({ aksi: "stop", detik: NumberInt(ditonton), waktu: selesai });

    // Sesekali memakai perangkat lain
    const perangkat = acak() < 0.7 ? perangkatFavorit : DAFTAR_PERANGKAT[acakInt(0, DAFTAR_PERANGKAT.length - 1)];

    sesiTontonan.push({
      user_id: NumberInt(r.user_id),
      film_id: NumberInt(filmId),
      judul: JUDUL_FILM[filmId],
      mulai: mulai,
      selesai: selesai,
      posisi_terakhir_detik: NumberInt(ditonton),
      durasi_tonton_detik: NumberInt(ditonton),
      tamat: tamat,
      perangkat: { jenis: perangkat.jenis, os: perangkat.os },
      events: events,
    });
  }
});
db.riwayat_tontonan.insertMany(sesiTontonan);

// ===== Insert ulasan_film (25 ulasan) =====
// balasan & disukai_oleh opsional
function ulasan(filmId, userId, rating, komentar, hari, disukaiOleh = [], balasan = []) {
  const dok = {
    film_id: NumberInt(filmId),
    user_id: NumberInt(userId),
    rating: NumberInt(rating),
    komentar: komentar,
    tanggal: hariLalu(hari, 21),
  };
  if (disukaiOleh.length > 0) dok.disukai_oleh = disukaiOleh.map((u) => NumberInt(u));
  if (balasan.length > 0) {
    dok.balasan = balasan.map((b) => ({ user_id: NumberInt(b[0]), isi: b[1], tanggal: hariLalu(b[2], 22) }));
  }
  return dok;
}

const dataUlasan = [
  // Film 3
  ulasan(3, 1, 5, "Plot twist-nya keren, tidak tertebak sama sekali!", 20, [2, 4, 5], [[4, "Setuju banget, endingnya bikin merinding", 19]]),
  ulasan(3, 2, 5, "Sinematografinya indah, wajib ditonton di Smart TV.", 15, [1, 3]),
  ulasan(3, 4, 4, "Bagus, cuma bagian tengahnya agak lambat.", 2, [], [[1, "Tapi bagian akhirnya terbayar kok", 1]]),
  ulasan(3, 5, 5, "Film terbaik tahun ini menurut saya.", 10, [1, 2, 4]),
  ulasan(3, 9, 4, "Akting pemeran utamanya juara.", 70),
  // Film 7
  ulasan(7, 3, 5, "Ceritanya menyentuh, sampai menangis di akhir.", 12, [1, 5], [[5, "Sama, saya juga terharu", 11], [2, "Wajib nonton sama keluarga", 10]]),
  ulasan(7, 1, 4, "Musik latarnya keren sekali.", 8),
  ulasan(7, 2, 5, "Penulisan dialognya rapi dan natural.", 6, [3]),
  ulasan(7, 8, 4, "Bagus, durasinya pas.", 50),
  // Film 1
  ulasan(1, 1, 5, "Ceritanya hangat dan menyentuh dari awal sampai akhir!", 25, [2, 3, 4, 5], [[3, "Akting kakek pelukisnya mantap", 24]]),
  ulasan(1, 3, 4, "Bagus, tapi alurnya agak lambat di awal.", 14),
  ulasan(1, 5, 4, "Cocok untuk ditonton akhir pekan.", 9, [1]),
  ulasan(1, 6, 5, "Salah satu film drama lokal terbaik.", 40),
  // Film lain
  ulasan(2, 2, 3, "Lumayan, tapi mudah ditebak.", 18),
  ulasan(4, 4, 2, "Leluconnya kurang lucu untuk film komedi.", 3, [], [[6, "Menurut saya cukup lucu kok", 2]]),
  ulasan(5, 5, 4, "Suasana horornya bikin merinding.", 7),
  ulasan(6, 1, 5, "Animasinya lucu, anak-anak suka.", 5, [2]),
  ulasan(8, 7, 3, "Biasa saja, tapi tidak membosankan.", 45),
  ulasan(9, 9, 2, "Konsep fiksi ilmiahnya kurang masuk akal.", 80),
  ulasan(10, 8, 4, "Durasi panjang tapi tidak terasa.", 55),
  ulasan(11, 3, 3, "Ceritanya standar.", 16),
  ulasan(12, 6, 4, "Pendek dan padat, pas buat santai.", 38),
  ulasan(13, 2, 1, "Alurnya membingungkan.", 22, [], [[1, "Coba tonton ulang, ada petunjuk tersembunyi", 21]]),
  ulasan(14, 7, 3, "Lumayan untuk mengisi waktu.", 42),
  ulasan(15, 1, 4, "Drama keluarga yang hangat.", 4),
];
db.ulasan_film.insertMany(dataUlasan);

// ===== Insert log_aktivitas (±50 log) =====
// Field tambahan berbeda per jenis aktivitas
function log(userId, aktivitas, hari, jam, menit, tambahan = {}) {
  return Object.assign(
    { user_id: NumberInt(userId), aktivitas: aktivitas, waktu: hariLalu(hari, jam, menit) },
    tambahan
  );
}
const ip = (n) => "10.0.0." + n;

const dataLog = [
  // User 1
  log(1, "login", 1, 18, 55, { perangkat: "Smart TV", ip: ip(11) }),
  log(1, "cari", 1, 18, 58, { detail: { kata_kunci: "film aksi terbaru" } }),
  log(1, "logout", 1, 22, 10),
  log(1, "login", 3, 19, 5, { perangkat: "iPhone", ip: ip(12) }),
  log(1, "login", 6, 20, 0, { perangkat: "Smart TV", ip: ip(11) }),
  log(1, "ganti_paket", 10, 9, 30, { detail: { dari: "Standard", ke: "Premium" } }),
  log(1, "perpanjang_langganan", 10, 9, 35, { detail: { paket: "Premium", metode: "kartu_kredit" } }),
  // User 2
  log(2, "login", 2, 20, 0, { perangkat: "Laptop", ip: ip(21) }),
  log(2, "cari", 2, 20, 3, { detail: { kata_kunci: "drama keluarga" } }),
  log(2, "logout", 2, 23, 0),
  log(2, "login", 5, 19, 30, { perangkat: "Android", ip: ip(22) }),
  log(2, "perpanjang_langganan", 5, 19, 40, { detail: { paket: "Standard", metode: "e-wallet" } }),
  // User 3
  log(3, "login", 1, 21, 0, { perangkat: "Tablet", ip: ip(31) }),
  log(3, "cari", 1, 21, 2, { detail: { kata_kunci: "horor korea" } }),
  log(3, "login", 4, 19, 45, { perangkat: "iPhone", ip: ip(5) }),
  log(3, "logout", 4, 22, 30),
  log(3, "ganti_paket", 20, 10, 0, { detail: { dari: "Standard", ke: "Basic" } }),
  // User 4
  log(4, "login", 1, 19, 15, { perangkat: "Smart TV", ip: ip(41) }),
  log(4, "login", 3, 8, 0, { perangkat: "Laptop", ip: ip(42) }),
  log(4, "perpanjang_langganan", 3, 8, 5, { detail: { paket: "Premium", metode: "transfer" } }),
  log(4, "tonton", 2, 20, 0, { detail: { film_id: 3 } }),
  // User 5
  log(5, "login", 2, 18, 0, { perangkat: "Android", ip: ip(51) }),
  log(5, "cari", 2, 18, 4, { detail: { kata_kunci: "sci-fi luar angkasa" } }),
  log(5, "login", 6, 19, 0, { perangkat: "Laptop", ip: ip(52) }),
  log(5, "logout", 6, 21, 45),
  // User 6
  log(6, "login", 4, 12, 0, { perangkat: "Android", ip: ip(61) }),
  log(6, "cari", 4, 12, 3, { detail: { kata_kunci: "animasi lucu" } }),
  log(6, "login", 40, 20, 0, { perangkat: "Android", ip: ip(61) }),
  // User 7
  log(7, "login", 5, 13, 0, { perangkat: "Laptop", ip: ip(71) }),
  log(7, "logout", 5, 13, 20),
  log(7, "login", 38, 19, 0, { perangkat: "Laptop", ip: ip(71) }),
  // User 8
  log(8, "login", 50, 19, 0, { perangkat: "Smart TV", ip: ip(81) }),
  log(8, "login", 58, 20, 0, { perangkat: "Smart TV", ip: ip(81) }),
  log(8, "cari", 58, 20, 5, { detail: { kata_kunci: "film perang" } }),
  log(8, "logout", 50, 22, 30),
  // User 9
  log(9, "login", 65, 19, 0, { perangkat: "iPhone", ip: ip(91) }),
  log(9, "login", 85, 20, 0, { perangkat: "iPhone", ip: ip(91) }),
  log(9, "ganti_paket", 30, 10, 0, { detail: { dari: "Basic", ke: "Standard" } }),
  log(9, "logout", 65, 23, 0),
  // User 10
  log(10, "login", 1, 10, 0, { perangkat: "Android", ip: ip(101) }),
  log(10, "cari", 1, 10, 2, { detail: { kata_kunci: "film gratis" } }),
  log(10, "login", 3, 11, 0, { perangkat: "Android", ip: ip(101) }),
  log(10, "cari", 3, 11, 5, { detail: { kata_kunci: "harga paket langganan" } }),
  // Aktivitas beberapa hari terakhir
  log(1, "tonton", 1, 19, 0, { detail: { film_id: 7 } }),
  log(2, "tonton", 2, 20, 10, { detail: { film_id: 3 } }),
  log(3, "tonton", 1, 21, 10, { detail: { film_id: 1 } }),
  log(5, "tonton", 2, 18, 10, { detail: { film_id: 5 } }),
  log(4, "logout", 1, 22, 0),
  log(1, "cari", 3, 19, 8, { detail: { kata_kunci: "thriller psikologis" } }),
  log(2, "login", 1, 7, 0, { perangkat: "Laptop", ip: ip(21) }),
];
db.log_aktivitas.insertMany(dataLog);

// ===== Index =====
db.riwayat_tontonan.createIndex({ user_id: 1, mulai: -1 }, { name: "idx_user_mulai" });
db.riwayat_tontonan.createIndex({ film_id: 1 }, { name: "idx_film" });
db.ulasan_film.createIndex({ film_id: 1 }, { name: "idx_film" });
db.log_aktivitas.createIndex({ user_id: 1, waktu: -1 }, { name: "idx_user_waktu" });

// ===== Ringkasan =====
print("== Ringkasan jumlah dokumen ==");
print("riwayat_tontonan : " + db.riwayat_tontonan.countDocuments());
print("ulasan_film      : " + db.ulasan_film.countDocuments());
print("log_aktivitas    : " + db.log_aktivitas.countDocuments());
print("Selesai: data contoh MongoDB siap dipakai.");
