import React, { useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
  ActivityIndicator,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';
import { usePosStore } from '../store/usePosStore';
import {
  requestBluetoothPermission,
  openBluetoothSettings,
  openThermalPrinterApp,
  printThermalViaRawBt,
} from '../utils/deviceIntegration';

// Mock paired devices — shown only when BT is ON
// In production, replace with react-native-ble-manager or similar
const MOCK_PAIRED_DEVICES = [
  { id: 'bt-001', name: 'Panda PRJ-58D', type: 'printer', rssi: -52, address: 'DC:0D:30:11:22:AB' },
  { id: 'bt-002', name: 'RPP02N Thermal', type: 'printer', rssi: -61, address: 'A4:C3:F0:88:12:CD' },
  { id: 'bt-003', name: 'BT-Speaker JBL', type: 'audio', rssi: -78, address: '00:1A:7D:DA:71:13' },
];

export const BluetoothSettingsScreen: React.FC = () => {
  const setScreen = usePosStore((s) => s.setScreen);
  const printerConnected = usePosStore((s) => s.printerConnected);
  const togglePrinterConnection = usePosStore((s) => s.togglePrinterConnection);

  const [btEnabled, setBtEnabled] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [permGranted, setPermGranted] = useState<boolean | null>(null);
  const [selectedDevice, setSelectedDevice] = useState<string | null>('bt-001');

  // ── Toggle Bluetooth ON/OFF ───────────────────────────────────────
  const handleToggleBluetooth = async (val: boolean) => {
    if (val) {
      const res = await requestBluetoothPermission();
      setPermGranted(res.granted);
      if (!res.granted) {
        Alert.alert('Izin Bluetooth Diperlukan', res.message, [
          { text: 'Buka Pengaturan', onPress: openBluetoothSettings },
          { text: 'Batal', style: 'cancel' },
        ]);
        return;
      }
      setBtEnabled(true);
    } else {
      setBtEnabled(false);
      setSelectedDevice(null);
      if (printerConnected) togglePrinterConnection();
    }
  };

  // ── Scan / Refresh — opens Android BT for real pairing ───────────
  const handleScan = async () => {
    if (!btEnabled) {
      Alert.alert('Bluetooth Mati', 'Aktifkan Bluetooth terlebih dahulu.');
      return;
    }
    setIsScanning(true);
    // Open real Android Bluetooth settings for pairing
    await openBluetoothSettings();
    setTimeout(() => setIsScanning(false), 1500);
  };

  // ── Select printer device ─────────────────────────────────────────
  const handleSelectDevice = (id: string, name: string) => {
    setSelectedDevice(id);
    if (!printerConnected) togglePrinterConnection();
    Alert.alert('Terhubung', `Printer "${name}" siap digunakan.`);
  };

  // ── Test print ───────────────────────────────────────────────────
  const handleTestPrint = async () => {
    if (!selectedDevice) {
      Alert.alert('Pilih Perangkat', 'Pilih printer terlebih dahulu.');
      return;
    }
    const device = MOCK_PAIRED_DEVICES.find((d) => d.id === selectedDevice);
    const testSlip =
      `================================\n` +
      `          THREE COFFEE          \n` +
      `     TEST PRINT THERMAL 58MM    \n` +
      `================================\n` +
      `Printer : ${device?.name || 'Unknown'}\n` +
      `Alamat  : ${device?.address || '-'}\n` +
      `Waktu   : ${new Date().toLocaleString('id-ID')}\n` +
      `Status  : BLUETOOTH TERHUBUNG OK\n` +
      `================================\n` +
      `  Powered by Three Coffee POS   \n` +
      `================================\n\n\n`;
    await printThermalViaRawBt(testSlip, openThermalPrinterApp);
  };

  const visibleDevices = btEnabled ? MOCK_PAIRED_DEVICES : [];

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => setScreen('PROFILE')}>
          <MaterialCommunityIcons name="arrow-left" size={22} color={COLORS.darkRoast} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>BLUETOOTH PRINTER</Text>
          <Text style={styles.headerSub}>Pengaturan perangkat cetak nirkabel</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* BT ON/OFF Card */}
        <View style={styles.card}>
          <View style={styles.btToggleRow}>
            <View style={[styles.btIconWrap, { backgroundColor: btEnabled ? '#EFF6FF' : '#F3F4F6' }]}>
              <MaterialCommunityIcons
                name={btEnabled ? 'bluetooth' : 'bluetooth-off'}
                size={32}
                color={btEnabled ? '#0284C7' : COLORS.muted}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.btToggleTitle}>Bluetooth</Text>
              <Text style={styles.btToggleSub}>
                {btEnabled ? 'Aktif — mendeteksi perangkat' : 'Nonaktif — perangkat disembunyikan'}
              </Text>
            </View>
            <Switch
              value={btEnabled}
              onValueChange={handleToggleBluetooth}
              trackColor={{ false: '#E5E7EB', true: '#BAE6FD' }}
              thumbColor={btEnabled ? '#0284C7' : '#9CA3AF'}
            />
          </View>

          {permGranted === false && (
            <View style={styles.permWarning}>
              <MaterialCommunityIcons name="alert-circle-outline" size={16} color="#D97706" />
              <Text style={styles.permWarningText}>Izin Bluetooth belum diberikan</Text>
              <TouchableOpacity onPress={openBluetoothSettings}>
                <Text style={styles.permWarningLink}>Buka Pengaturan</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Device List — only shown when BT is ON */}
        <View style={styles.card}>
          <View style={styles.deviceListHeader}>
            <Text style={styles.cardTitle}>
              {btEnabled ? 'PERANGKAT TERSEDIA' : 'BLUETOOTH NONAKTIF'}
            </Text>
            {btEnabled && (
              <TouchableOpacity
                style={[styles.scanBtn, isScanning && styles.scanBtnDisabled]}
                onPress={handleScan}
                disabled={isScanning}
              >
                {isScanning
                  ? <ActivityIndicator size="small" color="#FFFFFF" />
                  : <MaterialCommunityIcons name="refresh" size={16} color="#FFFFFF" />}
                <Text style={styles.scanBtnText}>{isScanning ? 'Mencari...' : 'Scan'}</Text>
              </TouchableOpacity>
            )}
          </View>

          {!btEnabled ? (
            <View style={styles.btOffPlaceholder}>
              <MaterialCommunityIcons name="bluetooth-off" size={40} color={COLORS.muted} />
              <Text style={styles.btOffText}>Aktifkan Bluetooth untuk melihat{'\n'}daftar perangkat yang tersedia</Text>
            </View>
          ) : (
            <>
              <Text style={styles.deviceListNote}>Perangkat terpasang (paired) di HP ini:</Text>
              {visibleDevices.map((device) => {
                const isSelected = selectedDevice === device.id;
                const isPrinter = device.type === 'printer';
                return (
                  <TouchableOpacity
                    key={device.id}
                    style={[styles.deviceRow, isSelected && styles.deviceRowSelected]}
                    onPress={() => isPrinter && handleSelectDevice(device.id, device.name)}
                    activeOpacity={isPrinter ? 0.7 : 1}
                  >
                    <View style={[styles.deviceIcon, isSelected && { backgroundColor: '#DBEAFE' }]}>
                      <MaterialCommunityIcons
                        name={isPrinter ? 'printer-pos' : 'speaker'}
                        size={22}
                        color={isSelected ? '#0284C7' : COLORS.muted}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.deviceName, isSelected && styles.deviceNameSelected]}>
                        {device.name}
                      </Text>
                      <Text style={styles.deviceMeta}>
                        {isPrinter ? 'Thermal Printer 58mm' : 'Audio'} • {device.address}
                      </Text>
                      <Text style={styles.deviceRssi}>Signal: {device.rssi} dBm</Text>
                    </View>
                    {isSelected ? (
                      <MaterialCommunityIcons name="check-circle" size={22} color="#0284C7" />
                    ) : isPrinter ? (
                      <MaterialCommunityIcons name="chevron-right" size={18} color={COLORS.muted} />
                    ) : (
                      <Text style={styles.deviceUnavail}>Bukan printer</Text>
                    )}
                  </TouchableOpacity>
                );
              })}

              <TouchableOpacity style={styles.pairNewBtn} onPress={openBluetoothSettings}>
                <MaterialCommunityIcons name="plus-circle-outline" size={18} color="#0284C7" />
                <Text style={styles.pairNewText}>Tambah / Pasangkan Perangkat Baru</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* Printer Actions — only when BT ON + device selected */}
        {btEnabled && selectedDevice && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>AKSI PRINTER</Text>
            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.actionBtn} onPress={handleTestPrint}>
                <MaterialCommunityIcons name="printer-pos" size={20} color="#FFFFFF" />
                <Text style={styles.actionBtnText}>Test Cetak 58mm</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.actionBtnSecondary} onPress={openThermalPrinterApp}>
                <MaterialCommunityIcons name="open-in-app" size={20} color="#0284C7" />
                <Text style={styles.actionBtnSecText}>Buka Driver App</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.canvasBg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 12,
    paddingTop: 48,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backBtn: { padding: 6, backgroundColor: COLORS.canvasBg, borderRadius: 10 },
  headerTitle: { fontSize: 14, fontWeight: '800', color: COLORS.darkRoast, letterSpacing: 0.5 },
  headerSub: { fontSize: 11, color: COLORS.muted, marginTop: 1 },
  scroll: { padding: 14, gap: 12, paddingBottom: 40 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardTitle: { fontSize: 11, fontWeight: '800', color: COLORS.muted, letterSpacing: 0.5, marginBottom: 12 },

  btToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  btIconWrap: { width: 56, height: 56, borderRadius: 28, justifyContent: 'center', alignItems: 'center' },
  btToggleTitle: { fontSize: 15, fontWeight: '700', color: COLORS.darkRoast },
  btToggleSub: { fontSize: 11, color: COLORS.muted, marginTop: 2 },

  permWarning: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginTop: 12, backgroundColor: '#FEF3C7', padding: 10, borderRadius: 8,
  },
  permWarningText: { flex: 1, fontSize: 11, color: '#92400E' },
  permWarningLink: { fontSize: 11, fontWeight: '700', color: '#D97706' },

  deviceListHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  deviceListNote: { fontSize: 11, color: COLORS.muted, marginBottom: 10 },

  btOffPlaceholder: { alignItems: 'center', paddingVertical: 28, gap: 10 },
  btOffText: { fontSize: 13, color: COLORS.muted, textAlign: 'center', lineHeight: 20 },

  scanBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#0284C7', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8,
  },
  scanBtnDisabled: { backgroundColor: COLORS.muted },
  scanBtnText: { fontSize: 11, fontWeight: '700', color: '#FFFFFF' },

  deviceRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 10, paddingHorizontal: 10,
    borderRadius: 10, borderWidth: 1, borderColor: '#F3F4F6',
    marginBottom: 6, backgroundColor: '#FAFAFA',
  },
  deviceRowSelected: { backgroundColor: '#EFF6FF', borderColor: '#BAE6FD' },
  deviceIcon: { width: 38, height: 38, borderRadius: 10, backgroundColor: '#F3F4F6', justifyContent: 'center', alignItems: 'center' },
  deviceName: { fontSize: 13, fontWeight: '600', color: COLORS.darkRoast },
  deviceNameSelected: { color: '#0284C7', fontWeight: '700' },
  deviceMeta: { fontSize: 10, color: COLORS.muted, marginTop: 1 },
  deviceRssi: { fontSize: 9, color: COLORS.muted, marginTop: 1 },
  deviceUnavail: { fontSize: 10, color: COLORS.muted, fontStyle: 'italic' },

  pairNewBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 4, marginTop: 4 },
  pairNewText: { fontSize: 12, fontWeight: '600', color: '#0284C7' },

  actionRow: { flexDirection: 'row', gap: 10 },
  actionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, backgroundColor: COLORS.caramel, paddingVertical: 12, borderRadius: 10,
  },
  actionBtnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  actionBtnSecondary: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BAE6FD',
    paddingVertical: 12, borderRadius: 10,
  },
  actionBtnSecText: { fontSize: 12, fontWeight: '700', color: '#0284C7' },
});
