import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import AppText from '../AppText/AppText';
import { colors } from '../../utils/Colors';
import axiosClient from '../../api/AxiosClient';

type CustomerType = 'Primary' | 'Secondary';
type Period = 'YTD' | 'MTD';

type CustomerItem = {
  id: string;
  name: string;
  subtitle: string;
  reportingBy: string;
  value: number;
  quantity?: number;
  orders?: number;
};

const rankColors = [
  { background: '#F9C34E', text: colors.white },
  { background: '#CDC9BF', text: colors.white },
  { background: '#F1A88B', text: colors.white },
  { background: '#D6D9EA', text: '#40538B' },
  { background: '#D6D9EA', text: '#40538B' },
];

const formatAmount = (amount: number) => {
  const value = Number(amount || 0);
  if (value >= 10000000) return `${(value / 10000000).toFixed(2).replace(/\.?0+$/, '')}Cr`;
  if (value >= 100000) return `${(value / 100000).toFixed(2).replace(/\.?0+$/, '')}L`;
  if (value >= 1000) return `${(value / 1000).toFixed(2).replace(/\.?0+$/, '')}K`;
  return Math.round(value).toLocaleString('en-IN');
};

// Top 5 customers assigned to the logged-in user / team: primary = distributors (SAP sales), secondary = retailers etc. (orders)
const TopCustomers = () => {
  const [type, setType] = useState<CustomerType>('Primary');
  const [period, setPeriod] = useState<Period>('YTD');
  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const fetchCustomers = useCallback(async () => {
    try {
      setLoading(true);
      setError(false);
      const response = await axiosClient.get('api/dashboard/top-customers', {
        params: { type: type.toLowerCase(), period },
      });
      const rows = response.data?.data?.rows;
      setCustomers(
        (Array.isArray(rows) ? rows : []).slice(0, 5).map((row: Record<string, unknown>, index: number) => ({
          id: String(row.id ?? index),
          name: String(row.name ?? '—'),
          subtitle: String(row.subtitle ?? ''),
          reportingBy: String(row.reporting_by ?? ''),
          value: Number(row.value || 0),
          quantity: row.quantity !== undefined ? Number(row.quantity || 0) : undefined,
          orders: row.orders !== undefined ? Number(row.orders || 0) : undefined,
        })),
      );
    } catch (fetchError) {
      console.log('Failed to fetch top customers:', fetchError);
      setCustomers([]);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [period, type]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const highestValue = Math.max(0, ...customers.map(item => item.value));

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <AppText size={20} color="#171719" family="InterBold">Top 5 Customers</AppText>
        <View style={styles.periodToggle}>
          {(['YTD', 'MTD'] as const).map(option => {
            const active = option === period;
            return (
              <Pressable key={option} onPress={() => setPeriod(option)} style={[styles.periodOption, active && styles.periodActive]} hitSlop={4}>
                <AppText size={12} color={active ? colors.white : '#89899F'} family="InterBold">{option}</AppText>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.panel}>
        <View style={styles.tabs}>
          {(['Primary', 'Secondary'] as const).map(option => {
            const active = option === type;
            return (
              <Pressable key={option} onPress={() => setType(option)} style={[styles.tab, active && styles.tabActive]}>
                <AppText size={14} color={active ? colors.white : '#89899F'} family="InterBold" numLines={1}>{option}</AppText>
              </Pressable>
            );
          })}
        </View>

        {loading ? (
          <View style={styles.feedback}>
            <ActivityIndicator color={colors.blue} />
            <AppText size={13} color="#89899F" family="InterMedium">Loading customers…</AppText>
          </View>
        ) : error ? (
          <View style={styles.feedback}>
            <AppText size={13} color="#89899F" family="InterMedium">Unable to load customers</AppText>
            <Pressable onPress={fetchCustomers} hitSlop={8}>
              <AppText size={13} color={colors.blue} family="InterSemiBold">Retry</AppText>
            </Pressable>
          </View>
        ) : customers.length === 0 ? (
          <View style={styles.feedback}>
            <AppText size={13} color="#89899F" family="InterMedium">
              No {type.toLowerCase()} customer sales for {period}
            </AppText>
          </View>
        ) : (
          <View style={styles.list}>
            {customers.map((item, index) => {
              const progress = highestValue ? (item.value / highestValue) * 100 : 0;
              const countLabel = item.quantity !== undefined
                ? `Qty ${formatAmount(item.quantity)}`
                : `${item.orders ?? 0} ${item.orders === 1 ? 'order' : 'orders'}`;

              return (
                <View key={`${type}-${period}-${item.id}`} style={[styles.row, index > 0 && styles.rowBorder]}>
                  <View style={[styles.rank, { backgroundColor: rankColors[index].background }]}>
                    <AppText size={17} color={rankColors[index].text} family="InterBold">{index + 1}</AppText>
                  </View>

                  <View style={styles.content}>
                    <View style={styles.topRow}>
                      <AppText size={15} color="#171719" family="InterBold" numLines={1} style={styles.name}>
                        {item.name}
                      </AppText>
                      <AppText size={15} color="#159F69" family="InterBold">₹{formatAmount(item.value)}</AppText>
                    </View>

                    <View style={styles.metaRow}>
                      <AppText size={11} color="#9A9A9D" family="InterMedium" numLines={1} style={styles.name}>
                        {item.subtitle}
                      </AppText>
                      <AppText size={11} color="#9A9A9D" family="InterMedium">{countLabel}</AppText>
                    </View>

                    <View style={styles.track}>
                      <View style={[styles.fill, { width: `${progress}%` }]} />
                    </View>

                    <AppText size={12} color="#89899F" family="InterMedium" numLines={1} style={styles.reportingBy}>
                      Reporting By:{' '}
                      <AppText size={12} color={colors.blue} family="InterSemiBold">{item.reportingBy || '—'}</AppText>
                    </AppText>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  section: { marginTop: 26, paddingHorizontal: 20 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  periodToggle: { flexDirection: 'row', padding: 3, borderRadius: 18, backgroundColor: '#EEEEF8' },
  periodOption: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 15 },
  periodActive: { backgroundColor: '#41599F' },
  tabs: { height: 46, padding: 5, flexDirection: 'row', borderRadius: 24, backgroundColor: '#EEEEF8' },
  tab: { flex: 1, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: '#41599F' },
  panel: { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 12, backgroundColor: colors.white, borderRadius: 22, shadowColor: '#233054', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.08, shadowRadius: 14, elevation: 4 },
  feedback: { minHeight: 180, gap: 10, alignItems: 'center', justifyContent: 'center' },
  list: { marginTop: 14 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#ECECEF' },
  rank: { width: 34, height: 34, marginRight: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center' },
  name: { flex: 1, marginRight: 6 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  track: { height: 6, marginTop: 7, borderRadius: 99, overflow: 'hidden', backgroundColor: '#E1E2EC' },
  fill: { height: '100%', borderRadius: 99, backgroundColor: '#3CC976' },
  reportingBy: { marginTop: 7 },
});

export default TopCustomers;
