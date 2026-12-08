import React from 'react';
import { View, Text, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { FontAwesome5 } from '@expo/vector-icons';
import { useThemedStyles } from '@/hooks/use-theme';
import {
  baseStyles,
  CreateMaterialModal,
  FORMAT_FILTER_TABS,
  MaterialItemCard,
  MaterialViewerModals,
  useClassroomMaterials,
  type Material,
} from '@/features/materials';

export {
  extractYouTubeVideoId,
  formatFileSize,
  type Material,
  type MaterialComment,
  type MaterialTypeOption,
} from '@/features/materials';

export default function MaterialsScreen() {
  const styles = useThemedStyles(baseStyles);
  const router = useRouter();

  const {
    subject: filterSubjectParam,
    classId,
    className,
    openNew,
  } = useLocalSearchParams<{
    subject?: string;
    classId?: string;
    className?: string;
    openNew?: string;
  }>();

  const {
    user,
    classrooms,
    remoteSubjects,
    materialsCount,
    availableSubjects,
    groupedMaterials,
    activeTypeFilter,
    setActiveTypeFilter,
    selectedSubjectFilter,
    setSelectedSubjectFilter,
    expandedSubject,
    toggleSubject,
    expandedMaterialComments,
    toggleMaterialComments,
    commentInputs,
    setCommentInputForMaterial,
    handleAddComment,
    activePlayingId,
    togglePlayingVideo,
    readingMaterial,
    setReadingMaterial,
    viewingPdf,
    setViewingPdf,
    handleOpenPdf,
    isAddModalOpen,
    openAddModal,
    closeAddModal,
    toastMessage,
    setToastMessage,
    submitError,
    form,
    watchedType,
    detectedVideoId,
    pdfInputMode,
    handleSelectPdfMode,
    selectedPdfAsset,
    clearSelectedPdfAsset,
    uploadProgress,
    isUploadingPdf,
    handlePickDocument,
    submitMaterialForm,
  } = useClassroomMaterials({
    filterSubjectParam,
    classId,
    className,
    openNew,
  });

  const handlePracticeQuestions = (material: Material) => {
    setReadingMaterial(null);
    router.push({
      pathname: '/quiz',
      params: {
        subjectId: material.subjectId || '',
        lessonId: material.id || '',
      },
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* TOAST DE SUCESSO */}
      {toastMessage && (
        <View style={styles.toastContainer}>
          <View style={styles.toastIconBox}>
            <FontAwesome5 name="check-circle" size={16} color="#FFF" />
          </View>
          <Text style={styles.toastText}>{toastMessage}</Text>
          <TouchableOpacity
            onPress={() => setToastMessage(null)}
            style={{ padding: 4 }}
          >
            <FontAwesome5 name="times" size={13} color="#FFF" />
          </TouchableOpacity>
        </View>
      )}

      {/* 1. HEADER */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <FontAwesome5 name="arrow-left" size={18} color="#2C3A47" />
        </TouchableOpacity>
        <View style={{ alignItems: 'center' }}>
          <Text style={styles.headerTitle}>Central de Materiais</Text>
          {className && <Text style={styles.headerClassNameSub}>{className}</Text>}
        </View>
        {user?.role === 'TEACHER' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TouchableOpacity
              style={styles.headerAddBtn}
              activeOpacity={0.8}
              onPress={openAddModal}
            >
              <FontAwesome5 name="plus" size={12} color="#FFF" />
              <Text style={styles.headerAddBtnText}>Novo Material</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.teacherTrackerBtn}
              onPress={() => router.push('/classes/teacher-tracking')}
            >
              <FontAwesome5 name="chart-pie" size={15} color="#1CB0F6" />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.backButton} />
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Banner para Professor */}
        {user?.role === 'TEACHER' && (
          <View style={styles.teacherBannerWrapper}>
            <TouchableOpacity
              style={styles.teacherHeaderBanner}
              activeOpacity={0.85}
              onPress={() => router.push('/classes/teacher-tracking')}
            >
              <View style={styles.teacherIconCircle}>
                <FontAwesome5 name="chalkboard-teacher" size={14} color="#FFF" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.teacherBannerTitle}>
                  Acompanhamento Pedagógico
                </Text>
                <Text style={styles.teacherBannerSub}>
                  Veja visualizações dos materiais, notas de tarefas e dúvidas da
                  turma.
                </Text>
              </View>
              <FontAwesome5 name="arrow-right" size={12} color="#0284C7" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.createLessonBannerBtn}
              activeOpacity={0.8}
              onPress={openAddModal}
            >
              <FontAwesome5 name="plus-circle" size={15} color="#FFF" />
              <Text style={styles.createLessonBannerBtnText}>
                + Adicionar Material (Vídeo, Artigo, Macete ou PDF)
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* 2. ABAS DE FILTRO MULTIMODAL (POR FORMATO) */}
        <View style={styles.formatFilterRow}>
          {FORMAT_FILTER_TABS.map((tab) => {
            const isActive = activeTypeFilter === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                style={[
                  styles.formatFilterBtn,
                  isActive && styles.formatFilterBtnActive,
                ]}
                onPress={() => setActiveTypeFilter(tab.id)}
              >
                <FontAwesome5
                  name={tab.icon}
                  size={12}
                  color={isActive ? '#FFF' : tab.inactiveColor}
                />
                <Text
                  style={[
                    styles.formatFilterText,
                    isActive && styles.formatFilterTextActive,
                  ]}
                >
                  {tab.id === 'ALL' ? `${tab.label} (${materialsCount})` : tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* 3. FILTRO HORIZONTAL POR MATÉRIA */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.subjectFilterScroll}
        >
          <TouchableOpacity
            style={[
              styles.subjectPill,
              selectedSubjectFilter === 'TODAS' && styles.subjectPillActive,
            ]}
            onPress={() => setSelectedSubjectFilter('TODAS')}
          >
            <Text
              style={[
                styles.subjectPillText,
                selectedSubjectFilter === 'TODAS' && styles.subjectPillTextActive,
              ]}
            >
              Todas as Matérias
            </Text>
          </TouchableOpacity>

          {availableSubjects.map((sub) => {
            const isSelected =
              selectedSubjectFilter.toLowerCase() === sub.toLowerCase();
            return (
              <TouchableOpacity
                key={sub}
                style={[styles.subjectPill, isSelected && styles.subjectPillActive]}
                onPress={() => setSelectedSubjectFilter(sub)}
              >
                <Text
                  style={[
                    styles.subjectPillText,
                    isSelected && styles.subjectPillTextActive,
                  ]}
                >
                  {sub}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* 4. LISTAGEM DE MATERIAIS AGRUPADOS POR PASTA DE MATÉRIA */}
        {Object.keys(groupedMaterials).length === 0 ? (
          <View style={styles.emptyState}>
            <FontAwesome5
              name="folder-open"
              size={44}
              color="#CBD5E1"
              style={{ marginBottom: 12 }}
            />
            <Text style={styles.emptyText}>
              Nenhum material encontrado para os filtros selecionados.
            </Text>
            {user?.role === 'TEACHER' && (
              <TouchableOpacity
                style={styles.emptyAddBtn}
                onPress={openAddModal}
              >
                <FontAwesome5 name="plus-circle" size={14} color="#FFF" />
                <Text style={styles.emptyAddBtnText}>Publicar Material Agora</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          Object.entries(groupedMaterials).map(([subject, data]) => {
            const isExpanded = expandedSubject === subject;

            return (
              <View
                key={subject}
                style={[styles.folderContainer, { borderColor: data.color }]}
              >
                <TouchableOpacity
                  style={[
                    styles.folderHeader,
                    isExpanded && styles.folderHeaderActive,
                  ]}
                  activeOpacity={0.8}
                  onPress={() => toggleSubject(subject)}
                >
                  <View style={styles.folderTitleRow}>
                    <View
                      style={[
                        styles.folderIconBox,
                        { backgroundColor: data.color },
                      ]}
                    >
                      <FontAwesome5 name={data.icon} size={15} color="#FFF" />
                    </View>
                    <View>
                      <Text style={styles.folderSubjectName}>{subject}</Text>
                      <Text style={styles.folderSubjectCount}>
                        {data.materials.length}{' '}
                        {data.materials.length === 1 ? 'material' : 'materiais'}
                      </Text>
                    </View>
                  </View>
                  <FontAwesome5
                    name={isExpanded ? 'chevron-up' : 'chevron-down'}
                    size={14}
                    color="#8CA0B3"
                  />
                </TouchableOpacity>

                {isExpanded && (
                  <View style={styles.expandedContent}>
                    {data.materials.map((mat) => (
                      <MaterialItemCard
                        key={mat.id}
                        material={mat}
                        isPlayingVideo={activePlayingId === mat.id}
                        isCommentsOpen={Boolean(expandedMaterialComments[mat.id])}
                        commentInput={commentInputs[mat.id] || ''}
                        onToggleVideo={() => togglePlayingVideo(mat.id)}
                        onOpenReader={() => setReadingMaterial(mat)}
                        onOpenPdf={() =>
                          handleOpenPdf(
                            mat.fileUrl || mat.url,
                            mat.title,
                            mat.description
                          )
                        }
                        onOpenRelatedTask={() => router.push('/classes/tasks')}
                        onToggleComments={() => toggleMaterialComments(mat.id)}
                        onChangeCommentInput={(txt) =>
                          setCommentInputForMaterial(mat.id, txt)
                        }
                        onSubmitComment={() => handleAddComment(mat.id)}
                      />
                    ))}
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* 5. MODAIS DE LEITURA (MARKDOWN / MACETE) E VISUALIZADOR DE PDF */}
      <MaterialViewerModals
        readingMaterial={readingMaterial}
        onCloseReader={() => setReadingMaterial(null)}
        onPracticeQuestions={handlePracticeQuestions}
        viewingPdf={viewingPdf}
        onClosePdf={() => setViewingPdf(null)}
      />

      {/* 6. MODAL DO PROFESSOR: CRIAR MATERIAL MULTIMODAL */}
      <CreateMaterialModal
        visible={isAddModalOpen}
        onClose={closeAddModal}
        form={form}
        watchedType={watchedType}
        detectedVideoId={detectedVideoId}
        classrooms={classrooms}
        remoteSubjects={remoteSubjects}
        submitError={submitError}
        pdfInputMode={pdfInputMode}
        onSelectPdfMode={handleSelectPdfMode}
        selectedPdfAsset={selectedPdfAsset}
        onPickDocument={handlePickDocument}
        onClearPdfAsset={clearSelectedPdfAsset}
        isUploadingPdf={isUploadingPdf}
        uploadProgress={uploadProgress}
        onSubmit={submitMaterialForm}
      />
    </SafeAreaView>
  );
}
