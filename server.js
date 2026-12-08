// server.js
// Server Express yang menggabungkan data MySQL (streaming_db) dan MongoDB (streaming_log).
// - /api/...         : 7 menu query gabungan
// - /api/kelola/...  : tambah, ubah, hapus data (users, film, ulasan, riwayat)
// Jalankan: npm install && npm start, lalu buka http://localhost:3000

import express from 'express';
import mysql from 'mysql2/promise';
import { MongoClient, ObjectId } from 'mongodb';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
process.loadEnvFile(path.join(__dirname, '.env'));

// ===== Koneksi database =====
// MySQL login sebagai app_streaming (hak akses: sql/04_dcl.sql).
// MYSQL_SOCKET dipakai jika diisi; selain itu host + port.
const mysqlPool = mysql.createPool({
  socketPath: process.env.MYSQL_SOCKET || undefined,
  host: process.env.MYSQL_HOST,
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DB,
  dateStrings: true,          // DATE tetap string 'yyyy-mm-dd'
  connectionLimit: 5,
});

// MongoDB
const mongoClient = new MongoClient(process.env.MONGO_URI, { serverSelectionTimeoutMS: 3000 });
let mongoDb = null;
async function getMongo() {
  if (!mongoDb) {
    await mongoClient.connect();
    mongoDb = mongoClient.db(process.env.MONGO_DB);
  }
  return mongoDb;
}

async function sql(teks, params = []) {
  const [rows] = await mysqlPool.query(teks, params);
  return rows;
}

// ===== Fungsi bantu =====
const angkaID = new Intl.NumberFormat('id-ID');
const rupiah = (n) => 'Rp ' + angkaID.format(Math.round(Number(n)));
const dua = (n) => String(n).padStart(2, '0');

// Date -> 'dd-mm-yyyy HH:MM'; string 'yyyy-mm-dd' -> 'dd-mm-yyyy'
function waktu(nilai) {
  if (nilai == null) return '-';
  if (nilai instanceof Date) {
    return `${dua(nilai.getDate())}-${dua(nilai.getMonth() + 1)}-${nilai.getFullYear()} ` +
           `${dua(nilai.getHours())}:${dua(nilai.getMinutes())}`;
  }
  const [y, m, d] = String(nilai).slice(0, 10).split('-');
  return `${d}-${m}-${y}`;
}

function tolak(pesan) {
  const err = new Error(pesan);
  err.status = 400;
  return err;
}

function angkaWajib(nilai, nama) {
  const n = Number(nilai);
  if (!Number.isInteger(n) || n <= 0) throw tolak(`${nama} harus berupa angka bulat positif.`);
  return n;
}

function teksWajib(nilai, nama, maks) {
  const t = String(nilai ?? '').trim();
  if (!t) throw tolak(`${nama} wajib diisi.`);
  if (t.length > maks) throw tolak(`${nama} maksimal ${maks} karakter.`);
  return t;
}

// Parameter opsional dari query string: bilangan bulat dalam rentang [min, maks]
function angkaPilihan(nilai, bawaan, min, maks) {
  if (nilai === undefined || nilai === '') return bawaan;
  const n = Number(nilai);
  if (!Number.isInteger(n) || n < min || n > maks) throw tolak(`Nilai pilihan harus ${min}-${maks}.`);
  return n;
}

const kosongJadiNull = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : v);

// Judul dari MySQL; jika film sudah dihapus, pakai snapshot judul di dokumen MongoDB
function judulFilm(judulMySQL, filmId, snapshot) {
  if (judulMySQL) return judulMySQL;
  return snapshot ? `${snapshot} (film dihapus)` : `(film_id ${filmId})`;
}

function objectIdWajib(nilai) {
  if (!ObjectId.isValid(nilai)) throw tolak('ID dokumen MongoDB tidak valid.');
  return new ObjectId(nilai);
}

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ===== Status koneksi & data dropdown =====
app.get('/api/status', async (req, res) => {
  const status = { mysql: false, mongodb: false };
  try { await sql('SELECT 1'); status.mysql = true; } catch { /* tidak terhubung */ }
  try { await (await getMongo()).command({ ping: 1 }); status.mongodb = true; } catch { mongoDb = null; }
  res.json(status);
});

app.get('/api/pilihan', async (req, res) => {
  const [users, film, paket, genre] = await Promise.all([
    sql('SELECT user_id AS id, nama FROM users ORDER BY user_id'),
    sql('SELECT film_id AS id, judul AS nama FROM film ORDER BY film_id'),
    sql('SELECT paket_id AS id, nama_paket AS nama, harga FROM paket_langganan ORDER BY paket_id'),
    sql('SELECT genre_id AS id, nama_genre AS nama FROM genre ORDER BY nama_genre'),
  ]);
  res.json({ users, film, paket, genre });
});

// ===== Menu 1: riwayat tontonan user =====
app.get('/api/riwayat/:userId', async (req, res) => {
  const userId = angkaWajib(req.params.userId, 'user_id');
  const jumlah = angkaPilihan(req.query.jumlah, 10, 1, 100);
  const db = await getMongo();

  // MySQL: nama user
  const [user] = await sql('SELECT nama FROM users WHERE user_id = ?', [userId]);
  if (!user) return res.json({ status: 'ditolak', pesan: `User ${userId} tidak ditemukan di MySQL.` });

  // MongoDB: sesi terakhir
  const sesi = await db.collection('riwayat_tontonan')
    .find({ user_id: userId }).sort({ mulai: -1 }).limit(jumlah).toArray();

  // MySQL: judul film dari film_id di sesi
  const filmIds = [...new Set(sesi.map((s) => s.film_id))];
  const judul = {};
  if (filmIds.length) {
    for (const f of await sql('SELECT film_id, judul FROM film WHERE film_id IN (?)', [filmIds])) {
      judul[f.film_id] = f.judul;
    }
  }

  res.json({
    status: 'sukses',
    info: [`User: ${user.nama} (user_id ${userId}) — ${sesi.length} sesi terakhir`],
    tabel: [{
      kolom: ['Tanggal', 'Judul Film', 'Durasi (menit)', 'Tamat', 'Perangkat'],
      baris: sesi.map((s) => [
        waktu(s.mulai),
        judulFilm(judul[s.film_id], s.film_id, s.judul),
        Math.round((s.durasi_tonton_detik ?? 0) / 60),
        s.tamat ? 'Ya' : 'Tidak',
        `${s.perangkat?.jenis ?? '-'} (${s.perangkat?.os ?? '-'})`,
      ]),
    }],
    query: [
      { db: 'MySQL', teks: `SELECT nama FROM users WHERE user_id = ${userId};` },
      { db: 'MongoDB', teks: `db.riwayat_tontonan.find({ user_id: ${userId} }).sort({ mulai: -1 }).limit(${jumlah})` },
      { db: 'MySQL', teks: `SELECT film_id, judul FROM film WHERE film_id IN (${filmIds.join(', ') || '-'});` },
    ],
  });
});

// ===== Menu 2: film terpopuler (opsional per genre) =====
app.get('/api/top-film', async (req, res) => {
  const jumlah = angkaPilihan(req.query.jumlah, 5, 1, 50);
  const genreId = angkaPilihan(req.query.genre, 0, 0, 1e6);   // 0 = semua genre
  const db = await getMongo();
  const query = [];

  // MySQL (jika genre dipilih): film_id yang ber-genre tersebut
  const match = {};
  if (genreId) {
    const ids = (await sql('SELECT film_id FROM film_genre WHERE genre_id = ?', [genreId])).map((r) => r.film_id);
    match.film_id = { $in: ids };
    query.push({ db: 'MySQL', teks: `SELECT film_id FROM film_genre WHERE genre_id = ${genreId};  -- hasil: ${ids.join(', ') || '-'}` });
  }

  // MongoDB: jumlah sesi per film
  const top = await db.collection('riwayat_tontonan').aggregate([
    { $match: match },
    { $group: { _id: '$film_id', jumlah_sesi: { $sum: 1 }, judul: { $first: '$judul' } } },
    { $sort: { jumlah_sesi: -1, _id: 1 } },
    { $limit: jumlah },
  ]).toArray();
  const filmIds = top.map((t) => t._id);
  query.push({ db: 'MongoDB', teks: `db.riwayat_tontonan.aggregate([\n${genreId ? `  { $match: { film_id: { $in: [...film_id genre] } } },\n` : ''}  { $group: { _id: "$film_id", jumlah_sesi: { $sum: 1 } } },\n  { $sort: { jumlah_sesi: -1 } },\n  { $limit: ${jumlah} }\n])` });

  // MySQL: judul + genre
  const info = {};
  if (filmIds.length) {
    const rows = await sql(
      `SELECT f.film_id, f.judul,
              GROUP_CONCAT(g.nama_genre ORDER BY g.nama_genre SEPARATOR ', ') AS genre
         FROM film f
         LEFT JOIN film_genre fg ON fg.film_id = f.film_id
         LEFT JOIN genre g       ON g.genre_id = fg.genre_id
        WHERE f.film_id IN (?)
        GROUP BY f.film_id, f.judul`, [filmIds]);
    for (const r of rows) info[r.film_id] = r;
  }

  // MongoDB: rata-rata rating
  const rating = {};
  for (const r of await db.collection('ulasan_film').aggregate([
    { $match: { film_id: { $in: filmIds } } },
    { $group: { _id: '$film_id', rata: { $avg: '$rating' }, jumlah: { $sum: 1 } } },
  ]).toArray()) rating[r._id] = r;

  res.json({
    status: 'sukses',
    tabel: [{
      kolom: ['#', 'film_id', 'Judul', 'Genre', 'Jumlah Sesi', 'Rata-rata Rating', 'Jumlah Ulasan'],
      baris: top.map((t, i) => [
        i + 1, t._id,
        judulFilm(info[t._id]?.judul, t._id, t.judul),
        info[t._id]?.genre ?? '-',
        t.jumlah_sesi,
        rating[t._id] ? rating[t._id].rata.toFixed(2) : '-',
        rating[t._id]?.jumlah ?? 0,
      ]),
    }],
    query: [
      ...query,
      { db: 'MySQL', teks: `SELECT f.film_id, f.judul, GROUP_CONCAT(g.nama_genre) AS genre\n  FROM film f\n  LEFT JOIN film_genre fg ON fg.film_id = f.film_id\n  LEFT JOIN genre g ON g.genre_id = fg.genre_id\n WHERE f.film_id IN (${filmIds.join(', ')})\n GROUP BY f.film_id, f.judul;` },
      { db: 'MongoDB', teks: `db.ulasan_film.aggregate([\n  { $match: { film_id: { $in: [${filmIds.join(', ')}] } } },\n  { $group: { _id: "$film_id", rata: { $avg: "$rating" } } }\n])` },
    ],
  });
});

// ===== Menu 3: user aktif yang tidak menonton N hari terakhir =====
app.get('/api/aktif-tidak-menonton', async (req, res) => {
  const hari = angkaPilihan(req.query.hari, 30, 1, 365);
  const db = await getMongo();

  // MySQL: pelanggan aktif
  const aktif = await sql(
    'SELECT user_id, nama, email, nama_paket, tgl_berakhir, sisa_hari FROM v_langganan_aktif ORDER BY user_id');

  // MongoDB: user yang menonton N hari terakhir
  const batas = new Date(Date.now() - hari * 24 * 60 * 60 * 1000);
  const menonton = new Set(await db.collection('riwayat_tontonan').distinct('user_id', { mulai: { $gte: batas } }));

  // Selisih: aktif - menonton
  const hasil = aktif.filter((u) => !menonton.has(u.user_id));

  res.json({
    status: 'sukses',
    info: [
      `Pelanggan aktif (MySQL): ${aktif.length} user`,
      `Menonton ${hari} hari terakhir (MongoDB): ${menonton.size} user`,
      `Aktif tapi tidak menonton: ${hasil.length} user`,
    ],
    tabel: [{
      kolom: ['user_id', 'Nama', 'Email', 'Paket', 'Berakhir', 'Sisa Hari'],
      baris: hasil.map((u) => [u.user_id, u.nama, u.email, u.nama_paket, waktu(u.tgl_berakhir), u.sisa_hari]),
    }],
    query: [
      { db: 'MySQL', teks: 'SELECT user_id, nama, email, nama_paket, tgl_berakhir, sisa_hari\n  FROM v_langganan_aktif;' },
      { db: 'MongoDB', teks: `db.riwayat_tontonan.distinct("user_id", {\n  mulai: { $gte: ISODate("${batas.toISOString()}") }\n})` },
      { db: 'Aplikasi', teks: 'hasil = pelanggan_aktif (MySQL) − user_yang_menonton (MongoDB)' },
    ],
  });
});

// ===== Menu 4: pendapatan vs jam tonton per paket =====
app.get('/api/pendapatan', async (req, res) => {
  const hari = angkaPilihan(req.query.hari, 0, 0, 365);   // 0 = seluruh riwayat
  const db = await getMongo();

  // MySQL: pendapatan per paket + paket tiap user aktif
  const pendapatan = await sql(
    'SELECT paket_id, nama_paket, jumlah_transaksi, total_pendapatan FROM v_pendapatan_per_paket ORDER BY paket_id');
  const mapping = await sql("SELECT user_id, paket_id FROM langganan WHERE status = 'aktif'");

  // MongoDB: total detik tonton per user (opsional: hanya N hari terakhir)
  const match = { user_id: { $in: mapping.map((m) => m.user_id) } };
  if (hari) match.mulai = { $gte: new Date(Date.now() - hari * 24 * 60 * 60 * 1000) };
  const durasiUser = {};
  for (const r of await db.collection('riwayat_tontonan').aggregate([
    { $match: match },
    { $group: { _id: '$user_id', total: { $sum: '$durasi_tonton_detik' } } },
  ]).toArray()) durasiUser[r._id] = r.total;

  // Jumlahkan per paket
  const detikPaket = {}, userPaket = {};
  for (const m of mapping) {
    detikPaket[m.paket_id] = (detikPaket[m.paket_id] ?? 0) + (durasiUser[m.user_id] ?? 0);
    userPaket[m.paket_id] = (userPaket[m.paket_id] ?? 0) + 1;
  }

  res.json({
    status: 'sukses',
    tabel: [{
      kolom: ['Paket', 'Transaksi', 'Pendapatan', 'User Aktif', 'Total Jam Tonton', 'Rupiah per Jam'],
      baris: pendapatan.map((p) => {
        const jam = (detikPaket[p.paket_id] ?? 0) / 3600;
        return [p.nama_paket, p.jumlah_transaksi, rupiah(p.total_pendapatan), userPaket[p.paket_id] ?? 0,
                jam.toFixed(1), jam > 0 ? rupiah(p.total_pendapatan / jam) : '-'];
      }),
    }],
    info: [`Jam tonton dari user yang saat ini berlangganan aktif, periode: ${hari ? `${hari} hari terakhir` : 'seluruh riwayat'}.`],
    query: [
      { db: 'MySQL', teks: 'SELECT * FROM v_pendapatan_per_paket;' },
      { db: 'MySQL', teks: "SELECT user_id, paket_id FROM langganan WHERE status = 'aktif';" },
      { db: 'MongoDB', teks: `db.riwayat_tontonan.aggregate([\n  { $match: { user_id: { $in: [...user aktif] }${hari ? `, mulai: { $gte: <${hari} hari lalu> }` : ''} } },\n  { $group: { _id: "$user_id", total: { $sum: "$durasi_tonton_detik" } } }\n])` },
    ],
  });
});

// ===== Menu 5: riwayat login + status langganan =====
app.get('/api/login/:userId', async (req, res) => {
  const userId = angkaWajib(req.params.userId, 'user_id');
  const jumlah = angkaPilihan(req.query.jumlah, 10, 1, 100);
  const db = await getMongo();

  // MySQL: profil, langganan, fn_sisa_hari()
  const [user] = await sql('SELECT nama FROM users WHERE user_id = ?', [userId]);
  if (!user) return res.json({ status: 'ditolak', pesan: `User ${userId} tidak ditemukan di MySQL.` });
  const [lg] = await sql(
    `SELECT l.status, p.nama_paket, l.tgl_berakhir
       FROM langganan l JOIN paket_langganan p ON p.paket_id = l.paket_id
      WHERE l.user_id = ?
      ORDER BY (l.status = 'aktif') DESC, l.tgl_mulai DESC, l.langganan_id DESC
      LIMIT 1`, [userId]);
  const [{ sisa }] = await sql('SELECT fn_sisa_hari(?) AS sisa', [userId]);

  // MongoDB: login terakhir
  const login = await db.collection('log_aktivitas')
    .find({ user_id: userId, aktivitas: 'login' }).sort({ waktu: -1 }).limit(jumlah).toArray();

  res.json({
    status: 'sukses',
    tabel: [
      {
        judul: 'Profil & langganan (MySQL)',
        kolom: ['user_id', 'Nama', 'Status Langganan', 'Paket', 'Berakhir', 'Sisa Hari (fn_sisa_hari)'],
        baris: [[userId, user.nama, lg?.status ?? 'belum pernah berlangganan', lg?.nama_paket ?? '-',
                 waktu(lg?.tgl_berakhir), sisa]],
      },
      {
        judul: `${jumlah} login terakhir (MongoDB)`,
        kolom: ['Waktu Login', 'Perangkat', 'IP'],
        baris: login.map((l) => [waktu(l.waktu), l.perangkat ?? '-', l.ip ?? '-']),
      },
    ],
    query: [
      { db: 'MySQL', teks: `SELECT l.status, p.nama_paket, l.tgl_berakhir\n  FROM langganan l JOIN paket_langganan p ON p.paket_id = l.paket_id\n WHERE l.user_id = ${userId} ...;` },
      { db: 'MySQL', teks: `SELECT fn_sisa_hari(${userId});` },
      { db: 'MongoDB', teks: `db.log_aktivitas.find({ user_id: ${userId}, aktivitas: "login" })\n  .sort({ waktu: -1 }).limit(${jumlah})` },
    ],
  });
});

// ===== Menu 6: tonton film (cek MySQL, tulis MongoDB) =====
app.post('/api/tonton', async (req, res) => {
  const userId = angkaWajib(req.body.user_id, 'user_id');
  const filmId = angkaWajib(req.body.film_id, 'film_id');
  const sampaiHabis = Boolean(req.body.sampai_habis);
  const db = await getMongo();
  const query = [{ db: 'MySQL', teks: `SELECT fn_sisa_hari(${userId});` }];

  // MySQL: cek langganan aktif
  const [{ sisa }] = await sql('SELECT fn_sisa_hari(?) AS sisa', [userId]);
  if (!(sisa > 0)) {
    return res.json({ status: 'ditolak', query,
      pesan: `DITOLAK: user ${userId} tidak memiliki langganan aktif (fn_sisa_hari = ${sisa}). Perpanjang dulu di menu 7.` });
  }

  // MySQL: data film
  query.push({ db: 'MySQL', teks: `SELECT judul, durasi_menit FROM film WHERE film_id = ${filmId};` });
  const [film] = await sql('SELECT judul, durasi_menit FROM film WHERE film_id = ?', [filmId]);
  if (!film) return res.json({ status: 'ditolak', query, pesan: `DITOLAK: film ${filmId} tidak ditemukan di MySQL.` });

  // MongoDB: simpan sesi. Sampai habis = 100% durasi film; sebagian = acak 20%-89%.
  // tamat = true jika ditonton >= 90% durasi film.
  const durasiFilm = film.durasi_menit * 60;
  const durasi = sampaiHabis
    ? durasiFilm
    : Math.floor(durasiFilm * (0.2 + Math.random() * 0.69));
  const mulai = new Date(Math.floor(Date.now() / 1000) * 1000);
  const selesai = new Date(mulai.getTime() + durasi * 1000);
  const sesi = {
    user_id: userId, film_id: filmId, judul: film.judul, mulai, selesai,
    posisi_terakhir_detik: durasi, durasi_tonton_detik: durasi,
    tamat: durasi >= 0.9 * durasiFilm,
    perangkat: { jenis: 'Laptop', os: 'macOS' },
    events: [
      { aksi: 'play', detik: 0, waktu: mulai },
      { aksi: 'stop', detik: durasi, waktu: selesai },
    ],
  };
  const { insertedId } = await db.collection('riwayat_tontonan').insertOne(sesi);
  await db.collection('log_aktivitas').insertOne({
    user_id: userId, aktivitas: 'tonton', waktu: mulai, detail: { film_id: filmId, judul: film.judul },
  });
  query.push({ db: 'MongoDB', teks: 'db.riwayat_tontonan.insertOne({ user_id, film_id, judul, mulai, durasi_tonton_detik, tamat, events: [...] })' });
  query.push({ db: 'MongoDB', teks: 'db.log_aktivitas.insertOne({ user_id, aktivitas: "tonton", ... })' });

  res.json({
    status: 'sukses',
    pesan: `Langganan aktif (sisa ${sisa} hari). Sesi menonton "${film.judul}" tersimpan di MongoDB.`,
    tabel: [{
      judul: 'Dokumen baru di riwayat_tontonan',
      kolom: ['Field', 'Nilai'],
      baris: [
        ['_id', String(insertedId)],
        ['user_id', userId],
        ['film_id', filmId],
        ['judul (snapshot)', film.judul],
        ['mulai', waktu(mulai)],
        ['selesai', waktu(selesai)],
        ['durasi_tonton_detik', `${durasi} (~${Math.round(durasi / 60)} menit)`],
        ['tamat', sesi.tamat ? 'true' : 'false'],
        ['perangkat', 'Laptop (macOS)'],
        ['events', sesi.events.map((e) => `${e.aksi}@${e.detik}s`).join(', ')],
      ],
    }],
    query,
  });
});

// ===== Menu 7: perpanjang langganan (transaksi MySQL + log MongoDB + kompensasi) =====
const METODE = ['transfer', 'e-wallet', 'kartu_kredit'];

app.post('/api/perpanjang', async (req, res) => {
  const userId = angkaWajib(req.body.user_id, 'user_id');
  const paketId = angkaWajib(req.body.paket_id, 'paket_id');
  const metode = METODE.includes(req.body.metode) ? req.body.metode : 'transfer';
  const bayarBerhasil = Boolean(req.body.bayar_berhasil);
  const simulasiMongoGagal = Boolean(req.body.simulasi_mongo_gagal);
  const langkah = [];
  const query = [{ db: 'MySQL', teks: `CALL sp_perpanjang_langganan(${userId}, ${paketId}, '${metode}', ${bayarBerhasil ? 'TRUE' : 'FALSE'});` }];

  // MySQL: procedure dengan transaksi
  let langgananId;
  try {
    const [hasil] = await mysqlPool.query('CALL sp_perpanjang_langganan(?, ?, ?, ?)',
      [userId, paketId, metode, bayarBerhasil]);
    langgananId = Object.values(hasil[0]?.[0] ?? {})[0];
  } catch (err) {
    if (!err.sqlState) throw err;   // bukan error SQL -> handler umum
    return res.json({ status: 'ditolak', query,
      pesan: (err.sqlState === '45000' ? `DITOLAK oleh procedure: ${err.sqlMessage}` : `GAGAL di MySQL: ${err.sqlMessage}`) +
             ' — transaksi di-ROLLBACK, tidak ada data yang tersimpan.' });
  }
  langkah.push(`MySQL COMMIT: langganan_id baru = ${langgananId}`);

  const [baru] = await sql(
    `SELECT p.nama_paket, l.status FROM langganan l
       JOIN paket_langganan p ON p.paket_id = l.paket_id WHERE l.langganan_id = ?`, [langgananId]);

  // Bayar gagal: procedure ROLLBACK TO SAVEPOINT, langganan jadi 'dibatalkan'
  let status = 'sukses';
  let pesan = `Langganan berhasil diperpanjang (paket ${baru?.nama_paket}).`;
  if (baru?.status === 'dibatalkan') {
    status = 'ditolak';
    pesan = 'Pembayaran gagal: procedure menjalankan ROLLBACK TO SAVEPOINT, lalu langganan dicatat sebagai dibatalkan.';
  }

  // MongoDB: catat log; jika gagal, kompensasi di MySQL
  try {
    if (simulasiMongoGagal) throw new Error('Simulasi: MongoDB tidak dapat dihubungi');
    const db = await getMongo();
    await db.collection('log_aktivitas').insertOne({
      user_id: userId, aktivitas: 'perpanjang_langganan', waktu: new Date(),
      detail: { langganan_id: langgananId, paket_id: paketId, nama_paket: baru?.nama_paket,
                metode, status_langganan: baru?.status },
    });
    langkah.push("MongoDB: log 'perpanjang_langganan' tersimpan di log_aktivitas.");
    query.push({ db: 'MongoDB', teks: 'db.log_aktivitas.insertOne({ user_id, aktivitas: "perpanjang_langganan", detail: {...} })' });
  } catch (err) {
    // MySQL sudah COMMIT dan tidak bisa di-ROLLBACK lintas database,
    // jadi langganan baru dibatalkan (compensating transaction).
    status = 'kompensasi';
    pesan = 'MongoDB gagal, jadi compensating transaction dijalankan di MySQL.';
    langkah.push(`MongoDB GAGAL: ${err.message}`);
    await sql("UPDATE langganan SET status = 'dibatalkan' WHERE langganan_id = ?", [langgananId]);
    langkah.push(`KOMPENSASI: langganan_id ${langgananId} diubah menjadi 'dibatalkan' agar MySQL & MongoDB konsisten.`);
    query.push({ db: 'MySQL', teks: `UPDATE langganan SET status = 'dibatalkan' WHERE langganan_id = ${langgananId};` });
  }

  // Kondisi akhir di MySQL
  const akhir = await sql(
    `SELECT l.langganan_id, p.nama_paket, l.status, l.tgl_mulai, l.tgl_berakhir,
            b.pembayaran_id, b.jumlah, b.metode, b.status AS status_bayar
       FROM langganan l
       JOIN paket_langganan p ON p.paket_id = l.paket_id
       LEFT JOIN pembayaran b ON b.langganan_id = l.langganan_id
      WHERE l.langganan_id = ? ORDER BY b.pembayaran_id`, [langgananId]);

  res.json({
    status,
    pesan,
    info: langkah,
    tabel: [{
      judul: 'Kondisi akhir di MySQL (langganan + pembayaran)',
      kolom: ['langganan_id', 'Paket', 'Status', 'Mulai', 'Berakhir', 'pembayaran_id', 'Jumlah', 'Metode', 'Status Bayar'],
      baris: akhir.map((r) => [r.langganan_id, r.nama_paket, r.status, waktu(r.tgl_mulai), waktu(r.tgl_berakhir),
                               r.pembayaran_id ?? '-', r.jumlah != null ? rupiah(r.jumlah) : '-',
                               r.metode ?? '-', r.status_bayar ?? '-']),
    }],
    query,
  });
});

// ===== Kelola data: USERS (MySQL) =====
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `scrypt$${salt}$${crypto.scryptSync(pw, salt, 32).toString('hex')}`;
}

function dataUser(body) {
  const tgl = kosongJadiNull(body.tgl_lahir);
  if (tgl && !/^\d{4}-\d{2}-\d{2}$/.test(tgl)) throw tolak('Format tanggal lahir harus yyyy-mm-dd.');
  const email = teksWajib(body.email, 'Email', 100);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw tolak('Format email tidak valid.');
  return { nama: teksWajib(body.nama, 'Nama', 100), email, tgl };
}

app.get('/api/kelola/users', async (req, res) => {
  const rows = await sql(
    `SELECT u.user_id, u.nama, u.email, u.tgl_lahir, u.tgl_daftar,
            COUNT(l.langganan_id) AS jumlah_langganan
       FROM users u LEFT JOIN langganan l ON l.user_id = u.user_id
      GROUP BY u.user_id ORDER BY u.user_id`);
  res.json(rows);
});

app.post('/api/kelola/users', async (req, res) => {
  const u = dataUser(req.body);
  const pw = teksWajib(req.body.password, 'Password', 100);
  const [hasil] = await mysqlPool.query(
    'INSERT INTO users (nama, email, password_hash, tgl_lahir) VALUES (?, ?, ?, ?)',
    [u.nama, u.email, hashPassword(pw), u.tgl]);
  res.json({ status: 'sukses', pesan: `User "${u.nama}" ditambahkan (user_id ${hasil.insertId}).`,
    query: [{ db: 'MySQL', teks: `INSERT INTO users (nama, email, password_hash, tgl_lahir)\nVALUES ('${u.nama}', '${u.email}', '<hash>', ${u.tgl ? `'${u.tgl}'` : 'NULL'});` }] });
});

app.put('/api/kelola/users/:id', async (req, res) => {
  const id = angkaWajib(req.params.id, 'user_id');
  const u = dataUser(req.body);
  const [hasil] = await mysqlPool.query(
    'UPDATE users SET nama = ?, email = ?, tgl_lahir = ? WHERE user_id = ?', [u.nama, u.email, u.tgl, id]);
  if (!hasil.affectedRows) throw tolak(`User ${id} tidak ditemukan.`);
  res.json({ status: 'sukses', pesan: `User ${id} diperbarui.`,
    query: [{ db: 'MySQL', teks: `UPDATE users SET nama = '${u.nama}', email = '${u.email}', tgl_lahir = ${u.tgl ? `'${u.tgl}'` : 'NULL'}\n WHERE user_id = ${id};` }] });
});

// Hapus di MySQL dulu; jika ditolak FK (masih punya langganan), MongoDB tidak disentuh.
app.delete('/api/kelola/users/:id', async (req, res) => {
  const id = angkaWajib(req.params.id, 'user_id');
  const query = [{ db: 'MySQL', teks: `DELETE FROM users WHERE user_id = ${id};` }];
  try {
    const [hasil] = await mysqlPool.query('DELETE FROM users WHERE user_id = ?', [id]);
    if (!hasil.affectedRows) throw tolak(`User ${id} tidak ditemukan.`);
  } catch (err) {
    if (err.errno !== 1451 && err.errno !== 1217) throw err;
    return res.json({ status: 'ditolak', query,
      pesan: `User ${id} masih punya data langganan, jadi ditolak oleh FOREIGN KEY (ON DELETE RESTRICT).` });
  }
  const db = await getMongo();
  const r1 = await db.collection('riwayat_tontonan').deleteMany({ user_id: id });
  const r2 = await db.collection('ulasan_film').deleteMany({ user_id: id });
  const r3 = await db.collection('log_aktivitas').deleteMany({ user_id: id });
  query.push({ db: 'MongoDB', teks: `db.riwayat_tontonan.deleteMany({ user_id: ${id} })\ndb.ulasan_film.deleteMany({ user_id: ${id} })\ndb.log_aktivitas.deleteMany({ user_id: ${id} })` });
  res.json({ status: 'sukses', query,
    pesan: `User ${id} dihapus dari MySQL. MongoDB: ${r1.deletedCount} riwayat, ${r2.deletedCount} ulasan, ${r3.deletedCount} log ikut dihapus.` });
});

// ===== Kelola data: FILM + GENRE (MySQL) =====
const RATING_USIA = ['SU', '13+', '17+', '21+'];

function dataFilm(body) {
  const tahun = kosongJadiNull(body.tahun_rilis);
  const durasi = kosongJadiNull(body.durasi_menit);
  const usia = kosongJadiNull(body.rating_usia);
  if (usia && !RATING_USIA.includes(usia)) throw tolak('Rating usia harus SU, 13+, 17+, atau 21+.');
  const genre = [...new Set((Array.isArray(body.genre) ? body.genre : []).map((g) => angkaWajib(g, 'genre_id')))];
  return {
    judul: teksWajib(body.judul, 'Judul', 150),
    tahun: tahun === null ? null : angkaWajib(tahun, 'Tahun rilis'),
    durasi: durasi === null ? null : angkaWajib(durasi, 'Durasi'),
    usia,
    sinopsis: kosongJadiNull(body.sinopsis),
    genre,
  };
}

// film + film_genre ditulis dalam satu transaksi
async function simpanFilm(id, f) {
  const conn = await mysqlPool.getConnection();
  try {
    await conn.beginTransaction();
    if (id) {
      const [r] = await conn.query(
        'UPDATE film SET judul = ?, tahun_rilis = ?, durasi_menit = ?, rating_usia = ?, sinopsis = ? WHERE film_id = ?',
        [f.judul, f.tahun, f.durasi, f.usia, f.sinopsis, id]);
      if (!r.affectedRows) throw tolak(`Film ${id} tidak ditemukan.`);
      await conn.query('DELETE FROM film_genre WHERE film_id = ?', [id]);
    } else {
      const [r] = await conn.query(
        'INSERT INTO film (judul, tahun_rilis, durasi_menit, rating_usia, sinopsis) VALUES (?, ?, ?, ?, ?)',
        [f.judul, f.tahun, f.durasi, f.usia, f.sinopsis]);
      id = r.insertId;
    }
    if (f.genre.length) {
      await conn.query('INSERT INTO film_genre (film_id, genre_id) VALUES ?', [f.genre.map((g) => [id, g])]);
    }
    await conn.commit();
    return id;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

app.get('/api/kelola/film', async (req, res) => {
  const [film, genre] = await Promise.all([
    sql(`SELECT f.film_id, f.judul, f.tahun_rilis, f.durasi_menit, f.rating_usia, f.sinopsis,
                GROUP_CONCAT(g.genre_id ORDER BY g.nama_genre) AS genre_id,
                GROUP_CONCAT(g.nama_genre ORDER BY g.nama_genre SEPARATOR ', ') AS genre
           FROM film f
           LEFT JOIN film_genre fg ON fg.film_id = f.film_id
           LEFT JOIN genre g ON g.genre_id = fg.genre_id
          GROUP BY f.film_id ORDER BY f.film_id`),
    sql('SELECT genre_id, nama_genre FROM genre ORDER BY nama_genre'),
  ]);
  res.json({ film, genre });
});

app.post('/api/kelola/film', async (req, res) => {
  const f = dataFilm(req.body);
  const id = await simpanFilm(null, f);
  res.json({ status: 'sukses', pesan: `Film "${f.judul}" ditambahkan (film_id ${id}).`,
    query: [{ db: 'MySQL', teks: `START TRANSACTION;\nINSERT INTO film (judul, tahun_rilis, durasi_menit, rating_usia, sinopsis) VALUES (...);\nINSERT INTO film_genre (film_id, genre_id) VALUES ${f.genre.map((g) => `(${id}, ${g})`).join(', ') || '-'};\nCOMMIT;` }] });
});

app.put('/api/kelola/film/:id', async (req, res) => {
  const id = angkaWajib(req.params.id, 'film_id');
  const f = dataFilm(req.body);
  await simpanFilm(id, f);
  res.json({ status: 'sukses', pesan: `Film ${id} diperbarui.`,
    query: [{ db: 'MySQL', teks: `START TRANSACTION;\nUPDATE film SET judul = '${f.judul}', ... WHERE film_id = ${id};\nDELETE FROM film_genre WHERE film_id = ${id};\nINSERT INTO film_genre (film_id, genre_id) VALUES ${f.genre.map((g) => `(${id}, ${g})`).join(', ') || '-'};\nCOMMIT;` }] });
});

// film_genre ikut terhapus (ON DELETE CASCADE). Ulasan film dihapus dari MongoDB,
// tetapi riwayat tontonan disimpan sebagai data historis (judul sudah ada sebagai snapshot).
app.delete('/api/kelola/film/:id', async (req, res) => {
  const id = angkaWajib(req.params.id, 'film_id');
  const [hasil] = await mysqlPool.query('DELETE FROM film WHERE film_id = ?', [id]);
  if (!hasil.affectedRows) throw tolak(`Film ${id} tidak ditemukan.`);
  const db = await getMongo();
  const ulasan = await db.collection('ulasan_film').deleteMany({ film_id: id });
  const riwayat = await db.collection('riwayat_tontonan').countDocuments({ film_id: id });
  res.json({ status: 'sukses',
    pesan: `Film ${id} dihapus dari MySQL (film_genre ikut terhapus lewat CASCADE). MongoDB: ${ulasan.deletedCount} ulasan dihapus; ${riwayat} riwayat tontonan tetap disimpan sebagai data historis.`,
    query: [
      { db: 'MySQL', teks: `DELETE FROM film WHERE film_id = ${id};` },
      { db: 'MongoDB', teks: `db.ulasan_film.deleteMany({ film_id: ${id} })\n// riwayat_tontonan tidak dihapus (data historis, judul tersimpan sebagai snapshot)` },
    ] });
});

// ===== Kelola data: ULASAN (MongoDB + nama dari MySQL) =====
async function namaDariMySQL(userIds, filmIds) {
  const nama = {}, judul = {};
  if (userIds.length) for (const u of await sql('SELECT user_id, nama FROM users WHERE user_id IN (?)', [userIds])) nama[u.user_id] = u.nama;
  if (filmIds.length) for (const f of await sql('SELECT film_id, judul FROM film WHERE film_id IN (?)', [filmIds])) judul[f.film_id] = f.judul;
  return { nama, judul };
}

function dataUlasan(body) {
  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw tolak('Rating harus angka bulat 1-5.');
  return { rating, komentar: String(body.komentar ?? '').trim().slice(0, 500) };
}

app.get('/api/kelola/ulasan', async (req, res) => {
  const db = await getMongo();
  const ulasan = await db.collection('ulasan_film').find().sort({ tanggal: -1 }).toArray();
  const { nama, judul } = await namaDariMySQL(
    [...new Set(ulasan.map((u) => u.user_id))], [...new Set(ulasan.map((u) => u.film_id))]);
  res.json(ulasan.map((u) => ({
    _id: String(u._id), user_id: u.user_id, nama: nama[u.user_id] ?? '(tidak ada di MySQL)',
    film_id: u.film_id, judul: judul[u.film_id] ?? '(tidak ada di MySQL)',
    rating: u.rating, komentar: u.komentar ?? '', tanggal: waktu(u.tanggal),
    suka: u.disukai_oleh?.length ?? 0, balasan: u.balasan?.length ?? 0,
  })));
});

// user & film dicek di MySQL dulu sebelum ulasan disimpan di MongoDB
app.post('/api/kelola/ulasan', async (req, res) => {
  const userId = angkaWajib(req.body.user_id, 'user_id');
  const filmId = angkaWajib(req.body.film_id, 'film_id');
  const u = dataUlasan(req.body);
  const [user] = await sql('SELECT nama FROM users WHERE user_id = ?', [userId]);
  const [film] = await sql('SELECT judul FROM film WHERE film_id = ?', [filmId]);
  if (!user) throw tolak(`User ${userId} tidak ada di MySQL.`);
  if (!film) throw tolak(`Film ${filmId} tidak ada di MySQL.`);
  const db = await getMongo();
  if (await db.collection('ulasan_film').findOne({ user_id: userId, film_id: filmId })) {
    throw tolak(`${user.nama} sudah pernah mengulas "${film.judul}". Ubah ulasan yang ada saja.`);
  }
  const { insertedId } = await db.collection('ulasan_film').insertOne({
    film_id: filmId, user_id: userId, rating: u.rating, komentar: u.komentar,
    tanggal: new Date(), disukai_oleh: [], balasan: [],
  });
  res.json({ status: 'sukses', pesan: `Ulasan ${user.nama} untuk "${film.judul}" disimpan (_id ${insertedId}).`,
    query: [
      { db: 'MySQL', teks: `SELECT nama FROM users WHERE user_id = ${userId};\nSELECT judul FROM film WHERE film_id = ${filmId};` },
      { db: 'MongoDB', teks: `db.ulasan_film.insertOne({ film_id: ${filmId}, user_id: ${userId}, rating: ${u.rating}, komentar: ${JSON.stringify(u.komentar)}, tanggal: new Date() })` },
    ] });
});

app.put('/api/kelola/ulasan/:id', async (req, res) => {
  const _id = objectIdWajib(req.params.id);
  const u = dataUlasan(req.body);
  const db = await getMongo();
  const r = await db.collection('ulasan_film').updateOne({ _id }, { $set: { rating: u.rating, komentar: u.komentar } });
  if (!r.matchedCount) throw tolak('Ulasan tidak ditemukan.');
  res.json({ status: 'sukses', pesan: 'Ulasan diperbarui.',
    query: [{ db: 'MongoDB', teks: `db.ulasan_film.updateOne(\n  { _id: ObjectId("${_id}") },\n  { $set: { rating: ${u.rating}, komentar: ${JSON.stringify(u.komentar)} } }\n)` }] });
});

app.delete('/api/kelola/ulasan/:id', async (req, res) => {
  const _id = objectIdWajib(req.params.id);
  const db = await getMongo();
  const r = await db.collection('ulasan_film').deleteOne({ _id });
  if (!r.deletedCount) throw tolak('Ulasan tidak ditemukan.');
  res.json({ status: 'sukses', pesan: 'Ulasan dihapus.',
    query: [{ db: 'MongoDB', teks: `db.ulasan_film.deleteOne({ _id: ObjectId("${_id}") })` }] });
});

// ===== Kelola data: RIWAYAT TONTONAN (MongoDB + judul dari MySQL) =====
app.get('/api/kelola/riwayat/:userId', async (req, res) => {
  const userId = angkaWajib(req.params.userId, 'user_id');
  const db = await getMongo();
  const sesi = await db.collection('riwayat_tontonan').find({ user_id: userId }).sort({ mulai: -1 }).toArray();
  const { judul } = await namaDariMySQL([], [...new Set(sesi.map((s) => s.film_id))]);
  res.json(sesi.map((s) => ({
    _id: String(s._id), mulai: waktu(s.mulai), film_id: s.film_id,
    judul: judulFilm(judul[s.film_id], s.film_id, s.judul),
    menit: Math.round((s.durasi_tonton_detik ?? 0) / 60), tamat: s.tamat,
    perangkat: `${s.perangkat?.jenis ?? '-'} (${s.perangkat?.os ?? '-'})`,
  })));
});

app.delete('/api/kelola/riwayat/:id', async (req, res) => {
  const _id = objectIdWajib(req.params.id);
  const db = await getMongo();
  const r = await db.collection('riwayat_tontonan').deleteOne({ _id });
  if (!r.deletedCount) throw tolak('Sesi tidak ditemukan.');
  res.json({ status: 'sukses', pesan: 'Sesi tontonan dihapus.',
    query: [{ db: 'MongoDB', teks: `db.riwayat_tontonan.deleteOne({ _id: ObjectId("${_id}") })` }] });
});

// ===== Penanganan error =====
const PESAN_MYSQL = {
  1062: 'Data duplikat (nilai unik sudah dipakai).',
  1451: 'Data masih dipakai tabel lain (FOREIGN KEY RESTRICT).',
  1217: 'Data masih dipakai tabel lain (FOREIGN KEY RESTRICT).',
  1142: 'Akses ditolak oleh hak akses user MySQL (DCL).',
  1264: 'Nilai di luar rentang kolom.',
  1406: 'Teks terlalu panjang untuk kolom.',
  1452: 'Data acuan (FOREIGN KEY) tidak ditemukan.',
  3819: 'Melanggar CHECK constraint.',
};

app.use((err, req, res, next) => {
  let pesan = err.message;
  if (err.status === 400) return res.status(400).json({ status: 'ditolak', pesan });
  if (err.sqlState && PESAN_MYSQL[err.errno]) {
    return res.status(400).json({ status: 'ditolak', pesan: `${PESAN_MYSQL[err.errno]} MySQL: ${err.sqlMessage}` });
  }
  if (err.code === 121) {
    return res.status(400).json({ status: 'ditolak', pesan: 'Ditolak validator $jsonSchema MongoDB.' });
  }
  if (/^Mongo(Network|ServerSelection|NotConnected)/.test(err.name)) {
    mongoDb = null;
    pesan = 'Tidak bisa terhubung ke MongoDB. Pastikan mongod sudah dinyalakan (mongod --dbpath ~/data/db).';
  } else if (err.code === 'ECONNREFUSED' || err.code === 'ER_ACCESS_DENIED_ERROR') {
    pesan = `Tidak bisa terhubung ke MySQL (${err.code}). Cek server MySQL dan isi app/.env.`;
  }
  console.error(err);
  res.status(500).json({ status: 'error', pesan });
});

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, () => {
  console.log(`Aplikasi berjalan di http://localhost:${PORT}  (Ctrl+C untuk berhenti)`);
});
