import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { FontAwesome5 } from '@expo/vector-icons';
import { api } from '@/services/api';
import { useTheme } from '@/hooks/use-theme';

interface CriticalIpeGapItem {
  subject: string;
  topic: string;
  area: string;
  totalAttempts: number;
  classAccuracyPercent: number;
  nationalAccuracyPercent: number;
  gapBelowNationalPercent: number;
  ipeScore: number;
  priorityTier: 'MAXIMA' | 'ALTA' | 'MEDIA' | 'COMPLEMENTAR';
  isEmerging: boolean;
}

interface BenchmarkResponse {
  classroomId: string;
  classroomName: string;
  participantsCount: number;
  myAccuracyPercent: number;
  myAnsweredCount: number;
  classAverageAccuracyPercent: number;
  classTop25AccuracyPercent: number;
  inepNationalAverageAccuracyPercent?: number;
  classVsInepDeltaPercent?: number;
  percentileRank: number;
  positionBand: string;
  areaComparisons: Array<{
    area: string;
    classAccuracyPercent: number;
    myAccuracyPercent: number;
    inepNationalAccuracyPercent?: number;
    deltaVsNationalPercent?: number;
  }>;
  criticalIpeGapsBelowNational?: CriticalIpeGapItem[];
  sourceAttribution?: string;
}

interface ClassroomBenchmarkCardProps {
  classroomId: string;
}

export function ClassroomBenchmarkCard({ classroomId }: ClassroomBenchmarkCardProps) {
  const theme = useTheme();
  const { data, isLoading } = useQuery<BenchmarkResponse>({
    queryKey: ['classroom-anonymous-benchmark', classroomId],
    queryFn: () => api.get<BenchmarkResponse>(`/classrooms/${classroomId}/benchmark`),
    enabled: Boolean(classroomId),
    staleTime: 30_000,
  });

  if (isLoading) {
    return (
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <ActivityIndicator size="small" color={theme.primary} />
      </View>
    );
  }

  if (!data || data.participantsCount === 0) return null;

  const isAboveAvg = data.myAccuracyPercent >= data.classAverageAccuracyPercent;
  const nationalAvg = data.inepNationalAverageAccuracyPercent ?? 38.5;
  const classBeatsNational = data.classAverageAccuracyPercent >= nationalAvg;

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.headerRow}>
        <View style={[styles.iconBox, { backgroundColor: '#EDE9FE' }]}>
          <FontAwesome5 name="chart-pie" size={14} color="#7C3AED" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.text }]}>
            Turma vs. Média Nacional INEP (2024–2025)
          </Text>
          <Text style={[styles.sub, { color: theme.textMuted }]}>
            Comparativo entre {data.participantsCount} colega(s) e os Microdados Oficiais do INEP
          </Text>
        </View>
        <View
          style={[
            styles.bandPill,
            { backgroundColor: isAboveAvg ? '#DCFCE7' : '#FEF3C7' },
          ]}
        >
          <Text
            style={{
              fontSize: 11,
              fontWeight: '800',
              color: isAboveAvg ? '#15803D' : '#B45309',
            }}
          >
            {data.positionBand}
          </Text>
        </View>
      </View>

      <View style={styles.metricsRow}>
        <View style={[styles.metricBox, { backgroundColor: theme.surfaceMuted }]}>
          <Text style={[styles.metricVal, { color: theme.primary }]}>
            {data.myAccuracyPercent}%
          </Text>
          <Text style={[styles.metricLabel, { color: theme.textMuted }]}>Seu Acerto</Text>
        </View>
        <View style={[styles.metricBox, { backgroundColor: theme.surfaceMuted }]}>
          <Text style={[styles.metricVal, { color: theme.text }]}>
            {data.classAverageAccuracyPercent}%
          </Text>
          <Text style={[styles.metricLabel, { color: theme.textMuted }]}>Média da Turma</Text>
        </View>
        <View style={[styles.metricBox, { backgroundColor: theme.surfaceMuted }]}>
          <Text
            style={[
              styles.metricVal,
              { color: classBeatsNational ? '#16A34A' : '#D97706' },
            ]}
          >
            {nationalAvg}%
          </Text>
          <Text style={[styles.metricLabel, { color: theme.textMuted }]}>Média INEP</Text>
        </View>
        <View style={[styles.metricBox, { backgroundColor: theme.surfaceMuted }]}>
          <Text style={[styles.metricVal, { color: '#16A34A' }]}>
            {data.classTop25AccuracyPercent}%
          </Text>
          <Text style={[styles.metricLabel, { color: theme.textMuted }]}>Top 25% Turma</Text>
        </View>
      </View>

      {data.areaComparisons && data.areaComparisons.length > 0 && (
        <View style={{ marginTop: 10, gap: 6 }}>
          {data.areaComparisons.slice(0, 4).map((item) => (
            <View key={item.area} style={styles.areaRow}>
              <Text style={[styles.areaName, { color: theme.text }]} numberOfLines={1}>
                {item.area}
              </Text>
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textMuted }}>
                Você: <Text style={{ color: theme.primary, fontWeight: '800' }}>{item.myAccuracyPercent}%</Text> • Turma:{' '}
                <Text style={{ color: theme.text, fontWeight: '800' }}>{item.classAccuracyPercent}%</Text>
                {typeof item.inepNationalAccuracyPercent === 'number'
                  ? ` • Brasil (INEP): ${item.inepNationalAccuracyPercent}%`
                  : ''}
              </Text>
            </View>
          ))}
        </View>
      )}

      {/* Tópicos de Prioridade Máxima (IPE >= 82) abaixo da Média Nacional INEP */}
      {Array.isArray(data.criticalIpeGapsBelowNational) &&
        data.criticalIpeGapsBelowNational.length > 0 && (
          <View
            style={{
              marginTop: 12,
              padding: 10,
              borderRadius: 12,
              borderWidth: 1,
              backgroundColor: theme.isDark ? '#451A03' : '#FEF3C7',
              borderColor: '#F59E0B',
              gap: 6,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <FontAwesome5 name="exclamation-triangle" size={12} color="#D97706" />
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '800',
                  color: theme.isDark ? '#FCD34D' : '#92400E',
                  flex: 1,
                }}
              >
                Prioridade Máxima (IPE ≥ 82) Abaixo da Média Nacional INEP:
              </Text>
            </View>
            {data.criticalIpeGapsBelowNational.map((gap, idx) => (
              <Text
                key={`${gap.subject}-${gap.topic}-${idx}`}
                style={{
                  fontSize: 11.5,
                  color: theme.isDark ? '#FDE68A' : '#78350F',
                  lineHeight: 16,
                }}
              >
                • <Text style={{ fontWeight: '800' }}>{gap.subject} ({gap.topic})</Text> — Turma:{' '}
                {gap.classAccuracyPercent}% vs. INEP: {gap.nationalAccuracyPercent}% (IPE{' '}
                {gap.ipeScore.toFixed(1)}
                {gap.isEmerging ? ' • EMERGENTE 2027+' : ''})
              </Text>
            ))}
          </View>
        )}

      <Text
        style={{
          marginTop: 8,
          fontSize: 10,
          fontWeight: '700',
          color: theme.textMuted,
        }}
      >
        {data.sourceAttribution ||
          'Fontes: Microdados Oficiais INEP 2024–2025 (N = 366 itens válidos) • Índice IPE Minuto Enem'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 14, fontWeight: '800' },
  sub: { fontSize: 11.5, marginTop: 1 },
  bandPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  metricBox: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 9,
    alignItems: 'center',
  },
  metricVal: { fontSize: 16, fontWeight: '900' },
  metricLabel: { fontSize: 10, fontWeight: '700', marginTop: 2 },
  areaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  areaName: { fontSize: 12, fontWeight: '700', flex: 1, marginRight: 8 },
});
