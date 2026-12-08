import React from 'react';
import { View, Text, TouchableOpacity, TextInput } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { useThemedStyles } from '@/hooks/use-theme';
import { EmbeddedVideoPlayer } from '@/components/EmbeddedVideoPlayer';
import { baseStyles } from './materials.styles';
import { getMaterialIcon, type Material } from './materials.types';

export interface MaterialItemCardProps {
  material: Material;
  isPlayingVideo: boolean;
  isCommentsOpen: boolean;
  commentInput: string;
  onToggleVideo: () => void;
  onOpenReader: () => void;
  onOpenPdf: () => void;
  onOpenRelatedTask: () => void;
  onToggleComments: () => void;
  onChangeCommentInput: (text: string) => void;
  onSubmitComment: () => void;
}

export function MaterialItemCard({
  material: mat,
  isPlayingVideo,
  isCommentsOpen,
  commentInput,
  onToggleVideo,
  onOpenReader,
  onOpenPdf,
  onOpenRelatedTask,
  onToggleComments,
  onChangeCommentInput,
  onSubmitComment,
}: MaterialItemCardProps) {
  const styles = useThemedStyles(baseStyles);
  const iconConfig = getMaterialIcon(mat.type);
  const isYouTube = mat.type === 'video' || Boolean(mat.youtubeUrl);
  const isArticle = mat.type === 'article';
  const isTip = mat.type === 'tip';
  const isPdf = mat.type === 'pdf' || mat.type === 'link';

  return (
    <View style={[styles.materialCard, isTip && styles.materialCardTip]}>
      {/* Cabeçalho do Card */}
      <View style={styles.cardHeader}>
        <View style={styles.headerLeftTags}>
          <View
            style={[
              styles.formatTypeTag,
              { backgroundColor: `${iconConfig.color}18` },
            ]}
          >
            <FontAwesome5
              name={iconConfig.icon}
              size={10}
              color={iconConfig.color}
            />
            <Text style={[styles.formatTypeTagText, { color: iconConfig.color }]}>
              {iconConfig.label}
            </Text>
          </View>

          <View style={styles.topicBadge}>
            <Text style={styles.topicText}>{mat.topic}</Text>
          </View>
        </View>

        <Text style={styles.teacherText}>{mat.teacher}</Text>
      </View>

      {/* Informações Principais */}
      <View style={styles.mainInfoRow}>
        <View
          style={[
            styles.typeIconBox,
            { backgroundColor: `${iconConfig.color}15` },
          ]}
        >
          <FontAwesome5
            name={iconConfig.icon}
            size={18}
            color={iconConfig.color}
          />
        </View>
        <View style={styles.textDetails}>
          <Text style={styles.materialTitle}>{mat.title}</Text>
          <Text style={styles.materialDesc} numberOfLines={3}>
            {mat.description || mat.content}
          </Text>
        </View>
      </View>

      {/* Se for MACETE RÁPIDO (FLASH-TIP): Box Especial de Destaque */}
      {isTip && mat.content && (
        <View style={styles.tipHighlightBox}>
          <View style={styles.tipHighlightHeader}>
            <FontAwesome5 name="bolt" size={12} color="#D97706" />
            <Text style={styles.tipHighlightTitle}>Dica de Fixação Rápida</Text>
          </View>
          <Text style={styles.tipHighlightText} numberOfLines={4}>
            {mat.content.replace(/[#*`>]/g, '')}
          </Text>
        </View>
      )}

      {/* Ações Específicas por Tipo de Material */}
      <View style={styles.cardActionsRow}>
        {isYouTube && (
          <TouchableOpacity
            style={styles.actionBtnPrimaryVideo}
            activeOpacity={0.8}
            onPress={onToggleVideo}
          >
            <FontAwesome5
              name={isPlayingVideo ? 'chevron-up' : 'play'}
              size={11}
              color="#FFF"
            />
            <Text style={styles.actionBtnPrimaryVideoText}>
              {isPlayingVideo ? 'Ocultar Player' : 'Assistir Aula Embutida'}
            </Text>
          </TouchableOpacity>
        )}

        {isArticle && (
          <TouchableOpacity
            style={styles.actionBtnPrimaryArticle}
            activeOpacity={0.8}
            onPress={onOpenReader}
          >
            <FontAwesome5 name="book-reader" size={11} color="#FFF" />
            <Text style={styles.actionBtnPrimaryArticleText}>
              Ler Artigo Completo
            </Text>
          </TouchableOpacity>
        )}

        {isTip && (
          <TouchableOpacity
            style={styles.actionBtnPrimaryTip}
            activeOpacity={0.8}
            onPress={onOpenReader}
          >
            <FontAwesome5 name="lightbulb" size={11} color="#FFF" />
            <Text style={styles.actionBtnPrimaryTipText}>
              Abrir Macete Detalhado
            </Text>
          </TouchableOpacity>
        )}

        {isPdf && (
          <TouchableOpacity
            style={styles.actionBtnPrimaryPdf}
            activeOpacity={0.8}
            onPress={onOpenPdf}
          >
            <FontAwesome5 name="file-pdf" size={11} color="#FFF" />
            <Text style={styles.actionBtnPrimaryPdfText}>
              Visualizar / Abrir PDF
            </Text>
          </TouchableOpacity>
        )}

        {mat.hasRelatedTask && (
          <TouchableOpacity
            style={styles.taskLinkButton}
            onPress={onOpenRelatedTask}
          >
            <FontAwesome5 name="tasks" size={10} color="#16A34A" />
            <Text style={styles.taskLinkText}>Ver Tarefa</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Player de YouTube Embutido Inline */}
      {isYouTube && isPlayingVideo && (
        <View style={styles.embeddedMaterialPlayerWrapper}>
          <EmbeddedVideoPlayer
            youtubeUrl={mat.youtubeUrl || mat.url}
            title={mat.title}
            fullWidth={true}
          />
        </View>
      )}

      {/* Seção de Dúvidas / Comentários no Material */}
      <View style={styles.commentsWrapper}>
        <TouchableOpacity
          style={styles.commentsToggleBtn}
          onPress={onToggleComments}
        >
          <FontAwesome5 name="comment-alt" size={11} color="#0284C7" />
          <Text style={styles.commentsToggleText}>
            {mat.comments.length}{' '}
            {mat.comments.length === 1 ? 'dúvida/comentário' : 'dúvidas/comentários'}
          </Text>
          <FontAwesome5
            name={isCommentsOpen ? 'chevron-up' : 'chevron-down'}
            size={10}
            color="#8CA0B3"
          />
        </TouchableOpacity>

        {isCommentsOpen && (
          <View style={styles.commentsList}>
            {mat.comments.map((comm) => (
              <View key={comm.id} style={styles.commentItem}>
                <View style={styles.commentHeaderMini}>
                  <Text style={styles.commentAuthorText}>
                    {comm.author}{' '}
                    {comm.role === 'TEACHER' && (
                      <Text style={styles.teacherTag}>(Professor)</Text>
                    )}
                  </Text>
                  <Text style={styles.commentDateText}>{comm.date}</Text>
                </View>
                <Text style={styles.commentBodyText}>{comm.text}</Text>
              </View>
            ))}

            <View style={styles.commentInputRow}>
              <TextInput
                style={styles.commentInput}
                placeholder="Tirar dúvida sobre este material..."
                placeholderTextColor="#A0AEC0"
                value={commentInput}
                onChangeText={onChangeCommentInput}
              />
              <TouchableOpacity
                style={styles.commentSendBtn}
                onPress={onSubmitComment}
              >
                <FontAwesome5 name="paper-plane" size={11} color="#FFF" />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}
