import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import {
  ENEM_OFFICIAL_NATIONAL_AVERAGES_2021_2025,
  TRI_SOURCE_BADGE,
  type TriCoherenceAlert,
} from '@minuto-enem/shared';
import { useTheme } from '@/hooks/use-theme';

export interface TriHistoryPoint {
  score: number;
  label: string;
  date: string;
  accuracyPercent?: number | null;
}

interface TriHistoryChartProps {
  history: TriHistoryPoint[];
  targetScore: number;
  targetCourse: string;
  targetInstitution?: string;
  coherenceAlert?: TriCoherenceAlert | null;
  currentTriScore?: number | null;
  isOfficialInepCalibration?: boolean;
  calibrationDisclaimer?: string | null;
  annulledExcludedCount?: number;
}

export function TriHistoryChart({
  history,
  targetScore,
  targetCourse,
  targetInstitution,
  coherenceAlert,
  currentTriScore,
  isOfficialInepCalibration = true,
  calibrationDisclaimer,
  annulledExcludedCount = 0,
}: TriHistoryChartProps) {
  const theme = useTheme();
  const points = (history || []).slice(-8);
  const latestEdition =
    ENEM_OFFICIAL_NATIONAL_AVERAGES_2021_2025[
      ENEM_OFFICIAL_NATIONAL_AVERAGES_2021_2025.length - 1
    ];

  const referenceScore =
    typeof currentTriScore === 'number' && currentTriScore > 0
      ? currentTriScore
      : points.length > 0
        ? points[points.length - 1].score
        : null;

  const minVal = 300;
  const maxVal = 1000;
  const targetPct = Math.min(
    98,
    Math.max(5, ((targetScore - minVal) / (maxVal - minVal)) * 100)
  );
  const hasTarget = targetScore > 0;

  const alertDetected = Boolean(coherenceAlert?.detected);
  const alertTitle = coherenceAlert
    ? coherenceAlert.title
    : referenceScore && referenceScore >= 680
      ? 'Zona Verde Consolidada (Alta Coerência TRI)'
      : 'Foco Estratégico: Blindagem da Zona Verde (< 600 pts)';

  const alertMessage = coherenceAlert
    ? coherenceAlert.message
    : referenceScore
      ? `Nos microdados do INEP, candidatos que sobem de 600 para 700+ pontos zeram erros nos itens de alta taxa de acerto nacional (Zona Verde). Com o mesmo número de acertos, a nota pode variar até 282 pts conforme a coerência.`
      : 'Complete simulados para medir sua consistência na Zona Verde (itens de alta taxa de acerto nacional) e comparar sua evolução com os microdados do INEP.';

  const diffFromNational =
    referenceScore !== null
      ? Number((referenceScore - latestEdition.objectiveAverage).toFixed(1))
      : null;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
    >
      <View style={styles.headerRow}>
        <FontAwesome5 name="chart-line" size={14} color={theme.primary} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.text }]}>
            {points.length > 0 && hasTarget
              ? `Curva Histórica TRI vs Meta (${targetScore} pts)`
              : 'Evolução Histórica da Nota TRI'}
          </Text>
          <Text style={{ fontSize: 11.5, color: theme.textMuted }}>
            {points.length > 0
              ? `${hasTarget ? `${targetCourse} ${targetInstitution ? `• ${targetInstitution}` : ''} — ` : ''}últimos ${points.length} simulados`
              : hasTarget
                ? `Complete simulados para comparar sua evolução à sua meta pessoal de ${targetScore} pts.`
                : 'Complete simulados para acompanhar sua evolução.'}
          </Text>
        </View>
      </View>

      {points.length > 0 && (
        <View style={styles.chartArea}>
          {/* Linha de referência da Nota de Corte */}
          {hasTarget && (
            <View style={[styles.cutoffLine, { bottom: `${targetPct}%` as any }]}>
              <View style={styles.cutoffPill}>
                <Text style={styles.cutoffPillText}>Meta {targetScore}</Text>
              </View>
            </View>
          )}

          <View style={styles.barsRow}>
            {points.map((pt, idx) => {
              const pct = Math.min(
                100,
                Math.max(8, ((pt.score - minVal) / (maxVal - minVal)) * 100)
              );
              const reached = hasTarget && pt.score >= targetScore;
              const shortDate = new Date(pt.date).toLocaleDateString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
              });
              return (
                <View key={`${pt.date}-${idx}`} style={styles.barCol}>
                  <Text
                    style={[
                      styles.barValue,
                      { color: reached ? '#16A34A' : theme.text },
                    ]}
                  >
                    {pt.score}
                  </Text>
                  <View
                    style={[
                      styles.barTrack,
                      { backgroundColor: theme.surfaceMuted },
                    ]}
                  >
                    <View
                      style={[
                        styles.barFill,
                        {
                          height: `${pct}%` as any,
                          backgroundColor: reached ? '#16A34A' : theme.primary,
                        },
                      ]}
                    />
                  </View>
                  <Text
                    style={[styles.barDate, { color: theme.textMuted }]}
                    numberOfLines={1}
                  >
                    {shortDate}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {/* CARD COMPACTO DE DIAGNÓSTICO TRI (ZONA VERDE + MÉDIAS INEP 2021-2025) */}
      <View
        style={[
          styles.diagnosticCard,
          {
            backgroundColor: theme.surfaceMuted,
            borderColor: alertDetected ? '#F59E0B' : theme.border,
          },
        ]}
      >
        <View style={styles.diagnosticHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
            <FontAwesome5
              name={alertDetected ? 'exclamation-triangle' : 'shield-alt'}
              size={12}
              color={alertDetected ? '#D97706' : '#16A34A'}
            />
            <Text style={[styles.diagnosticHeading, { color: theme.text }]}>
              Diagnóstico TRI
            </Text>
          </View>
          <View
            style={[
              styles.sourceBadge,
              {
                backgroundColor: theme.isDark ? '#0C4A6E' : '#E0F2FE',
                borderColor: theme.isDark ? '#0369A1' : '#BAE6FD',
              },
            ]}
          >
            <Text
              style={[
                styles.sourceBadgeText,
                { color: theme.isDark ? '#38BDF8' : '#0369A1' },
              ]}
            >
              {TRI_SOURCE_BADGE}
            </Text>
          </View>
        </View>

        {/* Alerta / Status da Zona Verde */}
        <View
          style={[
            styles.greenZoneBox,
            {
              backgroundColor: alertDetected
                ? theme.isDark
                  ? '#451A03'
                  : '#FEF3C7'
                : theme.isDark
                  ? '#052E16'
                  : '#DCFCE7',
              borderColor: alertDetected ? '#F59E0B' : '#86EFAC',
            },
          ]}
        >
          <Text
            style={[
              styles.greenZoneTitle,
              {
                color: alertDetected
                  ? theme.isDark
                    ? '#FCD34D'
                    : '#92400E'
                  : theme.isDark
                    ? '#4ADE80'
                    : '#166534',
              },
            ]}
          >
            {alertTitle}
          </Text>
          <Text
            style={[
              styles.greenZoneDesc,
              {
                color: alertDetected
                  ? theme.isDark
                    ? '#FDE68A'
                    : '#78350F'
                  : theme.isDark
                    ? '#BBF7D0'
                    : '#15803D',
              },
            ]}
          >
            {alertMessage}
          </Text>
        </View>

        {/* Comparativo com Médias Nacionais Oficiais do INEP (2021–2025) */}
        <View style={styles.nationalBlock}>
          <View style={styles.nationalHeaderRow}>
            <Text style={[styles.nationalTitle, { color: theme.text }]}>
              Médias Nacionais Oficiais INEP (2025)
            </Text>
            {diffFromNational !== null && (
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '800',
                  color: diffFromNational >= 0 ? '#16A34A' : '#D97706',
                }}
              >
                {diffFromNational >= 0
                  ? `+${diffFromNational} pts vs média nacional (${latestEdition.objectiveAverage})`
                  : `${diffFromNational} pts vs média nacional (${latestEdition.objectiveAverage})`}
              </Text>
            )}
          </View>

          <View style={styles.nationalGrid}>
            {[
              { code: 'MT', label: 'Matemática', avg: latestEdition.MT, ceiling: 'Teto 980,3' },
              { code: 'LC', label: 'Linguagens', avg: latestEdition.LC, ceiling: 'Teto 794,5' },
              { code: 'CH', label: 'Humanas', avg: latestEdition.CH, ceiling: 'Teto 856,4' },
              { code: 'CN', label: 'Natureza', avg: latestEdition.CN, ceiling: 'Teto 858,7' },
              { code: 'RED', label: 'Redação', avg: latestEdition.redacao, ceiling: 'Teto 1000' },
            ].map((item) => (
              <View
                key={item.code}
                style={[
                  styles.nationalCell,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.nationalCellCode, { color: theme.textMuted }]}>
                  {item.label}
                </Text>
                <Text style={[styles.nationalCellVal, { color: theme.text }]}>
                  {item.avg.toFixed(1).replace('.', ',')}
                </Text>
                <Text style={[styles.nationalCellSub, { color: theme.textMuted }]}>
                  {item.ceiling}
                </Text>
              </View>
            ))}
          </View>

          <Text style={[styles.seriesFootnote, { color: theme.textMuted }]}>
            Série histórica INEP (média objetiva 2021–2025):{' '}
            {ENEM_OFFICIAL_NATIONAL_AVERAGES_2021_2025.map(
              (ed) => `${ed.year}: ${ed.objectiveAverage.toFixed(1).replace('.', ',')}`
            ).join(' • ')}
          </Text>

          {(!isOfficialInepCalibration || calibrationDisclaimer || annulledExcludedCount > 0) && (
            <Text style={[styles.disclaimerText, { color: theme.textMuted }]}>
              {annulledExcludedCount > 0
                ? `• ${annulledExcludedCount} questão(ões) anulada(s) excluída(s) do cálculo TRI. `
                : ''}
              {calibrationDisclaimer ||
                (!isOfficialInepCalibration
                  ? '• Nota calculada como estimativa pedagógica (questões inéditas não possuem calibração TRI oficial do INEP).'
                  : '')}
            </Text>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: { fontSize: 14, fontWeight: '800' },
  chartArea: {
    marginTop: 14,
    height: 155,
    position: 'relative',
    justifyContent: 'flex-end',
  },
  cutoffLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#DC2626',
    zIndex: 2,
    alignItems: 'flex-end',
  },
  cutoffPill: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    marginTop: -10,
  },
  cutoffPillText: { fontSize: 9.5, fontWeight: '800', color: '#DC2626' },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    height: 138,
    gap: 6,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
  },
  barValue: { fontSize: 10.5, fontWeight: '800', marginBottom: 4 },
  barTrack: {
    width: '72%',
    maxWidth: 30,
    flex: 1,
    borderRadius: 8,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  barFill: {
    width: '100%',
    borderRadius: 8,
  },
  barDate: { fontSize: 9.5, fontWeight: '700', marginTop: 5 },
  diagnosticCard: {
    marginTop: 14,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  diagnosticHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  diagnosticHeading: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  sourceBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  sourceBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  greenZoneBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  greenZoneTitle: {
    fontSize: 12,
    fontWeight: '800',
  },
  greenZoneDesc: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  nationalBlock: {
    gap: 8,
  },
  nationalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 4,
  },
  nationalTitle: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  nationalGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  nationalCell: {
    flexGrow: 1,
    minWidth: 85,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  nationalCellCode: {
    fontSize: 10,
    fontWeight: '700',
  },
  nationalCellVal: {
    fontSize: 13,
    fontWeight: '900',
    marginVertical: 1,
  },
  nationalCellSub: {
    fontSize: 9.5,
    fontWeight: '600',
  },
  seriesFootnote: {
    fontSize: 10.5,
    lineHeight: 15,
  },
  disclaimerText: {
    fontSize: 10.5,
    fontStyle: 'italic',
    lineHeight: 15,
  },
});
