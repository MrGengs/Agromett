# Agromett

Agromett adalah sistem monitoring cuaca berbasis IoT untuk pertanian berkelanjutan yang memberikan data real-time dan prediksi produktivitas untuk membantu petani membuat keputusan yang lebih baik.

## 📋 Tentang Aplikasi

Agromett adalah solusi Smart Farming yang menggabungkan teknologi sensor cuaca dengan analisis data untuk memberikan informasi cuaca real-time dan prediksi produktivitas tanaman. Aplikasi ini dirancang untuk membantu petani mengoptimalkan hasil panen dan mengurangi risiko kerugian akibat cuaca.

### Fitur Utama

- **Monitoring Cuaca Real-time**: Data cuaca langsung dari stasiun cuaca IoT
- **Dashboard Interaktif**: Visualisasi data cuaca yang mudah dipahami
- **Device Monitoring**: Monitoring status dan lokasi perangkat sensor
- **Prediksi Produktivitas**: Prediksi hasil panen berdasarkan data cuaca
- **Riwayat Data**: Akses data historis untuk analisis tren
- **Inventori & Rekomendasi AI**: Manajemen inventori dengan rekomendasi berbasis AI
- **AI Chat Assistant**: Asisten AI untuk pertanyaan dan rekomendasi

### Parameter yang Dimonitor

Aplikasi ini memantau berbagai parameter cuaca penting:

- **Temperature** - Suhu udara
- **Humidity** - Kelembaban udara
- **Rainfall** - Curah hujan
- **Wind Speed** - Kecepatan angin
- **Wind Direction** - Arah angin
- **Solar Radiation** - Radiasi matahari
- **Soil Moisture** - Kelembaban tanah
- **Air Pressure** - Tekanan udara

## 🚀 Cara Menggunakan

### 1. Akses Aplikasi

- Buka file `index.html` di browser untuk melihat halaman utama
- Atau deploy ke Firebase Hosting untuk akses online

### 2. Registrasi & Login

- Klik tombol **Login** di halaman utama
- Pilih metode login:
  - **Email & Password**: Daftar dengan email dan password baru
  - **Google Sign-In**: Login menggunakan akun Google

### 3. Dashboard (Home)

Setelah login, Anda akan diarahkan ke halaman Dashboard yang menampilkan:

- **Data Cuaca Real-time**: Suhu, kelembaban, curah hujan, dll
- **Status Stasiun Cuaca**: Indikator status perangkat
- **Grafik Tren**: Visualisasi data cuaca dalam bentuk grafik
- **Quick Stats**: Statistik cuaca penting

**Cara Menggunakan Dashboard:**
- Lihat data cuaca real-time di bagian atas
- Scroll untuk melihat grafik dan statistik detail
- Klik tab **History** untuk melihat riwayat data

### 4. Device Monitoring

- Akses melalui menu **Device** di navigasi bawah
- Lihat daftar semua perangkat sensor
- Monitor status, lokasi, dan data dari setiap perangkat
- Peta interaktif menampilkan lokasi perangkat

**Fitur Device:**
- Status perangkat (Online/Offline)
- Lokasi GPS perangkat
- Data sensor terbaru
- Statistik perangkat

### 5. Prediksi Produktivitas

- Akses melalui menu **Prediksi**
- Lihat prediksi produktivitas untuk setiap lahan pertanian
- Prediksi berdasarkan:
  - Data cuaca historis
  - Kondisi cuaca saat ini
  - Analisis AI

**Cara Menggunakan Prediksi:**
- Pilih lahan pertanian dari daftar
- Lihat prediksi produktivitas
- Lihat detail rekomendasi untuk meningkatkan hasil

### 6. Riwayat Data

- Akses melalui tab **History** di halaman Home
- Lihat data historis cuaca
- Filter berdasarkan tanggal dan parameter
- Export data untuk analisis lebih lanjut

### 7. Inventori

- Akses melalui menu **Inventori**
- Kelola inventori pertanian (benih, pupuk, pestisida, dll)
- Dapatkan rekomendasi AI untuk penggunaan inventori
- Input data inventori secara manual

### 8. AI Chat Assistant

- Klik tombol AI mengambang di pojok kanan bawah
- Atau akses melalui `ai-chat.html`
- Tanyakan tentang:
  - Rekomendasi pertanian berdasarkan cuaca
  - Tips perawatan tanaman
  - Interpretasi data cuaca

### 9. Settings

- Akses melalui menu **Settings**
- Kelola pengaturan aplikasi
- Konfigurasi notifikasi
- Pengaturan akun

## 🛠️ Teknologi yang Digunakan

- **Frontend**: HTML5, CSS3, JavaScript (Vanilla)
- **Backend**: Firebase
  - Firebase Authentication (Email/Password & Google)
  - Cloud Firestore (Database)
  - Realtime Database (Real-time updates)
  - Firebase Hosting
- **Libraries**:
  - Leaflet.js (untuk peta interaktif)
  - Chart.js (untuk grafik)
  - Font Awesome (ikon)
  - Tailwind CSS (styling)

## 📁 Struktur File

```
Agromett/
├── index.html              # Halaman utama/landing page
├── auth.html               # Halaman login & registrasi
├── home.html               # Dashboard monitoring
├── device.html             # Monitoring perangkat
├── prediksi.html           # Prediksi produktivitas
├── riwayat.html            # Riwayat data
├── inventori.html          # Manajemen inventori
├── settings.html           # Pengaturan
├── ai-chat.html            # AI Chat Assistant
├── script.js               # Logika utama aplikasi
├── firebase-auth.js        # Konfigurasi Firebase & Auth
├── ai-chat.js              # Logika AI chat
├── style.css               # Styling utama
├── index.css               # Styling halaman utama
└── firebase.json           # Konfigurasi Firebase Hosting
```

## 🔧 Setup & Deployment

### Setup Lokal

1. Clone atau download repository
2. **Setup API Keys (PENTING!)**:
   - Copy file `config.example.js` menjadi `config.js`
   - Buka `config.js` dan isi dengan API keys Anda:
     - **GEMINI_API_KEY**: Dapatkan dari [Google AI Studio](https://makersuite.google.com/app/apikey)
     - **OPENWEATHER_API_KEY**: Dapatkan dari [OpenWeatherMap](https://openweathermap.org/api)
     - **FIREBASE**: Salin konfigurasi dari Firebase Console
   - **PENTING**: File `config.js` sudah diabaikan Git dan tidak akan ter-commit ke GitHub
3. Buka file `index.html` di browser
4. Untuk fitur lengkap, setup Firebase:
   - Buat project di [Firebase Console](https://console.firebase.google.com)
   - Update konfigurasi Firebase di `config.js`
   - Enable Authentication (Email/Password & Google)
   - Buat Firestore Database
   - Setup Realtime Database

### Deploy ke Firebase Hosting

1. Install Firebase CLI:
   ```bash
   npm install -g firebase-tools
   ```

2. Login ke Firebase:
   ```bash
   firebase login
   ```

3. Deploy:
   ```bash
   firebase deploy
   ```

## 📱 Fitur Mobile

Aplikasi ini responsive dan dapat digunakan di:
- Desktop (browser)
- Tablet
- Smartphone (mobile web app)

## 🔐 Keamanan

- Semua halaman dilindungi dengan authentication guard
- Data pengguna disimpan dengan aman di Firebase
- Firestore Security Rules mengatur akses data

## 📞 Kontak & Support

Untuk pertanyaan atau dukungan, hubungi tim pengembang.

## 👥 Tim Pengembang

- **Sugeng Margono** - Software
- **Maheswara Rizal Hafidz** - IoT

## 📄 Lisensi

© 2025 Agromett. All rights reserved.

---

**Catatan**: Pastikan konfigurasi Firebase sudah benar sebelum menggunakan aplikasi. Beberapa fitur memerlukan koneksi internet dan autentikasi pengguna. Untuk monitoring real-time, pastikan perangkat IoT terhubung dan mengirim data ke Firebase.
