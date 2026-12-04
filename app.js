/**
 * ============================================================================
 * Konfigurasi Supabase
 * Isi url & anonKey dari Project Settings -> API di dashboard Supabase Anda,
 * atau atur langsung melalui tombol "Hubungkan Supabase" di antarmuka web.
 * ============================================================================
 */
const DEFAULT_SUPABASE_CONFIG = {
  url: 'https://moutsozeskkksitotjuy.supabase.co',
  anonKey: 'sb_publishable_CWp1TtNY7E7gfQcoyvBRyQ_zgbllBhq',
  bucket: 'dokumen-pendaftaran',
};

const STORAGE_KEYS = {
  supabaseConfig: 'oprec_ti_supabase_config_v1',
  demoDb: 'oprec_ti_demo_db_v2',
  demoFiles: 'oprec_ti_demo_files_v1',
  session: 'oprec_ti_session_v1',
  bannerDismissed: 'oprec_ti_banner_dismissed_v1',
};

const ALLOWED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png'];
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const BULAN_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const state = {
  user: loadSession(),
  flash: null,
  selectedProgramFilter: 'all',
  selectedDivisionFilter: 'all',
  selectedStatusFilter: 'all',
  searchQuery: '',
  adminTab: 'pendaftar',
  divisionProgramFilter: 'all',
  redirectAfterLogin: null,
  db: null,
  supabaseClient: null,
  usingSupabase: false,
};

// ============================================================================
// Utilitas Umum, Tanggal, Format, dan Keamanan
// ============================================================================

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function offsetDateISO(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateID(isoDate) {
  if (!isoDate) return '-';
  const parts = String(isoDate).slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  const monthIdx = Number(m) - 1;
  return `${Number(d)} ${BULAN_ID[monthIdx] || m} ${y}`;
}

function isProgramOpen(program) {
  const today = todayISO();
  return program.tgl_buka <= today && today <= program.tgl_tutup;
}

function daysRemaining(tglTutup) {
  const today = new Date(`${todayISO()}T00:00:00`);
  const end = new Date(`${String(tglTutup).slice(0, 10)}T00:00:00`);
  return Math.max(0, Math.round((end - today) / (1000 * 60 * 60 * 24)));
}

function getRequiredDocTypes(jenisRekrutmen) {
  return jenisRekrutmen === 'Pengurus Himpunan'
    ? ['CV', 'Surat Pernyataan']
    : ['CV', 'Surat Kesediaan'];
}

function getAllDocTypes() {
  return ['CV', 'Surat Pernyataan', 'Surat Kesediaan'];
}

function getDivisionTerm(program) {
  return program && program.jenis_rekrutmen === 'Volunteer' ? 'Sie' : 'Divisi';
}

const DIVISION_DESCRIPTIONS = {
  'Sekretaris 1': 'Pengelolaan administrasi utama, persuratan resmi, notulensi rapat, dan pengarsipan organisasi HMJTI.',
  'Sekretaris 2': 'Pendampingan administrasi kesekretariatan, inventarisasi dokumen, serta penjadwalan agenda pengurus.',
  'Bendahara 1': 'Pengelolaan keuangan utama, penyusunan rancangan anggaran, pembukuan kas, dan laporan pertanggungjawaban.',
  'Bendahara 2': 'Pendampingan pencatatan transaksi keuangan, pengelolaan kas internal, dan pengawasan anggaran program kerja.',
  'Pendidikan dan Penalaran': 'Pengembangan akademik, riset, kajian keilmuan, pelatihan kompetensi, serta pendampingan prestasi mahasiswa TI.',
  'Public Relation (PR)': 'Pengelolaan komunikasi eksternal, jejaring kemitraan antarlembaga, publikasi informasi, dan citra HMJTI.',
  'Pengembangan Sumber Daya Mahasiswa (PSDM)': 'Pembinaan kaderisasi, pengembangan soft skill, kepemimpinan, dan penguatan soliditas internal mahasiswa.',
  'Minat dan Bakat': 'Penyaluran serta pengembangan potensi mahasiswa TI di bidang olahraga, seni, e-sport, dan kreativitas.',
  'Cybercom': 'Pengelolaan media digital, desain visual, konten kreatif, dokumentasi, dan dukungan teknologi informasi HMJTI.',
  'Kewirausahaan': 'Pengembangan unit usaha mahasiswa, penggalangan dana kreatif, dan pembinaan jiwa kewirausahaan.',
  'Acara': 'Penyusunan konsep, rundown, koordinasi narasumber/MC, serta memastikan kelancaran jalannya workshop.',
  'Publikasi dan Dokumentasi': 'Pembuatan materi publikasi acara, desain informasi, serta dokumentasi foto dan video selama kegiatan.',
  'Perlengkapan': 'Penyiapan sarana prasarana, perangkat teknis, penataan ruang, dan logistik pelaksanaan workshop.',
  'Konsumsi': 'Pengelolaan pengadaan, penjadwalan, dan distribusi konsumsi bagi peserta, pemateri, dan panitia.',
  'Humas/LO': 'Penghubung narasumber, tamu undangan, mitra kegiatan, serta pelayanan komunikasi eksternal panitia.',
  'Registrasi dan Peserta': 'Pengelolaan data pendaftaran peserta, proses daftar ulang (check-in), dan pusat informasi peserta.',
};

function getDivisionDescription(namaDivisi, jenisRekrutmen) {
  if (DIVISION_DESCRIPTIONS[namaDivisi]) return DIVISION_DESCRIPTIONS[namaDivisi];
  return jenisRekrutmen === 'Volunteer'
    ? 'Membantu persiapan, koordinasi, dan kelancaran pelaksanaan kegiatan Workshop UI/UX 2027.'
    : 'Berperan aktif menjalankan program kerja dan koordinasi kepengurusan HMJTI periode 2027/2028.';
}

function getProgramInfoMeta(program) {
  if (program && program.jenis_rekrutmen === 'Volunteer') {
    return {
      term: 'Sie',
      termPlural: 'Pilihan Sie Kepanitiaan',
      highlights: [
        'Terbuka untuk seluruh mahasiswa Prodi Teknologi Informasi tanpa batas kuota pendaftar.',
        'Pemilihan sie dilakukan sesuai minat dan kesiapan kontribusi dalam kegiatan workshop.',
        'Dokumen wajib: CV dan Surat Kesediaan (PDF, JPG, atau PNG maksimal 2 MB).',
        'Penerimaan dan penempatan sie ditentukan sepenuhnya berdasarkan hasil seleksi panitia.',
      ],
      timeline: [
        'Pilih salah satu sie kepanitiaan dan isi formulir pendaftaran.',
        'Unggah dokumen persyaratan wajib (CV & Surat Kesediaan).',
        'Verifikasi berkas dan wawancara singkat oleh panitia pelaksana.',
        'Pengumuman hasil seleksi dapat dipantau langsung di menu Pendaftaran Saya.',
      ],
    };
  }
  return {
    term: 'Divisi',
    termPlural: 'Pilihan Divisi Kepengurusan',
    highlights: [
      'Terbuka untuk seluruh mahasiswa aktif Prodi Teknologi Informasi tanpa batas kuota pendaftar.',
      'Tersedia 10 pilihan posisi dan divisi kepengurusan HMJTI periode 2027/2028.',
      'Dokumen wajib: CV dan Surat Pernyataan (PDF, JPG, atau PNG maksimal 2 MB).',
      'Kelulusan ditentukan berdasarkan penilaian berkas administrasi, komitmen, dan wawancara panitia.',
    ],
    timeline: [
      'Pilih divisi kepengurusan yang diminati dan lengkapi formulir pendaftaran.',
      'Unggah dokumen persyaratan wajib (CV & Surat Pernyataan).',
      'Tahap seleksi berkas dan wawancara bersama panitia / BPH HMJTI.',
      'Pantau status verifikasi dan hasil seleksi secara real-time di menu Pendaftaran Saya.',
    ],
  };
}

function isFeaturedMainProgram(program) {
  return program.id_program === 6 || program.id_program === 7 || isProgramOpen(program);
}

function setFlash(type, message) {
  state.flash = { type, message };
}

function consumeFlash() {
  const current = state.flash;
  state.flash = null;
  return current;
}

function loadSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.session);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveSession(user) {
  state.user = user;
  if (user) {
    localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(user));
  } else {
    localStorage.removeItem(STORAGE_KEYS.session);
  }
}

/**
 * SHA-256 hex digest via Web Crypto API with pure-JS fallback for non-secure contexts.
 */
async function sha256Hex(message) {
  const bytes = new TextEncoder().encode(message);
  if (window.crypto && window.crypto.subtle) {
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return sha256Fallback(bytes);
}

function sha256Fallback(bytes) {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);

  const rotr = (n, x) => (x >>> n) | (x << (32 - n));
  const W = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) W[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(7, W[i - 15]) ^ rotr(18, W[i - 15]) ^ (W[i - 15] >>> 3);
      const s1 = rotr(17, W[i - 2]) ^ rotr(19, W[i - 2]) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map((v) => v.toString(16).padStart(8, '0')).join('');
}

// ============================================================================
// Data Simulasi Awal (Sesuai Tugas 1 & Bab 2 PDF)
// ============================================================================

function createInitialSeedData() {
  return {
    penyelenggara: [
      { id_penyelenggara: 1, nama_penyelenggara: 'Himpunan Mahasiswa Jurusan Teknologi Informasi (HMJTI)', jenis_penyelenggara: 'Himpunan Mahasiswa', kontak: '081298760001' },
      { id_penyelenggara: 2, nama_penyelenggara: 'Panitia Techno Fest 2026', jenis_penyelenggara: 'Panitia Kegiatan', kontak: '081298760002' },
      { id_penyelenggara: 3, nama_penyelenggara: 'Panitia Seminar Nasional Teknologi', jenis_penyelenggara: 'Panitia Kegiatan', kontak: '081298760003' },
      { id_penyelenggara: 4, nama_penyelenggara: 'Panitia Orientasi Mahasiswa Baru Prodi TI', jenis_penyelenggara: 'Panitia Kegiatan', kontak: '081298760004' },
      { id_penyelenggara: 5, nama_penyelenggara: 'Panitia Workshop Pemrograman Web', jenis_penyelenggara: 'Panitia Kegiatan', kontak: '081298760005' },
      { id_penyelenggara: 6, nama_penyelenggara: 'Panitia Workshop UI/UX 2027', jenis_penyelenggara: 'Panitia Kegiatan', kontak: '081298760006' },
    ],
    mahasiswa: [
      { id_mahasiswa: 1, nim: '25080960001', program_studi: 'Teknologi Informasi', angkatan: 2025, nama_lengkap: 'Aulia Rahmawati', no_hp: '081234560001' },
      { id_mahasiswa: 2, nim: '25080960002', program_studi: 'Teknologi Informasi', angkatan: 2025, nama_lengkap: 'Bagas Prasetyo', no_hp: '081234560002' },
      { id_mahasiswa: 3, nim: '25080960003', program_studi: 'Teknologi Informasi', angkatan: 2025, nama_lengkap: 'Citra Maharani', no_hp: '081234560003' },
      { id_mahasiswa: 4, nim: '24080960011', program_studi: 'Teknologi Informasi', angkatan: 2024, nama_lengkap: 'Dimas Ardiansyah', no_hp: '081234560004' },
      { id_mahasiswa: 5, nim: '24080960012', program_studi: 'Teknologi Informasi', angkatan: 2024, nama_lengkap: 'Eka Putri Lestari', no_hp: '081234560005' },
      { id_mahasiswa: 6, nim: '23080960021', program_studi: 'Teknologi Informasi', angkatan: 2023, nama_lengkap: 'Fajar Nugroho', no_hp: '081234560006' },
      { id_mahasiswa: 7, nim: '25080960007', program_studi: 'Teknologi Informasi', angkatan: 2025, nama_lengkap: 'Gita Salsabila', no_hp: '081234560007' },
      { id_mahasiswa: 8, nim: '24080960013', program_studi: 'Teknologi Informasi', angkatan: 2024, nama_lengkap: 'Hafidz Maulana', no_hp: '081234560008' },
    ],
    program_rekrutmen: [
      { id_program: 1, nama_program: 'Open Recruitment Pengurus HMTI 2026/2027', jenis_rekrutmen: 'Pengurus Himpunan', deskripsi: 'Rekrutmen pengurus himpunan periode 2026/2027', tgl_buka: '2026-09-01', tgl_tutup: '2026-09-15', id_penyelenggara: 1 },
      { id_program: 2, nama_program: 'Volunteer Techno Fest 2026', jenis_rekrutmen: 'Volunteer', deskripsi: 'Relawan acara Techno Fest tingkat prodi', tgl_buka: '2026-10-01', tgl_tutup: '2026-10-10', id_penyelenggara: 2 },
      { id_program: 3, nama_program: 'Volunteer Seminar Nasional Teknologi', jenis_rekrutmen: 'Volunteer', deskripsi: 'Relawan seminar nasional teknologi', tgl_buka: '2026-10-05', tgl_tutup: '2026-10-18', id_penyelenggara: 3 },
      { id_program: 4, nama_program: 'Volunteer Orientasi Mahasiswa Baru', jenis_rekrutmen: 'Volunteer', deskripsi: 'Relawan orientasi mahasiswa baru prodi', tgl_buka: '2026-08-01', tgl_tutup: '2026-08-12', id_penyelenggara: 4 },
      { id_program: 5, nama_program: 'Volunteer Workshop Pemrograman Web', jenis_rekrutmen: 'Volunteer', deskripsi: 'Relawan workshop pemrograman web', tgl_buka: '2026-11-01', tgl_tutup: '2026-11-10', id_penyelenggara: 5 },
      { id_program: 6, nama_program: 'Open Recruitment Pengurus HMJTI 2027/2028', jenis_rekrutmen: 'Pengurus Himpunan', deskripsi: 'Rekrutmen pengurus Himpunan Mahasiswa Jurusan Teknologi Informasi (HMJTI) periode 2027/2028.', tgl_buka: offsetDateISO(-7), tgl_tutup: offsetDateISO(14), id_penyelenggara: 1 },
      { id_program: 7, nama_program: 'Volunteer Workshop UI/UX 2027', jenis_rekrutmen: 'Volunteer', deskripsi: 'Rekrutmen volunteer panitia pelaksana Workshop UI/UX Prodi TI tahun 2027.', tgl_buka: offsetDateISO(-7), tgl_tutup: offsetDateISO(14), id_penyelenggara: 6 },
    ],
    divisi: [
      { id_divisi: 1, nama_divisi: 'Kominfo dan Media', kuota: 0, id_program: 1 },
      { id_divisi: 2, nama_divisi: 'Pengembangan Keilmuan', kuota: 0, id_program: 1 },
      { id_divisi: 3, nama_divisi: 'Sekretaris dan Humas', kuota: 0, id_program: 1 },
      { id_divisi: 4, nama_divisi: 'Acara', kuota: 0, id_program: 2 },
      { id_divisi: 5, nama_divisi: 'Dokumentasi', kuota: 0, id_program: 2 },
      { id_divisi: 6, nama_divisi: 'Registrasi', kuota: 0, id_program: 3 },
      { id_divisi: 7, nama_divisi: 'Konsumsi', kuota: 0, id_program: 3 },
      { id_divisi: 8, nama_divisi: 'Pendamping Kelompok', kuota: 0, id_program: 4 },
      { id_divisi: 9, nama_divisi: 'Perlengkapan', kuota: 0, id_program: 5 },
      { id_divisi: 10, nama_divisi: 'Publikasi', kuota: 0, id_program: 5 },
      { id_divisi: 11, nama_divisi: 'Sekretaris 1', kuota: 0, id_program: 6 },
      { id_divisi: 12, nama_divisi: 'Sekretaris 2', kuota: 0, id_program: 6 },
      { id_divisi: 13, nama_divisi: 'Bendahara 1', kuota: 0, id_program: 6 },
      { id_divisi: 14, nama_divisi: 'Bendahara 2', kuota: 0, id_program: 6 },
      { id_divisi: 15, nama_divisi: 'Pendidikan dan Penalaran', kuota: 0, id_program: 6 },
      { id_divisi: 16, nama_divisi: 'Public Relation (PR)', kuota: 0, id_program: 6 },
      { id_divisi: 17, nama_divisi: 'Pengembangan Sumber Daya Mahasiswa (PSDM)', kuota: 0, id_program: 6 },
      { id_divisi: 18, nama_divisi: 'Minat dan Bakat', kuota: 0, id_program: 6 },
      { id_divisi: 19, nama_divisi: 'Cybercom', kuota: 0, id_program: 6 },
      { id_divisi: 20, nama_divisi: 'Kewirausahaan', kuota: 0, id_program: 6 },
      { id_divisi: 21, nama_divisi: 'Acara', kuota: 0, id_program: 7 },
      { id_divisi: 22, nama_divisi: 'Publikasi dan Dokumentasi', kuota: 0, id_program: 7 },
      { id_divisi: 23, nama_divisi: 'Perlengkapan', kuota: 0, id_program: 7 },
      { id_divisi: 24, nama_divisi: 'Konsumsi', kuota: 0, id_program: 7 },
      { id_divisi: 25, nama_divisi: 'Humas/LO', kuota: 0, id_program: 7 },
      { id_divisi: 26, nama_divisi: 'Registrasi dan Peserta', kuota: 0, id_program: 7 },
    ],
    pendaftaran: [
      { id_pendaftaran: 1, tgl_daftar: '2026-09-02', alasan_daftar: 'Ingin belajar desain dan pengelolaan media organisasi', id_divisi: 1, id_mahasiswa: 1 },
      { id_pendaftaran: 2, tgl_daftar: '2026-09-03', alasan_daftar: 'Tertarik mengembangkan kegiatan keilmuan mahasiswa', id_divisi: 2, id_mahasiswa: 2 },
      { id_pendaftaran: 3, tgl_daftar: '2026-09-05', alasan_daftar: 'Ingin melatih kemampuan administrasi dan komunikasi', id_divisi: 3, id_mahasiswa: 3 },
      { id_pendaftaran: 4, tgl_daftar: '2026-10-02', alasan_daftar: 'Ingin menambah pengalaman kepanitiaan acara prodi', id_divisi: 4, id_mahasiswa: 4 },
      { id_pendaftaran: 5, tgl_daftar: '2026-10-03', alasan_daftar: 'Memiliki minat di bidang fotografi dan dokumentasi', id_divisi: 5, id_mahasiswa: 5 },
      { id_pendaftaran: 6, tgl_daftar: '2026-10-06', alasan_daftar: 'Ingin ikut serta dalam acara nasional prodi', id_divisi: 6, id_mahasiswa: 6 },
      { id_pendaftaran: 7, tgl_daftar: '2026-08-02', alasan_daftar: 'Ingin membantu mahasiswa baru beradaptasi', id_divisi: 8, id_mahasiswa: 7 },
      { id_pendaftaran: 8, tgl_daftar: '2026-09-07', alasan_daftar: 'Memiliki pengalaman membuat konten digital', id_divisi: 1, id_mahasiswa: 8 },
      { id_pendaftaran: 9, tgl_daftar: '2026-11-02', alasan_daftar: 'Ingin belajar publikasi kegiatan workshop', id_divisi: 10, id_mahasiswa: 1 },
      { id_pendaftaran: 10, tgl_daftar: '2026-10-04', alasan_daftar: 'Ingin berkontribusi pada kegiatan prodi', id_divisi: 4, id_mahasiswa: 2 },
    ],
    dokumen_pendaftaran: [
      { id_dokumen: 1, nama_file: 'cv_aulia_rahmawati.pdf', jenis_dokumen: 'CV', tgl_unggah: '2026-09-02', id_pendaftaran: 1 },
      { id_dokumen: 2, nama_file: 'sp_aulia_rahmawati.pdf', jenis_dokumen: 'Surat Pernyataan', tgl_unggah: '2026-09-02', id_pendaftaran: 1 },
      { id_dokumen: 3, nama_file: 'cv_bagas_prasetyo.pdf', jenis_dokumen: 'CV', tgl_unggah: '2026-09-03', id_pendaftaran: 2 },
      { id_dokumen: 4, nama_file: 'sp_bagas_prasetyo.pdf', jenis_dokumen: 'Surat Pernyataan', tgl_unggah: '2026-09-03', id_pendaftaran: 2 },
      { id_dokumen: 5, nama_file: 'cv_citra_maharani.pdf', jenis_dokumen: 'CV', tgl_unggah: '2026-09-05', id_pendaftaran: 3 },
      { id_dokumen: 6, nama_file: 'sp_citra_maharani.pdf', jenis_dokumen: 'Surat Pernyataan', tgl_unggah: '2026-09-05', id_pendaftaran: 3 },
      { id_dokumen: 7, nama_file: 'cv_dimas_ardiansyah.pdf', jenis_dokumen: 'CV', tgl_unggah: '2026-10-02', id_pendaftaran: 4 },
      { id_dokumen: 8, nama_file: 'cv_eka_putri.pdf', jenis_dokumen: 'CV', tgl_unggah: '2026-10-03', id_pendaftaran: 5 },
      { id_dokumen: 9, nama_file: 'sk_fajar_nugroho.pdf', jenis_dokumen: 'Surat Kesediaan', tgl_unggah: '2026-10-06', id_pendaftaran: 6 },
      { id_dokumen: 10, nama_file: 'sk_gita_salsabila.pdf', jenis_dokumen: 'Surat Kesediaan', tgl_unggah: '2026-08-02', id_pendaftaran: 7 },
      { id_dokumen: 11, nama_file: 'cv_hafidz_maulana.pdf', jenis_dokumen: 'CV', tgl_unggah: '2026-09-07', id_pendaftaran: 8 },
      { id_dokumen: 12, nama_file: 'sp_hafidz_maulana.pdf', jenis_dokumen: 'Surat Pernyataan', tgl_unggah: '2026-09-07', id_pendaftaran: 8 },
    ],
    hasil_seleksi: [
      { id_seleksi: 1, tgl_seleksi: '2026-09-18', catatan: 'Portofolio desain baik', status_seleksi: 'Lulus', nilai_seleksi: 88.5, id_pendaftaran: 1 },
      { id_seleksi: 2, tgl_seleksi: '2026-09-18', catatan: 'Wawancara baik', status_seleksi: 'Lulus', nilai_seleksi: 82.0, id_pendaftaran: 2 },
      { id_seleksi: 3, tgl_seleksi: '2026-09-19', catatan: 'Masuk daftar tunggu', status_seleksi: 'Cadangan', nilai_seleksi: 74.5, id_pendaftaran: 3 },
      { id_seleksi: 4, tgl_seleksi: '2026-10-12', catatan: 'Pengalaman panitia memadai', status_seleksi: 'Lulus', nilai_seleksi: 85.0, id_pendaftaran: 4 },
      { id_seleksi: 5, tgl_seleksi: '2026-10-12', catatan: 'Masuk daftar tunggu dokumentasi', status_seleksi: 'Cadangan', nilai_seleksi: 79.0, id_pendaftaran: 5 },
      { id_seleksi: 6, tgl_seleksi: '2026-10-20', catatan: 'Jadwal bentrok dengan kegiatan lain', status_seleksi: 'Tidak Lulus', nilai_seleksi: 68.0, id_pendaftaran: 6 },
      { id_seleksi: 7, tgl_seleksi: '2026-08-14', catatan: 'Komunikasi sangat baik', status_seleksi: 'Lulus', nilai_seleksi: 90.0, id_pendaftaran: 7 },
      { id_seleksi: 8, tgl_seleksi: '2026-09-19', catatan: 'Portofolio konten sangat baik', status_seleksi: 'Lulus', nilai_seleksi: 91.0, id_pendaftaran: 8 },
    ],
    akun: [
      { id_akun: 1, username: 'admin', password_hash: '240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9', role: 'admin', nama_tampil: 'Admin Panitia', id_mahasiswa: null },
      { id_akun: 2, username: 'penguji1', password_hash: 'cc0450240136e91771af507203a03c50b8f20788bce16618bd425855ba5f0a51', role: 'penguji', nama_tampil: 'Penguji Wawancara', id_mahasiswa: null },
      { id_akun: 3, username: '25080960001', password_hash: 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', role: 'mahasiswa', nama_tampil: 'Aulia Rahmawati', id_mahasiswa: 1 },
      { id_akun: 4, username: '25080960002', password_hash: 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', role: 'mahasiswa', nama_tampil: 'Bagas Prasetyo', id_mahasiswa: 2 },
      { id_akun: 5, username: '25080960003', password_hash: 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', role: 'mahasiswa', nama_tampil: 'Citra Maharani', id_mahasiswa: 3 },
      { id_akun: 6, username: '24080960011', password_hash: 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', role: 'mahasiswa', nama_tampil: 'Dimas Ardiansyah', id_mahasiswa: 4 },
      { id_akun: 7, username: '24080960012', password_hash: 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', role: 'mahasiswa', nama_tampil: 'Eka Putri Lestari', id_mahasiswa: 5 },
      { id_akun: 8, username: '23080960021', password_hash: 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', role: 'mahasiswa', nama_tampil: 'Fajar Nugroho', id_mahasiswa: 6 },
      { id_akun: 9, username: '25080960007', password_hash: 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', role: 'mahasiswa', nama_tampil: 'Gita Salsabila', id_mahasiswa: 7 },
      { id_akun: 10, username: '24080960013', password_hash: 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', role: 'mahasiswa', nama_tampil: 'Hafidz Maulana', id_mahasiswa: 8 },
    ],
  };
}

// ============================================================================
// Manajemen Konfigurasi Supabase & Adapter Database (Supabase / Demo Lokal)
// ============================================================================

function getActiveSupabaseConfig() {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.supabaseConfig);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed.url && parsed.anonKey) {
        return {
          url: parsed.url.trim().replace(/\/+$/, ''),
          anonKey: parsed.anonKey.trim(),
          bucket: parsed.bucket || DEFAULT_SUPABASE_CONFIG.bucket,
        };
      }
    }
  } catch {
    // Abaikan kesalahan pembacaan localStorage
  }
  return DEFAULT_SUPABASE_CONFIG;
}

function isRealSupabaseConfig(cfg) {
  return (
    Boolean(cfg.url) &&
    Boolean(cfg.anonKey) &&
    !cfg.url.includes('YOUR_PROJECT_ID') &&
    !cfg.anonKey.includes('YOUR_SUPABASE_ANON_KEY')
  );
}

function loadDemoDb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.demoDb);
    if (raw) return JSON.parse(raw);
  } catch {
    // Gunakan data awal jika JSON rusak
  }
  const initial = createInitialSeedData();
  localStorage.setItem(STORAGE_KEYS.demoDb, JSON.stringify(initial));
  return initial;
}

function saveDemoDb(db) {
  localStorage.setItem(STORAGE_KEYS.demoDb, JSON.stringify(db));
}

function loadDemoFiles() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.demoFiles);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveDemoFile(idDokumen, dataUrl, mimeType) {
  const files = loadDemoFiles();
  files[String(idDokumen)] = { dataUrl, mimeType };
  try {
    localStorage.setItem(STORAGE_KEYS.demoFiles, JSON.stringify(files));
  } catch {
    // Jika kuota localStorage penuh untuk file besar, metadata tetap tersimpan
  }
}

function nextId(rows, key) {
  return rows.reduce((max, row) => Math.max(max, Number(row[key]) || 0), 0) + 1;
}

async function initDatabaseClient() {
  const cfg = getActiveSupabaseConfig();
  if (isRealSupabaseConfig(cfg) && window.supabase && typeof window.supabase.createClient === 'function') {
    try {
      state.supabaseClient = window.supabase.createClient(cfg.url, cfg.anonKey);
      const { error } = await state.supabaseClient.from('program_rekrutmen').select('id_program').limit(1);
      if (error) throw error;
      state.usingSupabase = true;
      await refreshAllData();
      updateConnectionUI();
      return;
    } catch (err) {
      console.warn('Koneksi Supabase gagal, beralih ke Mode Demo Lokal:', err.message);
      setFlash('warning', `Koneksi Supabase gagal (${err.message}). Mode Demo Lokal dijalankan.`);
    }
  }

  state.supabaseClient = null;
  state.usingSupabase = false;
  state.db = loadDemoDb();
  updateConnectionUI();
}

async function refreshAllData() {
  if (!state.usingSupabase) {
    state.db = loadDemoDb();
    return;
  }

  const client = state.supabaseClient;
  const tables = [
    ['penyelenggara', 'id_penyelenggara'],
    ['mahasiswa', 'id_mahasiswa'],
    ['program_rekrutmen', 'id_program'],
    ['divisi', 'id_divisi'],
    ['pendaftaran', 'id_pendaftaran'],
    ['dokumen_pendaftaran', 'id_dokumen'],
    ['hasil_seleksi', 'id_seleksi'],
  ];

  const results = await Promise.all(
    tables.map(([table, orderCol]) => client.from(table).select('*').order(orderCol, { ascending: true }))
  );

  const nextDb = { akun: [] };
  tables.forEach(([table], idx) => {
    if (results[idx].error) {
      throw new Error(`Gagal memuat tabel ${table}: ${results[idx].error.message}`);
    }
    nextDb[table] = results[idx].data || [];
  });
  state.db = nextDb;
}

const DataService = {
  async login(username, password) {
    const cleanUser = username.trim();
    const passHash = await sha256Hex(password);

    if (state.usingSupabase) {
      const { data: akun, error } = await state.supabaseClient
        .from('akun')
        .select('id_akun, username, password_hash, role, nama_tampil, id_mahasiswa')
        .eq('username', cleanUser)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!akun || akun.password_hash !== passHash) {
        throw new Error('Nama pengguna atau kata sandi salah.');
      }
      return {
        id_akun: akun.id_akun,
        username: akun.username,
        role: akun.role,
        nama_tampil: akun.nama_tampil,
        id_mahasiswa: akun.id_mahasiswa,
      };
    }

    const akun = state.db.akun.find((a) => a.username === cleanUser);
    if (!akun || akun.password_hash !== passHash) {
      throw new Error('Nama pengguna atau kata sandi salah.');
    }
    return {
      id_akun: akun.id_akun,
      username: akun.username,
      role: akun.role,
      nama_tampil: akun.nama_tampil,
      id_mahasiswa: akun.id_mahasiswa,
    };
  },

  async registerMahasiswa({ nim, nama_lengkap, program_studi, angkatan, no_hp, password }) {
    const cleanNim = nim.trim();
    const cleanNama = nama_lengkap.trim();
    const cleanProdi = program_studi.trim();
    const cleanHp = no_hp.trim();

    if (!/^\d{11}$/.test(cleanNim)) {
      throw new Error('NIM harus terdiri dari tepat 11 digit angka.');
    }
    if (!cleanNama) {
      throw new Error('Nama lengkap wajib diisi.');
    }
    if (password.length < 6) {
      throw new Error('Kata sandi minimal 6 karakter.');
    }

    const password_hash = await sha256Hex(password);

    if (state.usingSupabase) {
      const { data: existingMhs } = await state.supabaseClient
        .from('mahasiswa')
        .select('id_mahasiswa')
        .eq('nim', cleanNim)
        .maybeSingle();
      if (existingMhs) {
        throw new Error('NIM sudah terdaftar.');
      }

      const { data: mhsInserted, error: mhsErr } = await state.supabaseClient
        .from('mahasiswa')
        .insert({
          nim: cleanNim,
          nama_lengkap: cleanNama,
          program_studi: cleanProdi,
          angkatan: Number(angkatan),
          no_hp: cleanHp || null,
        })
        .select()
        .single();
      if (mhsErr) {
        if (mhsErr.code === '23505') throw new Error('NIM sudah terdaftar.');
        throw new Error(mhsErr.message);
      }

      const { error: akunErr } = await state.supabaseClient.from('akun').insert({
        username: cleanNim,
        password_hash,
        role: 'mahasiswa',
        nama_tampil: cleanNama,
        id_mahasiswa: mhsInserted.id_mahasiswa,
      });
      if (akunErr) {
        await state.supabaseClient.from('mahasiswa').delete().eq('id_mahasiswa', mhsInserted.id_mahasiswa);
        throw new Error(akunErr.message);
      }

      await refreshAllData();
      return mhsInserted;
    }

    if (state.db.mahasiswa.some((m) => m.nim === cleanNim) || state.db.akun.some((a) => a.username === cleanNim)) {
      throw new Error('NIM sudah terdaftar.');
    }
    const newIdMhs = nextId(state.db.mahasiswa, 'id_mahasiswa');
    const newMhs = {
      id_mahasiswa: newIdMhs,
      nim: cleanNim,
      program_studi: cleanProdi,
      angkatan: Number(angkatan),
      nama_lengkap: cleanNama,
      no_hp: cleanHp || null,
    };
    const newAkun = {
      id_akun: nextId(state.db.akun, 'id_akun'),
      username: cleanNim,
      password_hash,
      role: 'mahasiswa',
      nama_tampil: cleanNama,
      id_mahasiswa: newIdMhs,
    };
    state.db.mahasiswa.push(newMhs);
    state.db.akun.push(newAkun);
    saveDemoDb(state.db);
    return newMhs;
  },

  async createPendaftaran({ id_divisi, id_mahasiswa, alasan_daftar }) {
    const cleanReason = alasan_daftar.trim();
    if (cleanReason.length < 20) {
      throw new Error('Alasan mendaftar minimal 20 karakter.');
    }
    if (cleanReason.length > 200) {
      throw new Error('Alasan mendaftar maksimal 200 karakter.');
    }

    const divisi = state.db.divisi.find((d) => d.id_divisi === id_divisi);
    if (!divisi) throw new Error('Pilihan divisi/sie tidak ditemukan.');
    const program = state.db.program_rekrutmen.find((p) => p.id_program === divisi.id_program);
    if (!program || !isProgramOpen(program)) {
      throw new Error('Pendaftaran untuk program ini tidak dibuka.');
    }
    if (state.db.pendaftaran.some((p) => p.id_mahasiswa === id_mahasiswa && p.id_divisi === id_divisi)) {
      throw new Error(`Kamu sudah terdaftar pada ${getDivisionTerm(program).toLowerCase()} ini.`);
    }

    const tgl_daftar = todayISO();

    if (state.usingSupabase) {
      const { data, error } = await state.supabaseClient
        .from('pendaftaran')
        .insert({
          tgl_daftar,
          alasan_daftar: cleanReason,
          id_divisi,
          id_mahasiswa,
        })
        .select()
        .single();
      if (error) {
        if (error.code === '23505') throw new Error('Kamu sudah terdaftar pada divisi ini.');
        throw new Error(error.message);
      }
      await refreshAllData();
      return data;
    }

    const created = {
      id_pendaftaran: nextId(state.db.pendaftaran, 'id_pendaftaran'),
      tgl_daftar,
      alasan_daftar: cleanReason,
      id_divisi,
      id_mahasiswa,
    };
    state.db.pendaftaran.push(created);
    saveDemoDb(state.db);
    return created;
  },

  async uploadDokumen({ id_pendaftaran, jenis_dokumen, file, nim }) {
    if (!file) throw new Error('Pilih berkas terlebih dahulu.');
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      throw new Error('Format berkas tidak diizinkan. Gunakan PDF, JPG, atau PNG.');
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error('Ukuran berkas melebihi batas maksimal 2 MB.');
    }

    const safePrefix = jenis_dokumen.replace(/\s+/g, '_').toLowerCase();
    const nama_file = `${nim || 'mhs'}_${safePrefix}_${id_pendaftaran}.${ext}`;
    const tgl_unggah = todayISO();

    if (state.usingSupabase) {
      const cfg = getActiveSupabaseConfig();
      const objectPath = `${id_pendaftaran}/${nama_file}`;
      const { error: uploadErr } = await state.supabaseClient.storage
        .from(cfg.bucket)
        .upload(objectPath, file, { upsert: true, contentType: file.type || undefined });
      if (uploadErr) {
        throw new Error(`Gagal mengunggah ke Supabase Storage: ${uploadErr.message}`);
      }

      const { data: existingDoc } = await state.supabaseClient
        .from('dokumen_pendaftaran')
        .select('id_dokumen')
        .eq('id_pendaftaran', id_pendaftaran)
        .eq('jenis_dokumen', jenis_dokumen)
        .maybeSingle();

      if (existingDoc) {
        const { error: updErr } = await state.supabaseClient
          .from('dokumen_pendaftaran')
          .update({ nama_file, tgl_unggah })
          .eq('id_dokumen', existingDoc.id_dokumen);
        if (updErr) throw new Error(updErr.message);
      } else {
        const { error: insErr } = await state.supabaseClient
          .from('dokumen_pendaftaran')
          .insert({ nama_file, jenis_dokumen, tgl_unggah, id_pendaftaran });
        if (insErr) throw new Error(insErr.message);
      }
      await refreshAllData();
      return { nama_file, jenis_dokumen, tgl_unggah };
    }

    const dataUrl = await readFileAsDataUrl(file);
    const existing = state.db.dokumen_pendaftaran.find(
      (d) => d.id_pendaftaran === id_pendaftaran && d.jenis_dokumen === jenis_dokumen
    );
    let docId;
    if (existing) {
      existing.nama_file = nama_file;
      existing.tgl_unggah = tgl_unggah;
      docId = existing.id_dokumen;
    } else {
      docId = nextId(state.db.dokumen_pendaftaran, 'id_dokumen');
      state.db.dokumen_pendaftaran.push({
        id_dokumen: docId,
        nama_file,
        jenis_dokumen,
        tgl_unggah,
        id_pendaftaran,
      });
    }
    saveDemoDb(state.db);
    saveDemoFile(docId, dataUrl, file.type);
    return { nama_file, jenis_dokumen, tgl_unggah };
  },

  async saveHasilSeleksi({ id_pendaftaran, nilai_seleksi, status_seleksi, catatan }) {
    const score = Number(nilai_seleksi);
    if (Number.isNaN(score) || score < 0 || score > 100) {
      throw new Error('Nilai seleksi harus berada dalam rentang 0 sampai 100.');
    }
    if (!['Diproses', 'Lulus', 'Cadangan', 'Tidak Lulus'].includes(status_seleksi)) {
      throw new Error('Status seleksi tidak valid.');
    }
    const cleanNote = (catatan || '').trim().slice(0, 150);
    const tgl_seleksi = todayISO();

    if (state.usingSupabase) {
      const { data: existing } = await state.supabaseClient
        .from('hasil_seleksi')
        .select('id_seleksi')
        .eq('id_pendaftaran', id_pendaftaran)
        .maybeSingle();

      if (existing) {
        const { error } = await state.supabaseClient
          .from('hasil_seleksi')
          .update({
            nilai_seleksi: score,
            status_seleksi,
            catatan: cleanNote || null,
            tgl_seleksi,
          })
          .eq('id_seleksi', existing.id_seleksi);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await state.supabaseClient.from('hasil_seleksi').insert({
          id_pendaftaran,
          nilai_seleksi: score,
          status_seleksi,
          catatan: cleanNote || null,
          tgl_seleksi,
        });
        if (error) throw new Error(error.message);
      }
      await refreshAllData();
      return;
    }

    const existing = state.db.hasil_seleksi.find((h) => h.id_pendaftaran === id_pendaftaran);
    if (existing) {
      existing.nilai_seleksi = score;
      existing.status_seleksi = status_seleksi;
      existing.catatan = cleanNote || null;
      existing.tgl_seleksi = tgl_seleksi;
    } else {
      state.db.hasil_seleksi.push({
        id_seleksi: nextId(state.db.hasil_seleksi, 'id_seleksi'),
        id_pendaftaran,
        nilai_seleksi: score,
        status_seleksi,
        catatan: cleanNote || null,
        tgl_seleksi,
      });
    }
    saveDemoDb(state.db);
  },

  async deleteHasilSeleksi(id_pendaftaran) {
    if (state.usingSupabase) {
      const { error } = await state.supabaseClient
        .from('hasil_seleksi')
        .delete()
        .eq('id_pendaftaran', id_pendaftaran);
      if (error) throw new Error(error.message);
      await refreshAllData();
      return;
    }
    state.db.hasil_seleksi = state.db.hasil_seleksi.filter((h) => h.id_pendaftaran !== id_pendaftaran);
    saveDemoDb(state.db);
  },

  async updatePendaftaranAdmin({ id_pendaftaran, id_divisi, alasan_daftar, nama_lengkap, program_studi, angkatan, no_hp }) {
    const cleanReason = (alasan_daftar || '').trim();
    const cleanNama = (nama_lengkap || '').trim();
    const cleanProdi = (program_studi || '').trim();
    const cleanHp = (no_hp || '').trim();

    if (!cleanNama) throw new Error('Nama lengkap pendaftar wajib diisi.');
    if (!cleanProdi) throw new Error('Program studi wajib diisi.');
    if (cleanReason.length < 20) throw new Error('Alasan mendaftar minimal 20 karakter.');
    if (cleanReason.length > 200) throw new Error('Alasan mendaftar maksimal 200 karakter.');

    const existingReg = state.db.pendaftaran.find((p) => p.id_pendaftaran === id_pendaftaran);
    if (!existingReg) throw new Error('Data pendaftaran tidak ditemukan.');

    const targetDivisiId = Number(id_divisi);
    const duplicate = state.db.pendaftaran.find(
      (p) =>
        p.id_mahasiswa === existingReg.id_mahasiswa &&
        p.id_divisi === targetDivisiId &&
        p.id_pendaftaran !== id_pendaftaran
    );
    if (duplicate) {
      throw new Error('Mahasiswa ini sudah memiliki pendaftaran lain pada divisi/sie tujuan.');
    }

    if (state.usingSupabase) {
      const { error: mhsErr } = await state.supabaseClient
        .from('mahasiswa')
        .update({
          nama_lengkap: cleanNama,
          program_studi: cleanProdi,
          angkatan: Number(angkatan),
          no_hp: cleanHp || null,
        })
        .eq('id_mahasiswa', existingReg.id_mahasiswa);
      if (mhsErr) throw new Error(mhsErr.message);

      await state.supabaseClient
        .from('akun')
        .update({ nama_tampil: cleanNama })
        .eq('id_mahasiswa', existingReg.id_mahasiswa);

      const { error: regErr } = await state.supabaseClient
        .from('pendaftaran')
        .update({
          id_divisi: targetDivisiId,
          alasan_daftar: cleanReason,
        })
        .eq('id_pendaftaran', id_pendaftaran);
      if (regErr) throw new Error(regErr.message);

      await refreshAllData();
      return;
    }

    const mhs = state.db.mahasiswa.find((m) => m.id_mahasiswa === existingReg.id_mahasiswa);
    if (mhs) {
      mhs.nama_lengkap = cleanNama;
      mhs.program_studi = cleanProdi;
      mhs.angkatan = Number(angkatan);
      mhs.no_hp = cleanHp || null;
    }
    const akun = state.db.akun.find((a) => a.id_mahasiswa === existingReg.id_mahasiswa);
    if (akun) {
      akun.nama_tampil = cleanNama;
    }
    existingReg.id_divisi = targetDivisiId;
    existingReg.alasan_daftar = cleanReason;
    saveDemoDb(state.db);
  },

  async deletePendaftaranAdmin(id_pendaftaran) {
    if (state.usingSupabase) {
      const { error: docErr } = await state.supabaseClient
        .from('dokumen_pendaftaran')
        .delete()
        .eq('id_pendaftaran', id_pendaftaran);
      if (docErr) throw new Error(docErr.message);

      const { error: resErr } = await state.supabaseClient
        .from('hasil_seleksi')
        .delete()
        .eq('id_pendaftaran', id_pendaftaran);
      if (resErr) throw new Error(resErr.message);

      const { error: regErr } = await state.supabaseClient
        .from('pendaftaran')
        .delete()
        .eq('id_pendaftaran', id_pendaftaran);
      if (regErr) throw new Error(regErr.message);

      await refreshAllData();
      return;
    }

    const removedDocs = state.db.dokumen_pendaftaran.filter((d) => d.id_pendaftaran === id_pendaftaran);
    if (removedDocs.length) {
      const files = loadDemoFiles();
      removedDocs.forEach((d) => {
        delete files[String(d.id_dokumen)];
      });
      try {
        localStorage.setItem(STORAGE_KEYS.demoFiles, JSON.stringify(files));
      } catch {
        // Abaikan
      }
    }
    state.db.dokumen_pendaftaran = state.db.dokumen_pendaftaran.filter((d) => d.id_pendaftaran !== id_pendaftaran);
    state.db.hasil_seleksi = state.db.hasil_seleksi.filter((h) => h.id_pendaftaran !== id_pendaftaran);
    state.db.pendaftaran = state.db.pendaftaran.filter((p) => p.id_pendaftaran !== id_pendaftaran);
    saveDemoDb(state.db);
  },

  async createDivisi({ id_program, nama_divisi }) {
    const cleanName = (nama_divisi || '').trim();
    const progId = Number(id_program);
    if (!cleanName) throw new Error('Nama divisi/sie wajib diisi.');
    if (cleanName.length > 60) throw new Error('Nama divisi/sie maksimal 60 karakter.');
    if (
      state.db.divisi.some(
        (d) => d.id_program === progId && d.nama_divisi.toLowerCase() === cleanName.toLowerCase()
      )
    ) {
      throw new Error('Divisi/sie dengan nama tersebut sudah ada pada program ini.');
    }

    if (state.usingSupabase) {
      const { data, error } = await state.supabaseClient
        .from('divisi')
        .insert({ nama_divisi: cleanName, kuota: 0, id_program: progId })
        .select()
        .single();
      if (error) throw new Error(error.message);
      await refreshAllData();
      return data;
    }

    const created = {
      id_divisi: nextId(state.db.divisi, 'id_divisi'),
      nama_divisi: cleanName,
      kuota: 0,
      id_program: progId,
    };
    state.db.divisi.push(created);
    saveDemoDb(state.db);
    return created;
  },

  async updateDivisi({ id_divisi, id_program, nama_divisi }) {
    const cleanName = (nama_divisi || '').trim();
    const progId = Number(id_program);
    const divId = Number(id_divisi);
    if (!cleanName) throw new Error('Nama divisi/sie wajib diisi.');
    if (cleanName.length > 60) throw new Error('Nama divisi/sie maksimal 60 karakter.');
    if (
      state.db.divisi.some(
        (d) =>
          d.id_divisi !== divId &&
          d.id_program === progId &&
          d.nama_divisi.toLowerCase() === cleanName.toLowerCase()
      )
    ) {
      throw new Error('Divisi/sie dengan nama tersebut sudah ada pada program ini.');
    }

    if (state.usingSupabase) {
      const { error } = await state.supabaseClient
        .from('divisi')
        .update({ nama_divisi: cleanName, id_program: progId })
        .eq('id_divisi', divId);
      if (error) throw new Error(error.message);
      await refreshAllData();
      return;
    }

    const div = state.db.divisi.find((d) => d.id_divisi === divId);
    if (!div) throw new Error('Divisi/sie tidak ditemukan.');
    div.nama_divisi = cleanName;
    div.id_program = progId;
    saveDemoDb(state.db);
  },

  async deleteDivisi(id_divisi) {
    const divId = Number(id_divisi);
    const usedCount = state.db.pendaftaran.filter((p) => p.id_divisi === divId).length;
    if (usedCount > 0) {
      throw new Error(
        `Tidak dapat menghapus karena masih ada ${usedCount} pendaftar terdaftar di divisi/sie ini. Pindahkan atau hapus pendaftar terlebih dahulu.`
      );
    }

    if (state.usingSupabase) {
      const { error } = await state.supabaseClient.from('divisi').delete().eq('id_divisi', divId);
      if (error) throw new Error(error.message);
      await refreshAllData();
      return;
    }

    state.db.divisi = state.db.divisi.filter((d) => d.id_divisi !== divId);
    saveDemoDb(state.db);
  },

  async updateProgram({ id_program, nama_program, deskripsi, tgl_buka, tgl_tutup }) {
    const cleanName = (nama_program || '').trim();
    const cleanDesc = (deskripsi || '').trim().slice(0, 200);
    if (!cleanName) throw new Error('Nama program wajib diisi.');
    if (!tgl_buka || !tgl_tutup) throw new Error('Tanggal buka dan tutup wajib diisi.');
    if (tgl_buka > tgl_tutup) throw new Error('Tanggal buka tidak boleh lebih lambat dari tanggal tutup.');

    if (state.usingSupabase) {
      const { error } = await state.supabaseClient
        .from('program_rekrutmen')
        .update({
          nama_program: cleanName,
          deskripsi: cleanDesc || null,
          tgl_buka,
          tgl_tutup,
        })
        .eq('id_program', Number(id_program));
      if (error) throw new Error(error.message);
      await refreshAllData();
      return;
    }

    const prog = state.db.program_rekrutmen.find((p) => p.id_program === Number(id_program));
    if (!prog) throw new Error('Program tidak ditemukan.');
    prog.nama_program = cleanName;
    prog.deskripsi = cleanDesc || null;
    prog.tgl_buka = tgl_buka;
    prog.tgl_tutup = tgl_tutup;
    saveDemoDb(state.db);
  },

  getDocumentPublicUrl(doc) {
    if (state.usingSupabase) {
      const cfg = getActiveSupabaseConfig();
      const { data } = state.supabaseClient.storage
        .from(cfg.bucket)
        .getPublicUrl(`${doc.id_pendaftaran}/${doc.nama_file}`);
      return data ? data.publicUrl : null;
    }
    const files = loadDemoFiles();
    return files[String(doc.id_dokumen)] || null;
  },
};

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
    reader.readAsDataURL(file);
  });
}

// ============================================================================
// Helper Query Relasional In-Memory (dari data Supabase / Demo Lokal)
// ============================================================================

function getEnrichedDivisions() {
  return state.db.divisi.map((div) => {
    const program = state.db.program_rekrutmen.find((p) => p.id_program === div.id_program);
    const penyelenggara = program
      ? state.db.penyelenggara.find((pen) => pen.id_penyelenggara === program.id_penyelenggara)
      : null;
    const regs = state.db.pendaftaran.filter((p) => p.id_divisi === div.id_divisi);
    const terisi = regs.length;
    const regIds = new Set(regs.map((r) => r.id_pendaftaran));
    const results = state.db.hasil_seleksi.filter((h) => regIds.has(h.id_pendaftaran));
    const lulusCount = results.filter((h) => h.status_seleksi === 'Lulus').length;
    const pendingCount = terisi - results.length;
    return { ...div, program, penyelenggara, terisi, lulusCount, pendingCount };
  });
}

function getEnrichedRegistrations() {
  return state.db.pendaftaran.map((p) => {
    const mahasiswa = state.db.mahasiswa.find((m) => m.id_mahasiswa === p.id_mahasiswa);
    const divisi = state.db.divisi.find((d) => d.id_divisi === p.id_divisi);
    const program = divisi ? state.db.program_rekrutmen.find((pr) => pr.id_program === divisi.id_program) : null;
    const dokumen = state.db.dokumen_pendaftaran.filter((doc) => doc.id_pendaftaran === p.id_pendaftaran);
    const hasil = state.db.hasil_seleksi.find((h) => h.id_pendaftaran === p.id_pendaftaran) || null;
    const requiredDocs = program ? getRequiredDocTypes(program.jenis_rekrutmen) : ['CV'];
    const uploadedRequired = requiredDocs.filter((reqType) =>
      dokumen.some((doc) => doc.jenis_dokumen === reqType)
    ).length;

    return {
      ...p,
      mahasiswa,
      divisi,
      program,
      dokumen,
      hasil,
      requiredDocs,
      uploadedRequired,
      totalRequired: requiredDocs.length,
    };
  });
}

// ============================================================================
// Komponen UI Bersama
// ============================================================================

function renderStatusBadge(status) {
  if (!status) return '<span class="badge badge-neutral">Belum dinilai</span>';
  if (status === 'Diproses') return '<span class="badge badge-open">Diproses</span>';
  if (status === 'Lulus') return '<span class="badge badge-green">Lulus</span>';
  if (status === 'Cadangan') return '<span class="badge badge-amber">Cadangan</span>';
  if (status === 'Tidak Lulus') return '<span class="badge badge-red">Tidak Lulus</span>';
  return `<span class="badge badge-neutral">${escapeHtml(status)}</span>`;
}

function updateConnectionUI() {
  const labelEl = document.getElementById('db-status-label');
  const bannerEl = document.getElementById('mode-banner');
  const resetBtn = document.getElementById('btn-reset-demo');

  if (state.usingSupabase) {
    labelEl.textContent = 'Supabase Terhubung';
    bannerEl.classList.add('hidden');
    resetBtn.classList.add('hidden');
  } else {
    labelEl.textContent = 'Demo Lokal';
    resetBtn.classList.remove('hidden');
    const dismissed = sessionStorage.getItem(STORAGE_KEYS.bannerDismissed) === '1';
    if (!dismissed) {
      bannerEl.classList.remove('hidden');
    } else {
      bannerEl.classList.add('hidden');
    }
  }
}

function renderNavbar(currentRoute) {
  const nav = document.getElementById('nav-links');
  const user = state.user;

  if (!user) {
    nav.innerHTML = `
      <a href="#program" class="nav-link ${currentRoute === 'program' ? 'active' : ''}">Program</a>
      <a href="#masuk" class="nav-link ${currentRoute === 'masuk' ? 'active' : ''}">Masuk</a>
      <a href="#buat-akun" class="nav-btn-light">Buat akun</a>
    `;
    return;
  }

  const roleLink =
    user.role === 'mahasiswa'
      ? `<a href="#pendaftaran-saya" class="nav-link ${currentRoute === 'pendaftaran-saya' ? 'active' : ''}">Pendaftaran saya</a>`
      : `<a href="#admin" class="nav-link ${currentRoute === 'admin' || currentRoute === 'nilai' ? 'active' : ''}">Dashboard panitia</a>`;

  nav.innerHTML = `
    <a href="#program" class="nav-link ${currentRoute === 'program' ? 'active' : ''}">Program</a>
    ${roleLink}
    <span class="nav-user">${escapeHtml(user.nama_tampil)}</span>
    <button type="button" class="nav-btn-ghost" id="btn-logout">Keluar</button>
  `;

  document.getElementById('btn-logout').addEventListener('click', () => {
    saveSession(null);
    setFlash('info', 'Kamu telah keluar dari sesi.');
    navigate('#program');
  });
}

function renderFlash() {
  const region = document.getElementById('flash-region');
  const flash = consumeFlash();
  if (!flash) {
    region.innerHTML = '';
    return;
  }
  region.innerHTML = `
    <div class="alert alert-${escapeHtml(flash.type)}">
      <span>${escapeHtml(flash.message)}</span>
    </div>
  `;
}

// ============================================================================
// Render Halaman (Views)
// ============================================================================

function renderProgramPage() {
  const app = document.getElementById('app');
  const divisions = getEnrichedDivisions();
  const programs = state.db.program_rekrutmen.map((prog) => {
    const penyelenggara = state.db.penyelenggara.find((p) => p.id_penyelenggara === prog.id_penyelenggara);
    const progDivs = divisions.filter((d) => d.id_program === prog.id_program);
    const open = isProgramOpen(prog);
    const totalPendaftar = progDivs.reduce((sum, d) => sum + d.terisi, 0);
    return { ...prog, penyelenggara, divisions: progDivs, open, totalPendaftar };
  });

  const featuredPrograms = programs
    .filter((p) => isFeaturedMainProgram(p))
    .sort((a, b) => a.id_program - b.id_program);
  const archivePrograms = programs
    .filter((p) => !isFeaturedMainProgram(p))
    .sort((a, b) => b.tgl_tutup.localeCompare(a.tgl_tutup));

  let heroButtons = '';
  if (!state.user) {
    heroButtons = `
      <a href="#buat-akun" class="btn btn-hero-white">Buat akun</a>
      <a href="#masuk" class="btn btn-hero-outline">Masuk</a>
    `;
  } else if (state.user.role === 'mahasiswa') {
    heroButtons = `<a href="#pendaftaran-saya" class="btn btn-hero-white">Pendaftaran saya</a>`;
  } else {
    heroButtons = `<a href="#admin" class="btn btn-hero-white">Buka dashboard panitia</a>`;
  }

  const openCount = featuredPrograms.filter((p) => p.open).length;
  const openSummaryItems = featuredPrograms.length
    ? featuredPrograms
        .map((prog) => {
          const term = getDivisionTerm(prog);
          return `
            <div class="hero-program-item">
              <div>
                <div class="hero-program-name">
                  <a href="#program/${prog.id_program}" style="color: inherit;">${escapeHtml(prog.nama_program)}</a>
                </div>
                <div class="hero-program-meta">${prog.divisions.length} pilihan ${term.toLowerCase()} &middot; tutup ${formatDateID(prog.tgl_tutup)}</div>
              </div>
              <span class="badge ${prog.open ? 'badge-open' : 'badge-closed'}">
                ${prog.open ? `${daysRemaining(prog.tgl_tutup)} hari lagi` : 'Ditutup'}
              </span>
            </div>
          `;
        })
        .join('')
    : '<div class="hero-program-meta">Belum ada program yang tersedia saat ini.</div>';

  const welcomeAlert = state.user
    ? `<div class="alert alert-info"><span>Selamat datang, <strong>${escapeHtml(state.user.nama_tampil)}</strong> (${escapeHtml(state.user.role)}).</span></div>`
    : '';

  const renderProgramChoiceCard = (prog) => {
    const term = getDivisionTerm(prog);
    const reqDocs = getRequiredDocTypes(prog.jenis_rekrutmen).join(' & ');
    const isPanitia = state.user && state.user.role !== 'mahasiswa';
    const applyBtn =
      prog.open && !isPanitia
        ? `<a href="#daftar-program/${prog.id_program}" class="btn btn-secondary">Formulir pendaftaran</a>`
        : '';

    return `
      <article class="program-choice-card">
        <div>
          <div class="program-choice-top">
            <span class="badge badge-navy">${escapeHtml(prog.jenis_rekrutmen)}</span>
            <span class="badge ${prog.open ? 'badge-open' : 'badge-closed'}">${prog.open ? 'Dibuka' : 'Ditutup'}</span>
          </div>
          <h3 class="program-choice-title">${escapeHtml(prog.nama_program)}</h3>
          <p class="program-choice-desc">${escapeHtml(prog.deskripsi || '')}</p>
          <ul class="program-info-list">
            <li>
              <span class="info-label">Penyelenggara</span>
              <span class="info-val">${escapeHtml(prog.penyelenggara ? prog.penyelenggara.nama_penyelenggara : '-')}</span>
            </li>
            <li>
              <span class="info-label">Periode Pendaftaran</span>
              <span class="info-val">${formatDateID(prog.tgl_buka)} &ndash; ${formatDateID(prog.tgl_tutup)}</span>
            </li>
            <li>
              <span class="info-label">Pilihan ${term}</span>
              <span class="info-val">${prog.divisions.length} ${term}</span>
            </li>
            <li>
              <span class="info-label">Dokumen Wajib</span>
              <span class="info-val">${escapeHtml(reqDocs)}</span>
            </li>
            <li>
              <span class="info-label">Batas Kuota</span>
              <span class="info-val">Terbuka (Seleksi Panitia)</span>
            </li>
          </ul>
        </div>
        <div class="program-choice-actions">
          <a href="#program/${prog.id_program}" class="btn btn-primary">
            Pilih Program &amp; Lihat ${term} &rarr;
          </a>
          ${applyBtn}
        </div>
      </article>
    `;
  };

  const archiveSection = archivePrograms.length
    ? `
      <details class="archive-details">
        <summary class="archive-summary">Arsip Program Periode Sebelumnya (${archivePrograms.length})</summary>
        <div class="program-choice-grid" style="margin-top: 12px;">
          ${archivePrograms
            .map(
              (prog) => `
              <div class="card" style="margin-bottom: 0;">
                <div class="program-header">
                  <h3 class="program-title">${escapeHtml(prog.nama_program)}</h3>
                  <span class="badge badge-closed">Ditutup</span>
                </div>
                <div class="program-meta">
                  ${escapeHtml(prog.penyelenggara ? prog.penyelenggara.nama_penyelenggara : '-')} &middot;
                  ${formatDateID(prog.tgl_buka)} &ndash; ${formatDateID(prog.tgl_tutup)}
                </div>
                <p class="program-desc">${escapeHtml(prog.deskripsi || '')}</p>
                <a href="#program/${prog.id_program}" class="btn btn-secondary btn-sm">Lihat Informasi Program</a>
              </div>
            `
            )
            .join('')}
        </div>
      </details>
    `
    : '';

  app.innerHTML = `
    <section class="hero">
      <div>
        <h1 class="hero-title">Portal Rekrutmen Pengurus HMJTI &amp; Volunteer Prodi TI</h1>
        <p class="hero-desc">
          Pilih program rekrutmen yang ingin kamu ikuti untuk melihat informasi lengkap, pilihan divisi atau sie,
          serta formulir pendaftaran. Pendaftaran terbuka bagi seluruh mahasiswa tanpa batas kuota.
        </p>
        <div class="hero-cta">${heroButtons}</div>
      </div>
      <div class="hero-summary">
        <div class="hero-summary-label">Program Rekrutmen Aktif</div>
        <div class="hero-summary-count">
          <strong>${openCount}</strong>
          <span>program dibuka saat ini</span>
        </div>
        <div class="hero-program-list">${openSummaryItems}</div>
      </div>
    </section>

    ${welcomeAlert}

    <h2 class="section-heading">Pilih Program Rekrutmen</h2>
    <p class="page-subtitle" style="margin-bottom: 16px;">
      Silakan pilih salah satu program di bawah ini terlebih dahulu untuk melihat daftar divisi atau sie serta mengisi formulir pendaftaran.
    </p>
    <div class="program-choice-grid">
      ${featuredPrograms.map(renderProgramChoiceCard).join('')}
    </div>

    <h2 class="section-heading">Alur Pendaftaran</h2>
    <div class="flow-grid">
      <div class="flow-step">
        <span class="flow-step-num">1</span>
        <div class="flow-step-title">Pilih Program</div>
        <p class="flow-step-desc">Tentukan program HMJTI 2027/2028 atau Volunteer Workshop UI/UX 2027.</p>
      </div>
      <div class="flow-step">
        <span class="flow-step-num">2</span>
        <div class="flow-step-title">Pilih Divisi / Sie</div>
        <p class="flow-step-desc">Pelajari deskripsi setiap divisi atau sie lalu isi formulir pendaftaran.</p>
      </div>
      <div class="flow-step">
        <span class="flow-step-num">3</span>
        <div class="flow-step-title">Unggah Berkas</div>
        <p class="flow-step-desc">Lengkapi CV serta Surat Pernyataan atau Surat Kesediaan sesuai program.</p>
      </div>
      <div class="flow-step">
        <span class="flow-step-num">4</span>
        <div class="flow-step-title">Hasil Seleksi</div>
        <p class="flow-step-desc">Penerimaan ditentukan melalui seleksi panitia tanpa batas kuota pendaftar.</p>
      </div>
    </div>

    ${archiveSection}
  `;
}

function renderProgramDetailPage(idProgram) {
  const app = document.getElementById('app');
  const prog = state.db.program_rekrutmen.find((p) => p.id_program === Number(idProgram));

  if (!prog) {
    app.innerHTML = `
      <div class="card card-medium">
        <div class="alert alert-error"><span>Program rekrutmen tidak ditemukan (404).</span></div>
        <a href="#program" class="btn btn-secondary btn-sm">Kembali ke Pilihan Program</a>
      </div>
    `;
    return;
  }

  const penyelenggara = state.db.penyelenggara.find((pen) => pen.id_penyelenggara === prog.id_penyelenggara);
  const divisions = getEnrichedDivisions().filter((d) => d.id_program === prog.id_program);
  const open = isProgramOpen(prog);
  const meta = getProgramInfoMeta(prog);
  const termLower = meta.term.toLowerCase();
  const reqDocs = getRequiredDocTypes(prog.jenis_rekrutmen);
  const totalPendaftar = divisions.reduce((sum, d) => sum + d.terisi, 0);

  const myRegistrationByDiv = {};
  if (state.user && state.user.role === 'mahasiswa') {
    state.db.pendaftaran
      .filter((p) => p.id_mahasiswa === state.user.id_mahasiswa)
      .forEach((p) => {
        myRegistrationByDiv[p.id_divisi] = p.id_pendaftaran;
      });
  }

  let heroAction = '';
  if (open) {
    if (state.user && state.user.role !== 'mahasiswa') {
      heroAction = `<a href="#admin" class="btn btn-hero-white">Kelola di Dashboard Panitia</a>`;
    } else {
      heroAction = `<a href="#daftar-program/${prog.id_program}" class="btn btn-hero-white">Isi Formulir Pendaftaran ${escapeHtml(meta.term)}</a>`;
    }
  } else {
    heroAction = `<span class="badge badge-closed">Pendaftaran telah ditutup</span>`;
  }

  app.innerHTML = `
    <div class="breadcrumb">
      <a href="#program">&larr; Pilihan Program</a>
      <span>/</span>
      <span>${escapeHtml(prog.nama_program)}</span>
    </div>

    <section class="program-hero-card">
      <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px;">
        <span class="badge badge-open">${escapeHtml(prog.jenis_rekrutmen)}</span>
        <span class="badge ${open ? 'badge-green' : 'badge-closed'}">${open ? `Dibuka (${daysRemaining(prog.tgl_tutup)} hari lagi)` : 'Ditutup'}</span>
      </div>
      <h1 class="program-hero-title">${escapeHtml(prog.nama_program)}</h1>
      <div class="program-hero-meta">
        Penyelenggara: <strong>${escapeHtml(penyelenggara ? penyelenggara.nama_penyelenggara : '-')}</strong>
        ${penyelenggara && penyelenggara.kontak ? ` &middot; Kontak: ${escapeHtml(penyelenggara.kontak)}` : ''}
        &middot; Periode: ${formatDateID(prog.tgl_buka)} s.d. ${formatDateID(prog.tgl_tutup)}
        &middot; ${divisions.length} ${meta.term} &middot; ${totalPendaftar} Pendaftar
      </div>
      <p class="program-hero-desc">${escapeHtml(prog.deskripsi || '')}</p>
      <div class="hero-cta">
        ${heroAction}
        <a href="#program" class="btn btn-hero-outline">Kembali ke Beranda</a>
      </div>
    </section>

    <div class="info-grid-2">
      <section class="card" style="margin-bottom: 0;">
        <h2 class="card-section-title">Informasi &amp; Ketentuan Pendaftaran</h2>
        <ul class="check-list">
          ${meta.highlights.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
        </ul>
      </section>
      <section class="card" style="margin-bottom: 0;">
        <h2 class="card-section-title">Tahapan &amp; Dokumen Wajib (${reqDocs.join(' + ')})</h2>
        <ol class="check-list">
          ${meta.timeline.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
        </ol>
      </section>
    </div>

    <section class="card">
      <div class="section-header-row">
        <div>
          <h2 class="card-section-title">${escapeHtml(meta.termPlural)} (${divisions.length} ${escapeHtml(meta.term)})</h2>
          <p class="page-subtitle">
            Pilih ${termLower} yang sesuai dengan minatmu. Semua mahasiswa boleh mendaftar tanpa batasan kuota.
          </p>
        </div>
        ${
          open && (!state.user || state.user.role === 'mahasiswa')
            ? `<a href="#daftar-program/${prog.id_program}" class="btn btn-primary btn-sm">Formulir Pendaftaran</a>`
            : ''
        }
      </div>

      <div class="division-card-grid">
        ${
          divisions.length
            ? divisions
                .map((div) => {
                  const existingRegId = myRegistrationByDiv[div.id_divisi];
                  let actionBtn = '';
                  if (existingRegId) {
                    actionBtn = `<a href="#dokumen/${existingRegId}" class="btn btn-secondary btn-sm">Lihat Berkas</a>`;
                  } else if (!open) {
                    actionBtn = `<span class="badge badge-closed">Ditutup</span>`;
                  } else if (state.user && state.user.role !== 'mahasiswa') {
                    actionBtn = `<a href="#admin" class="btn btn-secondary btn-sm">Kelola</a>`;
                  } else {
                    actionBtn = `<a href="#daftar-program/${prog.id_program}/${div.id_divisi}" class="btn btn-primary btn-sm">Daftar ${escapeHtml(meta.term)} Ini</a>`;
                  }

                  return `
                    <div class="division-card">
                      <div>
                        <div class="division-card-head">
                          <h3 class="division-card-title">${escapeHtml(div.nama_divisi)}</h3>
                          ${existingRegId ? '<span class="badge badge-green">Terdaftar</span>' : ''}
                        </div>
                        <p class="division-card-desc">${escapeHtml(getDivisionDescription(div.nama_divisi, prog.jenis_rekrutmen))}</p>
                      </div>
                      <div class="division-card-footer">
                        <span class="quota-text">${div.terisi} pendaftar &middot; Tanpa batas kuota</span>
                        <div>${actionBtn}</div>
                      </div>
                    </div>
                  `;
                })
                .join('')
            : `<p class="page-subtitle">Belum ada pilihan ${termLower} pada program ini.</p>`
        }
      </div>
    </section>
  `;
}

function renderProgramApplyPage(idProgram, preselectedDivisiId = null) {
  const targetHash = preselectedDivisiId
    ? `#daftar-program/${idProgram}/${preselectedDivisiId}`
    : `#daftar-program/${idProgram}`;

  if (!state.user) {
    state.redirectAfterLogin = targetHash;
    setFlash('warning', 'Silakan masuk terlebih dahulu untuk mengisi formulir pendaftaran.');
    navigate('#masuk');
    return;
  }
  if (state.user.role !== 'mahasiswa') {
    setFlash('error', 'Hanya akun mahasiswa yang dapat mendaftar ke program rekrutmen.');
    navigate(`#program/${idProgram}`);
    return;
  }

  const prog = state.db.program_rekrutmen.find((p) => p.id_program === Number(idProgram));
  const app = document.getElementById('app');

  if (!prog) {
    app.innerHTML = `<div class="card card-medium"><h2>Program tidak ditemukan (404)</h2><a href="#program" class="btn btn-secondary btn-sm">Kembali ke Pilihan Program</a></div>`;
    return;
  }

  const term = getDivisionTerm(prog);
  const termLower = term.toLowerCase();

  if (!isProgramOpen(prog)) {
    app.innerHTML = `
      <div class="card card-medium">
        <div class="alert alert-error"><span>Pendaftaran untuk program <strong>${escapeHtml(prog.nama_program)}</strong> tidak dibuka atau sudah berakhir.</span></div>
        <a href="#program/${prog.id_program}" class="btn btn-secondary btn-sm">Kembali ke Informasi Program</a>
      </div>
    `;
    return;
  }

  const divisions = getEnrichedDivisions().filter((d) => d.id_program === prog.id_program);
  if (!divisions.length) {
    app.innerHTML = `
      <div class="card card-medium">
        <div class="alert alert-warning"><span>Belum ada pilihan ${termLower} yang tersedia untuk program ini.</span></div>
        <a href="#program/${prog.id_program}" class="btn btn-secondary btn-sm">Kembali ke Informasi Program</a>
      </div>
    `;
    return;
  }

  const myRegByDiv = {};
  state.db.pendaftaran
    .filter((p) => p.id_mahasiswa === state.user.id_mahasiswa)
    .forEach((p) => {
      myRegByDiv[p.id_divisi] = p.id_pendaftaran;
    });

  const preId = preselectedDivisiId ? Number(preselectedDivisiId) : null;
  const defaultDiv =
    divisions.find((d) => d.id_divisi === preId) ||
    divisions.find((d) => !myRegByDiv[d.id_divisi]) ||
    divisions[0];

  if (preId && myRegByDiv[preId]) {
    setFlash('info', `Kamu sudah mendaftar pada ${termLower} ini. Silakan lengkapi dokumen persyaratan.`);
    navigate(`#dokumen/${myRegByDiv[preId]}`);
    return;
  }

  const reqDocs = getRequiredDocTypes(prog.jenis_rekrutmen);

  app.innerHTML = `
    <div class="breadcrumb">
      <a href="#program">Pilihan Program</a>
      <span>/</span>
      <a href="#program/${prog.id_program}">${escapeHtml(prog.nama_program)}</a>
      <span>/</span>
      <span>Formulir Pendaftaran</span>
    </div>

    <section class="card card-medium">
      <div class="program-header">
        <div>
          <span class="badge badge-navy" style="margin-bottom: 6px;">${escapeHtml(prog.jenis_rekrutmen)}</span>
          <h1 class="page-title">Formulir Pendaftaran ${escapeHtml(prog.nama_program)}</h1>
        </div>
        <span class="badge badge-open">Tutup ${formatDateID(prog.tgl_tutup)}</span>
      </div>
      <p class="page-subtitle" style="margin-bottom: 14px;">
        Lengkapi pilihan ${termLower} dan alasan mendaftar di bawah ini. Tidak ada batas kuota pendaftar &mdash; kelulusan ditentukan oleh hasil seleksi panitia.
      </p>

      <div class="alert alert-info" style="margin-bottom: 18px;">
        <span>Dokumen wajib setelah mengirim formulir: <strong>${escapeHtml(reqDocs.join(' & '))}</strong> (PDF/JPG/PNG, maks 2 MB).</span>
      </div>

      <div id="form-error"></div>
      <div id="duplicate-notice"></div>

      <form id="apply-form" class="form-stack">
        <div class="form-group">
          <label for="select-divisi">Pilih ${escapeHtml(term)}</label>
          <select id="select-divisi" required>
            ${divisions
              .map((d) => {
                const already = Boolean(myRegByDiv[d.id_divisi]);
                const selected = defaultDiv && d.id_divisi === defaultDiv.id_divisi ? 'selected' : '';
                return `<option value="${d.id_divisi}" ${selected}>${escapeHtml(d.nama_divisi)}${already ? ' (Sudah terdaftar)' : ''}</option>`;
              })
              .join('')}
          </select>
          <span class="form-hint" id="divisi-desc-hint"></span>
        </div>

        <div class="form-group">
          <label for="alasan-daftar">Alasan dan motivasi memilih ${termLower} ini</label>
          <textarea id="alasan-daftar" rows="4" maxlength="200" placeholder="Jelaskan minat, pengalaman relevan, dan komitmenmu..." required></textarea>
          <div style="display: flex; justify-content: space-between; font-size: 12px; color: var(--muted);">
            <span>Tulis minimal 20 karakter.</span>
            <span id="char-count">0 / 200</span>
          </div>
        </div>

        <div class="form-actions">
          <button type="submit" class="btn btn-primary" id="btn-submit-apply">Kirim pendaftaran &amp; lanjut unggah berkas</button>
          <a href="#program/${prog.id_program}" class="btn btn-secondary">Kembali ke informasi program</a>
        </div>
      </form>
    </section>
  `;

  const selectEl = document.getElementById('select-divisi');
  const descHint = document.getElementById('divisi-desc-hint');
  const dupNotice = document.getElementById('duplicate-notice');
  const submitBtn = document.getElementById('btn-submit-apply');

  function syncDivisionSelectionUI() {
    const selectedId = Number(selectEl.value);
    const chosen = divisions.find((d) => d.id_divisi === selectedId);
    descHint.textContent = chosen
      ? `${getDivisionDescription(chosen.nama_divisi, prog.jenis_rekrutmen)} (${chosen.terisi} pendaftar saat ini)`
      : '';
    const existingId = myRegByDiv[selectedId];
    if (existingId) {
      dupNotice.innerHTML = `
        <div class="alert alert-warning">
          <span>Kamu sudah terdaftar pada ${termLower} ini. <a href="#dokumen/${existingId}" style="font-weight: 700; text-decoration: underline;">Buka halaman berkas &rarr;</a></span>
        </div>
      `;
      submitBtn.disabled = true;
    } else {
      dupNotice.innerHTML = '';
      submitBtn.disabled = false;
    }
  }

  syncDivisionSelectionUI();
  selectEl.addEventListener('change', syncDivisionSelectionUI);

  const textarea = document.getElementById('alasan-daftar');
  const charCount = document.getElementById('char-count');
  textarea.addEventListener('input', () => {
    charCount.textContent = `${textarea.value.length} / 200`;
  });

  document.getElementById('apply-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('form-error');
    errEl.innerHTML = '';
    submitBtn.disabled = true;
    submitBtn.textContent = 'Mengirim...';

    try {
      const created = await DataService.createPendaftaran({
        id_divisi: Number(selectEl.value),
        id_mahasiswa: state.user.id_mahasiswa,
        alasan_daftar: textarea.value,
      });
      setFlash('info', 'Pendaftaran tersimpan. Lengkapi dokumen persyaratan.');
      navigate(`#dokumen/${created.id_pendaftaran}`);
    } catch (err) {
      errEl.innerHTML = `<div class="alert alert-error"><span>${escapeHtml(err.message)}</span></div>`;
      submitBtn.disabled = false;
      submitBtn.textContent = 'Kirim pendaftaran & lanjut unggah berkas';
    }
  });
}

function renderRegisterPage() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <section class="card card-narrow">
      <div class="auth-header">
        <span class="auth-badge">TI</span>
        <h1 class="page-title" style="font-size: 19px; margin: 0;">Buat akun mahasiswa</h1>
      </div>
      <p class="page-subtitle" style="margin-bottom: 18px;">NIM kamu dipakai sebagai nama pengguna.</p>
      <div id="form-error"></div>
      <form id="register-form" class="form-stack">
        <div class="form-group">
          <label for="reg-nim">NIM</label>
          <input type="text" id="reg-nim" inputmode="numeric" maxlength="15" placeholder="25080960010" required />
          <span class="form-hint">11 digit angka.</span>
        </div>
        <div class="form-group">
          <label for="reg-nama">Nama lengkap</label>
          <input type="text" id="reg-nama" maxlength="100" placeholder="Intan Permata Sari" required />
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label for="reg-prodi">Program studi</label>
            <input type="text" id="reg-prodi" value="Teknologi Informasi" maxlength="50" required />
          </div>
          <div class="form-group">
            <label for="reg-angkatan">Angkatan</label>
            <select id="reg-angkatan">
              <option value="2026">2026</option>
              <option value="2025" selected>2025</option>
              <option value="2024">2024</option>
              <option value="2023">2023</option>
              <option value="2022">2022</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label for="reg-hp">No. HP</label>
          <input type="tel" id="reg-hp" maxlength="15" placeholder="081234560010" />
        </div>
        <div class="form-group">
          <label for="reg-pass">Kata sandi</label>
          <input type="password" id="reg-pass" minlength="6" placeholder="Minimal 6 karakter" required />
          <span class="form-hint">Minimal 6 karakter.</span>
        </div>
        <button type="submit" class="btn btn-primary btn-block" id="btn-submit-register">Buat akun</button>
      </form>
      <div class="form-footer-link">
        Sudah punya akun? <a href="#masuk">Masuk</a>
      </div>
    </section>
  `;

  document.getElementById('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('form-error');
    const btn = document.getElementById('btn-submit-register');
    errEl.innerHTML = '';
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';

    try {
      await DataService.registerMahasiswa({
        nim: document.getElementById('reg-nim').value,
        nama_lengkap: document.getElementById('reg-nama').value,
        program_studi: document.getElementById('reg-prodi').value,
        angkatan: document.getElementById('reg-angkatan').value,
        no_hp: document.getElementById('reg-hp').value,
        password: document.getElementById('reg-pass').value,
      });
      setFlash('success', 'Akun mahasiswa berhasil dibuat. Silakan masuk menggunakan NIM dan kata sandi kamu.');
      navigate('#masuk');
    } catch (err) {
      errEl.innerHTML = `<div class="alert alert-error"><span>${escapeHtml(err.message)}</span></div>`;
      btn.disabled = false;
      btn.textContent = 'Buat akun';
    }
  });
}

function renderLoginPage() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <section class="card card-narrow">
      <div class="auth-header">
        <span class="auth-badge">TI</span>
        <h1 class="page-title" style="font-size: 19px; margin: 0;">Masuk ke sistem</h1>
      </div>
      <p class="page-subtitle" style="margin-bottom: 18px;">Gunakan NIM (mahasiswa) atau nama pengguna panitia.</p>
      <div id="form-error"></div>
      <form id="login-form" class="form-stack">
        <div class="form-group">
          <label for="login-username">Nama pengguna (NIM / username)</label>
          <input type="text" id="login-username" placeholder="Masukkan NIM atau username" required />
        </div>
        <div class="form-group">
          <label for="login-password">Kata sandi</label>
          <input type="password" id="login-password" placeholder="Masukkan kata sandi" required />
        </div>
        <button type="submit" class="btn btn-primary btn-block" id="btn-submit-login">Masuk</button>
      </form>
      <div class="form-footer-link">
        Belum punya akun mahasiswa? <a href="#buat-akun">Buat akun</a>
      </div>
    </section>
  `;

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('form-error');
    const btn = document.getElementById('btn-submit-login');
    errEl.innerHTML = '';
    btn.disabled = true;
    btn.textContent = 'Memeriksa...';

    try {
      const account = await DataService.login(
        document.getElementById('login-username').value,
        document.getElementById('login-password').value
      );
      saveSession(account);
      setFlash('success', `Berhasil masuk sebagai ${account.nama_tampil}.`);
      const nextHash =
        account.role === 'mahasiswa' && state.redirectAfterLogin
          ? state.redirectAfterLogin
          : account.role === 'mahasiswa'
          ? '#program'
          : '#admin';
      state.redirectAfterLogin = null;
      navigate(nextHash);
    } catch (err) {
      errEl.innerHTML = `<div class="alert alert-error"><span>${escapeHtml(err.message)}</span></div>`;
      btn.disabled = false;
      btn.textContent = 'Masuk';
    }
  });
}

function renderRegisterDivisionPage(idDivisi) {
  const div = getEnrichedDivisions().find((d) => d.id_divisi === Number(idDivisi));
  if (!div || !div.program) {
    document.getElementById('app').innerHTML = `<div class="card card-medium"><h2>Divisi atau sie tidak ditemukan (404)</h2><a href="#program" class="btn btn-secondary btn-sm">Kembali ke Program</a></div>`;
    return;
  }
  renderProgramApplyPage(div.program.id_program, div.id_divisi);
}

function renderDocumentsPage(idPendaftaran) {
  if (!state.user) {
    setFlash('warning', 'Silakan masuk terlebih dahulu.');
    navigate('#masuk');
    return;
  }

  const reg = getEnrichedRegistrations().find((r) => r.id_pendaftaran === Number(idPendaftaran));
  const app = document.getElementById('app');

  if (!reg || (state.user.role === 'mahasiswa' && reg.id_mahasiswa !== state.user.id_mahasiswa)) {
    app.innerHTML = `
      <div class="card card-medium">
        <div class="alert alert-error"><span>Pendaftaran tidak ditemukan (404).</span></div>
        <a href="${state.user.role === 'mahasiswa' ? '#pendaftaran-saya' : '#admin'}" class="btn btn-secondary btn-sm">Kembali</a>
      </div>
    `;
    return;
  }

  const pct = Math.round((reg.uploadedRequired / reg.totalRequired) * 100);
  const canUpload = state.user.role === 'mahasiswa' && reg.id_mahasiswa === state.user.id_mahasiswa;

  app.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Dokumen persyaratan</h1>
      <p class="page-subtitle">
        ${escapeHtml(reg.program ? reg.program.nama_program : '-')} &middot;
        ${escapeHtml(reg.divisi ? reg.divisi.nama_divisi : '-')} &middot;
        ${escapeHtml(reg.mahasiswa ? reg.mahasiswa.nama_lengkap : '-')}
      </p>
    </div>

    <div id="upload-error"></div>

    <section class="card">
      <div class="progress-header">
        <span>${reg.uploadedRequired} dari ${reg.totalRequired} dokumen wajib terkumpul</span>
        <span>${pct}%</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width: ${pct}%;"></div>
      </div>
      <p class="page-subtitle">
        Unggah semua dokumen wajib agar pendaftaranmu bisa diproses. Format PDF, JPG, atau PNG, maksimal 2 MB.
      </p>
    </section>

    <section class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Dokumen</th>
              <th>Status</th>
              <th>Berkas</th>
              ${canUpload ? '<th>Unggah</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${getAllDocTypes()
              .map((docType, idx) => {
                const isRequired = reg.requiredDocs.includes(docType);
                const uploaded = reg.dokumen.find((d) => d.jenis_dokumen === docType);
                let statusBadge = '';
                if (uploaded) {
                  statusBadge = '<span class="badge badge-navy">Sudah diunggah</span>';
                } else if (isRequired) {
                  statusBadge = '<span class="badge badge-amber">Belum</span>';
                } else {
                  statusBadge = '<span class="badge badge-neutral">Opsional</span>';
                }

                const fileCell = uploaded
                  ? `<button type="button" class="doc-link-btn" data-doc-id="${uploaded.id_dokumen}">${escapeHtml(uploaded.nama_file)}</button>
                     <div style="font-size: 11.5px; color: var(--muted);">${formatDateID(uploaded.tgl_unggah)}</div>`
                  : '<span style="color: var(--muted);">-</span>';

                const uploadCell = canUpload
                  ? `<td>
                       <form class="upload-inline" data-doc-type="${escapeHtml(docType)}">
                         <input type="file" id="file-${idx}" accept=".pdf,.jpg,.jpeg,.png" required />
                         <button type="submit" class="btn btn-primary btn-sm">Unggah</button>
                       </form>
                     </td>`
                  : '';

                return `
                  <tr>
                    <td>
                      <div style="font-weight: 600;">${escapeHtml(docType)}</div>
                      ${!isRequired ? '<div style="font-size: 11.5px; color: var(--muted);">Tidak wajib</div>' : ''}
                    </td>
                    <td>${statusBadge}</td>
                    <td>${fileCell}</td>
                    ${uploadCell}
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
      <div style="margin-top: 18px;">
        <a href="${state.user.role === 'mahasiswa' ? '#pendaftaran-saya' : `#nilai/${reg.id_pendaftaran}`}" class="btn btn-secondary">
          ${state.user.role === 'mahasiswa' ? 'Lihat status pendaftaran' : 'Kembali ke penilaian'}
        </a>
      </div>
    </section>
  `;

  app.querySelectorAll('.doc-link-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const doc = reg.dokumen.find((d) => d.id_dokumen === Number(btn.dataset.docId));
      if (doc) openDocumentPreview(doc);
    });
  });

  if (canUpload) {
    app.querySelectorAll('.upload-inline').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = document.getElementById('upload-error');
        errEl.innerHTML = '';
        const input = form.querySelector('input[type="file"]');
        const submitBtn = form.querySelector('button[type="submit"]');
        const docType = form.dataset.docType;

        submitBtn.disabled = true;
        submitBtn.textContent = 'Mengunggah...';
        try {
          await DataService.uploadDokumen({
            id_pendaftaran: reg.id_pendaftaran,
            jenis_dokumen: docType,
            file: input.files[0],
            nim: reg.mahasiswa ? reg.mahasiswa.nim : state.user.username,
          });
          setFlash('success', `${docType} berhasil diunggah.`);
          renderCurrentRoute();
        } catch (err) {
          errEl.innerHTML = `<div class="alert alert-error"><span>${escapeHtml(err.message)}</span></div>`;
          submitBtn.disabled = false;
          submitBtn.textContent = 'Unggah';
        }
      });
    });
  }
}

function renderMyRegistrationsPage() {
  if (!state.user) {
    setFlash('warning', 'Silakan masuk terlebih dahulu.');
    navigate('#masuk');
    return;
  }
  if (state.user.role !== 'mahasiswa') {
    navigate('#admin');
    return;
  }

  const app = document.getElementById('app');
  const myRegs = getEnrichedRegistrations()
    .filter((r) => r.id_mahasiswa === state.user.id_mahasiswa)
    .sort((a, b) => b.id_pendaftaran - a.id_pendaftaran);

  const cardsHtml = myRegs.length
    ? myRegs
        .map((reg) => {
          const docsComplete = reg.uploadedRequired >= reg.totalRequired;
          const hasResult = Boolean(reg.hasil);
          const statusBadge = hasResult
            ? renderStatusBadge(reg.hasil.status_seleksi)
            : '<span class="badge badge-neutral">Belum diumumkan</span>';

          const noteHtml =
            hasResult && reg.hasil.catatan
              ? `<div class="note-box">
                   <strong>Catatan penguji:</strong> ${escapeHtml(reg.hasil.catatan)}
                   <span style="float: right; font-weight: 600;">Nilai: ${Number(reg.hasil.nilai_seleksi).toFixed(1)}</span>
                 </div>`
              : hasResult
              ? `<div class="note-box"><strong>Nilai seleksi:</strong> ${Number(reg.hasil.nilai_seleksi).toFixed(1)}</div>`
              : '';

          return `
            <section class="card">
              <div class="program-header">
                <div>
                  <h2 class="program-title">${escapeHtml(reg.divisi ? reg.divisi.nama_divisi : '-')}</h2>
                  <div class="program-meta">
                    ${escapeHtml(reg.program ? reg.program.nama_program : '-')} &middot;
                    ${escapeHtml(reg.program ? reg.program.jenis_rekrutmen : '-')}
                  </div>
                </div>
                ${statusBadge}
              </div>

              <div class="stepper">
                <div class="step-item done">
                  <span class="step-circle">&#10003;</span>
                  <span class="step-title">Pendaftaran</span>
                  <span class="step-meta">${formatDateID(reg.tgl_daftar)}</span>
                </div>
                <div class="step-item ${docsComplete ? 'done' : 'pending'}">
                  <span class="step-circle">${docsComplete ? '&#10003;' : '2'}</span>
                  <span class="step-title">Dokumen</span>
                  <span class="step-meta">${reg.uploadedRequired}/${reg.totalRequired} dokumen</span>
                </div>
                <div class="step-item ${hasResult ? 'done' : ''}">
                  <span class="step-circle">${hasResult ? '&#10003;' : '3'}</span>
                  <span class="step-title">Hasil seleksi</span>
                  <span class="step-meta">${hasResult ? escapeHtml(reg.hasil.status_seleksi) : 'Menunggu penilaian'}</span>
                </div>
              </div>

              ${noteHtml}

              <a href="#dokumen/${reg.id_pendaftaran}" class="btn btn-secondary btn-sm">
                ${docsComplete ? 'Lihat dokumen' : 'Lengkapi dokumen'}
              </a>
            </section>
          `;
        })
        .join('')
    : `
      <div class="card">
        <p class="page-subtitle" style="margin-bottom: 12px;">Kamu belum memiliki pendaftaran pada program mana pun.</p>
        <a href="#program" class="btn btn-primary btn-sm">Lihat program dibuka</a>
      </div>
    `;

  app.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Pendaftaran saya</h1>
      <p class="page-subtitle">Pantau berkas dan hasil seleksimu di sini, tanpa menunggu pengumuman.</p>
    </div>
    ${cardsHtml}
  `;
}

function openAdminModal(titleText, bodyHtml) {
  const modal = document.getElementById('admin-modal');
  document.getElementById('admin-modal-title').textContent = titleText;
  document.getElementById('admin-modal-body').innerHTML = bodyHtml;
  modal.classList.remove('hidden');
}

function openEditRegistrationModal(reg) {
  const isAdmin = state.user && state.user.role === 'admin';
  if (!isAdmin) return;

  const divisions = getEnrichedDivisions();
  const mhs = reg.mahasiswa || {};

  openAdminModal(
    `Edit Data Pendaftar — ${mhs.nim || ''}`,
    `
      <div id="admin-modal-error"></div>
      <form id="admin-edit-reg-form" class="form-stack">
        <div class="form-row-2">
          <div class="form-group">
            <label for="edit-reg-nama">Nama lengkap</label>
            <input type="text" id="edit-reg-nama" maxlength="100" value="${escapeHtml(mhs.nama_lengkap || '')}" required />
          </div>
          <div class="form-group">
            <label for="edit-reg-hp">No. HP</label>
            <input type="tel" id="edit-reg-hp" maxlength="15" value="${escapeHtml(mhs.no_hp || '')}" />
          </div>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label for="edit-reg-prodi">Program studi</label>
            <input type="text" id="edit-reg-prodi" maxlength="50" value="${escapeHtml(mhs.program_studi || 'Teknologi Informasi')}" required />
          </div>
          <div class="form-group">
            <label for="edit-reg-angkatan">Angkatan</label>
            <select id="edit-reg-angkatan">
              ${[2026, 2025, 2024, 2023, 2022]
                .map((yr) => `<option value="${yr}" ${Number(mhs.angkatan) === yr ? 'selected' : ''}>${yr}</option>`)
                .join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label for="edit-reg-divisi">Program &amp; Pilihan Divisi / Sie</label>
          <select id="edit-reg-divisi" required>
            ${divisions
              .map(
                (d) => `
                  <option value="${d.id_divisi}" ${d.id_divisi === reg.id_divisi ? 'selected' : ''}>
                    ${escapeHtml(d.program ? d.program.nama_program : '-')} &mdash; ${escapeHtml(d.nama_divisi)}
                  </option>
                `
              )
              .join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="edit-reg-alasan">Alasan mendaftar</label>
          <textarea id="edit-reg-alasan" rows="3" maxlength="200" required>${escapeHtml(reg.alasan_daftar || '')}</textarea>
          <span class="form-hint">Minimal 20 karakter, maksimal 200 karakter.</span>
        </div>
        <div class="modal-actions">
          <button type="submit" class="btn btn-primary" id="btn-save-edit-reg">Simpan perubahan</button>
          <button type="button" class="btn btn-secondary" data-close-admin-modal="1">Batal</button>
        </div>
      </form>
    `
  );

  document.querySelector('[data-close-admin-modal]').addEventListener('click', () => closeModal('admin-modal'));

  document.getElementById('admin-edit-reg-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('admin-modal-error');
    const btn = document.getElementById('btn-save-edit-reg');
    errEl.innerHTML = '';
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';

    try {
      await DataService.updatePendaftaranAdmin({
        id_pendaftaran: reg.id_pendaftaran,
        id_divisi: Number(document.getElementById('edit-reg-divisi').value),
        alasan_daftar: document.getElementById('edit-reg-alasan').value,
        nama_lengkap: document.getElementById('edit-reg-nama').value,
        program_studi: document.getElementById('edit-reg-prodi').value,
        angkatan: document.getElementById('edit-reg-angkatan').value,
        no_hp: document.getElementById('edit-reg-hp').value,
      });
      closeModal('admin-modal');
      setFlash('success', 'Data pendaftar berhasil diperbarui.');
      renderAdminDashboardPage();
      renderFlash();
    } catch (err) {
      errEl.innerHTML = `<div class="alert alert-error"><span>${escapeHtml(err.message)}</span></div>`;
      btn.disabled = false;
      btn.textContent = 'Simpan perubahan';
    }
  });
}

function openDeleteRegistrationModal(reg) {
  const mhsName = reg.mahasiswa ? `${reg.mahasiswa.nama_lengkap} (${reg.mahasiswa.nim})` : `#${reg.id_pendaftaran}`;
  const divName = reg.divisi ? reg.divisi.nama_divisi : '-';
  openAdminModal(
    'Hapus Data Pendaftar',
    `
      <div id="admin-modal-error"></div>
      <p class="modal-desc">
        Apakah kamu yakin ingin menghapus pendaftaran <strong>${escapeHtml(mhsName)}</strong> pada pilihan
        <strong>${escapeHtml(divName)}</strong>? Semua dokumen pendaftaran dan hasil seleksi terkait juga akan dihapus.
      </p>
      <div class="modal-actions">
        <button type="button" class="btn btn-danger" id="btn-confirm-del-reg">Ya, Hapus Pendaftaran</button>
        <button type="button" class="btn btn-secondary" data-close-admin-modal="1">Batal</button>
      </div>
    `
  );

  document.querySelector('[data-close-admin-modal]').addEventListener('click', () => closeModal('admin-modal'));
  document.getElementById('btn-confirm-del-reg').addEventListener('click', async () => {
    const btn = document.getElementById('btn-confirm-del-reg');
    const errEl = document.getElementById('admin-modal-error');
    btn.disabled = true;
    btn.textContent = 'Menghapus...';
    try {
      await DataService.deletePendaftaranAdmin(reg.id_pendaftaran);
      closeModal('admin-modal');
      setFlash('success', 'Data pendaftaran berhasil dihapus.');
      renderAdminDashboardPage();
      renderFlash();
    } catch (err) {
      errEl.innerHTML = `<div class="alert alert-error"><span>${escapeHtml(err.message)}</span></div>`;
      btn.disabled = false;
      btn.textContent = 'Ya, Hapus Pendaftaran';
    }
  });
}

function openDivisionModal(existingDiv = null) {
  const isEdit = Boolean(existingDiv);
  const programs = [...state.db.program_rekrutmen].sort((a, b) => b.id_program - a.id_program);
  const defaultProgId = existingDiv
    ? existingDiv.id_program
    : state.divisionProgramFilter !== 'all'
    ? Number(state.divisionProgramFilter)
    : (programs[0] ? programs[0].id_program : 6);

  openAdminModal(
    isEdit ? 'Edit Divisi / Sie' : 'Tambah Divisi / Sie Baru',
    `
      <div id="admin-modal-error"></div>
      <form id="admin-div-form" class="form-stack">
        <div class="form-group">
          <label for="div-program">Program Rekrutmen</label>
          <select id="div-program" required>
            ${programs
              .map(
                (p) => `
                <option value="${p.id_program}" ${p.id_program === defaultProgId ? 'selected' : ''}>
                  ${escapeHtml(p.nama_program)} (${escapeHtml(getDivisionTerm(p))})
                </option>
              `
              )
              .join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="div-nama">Nama Divisi / Sie</label>
          <input type="text" id="div-nama" maxlength="60" value="${escapeHtml(existingDiv ? existingDiv.nama_divisi : '')}" placeholder="Contoh: Sekretaris 1 atau Acara" required />
        </div>
        <div class="modal-actions">
          <button type="submit" class="btn btn-primary" id="btn-save-div">${isEdit ? 'Simpan Perubahan' : 'Tambah Divisi / Sie'}</button>
          <button type="button" class="btn btn-secondary" data-close-admin-modal="1">Batal</button>
        </div>
      </form>
    `
  );

  document.querySelector('[data-close-admin-modal]').addEventListener('click', () => closeModal('admin-modal'));
  document.getElementById('admin-div-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('admin-modal-error');
    const btn = document.getElementById('btn-save-div');
    errEl.innerHTML = '';
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';

    try {
      const payload = {
        id_program: Number(document.getElementById('div-program').value),
        nama_divisi: document.getElementById('div-nama').value,
      };
      if (isEdit) {
        await DataService.updateDivisi({ id_divisi: existingDiv.id_divisi, ...payload });
        setFlash('success', 'Divisi/Sie berhasil diperbarui.');
      } else {
        await DataService.createDivisi(payload);
        setFlash('success', 'Divisi/Sie baru berhasil ditambahkan.');
      }
      closeModal('admin-modal');
      renderAdminDashboardPage();
      renderFlash();
    } catch (err) {
      errEl.innerHTML = `<div class="alert alert-error"><span>${escapeHtml(err.message)}</span></div>`;
      btn.disabled = false;
      btn.textContent = isEdit ? 'Simpan Perubahan' : 'Tambah Divisi / Sie';
    }
  });
}

function openDeleteDivisionModal(div) {
  openAdminModal(
    'Hapus Divisi / Sie',
    `
      <div id="admin-modal-error"></div>
      <p class="modal-desc">
        Hapus pilihan <strong>${escapeHtml(div.nama_divisi)}</strong> dari program
        <strong>${escapeHtml(div.program ? div.program.nama_program : '-')}</strong>?
      </p>
      <div class="modal-actions">
        <button type="button" class="btn btn-danger" id="btn-confirm-del-div">Ya, Hapus</button>
        <button type="button" class="btn btn-secondary" data-close-admin-modal="1">Batal</button>
      </div>
    `
  );

  document.querySelector('[data-close-admin-modal]').addEventListener('click', () => closeModal('admin-modal'));
  document.getElementById('btn-confirm-del-div').addEventListener('click', async () => {
    const btn = document.getElementById('btn-confirm-del-div');
    const errEl = document.getElementById('admin-modal-error');
    btn.disabled = true;
    btn.textContent = 'Menghapus...';
    try {
      await DataService.deleteDivisi(div.id_divisi);
      closeModal('admin-modal');
      setFlash('success', 'Divisi/Sie berhasil dihapus.');
      renderAdminDashboardPage();
      renderFlash();
    } catch (err) {
      errEl.innerHTML = `<div class="alert alert-error"><span>${escapeHtml(err.message)}</span></div>`;
      btn.disabled = false;
      btn.textContent = 'Ya, Hapus';
    }
  });
}

function openEditProgramModal(prog) {
  openAdminModal(
    `Edit Program — ${prog.nama_program}`,
    `
      <div id="admin-modal-error"></div>
      <form id="admin-prog-form" class="form-stack">
        <div class="form-group">
          <label for="prog-nama">Nama Program</label>
          <input type="text" id="prog-nama" maxlength="100" value="${escapeHtml(prog.nama_program)}" required />
        </div>
        <div class="form-group">
          <label for="prog-desc">Deskripsi</label>
          <textarea id="prog-desc" rows="3" maxlength="200">${escapeHtml(prog.deskripsi || '')}</textarea>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label for="prog-buka">Tanggal Buka</label>
            <input type="date" id="prog-buka" value="${escapeHtml(String(prog.tgl_buka).slice(0, 10))}" required />
          </div>
          <div class="form-group">
            <label for="prog-tutup">Tanggal Tutup</label>
            <input type="date" id="prog-tutup" value="${escapeHtml(String(prog.tgl_tutup).slice(0, 10))}" required />
          </div>
        </div>
        <div class="modal-actions">
          <button type="submit" class="btn btn-primary" id="btn-save-prog">Simpan Program</button>
          <button type="button" class="btn btn-secondary" data-close-admin-modal="1">Batal</button>
        </div>
      </form>
    `
  );

  document.querySelector('[data-close-admin-modal]').addEventListener('click', () => closeModal('admin-modal'));
  document.getElementById('admin-prog-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('admin-modal-error');
    const btn = document.getElementById('btn-save-prog');
    errEl.innerHTML = '';
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';

    try {
      await DataService.updateProgram({
        id_program: prog.id_program,
        nama_program: document.getElementById('prog-nama').value,
        deskripsi: document.getElementById('prog-desc').value,
        tgl_buka: document.getElementById('prog-buka').value,
        tgl_tutup: document.getElementById('prog-tutup').value,
      });
      closeModal('admin-modal');
      setFlash('success', 'Data program berhasil diperbarui.');
      renderAdminDashboardPage();
      renderFlash();
    } catch (err) {
      errEl.innerHTML = `<div class="alert alert-error"><span>${escapeHtml(err.message)}</span></div>`;
      btn.disabled = false;
      btn.textContent = 'Simpan Program';
    }
  });
}

function renderAdminDashboardPage() {
  if (!state.user) {
    setFlash('warning', 'Silakan masuk terlebih dahulu.');
    navigate('#masuk');
    return;
  }
  if (state.user.role === 'mahasiswa') {
    document.getElementById('app').innerHTML = `
      <div class="card card-medium">
        <div class="alert alert-error"><span>Akses ditolak (403). Halaman ini hanya untuk admin dan penguji.</span></div>
        <a href="#program" class="btn btn-secondary btn-sm">Kembali ke Program</a>
      </div>
    `;
    return;
  }

  const app = document.getElementById('app');
  const isAdmin = state.user.role === 'admin';
  const allRegs = getEnrichedRegistrations().sort((a, b) => b.id_pendaftaran - a.id_pendaftaran);
  const divisions = getEnrichedDivisions();
  const programs = [...state.db.program_rekrutmen].sort((a, b) => b.id_program - a.id_program);

  const totalPendaftar = allRegs.length;
  const hmjtiCount = allRegs.filter((r) => r.program && r.program.id_program === 6).length;
  const volunteerCount = allRegs.filter((r) => r.program && r.program.id_program === 7).length;
  const menunggu = allRegs.filter((r) => !r.hasil || r.hasil.status_seleksi === 'Diproses').length;

  // Filter logic for Tab Pendaftar
  const progFilter = state.selectedProgramFilter;
  const divOptions =
    progFilter === 'all'
      ? divisions
      : divisions.filter((d) => String(d.id_program) === String(progFilter));

  if (
    state.selectedDivisionFilter !== 'all' &&
    !divOptions.some((d) => String(d.id_divisi) === String(state.selectedDivisionFilter))
  ) {
    state.selectedDivisionFilter = 'all';
  }

  const divFilter = state.selectedDivisionFilter;
  const statusFilter = state.selectedStatusFilter;
  const searchVal = state.searchQuery.trim().toLowerCase();

  const filteredRegs = allRegs.filter((reg) => {
    if (progFilter !== 'all' && (!reg.program || String(reg.program.id_program) !== String(progFilter))) {
      return false;
    }
    if (divFilter !== 'all' && String(reg.id_divisi) !== String(divFilter)) {
      return false;
    }
    if (statusFilter !== 'all') {
      const curStatus = reg.hasil ? reg.hasil.status_seleksi : 'Belum dinilai';
      if (curStatus !== statusFilter) return false;
    }
    if (searchVal) {
      const hay = `${reg.mahasiswa ? reg.mahasiswa.nim : ''} ${reg.mahasiswa ? reg.mahasiswa.nama_lengkap : ''} ${reg.divisi ? reg.divisi.nama_divisi : ''}`.toLowerCase();
      if (!hay.includes(searchVal)) return false;
    }
    return true;
  });

  // Tab 1: Data Pendaftar & Seleksi
  const pendaftarTabHtml = `
    <section class="card">
      <div class="section-header-row">
        <div>
          <h2 class="card-section-title">Kelola Data Pendaftar &amp; Status Seleksi</h2>
          <p class="page-subtitle">Filter berdasarkan program, divisi/sie, status, atau cari nama/NIM.</p>
        </div>
        <span class="badge badge-neutral">${filteredRegs.length} data ditampilkan</span>
      </div>

      <div class="filter-toolbar">
        <div class="filter-group">
          <label for="filter-program">Program</label>
          <select id="filter-program">
            <option value="all" ${progFilter === 'all' ? 'selected' : ''}>Semua program</option>
            ${programs
              .map(
                (p) => `
                <option value="${p.id_program}" ${String(progFilter) === String(p.id_program) ? 'selected' : ''}>
                  ${escapeHtml(p.nama_program)}
                </option>
              `
              )
              .join('')}
          </select>
        </div>
        <div class="filter-group">
          <label for="filter-divisi">Divisi / Sie</label>
          <select id="filter-divisi">
            <option value="all" ${divFilter === 'all' ? 'selected' : ''}>Semua divisi / sie</option>
            ${divOptions
              .map(
                (d) => `
                <option value="${d.id_divisi}" ${String(divFilter) === String(d.id_divisi) ? 'selected' : ''}>
                  ${escapeHtml(d.nama_divisi)} (${escapeHtml(d.program ? d.program.nama_program : '-')})
                </option>
              `
              )
              .join('')}
          </select>
        </div>
        <div class="filter-group">
          <label for="filter-status">Status Pendaftaran / Seleksi</label>
          <select id="filter-status">
            <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>Semua status</option>
            <option value="Belum dinilai" ${statusFilter === 'Belum dinilai' ? 'selected' : ''}>Belum dinilai</option>
            <option value="Diproses" ${statusFilter === 'Diproses' ? 'selected' : ''}>Diproses</option>
            <option value="Lulus" ${statusFilter === 'Lulus' ? 'selected' : ''}>Lulus</option>
            <option value="Cadangan" ${statusFilter === 'Cadangan' ? 'selected' : ''}>Cadangan</option>
            <option value="Tidak Lulus" ${statusFilter === 'Tidak Lulus' ? 'selected' : ''}>Tidak Lulus</option>
          </select>
        </div>
        <div class="filter-group">
          <label for="search-pendaftar">Cari NIM / Nama</label>
          <input type="search" id="search-pendaftar" placeholder="Ketik NIM atau nama..." value="${escapeHtml(state.searchQuery)}" />
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Mahasiswa</th>
              <th>Program &amp; Divisi / Sie</th>
              <th>Tgl Daftar</th>
              <th>Berkas</th>
              <th>Nilai</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${
              filteredRegs.length
                ? filteredRegs
                    .map((reg) => {
                      const docsOk = reg.uploadedRequired >= reg.totalRequired;
                      const term = getDivisionTerm(reg.program);
                      return `
                        <tr>
                          <td>
                            <div style="font-weight: 600;">${escapeHtml(reg.mahasiswa ? reg.mahasiswa.nama_lengkap : '-')}</div>
                            <div style="font-size: 12px; color: var(--muted);">
                              ${escapeHtml(reg.mahasiswa ? reg.mahasiswa.nim : '-')} &middot;
                              Angk. ${escapeHtml(reg.mahasiswa ? reg.mahasiswa.angkatan : '-')}
                            </div>
                          </td>
                          <td>
                            <div style="font-weight: 600;">${escapeHtml(reg.divisi ? reg.divisi.nama_divisi : '-')} <span class="badge badge-neutral">${term}</span></div>
                            <div style="font-size: 12px; color: var(--muted);">${escapeHtml(reg.program ? reg.program.nama_program : '-')}</div>
                          </td>
                          <td style="white-space: nowrap;">${formatDateID(reg.tgl_daftar)}</td>
                          <td>
                            <a href="#dokumen/${reg.id_pendaftaran}" class="badge ${docsOk ? 'badge-navy' : 'badge-amber'}" title="Lihat berkas pendaftar">
                              ${reg.uploadedRequired}/${reg.totalRequired} berkas
                            </a>
                          </td>
                          <td>${reg.hasil ? Number(reg.hasil.nilai_seleksi).toFixed(1) : '-'}</td>
                          <td>${renderStatusBadge(reg.hasil ? reg.hasil.status_seleksi : null)}</td>
                          <td>
                            <div class="table-actions">
                              <a href="#nilai/${reg.id_pendaftaran}" class="btn btn-primary btn-sm">Nilai</a>
                              ${
                                isAdmin
                                  ? `
                                    <button type="button" class="btn btn-secondary btn-sm btn-edit-reg" data-reg-id="${reg.id_pendaftaran}">Edit</button>
                                    <button type="button" class="btn btn-outline-danger btn-sm btn-del-reg" data-reg-id="${reg.id_pendaftaran}">Hapus</button>
                                  `
                                  : ''
                              }
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')
                : '<tr><td colspan="7" style="color: var(--muted);">Tidak ada data pendaftar yang sesuai dengan filter.</td></tr>'
            }
          </tbody>
        </table>
      </div>
    </section>
  `;

  // Tab 2: Kelola Divisi & Sie
  const divProgFilter = state.divisionProgramFilter;
  const filteredDivisions = divisions
    .filter((d) => divProgFilter === 'all' || String(d.id_program) === String(divProgFilter))
    .sort((a, b) => b.id_program - a.id_program || a.id_divisi - b.id_divisi);

  const divisiTabHtml = `
    <section class="card">
      <div class="section-header-row">
        <div>
          <h2 class="card-section-title">Kelola Divisi &amp; Sie</h2>
          <p class="page-subtitle">Atur pilihan divisi (HMJTI) dan sie (Volunteer) tanpa batasan kuota pendaftar.</p>
        </div>
        ${isAdmin ? '<button type="button" class="btn btn-primary btn-sm" id="btn-add-divisi">+ Tambah Divisi / Sie</button>' : ''}
      </div>

      <div class="filter-bar">
        <label for="filter-div-program">Tampilkan Program</label>
        <select id="filter-div-program">
          <option value="all" ${divProgFilter === 'all' ? 'selected' : ''}>Semua Program</option>
          ${programs
            .map(
              (p) => `
              <option value="${p.id_program}" ${String(divProgFilter) === String(p.id_program) ? 'selected' : ''}>
                ${escapeHtml(p.nama_program)}
              </option>
            `
            )
            .join('')}
        </select>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Program</th>
              <th>Kategori</th>
              <th>Nama Divisi / Sie</th>
              <th>Pendaftar</th>
              <th>Lulus</th>
              <th>Menunggu Nilai</th>
              ${isAdmin ? '<th>Aksi</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${
              filteredDivisions.length
                ? filteredDivisions
                    .map((div) => {
                      const term = getDivisionTerm(div.program);
                      return `
                        <tr>
                          <td>${escapeHtml(div.program ? div.program.nama_program : '-')}</td>
                          <td><span class="badge ${term === 'Sie' ? 'badge-open' : 'badge-navy'}">${term}</span></td>
                          <td style="font-weight: 600;">${escapeHtml(div.nama_divisi)}</td>
                          <td>${div.terisi}</td>
                          <td>${div.lulusCount}</td>
                          <td>${div.pendingCount}</td>
                          ${
                            isAdmin
                              ? `
                                <td>
                                  <div class="table-actions">
                                    <button type="button" class="btn btn-secondary btn-sm btn-edit-div" data-div-id="${div.id_divisi}">Edit</button>
                                    <button type="button" class="btn btn-outline-danger btn-sm btn-del-div" data-div-id="${div.id_divisi}">Hapus</button>
                                  </div>
                                </td>
                              `
                              : ''
                          }
                        </tr>
                      `;
                    })
                    .join('')
                : '<tr><td colspan="7" style="color: var(--muted);">Belum ada divisi atau sie.</td></tr>'
            }
          </tbody>
        </table>
      </div>
    </section>
  `;

  // Tab 3: Kelola Program
  const programTabHtml = `
    <section class="card">
      <div class="section-header-row">
        <div>
          <h2 class="card-section-title">Kelola Program Rekrutmen</h2>
          <p class="page-subtitle">Perbarui jadwal pendaftaran, deskripsi, atau status buka/tutup program.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nama Program</th>
              <th>Penyelenggara</th>
              <th>Periode</th>
              <th>Status</th>
              <th>Divisi/Sie</th>
              <th>Pendaftar</th>
              ${isAdmin ? '<th>Aksi</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${programs
              .map((prog) => {
                const open = isProgramOpen(prog);
                const penyelenggara = state.db.penyelenggara.find((pen) => pen.id_penyelenggara === prog.id_penyelenggara);
                const progDivs = divisions.filter((d) => d.id_program === prog.id_program);
                const progRegsCount = progDivs.reduce((sum, d) => sum + d.terisi, 0);
                return `
                  <tr>
                    <td>
                      <div style="font-weight: 600;">${escapeHtml(prog.nama_program)}</div>
                      <div style="font-size: 12px; color: var(--muted);">${escapeHtml(prog.jenis_rekrutmen)}</div>
                    </td>
                    <td>${escapeHtml(penyelenggara ? penyelenggara.nama_penyelenggara : '-')}</td>
                    <td style="white-space: nowrap;">${formatDateID(prog.tgl_buka)} &ndash; ${formatDateID(prog.tgl_tutup)}</td>
                    <td><span class="badge ${open ? 'badge-green' : 'badge-closed'}">${open ? 'Dibuka' : 'Ditutup'}</span></td>
                    <td>${progDivs.length} ${getDivisionTerm(prog)}</td>
                    <td>${progRegsCount}</td>
                    ${
                      isAdmin
                        ? `
                          <td>
                            <div class="table-actions">
                              <button type="button" class="btn btn-secondary btn-sm btn-edit-prog" data-prog-id="${prog.id_program}">Edit</button>
                              <button type="button" class="btn ${open ? 'btn-outline-danger' : 'btn-primary'} btn-sm btn-toggle-prog" data-prog-id="${prog.id_program}">
                                ${open ? 'Tutup' : 'Buka'}
                              </button>
                            </div>
                          </td>
                        `
                        : ''
                    }
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  app.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">Dashboard Panitia</h1>
      <p class="page-subtitle">Kelola data pendaftar, pilihan divisi &amp; sie, status pendaftaran, dan hasil seleksi.</p>
    </div>

    <div class="stat-grid">
      <div class="stat-card primary">
        <div class="stat-value">${totalPendaftar}</div>
        <div class="stat-label">Total pendaftar</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${hmjtiCount}</div>
        <div class="stat-label">Pendaftar HMJTI 2027/2028</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${volunteerCount}</div>
        <div class="stat-label">Pendaftar Volunteer UI/UX 2027</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${menunggu}</div>
        <div class="stat-label">Menunggu hasil akhir</div>
      </div>
    </div>

    <div class="tab-bar" role="tablist">
      <button type="button" class="tab-btn ${state.adminTab === 'pendaftar' ? 'active' : ''}" data-admin-tab="pendaftar">
        Data Pendaftar &amp; Seleksi
      </button>
      <button type="button" class="tab-btn ${state.adminTab === 'divisi' ? 'active' : ''}" data-admin-tab="divisi">
        Kelola Divisi &amp; Sie
      </button>
      <button type="button" class="tab-btn ${state.adminTab === 'program' ? 'active' : ''}" data-admin-tab="program">
        Kelola Program
      </button>
    </div>

    ${state.adminTab === 'pendaftar' ? pendaftarTabHtml : state.adminTab === 'divisi' ? divisiTabHtml : programTabHtml}
  `;

  // Tab switching
  app.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.adminTab = btn.dataset.adminTab;
      renderAdminDashboardPage();
    });
  });

  // Tab Pendaftar handlers
  if (state.adminTab === 'pendaftar') {
    document.getElementById('filter-program').addEventListener('change', (e) => {
      state.selectedProgramFilter = e.target.value;
      state.selectedDivisionFilter = 'all';
      renderAdminDashboardPage();
    });
    document.getElementById('filter-divisi').addEventListener('change', (e) => {
      state.selectedDivisionFilter = e.target.value;
      renderAdminDashboardPage();
    });
    document.getElementById('filter-status').addEventListener('change', (e) => {
      state.selectedStatusFilter = e.target.value;
      renderAdminDashboardPage();
    });
    const searchInput = document.getElementById('search-pendaftar');
    searchInput.addEventListener('input', (e) => {
      const pos = e.target.selectionStart;
      state.searchQuery = e.target.value;
      renderAdminDashboardPage();
      const refocused = document.getElementById('search-pendaftar');
      if (refocused) {
        refocused.focus();
        refocused.setSelectionRange(pos, pos);
      }
    });

    if (isAdmin) {
      app.querySelectorAll('.btn-edit-reg').forEach((btn) => {
        btn.addEventListener('click', () => {
          const reg = allRegs.find((r) => r.id_pendaftaran === Number(btn.dataset.regId));
          if (reg) openEditRegistrationModal(reg);
        });
      });
      app.querySelectorAll('.btn-del-reg').forEach((btn) => {
        btn.addEventListener('click', () => {
          const reg = allRegs.find((r) => r.id_pendaftaran === Number(btn.dataset.regId));
          if (reg) openDeleteRegistrationModal(reg);
        });
      });
    }
  }

  // Tab Divisi handlers
  if (state.adminTab === 'divisi') {
    document.getElementById('filter-div-program').addEventListener('change', (e) => {
      state.divisionProgramFilter = e.target.value;
      renderAdminDashboardPage();
    });
    if (isAdmin) {
      document.getElementById('btn-add-divisi').addEventListener('click', () => openDivisionModal(null));
      app.querySelectorAll('.btn-edit-div').forEach((btn) => {
        btn.addEventListener('click', () => {
          const div = divisions.find((d) => d.id_divisi === Number(btn.dataset.divId));
          if (div) openDivisionModal(div);
        });
      });
      app.querySelectorAll('.btn-del-div').forEach((btn) => {
        btn.addEventListener('click', () => {
          const div = divisions.find((d) => d.id_divisi === Number(btn.dataset.divId));
          if (div) openDeleteDivisionModal(div);
        });
      });
    }
  }

  // Tab Program handlers
  if (state.adminTab === 'program' && isAdmin) {
    app.querySelectorAll('.btn-edit-prog').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prog = programs.find((p) => p.id_program === Number(btn.dataset.progId));
        if (prog) openEditProgramModal(prog);
      });
    });
    app.querySelectorAll('.btn-toggle-prog').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const prog = programs.find((p) => p.id_program === Number(btn.dataset.progId));
        if (!prog) return;
        const open = isProgramOpen(prog);
        try {
          if (open) {
            await DataService.updateProgram({
              id_program: prog.id_program,
              nama_program: prog.nama_program,
              deskripsi: prog.deskripsi,
              tgl_buka: String(prog.tgl_buka).slice(0, 10) > offsetDateISO(-1) ? offsetDateISO(-7) : prog.tgl_buka,
              tgl_tutup: offsetDateISO(-1),
            });
            setFlash('info', `Pendaftaran "${prog.nama_program}" ditutup.`);
          } else {
            await DataService.updateProgram({
              id_program: prog.id_program,
              nama_program: prog.nama_program,
              deskripsi: prog.deskripsi,
              tgl_buka: todayISO(),
              tgl_tutup: offsetDateISO(14),
            });
            setFlash('success', `Pendaftaran "${prog.nama_program}" dibuka selama 14 hari.`);
          }
          renderAdminDashboardPage();
          renderFlash();
        } catch (err) {
          setFlash('error', err.message);
          renderFlash();
        }
      });
    });
  }
}

function renderGradingPage(idPendaftaran) {
  if (!state.user) {
    setFlash('warning', 'Silakan masuk terlebih dahulu.');
    navigate('#masuk');
    return;
  }
  if (state.user.role === 'mahasiswa') {
    document.getElementById('app').innerHTML = `
      <div class="card card-medium">
        <div class="alert alert-error"><span>Akses ditolak (403). Halaman ini hanya untuk admin dan penguji.</span></div>
        <a href="#program" class="btn btn-secondary btn-sm">Kembali ke Program</a>
      </div>
    `;
    return;
  }

  const reg = getEnrichedRegistrations().find((r) => r.id_pendaftaran === Number(idPendaftaran));
  const app = document.getElementById('app');

  if (!reg) {
    app.innerHTML = `
      <div class="card card-medium">
        <div class="alert alert-error"><span>Pendaftaran tidak ditemukan (404).</span></div>
        <a href="#admin" class="btn btn-secondary btn-sm">Kembali ke Dashboard</a>
      </div>
    `;
    return;
  }

  const curStatus = reg.hasil ? reg.hasil.status_seleksi : 'Lulus';
  const curNilai = reg.hasil ? reg.hasil.nilai_seleksi : '';
  const curCatatan = reg.hasil && reg.hasil.catatan ? reg.hasil.catatan : '';
  const term = getDivisionTerm(reg.program);
  const mhs = reg.mahasiswa || {};

  app.innerHTML = `
    <div class="breadcrumb">
      <a href="#admin">&larr; Dashboard Panitia</a>
      <span>/</span>
      <span>Penilaian &amp; Status Seleksi</span>
    </div>

    <div class="page-header">
      <h1 class="page-title">Penilaian &amp; Status Pendaftaran</h1>
      <p class="page-subtitle">
        ${escapeHtml(mhs.nama_lengkap || '-')}
        (${escapeHtml(mhs.nim || '-')}) &middot;
        ${escapeHtml(term)}: ${escapeHtml(reg.divisi ? reg.divisi.nama_divisi : '-')} &middot;
        ${escapeHtml(reg.program ? reg.program.nama_program : '-')}
      </p>
    </div>

    <div class="grid-2">
      <section class="card">
        <h2 class="card-section-title">Data Pendaftar</h2>
        <div class="detail-block">
          <div class="detail-label">Biodata Mahasiswa</div>
          <div>
            ${escapeHtml(mhs.program_studi || '-')} &middot; Angkatan ${escapeHtml(mhs.angkatan || '-')}
            ${mhs.no_hp ? ` &middot; HP: ${escapeHtml(mhs.no_hp)}` : ''}
          </div>
        </div>
        <div class="detail-block">
          <div class="detail-label">Tanggal Mendaftar</div>
          <div>${formatDateID(reg.tgl_daftar)}</div>
        </div>
        <div class="detail-block">
          <div class="detail-label">Alasan Mendaftar</div>
          <div>${escapeHtml(reg.alasan_daftar || '-')}</div>
        </div>
        <div class="detail-block" style="margin-bottom: 0;">
          <div class="detail-label">Dokumen (${reg.uploadedRequired}/${reg.totalRequired} wajib)</div>
          <div class="doc-link-list">
            ${
              reg.dokumen.length
                ? reg.dokumen
                    .map(
                      (doc) =>
                        `<button type="button" class="doc-link-btn" data-doc-id="${doc.id_dokumen}">${escapeHtml(doc.jenis_dokumen)} (${escapeHtml(doc.nama_file)})</button>`
                    )
                    .join('')
                : '<span style="color: var(--muted);">Belum ada dokumen yang diunggah.</span>'
            }
          </div>
        </div>
      </section>

      <section class="card">
        <h2 class="card-section-title">Status Pendaftaran &amp; Hasil Seleksi</h2>
        <div id="grade-error"></div>
        <form id="grade-form" class="form-stack">
          <div class="form-group">
            <label for="nilai-seleksi">Nilai seleksi (0 sampai 100)</label>
            <input type="number" id="nilai-seleksi" min="0" max="100" step="0.01" value="${escapeHtml(curNilai)}" placeholder="Masukkan nilai (misal: 85)" required />
          </div>
          <div class="form-group">
            <label for="status-seleksi">Status pendaftaran / hasil seleksi</label>
            <select id="status-seleksi">
              <option value="Diproses" ${curStatus === 'Diproses' ? 'selected' : ''}>Diproses (Berkas Terverifikasi)</option>
              <option value="Lulus" ${curStatus === 'Lulus' ? 'selected' : ''}>Lulus</option>
              <option value="Cadangan" ${curStatus === 'Cadangan' ? 'selected' : ''}>Cadangan</option>
              <option value="Tidak Lulus" ${curStatus === 'Tidak Lulus' ? 'selected' : ''}>Tidak Lulus</option>
            </select>
          </div>
          <div class="form-group">
            <label for="catatan-seleksi">Catatan</label>
            <textarea id="catatan-seleksi" rows="3" maxlength="150" placeholder="Catatan singkat hasil verifikasi/wawancara/portofolio...">${escapeHtml(curCatatan)}</textarea>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary" id="btn-save-grade">Simpan penilaian</button>
            ${
              reg.hasil
                ? '<button type="button" class="btn btn-outline-danger" id="btn-reset-grade">Reset ke Belum Dinilai</button>'
                : ''
            }
            <a href="#admin" class="btn btn-secondary">Kembali</a>
          </div>
        </form>
      </section>
    </div>
  `;

  app.querySelectorAll('.doc-link-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const doc = reg.dokumen.find((d) => d.id_dokumen === Number(btn.dataset.docId));
      if (doc) openDocumentPreview(doc);
    });
  });

  document.getElementById('grade-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('grade-error');
    const btn = document.getElementById('btn-save-grade');
    errEl.innerHTML = '';
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';

    try {
      await DataService.saveHasilSeleksi({
        id_pendaftaran: reg.id_pendaftaran,
        nilai_seleksi: document.getElementById('nilai-seleksi').value,
        status_seleksi: document.getElementById('status-seleksi').value,
        catatan: document.getElementById('catatan-seleksi').value,
      });
      setFlash('success', 'Penilaian & status seleksi berhasil disimpan.');
      navigate('#admin');
    } catch (err) {
      errEl.innerHTML = `<div class="alert alert-error"><span>${escapeHtml(err.message)}</span></div>`;
      btn.disabled = false;
      btn.textContent = 'Simpan penilaian';
    }
  });

  const resetBtn = document.getElementById('btn-reset-grade');
  if (resetBtn) {
    resetBtn.addEventListener('click', async () => {
      resetBtn.disabled = true;
      resetBtn.textContent = 'Mereset...';
      try {
        await DataService.deleteHasilSeleksi(reg.id_pendaftaran);
        setFlash('info', 'Status seleksi dikembalikan ke Belum dinilai.');
        navigate('#admin');
      } catch (err) {
        document.getElementById('grade-error').innerHTML = `<div class="alert alert-error"><span>${escapeHtml(err.message)}</span></div>`;
        resetBtn.disabled = false;
        resetBtn.textContent = 'Reset ke Belum Dinilai';
      }
    });
  }
}

// ============================================================================
// Modal Pratinjau Dokumen & Konfigurasi Supabase
// ============================================================================

function openDocumentPreview(doc) {
  const modal = document.getElementById('preview-modal');
  const title = document.getElementById('preview-modal-title');
  const body = document.getElementById('preview-modal-body');

  title.textContent = `${doc.jenis_dokumen} — ${doc.nama_file}`;
  const fileRef = DataService.getDocumentPublicUrl(doc);

  if (typeof fileRef === 'string' && fileRef.startsWith('http')) {
    const isPdf = doc.nama_file.toLowerCase().endsWith('.pdf');
    body.innerHTML = isPdf
      ? `<iframe src="${escapeHtml(fileRef)}" title="${escapeHtml(doc.nama_file)}"></iframe>
         <p style="margin-top: 10px;"><a href="${escapeHtml(fileRef)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">Buka di tab baru</a></p>`
      : `<img src="${escapeHtml(fileRef)}" alt="${escapeHtml(doc.nama_file)}" />`;
  } else if (fileRef && fileRef.dataUrl) {
    const isPdf = doc.nama_file.toLowerCase().endsWith('.pdf') || (fileRef.mimeType || '').includes('pdf');
    body.innerHTML = isPdf
      ? `<iframe src="${fileRef.dataUrl}" title="${escapeHtml(doc.nama_file)}"></iframe>`
      : `<img src="${fileRef.dataUrl}" alt="${escapeHtml(doc.nama_file)}" />`;
  } else {
    body.innerHTML = `
      <div class="alert alert-info">
        <span>Berkas simulasi tercatat pada database: <strong>${escapeHtml(doc.nama_file)}</strong> (diunggah ${formatDateID(doc.tgl_unggah)}).</span>
      </div>
      <p class="page-subtitle">Untuk data simulasi awal, hanya nama file yang dicatat di tabel <code>dokumen_pendaftaran</code>. Unggah berkas nyata melalui formulir unggah untuk melihat pratinjau penuh.</p>
    `;
  }

  modal.classList.remove('hidden');
}

function openSupabaseModal() {
  const modal = document.getElementById('supabase-modal');
  const cfg = getActiveSupabaseConfig();
  document.getElementById('sb-url').value = isRealSupabaseConfig(cfg) ? cfg.url : '';
  document.getElementById('sb-key').value = isRealSupabaseConfig(cfg) ? cfg.anonKey : '';
  const statusEl = document.getElementById('sb-test-status');
  statusEl.className = 'alert hidden';
  statusEl.textContent = '';
  modal.classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

// ============================================================================
// Router SPA
// ============================================================================

function navigate(hash) {
  if (window.location.hash === hash) {
    renderCurrentRoute();
  } else {
    window.location.hash = hash;
  }
}

function parseRoute() {
  const raw = (window.location.hash || '#program').replace(/^#\/?/, '');
  const [segment, param, param2] = raw.split('/');
  return { route: segment || 'program', param, param2 };
}

function renderCurrentRoute() {
  const { route, param, param2 } = parseRoute();
  renderNavbar(route);
  renderFlash();

  switch (route) {
    case 'program':
      if (param) {
        renderProgramDetailPage(param);
      } else {
        renderProgramPage();
      }
      break;
    case 'buat-akun':
      renderRegisterPage();
      break;
    case 'masuk':
      renderLoginPage();
      break;
    case 'daftar-program':
      renderProgramApplyPage(param, param2);
      break;
    case 'daftar':
      renderRegisterDivisionPage(param);
      break;
    case 'dokumen':
      renderDocumentsPage(param);
      break;
    case 'pendaftaran-saya':
      renderMyRegistrationsPage();
      break;
    case 'admin':
      renderAdminDashboardPage();
      break;
    case 'nilai':
      renderGradingPage(param);
      break;
    default:
      renderProgramPage();
      break;
  }
}

// ============================================================================
// Inisialisasi Aplikasi
// ============================================================================

document.addEventListener('DOMContentLoaded', async () => {
  document.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', () => closeModal(el.dataset.closeModal));
  });

  document.getElementById('btn-open-supabase-modal').addEventListener('click', openSupabaseModal);
  document.getElementById('btn-footer-supabase').addEventListener('click', openSupabaseModal);

  document.getElementById('btn-dismiss-banner').addEventListener('click', () => {
    sessionStorage.setItem(STORAGE_KEYS.bannerDismissed, '1');
    document.getElementById('mode-banner').classList.add('hidden');
  });

  document.getElementById('btn-reset-demo').addEventListener('click', () => {
    localStorage.removeItem(STORAGE_KEYS.demoDb);
    localStorage.removeItem(STORAGE_KEYS.demoFiles);
    saveSession(null);
    state.db = loadDemoDb();
    setFlash('info', 'Data simulasi lokal dikembalikan ke kondisi awal.');
    navigate('#program');
  });

  document.getElementById('supabase-config-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = document.getElementById('sb-url').value.trim().replace(/\/+$/, '');
    const anonKey = document.getElementById('sb-key').value.trim();
    const statusEl = document.getElementById('sb-test-status');
    const saveBtn = document.getElementById('btn-save-supabase');

    statusEl.className = 'alert alert-info';
    statusEl.textContent = 'Menguji koneksi ke Supabase...';
    saveBtn.disabled = true;

    try {
      if (!window.supabase || typeof window.supabase.createClient !== 'function') {
        throw new Error('Pustaka @supabase/supabase-js belum termuat.');
      }
      const testClient = window.supabase.createClient(url, anonKey);
      const { error } = await testClient.from('program_rekrutmen').select('id_program').limit(1);
      if (error) throw error;

      localStorage.setItem(
        STORAGE_KEYS.supabaseConfig,
        JSON.stringify({ url, anonKey, bucket: DEFAULT_SUPABASE_CONFIG.bucket })
      );
      saveSession(null);
      await initDatabaseClient();
      closeModal('supabase-modal');
      setFlash('success', 'Berhasil terhubung ke database Supabase.');
      navigate('#program');
    } catch (err) {
      statusEl.className = 'alert alert-error';
      statusEl.textContent = `Gagal terhubung: ${err.message}`;
    } finally {
      saveBtn.disabled = false;
    }
  });

  document.getElementById('btn-clear-supabase').addEventListener('click', async () => {
    localStorage.removeItem(STORAGE_KEYS.supabaseConfig);
    saveSession(null);
    await initDatabaseClient();
    closeModal('supabase-modal');
    setFlash('info', 'Beralih ke Mode Demo Lokal.');
    navigate('#program');
  });

  await initDatabaseClient();
  window.addEventListener('hashchange', renderCurrentRoute);
  renderCurrentRoute();
});
