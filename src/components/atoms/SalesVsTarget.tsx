import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import AppText from '../AppText/AppText';
import { colors } from '../../utils/Colors';
import axiosClient from '../../api/AxiosClient';

type SalesType = 'Primary' | 'Secondary';

type MonthRow = {
  label: string;
  achievement: number;
  target: number;
  percentage: number | null;
};

type ChartData = {
  periodLabel: string;
  totalTarget: number;
  totalAchievement: number;
  percentage: number;
  months: MonthRow[];
};

const CHART_HEIGHT = 190;
const GROUP_WIDTH = 58;
const BAR_WIDTH = 15;
const BAR_GAP = 4;
const GRID_STEPS = 4;
const GREEN = '#3E8E4E';

const formatCompact = (amount: number) => {
  const value = Number(amount || 0);
  if (value >= 10000000) return `${(value / 10000000).toFixed(2).replace(/\.?0+$/, '')} Cr`;
  if (value >= 100000) return `${(value / 100000).toFixed(2).replace(/\.?0+$/, '')} L`;
  if (value >= 1000) return `${(value / 1000).toFixed(1).replace(/\.0$/, '')} K`;
  return Math.round(value).toLocaleString('en-IN');
};

const formatAxis = (amount: number) => {
  if (amount >= 10000000) return `₹${(amount / 10000000).toFixed(1).replace(/\.0$/, '')}Cr`;
  return `₹${Math.round(amount / 100000)}L`;
};

/** Rounds the axis maximum up to a readable step (1, 2, 2.5, 5 x 10^n) so grid labels stay even. */
const niceMax = (value: number) => {
  if (value <= 0) return GRID_STEPS * 100000;
  const rawStep = value / GRID_STEPS;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step = [1, 2, 2.5, 5, 10].map(n => n * magnitude).find(n => n >= rawStep) ?? rawStep;
  return step * GRID_STEPS;
};

const TargetIcon = () => (
  <Svg width={22} height={22} viewBox="0 0 22 22">
    <Circle cx={11} cy={11} r={9} stroke="#16A34A" strokeWidth={2} fill="none" />
    <Circle cx={11} cy={11} r={5} stroke="#16A34A" strokeWidth={2} fill="none" />
    <Circle cx={11} cy={11} r={1.6} fill="#16A34A" />
  </Svg>
);

// YTD month-wise achievement vs target of the logged-in user / team, primary (SAP) or secondary (orders)
const SalesVsTarget = () => {
  const [type, setType] = useState<SalesType>('Primary');
  const [data, setData] = useState<ChartData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(false);
      const response = await axiosClient.get('api/dashboard/sales-vs-target', {
        params: { type: type.toLowerCase() },
      });
      const payload = response.data?.data ?? {};
      setData({
        periodLabel: String(payload.period_label ?? 'YTD'),
        totalTarget: Number(payload.total_target || 0),
        totalAchievement: Number(payload.total_achievement || 0),
        percentage: Number(payload.achievement_percentage || 0),
        months: (Array.isArray(payload.months) ? payload.months : []).map((row: Record<string, unknown>) => ({
          label: String(row.label ?? ''),
          achievement: Number(row.achievement || 0),
          target: Number(row.target || 0),
          percentage: row.percentage === null || row.percentage === undefined ? null : Number(row.percentage),
        })),
      });
    } catch (fetchError) {
      console.log('Failed to fetch sales vs target:', fetchError);
      setData(null);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [type]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const months = data?.months ?? [];
  const axisMax = niceMax(Math.max(0, ...months.flatMap(row => [row.achievement, row.target])));
  const barHeight = (value: number) => Math.max(value > 0 ? 4 : 0, (value / axisMax) * CHART_HEIGHT);
  const totalTarget = data?.totalTarget ?? 0;
  const totalAchievement = data?.totalAchievement ?? 0;
  const progress = Math.min(100, Math.max(0, data?.percentage ?? 0));
  const note = totalTarget <= 0
    ? 'No target set for this period'
    : totalAchievement >= totalTarget
      ? `₹${formatCompact(totalAchievement - totalTarget)} above target`
      : `₹${formatCompact(totalTarget - totalAchievement)} to reach target`;

  return (
    <View style={styles.section}>
      <View style={styles.panel}>
        <View style={styles.header}>
          <View style={styles.icon}><TargetIcon /></View>
          <View style={styles.headerText}>
            <AppText size={17} color="#171719" family="InterBold">Sales vs target</AppText>
            <AppText size={12} color="#89899F" family="InterMedium" style={styles.subtitle}>Month-wise achievement against target</AppText>
          </View>
        </View>
        <View style={styles.badge}>
          <AppText size={11} color="#15803D" family="InterBold">{data?.periodLabel ?? 'YTD'}</AppText>
        </View>

        <View style={styles.tabs}>
          {(['Primary', 'Secondary'] as const).map(option => {
            const active = option === type;
            return (
              <Pressable key={option} onPress={() => setType(option)} style={[styles.tab, active && styles.tabActive]}>
                <AppText size={14} color={active ? colors.white : '#89899F'} family="InterBold">{option}</AppText>
              </Pressable>
            );
          })}
        </View>

        {loading ? (
          <View style={styles.feedback}>
            <ActivityIndicator color={colors.blue} />
            <AppText size={13} color="#89899F" family="InterMedium">Loading sales vs target…</AppText>
          </View>
        ) : error || !data ? (
          <View style={styles.feedback}>
            <AppText size={13} color="#89899F" family="InterMedium">Unable to load sales vs target</AppText>
            <Pressable onPress={fetchData} hitSlop={8}>
              <AppText size={13} color={colors.blue} family="InterSemiBold">Retry</AppText>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.stats}>
              <Stat label="Total target" value={`₹${formatCompact(totalTarget)}`} />
              <Stat label="Total achievement" value={`₹${formatCompact(totalAchievement)}`} valueColor={GREEN} />
              <Stat label="Achieved" value={totalTarget > 0 ? `${Number(data.percentage.toFixed(1))}%` : '—'} />
            </View>

            <View style={styles.progressTrack}>
              <LinearGradient
                colors={['#93E3A6', '#3E9B52']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[styles.progressFill, { width: `${progress}%` }]}
              />
            </View>
            <AppText size={12} color="#89899F" family="InterSemiBold" style={styles.note}>{note}</AppText>

            <View style={styles.legend}>
              <View style={styles.legendItem}>
                <View style={[styles.legendSwatch, { backgroundColor: GREEN }]} />
                <AppText size={12} color="#3A3A45" family="InterSemiBold">Achievement</AppText>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendSwatch, styles.targetSwatch]} />
                <AppText size={12} color="#3A3A45" family="InterSemiBold">Target</AppText>
              </View>
            </View>

            <View style={styles.chart}>
              <View style={styles.yAxis}>
                {Array.from({ length: GRID_STEPS + 1 }, (_, index) => GRID_STEPS - index).map(step => (
                  <AppText key={step} size={9} color="#9A9AAE" family="InterMedium" align="right">
                    {formatAxis((axisMax / GRID_STEPS) * step)}
                  </AppText>
                ))}
              </View>

              <ScrollView
                ref={scrollRef}
                horizontal
                showsHorizontalScrollIndicator={false}
                onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
              >
                <View>
                  <View style={[styles.plot, { width: Math.max(1, months.length) * GROUP_WIDTH }]}>
                    {Array.from({ length: GRID_STEPS + 1 }, (_, index) => (
                      <View key={index} style={[styles.gridLine, { bottom: (CHART_HEIGHT / GRID_STEPS) * index }]} />
                    ))}
                    {months.map(row => {
                      const achievementHeight = barHeight(row.achievement);
                      return (
                        <View key={row.label} style={styles.group}>
                          {row.percentage !== null && (
                            <AppText
                              size={10}
                              color="#4B4B57"
                              family="InterBold"
                              align="center"
                              style={[styles.barLabel, { bottom: achievementHeight + 4 }]}
                            >
                              {Math.round(row.percentage)}%
                            </AppText>
                          )}
                          <LinearGradient
                            colors={['#3E8E4E', '#7AD98A']}
                            style={[styles.bar, { height: achievementHeight }]}
                          />
                          <View style={[styles.bar, styles.targetBar, { height: barHeight(row.target) }]} />
                        </View>
                      );
                    })}
                  </View>
                  <View style={styles.xAxis}>
                    {months.map(row => (
                      <AppText key={row.label} size={10} color="#9A9AAE" family="InterMedium" align="center" style={styles.xLabel}>
                        {row.label}
                      </AppText>
                    ))}
                  </View>
                </View>
              </ScrollView>
            </View>
          </>
        )}
      </View>
    </View>
  );
};

const Stat = ({ label, value, valueColor = '#171719' }: { label: string; value: string; valueColor?: string }) => (
  <View style={styles.stat}>
    <AppText size={9} color="#9A9AAE" family="InterBold" numLines={1}>{label.toUpperCase()}</AppText>
    <AppText size={15} color={valueColor} family="InterBold" numLines={1} style={styles.statValue}>{value}</AppText>
  </View>
);

const styles = StyleSheet.create({
  section: { marginTop: 26, paddingHorizontal: 20 },
  panel: { padding: 18, backgroundColor: colors.white, borderRadius: 22, shadowColor: '#233054', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.08, shadowRadius: 14, elevation: 4 },
  header: { flexDirection: 'row', alignItems: 'center' },
  icon: { width: 42, height: 42, marginRight: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F0FDF4' },
  headerText: { flex: 1 },
  subtitle: { marginTop: 3 },
  badge: { alignSelf: 'flex-start', marginTop: 12, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: '#F0FDF4' },
  tabs: { height: 46, marginTop: 14, padding: 5, flexDirection: 'row', borderRadius: 24, backgroundColor: '#EEEEF8' },
  tab: { flex: 1, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: '#41599F' },
  feedback: { minHeight: 220, gap: 10, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', gap: 8, marginTop: 16 },
  stat: { flex: 1, paddingHorizontal: 10, paddingVertical: 11, borderWidth: 1, borderColor: '#E6E8F0', borderRadius: 12, backgroundColor: '#F8F9FC' },
  statValue: { marginTop: 6 },
  progressTrack: { height: 7, marginTop: 16, borderRadius: 99, overflow: 'hidden', backgroundColor: '#EEF0F5' },
  progressFill: { height: '100%', borderRadius: 99 },
  note: { marginTop: 8 },
  legend: { flexDirection: 'row', gap: 16, marginTop: 18 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendSwatch: { width: 11, height: 11, borderRadius: 3 },
  targetSwatch: { backgroundColor: '#E2E8F0', borderWidth: 1, borderColor: '#CBD5E1' },
  chart: { flexDirection: 'row', marginTop: 14 },
  // labels (~12px tall) centred on the grid lines: top line is 18px below the plot top, bottom line at the plot bottom
  yAxis: { width: 46, height: CHART_HEIGHT + 12, marginTop: 12, paddingRight: 6, justifyContent: 'space-between' },
  plot: { height: CHART_HEIGHT + 18, flexDirection: 'row', alignItems: 'flex-end' },
  gridLine: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: '#F0F1F5' },
  group: { width: GROUP_WIDTH, height: CHART_HEIGHT, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: BAR_GAP },
  bar: { width: BAR_WIDTH, borderRadius: 7 },
  targetBar: { backgroundColor: '#E2E8F0' },
  barLabel: { position: 'absolute', width: 40, left: (GROUP_WIDTH - (BAR_WIDTH * 2 + BAR_GAP)) / 2 + BAR_WIDTH / 2 - 20 },
  xAxis: { flexDirection: 'row', marginTop: 8 },
  xLabel: { width: GROUP_WIDTH },
});

export default SalesVsTarget;
