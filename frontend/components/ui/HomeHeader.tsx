import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import BarMeter from './BarMeter';

interface HomeHeaderProps {
  walletBalance: number;
  walletReserved: number;
  hasHouses: boolean;
  exportingAll: boolean;
  onExportAll: () => void;
  dbIntegrity: boolean;
  paddingTop: number;
  colors: any;
}

export default function HomeHeader({
  walletBalance,
  walletReserved,
  hasHouses,
  exportingAll,
  onExportAll,
  dbIntegrity,
  paddingTop,
  colors,
}: HomeHeaderProps) {
  const { t } = useTranslation();

  return (
    <View style={[styles.header, { paddingTop }]}>
      <View style={styles.headerLeft}>
        <Text style={[styles.appTitle, { color: colors.text.primary }]}>
          {t('gn.app_name')}
        </Text>
        {hasHouses && (
          <TouchableOpacity
            testID="master-report-btn"
            onPress={onExportAll}
            disabled={exportingAll}
            style={styles.masterReportBtn}
          >
            {exportingAll
              ? <ActivityIndicator size="small" color={colors.text.tertiary} />
              : <Text style={styles.masterReportText}>{t('gn.master_report')}</Text>
            }
          </TouchableOpacity>
        )}
        {!dbIntegrity && (
          <Text style={[styles.integrityWarning, { color: colors.status.warning }]}>
            {t('dp.integrity_warning')}
          </Text>
        )}
      </View>
      <View style={styles.headerRight}>
        <BarMeter balance={walletBalance} reserved={walletReserved} compact />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingVertical: 12,
    minHeight: 56,
    gap: 8,
  },
  headerLeft: { flex: 2 },
  headerRight: { flex: 1, alignItems: 'flex-end' },
  masterReportBtn: { marginTop: 2 },
  masterReportText: {
    fontSize: 10,
    color: '#888',
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  appTitle: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5 },
  integrityWarning: { fontSize: 11, marginTop: 2 },
});
