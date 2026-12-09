import { FontAwesome5 } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RoleGuard } from '@/components/RoleGuard';
import { api } from '@/services/api';
import { useThemedStyles, useTheme } from '@/hooks/use-theme';

type ContentStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
type LessonType = 'VIDEO' | 'PDF' | 'ARTICLE' | 'TIP' | 'EXTERNAL_LINK';
type EntityKind = 'subject' | 'topic' | 'lesson';

interface ContentLesson {
  id: string;
  title: string;
  type: LessonType;
  description: string | null;
  content: string;
  fileUrl: string | null;
  youtubeUrl: string | null;
  videos: string[];
  references: string[];
  sortOrder: number;
  contentStatus: ContentStatus;
  draftData: Record<string, unknown> | null;
}

interface ContentTopic {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sortOrder: number;
  contentStatus: ContentStatus;
  draftData: Record<string, unknown> | null;
  lessons: ContentLesson[];
}

interface ContentSubject {
  id: string;
  name: string;
  slug: string;
  icon: string;
  sortOrder: number;
  contentStatus: ContentStatus;
  draftData: Record<string, unknown> | null;
  topics: ContentTopic[];
}

type EditorFields = Record<string, string>;

const EMPTY_FIELDS: EditorFields = {
  name: '',
  slug: '',
  icon: 'book',
  title: '',
  type: 'ARTICLE',
  description: '',
  content: '',
  fileUrl: '',
  youtubeUrl: '',
  videos: '',
  references: '',
  sortOrder: '0',
};

function draftOrPublishedFields<T extends object>(
  entity: T & { draftData: Record<string, unknown> | null }
): Record<string, unknown> {
  return entity.draftData ?? entity;
}

function statusLabel(status: ContentStatus) {
  if (status === 'PUBLISHED') return 'Publicado';
  if (status === 'ARCHIVED') return 'Arquivado';
  return 'Rascunho';
}

export default function AdminContentScreen() {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles(theme));
  const router = useRouter();
  const queryClient = useQueryClient();
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [topicId, setTopicId] = useState<string | null>(null);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [createKind, setCreateKind] = useState<EntityKind | null>(null);
  const [fields, setFields] = useState<EditorFields>(EMPTY_FIELDS);
  const [saving, setSaving] = useState(false);

  const {
    data: subjects = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<ContentSubject[]>({
    queryKey: ['admin-content-catalog'],
    queryFn: () => api.get<ContentSubject[]>('/admin/content/catalog'),
  });

  const selectedSubject = subjects.find((subject) => subject.id === subjectId);
  const selectedTopic = selectedSubject?.topics.find((topic) => topic.id === topicId);
  const selectedLesson = selectedTopic?.lessons.find((lesson) => lesson.id === lessonId);
  const activeKind: EntityKind | null = selectedLesson
    ? 'lesson'
    : selectedTopic
      ? 'topic'
      : selectedSubject
        ? 'subject'
        : null;
  const activeEntity = selectedLesson ?? selectedTopic ?? selectedSubject ?? null;
  const formKind = createKind ?? activeKind;
  const formStatus = activeEntity?.contentStatus;
  const hasPendingChanges =
    formStatus === 'DRAFT' ||
    (activeEntity !== null && activeEntity.draftData !== null);
  const isArchived = formStatus === 'ARCHIVED';

  useEffect(() => {
    if (createKind) {
      setFields({
        ...EMPTY_FIELDS,
        ...(createKind === 'subject'
          ? { name: '', slug: '', icon: 'book' }
          : createKind === 'topic'
            ? { name: '', slug: '', description: '' }
            : { title: '', type: 'ARTICLE', content: '' }),
      });
      return;
    }

    if (!activeEntity || !activeKind) {
      setFields(EMPTY_FIELDS);
      return;
    }

    const source = draftOrPublishedFields(activeEntity);
    setFields({
      ...EMPTY_FIELDS,
      ...Object.fromEntries(
        Object.entries(source).map(([key, value]) => [
          key,
          Array.isArray(value) ? value.join('\n') : value == null ? '' : String(value),
        ])
      ),
    });
  }, [activeEntity, activeKind, createKind]);

  const path = useMemo(() => {
    if (!activeEntity || !activeKind) return null;
    if (activeKind === 'subject') {
      return `/admin/content/subjects/${activeEntity.id}`;
    }
    if (activeKind === 'topic') {
      return `/admin/content/topics/${activeEntity.id}`;
    }
    return `/admin/content/lessons/${activeEntity.id}`;
  }, [activeEntity, activeKind]);

  const setField = (key: string, value: string) => {
    setFields((current) => ({ ...current, [key]: value }));
  };

  const notify = (title: string, message: string) => {
    if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
    else Alert.alert(title, message);
  };

  const payloadFor = (kind: EntityKind): Record<string, unknown> => {
    const sortOrder = Number(fields.sortOrder);
    if (!Number.isInteger(sortOrder) || sortOrder < 0) {
      throw new Error('A ordem deve ser um número inteiro igual ou maior que zero.');
    }

    if (kind === 'subject') {
      return {
        name: fields.name.trim(),
        slug: fields.slug.trim(),
        icon: fields.icon.trim() || 'book',
        sortOrder,
      };
    }
    if (kind === 'topic') {
      return {
        name: fields.name.trim(),
        slug: fields.slug.trim(),
        description: fields.description.trim() || null,
        sortOrder,
      };
    }
    return {
      title: fields.title.trim(),
      type: fields.type,
      description: fields.description.trim() || null,
      content: fields.content,
      fileUrl: fields.fileUrl.trim() || null,
      youtubeUrl: fields.youtubeUrl.trim() || null,
      videos: fields.videos.split('\n').map((item) => item.trim()).filter(Boolean),
      references: fields.references.split('\n').map((item) => item.trim()).filter(Boolean),
      sortOrder,
    };
  };

  const save = async () => {
    if (!formKind) return;
    setSaving(true);
    try {
      const payload = payloadFor(formKind);
      if (createKind === 'subject') {
        const created = await api.post<ContentSubject>('/admin/content/subjects', payload);
        setCreateKind(null);
        setSubjectId(created.id);
        setTopicId(null);
        setLessonId(null);
      } else if (createKind === 'topic' && subjectId) {
        const created = await api.post<ContentTopic>(
          `/admin/content/subjects/${subjectId}/topics`,
          payload
        );
        setCreateKind(null);
        setTopicId(created.id);
        setLessonId(null);
      } else if (createKind === 'lesson' && topicId) {
        const created = await api.post<ContentLesson>(
          `/admin/content/topics/${topicId}/lessons`,
          payload
        );
        setCreateKind(null);
        setLessonId(created.id);
      } else if (path) {
        await api.patch(`${path}/draft`, payload);
      }
      await queryClient.invalidateQueries({ queryKey: ['admin-content-catalog'] });
      await refetch();
    } catch (saveError) {
      notify('Não foi possível salvar', saveError instanceof Error ? saveError.message : 'Erro inesperado.');
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    if (!path || !activeKind) return;
    const publishPath = `${path}/publish`;
    setSaving(true);
    try {
      await api.post(publishPath, {});
      await queryClient.invalidateQueries({ queryKey: ['admin-content-catalog'] });
      await refetch();
      notify('Conteúdo publicado', 'As alterações agora estão disponíveis no catálogo.');
    } catch (publishError) {
      notify('Não foi possível publicar', publishError instanceof Error ? publishError.message : 'Erro inesperado.');
    } finally {
      setSaving(false);
    }
  };

  const archive = async () => {
    if (!path || !activeKind) return;
    const confirmed =
      Platform.OS === 'web'
        ? window.confirm('Arquivar este conteúdo? Ele deixará de aparecer no catálogo público.')
        : await new Promise<boolean>((resolve) =>
            Alert.alert('Arquivar conteúdo', 'Ele deixará de aparecer no catálogo público.', [
              { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
              { text: 'Arquivar', style: 'destructive', onPress: () => resolve(true) },
            ])
          );
    if (!confirmed) return;

    setSaving(true);
    try {
      await api.post(`${path}/archive`, {});
      setLessonId(null);
      setTopicId(null);
      setCreateKind(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-content-catalog'] });
      await refetch();
    } catch (archiveError) {
      notify('Não foi possível arquivar', archiveError instanceof Error ? archiveError.message : 'Erro inesperado.');
    } finally {
      setSaving(false);
    }
  };

  const beginCreate = (kind: EntityKind) => {
    setCreateKind(kind);
    if (kind === 'subject') {
      setSubjectId(null);
      setTopicId(null);
      setLessonId(null);
    } else if (kind === 'topic') {
      setTopicId(null);
      setLessonId(null);
    } else {
      setLessonId(null);
    }
  };

  const input = (label: string, key: string, multiline = false) => (
    <View style={styles.field} key={key}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={fields[key] ?? ''}
        onChangeText={(value) => setField(key, value)}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        style={[styles.input, multiline && styles.multilineInput]}
        placeholder={label}
        placeholderTextColor={theme.textMuted}
      />
    </View>
  );

  const renderEditor = () => {
    if (!formKind) {
      return (
        <View style={styles.emptyCard}>
          <FontAwesome5 name="edit" size={22} color={theme.textMuted} />
          <Text style={styles.emptyText}>Selecione um conteúdo para editar ou crie um novo.</Text>
        </View>
      );
    }

    const kindLabel =
      formKind === 'subject' ? 'Matéria' : formKind === 'topic' ? 'Assunto' : 'Sessão de conteúdo';
    const readOnly = isArchived || (!createKind && !activeEntity);

    return (
      <View style={styles.card}>
        <View style={styles.cardHeading}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>{createKind ? `Criar ${kindLabel.toLowerCase()}` : kindLabel}</Text>
            <Text style={styles.mutedText}>
              {createKind ? 'O novo item será salvo como rascunho.' : `${statusLabel(formStatus ?? 'DRAFT')}${activeEntity?.draftData ? ' • há alterações não publicadas' : ''}`}
            </Text>
          </View>
          {!createKind && activeEntity && (
            <TouchableOpacity onPress={() => setCreateKind(null)} accessibilityLabel="Cancelar seleção">
              <FontAwesome5 name="times" size={16} color={theme.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        {formKind === 'subject' ? (
          <>
            {input('Nome da matéria', 'name')}
            {input('Slug (letras minúsculas e hífens)', 'slug')}
            {input('Ícone', 'icon')}
            {input('Ordem de exibição', 'sortOrder')}
          </>
        ) : formKind === 'topic' ? (
          <>
            {input('Nome do assunto', 'name')}
            {input('Slug (letras minúsculas e hífens)', 'slug')}
            {input('Descrição', 'description', true)}
            {input('Ordem de exibição', 'sortOrder')}
          </>
        ) : (
          <>
            {input('Título da sessão', 'title')}
            <View style={styles.field}>
              <Text style={styles.label}>Tipo de material</Text>
              <View style={styles.typeOptions}>
                {(['ARTICLE', 'VIDEO', 'PDF', 'TIP', 'EXTERNAL_LINK'] as LessonType[]).map((type) => (
                  <TouchableOpacity
                    key={type}
                    onPress={() => setField('type', type)}
                    style={[styles.typeOption, fields.type === type && styles.typeOptionActive]}
                  >
                    <Text style={[styles.typeOptionText, fields.type === type && styles.typeOptionTextActive]}>
                      {type}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            {input('Descrição', 'description', true)}
            {input('Conteúdo (Markdown)', 'content', true)}
            {input('URL do arquivo', 'fileUrl')}
            {input('URL do YouTube', 'youtubeUrl')}
            {input('URLs de vídeos (uma por linha)', 'videos', true)}
            {input('Referências bibliográficas (uma por linha)', 'references', true)}
            {input('Ordem de exibição', 'sortOrder')}
          </>
        )}

        <View style={styles.actions}>
          <TouchableOpacity
            disabled={saving || readOnly}
            onPress={save}
            style={[styles.primaryButton, (saving || readOnly) && styles.disabledButton]}
          >
            {saving ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>Salvar rascunho</Text>}
          </TouchableOpacity>
          {!createKind && activeEntity && (
            <>
              {hasPendingChanges && (
                <TouchableOpacity
                  disabled={saving || isArchived}
                  onPress={publish}
                  style={[styles.publishButton, (saving || isArchived) && styles.disabledButton]}
                >
                  <Text style={styles.publishButtonText}>Publicar</Text>
                </TouchableOpacity>
              )}
              {!isArchived && (
                <TouchableOpacity disabled={saving} onPress={archive} style={styles.archiveButton}>
                  <Text style={styles.archiveButtonText}>Arquivar</Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </View>
      </View>
    );
  };

  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
            <FontAwesome5 name="arrow-left" size={15} color={theme.text} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Editor de conteúdos</Text>
            <Text style={styles.mutedText}>Edite matérias, assuntos e sessões com publicação explícita.</Text>
          </View>
          <TouchableOpacity onPress={() => beginCreate('subject')} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>Nova matéria</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          {isLoading ? (
            <ActivityIndicator style={{ marginTop: 32 }} color={theme.primary} />
          ) : isError ? (
            <View style={styles.card}>
              <Text style={styles.errorText}>
                {error instanceof Error ? error.message : 'Não foi possível carregar o catálogo.'}
              </Text>
              <TouchableOpacity onPress={() => refetch()} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Tentar novamente</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={styles.card}>
                <View style={styles.cardHeading}>
                  <View>
                    <Text style={styles.cardTitle}>Catálogo editorial</Text>
                    <Text style={styles.mutedText}>Conteúdos arquivados também são exibidos para gestão.</Text>
                  </View>
                  <TouchableOpacity onPress={() => refetch()} accessibilityLabel="Atualizar catálogo">
                    <FontAwesome5 name="sync-alt" size={15} color={theme.primary} />
                  </TouchableOpacity>
                </View>
                {subjects.map((subject) => (
                  <View key={subject.id} style={styles.treeGroup}>
                    <TouchableOpacity
                      onPress={() => {
                        setCreateKind(null);
                        setSubjectId(subject.id);
                        setTopicId(null);
                        setLessonId(null);
                      }}
                      style={[styles.treeRow, subjectId === subject.id && !topicId && styles.selectedRow]}
                    >
                      <FontAwesome5 name="book" size={13} color={theme.primary} />
                      <Text style={styles.treeText}>{subject.name}</Text>
                      <Text style={styles.statusText}>{statusLabel(subject.contentStatus)}</Text>
                    </TouchableOpacity>
                    {subjectId === subject.id && (
                      <View style={styles.nested}>
                        <TouchableOpacity onPress={() => beginCreate('topic')} style={styles.addRow}>
                          <FontAwesome5 name="plus" size={11} color={theme.primary} />
                          <Text style={styles.addText}>Novo assunto</Text>
                        </TouchableOpacity>
                        {subject.topics.map((topic) => (
                          <View key={topic.id}>
                            <TouchableOpacity
                              onPress={() => {
                                setCreateKind(null);
                                setTopicId(topic.id);
                                setLessonId(null);
                              }}
                              style={[styles.treeRow, styles.topicRow, topicId === topic.id && !lessonId && styles.selectedRow]}
                            >
                              <FontAwesome5 name="folder-open" size={12} color={theme.textMuted} />
                              <Text style={styles.treeText}>{topic.name}</Text>
                              <Text style={styles.statusText}>{statusLabel(topic.contentStatus)}</Text>
                            </TouchableOpacity>
                            {topicId === topic.id && (
                              <View style={styles.nested}>
                                <TouchableOpacity onPress={() => beginCreate('lesson')} style={styles.addRow}>
                                  <FontAwesome5 name="plus" size={11} color={theme.primary} />
                                  <Text style={styles.addText}>Nova sessão</Text>
                                </TouchableOpacity>
                                {topic.lessons.map((lesson) => (
                                  <TouchableOpacity
                                    key={lesson.id}
                                    onPress={() => {
                                      setCreateKind(null);
                                      setLessonId(lesson.id);
                                    }}
                                    style={[styles.treeRow, styles.lessonRow, lessonId === lesson.id && styles.selectedRow]}
                                  >
                                    <FontAwesome5 name="file-alt" size={11} color={theme.textMuted} />
                                    <Text style={styles.treeText}>{lesson.title}</Text>
                                    <Text style={styles.statusText}>{statusLabel(lesson.contentStatus)}</Text>
                                  </TouchableOpacity>
                                ))}
                              </View>
                            )}
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                ))}
                {subjects.length === 0 && <Text style={styles.mutedText}>Nenhuma matéria cadastrada ainda.</Text>}
              </View>
              {renderEditor()}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </RoleGuard>
  );
}

const createStyles = (theme: ReturnType<typeof useTheme>) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 18,
      paddingVertical: 14,
      backgroundColor: theme.surface,
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
    },
    backButton: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 18,
      backgroundColor: theme.surfaceMuted,
    },
    headerTitle: { color: theme.text, fontSize: 20, fontWeight: '800' },
    mutedText: { color: theme.textMuted, fontSize: 12, marginTop: 3 },
    page: { padding: 18, gap: 14 },
    card: {
      padding: 16,
      borderRadius: 14,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
      gap: 12,
    },
    cardHeading: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
      paddingBottom: 8,
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
    },
    cardTitle: { color: theme.text, fontSize: 16, fontWeight: '800' },
    treeGroup: { gap: 3 },
    treeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: 40,
      paddingHorizontal: 10,
      borderRadius: 8,
    },
    selectedRow: { backgroundColor: theme.surfaceMuted },
    treeText: { color: theme.text, flex: 1, fontSize: 13, fontWeight: '600' },
    statusText: { color: theme.textMuted, fontSize: 10 },
    nested: { marginLeft: 18, paddingLeft: 8, borderLeftWidth: 1, borderLeftColor: theme.border },
    topicRow: { minHeight: 36 },
    lessonRow: { minHeight: 34, marginLeft: 10 },
    addRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 9 },
    addText: { color: theme.primary, fontSize: 12, fontWeight: '700' },
    field: { gap: 5 },
    label: { color: theme.text, fontSize: 12, fontWeight: '700' },
    input: {
      minHeight: 42,
      paddingHorizontal: 11,
      paddingVertical: 9,
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: 8,
      color: theme.text,
      backgroundColor: theme.background,
      fontSize: 14,
    },
    multilineInput: { minHeight: 100 },
    typeOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    typeOption: {
      paddingHorizontal: 9,
      paddingVertical: 7,
      borderRadius: 7,
      backgroundColor: theme.surfaceMuted,
    },
    typeOptionActive: { backgroundColor: theme.primary },
    typeOptionText: { color: theme.textMuted, fontSize: 10, fontWeight: '700' },
    typeOptionTextActive: { color: '#FFFFFF' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
    primaryButton: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 8,
      backgroundColor: theme.primary,
    },
    primaryButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
    publishButton: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 8,
      backgroundColor: '#15803D',
    },
    publishButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
    archiveButton: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 8,
      backgroundColor: '#B91C1C',
    },
    archiveButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
    disabledButton: { opacity: 0.55 },
    secondaryButton: { alignSelf: 'flex-start', padding: 8 },
    secondaryButtonText: { color: theme.primary, fontWeight: '700' },
    emptyCard: {
      alignItems: 'center',
      gap: 10,
      padding: 28,
      borderRadius: 14,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
    },
    emptyText: { color: theme.textMuted, textAlign: 'center', fontSize: 13 },
    errorText: { color: '#B91C1C', fontSize: 13 },
  });
