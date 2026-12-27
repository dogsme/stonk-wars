# Deep audit platform, 27 Dec 2026

Cair Rp0. Ini audit produk, bukan uang.

## Benchmark

Aave, Morpho, Uniswap, Coinbase, Robinhood terasa besar bukan karena gradient atau animasi. Kesannya datang dari token yang konsisten, angka tabular yang tidak bergeser, state lengkap, receipt jelas, dan trust signal yang bisa diverifikasi. Robinhood untuk portfolio dan saham, Morpho untuk tabel market padat, Uniswap untuk review sebelum transaksi, Coinbase untuk receipt dan empty state, Aave untuk metrik yang diterjemahkan jadi akibat buat user.

## Gap terbesar yang ditemukan

1. Tidak ada error boundary. Satu error render menjatuhkan seluruh halaman jadi putih.
2. Route tidak dikenal diam-diam jatuh ke landing. User yang salah ketik alamat tidak tahu.
3. Tidak ada halaman status. Kontrak, versi, sumber harga, status audit tersebar atau tidak ada.
4. Bundle satu file 322 kB. Markets dan Docs ikut dimuat walau user cuma buka landing.
5. Judul tab tidak berubah per halaman.
6. Tidak ada noscript, manifest, robots. Link yang dibagikan dan crawler dapat perlakuan seadanya.
7. Token spacing belum ada. State disabled dan error ada tapi tidak konsisten.

Yang sudah benar sebelum audit ini: copy bersih dari em dash dan kata AI, label stale dengan timestamp, tabel sortable dengan aria-sort, fokus keyboard terlihat, tombol minimal 44px, small print paper dan testnet, NAV tape jalan dan berhenti saat hover atau reduced motion.

## Yang dibangun

- Error boundary dengan tombol Reload dan Open markets. Balances paper dan wallet tidak terpengaruh, itu ditulis di halamannya.
- Halaman Page not found untuk route tidak dikenal, dengan jalan ke Markets dan Home.
- Docs tab Status: network dan chain id, kontrak markets v3 dan league dengan link explorer, sumber harga dan aturan stale 7 hari, status audit ditulis jujur belum ada audit eksternal, season 30 hari.
- Code splitting: DeFi dan Docs lazy. Bundle utama turun dari 322 kB ke 272 kB, DeFi 36 kB dan Docs 20 kB dimuat saat dibutuhkan.
- Judul tab per halaman: Markets, Portfolio, League, Docs, dan ticker di asset view.
- Noscript, web manifest, robots.txt.
- Token spacing 4 sampai 48, state disabled dan error konsisten, input mobile 16px supaya iOS tidak auto-zoom, angka tabel tabular.

## Backlog, tidak dipalsukan

- Audit eksternal kontrak. Belum ada, ditulis apa adanya di Status. Wajib sebelum mainnet.
- Legal review mainnet, termasuk eligibility tokenized stocks per negara. Belum dilakukan.
- Backend feedback. Form docs masih copy dan download, belum bisa kirim.
- Chart history per saham. Data history per token belum ada di snapshot, jadi tidak digambar karangan.
- Prerender per route untuk meta crawler. SPA hash routing membatasi ini.
- Bottom navigation mobile dan trade review panel penuh ala Uniswap. Dampak tinggi, usaha sedang, berikutnya.
- Receipt persisten per transaksi paper. Sekarang pesan status saja.

## Bukti

Forge test 28/28 sebelum dan sesudah, kontrak tidak diubah. Build bersih. Live dan commit dicatat di laporan chat.
