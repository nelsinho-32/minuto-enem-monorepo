import React, { useState } from 'react';
import { Alert, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import {
  SISU_COURSE_DEFINITIONS,
  SISU_INSTITUTIONS,
  SISU_MODALITIES,
} from '@minuto-enem/shared';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/services/api';

interface SisuOverride {
  id: string;
  institution: string;
  courseSlug: string;
  modality: string;
  cutoffScore: number;
  referenceEdition: string;
  sourceUrl: string | null;
}

export function SisuCutoffManager() {
  const theme = useTheme();
  const [institution, setInstitution] = useState('');
  const [courseSlug, setCourseSlug] = useState('');
  const [modality, setModality] = useState('');
  const [score, setScore] = useState('');
  const [edition, setEdition] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const { data: overrides = [], refetch, isError } = useQuery<SisuOverride[]>({
    queryKey: ['admin-sisu-overrides'],
    queryFn: () => api.get('/admin/sisu/overrides'),
  });

  const inputStyle = {
    borderWidth: 1 as const,
    borderColor: theme.border,
    backgroundColor: theme.surfaceMuted,
    color: theme.text,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  };

  const handleSave = async () => {
    const cutoffScore = Number(score);
    if (
      !institution ||
      !courseSlug ||
      !modality ||
      !edition.trim() ||
      !sourceUrl.trim() ||
      !Number.isFinite(cutoffScore) ||
      cutoffScore < 0 ||
      cutoffScore > 1000
    ) {
      const message = 'Informe instituição, curso, modalidade, nota, edição e URL da fonte oficial.';
      if (Platform.OS === 'web') window.alert(message);
      else Alert.alert('Dados incompletos', message);
      return;
    }

    setSaving(true);
    try {
      await api.put('/admin/sisu/overrides', {
        institution,
        courseSlug,
        modality,
        cutoffScore,
        referenceEdition: edition,
        sourceUrl,
      });
      await refetch();
      if (Platform.OS === 'web') window.alert('Nota de corte SISU atualizada com sucesso!');
      else Alert.alert('Salvo!', 'Nota de corte SISU atualizada em tempo real.');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erro ao atualizar nota SISU.';
      if (Platform.OS === 'web') window.alert(message);
      else Alert.alert('Erro', message);
    } finally {
      setSaving(false);
    }
  };

  const renderChoices = (
    items: Array<{ value: string; label: string }>,
    selected: string,
    onSelect: (value: string) => void,
    color: string
  ) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
      {items.map((item) => (
        <TouchableOpacity
          key={item.value}
          onPress={() => onSelect(item.value)}
          style={{
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 8,
            backgroundColor: selected === item.value ? color : theme.surfaceMuted,
          }}
        >
          <Text style={{ fontSize: 11.5, fontWeight: '800', color: selected === item.value ? '#FFF' : theme.text }}>
            {item.label}
          </Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );

  return (
    <View style={{ gap: 12 }}>
      <View style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 }}>
        <Text style={{ fontSize: 16, fontWeight: '800', color: theme.text }}>
          Atualização Dinâmica de Notas de Corte SISU
        </Text>
        <Text style={{ fontSize: 12, color: theme.textMuted }}>
          Cadastre somente notas confirmadas, com edição e URL da fonte oficial. O sistema não estima notas de corte.
        </Text>

        {renderChoices(
          SISU_INSTITUTIONS.slice(0, 14).map((item) => ({ value: item.sigla, label: item.sigla })),
          institution,
          setInstitution,
          '#7C3AED'
        )}
        {renderChoices(
          SISU_COURSE_DEFINITIONS.slice(0, 12).map((item) => ({ value: item.slug, label: item.name })),
          courseSlug,
          setCourseSlug,
          '#0284C7'
        )}
        {renderChoices(
          SISU_MODALITIES.map((item) => ({ value: item.code, label: item.shortLabel })),
          modality,
          setModality,
          '#D97706'
        )}

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            style={[inputStyle, { flex: 1 }]}
            keyboardType="numeric"
            value={score}
            onChangeText={setScore}
            placeholder="Nota oficial (0–1000)"
            placeholderTextColor={theme.textMuted}
          />
          <TextInput
            style={[inputStyle, { flex: 1 }]}
            value={edition}
            onChangeText={setEdition}
            placeholder="Edição da fonte"
            placeholderTextColor={theme.textMuted}
          />
        </View>
        <TextInput
          style={inputStyle}
          value={sourceUrl}
          onChangeText={setSourceUrl}
          placeholder="URL HTTPS da fonte oficial"
          placeholderTextColor={theme.textMuted}
          autoCapitalize="none"
          keyboardType="url"
        />
        <TouchableOpacity
          disabled={saving || !institution || !courseSlug || !modality || !score || !edition.trim() || !sourceUrl.trim()}
          onPress={handleSave}
          style={{
            backgroundColor: '#16A34A',
            paddingVertical: 11,
            borderRadius: 12,
            alignItems: 'center',
            opacity: saving ? 0.6 : 1,
          }}
        >
          <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 13 }}>
            {saving ? 'Salvando...' : 'Salvar nota de corte'}
          </Text>
        </TouchableOpacity>
      </View>

      {isError ? (
        <Text style={{ color: theme.textMuted, fontSize: 12 }}>
          Não foi possível carregar as notas SISU cadastradas.
        </Text>
      ) : overrides.length === 0 ? (
        <Text style={{ color: theme.textMuted, fontSize: 12 }}>
          Nenhuma nota com fonte cadastrada.
        </Text>
      ) : overrides.map((override) => (
        <View
          key={override.id}
          style={{
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderWidth: 1,
            borderRadius: 12,
            padding: 12,
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <View>
            <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text }}>
              {override.institution} • {override.courseSlug} ({override.modality})
            </Text>
            <Text style={{ fontSize: 11.5, color: theme.textMuted }}>{override.referenceEdition}</Text>
            {!!override.sourceUrl && <Text style={{ fontSize: 10.5, color: theme.textMuted }}>{override.sourceUrl}</Text>}
          </View>
          <Text style={{ fontSize: 15, fontWeight: '900', color: '#16A34A' }}>
            {override.cutoffScore} pts
          </Text>
        </View>
      ))}
    </View>
  );
}
