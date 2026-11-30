/**
 * sheetsSync.ts
 * Integrasi Rekapitulasi Transaksi ke Google Sheets (menggunakan Akun Google perangkat),
 * export file (.CSV) lengkap untuk dikirim via WhatsApp sebagai dokumen file,
 * serta download/simpan file ke folder memori HP.
 */

import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as IntentLauncher from 'expo-intent-launcher';
import { Alert, Platform } from 'react-native';
import { Order, ShiftData } from '../types';

// ─── CSV Helper ───────────────────────────────────────────────────────────────

function escapeCsv(val: string | number | undefined | null): string {
  if (val === undefined || val === null) return '""';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes(';')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsvRow(cols: (string | number | undefined | null)[]): string {
  return cols.map(escapeCsv).join(',');
}

// ─── Data Builders ─────────────────────────────────────────────────────────────

/** Konversi satu Order ke row detail */
export function orderToRow(order: Order): (string | number)[] {
  const itemsDetail = order.items
    .map((i) => {
      const mods: string[] = [];
      if (i.modifier.temperature) mods.push(i.modifier.temperature === 'ICED' ? 'Ice' : 'Hot');
      if (i.modifier.strength && i.modifier.strength !== 'NORMAL') mods.push(i.modifier.strength);
      if (i.modifier.sweetness) mods.push(`Gula ${i.modifier.sweetness}`);
      if (i.modifier.notes) mods.push(`"${i.modifier.notes}"`);
      const modStr = mods.length > 0 ? ` (${mods.join(', ')})` : '';
      return `${i.quantity}x ${i.product.name}${modStr} [Rp ${i.subtotal.toLocaleString('id-ID')}]`;
    })
    .join(' | ');

  const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const paymentMethodLabel =
    order.payment.method === 'CASH'
      ? 'Tunai (Cash)'
      : order.payment.method === 'QRIS_PHYSICAL'
      ? 'QRIS'
      : 'Transfer Bank';

  return [
    order.timestamp,
    order.orderNumber,
    order.cashierName,
    order.tableNumber,
    order.orderType === 'DINE_IN' ? 'Dine In (Meja)' : 'Take Away',
    totalQty,
    order.total,
    paymentMethodLabel,
    itemsDetail,
  ];
}

/** CSV Khusus Transaksi Tabel (Format Spreadsheet Standar) */
export function buildTransactionsCsv(orders: Order[]): string {
  const header = buildCsvRow([
    'Waktu',
    'No Transaksi',
    'Kasir',
    'No Meja',
    'Tipe Pesanan',
    'Jumlah Cup',
    'Total Bayar (Rp)',
    'Metode Pembayaran',
    'Detail Item & Kustomisasi',
  ]);
  const rows = orders.map((o) => buildCsvRow(orderToRow(o)));
  return [header, ...rows].join('\r\n');
}

/** CSV Rekapitulasi Lengkap: Ringkasan Shift + Kas + Seluruh Transaksi */
export function buildShiftSummaryCsv(shift: ShiftData, orders: Order[]): string {
  const now = new Date().toLocaleString('id-ID');
  const totalOmset = shift.cashSales + shift.qrisSales + shift.bankTransferSales;
  const totalCashOut = shift.cashMovements
    .filter((m) => m.type === 'CASH_OUT')
    .reduce((s, m) => s + m.amount, 0);
  const totalCashInExtra = shift.cashMovements
    .filter((m) => m.type === 'CASH_IN')
    .reduce((s, m) => s + m.amount, 0);
  const expectedCash = shift.openingCashFloat + shift.cashSales + totalCashInExtra - totalCashOut;

  const lines: string[] = [
    '=== REKAPITULASI PENJUALAN & KAS - THREE COFFEE ===',
    '',
    buildCsvRow(['Shift ID', shift.shiftId]),
    buildCsvRow(['Kasir', shift.cashierName]),
    buildCsvRow(['Waktu Buka Shift', shift.openedAt]),
    buildCsvRow(['Waktu Cetak/Ekspor', now]),
    '',
    '--- RINGKASAN PENJUALAN & OMSET ---',
    buildCsvRow(['Total Omset (Rp)', totalOmset]),
    buildCsvRow(['Penjualan Tunai / Cash (Rp)', shift.cashSales]),
    buildCsvRow(['Penjualan QRIS (Rp)', shift.qrisSales]),
    buildCsvRow(['Penjualan Transfer Bank (Rp)', shift.bankTransferSales]),
    buildCsvRow(['Total Transaksi (Struk)', shift.totalTransactions]),
    buildCsvRow(['Total Cup Terjual', shift.totalItemsSold]),
    '',
    '--- ARUS KAS LACI ---',
    buildCsvRow(['Modal Awal Kas (Rp)', shift.openingCashFloat]),
    buildCsvRow(['Pemasukan Kas Tambahan (Rp)', totalCashInExtra]),
    buildCsvRow(['Pengeluaran Operasional / Kas Keluar (Rp)', totalCashOut]),
    buildCsvRow(['Estimasi Kas Seharusnya di Laci (Rp)', expectedCash]),
    '',
    '--- RINCIAN PENGELUARAN & MUTASI KAS ---',
    buildCsvRow(['Waktu', 'Jenis Mutasi', 'Kategori', 'Nominal (Rp)', 'Keterangan']),
    ...(shift.cashMovements.length > 0
      ? shift.cashMovements.map((m) =>
          buildCsvRow([
            m.timestamp,
            m.type === 'CASH_OUT' ? 'Kas Keluar' : 'Kas Masuk',
            m.category,
            m.amount,
            m.note,
          ])
        )
      : [buildCsvRow(['-', 'Tidak ada mutasi kas', '-', 0, '-'])]),
    '',
    '--- DAFTAR LENGKAP SEMUA TRANSAKSI PELANGGAN ---',
    buildCsvRow([
      'Waktu',
      'No Transaksi',
      'Kasir',
      'No Meja',
      'Tipe Pesanan',
      'Jumlah Cup',
      'Total Bayar (Rp)',
      'Metode Pembayaran',
      'Detail Item & Kustomisasi',
    ]),
    ...orders.map((o) => buildCsvRow(orderToRow(o))),
  ];

  return lines.join('\r\n');
}

// ─── File Generator ──────────────────────────────────────────────────────────

/** Buat dan simpan file CSV di penyimpanan lokal aplikasi */
export async function createRekapCsvFile(
  shift: ShiftData,
  orders: Order[],
  mode: 'full' | 'transactions' = 'full'
): Promise<{ fileUri: string; fileName: string }> {
  const csvContent =
    mode === 'full' ? buildShiftSummaryCsv(shift, orders) : buildTransactionsCsv(orders);

  const cleanDate = new Date()
    .toLocaleDateString('id-ID', { year: 'numeric', month: '2-digit', day: '2-digit' })
    .replace(/[^0-9]/g, '-');
  const fileName = `Rekap_ThreeCoffee_${shift.shiftId}_${cleanDate}.csv`;

  // Simpan di folder permanen ThreeCoffeePOS/rekap/
  const appFolder = (FileSystem.documentDirectory || '') + 'ThreeCoffeePOS/rekap/';
  try {
    const dirInfo = await FileSystem.getInfoAsync(appFolder);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(appFolder, { intermediates: true });
    }
  } catch {}

  const permanentUri = appFolder + fileName;
  await FileSystem.writeAsStringAsync(permanentUri, csvContent, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  // Salin juga ke cacheDirectory agar mudah dibagikan oleh Sharing intent
  const cacheUri = (FileSystem.cacheDirectory || '') + fileName;
  try {
    await FileSystem.writeAsStringAsync(cacheUri, csvContent, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    return { fileUri: cacheUri, fileName };
  } catch {
    return { fileUri: permanentUri, fileName };
  }
}

// ─── Fitur Sinkron / Buka di Google Sheets Akun HP ─────────────────────────────

/**
 * Hubungkan langsung ke aplikasi Google Sheets dengan akun Google yang sedang aktif di HP.
 * Membuka file spreadsheet CSV menggunakan native Android intent.
 */
export async function openDirectlyInGoogleSheets(
  shift: ShiftData,
  orders: Order[]
): Promise<void> {
  try {
    const { fileUri, fileName } = await createRekapCsvFile(shift, orders, 'full');

    if (Platform.OS === 'android') {
      try {
        const contentUri = await FileSystem.getContentUriAsync(fileUri);
        // Jalankan intent VIEW untuk membuka file di Google Sheets
        await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
          data: contentUri,
          type: 'text/csv',
          flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
        });
        return;
      } catch {
        // Fallback jika intent langsung memerlukan app chooser
      }
    }

    // Fallback: Gunakan sistem Sharing untuk memilih Google Sheets / Google Drive
    await Sharing.shareAsync(fileUri, {
      mimeType: 'text/csv',
      dialogTitle: 'Buka dengan Google Sheets (Akun HP)',
      UTI: 'public.comma-separated-values-text',
    });
  } catch (err: any) {
    Alert.alert('Gagal Membuka Google Sheets', err?.message || 'Pastikan aplikasi Google Sheets terpasang di HP.');
  }
}

// ─── Kirim File Dokumen via WhatsApp ──────────────────────────────────────────

/**
 * Kirim file dokumen rekapitulasi (.CSV) langsung via WhatsApp agar semua data tampil utuh
 */
export async function sendRekapFileViaWhatsApp(
  shift: ShiftData,
  orders: Order[]
): Promise<void> {
  try {
    const { fileUri, fileName } = await createRekapCsvFile(shift, orders, 'full');
    const isAvail = await Sharing.isAvailableAsync();

    if (!isAvail) {
      Alert.alert(
        'File Tersimpan',
        `File rekapitulasi disimpan di:\n${fileUri}\n\nSilakan lampirkan file ini di WhatsApp.`
      );
      return;
    }

    await Sharing.shareAsync(fileUri, {
      mimeType: 'text/csv',
      dialogTitle: `Kirim Dokumen Rekap (${fileName}) ke WhatsApp`,
      UTI: 'public.comma-separated-values-text',
    });
  } catch (err: any) {
    Alert.alert('Gagal Mengirim File', err?.message || 'Terjadi kesalahan saat membagikan file ke WhatsApp.');
  }
}

// ─── Download / Simpan File ke Penyimpanan HP ──────────────────────────────────

/**
 * Download dan simpan file rekapitulasi ke memori HP
 */
export async function downloadRekapFile(
  shift: ShiftData,
  orders: Order[]
): Promise<void> {
  try {
    const { fileUri, fileName } = await createRekapCsvFile(shift, orders, 'full');

    // Tampilkan opsi simpan / unduh melalui File manager sistem
    await Sharing.shareAsync(fileUri, {
      mimeType: 'text/csv',
      dialogTitle: `Unduh / Simpan ${fileName}`,
      UTI: 'public.comma-separated-values-text',
    });
  } catch (err: any) {
    Alert.alert('Gagal Menyimpan File', err?.message || 'Gagal menyimpan file ke perangkat.');
  }
}

// ─── Prompt Menu Utama Sinkron / Export Rekap ─────────────────────────────────

/**
 * Menu dialog interaktif untuk Owner memilih aksi rekapitulasi
 */
export async function promptAndSync(shift: ShiftData, orders: Order[]): Promise<void> {
  return new Promise((resolve) => {
    Alert.alert(
      '📊 Rekapitulasi & Google Sheets',
      'Pilih metode untuk mengelola atau membagikan file data rekapitulasi:',
      [
        {
          text: '📈 Buka di Google Sheets (Akun HP)',
          onPress: () => openDirectlyInGoogleSheets(shift, orders).then(resolve),
        },
        {
          text: '💬 Kirim File (.CSV) ke WhatsApp',
          onPress: () => sendRekapFileViaWhatsApp(shift, orders).then(resolve),
        },
        {
          text: '📥 Unduh / Simpan File ke HP',
          onPress: () => downloadRekapFile(shift, orders).then(resolve),
        },
        {
          text: 'Batal',
          style: 'cancel',
          onPress: () => resolve(),
        },
      ]
    );
  });
}
