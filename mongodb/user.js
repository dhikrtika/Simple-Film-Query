// user.js
// Membuat user MongoDB app_streaming dengan role readWrite hanya pada streaming_log.
// Jalankan: mongosh mongodb/user.js
// Login baru diwajibkan jika mongod berjalan dengan --auth. URI aplikasi saat itu:
// mongodb://app_streaming:App_Streaming123!@localhost:27017/streaming_log?authSource=streaming_log
// Password hanya untuk lingkungan lokal.

db = db.getSiblingDB("streaming_log");

if (db.getUser("app_streaming") !== null) {
  db.dropUser("app_streaming");
  print("User app_streaming lama dihapus.");
}

// Hanya bisa baca-tulis streaming_log; tidak bisa mengakses database lain atau mengelola user
db.createUser({
  user: "app_streaming",
  pwd: "App_Streaming123!",
  roles: [{ role: "readWrite", db: "streaming_log" }],
});
print("User app_streaming dibuat dengan role readWrite pada streaming_log.");

printjson(db.getUser("app_streaming"));
