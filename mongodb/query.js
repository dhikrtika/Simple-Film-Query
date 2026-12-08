// query.js
// Contoh query MongoDB: find, update, delete, aggregation, explain, dan validasi.
// Jalankan setelah insert_data.js: mongosh mongodb/query.js
// Data yang diubah atau ditambah di sini dikembalikan lagi, jadi data awal tetap utuh.

db = db.getSiblingDB("streaming_log");

const SATU_HARI_MS = 24 * 60 * 60 * 1000;
function hariLalu(n, jam = 0) {
  const d = new Date(Date.now() - n * SATU_HARI_MS);
  d.setHours(jam, 0, 0, 0);
  return d;
}

function judul(teks) {
  print("\n" + "=".repeat(72));
  print(teks);
  print("=".repeat(72));
}

// ===== FIND =====
judul("1a. FIND - 5 sesi terakhir user 1");
printjson(
  db.riwayat_tontonan
    .find(
      { user_id: 1 },
      { _id: 0, film_id: 1, mulai: 1, durasi_tonton_detik: 1, tamat: 1, "perangkat.jenis": 1 }
    )
    .sort({ mulai: -1 })
    .limit(5)
    .toArray()
);

judul("1b. FIND - sesi tamat lewat Smart TV (filter field bersarang)");
printjson(
  db.riwayat_tontonan
    .find({ tamat: true, "perangkat.jenis": "Smart TV" }, { _id: 0, user_id: 1, film_id: 1, mulai: 1 })
    .sort({ mulai: -1 })
    .limit(5)
    .toArray()
);

// ===== UPDATE =====
judul("2. UPDATE - tambah balasan ($push) dan like ($addToSet) pada ulasan film 3 dari user 2");
const filterUlasan = { film_id: 3, user_id: 2 };

const hasilPush = db.ulasan_film.updateOne(filterUlasan, {
  $push: { balasan: { user_id: NumberInt(6), isi: "Baru nonton, ternyata memang bagus!", tanggal: new Date() } },
});
print("$push balasan  -> matched: " + hasilPush.matchedCount + ", modified: " + hasilPush.modifiedCount);

const hasilLike = db.ulasan_film.updateOne(filterUlasan, { $addToSet: { disukai_oleh: NumberInt(6) } });
print("$addToSet like -> matched: " + hasilLike.matchedCount + ", modified: " + hasilLike.modifiedCount);

// $addToSet tidak menambah duplikat -> modified 0
const hasilLike2 = db.ulasan_film.updateOne(filterUlasan, { $addToSet: { disukai_oleh: NumberInt(6) } });
print("$addToSet ulang (tidak duplikat) -> modified: " + hasilLike2.modifiedCount);

printjson(db.ulasan_film.findOne(filterUlasan, { _id: 0, film_id: 1, user_id: 1, rating: 1, disukai_oleh: 1, balasan: 1 }));

// Kembalikan seperti semula dengan $pull
db.ulasan_film.updateOne(filterUlasan, {
  $pull: { balasan: { isi: "Baru nonton, ternyata memang bagus!" }, disukai_oleh: NumberInt(6) },
});
print("$pull -> balasan dan like tadi dihapus kembali");

// ===== DELETE =====
judul("3. DELETE - deleteOne dan deleteMany pada data sementara");
db.log_aktivitas.insertMany([
  { user_id: NumberInt(10), aktivitas: "cari", waktu: new Date(), detail: { kata_kunci: "uji hapus 1" } },
  { user_id: NumberInt(10), aktivitas: "cari", waktu: new Date(), detail: { kata_kunci: "uji hapus 2" } },
  { user_id: NumberInt(10), aktivitas: "cari", waktu: new Date(), detail: { kata_kunci: "uji hapus 3" } },
]);
print("Log sementara ditambahkan: " + db.log_aktivitas.countDocuments({ "detail.kata_kunci": /^uji hapus/ }));

const hapusSatu = db.log_aktivitas.deleteOne({ "detail.kata_kunci": "uji hapus 1" });
print("deleteOne  -> deletedCount: " + hapusSatu.deletedCount);

const hapusBanyak = db.log_aktivitas.deleteMany({ "detail.kata_kunci": /^uji hapus/ });
print("deleteMany -> deletedCount: " + hapusBanyak.deletedCount);
print("Sisa log sementara: " + db.log_aktivitas.countDocuments({ "detail.kata_kunci": /^uji hapus/ }));

// ===== AGGREGATION =====
judul("4a. AGGREGATE - Top 5 film berdasarkan jumlah sesi ($group, $sort, $limit)");
printjson(
  db.riwayat_tontonan
    .aggregate([
      { $group: { _id: "$film_id", jumlah_sesi: { $sum: 1 } } },
      { $sort: { jumlah_sesi: -1, _id: 1 } },
      { $limit: 5 },
      { $project: { _id: 0, film_id: "$_id", jumlah_sesi: 1 } },
    ])
    .toArray()
);

judul("4b. AGGREGATE - Rata-rata rating per film ($group + $avg, $round)");
printjson(
  db.ulasan_film
    .aggregate([
      { $group: { _id: "$film_id", rata_rating: { $avg: "$rating" }, jumlah_ulasan: { $sum: 1 } } },
      { $project: { _id: 0, film_id: "$_id", rata_rating: { $round: ["$rata_rating", 2] }, jumlah_ulasan: 1 } },
      { $sort: { rata_rating: -1, film_id: 1 } },
    ])
    .toArray()
);

judul("4c. AGGREGATE - Jumlah aksi 'pause' per film ($unwind events -> $match -> $group)");
printjson(
  db.riwayat_tontonan
    .aggregate([
      { $unwind: "$events" },
      { $match: { "events.aksi": "pause" } },
      { $group: { _id: "$film_id", jumlah_pause: { $sum: 1 } } },
      { $sort: { jumlah_pause: -1, _id: 1 } },
      { $project: { _id: 0, film_id: "$_id", jumlah_pause: 1 } },
    ])
    .toArray()
);

judul("4d. AGGREGATE - Total jam tonton per user, 30 hari terakhir");
printjson(
  db.riwayat_tontonan
    .aggregate([
      { $match: { mulai: { $gte: new Date(Date.now() - 30 * SATU_HARI_MS) } } },
      { $group: { _id: "$user_id", total_detik: { $sum: "$durasi_tonton_detik" }, jumlah_sesi: { $sum: 1 } } },
      {
        $project: {
          _id: 0,
          user_id: "$_id",
          jumlah_sesi: 1,
          total_jam: { $round: [{ $divide: ["$total_detik", 3600] }, 2] },
        },
      },
      { $sort: { total_jam: -1 } },
    ])
    .toArray()
);

judul("4e. AGGREGATE - Jumlah aktivitas per jenis per hari, 7 hari terakhir ($dateToString)");
printjson(
  db.log_aktivitas
    .aggregate([
      { $match: { waktu: { $gte: hariLalu(7, 0) } } },
      {
        $group: {
          _id: {
            tanggal: { $dateToString: { format: "%Y-%m-%d", date: "$waktu", timezone: "Asia/Jakarta" } },
            aktivitas: "$aktivitas",
          },
          jumlah: { $sum: 1 },
        },
      },
      { $project: { _id: 0, tanggal: "$_id.tanggal", aktivitas: "$_id.aktivitas", jumlah: 1 } },
      { $sort: { tanggal: -1, aktivitas: 1 } },
    ])
    .toArray()
);

// ===== EXPLAIN: sebelum vs sesudah index =====
judul("5. OPTIMASI - riwayat_tontonan.find({user_id: 1}).sort({mulai: -1})");

// Rangkaian stage dari winningPlan (format explain klasik maupun SBE)
function rangkaianStage(plan) {
  const stage = [];
  let node = plan && plan.queryPlan ? plan.queryPlan : plan;
  while (node) {
    stage.push(node.stage + (node.indexName ? "(" + node.indexName + ")" : ""));
    node = node.inputStage || (node.inputStages ? node.inputStages[0] : null);
  }
  return stage;
}

function cetakExplain(label) {
  const ex = db.riwayat_tontonan.find({ user_id: 1 }).sort({ mulai: -1 }).explain("executionStats");
  const stages = rangkaianStage(ex.queryPlanner.winningPlan);
  const st = ex.executionStats;
  print("[" + label + "]");
  print("  winningPlan.stage   : " + stages.join(" <- "));
  print("  memakai COLLSCAN?   : " + stages.some((s) => s.startsWith("COLLSCAN")));
  print("  memakai IXSCAN?     : " + stages.some((s) => s.startsWith("IXSCAN")));
  print("  nReturned           : " + st.nReturned);
  print("  totalKeysExamined   : " + st.totalKeysExamined);
  print("  totalDocsExamined   : " + st.totalDocsExamined);
  print("  executionTimeMillis : " + st.executionTimeMillis);
}

// Tanpa index -> COLLSCAN (seluruh collection dibaca)
const adaIndex = db.riwayat_tontonan.getIndexes().some((i) => i.name === "idx_user_mulai");
if (adaIndex) db.riwayat_tontonan.dropIndex("idx_user_mulai");
print("Index idx_user_mulai dihapus. Total dokumen: " + db.riwayat_tontonan.countDocuments());
cetakExplain("SEBELUM index");

// Dengan index -> IXSCAN (hanya dokumen yang cocok)
db.riwayat_tontonan.createIndex({ user_id: 1, mulai: -1 }, { name: "idx_user_mulai" });
print("\nIndex idx_user_mulai dibuat kembali.");
cetakExplain("SESUDAH index");

print("\nIndex riwayat_tontonan:");
db.riwayat_tontonan.getIndexes().forEach((i) => print("  - " + i.name + " " + JSON.stringify(i.key)));

// ===== VALIDASI SCHEMA =====
judul("6. VALIDASI - insert ulasan dengan rating 9 (ditolak validator)");
try {
  db.ulasan_film.insertOne({
    film_id: NumberInt(3),
    user_id: NumberInt(10),
    rating: NumberInt(9),
    komentar: "Rating tidak valid",
    tanggal: new Date(),
  });
  print("Dokumen diterima: validator tidak aktif.");
} catch (e) {
  print("Ditolak validator.");
  print("  kode  : " + e.code + (e.codeName ? " (" + e.codeName + ")" : ""));
  print("  pesan : " + e.message);
}
print("Jumlah ulasan tetap: " + db.ulasan_film.countDocuments());

print("\nSelesai menjalankan query.js.");
