import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { useTheme } from '@/hooks/use-theme';
import type { SisuCutoffEntry } from '@minuto-enem/shared';

interface SisuComparisonCardProps {
  items: SisuCutoffEntry[];
  isLoading: boolean;
  hasError: boolean;
  targetCourse: string;
  triScore: number;
  onExplore: () => void;
}

export function SisuComparisonCard({
  items,
  isLoading,
  hasError,
  targetCourse,
  triScore,
  onExplore,
}: SisuComparisonCardProps) {
  const theme = useTheme();

  return (
    <View style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 16, padding: 16 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>
            Referências históricas SISU
          </Text>
          <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 4 }}>
            {targetCourse
              ? `Médias históricas oficiais para ${targetCourse}; sua nota TRI atual é ${triScore} pts. Não são previsão nem garantia de aprovação.`
              : `Sua nota TRI atual é ${triScore} pts. A média histórica não é previsão nem garantia de aprovação.`}
          </Text>
        </View>
        <TouchableOpacity
          onPress={onExplore}
          style={{ backgroundColor: '#EFF6FF', borderColor: '#93C5FD', borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 }}
        >
          <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#1D4ED8' }}>Explorar tudo</Text>
        </TouchableOpacity>
      </View>

      <View style={{ marginTop: 12, gap: 10 }}>
        {isLoading ? (
          <ActivityIndicator color={theme.primary} />
        ) : hasError ? (
          <Text style={{ color: theme.textMuted, fontSize: 12 }}>
            Não foi possível carregar as notas com fonte. Tente novamente mais tarde.
          </Text>
        ) : items.length === 0 ? (
          <Text style={{ color: theme.textMuted, fontSize: 12 }}>
            Não há cortes oficiais publicados para este curso e categoria. O sistema não estima valores.
          </Text>
        ) : items.map((item) => {
          const historicalAverage = item.baseCutoffScore ?? item.cutoffScore;
          const passed = triScore >= historicalAverage;
          const diff = triScore - historicalAverage;
          const sampleCount = item.historySampleCount ?? 1;
          const variationVsAvg = Math.round(item.cutoffScore - historicalAverage);
          const yearsLabel =
            item.historyEditionYears && item.historyEditionYears.length > 0
              ? item.historyEditionYears.join(', ')
              : item.referenceEdition;
          return (
            <View
              key={item.id}
              style={{
                backgroundColor: theme.surfaceMuted,
                borderColor: passed ? '#16A34A' : theme.border,
                borderWidth: 1,
                borderRadius: 12,
                padding: 12,
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <FontAwesome5 name="university" size={14} color={passed ? '#16A34A' : theme.textMuted} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: '800' }}>
                    {item.course} ({item.institution}){item.campus ? ` • ${item.campus}` : ''}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>
                    {item.city}/{item.state} • {item.modality} • média {Math.round(historicalAverage)} pts
                    {' • '}último corte {item.cutoffScore} pts ({item.referenceEdition})
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 10.5, marginTop: 2 }}>
                    Base: {sampleCount} edição(ões) ({yearsLabel}) • variação vs. média:{' '}
                    {variationVsAvg >= 0 ? `+${variationVsAvg}` : variationVsAvg} pts • Corte passado não garante aprovação futura.
                  </Text>
                </View>
              </View>
              <Text style={{ color: passed ? '#15803D' : '#B91C1C', fontSize: 11.5, fontWeight: '800' }}>
                {passed ? `Acima (+${diff})` : `Diferença ${Math.abs(diff)}`}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}
